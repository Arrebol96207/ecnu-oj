// ═══════════════════════════════════════════════════════════
// 华师机考真题 OJ — 本地判题服务（零依赖，node server.js 即跑）
// ═══════════════════════════════════════════════════════════
const http = require('http');
const net = require('node:net');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { Readable } = require('node:stream');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { problemShapeError } = require('./problem-schema');
const { outputMismatch } = require('./public/js/output-compare');
const { DEFAULT_AI_BASE_URL, DEFAULT_AI_MODEL, normalizeBaseUrl, parseReferenceMethods, buildMatchMessages, buildFallbackMarkdown, callAiMatch, callAiComparison, buildComparisonNote } = require('./ai-match');
const { removeTree, removeFile } = require('./safe-remove');

const ROOT = __dirname;
const projectId = crypto.createHash('sha256').update(fs.realpathSync(ROOT)).digest('hex');
const VERSION = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    return typeof pkg.version === 'string' && pkg.version.trim() ? pkg.version.trim() : '0.0.0';
  } catch { return '0.0.0'; }
})();
const UPDATE_REPO = process.env.OJ_UPDATE_REPO || 'Arrebol96207/ecnu-oj';
const UPDATE_API_BASE = (process.env.OJ_UPDATE_API_BASE || 'https://api.github.com').replace(/\/+$/, '');
// 桌面版（Electron/EXE）把可写数据放到 userData/data；普通 node server.js 默认仍是项目根目录。
const DATA_DIR = process.env.OJ_DATA_DIR ? path.resolve(process.env.OJ_DATA_DIR) : ROOT;
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {}
const AI_CONFIG_FILE = path.join(DATA_DIR, 'ai-config.json');
const AI_BASE_URL = normalizeBaseUrl(process.env.OJ_AI_BASE_URL || DEFAULT_AI_BASE_URL);
const pageScripts = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts-manifest.json'), 'utf8'));
if (!Array.isArray(pageScripts) || !pageScripts.every(name => typeof name === 'string' && /^[\w.-]+\.js$/.test(name))) {
  throw new Error('scripts-manifest.json 无效：应为页面脚本文件名数组');
}
const publicScripts = new Map(pageScripts.map(name => ['/js/' + name, path.join(ROOT, 'public', 'js', name)]));
const PORT = process.env.OJ_PORT === '0' ? 0 : Number(process.env.OJ_PORT) || 8207;
// 判题以当前 Windows 用户权限运行。服务固定在回环地址，不能开放到其他设备。
const HOST = '127.0.0.1';
if (process.env.OJ_HOST && process.env.OJ_HOST !== HOST) {
  console.error('判题服务仅支持本机访问。请清除 OJ_HOST 后重新启动。');
  process.exit(1);
}
const localHosts = new Set();
const problemsDir = process.env.OJ_PROBLEMS_DIR ? path.resolve(process.env.OJ_PROBLEMS_DIR) : path.join(ROOT, 'problems');
const submissionsDir = path.join(DATA_DIR, 'submissions');
// mingw ld 无法在含中文的路径下生成输出文件，判题临时目录必须用 ASCII 路径。
// os.tmpdir() 在 Windows 上通常位于 C:\Users\<用户名>\AppData\Local\Temp，
// 用户名是中文时整条路径仍然含中文，所以这里要显式回退到一个 ASCII 目录。
const tmpDir = (() => {
  const sysTmp = path.join(os.tmpdir(), 'ecnu-oj-judge');
  if (/^[\x20-\x7e]+$/.test(sysTmp)) return sysTmp;
  // 中文用户名时 os.tmpdir() 仍含非 ASCII。不能只尝试系统盘根目录（普通账户通常不可写），
  // 依次尝试：显式环境变量 → ProgramData → Public → 系统盘根；每个目录都做一次真实写入探测。
  const tag = crypto.createHash('sha256').update(String((() => { try { return os.userInfo().username; } catch { return 'user'; } })())).digest('hex').slice(0, 10);
  const candidates = [];
  if (process.env.OJ_JUDGE_TMP) candidates.push(path.resolve(process.env.OJ_JUDGE_TMP));
  if (process.env.ProgramData) candidates.push(path.join(process.env.ProgramData, 'ecnu-oj-judge-' + tag));
  if (process.env.PUBLIC) candidates.push(path.join(process.env.PUBLIC, 'ecnu-oj-judge-' + tag));
  candidates.push(path.join(process.env.SystemDrive || 'C:', 'ecnu-oj-judge-' + tag));
  for (const dir of candidates) {
    if (!/^[\x20-\x7e]+$/.test(dir)) continue;
    try {
      fs.mkdirSync(dir, { recursive: true });
      const probe = path.join(dir, '.write-probe-' + process.pid + '-' + Date.now());
      fs.writeFileSync(probe, 'ok');
      fs.unlinkSync(probe);
      return dir;
    } catch {}
  }
  return sysTmp; // 所有 ASCII 候选都不可写时保持旧行为，至少让服务启动
})();

// ── 编译器发现 ──
// 很多人的 g++ 装在 MSYS2 / MinGW 里却没有加入系统 PATH（双击 start.bat 直接失败）。
// 这里优先用显式指定的 OJ_GXX，其次在 PATH 里找，最后在 Windows 常见安装位置找。
// 找到后把它的目录补进 PATH：g++ 的子进程和编译出来的 exe 都需要同目录的 DLL。
// 自检的「缺编译器」探针会设置 OJ_DISABLE_GXX_DISCOVERY=1 来模拟没有编译器的机器。
function resolveGxx() {
  if (process.env.OJ_GXX) return { command: process.env.OJ_GXX, found: true };
  const exeName = process.platform === 'win32' ? 'g++.exe' : 'g++';
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    // PATH 里能找到时继续用名字 'g++' 调起（保持原有行为，也方便测试用 preload 拦截 spawn）。
    try { if (fs.statSync(path.join(dir, exeName)).isFile()) return { command: 'g++', found: true }; } catch {}
  }
  if (process.platform === 'win32' && process.env.OJ_DISABLE_GXX_DISCOVERY !== '1') {
    const roots = [process.env.MSYS2_ROOT, process.env.MINGW_ROOT, 'C:\\msys64', 'C:\\msys2', 'C:\\mingw64', 'C:\\MinGW', 'C:\\TDM-GCC-64', 'C:\\Strawberry\\c'].filter(Boolean);
    const subs = ['mingw64\\bin', 'ucrt64\\bin', 'mingw32\\bin', 'clang64\\bin', 'bin'];
    for (const root of roots) {
      for (const sub of subs) {
        const candidate = path.join(root, sub, exeName);
        try {
          if (fs.statSync(candidate).isFile()) {
            process.env.PATH = path.dirname(candidate) + path.delimiter + (process.env.PATH || '');
            return { command: candidate, found: true };
          }
        } catch {}
      }
    }
  }
  return { command: 'g++', found: false };
}
const GXX_INFO = resolveGxx();
const GXX = GXX_INFO.command;
const GXX_FOUND = GXX_INFO.found;

// ── 题目缓存（按 mtime 失效：改完 problems/*.json 无需重启服务）──
const cache = new Map();
// 完整题目（含 tests）只在判题/自测时需要；按文件体积计上限并做 LRU，避免连续判大题后常驻内存持续上涨。
const PROBLEM_CACHE_MAX_BYTES = Math.max(1, Number(process.env.OJ_PROBLEM_CACHE_MB) || 16) * 1024 * 1024;
let cacheBytes = 0;
function dropFullProblem(id) {
  const hit = cache.get(id);
  if (hit) { cache.delete(id); cacheBytes -= Number(hit.bytes) || 0; }
}
function touchFullProblem(id) {
  const hit = cache.get(id);
  if (!hit) return null;
  cache.delete(id); cache.set(id, hit);
  return hit;
}
function cacheFullProblem(id, entry) {
  dropFullProblem(id);
  const bytes = Number(entry.bytes) || 0;
  if (bytes > PROBLEM_CACHE_MAX_BYTES) return;
  cache.set(id, entry); cacheBytes += bytes;
  while (cacheBytes > PROBLEM_CACHE_MAX_BYTES && cache.size > 1) {
    const oldest = cache.keys().next().value;
    if (oldest === id) break;
    const old = cache.get(oldest);
    cache.delete(oldest); cacheBytes -= Number(old && old.bytes) || 0;
  }
}
// 题库目录只保留元数据：列表/统计/首页不再把 35 题的完整 tests 常驻内存。
const PROBLEM_CATALOG_FILE = path.join(ROOT, 'problem-catalog.json');
const metaCache = new Map();
let problemCatalogIndex = null;
function getProblemCatalogIndex() {
  if (problemCatalogIndex) return problemCatalogIndex;
  problemCatalogIndex = new Map();
  try {
    const raw = JSON.parse(fs.readFileSync(PROBLEM_CATALOG_FILE, 'utf8'));
    for (const item of (raw.problems || [])) {
      if (item && typeof item.id === 'string' && item.sha256 && item.meta) problemCatalogIndex.set(item.id, item);
    }
  } catch {}
  return problemCatalogIndex;
}
function catalogMeta(data) {
  return {
    title: data.title, set: data.set, tags: data.tags || [], difficulty: data.difficulty || 'medium',
    time_limit_ms: data.time_limit_ms, test_count: Array.isArray(data.tests) ? data.tests.length : 0
  };
}
function fileSha256(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const hash = crypto.createHash('sha256');
    const buf = Buffer.allocUnsafe(65536);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, n));
    return hash.digest('hex');
  } finally { fs.closeSync(fd); }
}
function readProblemMeta(id, file, st) {
  const hit = metaCache.get(id);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size && hit.ino === st.ino) return hit.result;
  const full = cache.get(id);
  if (full && full.mtimeMs === st.mtimeMs && full.size === st.size && full.ino === st.ino) {
    touchFullProblem(id);
    const result = full.result.ok ? { ok: true, meta: catalogMeta(full.result.data) } : full.result;
    metaCache.set(id, { mtimeMs: st.mtimeMs, size: st.size, ino: st.ino, result });
    return result;
  }
  let result;
  try {
    const entry = getProblemCatalogIndex().get(id);
    if (entry && entry.size === st.size && entry.sha256 && fileSha256(file) === entry.sha256) {
      result = { ok: true, meta: entry.meta };
    } else {
      const p = JSON.parse(fs.readFileSync(file, 'utf8'));
      const shapeErr = problemShapeError(p, id);
      result = shapeErr ? { ok: false, reason: 'malformed', detail: shapeErr, set: p?.set } : { ok: true, meta: catalogMeta(p) };
    }
  } catch (e) {
    result = { ok: false, reason: 'malformed', detail: 'JSON 解析失败：' + e.message };
  }
  if (!result.ok) {
    const isProbe = /^(zz|__)/.test(id);
    logErr((isProbe ? '[探针] 题目文件有问题 ' : '题目文件有问题 ') + id + '.json', new Error(result.detail));
  }
  metaCache.set(id, { mtimeMs: st.mtimeMs, size: st.size, ino: st.ino, result });
  return result;
}
const contentCache = new Map();
function catalogContent(data) {
  return {
    statement_md: data.statement_md || '',
    samples: (Array.isArray(data.tests) ? data.tests : []).filter(t => t && t.sample)
  };
}
// 只读题面与样例：/api/problem、/api/ref、AI 匹配不需要完整 tests，避免把 13MB 的大题解析进常驻缓存。
function readProblemContent(id) {
  const file = path.join(problemsDir, id + '.json');
  let st;
  try { st = fs.statSync(file); } catch { contentCache.delete(id); return { ok: false, reason: 'not-found' }; }
  const hit = contentCache.get(id);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size && hit.ino === st.ino) return hit.result;
  let result;
  try {
    const entry = getProblemCatalogIndex().get(id);
    if (entry && entry.size === st.size && entry.sha256 && entry.content && fileSha256(file) === entry.sha256) {
      result = { ok: true, content: entry.content, meta: entry.meta };
    } else {
      const p = JSON.parse(fs.readFileSync(file, 'utf8'));
      const shapeErr = problemShapeError(p, id);
      result = shapeErr ? { ok: false, reason: 'malformed', detail: shapeErr, set: p?.set }
        : { ok: true, content: catalogContent(p), meta: catalogMeta(p) };
    }
  } catch (e) {
    result = { ok: false, reason: 'malformed', detail: 'JSON 解析失败：' + e.message };
  }
  if (!result.ok) {
    const isProbe = /^(zz|__)/.test(id);
    logErr((isProbe ? '[探针] 题目文件有问题 ' : '题目文件有问题 ') + id + '.json', new Error(result.detail));
  }
  contentCache.set(id, { mtimeMs: st.mtimeMs, size: st.size, ino: st.ino, result });
  return result;
}
// 正式套卷的清单独立于题目文件，题目缺失或无法解析时仍能识别原套卷。
const OFFICIAL_ROSTERS = new Map([
  ['2020-套一', ['2020a1', '2020a2', '2020a3', '2020a4', '2020a5']],
  ['2020-套二', ['2020b1', '2020b2', '2020b3', '2020b4', '2020b5']],
  ['2021', ['2021-1', '2021-2', '2021-3', '2021-5', '2021-6']],
  ['2022', ['2022-1', '2022-2', '2022-3', '2022-4', '2022-5', '2022-6']],
  ['2023', ['2023-1', '2023-2', '2023-3']],
  ['2024', ['2024-1', '2024-2', '2024-3']],
  ['2025', ['2025-1', '2025-2', '2025-3', '2025-4', '2025-5', '2025-6', '2025-7', '2025-8']]
]);
const OFFICIAL_IDS = new Set([...OFFICIAL_ROSTERS.values()].flat());
const SET_ORDER = [...OFFICIAL_ROSTERS.keys()];
const naturalKey = id => id.replace(/\d+/g, digits => digits.padStart(8, '0'));
function compareProblemIds(a, b) {
  const left = naturalKey(a), right = naturalKey(b);
  return left < right ? -1 : left > right ? 1 : 0;
}
// 读题：只区分「读不到」和「读到了但内容有问题」，坏文件不会抛到调用方
function readProblem(id) {
  const file = path.join(problemsDir, id + '.json');
  let st;
  try { st = fs.statSync(file); } catch { dropFullProblem(id); return { ok: false, reason: 'not-found' }; }
  const hit = cache.get(id);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size && hit.ino === st.ino) {
    touchFullProblem(id);
    return hit.result;
  }
  let result;
  try {
    const p = JSON.parse(fs.readFileSync(file, 'utf8'));
    const shapeErr = problemShapeError(p, id);
    result = shapeErr ? { ok: false, reason: 'malformed', detail: shapeErr, set:p?.set } : { ok: true, data: p };
  } catch (e) {
    result = { ok: false, reason: 'malformed', detail: 'JSON 解析失败：' + e.message };
  }
  // 自检会**故意**造坏题目文件来验证降级路径（每轮几十次）。那些噪音会把真问题淹了，
  // 所以探针题目（zz* / __* 前缀）单独标注——日志里出现不带 [探针] 的「题目文件有问题」才是真出事。
  const isProbe = /^(zz|__)/.test(id);
  if (!result.ok) logErr((isProbe ? '[探针] 题目文件有问题 ' : '题目文件有问题 ') + id + '.json', new Error(result.detail));
  cacheFullProblem(id, { mtimeMs: st.mtimeMs, size: st.size, ino: st.ino, bytes: st.size, result });
  return result;
}
function loadProblem(id) {
  const r = readProblem(id);
  if (!r.ok) throw new Error(r.detail || '题目不存在');
  return r.data;
}
function readCatalog() {
  const problems = [], broken = [];
  if (!fs.existsSync(problemsDir)) return {problems, broken};
  for (const file of fs.readdirSync(problemsDir)) {
    if (!file.endsWith('.json')) continue;
    const id = file.slice(0, -5);
    const full = path.join(problemsDir, file);
    let st;
    try { st = fs.statSync(full); } catch { continue; }
    const result = readProblemMeta(id, full, st);
    if (!result.ok) {
      if (result.reason === 'malformed') broken.push({id, set:result.set, detail:result.detail});
      continue;
    }
    problems.push({ id, ...result.meta });
  }
  const order = set => (SET_ORDER.indexOf(set) + 1) || 99;
  problems.sort((a, b) => order(a.set) - order(b.set) || compareProblemIds(a.id, b.id));
  return {problems, broken};
}

// ── 提交历史 ──
function readJsonFile(file, def) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return def; }
}
const HISTORY_LIMIT = 50;
const TOTALS_FILE = path.join(submissionsDir, '_totals.json');
const MOCK_EVENTS_DIR = path.join(submissionsDir, '_mock-events');
const PENDING_SUBMISSIONS_DIR = path.join(submissionsDir, '_pending-judges');
const MOCK_SESSIONS_DIR = path.join(submissionsDir, '_mock-sessions');
const isUuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const histCache = new Map();
const historyVerdicts = new Set(['AC', 'WA', 'CE', 'RE', 'TLE', 'IE', 'PE', 'MLE', 'OLE']);

function validHistoryRecord(rec) {
  return rec && typeof rec === 'object' && !Array.isArray(rec) &&
    historyVerdicts.has(rec.verdict) && Number.isSafeInteger(rec.time) &&
    (rec.code == null || typeof rec.code === 'string') &&
    (rec.ce_items == null || (Array.isArray(rec.ce_items) && rec.ce_items.every(item => item && typeof item === 'object'))) &&
    (rec.fail == null || (typeof rec.fail === 'object' && !Array.isArray(rec.fail)));
}

function submissionId(rec) {
  if (typeof rec.submission_id === 'string' && /^[\w-]+$/.test(rec.submission_id)) return rec.submission_id;
  // 旧文件按记录内容得到固定编号。读取旧记录时无需修改原文件。
  return 'legacy-' + crypto.createHash('sha256').update(JSON.stringify(rec)).digest('hex');
}

function readHistory(id) {
  const file = path.join(submissionsDir, id + '.json');
  let st;
  try { st = fs.statSync(file); }
  catch (e) { histCache.delete(id); return { records: [], broken: e.code !== 'ENOENT' }; }
  const hit = histCache.get(id);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size && hit.ino === st.ino) return hit;
  let records = [], broken = false;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(data)) {
      records = data.filter(validHistoryRecord).map(rec => ({ ...rec, submission_id: submissionId(rec) }));
      broken = records.length !== data.length;
    } else broken = true;
  } catch { broken = true; }
  const history = { mtimeMs: st.mtimeMs, size: st.size, ino: st.ino, records, broken };
  histCache.set(id, history);
  return history;
}

function briefRec(rec) {
  return {
    submission_id: rec.submission_id, verdict: rec.verdict, time: rec.time, cases: rec.cases,
    ...(rec.sessionId && {sessionId: rec.sessionId}),
    max_ms: rec.max_ms, compile_ms: rec.compile_ms, cached: rec.cached,
    has_code: !!rec.code, has_fail: !!rec.fail, ce: rec.ce, ce_items: rec.ce_items
  };
}

// 学习报告只需要每题最近一次未通过的代码；不把 AC 与更早失败的源码整包发给浏览器。
const REPORT_CODE_LIMIT = 1800;
function reportHistory(records) {
  let latest = null;
  for (const rec of records) {
    if (rec.verdict === 'AC') continue;
    if (!latest || rec.time > latest.time) latest = rec;
  }
  return records.map(rec => {
    const item = briefRec(rec);
    if (rec === latest) {
      const code = typeof rec.code === 'string' ? rec.code : '';
      item.code = code.slice(0, REPORT_CODE_LIMIT);
      item.code_truncated = code.length > REPORT_CODE_LIMIT;
    }
    return item;
  });
}

function readTotals() {
  const raw = readJsonFile(TOTALS_FILE, null);
  const totals = Object.create(null);
  const valid = raw && typeof raw === 'object' && !Array.isArray(raw);
  if (!valid) return { totals, broken: fs.existsSync(TOTALS_FILE) };
  for (const [id, value] of Object.entries(raw)) {
    const count = value && typeof value === 'object' ? value.n : value;
    const n = typeof count === 'number' || typeof count === 'string' ? Number(count) : 0;
    totals[id] = {
      n: Number.isSafeInteger(n) && n > 0 ? n : 0,
      ac: value?.ac === true
    };
  }
  return { totals, broken: false };
}

function historyProgress(records, total) {
  const latest = records[0];
  // 新记录携带最近的练习 AC，源码历史裁剪后仍可识别已补做的题。
  let lastPracticeAc = Number.isSafeInteger(latest?.last_practice_ac) ? latest.last_practice_ac : 0;
  for (const record of records) {
    if (record.verdict === 'AC' && !record.sessionId) lastPracticeAc = Math.max(lastPracticeAc, record.time);
  }
  return {
    lastPracticeAc,
    n: Math.max(total?.n || 0, Number.isSafeInteger(latest?.total_attempts) ? latest.total_attempts : 0, records.length),
    ac: !!(total?.ac || latest?.ever_ac === true || records.some(rec => rec.verdict === 'AC'))
  };
}

function writeJsonAtomic(file, data) {
  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(data, null, 1), { flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    try { fs.unlinkSync(temp); } catch {}
  }
}

// AI 设置只本机使用：文件 Key 与进程环境 Key 分开追踪，环境 Key 不因修改模型或清除设置而落盘。
function readAiConfigFile() {
  const saved = readJsonFile(AI_CONFIG_FILE, {});
  const fileKey = saved && typeof saved.apiKey === 'string' ? saved.apiKey.trim() : '';
  const model = saved && typeof saved.model === 'string' && saved.model.trim() ? saved.model.trim() : DEFAULT_AI_MODEL;
  return { apiKey: fileKey, model };
}

function readAiConfig() {
  const saved = readAiConfigFile();
  const envKey = typeof process.env.OPENKODO_API_KEY === 'string' ? process.env.OPENKODO_API_KEY.trim() : '';
  return { apiKey: envKey || saved.apiKey, model: saved.model, hasEnvKey: !!envKey, hasFileKey: !!saved.apiKey, effectiveKey: envKey || saved.apiKey };
}

function aiConfigPublic() {
  const cfg = readAiConfig();
  const hint = cfg.effectiveKey ? '••••' + cfg.effectiveKey.slice(-4) : '';
  return {
    ok: true, configured: !!cfg.effectiveKey, baseUrl: AI_BASE_URL, model: cfg.model, keyHint: hint,
    hasFileKey: cfg.hasFileKey, hasEnvKey: cfg.hasEnvKey,
    keySource: cfg.hasEnvKey && cfg.hasFileKey ? 'env+file' : cfg.hasEnvKey ? 'env' : (cfg.hasFileKey ? 'file' : 'none')
  };
}

function saveAiConfig(obj) {
  const current = readAiConfigFile();
  const hasKey = Object.prototype.hasOwnProperty.call(obj, 'apiKey');
  let key = current.apiKey;
  if (obj.clearKey === true) key = '';
  else if (hasKey) {
    if (typeof obj.apiKey !== 'string') throw requestError(400, 'API Key 格式无效。');
    const candidate = obj.apiKey.trim();
    if (candidate) {
      if (candidate.length > 512 || /\s/.test(candidate)) throw requestError(400, 'API Key 过长或包含空白字符。');
      key = candidate;
    }
  }
  const model = obj.model === undefined ? current.model : (typeof obj.model === 'string' ? obj.model.trim() : '');
  if (!model || model.length > 100 || !/^[\w.:/-]+$/.test(model)) throw requestError(400, '模型名称无效（1–100 个字母、数字或 . _ : / -）。');
  if (key || fs.existsSync(AI_CONFIG_FILE)) {
    writeJsonAtomic(AI_CONFIG_FILE, { apiKey: key, model });
    try { fs.chmodSync(AI_CONFIG_FILE, 0o600); } catch {}
  }
  return aiConfigPublic();
}

function aiMatchSubmission(id, submissionId, res) {
  const problem = readProblemContent(id);
  if (!problem.ok) {
    sendJson(res, 404, { ok: false, error: problem.reason === 'malformed' ? '题目文件有问题：' + problem.detail : '题目不存在' });
    return;
  }
  const { records } = readHistory(id);
  const record = records.find(item => item.submission_id === submissionId);
  if (!record) { sendJson(res, 404, { ok: false, error: '没有找到这次提交记录，无法进行 AI 匹配。' }); return; }
  if (record.verdict !== 'AC') { sendJson(res, 409, { ok: false, error: '只有通过全部测试（AC）的提交才能进行思路匹配。' }); return; }
  if (record.sessionId) { sendJson(res, 409, { ok: false, error: '模考中的提交不启用 AI 思路匹配，请在练习中提交并 AC 后使用。' }); return; }
  if (typeof record.code !== 'string' || !record.code.trim()) { sendJson(res, 404, { ok: false, error: '这次 AC 提交没有保存源码，无法匹配。' }); return; }
  if (record.code.length > 20000) { sendJson(res, 413, { ok: false, error: '代码超过 20000 个字符，当前 AI 匹配只适合精简的 AC 代码。' }); return; }
  const methods = parseReferenceMethods(problem.content.statement_md);
  if (!methods.length) { sendJson(res, 409, { ok: false, error: '这道题还没有可用来匹配的参考思路。' }); return; }
  const cfg = readAiConfig();
  if (!cfg.apiKey) { sendJson(res, 400, { ok: false, code: 'AI_NOT_CONFIGURED', error: '尚未配置 API Key，请先在 AI 设置中填写。' }); return; }
  let messages;
  try { messages = buildMatchMessages({ title: problem.meta.title, statementMd: problem.content.statement_md, methods, userCode: record.code }); }
  catch (error) { sendJson(res, 409, { ok: false, error: error.message }); return; }
  callAiMatch({ baseUrl: AI_BASE_URL, apiKey: cfg.apiKey, model: cfg.model, messages, count: methods.length })
    .then(index => {
      if (index === 0) {
        const markdown = buildFallbackMarkdown({
          id, title: problem.meta.title, statementMd: problem.content.statement_md,
          methods, userCode: record.code, generatedAt: new Date()
        });
        sendJson(res, 200, {
          ok: true, matched: false, methodCount: methods.length,
          filename: id + '-ai-new-approach.md', markdown,
          message: '与当前 ' + methods.length + ' 种参考思路都不相同，已生成可下载的求助 Markdown。'
        });
      } else {
        const method = methods[index - 1];
        callAiComparison({
          baseUrl: AI_BASE_URL, apiKey: cfg.apiKey, model: cfg.model,
          title: problem.meta.title, matchedTitle: method.title,
          userCode: record.code, refCode: method.code
        }).then(comparison => {
          const note = buildComparisonNote({
            id, submissionId, title: problem.meta.title, matchedTitle: method.title,
            index: method.index, userCode: record.code, refCode: method.code,
            comparison, generatedAt: new Date()
          });
          sendJson(res, 200, {
            ok: true, matched: true, methodCount: methods.length,
            index: method.index, title: method.title,
            comparison, note_marker: note.marker, note_markdown: note.markdown,
            message: '思路相同：' + method.title + ' · 已生成对比，将写入本题笔记'
          });
        }).catch(error => {
          if (error && error.code !== 'AI_NOT_CONFIGURED') logErr('AI 代码对比失败', error);
          sendJson(res, 502, {
            ok: false, code: 'AI_COMPARE_FAILED', matched: true,
            index: method.index, title: method.title,
            error: '思路匹配成功（' + method.title + '），但生成代码对比失败：' + (error && error.message || '请稍后重试。')
          });
        });
      }
    })
    .catch(error => {
      const status = 502;
      if (error && error.code !== 'AI_NOT_CONFIGURED') logErr('AI 思路匹配失败', error);
      sendJson(res, status, { ok: false, code: error && error.code || 'AI_ERROR', error: error && error.message || 'AI 匹配失败，请稍后重试。' });
    });
}

function readMockEvents(id) {
  let events;
  try { events = JSON.parse(fs.readFileSync(path.join(MOCK_EVENTS_DIR, id + '.json'), 'utf8')); }
  catch (e) {
    if (e.code === 'ENOENT') return new Map();
    throw e;
  }
  if (!Array.isArray(events)) throw new Error('模考计分记录格式错误');
  const byAttempt = new Map();
  for (const event of events) {
    if (!event || !Number.isSafeInteger(event.attempt) || event.attempt <= 0 ||
        !Number.isSafeInteger(event.time) || !historyVerdicts.has(event.verdict) ||
        (event.sessionId !== undefined && (!isUuid(event.sessionId) || !isUuid(event.submission_id))) ||
        byAttempt.has(event.attempt)) {
      throw new Error('模考计分记录含无效条目');
    }
    byAttempt.set(event.attempt, event);
  }
  return byAttempt;
}

function archiveMockEvents(id, records, total) {
  const evicted = records.slice(HISTORY_LIMIT - 1);
  if (!evicted.length) return;
  const events = readMockEvents(id);
  evicted.forEach((rec, i) => {
    const attempt = total - (HISTORY_LIMIT - 1) - i;
    events.set(attempt, {
      attempt, time: rec.time, verdict: rec.verdict,
      ...(rec.sessionId && { sessionId: rec.sessionId, submission_id: rec.submission_id })
    });
  });
  fs.mkdirSync(MOCK_EVENTS_DIR, { recursive: true });
  // 先保存已落盘的旧记录，再裁剪源码存档。若裁剪写入失败，结算仍以存档中的这几次为准。
  writeJsonAtomic(path.join(MOCK_EVENTS_DIR, id + '.json'), Array.from(events.values()));
}

// 用记录目录的实际路径协调本机实例。Windows 会在进程退出时释放命名管道。
function submissionScope() {
  fs.mkdirSync(submissionsDir, { recursive: true });
  const real = fs.realpathSync.native(submissionsDir);
  const key = process.platform === 'win32' ? real.toLowerCase() : real;
  return crypto.createHash('sha256').update(key).digest('hex');
}

async function bindLocalLock(name) {
  const endpoint = process.platform === 'win32' ? '\\\\.\\pipe\\' + name
    : process.platform === 'linux' ? '\0' + name
    : path.join(os.tmpdir(), 'ecnu-oj-' + crypto.createHash('sha256').update(name).digest('hex').slice(0, 24) + '.sock');
  const lock = net.createServer(connection => connection.destroy());
  lock.listen({ path: endpoint, exclusive: true });
  await once(lock, 'listening');
  return lock;
}

function releaseLocalLock(lock) {
  return new Promise(resolve => lock.close(resolve));
}

async function withHistoryLock(action, deadline = performance.now() + 10000) {
  const scope = submissionScope();
  let lock;
  for (;;) {
    try {
      lock = await bindLocalLock('ecnu-oj-history-' + scope);
      break;
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
      const remaining = deadline - performance.now();
      if (remaining <= 0) {
        throw Object.assign(new Error('等待写入提交记录超时，请重试。'), { code: 'OJ_HISTORY_BUSY' });
      }
      await delay(Math.min(25, remaining));
    }
  }
  try { return await action(scope); }
  finally { await releaseLocalLock(lock); }
}

const submissionLockName = (scope, token) => 'ecnu-oj-pending-' + scope.slice(0, 32) + '-' + token;
const pendingMarkerFile = token => path.join(PENDING_SUBMISSIONS_DIR, token + '.json');

function registerSubmission(id, sessionId) {
  return withHistoryLock(async scope => {
    const session = sessionId ? readMockSession(sessionId) : null;
    const time = Date.now();
    if (session) {
      if (session.end !== undefined || time < session.start || time >= session.start + session.durMs) {
        throw requestError(409, '本场模考已停止接收提交，请到模考页查看成绩。');
      }
      if (!session.problemIds.includes(id)) throw requestError(409, id + ' 不在本场模考题单中。');
    }
    const token = crypto.randomUUID();
    const lock = await bindLocalLock(submissionLockName(scope, token));
    const file = pendingMarkerFile(token);
    try {
      fs.mkdirSync(PENDING_SUBMISSIONS_DIR, { recursive: true });
      const entry = { id, time, ...(sessionId && { sessionId }) };
      writeJsonAtomic(file, entry);
      return { file, lock, token, entry };
    } catch (error) {
      await releaseLocalLock(lock);
      throw error;
    }
  });
}

function removePendingMarker(file) {
  try { fs.unlinkSync(file); }
  catch (error) { if (error.code !== 'ENOENT') logErr('清理判题登记失败', error); }
}

function readPendingEntry(file) {
  let entry;
  try { entry = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  if (!entry || typeof entry.id !== 'string' || !Number.isSafeInteger(entry.time)) {
    throw new Error('判题登记格式错误');
  }
  return entry;
}

function pendingRecordError(entry, token, id) {
  if (!entry || entry.id !== id) return '待补记登记与题目不匹配。';
  if (entry.sessionId !== undefined && !isUuid(entry.sessionId)) return '待补记登记中的模考编号无效，无法恢复。';
  if (!entry.record) return entry.sessionId
    ? '该模考提交尚未保存判题结果，不能补记。'
    : '该提交在判题完成前已中断，没有可恢复的判题结果。';
  const record = entry.record;
  if (!validHistoryRecord(record) || record.submission_id !== token || record.time !== entry.time ||
      (entry.sessionId ? record.sessionId !== entry.sessionId : record.sessionId !== undefined)) {
    return '待补记的判题结果格式无效或与登记不一致，无法恢复。';
  }
  return '';
}

async function tryBindPendingLock(scope, token) {
  try { return await bindLocalLock(submissionLockName(scope, token)); }
  catch (error) { if (error.code === 'EADDRINUSE') return null; throw error; }
}

async function checkPendingSubmissions(scope, ids, { start, end, sessionId }) {
  let files;
  try { files = fs.readdirSync(PENDING_SUBMISSIONS_DIR); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
  for (const name of files) {
    if (!name.endsWith('.json') || !isUuid(name.slice(0, -5))) continue;
    const token = name.slice(0, -5);
    const file = path.join(PENDING_SUBMISSIONS_DIR, name);
    const entry = readPendingEntry(file);
    if (!entry || entry.sessionId !== sessionId || !ids.has(entry.id) || entry.time < start || entry.time > end) continue;
    let probe;
    try { probe = await bindLocalLock(submissionLockName(scope, token)); }
    catch (error) { if (error.code === 'EADDRINUSE') return { waiting: true }; throw error; }
    try {
      // 判题实例可能在读取登记后才提交结果或删除登记，拿到该登记的锁后须重读。
      const current = readPendingEntry(file);
      if (!current) continue;
      if (sessionId) {
        const record = current.record;
        if (record) {
          if (pendingRecordError(current, token, current.id) || current.sessionId !== sessionId) {
            return { error: current.id + ' 的待补记提交无法读取，本场暂不能结算。' };
          }
          appendHistoryLocked(current.id, record, true);
        } else if (!alreadyRecorded(current.id, token)) {
          return { error: current.id + ' 有提交已受理，但判题结果未能保存。本场暂不能准确结算。' };
        }
        removePendingMarker(file);
      } else if (current.record) {
        // 旧式无 sessionId 的场次无法区分练习与旧模考登记：只清理已入档的陈旧登记，
        // 未入档的完整结果留给 /api/submissions/recover 或下次启动恢复，不能在此误删。
        if (alreadyRecorded(current.id, token)) removePendingMarker(file);
      } else {
        // 判题完成前中断且没有结果：清理无效登记，避免旧式场次永久等待。
        removePendingMarker(file);
      }
    } catch (error) {
      logErr('补记模考提交失败 ' + entry.id, error);
      return { error: entry.id + ' 的提交尚未入档，请恢复提交记录的写入后重试结算。' };
    } finally {
      await releaseLocalLock(probe);
    }
  }
  return {};
}

async function recoverPendingSubmissionLocked(scope, id, token, { cleanupIncompletePractice = true } = {}) {
  const file = pendingMarkerFile(token);
  let entry;
  try { entry = readPendingEntry(file); }
  catch (error) {
    const history = readHistory(id);
    const progress = historyProgress(history.records, readTotals().totals[id]);
    if (alreadyRecorded(id, token, history.records, progress.n)) {
      removePendingMarker(file);
      return { ok: true, recovered: false, saved: true };
    }
    return { ok: false, status: 422, error: '待补记的判题登记已损坏，无法恢复。', markerRetained: true };
  }
  if (!entry) {
    const history = readHistory(id);
    const progress = historyProgress(history.records, readTotals().totals[id]);
    if (alreadyRecorded(id, token, history.records, progress.n)) return { ok: true, recovered: false, saved: true };
    return { ok: false, status: 404, error: '找不到这次提交的待补记登记，历史中也没有对应记录。' };
  }
  if (entry.id !== id) return { ok: false, status: 409, error: '待补记登记与题目不匹配，未改动任何记录。', markerRetained: true };
  if (entry.sessionId !== undefined && !isUuid(entry.sessionId)) {
    return { ok: false, status: 422, error: '待补记登记中的模考编号无效，无法恢复。', markerRetained: true };
  }
  let lock;
  try { lock = await tryBindPendingLock(scope, token); }
  catch (error) { throw error; }
  if (!lock) return { ok: false, status: 409, error: '该提交仍在判题或入档中，请稍后重试恢复。', markerRetained: true };
  try {
    // 判题实例可能刚写完结果或删除登记，拿到该登记的锁后必须重读。
    let current;
    try { current = readPendingEntry(file); }
    catch (error) {
      return { ok: false, status: 422, error: '待补记的判题登记已损坏，无法恢复。', markerRetained: true };
    }
    if (!current) {
      const history = readHistory(id);
      const progress = historyProgress(history.records, readTotals().totals[id]);
      if (alreadyRecorded(id, token, history.records, progress.n)) return { ok: true, recovered: false, saved: true };
      return { ok: false, status: 404, error: '待补记登记已不存在，历史中也没有对应记录。' };
    }
    if (current.id !== id) return { ok: false, status: 409, error: '待补记登记与题目不匹配，未改动任何记录。', markerRetained: true };
    if (current.sessionId !== undefined && !isUuid(current.sessionId)) {
      return { ok: false, status: 422, error: '待补记登记中的模考编号无效，无法恢复。', markerRetained: true };
    }
    const history = readHistory(id);
    const progress = historyProgress(history.records, readTotals().totals[id]);
    if (alreadyRecorded(id, token, history.records, progress.n)) {
      removePendingMarker(file);
      return { ok: true, recovered: false, saved: true };
    }
    const invalid = pendingRecordError(current, token, id);
    if (invalid) {
      if (!current.record && !current.sessionId && cleanupIncompletePractice) {
        removePendingMarker(file);
        return { ok: false, status: 409, error: invalid + '已清理无效登记。', cleaned: true };
      }
      return { ok: false, status: current.record ? 422 : 409, error: invalid, markerRetained: true };
    }
    try { appendHistoryLocked(id, current.record, true); }
    catch (error) {
      logErr('补记提交记录失败 ' + id, error);
      const status = /损坏条目|无法读取/.test(error.message || '') ? 409 : 503;
      return {
        ok: false, status, markerRetained: true,
        error: '补记提交记录失败，待补记登记已保留，请稍后重试：' + (error.message || '写入失败')
      };
    }
    removePendingMarker(file);
    return { ok: true, recovered: true, saved: true };
  } finally {
    await releaseLocalLock(lock);
  }
}

function recoverPendingSubmission(id, token) {
  return withHistoryLock(scope => recoverPendingSubmissionLocked(scope, id, token));
}

const STARTUP_RECOVERY_LOCK_WAIT_MS = 3000;
async function recoverPendingSubmissions({ lockWaitMs = 10000 } = {}) {
  const deadline = performance.now() + lockWaitMs;
  return withHistoryLock(async scope => {
    let files;
    try { files = fs.readdirSync(PENDING_SUBMISSIONS_DIR); }
    catch (error) {
      if (error.code === 'ENOENT') return { recovered: 0, cleaned: 0, removed: 0, blocked: 0, skipped: 0, failed: 0 };
      throw error;
    }
    const summary = { recovered: 0, cleaned: 0, removed: 0, blocked: 0, skipped: 0, failed: 0 };
    for (const name of files) {
      if (!name.endsWith('.json') || !isUuid(name.slice(0, -5))) continue;
      const token = name.slice(0, -5);
      const file = pendingMarkerFile(token);
      let lock;
      try { lock = await tryBindPendingLock(scope, token); }
      catch (error) { summary.failed++; logErr('启动恢复待补记提交时加锁失败 ' + name, error); continue; }
      if (!lock) { summary.skipped++; continue; }
      try {
        let entry;
        try { entry = readPendingEntry(file); }
        catch (error) { summary.failed++; logErr('启动恢复发现损坏的待补记登记 ' + name, error); continue; }
        if (!entry) continue;
        if (!/^[\w-]+$/.test(entry.id)) {
          summary.failed++;
          logErr('启动恢复发现题目编号无效的待补记登记 ' + name);
          continue;
        }
        const history = readHistory(entry.id);
        const progress = historyProgress(history.records, readTotals().totals[entry.id]);
        if (alreadyRecorded(entry.id, token, history.records, progress.n)) {
          removePendingMarker(file);
          summary.removed++;
          continue;
        }
        const invalid = pendingRecordError(entry, token, entry.id);
        if (invalid) {
          if (!entry.record && !entry.sessionId) {
            // 判题完成前进程退出：练习没有可恢复结果，安全清掉登记。
            removePendingMarker(file);
            summary.cleaned++;
          } else if (!entry.record && entry.sessionId) {
            // 模考结果关系到本场结算，不能伪造记录；保留登记让结算明确阻塞。
            summary.blocked++;
            logErr('模考待补记提交缺少判题结果，保留登记 ' + entry.id);
          } else {
            summary.failed++;
            logErr('启动恢复发现无效的待补记判题结果，保留登记 ' + entry.id);
          }
          continue;
        }
        try { appendHistoryLocked(entry.id, entry.record, true); }
        catch (error) { summary.failed++; logErr('启动恢复补记提交失败 ' + entry.id, error); continue; }
        removePendingMarker(file);
        summary.recovered++;
      } finally {
        await releaseLocalLock(lock);
      }
    }
    return summary;
  }, deadline);
}

function alreadyRecorded(id, token, records = readHistory(id).records, total = historyProgress(records, readTotals().totals[id]).n) {
  if (records.some(rec => rec.submission_id === token)) return true;
  const archivedCount = total - records.length;
  if (archivedCount <= 0) return false;
  for (const event of readMockEvents(id).values()) {
    if (event.attempt <= archivedCount && event.submission_id === token) return true;
  }
  return false;
}

function appendHistoryLocked(id, record, recovering = false) {
  const history = readHistory(id);
  if (history.broken) throw new Error('提交记录文件有损坏条目，需修复后才能追加记录');
  const { totals, broken: totalsBroken } = readTotals();
  const progress = historyProgress(history.records, totals[id]);
  // 恢复时可能碰到上次已经写入历史、但尚未删除的登记。
  if (recovering && alreadyRecorded(id, record.submission_id, history.records, progress.n)) return;
  const lastPracticeAc = record.verdict === 'AC' && !record.sessionId
    ? Math.max(progress.lastPracticeAc, record.time) : progress.lastPracticeAc;
  const next = {
    ...record,
    total_attempts: progress.n + 1,
    ever_ac: progress.ac || record.verdict === 'AC',
    ...(lastPracticeAc > 0 && {last_practice_ac:lastPracticeAc})
  };
  archiveMockEvents(id, history.records, progress.n);
  writeJsonAtomic(path.join(submissionsDir, id + '.json'), [next, ...history.records].slice(0, HISTORY_LIMIT));
  histCache.delete(id);
  // 新记录同时保存累计状态。计数文件写入失败时，统计可从已落盘的记录恢复。
  totals[id] = { n: next.total_attempts, ac: next.ever_ac };
  try { if (!totalsBroken) writeJsonAtomic(TOTALS_FILE, totals); }
  catch (e) { logErr('更新提交总次数失败', e); }
}

let brokenSubs = [];
function statusMap() {
  const map = Object.create(null);
  brokenSubs = [];
  if (!fs.existsSync(submissionsDir)) return map;
  const { totals } = readTotals();
  const ids = new Set(Object.keys(totals));
  for (const f of fs.readdirSync(submissionsDir)) {
    if (f.endsWith('.json') && f !== '_totals.json') ids.add(f.slice(0, -5));
  }
  for (const id of ids) {
    const { records, broken } = readHistory(id);
    if (broken) brokenSubs.push(id);
    const progress = historyProgress(records, totals[id]);
    if (!progress.n && !progress.ac) continue;
    map[id] = {
      verdict: records[0]?.verdict,
      attempts: records.length,
      total_attempts: progress.n,
      ever_ac: progress.ac,
      ...(progress.lastPracticeAc > 0 && {last_practice_ac:progress.lastPracticeAc}),
      last_time: records[0]?.time
    };
  }
  return map;
}

// ── 编译加速：bits/stdc++.h 预编译头 + 源码哈希编译缓存 ──
const CACHE_DIR = path.join(tmpDir, 'build-cache');
const PCH_SRC = path.join(tmpDir, 'pch.hpp');
const PCH_GCH = path.join(tmpDir, 'pch.hpp.gch');
const CACHE_LIMIT = 200;
const MAX_RUN_INPUT = 3 * 1024 * 1024;        // 自测输入上限：覆盖真题最大测试数据（2.1MB）并留余量
const MAX_RUN_CODE_JSON = 4 * 1024 * 1024;  // 保留原有的自测代码请求上限
// JSON 的一个文本单元最多展开为六个字符。另给代码和 input 字段本身留出位置。
const MAX_RUN_BODY = MAX_RUN_CODE_JSON + 6 * MAX_RUN_INPUT + 16;
const BASE_FLAGS = ['-O2', '-std=c++17', '-w', '-fmax-errors=8'];

/* 启动时清掉**上次遗留**的编译产物：进程被强杀（restart.ps1 / Ctrl+C / 崩溃）时，
   stamp.exe 与 stamp.cpp 走不到 unlink，会一直躺在临时目录里（实测发现过一个两天前的）。
   只删 1 小时前的——同一台机器上可能还开着另一个实例（换个端口跑），
   不能把它正在跑的可执行文件删掉。build-cache 与 pch 保留：那是刻意的复用。 */
function sweepStaleJudgeFiles() {
  try {
    const cut = Date.now() - 3600 * 1000;
    for (const f of fs.readdirSync(tmpDir)) {
      if (!/\.(exe|cpp)$/.test(f) && !/^pch\.hpp\.gch\.[a-f\d-]+\.tmp$/.test(f)) continue;
      const p = path.join(tmpDir, f);
      try { if (fs.statSync(p).mtimeMs < cut) fs.unlinkSync(p); } catch {}
    }
  } catch {}
}
sweepStaleJudgeFiles();


let pchBuild = null;
let pchRetryAt = 0;

function ensurePch() {
  if (fs.existsSync(PCH_GCH)) return Promise.resolve(true);
  if (pchBuild) return pchBuild;
  if (performance.now() < pchRetryAt) return Promise.resolve(false);
  pchBuild = (async () => {
    const output = PCH_GCH + '.' + crypto.randomUUID() + '.tmp';
    try {
      fs.mkdirSync(tmpDir, { recursive: true });
      if (!fs.existsSync(PCH_SRC)) fs.writeFileSync(PCH_SRC, '#include <bits/stdc++.h>\n');
      const result = await runCompiler(['-std=c++17', '-O2', '-w', '-x', 'c++-header', PCH_SRC, '-o', output]);
      if (result.timeout) pchRetryAt = performance.now() + 60000;
      // 只有完整构建才能发布，其他实例可以继续使用它们已经构建好的缓存。
      if (result.code === 0) fs.renameSync(output, PCH_GCH);
    } catch (error) {
      logErr('预编译头构建失败', error);
    } finally {
      try { fs.unlinkSync(output); } catch {}
    }
    return fs.existsSync(PCH_GCH);
  })().finally(() => { pchBuild = null; });
  return pchBuild;
}

// 编译超时：判题是串行队列，编译器一旦卡住会把后面所有提交一起堵死，必须能自己解开
const COMPILE_TIMEOUT_MS = 30000;
function stopCompiler(child) {
  const killChild = () => { try { child.kill('SIGKILL'); } catch {} };
  if (process.platform !== 'win32' || !child.pid) {
    killChild();
    return;
  }
  // 在 Windows 上 g++ 会启动子编译器，超时时一并结束这次编译的进程树。
  let tree;
  try { tree = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio:'ignore', windowsHide:true }); }
  catch { killChild(); return; }
  const fallback = setTimeout(() => {
    killChild();
    try { tree.kill(); } catch {}
  }, 2000);
  tree.once('error', killChild);
  tree.once('close', code => {
    clearTimeout(fallback);
    if (code !== 0) killChild();
  });
}

function runCompiler(args, signal) {
  return new Promise(resolve => {
    let done = false, timer = null;
    const finish = r => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve(r);
    };
    const onAbort = () => {
      try { if (c) stopCompiler(c); } catch {}
      finish({ code: -1, aborted: true, err: '已取消' });
    };
    if (isAborted(signal)) { finish({ code: -1, aborted: true, err: '已取消' }); return; }
    const c = spawn(GXX, args, { cwd: tmpDir, windowsHide: true });
    let err = '';
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => {
      stopCompiler(c);
      finish({ code: -1, timeout: true, err: '编译超时（超过 ' + (COMPILE_TIMEOUT_MS / 1000) + ' 秒）：代码过于复杂或编译器异常，请简化后重试。' });
    }, COMPILE_TIMEOUT_MS);
    c.stderr.on('data', d => { if (err.length < 20000) err += d; });
    c.on('error', e => finish({ code: -1, err: '编译器启动失败（确认 g++ 在 PATH 中）: ' + e.message }));
    c.on('close', rc => finish({ code: rc, err }));
  });
}

function pruneCache() {
  try {
    const files = fs.readdirSync(CACHE_DIR).filter(f => f.endsWith('.exe'))
      .map(f => ({ f, t: fs.statSync(path.join(CACHE_DIR, f)).mtimeMs }))
      .sort((a, b) => a.t - b.t);
    while (files.length > CACHE_LIMIT) {
      const v = files.shift();
      try { fs.unlinkSync(path.join(CACHE_DIR, v.f)); } catch {}
    }
  } catch {}
}

async function compileCode(code, signal) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  if (isAborted(signal)) throw abortError();
  // 只为显式包含万能头且没有前置指令的程序加载 PCH。允许文件开头有空白、BOM
  // 或注释（刷题时常见“// 2020 真题”开头），否则同样代码会退化成普通编译。
  const usesBits = /^(?:\uFEFF|\s|\/\/[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*#[ \t]*include[ \t]*<bits\/stdc\+\+\.h>[ \t]*(?:\/\/[^\n]*)?(?:\r?\n|$)/.test(code);
  const key = crypto.createHash('sha256').update('cpp17|O2|explicit-includes|').update(code).digest('hex').slice(0, 32);
  const cached = path.join(CACHE_DIR, key + '.exe');
  if (fs.existsSync(cached)) {
    // 命中时刷新 mtime —— 不然 pruneCache 是「按编译时间保留最新 200 条」（FIFO），
    // 你反复做的那几道题会随着时间被慢慢挤掉，而冷门的一次性代码反而占着位置。
    // 文档一直写的是 LRU，之前实现并不是；这一句让两边对得上。
    try { const now = new Date(); fs.utimesSync(cached, now, now); } catch {}
    return { ok: true, exe: cached, fromCache: true, ms: 0 };
  }

  const t0 = Date.now();
  const stamp = String(Date.now()) + '-' + crypto.randomUUID();
  const src = path.join(tmpDir, stamp + '.cpp');
  const exe = path.join(tmpDir, stamp + '.exe');
  fs.writeFileSync(src, code);
  const failAborted = () => {
    try { fs.unlinkSync(src); } catch {}
    try { fs.unlinkSync(exe); } catch {}
    throw abortError();
  };

  const usePch = usesBits && await ensurePch();
  if (isAborted(signal)) failAborted();
  const pchFlags = usePch ? ['-H', '-include', 'pch.hpp'] : [];
  let r = await runCompiler([...BASE_FLAGS, ...pchFlags, '-o', exe, src], signal);
  if (r.aborted) failAborted();
  if (usePch && !r.timeout) {
    // GCC 的 -H 用 x 标记不兼容的预编译头，用 ! 标记已加载的预编译头。
    // 损坏文件也可能在读取时直接报错。只有这两种情况需要丢弃缓存。
    const rejected = /^x[ \t]+(?:[^\r\n]*[\\/])?pch\.hpp\.gch[ \t]*\r?$/m.test(r.err);
    const readFailed = /while reading precompiled header/i.test(r.err);
    if (rejected || readFailed) {
      try { fs.unlinkSync(PCH_GCH); } catch {}
      if (r.code !== 0) r = await runCompiler([...BASE_FLAGS, '-o', exe, src], signal);
      if (r.aborted) failAborted();
    } else {
      r.err = r.err.replace(/^![ \t]+(?:[^\r\n]*[\\/])?pch\.hpp\.gch[ \t]*\r?\n/gm, '');
    }
  }
  try { fs.unlinkSync(src); } catch {}
  if (isAborted(signal)) {
    try { fs.unlinkSync(exe); } catch {}
    throw abortError();
  }
  if (r.code !== 0) {
    try { fs.unlinkSync(exe); } catch {}
    return { ok: false, ce: r.err, ms: Date.now() - t0 };
  }

  // 缓存必须**原子写入**：以前是直接 copyFileSync 到最终路径，进程若在拷贝中途被杀
  // （或磁盘写满），缓存里就会留下半截 exe；而取用时只判断「文件存在」就复用，
  // 于是正确的代码会被判成「运行内部错误」。改成先写同目录临时名再 rename——
  // 同卷 rename 是原子的，读到的要么是完整的旧文件、要么是完整的新文件，不存在半截态。
  let tmpCache = null;
  try {
    tmpCache = cached + ".tmp-" + stamp;
    fs.copyFileSync(exe, tmpCache);
    fs.renameSync(tmpCache, cached);   // Windows 上也会覆盖已存在的目标
    tmpCache = null;
    pruneCache();
  } catch {
    if (tmpCache) { try { fs.unlinkSync(tmpCache); } catch {} }   // 失败别留垃圾
  }
  return { ok: true, exe, fromCache: false, ms: Date.now() - t0 };
}

// ── 编译报错可读化：提取 文件:行:列: 级别: 信息，去掉模板长篇噪声 ──
function cleanCe(raw) {
  const text = String(raw || '').replace(/\u001b\[[0-9;]*m/g, '');
  const re = /^(.+?):(\d+):(\d+):\s*(fatal error|error|warning|note):\s*(.*)$/;
  // 任何「文件:行」引用，用来记住用户文件的最后位置——模板报错时它是唯一线索
  const anyRef = /^\s*"?([^"\n]*?\.cpp)"?:(\d+):(\d+):/;
  const items = [];
  const seen = new Set();
  let lastUser = null;   // { line, col } 最近一次「用户文件:行」
  for (const line of text.split(/\r?\n/)) {
    const ref = line.match(anyRef);
    if (ref && !/pch\.hpp/i.test(ref[1])) lastUser = { line: +ref[2], col: +ref[3] };
    const m = line.match(re);
    if (!m) continue;
    const isUser = /\.cpp$/i.test(m[1]) && !/pch\.hpp/i.test(m[1]);
    const key = m[2] + ':' + m[3] + ':' + m[4] + ':' + m[5];
    if (seen.has(key)) continue;
    seen.add(key);
    const it = { line: +m[2], col: +m[3], level: m[4].replace('fatal error', 'error'), msg: m[5], user: isUser };
    // 报错落在标准库/模板头里时，把最近一次用户文件的「实例化自这里」带上，
    // 否则用户只会看到一串「标准库内部」而不知道自己哪一行写错了
    if (!isUser && lastUser) it.via = lastUser.line;
    items.push(it);
    if (items.length >= 10) break;
  }
  let friendly;
  if (items.length) {
    friendly = items.map(it => (it.user ? '第 ' + it.line + ' 行' : (it.via ? '第 ' + it.via + ' 行（模板展开自这里）' : '标准库内部')) + ' · ' + it.level + '：' + it.msg).join('\n');
  } else {
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    friendly = (lines.slice(0, 5).join('\n') || '编译失败').slice(0, 800);
  }
  return { items, friendly, raw: text.slice(0, 6000) };
}

// ── 判题（串行队列，避免并发编译打架）──
let chain = Promise.resolve();
function enqueue(fn) {
  const run = chain.then(fn);
  chain = run.catch(() => {});     // 队列自身保持健康；失败交给调用方处理（否则调用方只会拿到 undefined）
  return run;
}
function abortError() {
  const error = new Error('运行已取消');
  error.name = 'AbortError';
  error.code = 'ABORT_ERR';
  return error;
}
function isAborted(signal) { return !!(signal && signal.aborted); }

const LIVE_CASE_PREVIEW = 900, HISTORY_CASE_PREVIEW = 600;
const inputFingerprint = input => crypto.createHash('sha256').update(input).digest('hex');

function setCasePreview(record, field, value, limit, wasTruncated = false) {
  const text = String(value ?? '');
  record[field] = text.slice(0, limit);
  record[field + '_truncated'] = wasTruncated || text.length > limit;
}

// 判题请求仍按接收顺序执行。同一份程序的独立用例按机器余量并行，返回顺序固定。
function caseConcurrency(size) {
  const cpus = Math.floor(os.availableParallelism() / 2);
  const memory = Math.floor(os.freemem() / (1024 ** 3));
  return Math.max(1, Math.min(size, cpus, memory, 4));
}

function discardExecutable(comp) {
  try { fs.unlinkSync(comp.exe); } catch {}
}

/* 选手程序超时后可能已经派生了子进程（system()/popen() 很常见）。只杀直接子进程时，
   孙进程还占着 stdout 管道，ChildProcess 的 'close' 永远不会来，整个串行判题队列会卡死。
   这里在 Windows 上连同进程树一起结束（与 stopCompiler 的做法一致）。 */
function killProgramTree(prog) {
  if (process.platform !== 'win32' || !prog.pid) { try { prog.kill('SIGKILL'); } catch {} return; }
  let tree;
  try { tree = spawn('taskkill.exe', ['/PID', String(prog.pid), '/T', '/F'], { stdio:'ignore', windowsHide:true }); }
  catch { try { prog.kill('SIGKILL'); } catch {} return; }
  const fallback = setTimeout(() => { try { prog.kill('SIGKILL'); } catch {} try { tree.kill(); } catch {} }, 2000);
  tree.once('error', () => { try { prog.kill('SIGKILL'); } catch {} });
  tree.once('close', () => clearTimeout(fallback));
}

function runProgram(comp, input, limit, cwd, judgeMode, signal) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const abortSignal = signal;
    if (isAborted(abortSignal)) {
      resolve({ out: { text: '', truncated: false }, err: { text: '', truncated: false },
        ms: 0, exitCode: null, signal: null, killed: false, cancelled: true });
      return;
    }
    let prog;
    try { prog = spawn(comp.exe, [], {cwd, windowsHide: true}); }
    catch (error) { reject(error); return; }

    const stdout = judgeMode ? captureRunOutput(prog.stdout, 5e6) : captureRunOutput(prog.stdout, 1_000_000);
    const stderr = captureRunOutput(prog.stderr, judgeMode ? 2000 : 20_000);
    let killed = false, cancelled = false, timer, exitFallback, settled = false;
    const onAbort = () => {
      if (settled) return;
      cancelled = true; killed = true;
      try { killProgramTree(prog); } catch {}
    };
    if (abortSignal) abortSignal.addEventListener('abort', onAbort, { once: true });
    function startTimer() {
      if (timer) return;
      timer = setTimeout(() => {
        killed = true;
        killProgramTree(prog);
      }, limit);
    }
    function clearTimers() {
      clearTimeout(timer);
      clearTimeout(bootGuard);
      clearTimeout(exitFallback);
    }
    function finish(exitCode, signal) {
      if (settled) return;
      settled = true;
      clearTimers();
      if (abortSignal) abortSignal.removeEventListener('abort', onAbort);
      resolve({out:stdout(), err:stderr(), ms:Math.round(performance.now() - start), exitCode, signal, killed, cancelled});
    }
    const bootGuard = setTimeout(startTimer, 2000);
    prog.once('spawn', startTimer);
    prog.stdin.on('error', () => {});
    prog.once('error', error => {
      if (settled) return;
      settled = true;
      clearTimers();
      if (abortSignal) abortSignal.removeEventListener('abort', onAbort);
      reject(error);
    });
    prog.once('exit', (exitCode, signal) => {
      // 正常情况下 'close' 紧随 'exit' 之后；若还有孙进程占着输出管道，
      // 'close' 可能永远不来——等 1.5 秒后主动断开流并结算，别让整个队列陪葬。
      exitFallback = setTimeout(() => {
        try { prog.stdout.destroy(); prog.stderr.destroy(); } catch {}
        finish(exitCode, signal);
      }, 1500);
    });
    prog.once('close', finish);
    prog.stdin.end(input);
  });
}

function launchError(comp, error) {
  if (!comp.fromCache) return '程序无法启动：' + error.message;
  discardExecutable(comp);
  return '程序无法启动：编译缓存里的可执行文件无法使用。已清除缓存，请重试。';
}

function removeCaseDirectory(dir) {
  try {
    // 常规 stdin/stdout 程序不写文件。若产生了临时文件，只清理本次创建的目录。
    fs.rmdirSync(dir);
  } catch (error) {
    if (error.code !== 'ENOTEMPTY') return;
    try {
      const real = fs.realpathSync(dir);
      if (real === dir && path.dirname(real) === fs.realpathSync(tmpDir) && path.basename(real).startsWith('case-')) {
        removeTree(real);
      }
    } catch (cleanupError) { logErr('清理用例临时目录失败', cleanupError); }
  }
}

async function runCase(comp, test, limit, index) {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'case-'));
  let result;
  try {
    result = await runProgram(comp, test.input, limit, dir, true);
  } catch (error) {
    throw new Error(launchError(comp, error), {cause:error});
  } finally {
    removeCaseDirectory(dir);
  }

  const {out, err, ms, exitCode, signal, killed} = result;
  let status, mismatch;
  if (killed) status = 'TLE';
  else if (exitCode !== 0) status = 'RE';
  else if (out.truncated) status = 'WA';
  else {
    mismatch = outputMismatch(out.text, test.output);
    status = mismatch ? 'WA' : 'AC';
  }
  const record = {name:test.name, status, time_ms:ms, sample:!!test.sample};
  if (status === 'AC') return record;
  record.case_index = index;
  setCasePreview(record, 'got', out.text, LIVE_CASE_PREVIEW, out.truncated);
  if (out.truncated) record.output_limit = true;
  if (mismatch) record.mismatch = mismatch;
  if (status === 'RE') {
    record.exit_code = exitCode;
    record.signal = signal || null;
    if (err.text) setCasePreview(record, 'stderr', err.text, LIVE_CASE_PREVIEW, err.truncated);
  }
  return record;
}

async function runCases(comp, tests, limit, retry) {
  const width = caseConcurrency(tests.length);
  const results = new Array(tests.length);
  let next = 0, failed;
  async function worker() {
    while (!failed && next < tests.length) {
      const index = next++;
      try {
        results[index] = await runCase(comp, tests[index], limit, retry ? retry.index : index);
      } catch (error) {
        // 已启动的其他用例退出后才能清理本次编译的程序。
        failed = error;
      }
    }
  }
  await Promise.all(Array.from({length:width}, worker));
  if (failed) throw failed;

  let details = 0;
  for (let i = 0; i < results.length; i++) {
    const test = tests[i];
    // 并发占用可能使临界程序超时，按同一时限单独核实。
    if (width > 1 && results[i].status === 'TLE') {
      results[i] = await runCase(comp, test, limit, i);
    }
    const item = results[i];
    if (item.status === 'AC') continue;
    if (++details > 3) {
      const {name, status, time_ms, sample} = item;
      results[i] = {name, status, time_ms, sample};
      continue;
    }
    setCasePreview(item, 'input', test.input, LIVE_CASE_PREVIEW);
    setCasePreview(item, 'expected', test.output, LIVE_CASE_PREVIEW);
    item.input_sha256 = inputFingerprint(test.input);
    item.expected_sha256 = inputFingerprint(test.output);
  }
  return results;
}

async function judge(id, code, retry = null) {
  sweepStaleJudgeFiles();
  let p;
  try { p = loadProblem(id); }
  catch (error) { return {verdict:'IE', ce:'无法读取题目数据：' + error.message, cases:[]}; }

  // 在队列实际开始时验证用例，始终使用题库中的完整输入和期望输出。
  const retryTest = retry && p.tests[retry.index];
  if (retry && (!retryTest || inputFingerprint(retryTest.input) !== retry.hash ||
      (retry.expectedHash && inputFingerprint(retryTest.output) !== retry.expectedHash))) {
    throw requestError(409, '该组数据已变更，请重新提交判题。');
  }
  const tests = retry ? [retryTest] : p.tests;
  const start = performance.now();
  let comp;
  try {
    comp = await compileCode(code);
    if (!comp.ok) {
      const c = cleanCe(comp.ce);
      const noCompiler = /编译器启动失败/.test(String(comp.ce || ''));
      return {verdict:noCompiler ? 'IE' : 'CE', ce:c.friendly, ce_items:c.items, ce_raw:c.raw, cases:[], compile_ms:comp.ms};
    }
    const cases = await runCases(comp, tests, Math.max(200, p.time_limit_ms || 1000), retry);
    const firstBad = cases.find(item => item.status !== 'AC');
    const runMs = cases.reduce((max, item) => item.status === 'TLE' ? max : Math.max(max, item.time_ms), 0);
    return {
      verdict:firstBad?.status ?? 'AC', cases, total_ms:Math.round(performance.now() - start),
      run_ms:runMs, compile_ms:comp.ms, cached:!!comp.fromCache
    };
  } catch (error) {
    return {verdict:'IE', ce:'判题内部错误：' + error.message, cases:[]};
  } finally {
    if (comp?.ok && !comp.fromCache) discardExecutable(comp);
  }
}

// ── 自测运行：用自定义输入跑一次，只看输出/耗时/退出码（不判题、不计入提交记录）──
function captureRunOutput(stream, limit) {
  let text = '', truncated = false;
  stream.setEncoding('utf8');
  stream.on('data', chunk => {
    if (truncated) return;
    const room = limit - text.length;
    truncated = chunk.length > room;
    const prefix = truncated ? chunk.slice(0, room).replace(/[\uD800-\uDBFF]$/, '') : chunk;
    text += prefix;
  });
  return () => ({text, truncated});
}

async function runOnce(id, code, input, signal) {
  if (isAborted(signal)) return {ok:false, cancelled:true};
  sweepStaleJudgeFiles();
  let p;
  try { p = loadProblem(id); }
  catch (error) { return {ok:false, error:'无法读取题目数据：' + error.message}; }
  if (isAborted(signal)) return {ok:false, cancelled:true};
  let comp;
  try {
    comp = await compileCode(code, signal);
    if (isAborted(signal)) return {ok:false, cancelled:true};
    if (!comp.ok) {
      const c = cleanCe(comp.ce);
      return {ok:false, ce:c.friendly, ce_items:c.items, compile_ms:comp.ms};
    }
    const limit = Math.max(1000, p.time_limit_ms || 1000);
    const result = await runProgram(comp, input || '', limit, tmpDir, false, signal);
    if (result.cancelled || isAborted(signal)) return {ok:false, cancelled:true};
    const {out, err, ms, exitCode, signal: exitSignal, killed} = result;
    return {
      ok:true, out:out.text, err:err.text, out_truncated:out.truncated, err_truncated:err.truncated,
      ms, limit_ms:limit, exit_code:exitCode, signal:exitSignal || null, tle:killed,
      compile_ms:comp.ms, cached:!!comp.fromCache
    };
  } catch (error) {
    if (isAborted(signal) || (error && error.name === 'AbortError')) return {ok:false, cancelled:true};
    return {ok:false, error:comp?.ok ? launchError(comp, error) : '运行内部错误：' + error.message};
  } finally {
    if (comp?.ok && !comp.fromCache) discardExecutable(comp);
  }
}

// ── HTTP ──
function send(res, code, body, type) {
  res.writeHead(code, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Resource-Policy': 'same-origin'
  });
  res.end(body);
}
function sendJson(res, code, obj) { send(res, code, JSON.stringify(obj)); }

// 读取 JSON 请求体。超过 limit 时**不再缓冲**（内存有界），但要把请求读完并回一个明确错误——
// 直接 destroy 会让浏览器只看到「网络错误」，学生根本不知道是输入太大。
function readJsonBody(req, res, limit, cb, tooBigMessage) {
  const chunks = [];
  let bytes = 0, tooBig = false;
  req.on('data', d => {
    if (tooBig) return;
    const chunk = Buffer.isBuffer(d) ? d : Buffer.from(d);
    bytes += chunk.length;
    if (bytes > limit) { tooBig = true; chunks.length = 0; return; }
    chunks.push(chunk);
  });
  req.on('end', () => {
    if (tooBig) {
      sendJson(res, 413, { ok: false, error: tooBigMessage || '请求体过大：代码或自测输入超出长度上限，请精简后重试。' });
      return;
    }
    const body = Buffer.concat(chunks).toString('utf8');
    let obj = null;
    try { obj = JSON.parse(body); } catch {}
    // cb 在 'end' 事件里同步执行，抛错不会回到 route() 的 try/catch；
    // 不接住的话只会进 uncaughtException 日志，而浏览器一直转圈等响应。
    try { cb(obj); }
    catch (e) {
      logErr('处理请求体异常', e);
      try { if (!res.headersSent) sendJson(res, 500, { error: '服务内部错误，请重试。' }); } catch {}
    }
  });
  req.on('error', () => {});
}

// ── 日志（便于排查异常，服务本身不因单个请求出错而退出）──
const LOG = path.join(DATA_DIR, 'server.log');
function logErr(msg, e) {
  const line = '[' + new Date().toLocaleString('zh-CN', { hour12: false }) + '] ' + msg +
    (e ? ' :: ' + (e && (e.stack || e.message) ? (e.stack || e.message) : e) : '') + '\n';
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 1024 * 1024) fs.writeFileSync(LOG, '');   // 日志别无限长大
    fs.appendFileSync(LOG, line);
  } catch {}
  console.error(line.trim());
}

const server = http.createServer((req, res) => {
  try { route(req, res); }
  catch (e) {
    logErr('请求处理异常 ' + req.method + ' ' + req.url, e);
    try { sendJson(res, 500, { error: '服务内部错误，请稍后重试；详情已记录到本机日志。' }); } catch {}
  }
});

// 兜底：未捕获异常/未处理拒绝只记日志，服务继续运行（否则一次意外就要重启）
process.on('uncaughtException', e => logErr('未捕获异常（服务继续运行）', e));
process.on('unhandledRejection', e => logErr('未处理的 Promise 拒绝（服务继续运行）', e));

function firstBadCase(cases) {
  const c = cases.find(x => x.status !== 'AC');
  if (!c) return undefined;
  const detail = { name:c.name, status:c.status, time_ms:c.time_ms, sample:!!c.sample };
  for (const field of ['input', 'expected', 'got']) {
    setCasePreview(detail, field, c[field], HISTORY_CASE_PREVIEW, c[field + '_truncated']);
  }
  if (c.input_sha256) {
    detail.case_index = c.case_index;
    detail.input_sha256 = c.input_sha256;
    detail.expected_sha256 = c.expected_sha256;
  }
  if (c.mismatch) detail.mismatch = c.mismatch;
  if (c.output_limit) detail.output_limit = true;
  if (c.status === 'RE') {
    detail.exit_code = c.exit_code;
    detail.signal = c.signal || null;
    setCasePreview(detail, 'stderr', c.stderr, 400, c.stderr_truncated);
  }
  return detail;
}

function requestError(status, message) {
  return Object.assign(new Error(message), { status });
}

async function judgeSubmission(id, code, pending) {
  let clearMarker = false;
  try {
    const result = await judge(id, code);
    if (result.verdict === 'IE') {
      clearMarker = true;
      return { ...result, saved: true, recorded: false };
    }
    if (!pending) return { ...result, saved: false, recorded: false };

    const { entry, token, file } = pending;
    const record = {
      verdict: result.verdict,
      time: entry.time,
      submission_id: token,
      ...(entry.sessionId && { sessionId: entry.sessionId }),
      cases: result.cases.length,
      max_ms: Math.max(0, ...result.cases.map(c => c.time_ms)),
      compile_ms: result.compile_ms,
      cached: !!result.cached,
      code,
      ce: result.verdict === 'CE' ? String(result.ce || '').slice(0, 600) : undefined,
      ce_items: result.verdict === 'CE' ? (result.ce_items || []).slice(0, 5) : undefined,
      fail: firstBadCase(result.cases)
    };
    let markerWritten = false;
    // 所有提交都先把完整判题结果写回登记，再尝试写历史。
    // 另一实例或重启后的恢复流程可沿用接收时间、提交编号和完整结果补记。
    try {
      writeJsonAtomic(file, { ...entry, record });
      markerWritten = true;
    } catch (error) { logErr('保存待补记提交失败 ' + id, error); }
    try {
      await withHistoryLock(() => appendHistoryLocked(id, record, true));
      clearMarker = true;
      return { ...result, saved: true, recorded: true, submission_id: token };
    } catch (error) {
      logErr((/^(zz|__)/.test(id) ? '[探针] ' : '') + '写提交记录失败', error);
      return {
        ...result, saved: false, recorded: false, submission_id: token,
        ...(entry.sessionId && markerWritten && { mockPending: true })
      };
    }
  } finally {
    if (pending) {
      if (clearMarker) removePendingMarker(pending.file);
      await releaseLocalLock(pending.lock);
    }
  }
}

function mockRosters(problems, broken) {
  const sets = new Map([...OFFICIAL_ROSTERS].map(([set, ids]) => [set, new Set(ids)]));
  for (const {id, set} of problems.concat(broken)) {
    if (typeof set !== 'string' || !set.trim() || OFFICIAL_IDS.has(id)) continue;
    if (!sets.has(set)) sets.set(set, new Set());
    sets.get(set).add(id);
  }
  return sets;
}

function mockProblems(set, problemIds) {
  let ids = problemIds;
  if (!ids) {
    const {problems, broken} = readCatalog();
    ids = [...(mockRosters(problems, broken).get(set) || [])].sort(compareProblemIds);
  }
  if (!ids.length) return { error: '找不到本场模考的套卷。' };
  const problems = [];
  for (const id of ids) {
    const result = readProblem(id);
    if (!result.ok) {
      return { error: id + (result.reason === 'malformed' ? ' 的题目文件有问题：' + result.detail : ' 的题目文件缺失') + '，请修复后重试。' };
    }
    if (result.data.set !== set) return { error: id + ' 的套卷归属已变化，请恢复后重试。' };
    problems.push(result.data);
  }
  return { problems };
}

const MAX_MOCK_TIME = 8.64e15;
function validMockDuration(start, durMs) {
  return Number.isSafeInteger(durMs) && durMs > 0 && start + durMs <= MAX_MOCK_TIME;
}
function validMockRoster(ids) {
  return Array.isArray(ids) && ids.length > 0 && ids.every(id => typeof id === 'string' && /^[\w-]+$/.test(id)) &&
    new Set(ids).size === ids.length;
}
function mockSessionFile(id) {
  return path.join(MOCK_SESSIONS_DIR, id + '.json');
}

function createMockSession(set, durMs) {
  const start = Date.now();
  if (!validMockDuration(start, durMs)) throw requestError(400, '请选择有效的模考时长。');
  const roster = mockProblems(set);
  if (roster.error) throw requestError(409, roster.error);
  const session = { sessionId: crypto.randomUUID(), set, start, durMs, problemIds: roster.problems.map(p => p.id) };
  fs.mkdirSync(MOCK_SESSIONS_DIR, { recursive: true });
  writeJsonAtomic(mockSessionFile(session.sessionId), session);
  return session;
}

function readMockSession(id) {
  let session;
  try { session = JSON.parse(fs.readFileSync(mockSessionFile(id), 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') throw requestError(404, '找不到本场模考记录。请在保存该场次的项目中继续。');
    throw error;
  }
  if (session?.sessionId !== id || typeof session.set !== 'string' ||
      !Number.isSafeInteger(session.start) || session.start < 0 || !validMockDuration(session.start, session.durMs) ||
      !validMockRoster(session.problemIds) || (session.end !== undefined &&
        (!Number.isSafeInteger(session.end) || session.end < session.start || session.end > session.start + session.durMs))) {
    throw new Error('模考场次文件损坏');
  }
  return session;
}

function closeMockSession(id, end) {
  const session = readMockSession(id);
  if (session.end === undefined) {
    if (end < session.start) throw requestError(400, '模考截止时间早于开考时间。');
    session.end = Math.min(end, session.start + session.durMs, Date.now());
    if (session.end < session.start) throw requestError(409, '判题服务时间早于开考时间，请校正时间后重试。');
    writeJsonAtomic(mockSessionFile(id), session);
  }
  return session;
}

const MOCK_SETTLEMENT_WAIT_MS = 15000;
async function settleMock(request) {
  let session = request.sessionId ? null : request;
  const deadline = performance.now() + MOCK_SETTLEMENT_WAIT_MS;
  const withCutoff = result => session?.sessionId
    ? { ...result, sessionId: session.sessionId, end: session.end }
    : result;
  try {
    do {
      const result = await withHistoryLock(async scope => {
        session ??= closeMockSession(request.sessionId, request.end);
        const roster = mockProblems(session.set, session.problemIds);
        if (roster.error) return roster;
        // 兼容旧场次的毫秒级窗口。新场次已在同一把锁下固定早交截止时间。
        if (!session.sessionId && Date.now() <= session.end) return null;
        const ids = new Set(roster.problems.map(p => p.id));
        const pending = await checkPendingSubmissions(scope, ids, session);
        if (pending.error) return pending;
        return pending.waiting ? null : summarizeMock(session, roster.problems);
      }, deadline);
      if (result) return withCutoff(result);
      const remaining = deadline - performance.now();
      if (remaining <= 0) break;
      await delay(Math.min(100, remaining));
    } while (performance.now() < deadline);
  } catch (error) {
    if (error.code !== 'OJ_HISTORY_BUSY') throw error;
  }
  return withCutoff({ error: '仍有本场提交待确认，请保留当前截止时间并重试结算。' });
}

async function readMockProgress(params) {
  const sessionId = params.get('sessionId');
  const session = sessionId === null ? {
    set: params.get('set'), start: Number(params.get('start')), durMs: Number(params.get('durMs')),
    end: params.has('end') ? Number(params.get('end')) : undefined,
    problemIds: params.has('ids') ? params.get('ids').split(',') : undefined
  } : null;
  if (sessionId !== null && !isUuid(sessionId)) throw requestError(400, '本场模考的编号无效。');
  if (session && (!session.set?.trim() || !params.has('start') || !Number.isSafeInteger(session.start) ||
      session.start < 0 || session.start > Date.now() || !validMockDuration(session.start, session.durMs) ||
      (session.end !== undefined && (!Number.isSafeInteger(session.end) || session.end < session.start)) ||
      (session.problemIds !== undefined && !validMockRoster(session.problemIds)))) {
    throw requestError(400, '模考进度的场次或时间无效。');
  }
  return withHistoryLock(() => {
    const current = session ?? readMockSession(sessionId);
    const roster = mockProblems(current.set, current.problemIds);
    if (roster.error) return roster;
    const end = Math.max(current.start, Math.min(current.end ?? Infinity, current.start + current.durMs, Date.now()));
    const progress = summarizeMock({...current, end}, roster.problems);
    return sessionId === null ? progress : {...progress, sessionId, closed:current.end !== undefined};
  });
}

function summarizeMock({ set, start, end, sessionId }, probs) {
  const { totals } = readTotals();
  const rows = [];
  for (const p of probs) {
    const { records, broken } = readHistory(p.id);
    if (broken) return { error: p.id + ' 的提交记录损坏，暂时无法准确结算。' };
    const olderCount = historyProgress(records, totals[p.id]).n - records.length;
    let archived = [];
    if (olderCount > 0) {
      let events;
      try { events = readMockEvents(p.id); }
      catch { return { error: p.id + ' 的模考计分记录损坏，暂时无法准确结算。' }; }
      archived = Array.from(events.values()).filter(event => event.attempt <= olderCount);
      // 升级前已淘汰的提交无法补回。用连续记录确认本场开考时间是否落在可计分范围内。
      let missing = olderCount, oldest = records.at(-1);
      while (events.has(missing)) oldest = events.get(missing--);
      if (missing > 0 && (!oldest || oldest.time >= start)) {
        return { error: p.id + ' 有升级前已超出存档上限的提交，本场无法准确结算。' };
      }
    }
    const belongs = rec => rec.sessionId === sessionId && rec.time >= start && rec.time <= end;
    const inWindow = records.filter(belongs).concat(archived.filter(belongs).map(({time, verdict}) => ({time, verdict})));
    const firstAC = inWindow.reduce((earliest, rec) => rec.verdict === 'AC' ? Math.min(earliest, rec.time) : earliest, Infinity);
    const lastFail = inWindow.reduce((latest, rec) =>
      rec.verdict !== 'AC' && (!latest || rec.time > latest.time) ? rec : latest, null);
    const ac = Number.isFinite(firstAC);
    rows.push({
      id: p.id, title: p.id + ' ' + p.title, ac, attempts: inWindow.length,
      acAt: ac ? firstAC - start : null,
      failAt: lastFail?.time ?? null, fail_submission_id: lastFail?.submission_id ?? null,
      hasFail: !!(lastFail?.ce || lastFail?.fail),
      failArchived: !!lastFail && lastFail.submission_id == null
    });
  }
  return { set, start, end, rows, acCount: rows.filter(row => row.ac).length, total: rows.length };
}

// ── 更新检查：比较 package.json 版本与 GitHub 最新 Release；只做只读 GET，不落盘、不发送本地数据 ──
const UPDATE_TIMEOUT_MS = 8000;
const UPDATE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const UPDATE_ERROR_TTL_MS = 5 * 60 * 1000;
let updateCache = { data: null, at: 0 };

function updateVersionParts(value) {
  const m = String(value == null ? '' : value).trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] || ''];
}
function comparePrerelease(a, b) {
  const left = a.split('.'), right = b.split('.');
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if (i >= left.length) return -1;
    if (i >= right.length) return 1;
    const l = left[i], r = right[i];
    if (l === r) continue;
    const lNum = /^\d+$/.test(l), rNum = /^\d+$/.test(r);
    if (lNum && rNum) {
      const ln = Number(l), rn = Number(r);
      if (ln !== rn) return ln > rn ? 1 : -1;
      return l.length > r.length ? 1 : -1;
    }
    if (lNum !== rNum) return lNum ? -1 : 1;
    return l > r ? 1 : -1;
  }
  return 0;
}
function compareUpdateVersions(a, b) {
  const pa = updateVersionParts(a), pb = updateVersionParts(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  if (pa[3] === pb[3]) return 0;
  if (!pa[3]) return 1;
  if (!pb[3]) return -1;
  return comparePrerelease(pa[3], pb[3]);
}
function updateReleaseUrl(tag) {
  return 'https://github.com/' + UPDATE_REPO + '/releases/tag/' + encodeURIComponent(tag);
}
function safeUpdateAssetUrl(url) {
  if (typeof url !== 'string') return null;
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && u.hostname === 'github.com' && u.pathname.startsWith('/' + UPDATE_REPO + '/releases/download/')) return u.toString();
    // 仅自动化测试可显式放开本机 mock 资产地址；默认严格只接受 GitHub Release 下载 URL。
    if (process.env.OJ_UPDATE_TEST_ALLOW_LOCAL_ASSET === '1' && u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) return u.toString();
  } catch {}
  return null;
}
async function fetchLatestUpdate() {
  const base = { ok: true, currentVersion: VERSION, checkedAt: Date.now(), cached: false };
  let upstream, raw;
  try {
    upstream = await fetch(UPDATE_API_BASE + '/repos/' + UPDATE_REPO + '/releases/latest', {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(UPDATE_TIMEOUT_MS),
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ecnu-oj-update-check', 'X-GitHub-Api-Version': '2022-11-28' }
    });
    raw = await upstream.text();
  } catch (error) {
    const timedOut = !!(error && (error.name === 'TimeoutError' || error.name === 'AbortError'));
    return { ...base, ok: false, error: timedOut ? '连接 GitHub 更新服务超时（8 秒），请稍后重试。' : '无法连接 GitHub 更新服务，请检查网络后重试。' };
  }
  if (upstream.status === 404) {
    return { ...base, latestVersion: null, hasUpdate: false, releaseUrl: 'https://github.com/' + UPDATE_REPO + '/releases' };
  }
  if (!upstream.ok) {
    return { ...base, ok: false, error: 'GitHub 更新服务返回 HTTP ' + upstream.status + '（可能是访问频率限制），请稍后再试。' };
  }
  let data;
  try { data = JSON.parse(raw); } catch { return { ...base, ok: false, error: 'GitHub 更新服务返回了无法解析的内容。' }; }
  const tag = data && typeof data.tag_name === 'string' ? data.tag_name.trim() : '';
  if (!tag) return { ...base, ok: false, error: 'GitHub 更新信息缺少版本号。' };
  const latestVersion = tag.replace(/^v/i, '');
  const cmp = compareUpdateVersions(latestVersion, VERSION);
  if (cmp === null) return { ...base, ok: false, error: '无法比较版本号（当前 ' + VERSION + '，最新 ' + tag + '）。' };
  let exeUrl = null, zipUrl = null, exeAsset = null, checksumUrl = null;
  const assets = Array.isArray(data.assets) ? data.assets : [];
  for (const asset of assets) {
    if (!asset || typeof asset.name !== 'string' || !asset.browser_download_url) continue;
    const safe = safeUpdateAssetUrl(asset.browser_download_url);
    if (!safe) continue;
    if (!exeAsset && /\.exe$/i.test(asset.name)) { exeAsset = asset; exeUrl = safe; }
    if (!zipUrl && /\.zip$/i.test(asset.name)) zipUrl = safe;
  }
  if (exeAsset) {
    for (const asset of assets) {
      if (asset && asset.name === exeAsset.name + '.sha256' && asset.browser_download_url) {
        const safe = safeUpdateAssetUrl(asset.browser_download_url);
        if (safe) { checksumUrl = safe; break; }
      }
    }
  }
  let exeSha256 = null;
  if (exeAsset && typeof exeAsset.digest === 'string') {
    const m = exeAsset.digest.match(/^sha256:([0-9a-fA-F]{64})$/);
    if (m) exeSha256 = m[1].toLowerCase();
  }
  const exeSize = exeAsset && Number.isSafeInteger(exeAsset.size) && exeAsset.size > 0 ? exeAsset.size : null;
  const downloadUrl = exeUrl || zipUrl || null;
  const desktopLauncher = typeof process.env.OJ_EXE_LAUNCHER === 'string' && !!process.env.OJ_EXE_LAUNCHER;
  return {
    ...base, latestVersion, latestTag: tag, hasUpdate: cmp > 0,
    releaseName: typeof data.name === 'string' ? data.name.slice(0, 200) : '',
    publishedAt: typeof data.published_at === 'string' ? data.published_at : null,
    releaseUrl: updateReleaseUrl(tag), downloadUrl, exeUrl, zipUrl,
    exeName: exeAsset ? exeAsset.name : null, exeSize: exeSize, exeSha256, checksumUrl,
    selfUpdate: !!(desktopLauncher && exeUrl && hasSelfUpdateDigest(exeSha256, checksumUrl)),
    notes: typeof data.body === 'string' ? data.body.slice(0, 1200) : ''
  };
}
function hasSelfUpdateDigest(exeSha256, checksumUrl) {
  return typeof exeSha256 === 'string' && /^[0-9a-f]{64}$/.test(exeSha256) || typeof checksumUrl === 'string';
}
async function getUpdateInfo(force = false) {
  const now = Date.now();
  const ttl = updateCache.data && updateCache.data.ok ? UPDATE_CACHE_TTL_MS : UPDATE_ERROR_TTL_MS;
  if (!force && updateCache.data && now - updateCache.at < ttl) return { ...updateCache.data, cached: true };
  const data = await fetchLatestUpdate();
  updateCache = { data, at: Date.now() };
  return { ...data, cached: false };
}

// ── 版内自更新（仅 Windows 便携 EXE）：下载新版 EXE → 校验 SHA256 → 备份旧 EXE → 替换 → 重启到新版本 ──
const SELF_UPDATE_MAX_BYTES = 100 * 1024 * 1024;
let selfUpdateState = { state: 'idle', targetVersion: '', receivedBytes: 0, totalBytes: 0, error: '', detail: '', updatedAt: Date.now() };
let selfUpdateBusy = false;
function selfUpdateSet(patch) { selfUpdateState = { ...selfUpdateState, ...patch, updatedAt: Date.now() }; }
function selfUpdatePublic() { return { ok: true, ...selfUpdateState, currentVersion: VERSION, canSelfUpdate: !!process.env.OJ_EXE_LAUNCHER }; }
function selfUpdateFail(error) { selfUpdateBusy = false; selfUpdateSet({ state: 'error', error: error && error.message ? error.message : String(error) }); }
async function resolveSelfUpdateSha(info) {
  if (typeof info.exeSha256 === 'string' && /^[0-9a-fA-F]{64}$/.test(info.exeSha256)) return info.exeSha256.toLowerCase();
  if (typeof info.checksumUrl === 'string' && info.checksumUrl) {
    let res, text;
    try { res = await fetch(info.checksumUrl, { redirect: 'error', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'ecnu-oj-updater' } }); text = await res.text(); }
    catch { throw new Error('下载更新校验文件失败，请检查网络后重试。'); }
    if (!res.ok) throw new Error('无法获取更新校验文件（HTTP ' + res.status + '）。');
    const m = String(text).match(/\b([0-9a-fA-F]{64})\b/);
    if (!m) throw new Error('更新校验文件格式无效，已取消版内更新。');
    return m[1].toLowerCase();
  }
  throw new Error('该版本没有提供可校验的 EXE 哈希，为安全起见已取消版内更新；请手动下载新版。');
}
async function waitForLauncherExit(timeoutMs = 8000) {
  const pid = Number(process.env.OJ_EXE_LAUNCHER_PID);
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return true;
  const deadline = Date.now() + Math.max(0, Math.min(30000, Number(timeoutMs) || 0));
  while (Date.now() < deadline) {
    let alive = true;
    try { process.kill(pid, 0); } catch (e) { alive = !!(e && e.code === 'EPERM'); }
    if (!alive) return true;
    await delay(200);
  }
  try { process.kill(pid, 0); return false; } catch (e) { return !(e && e.code === 'EPERM'); }
}
function pruneUpdateBackups(dir, keep = 3) {
  try {
    const files = fs.readdirSync(dir).filter(name => /^backup-.*\.exe$/i.test(name)).map(name => {
      let mtimeMs = 0; try { mtimeMs = fs.statSync(path.join(dir, name)).mtimeMs; } catch {}
      return { name, mtimeMs };
    }).sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const item of files.slice(Math.max(0, keep))) { try { removeFile(path.join(dir, item.name)); } catch {} }
  } catch {}
}
function cleanupUpdatesDir(dir) {
  try {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (/^download-.*\.exe$/i.test(name)) { try { removeFile(full); } catch {} }
      else if (/\.exe\.part$/i.test(name)) {
        try { if (Date.now() - fs.statSync(full).mtimeMs > 24 * 60 * 60 * 1000) removeFile(full); } catch {}
      }
    }
  } catch {}
  pruneUpdateBackups(dir, 3);
}
async function startSelfUpdate() {
  if (selfUpdateBusy) return;
  selfUpdateBusy = true;
  selfUpdateState = { state: 'checking', targetVersion: '', receivedBytes: 0, totalBytes: 0, error: '', detail: '', updatedAt: Date.now() };
  let downloadPath = null, partPath = null, stagingPath = null, backupPath = null, applied = false;
  try {
    const launcherEnv = process.env.OJ_EXE_LAUNCHER;
    if (!launcherEnv) throw new Error('当前是源码 / 浏览器运行方式，不支持版内直接更新；请手动下载新版。');
    const launcherPath = path.resolve(launcherEnv);
    if (!fs.existsSync(launcherPath)) throw new Error('找不到当前便携 EXE 文件，无法替换；请手动下载新版。');
    const info = await getUpdateInfo(true);
    if (!info.ok) throw new Error(info.error || '检查更新失败。');
    if (!info.hasUpdate || !info.latestVersion || !(compareUpdateVersions(info.latestVersion, VERSION) > 0)) throw new Error('当前已是最新版本，无需更新。');
    if (!info.exeUrl) throw new Error('该版本没有提供便携 EXE 资产，请手动下载新版或源码包。');
    const targetVersion = info.latestVersion;
    const expectedSha = await resolveSelfUpdateSha(info);
    const totalBytes = Number.isSafeInteger(info.exeSize) && info.exeSize > 0 ? info.exeSize : 0;
    selfUpdateSet({ state: 'downloading', targetVersion, totalBytes, receivedBytes: 0, detail: '正在下载新版 EXE…' });
    const updatesDir = path.join(DATA_DIR, 'updates');
    fs.mkdirSync(updatesDir, { recursive: true });
    cleanupUpdatesDir(updatesDir);
    const safeVer = String(targetVersion).replace(/[^\w.-]/g, '_');
    partPath = path.join(updatesDir, 'download-' + safeVer + '.exe.part');
    downloadPath = path.join(updatesDir, 'download-' + safeVer + '.exe');
    try { removeFile(partPath); } catch {}
    const res = await fetch(info.exeUrl, { redirect: 'follow', signal: AbortSignal.timeout(180000), headers: { 'User-Agent': 'ecnu-oj-self-update' } });
    if (!res.ok || !res.body) throw new Error('下载新版 EXE 失败（HTTP ' + res.status + '）。');
    const headerLen = Number(res.headers.get('content-length'));
    const enc = (res.headers.get('content-encoding') || '').toLowerCase();
    if (totalBytes && headerLen && (!enc || enc === 'identity') && headerLen !== totalBytes) throw new Error('下载服务器返回的文件大小与发布信息不一致，已取消更新。');
    const hash = crypto.createHash('sha256');
    let received = 0;
    const fd = fs.openSync(partPath, 'w');
    try {
      for await (const chunk of Readable.fromWeb(res.body)) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        received += buf.length;
        if (received > SELF_UPDATE_MAX_BYTES) throw new Error('新版 EXE 超过 100 MB 安全上限，已中止更新。');
        fs.writeSync(fd, buf); hash.update(buf);
        if (received - selfUpdateState.receivedBytes >= 262144 || received === totalBytes) selfUpdateSet({ receivedBytes: received });
      }
    } finally { try { fs.closeSync(fd); } catch {} }
    selfUpdateSet({ receivedBytes: received, totalBytes: totalBytes || received, state: 'verifying', detail: '正在校验更新文件…' });
    if (totalBytes && received !== totalBytes) throw new Error('下载文件大小不匹配（期望 ' + totalBytes + ' 字节，实际 ' + received + ' 字节），已取消更新。');
    const actualSha = hash.digest('hex');
    if (actualSha !== expectedSha) throw new Error('新版 EXE 的 SHA256 校验失败，已取消更新（未改动当前程序）。');
    const hdr = Buffer.alloc(2);
    const hfd = fs.openSync(partPath, 'r');
    try { fs.readSync(hfd, hdr, 0, 2, 0); } finally { fs.closeSync(hfd); }
    if (hdr[0] !== 0x4d || hdr[1] !== 0x5a) throw new Error('下载的新版文件不是有效的 Windows 可执行文件，已取消更新。');
    try { removeFile(downloadPath); } catch {}
    fs.renameSync(partPath, downloadPath); partPath = null;
    selfUpdateSet({ state: 'applying', detail: '正在备份并替换程序文件…' });
    backupPath = path.join(updatesDir, 'backup-' + VERSION.replace(/[^\w.-]/g, '_') + '-' + Date.now() + '.exe');
    fs.copyFileSync(launcherPath, backupPath);
    stagingPath = path.join(path.dirname(launcherPath), '.ecnu-oj-update-' + process.pid + '-' + Date.now() + '.exe');
    fs.copyFileSync(downloadPath, stagingPath);
    const verifyHash = crypto.createHash('sha256').update(fs.readFileSync(stagingPath)).digest('hex');
    if (verifyHash !== expectedSha) throw new Error('写入替换文件时校验失败，已取消更新（当前程序未改动）。');
    // 先等外层 C# 启动器完成对子进程的 5 秒等待并退出，避免不必要的 EXE 占用重试；仍保留 rename 重试兜底。
    selfUpdateSet({ detail: '等待外层启动器退出后替换程序文件…' });
    await waitForLauncherExit(Math.max(0, Number(process.env.OJ_EXE_UPDATE_LAUNCHER_WAIT_MS) || 8000));
    let replaced = false, lastErr = null;
    // 外层启动器可能在引擎启动后还等待最多 5 秒才退出；Windows 会短时间拒绝替换正在运行的 EXE，所以这里充分重试。
    for (let attempt = 0; attempt < 24 && !replaced; attempt++) {
      try { fs.renameSync(stagingPath, launcherPath); replaced = true; applied = true; }
      catch (e) { lastErr = e; await delay(Math.min(900, 300 + attempt * 60)); }
    }
    if (!replaced) throw new Error('无法替换当前 EXE：' + (lastErr && lastErr.message ? lastErr.message : '文件被占用') + '。当前程序未改动；可关闭占用程序后重试，或手动下载新版。');
    stagingPath = null;
    for (let i = 0; i < 5 && fs.existsSync(downloadPath); i++) { try { removeFile(downloadPath); } catch {} if (fs.existsSync(downloadPath)) await delay(120); }
    pruneUpdateBackups(updatesDir, 3);
    selfUpdateSet({ state: 'restarting', targetVersion, receivedBytes: received, totalBytes: totalBytes || received, detail: '已替换为新版 EXE，正在重启服务…', backupName: path.basename(backupPath) });
    if (process.env.OJ_EXE_UPDATE_NO_RESTART === '1') { selfUpdateSet({ state: 'restart-requested' }); selfUpdateBusy = false; return; }
    let child;
    try {
      child = spawn(launcherPath, [], { detached: true, stdio: 'ignore', windowsHide: false, env: { ...process.env, OJ_EXE_UPDATE_RESTART: '1' } });
      child.unref();
    } catch (e) { throw new Error('新版 EXE 已替换，但自动重启失败：' + e.message + '。请手动双击桌面快捷方式。'); }
    const shutdownDelay = Math.max(200, Number(process.env.OJ_EXE_UPDATE_RESTART_DELAY_MS) || 900);
    setTimeout(() => {
      try { server.closeAllConnections?.(); } catch {}
      try { server.close(() => process.exit(0)); } catch { process.exit(0); }
      setTimeout(() => process.exit(0), 1800).unref?.();
    }, shutdownDelay);
  } catch (error) {
    if (partPath) { try { removeFile(partPath); } catch {} }
    if (stagingPath) { try { removeFile(stagingPath); } catch {} }
    if (downloadPath && !applied) { try { removeFile(downloadPath); } catch {} }
    selfUpdateFail(error);
  }
}
// ── 完整学习档案：submissions 的导出 / 导入（本地 JSON，不含 localStorage；浏览器端负责合并）──
const ARCHIVE_SUBMISSIONS_KIND = 'ecnu-oj-submissions';
const ARCHIVE_MAX_FILES = 5000;
const ARCHIVE_EXPORT_MAX_BYTES = 40 * 1024 * 1024;
const ARCHIVE_IMPORT_MAX_BODY = 64 * 1024 * 1024;
const ARCHIVE_IMPORT_MAX_TOTAL = 50 * 1024 * 1024;
const ARCHIVE_IMPORT_MAX_FILE = 8 * 1024 * 1024;
const ARCHIVE_BACKUP_MAX = 20;

function archiveExcludedPath(rel) {
  const segments = rel.split('/');
  const last = segments[segments.length - 1].toLowerCase();
  return segments.some(segment => segment.toLowerCase() === '_pending-judges') ||
    last.endsWith('.tmp');
}

function archiveReadFailure(kind, rel, error) {
  const code = error && error.code ? error.code : 'UNKNOWN';
  return { status: 503, error: kind + (rel ? '：' + rel : '') + '（' + code + '）。' };
}

function buildSubmissionsArchiveLocked() {
  const files = [];
  let total = 0;
  const walk = (dir, rel) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
    catch (error) {
      if (error && error.code === 'ENOENT') return null;
      return archiveReadFailure('无法读取提交记录目录', rel, error);
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const childRel = rel ? rel + '/' + entry.name : entry.name;
      if (childRel.toLowerCase() === '.gitkeep' || archiveExcludedPath(childRel)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const err = walk(full, childRel);
        if (err) return err;
      } else if (entry.isFile()) {
        let content;
        try { content = fs.readFileSync(full, 'utf8'); }
        catch (error) {
          if (error && error.code === 'ENOENT') continue;
          return archiveReadFailure('无法读取提交记录文件', childRel, error);
        }
        const semantic = archiveFileSemantic(childRel);
        if (!semantic.ok) return { status: 422, error: semantic.error };
        const shapeError = archiveJsonShapeError(childRel, content, semantic);
        if (shapeError) return { status: 422, error: shapeError };
        const bytes = Buffer.byteLength(content, 'utf8');
        if (files.length >= ARCHIVE_MAX_FILES) return '提交记录超过 ' + ARCHIVE_MAX_FILES + ' 个文件，无法导出完整档案。';
        if (total + bytes > ARCHIVE_EXPORT_MAX_BYTES) return '提交记录超过 40 MB，无法导出完整档案。';
        total += bytes;
        files.push({ path: childRel, content });
      }
    }
    return null;
  };
  const err = walk(submissionsDir, '');
  if (err) return { ok: false, status: err.status || 413, error: err.error || err };
  return { ok: true, kind: ARCHIVE_SUBMISSIONS_KIND, version: 1, appVersion: VERSION, exportedAt: new Date().toISOString(), files };
}

function buildSubmissionsArchive() {
  return withHistoryLock(() => buildSubmissionsArchiveLocked());
}

function pruneArchiveBackups(dir, keep = ARCHIVE_BACKUP_MAX) {
  try {
    const files = fs.readdirSync(dir, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && /^\d{14}-[a-z0-9]{4}$/i.test(entry.name))
      .map(entry => {
        let mtimeMs = 0;
        try { mtimeMs = fs.statSync(path.join(dir, entry.name)).mtimeMs; } catch {}
        return { name: entry.name, mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));
    for (const item of files.slice(Math.max(0, keep))) {
      try { removeTree(path.join(dir, item.name)); } catch {}
    }
  } catch (error) {
    if (!error || error.code !== 'ENOENT') logErr('清理提交档案备份失败', error);
  }
}

function archiveFileSemantic(rel) {
  const segs = rel.split('/');
  const lowerSegs = segs.map(seg => seg.toLowerCase());
  const first = lowerSegs[0];
  if (lowerSegs.slice(1).some(seg => seg.startsWith('_'))) {
    return { ok: false, error: '档案包含未知的内部文件：' + rel.slice(0, 80) };
  }
  if (segs.length === 1 && first === '_totals.json') {
    if (rel !== '_totals.json') return { ok: false, error: '档案内部文件名大小写无效：' + rel };
    return { ok: true, type: 'object' };
  }
  if (first === '_mock-events') {
    if (segs.length !== 2 || segs[0] !== '_mock-events') return { ok: false, error: '档案模考计分目录或文件名无效：' + rel };
    return { ok: true, type: 'array' };
  }
  if (first === '_mock-sessions') {
    if (segs.length !== 2 || segs[0] !== '_mock-sessions') return { ok: false, error: '档案模考场次目录或文件名无效：' + rel };
    return { ok: true, type: 'object' };
  }
  if (first.startsWith('_')) return { ok: false, error: '档案包含未知的内部文件：' + rel.slice(0, 80) };
  return { ok: true, type: segs.length === 1 ? 'array' : 'object' };
}

function archiveJsonShapeError(rel, content, semantic) {
  let parsed;
  try { parsed = JSON.parse(content); }
  catch { return '档案里的文件不是有效的 JSON：' + rel; }
  if (semantic.type === 'array' && !Array.isArray(parsed)) return '档案里的文件必须是 JSON 数组：' + rel;
  if (semantic.type === 'object' && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) return '档案里的文件必须是 JSON 对象：' + rel;
  return null;
}

function validateSubmissionsArchive(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: '学习档案格式无效。' };
  if (body.kind !== ARCHIVE_SUBMISSIONS_KIND || body.version !== 1) return { ok: false, error: '不是本工作台导出的提交记录档案，或版本不受支持。' };
  if (!Array.isArray(body.files)) return { ok: false, error: '档案里缺少提交记录文件列表。' };
  if (body.files.length > ARCHIVE_MAX_FILES) return { ok: false, error: '档案里的提交记录文件过多（上限 ' + ARCHIVE_MAX_FILES + ' 个）。' };
  const seen = new Set();
  const clean = [];
  let total = 0;
  for (const item of body.files) {
    if (!item || typeof item.path !== 'string' || typeof item.content !== 'string') return { ok: false, error: '档案文件条目格式无效。' };
    const rel = item.path;
    const segs = rel.split('/');
    if (rel.length > 240 || !rel.endsWith('.json') || segs.some(seg => !seg || seg === '.' || seg === '..' || !/^[\w.-]+$/.test(seg)) || segs[0] === '_pending-judges') {
      return { ok: false, error: '档案包含不允许的文件路径：' + rel.slice(0, 80) };
    }
    const lowerSegs = segs.map(seg => seg.toLowerCase());
    const last = lowerSegs[lowerSegs.length - 1];
    if (lowerSegs.includes('_pending-judges') || last.endsWith('.tmp')) {
      return { ok: false, error: '档案包含不允许的临时或待判题文件：' + rel.slice(0, 80) };
    }
    const semantic = archiveFileSemantic(rel);
    if (!semantic.ok) return { ok: false, error: semantic.error };
    const pathKey = rel.toLowerCase();
    if (seen.has(pathKey)) return { ok: false, error: '档案包含重复的文件路径：' + rel };
    seen.add(pathKey);
    const chars = Buffer.byteLength(item.content, 'utf8');
    if (chars > ARCHIVE_IMPORT_MAX_FILE) return { ok: false, error: '档案里的文件过大（单个上限 8 MB）：' + rel };
    total += chars;
    if (total > ARCHIVE_IMPORT_MAX_TOTAL) return { ok: false, error: '档案内容过大（上限 50 MB）。' };
    const shapeError = archiveJsonShapeError(rel, item.content, semantic);
    if (shapeError) return { ok: false, error: shapeError };
    clean.push({ path: rel, content: item.content });
  }
  return { ok: true, files: clean };
}
function importSubmissionsArchiveLocked(files) {
  const archiveRoot = path.join(DATA_DIR, 'archive-backups');
  fs.mkdirSync(archiveRoot, { recursive: true });
  pruneArchiveBackups(archiveRoot);
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 6);
  const backupDir = path.join(archiveRoot, stamp);
  const temp = path.join(DATA_DIR, '.archive-import-' + process.pid + '-' + Date.now());
  let backed = false, installed = false;
  try {
    fs.mkdirSync(temp, { recursive: true });
    for (const item of files) {
      const dest = path.join(temp, ...item.path.split('/'));
      if (!dest.startsWith(temp + path.sep)) throw new Error('非法文件路径');
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, item.content, 'utf8');
    }
    fs.mkdirSync(path.dirname(submissionsDir), { recursive: true });
    if (fs.existsSync(submissionsDir)) { fs.renameSync(submissionsDir, backupDir); backed = true; }
    fs.renameSync(temp, submissionsDir);
    installed = true;
    if (typeof histCache !== 'undefined' && histCache && typeof histCache.clear === 'function') histCache.clear();
    pruneArchiveBackups(archiveRoot);
    return { ok: true, importedFiles: files.length, backupName: backed ? path.basename(backupDir) : null };
  } catch (e) {
    try { if (installed && fs.existsSync(submissionsDir)) removeTree(submissionsDir); } catch {}
    try { if (backed && !fs.existsSync(submissionsDir) && fs.existsSync(backupDir)) fs.renameSync(backupDir, submissionsDir); } catch {}
    try { removeTree(temp); } catch {}
    throw e;
  }
}

function importSubmissionsArchive(files) {
  return withHistoryLock(() => importSubmissionsArchiveLocked(files));
}
function rollbackImportedSubmissionsLocked(backupName) {
  const archiveRoot = path.join(DATA_DIR, 'archive-backups');
  if (typeof backupName !== 'string' || !/^\d{14}-[a-z0-9]{4}$/i.test(backupName)) {
    throw Object.assign(new Error('恢复前备份编号无效。'), { status: 400 });
  }
  const backupDir = path.join(archiveRoot, backupName);
  if (!fs.existsSync(backupDir)) {
    throw Object.assign(new Error('恢复前备份已不存在，无法自动回滚。'), { status: 404 });
  }
  const temp = path.join(DATA_DIR, '.archive-rollback-' + process.pid + '-' + Date.now());
  let movedCurrent = false, installed = false;
  try {
    if (fs.existsSync(submissionsDir)) { fs.renameSync(submissionsDir, temp); movedCurrent = true; }
    fs.renameSync(backupDir, submissionsDir); installed = true;
    if (typeof histCache !== 'undefined' && histCache && typeof histCache.clear === 'function') histCache.clear();
    try { removeTree(temp); } catch {}
    return { ok: true };
  } catch (error) {
    try { if (installed && fs.existsSync(submissionsDir)) fs.renameSync(submissionsDir, backupDir); } catch {}
    try { if (movedCurrent && !fs.existsSync(submissionsDir) && fs.existsSync(temp)) fs.renameSync(temp, submissionsDir); } catch {}
    try { removeTree(temp); } catch {}
    throw error;
  }
}
function rollbackImportedSubmissions(backupName) {
  return withHistoryLock(() => rollbackImportedSubmissionsLocked(backupName));
}
/* ── v6.10.1 自动本地快照：DATA_DIR/snapshots 下的完整学习档案（浏览器数据 + submissions） ── */
const SNAPSHOT_DIR = path.join(DATA_DIR, 'snapshots');
const SNAPSHOT_INDEX = path.join(SNAPSHOT_DIR, 'index.json');
const SNAPSHOT_MAX = 20;
const SNAPSHOT_PRE_RESTORE_MAX = 3;
const SNAPSHOT_TOTAL_MAX = SNAPSHOT_MAX + SNAPSHOT_PRE_RESTORE_MAX;
const SNAPSHOT_LOCAL_MAX = 8 * 1024 * 1024;
const SNAPSHOT_ID_RE = /^snap-\d{14}-[a-f0-9]{4}$/;
function snapshotReason(value){
  const clean = String(value == null ? 'manual' : value).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
  return clean || 'manual';
}
function validSnapshotLocal(local){
  return !!local && typeof local === 'object' && !Array.isArray(local) && local.app === 'ecnu-oj' && local.version === 1 &&
    !!local.data && typeof local.data === 'object' && !Array.isArray(local.data);
}
function validSnapshotArchive(obj){
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (obj.app !== 'ecnu-oj' || obj.kind !== 'learning-archive' || obj.archiveVersion !== 1) return false;
  if (!validSnapshotLocal(obj.local)) return false;
  const s = obj.server;
  return !!s && typeof s === 'object' && !Array.isArray(s) && s.kind === ARCHIVE_SUBMISSIONS_KIND && s.version === 1 && Array.isArray(s.files);
}
function snapshotFiles(){
  try { return fs.readdirSync(SNAPSHOT_DIR).filter(name => SNAPSHOT_ID_RE.test(name.slice(0, -5)) && name.endsWith('.json')); }
  catch (error) {
    if (error && error.code === 'ENOENT') return [];
    const code = error && error.code ? error.code : 'UNKNOWN';
    throw Object.assign(new Error('无法读取快照目录（' + code + '）。'), { code: error && error.code });
  }
}
function snapshotLocalItems(data){ try { return Object.keys(data || {}).length; } catch { return 0; } }
function snapshotOrder(a, b){
  return String(b.createdAt).localeCompare(String(a.createdAt)) || String(b.id).localeCompare(String(a.id));
}
function isPreRestoreSnapshot(meta){
  return !!meta && meta.reason === 'pre-restore';
}
function snapshotRetention(list, protectedIds = []){
  const protectedSet = new Set(protectedIds.filter(id => typeof id === 'string' && id));
  const regular = list.filter(meta => !isPreRestoreSnapshot(meta)).slice().sort(snapshotOrder);
  const safety = list.filter(isPreRestoreSnapshot).slice().sort(snapshotOrder);
  const retain = (items, max) => {
    const keep = [], seen = new Set();
    const add = item => {
      if (item && !seen.has(item.id)) { seen.add(item.id); keep.push(item); }
    };
    // 本次新建的快照与正在恢复的目标优先保留；其余按时间从新到旧补足。
    for (const item of items) if (protectedSet.has(item.id)) add(item);
    for (const item of items) { if (keep.length >= max) break; add(item); }
    return keep;
  };
  return [...retain(regular, SNAPSHOT_MAX), ...retain(safety, SNAPSHOT_PRE_RESTORE_MAX)].sort(snapshotOrder);
}
function snapshotMeta(archive, id, bytes){
  const createdAt = archive.snapshot && typeof archive.snapshot.createdAt === 'string' ? archive.snapshot.createdAt :
    (typeof archive.exportedAt === 'string' ? archive.exportedAt : new Date().toISOString());
  return { id, createdAt, appVersion: typeof archive.appVersion === 'string' ? archive.appVersion : '',
    reason: snapshotReason(archive.snapshot && archive.snapshot.reason), bytes: Number(bytes) || 0,
    localItems: snapshotLocalItems(archive.local.data), submissionFiles: archive.server.files.length };
}
function readSnapshotIndex(){
  try {
    const obj = JSON.parse(fs.readFileSync(SNAPSHOT_INDEX, 'utf8'));
    if (!obj || obj.version !== 1 || !Array.isArray(obj.snapshots)) return null;
    const list = obj.snapshots.filter(m => m && typeof m.id === 'string' && SNAPSHOT_ID_RE.test(m.id) && typeof m.createdAt === 'string' && Number.isFinite(m.bytes));
    return list.length === obj.snapshots.length ? list : null;
  } catch { return null; }
}
function writeSnapshotIndex(list){
  fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
  const temp = SNAPSHOT_INDEX + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(temp, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), snapshots: list }), 'utf8');
  fs.renameSync(temp, SNAPSHOT_INDEX);
}
function rebuildSnapshotIndex(){
  const list = [];
  for (const name of snapshotFiles()){
    try {
      const full = path.join(SNAPSHOT_DIR, name);
      const st = fs.statSync(full);
      const obj = JSON.parse(fs.readFileSync(full, 'utf8'));
      if (!validSnapshotArchive(obj)) continue;
      list.push(snapshotMeta(obj, name.slice(0, -5), st.size));
    } catch {}
  }
  list.sort(snapshotOrder);
  try { writeSnapshotIndex(list); } catch (e) { logErr('重建快照索引失败', e); }
  return list;
}
function listSnapshots(){
  const indexed = readSnapshotIndex();
  // 旧索引没有 reason 时从快照文件重建，旧 pre-restore 也能重新识别。
  if (!indexed || indexed.some(m => typeof m.reason !== 'string' || !m.reason)) return rebuildSnapshotIndex();
  const files = new Set(snapshotFiles());
  const ids = new Set(indexed.map(m => m.id + '.json'));
  if (indexed.some(m => !files.has(m.id + '.json')) || [...files].some(name => !ids.has(name))) return rebuildSnapshotIndex();
  return indexed.slice().sort(snapshotOrder);
}
function createSnapshotLocked(local, reason, { protectId } = {}){
  if (!validSnapshotLocal(local)){ const e = new Error('浏览器学习数据格式无效，无法创建快照。'); e.status = 400; throw e; }
  if (reason != null && typeof reason !== 'string'){ const e = new Error('快照原因格式无效。'); e.status = 400; throw e; }
  const server = buildSubmissionsArchiveLocked();
  if (!server.ok){ const e = new Error(server.error || '读取提交记录失败，无法创建快照。'); e.status = server.status || 413; throw e; }
  const now = new Date();
  const createdAt = now.toISOString();
  const stamp = createdAt.replace(/[-:TZ.]/g, '').slice(0, 14);
  let id = '';
  do { id = 'snap-' + stamp + '-' + crypto.randomBytes(2).toString('hex'); } while (fs.existsSync(path.join(SNAPSHOT_DIR, id + '.json')));
  const safeReason = snapshotReason(reason);
  const cleanLocal = { app: 'ecnu-oj', version: 1, exportedAt: typeof local.exportedAt === 'string' ? local.exportedAt : createdAt, data: local.data };
  const archive = {
    app: 'ecnu-oj', kind: 'learning-archive', archiveVersion: 1, exportedAt: createdAt, appVersion: VERSION,
    local: cleanLocal,
    server: { kind: server.kind, version: 1, files: server.files },
    snapshot: { reason: safeReason, createdAt }
  };
  const text = JSON.stringify(archive);
  const bytes = Buffer.byteLength(text, 'utf8');
  try {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
    const tmp = path.join(SNAPSHOT_DIR, '.' + id + '.tmp');
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, path.join(SNAPSHOT_DIR, id + '.json'));
  } catch (e) {
    const err = new Error('写入本地快照失败：' + (e && e.code ? e.code : '磁盘不可写'));
    err.status = 503; throw err;
  }
  const meta = { id, createdAt, appVersion: VERSION, reason: safeReason, bytes, localItems: snapshotLocalItems(local.data), submissionFiles: server.files.length };
  let list = listSnapshots().filter(m => m.id !== id);
  list.unshift(meta);
  list.sort(snapshotOrder);
  const keep = snapshotRetention(list, [id, protectId]);
  const keepIds = new Set(keep.map(m => m.id));
  for (const old of list) {
    if (!keepIds.has(old.id)) { try { fs.unlinkSync(path.join(SNAPSHOT_DIR, old.id + '.json')); } catch {} }
  }
  try { writeSnapshotIndex(keep); } catch (e) { logErr('写入快照索引失败（快照文件已保存）', e); }
  return meta;
}
function createSnapshot(local, reason){
  return withHistoryLock(() => createSnapshotLocked(local, reason));
}
function readSnapshot(id){
  if (typeof id !== 'string' || !SNAPSHOT_ID_RE.test(id)) return { ok: false, status: 400, error: '快照编号无效。' };
  const file = path.join(SNAPSHOT_DIR, id + '.json');
  let st;
  try { st = fs.statSync(file); }
  catch (error) {
    if (error && error.code === 'ENOENT') return { ok: false, status: 404, error: '快照不存在，可能已被轮转清理。' };
    return { ok: false, status: 503, error: '无法读取快照文件：' + (error && error.code || '未知错误') };
  }
  try {
    const archive = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!validSnapshotArchive(archive)) return { ok: false, status: 422, error: '快照文件已损坏，无法恢复。' };
    return { ok: true, archive, meta: snapshotMeta(archive, id, st.size) };
  } catch (error) {
    if (error && error.code && error.code !== 'ERR_INVALID_ARG_TYPE') return { ok: false, status: 503, error: '无法读取快照文件：' + error.code };
    return { ok: false, status: 422, error: '快照文件已损坏，无法恢复。' };
  }
}
function restoreSnapshotLocked(id, currentLocal){
  const target = readSnapshot(id);
  if (!target.ok) return target;
  if (!validSnapshotLocal(currentLocal)) return { ok: false, status: 400, error: '缺少当前学习数据，无法创建恢复前安全快照，已中止恢复。' };
  const checked = validateSubmissionsArchive(target.archive.server);
  if (!checked.ok) return { ok: false, status: 422, error: '快照里的提交记录无效：' + checked.error };
  let safety;
  try { safety = createSnapshotLocked(currentLocal, 'pre-restore', { protectId: id }); }
  catch (e) { return { ok: false, status: e.status || 503, error: '无法创建恢复前安全快照，已中止恢复：' + (e.message || '磁盘不可写') }; }
  try {
    const out = importSubmissionsArchiveLocked(checked.files);
    return { ok: true, local: target.archive.local, importedFiles: out.importedFiles, backupName: out.backupName, safetySnapshotId: safety.id };
  } catch (e) {
    logErr('从快照恢复提交记录失败', e);
    return { ok: false, status: 500, error: '恢复提交记录失败；恢复前的完整状态已保存在安全快照 ' + safety.id + ' 中。', safetySnapshotId: safety.id };
  }
}
function restoreSnapshot(id, currentLocal){
  return withHistoryLock(() => restoreSnapshotLocked(id, currentLocal));
}

function route(req, res) {
  const host = req.headers.host;
  if (req.socket.remoteAddress !== HOST || !localHosts.has(host)) {
    sendJson(res, 403, { error: '判题服务仅支持本机地址访问。' });
    return;
  }
  const url = new URL(req.url, 'http://' + host);
  const p = url.pathname;
  if (req.method === 'POST') {
    const origin = req.headers.origin;
    const fetchSite = req.headers['sec-fetch-site'];
    if ((origin !== undefined && origin !== 'http://' + host) ||
        (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none')) {
      sendJson(res, 403, { error: '请从本机判题页面发起请求。' });
      return;
    }
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      sendJson(res, 415, { error: '请求需要使用 JSON 格式。' });
      return;
    }
  }

  if (req.method === 'POST' && p === '/api/update/apply') {
    readJsonBody(req, res, 4096, () => {
      if (!process.env.OJ_EXE_LAUNCHER) { sendJson(res, 400, { ok: false, error: '当前是源码 / 浏览器运行方式，不支持版内直接更新；请手动下载新版。' }); return; }
      if (selfUpdateBusy) { sendJson(res, 409, { ok: false, error: '已有更新任务正在进行，请稍候。', ...selfUpdatePublic() }); return; }
      startSelfUpdate();
      sendJson(res, 200, selfUpdatePublic());
    }, '请求体过大。');
    return;
  }
  if (req.method === 'POST' && p === '/api/snapshots') {
    readJsonBody(req, res, SNAPSHOT_LOCAL_MAX, obj => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { sendJson(res, 400, { ok: false, error: '快照请求格式无效。' }); return; }
      createSnapshot(obj.local, obj.reason)
        .then(snapshot => sendJson(res, 200, { ok: true, snapshot }))
        .catch(e => {
          const status = e && (e.status || (e.code === 'OJ_HISTORY_BUSY' ? 503 : 0));
          if (status) sendJson(res, status, { ok: false, error: e.message });
          else { logErr('创建本地快照失败', e); sendJson(res, 500, { ok: false, error: '创建快照失败，请稍后重试；详情已记录到本机日志。' }); }
        });
    }, '学习数据过大（上限 8 MB），无法创建自动快照。');
    return;
  }
  if (req.method === 'POST' && p === '/api/snapshots/restore') {
    readJsonBody(req, res, SNAPSHOT_LOCAL_MAX, obj => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { sendJson(res, 400, { ok: false, error: '恢复请求格式无效。' }); return; }
      restoreSnapshot(obj.id, obj.currentLocal)
        .then(result => {
          if (!result.ok) { sendJson(res, result.status || 400, { ok: false, error: result.error, safetySnapshotId: result.safetySnapshotId }); return; }
          sendJson(res, 200, result);
        })
        .catch(e => sendJson(res, e && (e.status || (e.code === 'OJ_HISTORY_BUSY' ? 503 : 500)), { ok: false, error: e && e.status ? e.message : '恢复快照失败，请稍后重试。' }));
    }, '当前学习数据过大（上限 8 MB），无法创建恢复前安全快照。');
    return;
  }
  if (req.method === 'POST' && p === '/api/archive/submissions') {
    readJsonBody(req, res, ARCHIVE_IMPORT_MAX_BODY, obj => {
      const v = validateSubmissionsArchive(obj);
      if (!v.ok) { sendJson(res, 400, { ok: false, error: v.error }); return; }
      try {
        importSubmissionsArchive(v.files)
          .then(result => sendJson(res, 200, result))
          .catch(e => sendJson(res, e && (e.status || (e.code === 'OJ_HISTORY_BUSY' ? 503 : 500)), { ok: false, error: e && e.status ? e.message : '导入提交记录失败，请稍后重试；详情已记录到本机日志。' }));
      } catch (e) {
        logErr('导入完整学习档案失败', e);
        sendJson(res, 500, { ok: false, error: '导入提交记录失败，请稍后重试；详情已记录到本机日志。' });
      }
    }, '档案文件过大（上限 64 MB），请确认选择的是工作台导出的完整学习档案。');
    return;
  }
  if (req.method === 'POST' && p === '/api/archive/submissions/rollback') {
    readJsonBody(req, res, 4096, obj => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
          typeof obj.backupName !== 'string') {
        sendJson(res, 400, { ok: false, error: '回滚请求格式无效。' });
        return;
      }
      rollbackImportedSubmissions(obj.backupName ?? null)
        .then(result => sendJson(res, 200, result))
        .catch(e => sendJson(res, e && e.status || 503, { ok: false, error: e && e.status ? e.message : '自动回滚失败，请使用恢复前安全快照手动恢复。' }));
    });
    return;
  }
  if (req.method === 'POST' && p === '/api/ai/config') {
    readJsonBody(req, res, 8192, obj => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        sendJson(res, 400, { ok: false, error: 'AI 设置格式无效。' });
        return;
      }
      try { sendJson(res, 200, saveAiConfig(obj)); }
      catch (error) {
        if (!error.status) logErr('保存 AI 设置失败', error);
        sendJson(res, error.status || 500, { ok: false, error: error.status ? error.message : '保存 AI 设置失败，请检查本机数据目录是否可写。' });
      }
    }, 'AI 设置请求过大。');
    return;
  }
  if (req.method === 'POST' && p === '/api/ai/match') {
    readJsonBody(req, res, 4096, obj => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
          typeof obj.id !== 'string' || !/^[\w-]+$/.test(obj.id) ||
          typeof obj.submissionId !== 'string' || !isUuid(obj.submissionId)) {
        sendJson(res, 400, { ok: false, error: '请提供有效的题目编号和本次 AC 提交编号。' });
        return;
      }
      try { aiMatchSubmission(obj.id, obj.submissionId, res); }
      catch (error) {
        if (!error.status) logErr('读取 AI 匹配数据失败', error);
        sendJson(res, error.status || 500, { ok: false, error: error.status ? error.message : '读取提交记录失败，请稍后重试。' });
      }
    }, 'AI 匹配请求过大。');
    return;
  }
  if (req.method === 'POST' && p === '/api/submissions/recover') {
    readJsonBody(req, res, 4096, obj => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
          typeof obj.id !== 'string' || !/^[\w-]+$/.test(obj.id) ||
          typeof obj.submissionId !== 'string' || !isUuid(obj.submissionId)) {
        sendJson(res, 400, { ok: false, error: '请提供有效的题目编号和提交编号。' });
        return;
      }
      recoverPendingSubmission(obj.id, obj.submissionId)
        .then(result => {
          if (!result.ok) {
            sendJson(res, result.status || 409, {
              ok: false, error: result.error,
              ...(result.markerRetained && { markerRetained: true })
            });
            return;
          }
          sendJson(res, 200, { ok: true, recovered: !!result.recovered, saved: true });
        })
        .catch(error => {
          if (error.code !== 'OJ_HISTORY_BUSY' && !error.status) logErr('恢复待补记提交失败', error);
          sendJson(res, error.code === 'OJ_HISTORY_BUSY' ? 503 : (error.status || 500), {
            ok: false,
            error: error.code === 'OJ_HISTORY_BUSY' ? error.message : (error.status ? error.message : '恢复提交记录失败，请稍后重试。')
          });
        });
    }, '恢复请求过大。');
    return;
  }
  if (req.method === 'POST' && /^\/api\/(?:submit|retest)\/[\w-]+$/.test(p)) {
    const id = p.split('/').pop();
    readJsonBody(req, res, 2e6, obj => {
      const code = obj && obj.code;
      if (!code || typeof code !== 'string') { sendJson(res, 400, { error: 'code 缺失' }); return; }
      if (!code.trim()) { sendJson(res, 400, { error: '代码是空的：先写一个 int main() 再提交。' }); return; }
      if (p.startsWith('/api/retest/')) {
        const {index, hash, expectedHash} = obj;
        const validHash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
        if (obj.sessionId !== undefined || !Number.isSafeInteger(index) || index < 0 ||
            !validHash(hash) || (expectedHash !== undefined && !validHash(expectedHash))) {
          sendJson(res, 400, {error:'请从练习中的失败用例发起复测。'});
          return;
        }
        enqueue(() => judge(id, code, {index, hash, expectedHash}))
          .then(result => sendJson(res, 200, {...result, recorded:false, case_index:index}))
          .catch(error => sendJson(res, error.status || 500, {error:error.status ? error.message : '本组复测失败，请重试。'}));
        return;
      }
      const sessionId = obj.sessionId;
      if (sessionId !== undefined && !isUuid(sessionId)) {
        sendJson(res, 400, { error: '本场模考的编号无效。' });
        return;
      }
      const registered = registerSubmission(id, sessionId).catch(error => {
        if (!error.status) logErr((/^(zz|__)/.test(id) ? '[探针] ' : '') + '登记判题失败', error);
        return sessionId ? { error: error.status ? error : requestError(503, '本次模考提交未能受理，请恢复存储后重试。') } : null;
      });
      enqueue(async () => {
        const pending = await registered;
        if (pending?.error) throw pending.error;
        return judgeSubmission(id, code, pending);
      }).then(result => sendJson(res, 200, result)).catch(error => {
        if (error.status) sendJson(res, error.status, { error: error.message });
        else {
          logErr('判题异常', error);
          sendJson(res, 200, { verdict: 'IE', ce: '判题服务内部错误：' + error.message, cases: [] });
        }
      });
    });
    return;
  }

  if (req.method === 'POST' && p === '/api/mock/start') {
    readJsonBody(req, res, 4096, obj => {
      const { set, durMs } = obj || {};
      if (typeof set !== 'string' || !set.trim()) {
        sendJson(res, 400, { error: '请选择有效的套卷和模考时长。' });
        return;
      }
      try { sendJson(res, 200, createMockSession(set, durMs)); }
      catch (error) {
        if (!error.status) logErr('创建模考场次失败', error);
        sendJson(res, error.status || 500, { error: error.status ? error.message : '无法保存模考场次，请检查存储后重试。' });
      }
    });
    return;
  }

  if (req.method === 'POST' && p === '/api/mock/summary') {
    readJsonBody(req, res, 4096, obj => {
      const { set, start, durMs, end, problemIds, sessionId } = obj || {};
      const now = Date.now();
      if (sessionId !== undefined && !isUuid(sessionId)) {
        sendJson(res, 400, { error: '本场模考的编号无效。' });
        return;
      }
      if (!Number.isSafeInteger(end) || end < 0 || (!sessionId &&
          (typeof set !== 'string' || !Number.isSafeInteger(start) || start < 0 || start > now ||
           !validMockDuration(start, durMs) || end < start))) {
        sendJson(res, 400, { error: '模考计时信息无效。' });
        return;
      }
      if (!sessionId && problemIds !== undefined && !validMockRoster(problemIds)) {
        sendJson(res, 400, { error: '本场模考的题目清单无效。' });
        return;
      }
      const request = sessionId ? { sessionId, end } : { set, start, end: Math.min(end, start + durMs, now), problemIds };
      settleMock(request)
        .then(result => sendJson(res, result.error ? 409 : 200, result))
        .catch(error => {
          if (!error.status) logErr('模考结算失败', error);
          sendJson(res, error.status || 500, { error: error.status ? error.message : '保存或读取模考记录失败，请重试。' });
        });
    });
    return;
  }

  // 自测运行：只跑一次自定义输入，返回输出/耗时/退出码，不判题也不写提交记录
  if (req.method === 'POST' && /^\/api\/run\/[\w-]+$/.test(p)) {
    const id = p.split('/').pop();
    readJsonBody(req, res, MAX_RUN_BODY, obj => {
      const code = obj && obj.code;
      if (!code || typeof code !== 'string') { sendJson(res, 400, { ok: false, error: 'code 缺失' }); return; }
      if (!code.trim()) { sendJson(res, 200, { ok: false, error: '代码是空的：先写一个 int main() 再运行。' }); return; }
      const raw = typeof obj.input === 'string' ? obj.input : '';
      // 宁可明确报错也不要静默截断：截断后跑出来的结果看着像真的，反而误导（真题最大输入 2.1MB）
      if (raw.length > MAX_RUN_INPUT) {
        sendJson(res, 200, { ok: false, error: '自测输入过长（' + (raw.length / 1024 / 1024).toFixed(1) + 'MB，上限 ' + (MAX_RUN_INPUT / 1024 / 1024).toFixed(1) + 'MB）。建议只粘你关心的那一段，或用「提交判题」跑完整数据。' });
        return;
      }
      if (code.length > MAX_RUN_CODE_JSON || JSON.stringify({code}).length > MAX_RUN_CODE_JSON) {
        sendJson(res, 200, { ok: false, error: '自测代码过长，请精简后重试。' });
        return;
      }
      const controller = new AbortController();
      let responded = false;
      const abortRun = () => { if (!responded) controller.abort(); };
      req.once('aborted', abortRun);
      res.once('close', () => { if (!res.writableEnded) abortRun(); });
      enqueue(() => runOnce(id, code, raw, controller.signal)).then(result => {
        if (responded || controller.signal.aborted || (result && result.cancelled)) return;
        responded = true;
        try { sendJson(res, 200, result); } catch {}
      }).catch(e => {
        if (responded || controller.signal.aborted || (e && e.name === 'AbortError')) return;
        responded = true;
        logErr('自测运行异常', e);
        try { sendJson(res, 200, { ok: false, error: '运行失败：' + e.message }); } catch {}
      });
    });
    return;
  }

  if (req.method === 'GET') {
    if (p === '/' || p === '/index.html') {
      send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8'), 'text/html; charset=utf-8');
      return;
    }
    if (p === '/css/workbench.css') {
      send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'css', 'workbench.css'), 'utf8'), 'text/css; charset=utf-8');
      return;
    }
    const script = publicScripts.get(p);
    if (script) {
      send(res, 200, fs.readFileSync(script, 'utf8'), 'text/javascript; charset=utf-8');
      return;
    }
    if (p === '/api/instance') {
      sendJson(res, 200, { app:'ecnu-oj', project_id:projectId, pid:process.pid, version:VERSION, compiler_ready:GXX_FOUND, compiler:GXX_FOUND ? (GXX === 'g++' ? 'g++' : path.basename(GXX)) : null, desktop:!!process.env.OJ_EXE_LAUNCHER });
      return;
    }
    if (p === '/api/archive/submissions') {
      buildSubmissionsArchive()
        .then(archive => sendJson(res, archive.ok ? 200 : (archive.status || 500), archive))
        .catch(error => {
          logErr('导出完整学习档案失败', error);
          const code = error && error.code ? error.code : '';
          const message = code === 'OJ_HISTORY_BUSY' ? error.message : '读取提交记录失败' + (code ? '（' + code + '）' : '') + '，无法导出完整档案。';
          sendJson(res, 503, { ok: false, error: message });
        });
      return;
    }    if (p === '/api/update/status') {
      sendJson(res, 200, selfUpdatePublic());
      return;
    }    if (p === '/api/update') {
      getUpdateInfo(url.searchParams.get('force') === '1')
        .then(info => sendJson(res, 200, info))
        .catch(() => sendJson(res, 200, { ok: false, currentVersion: VERSION, error: '检查更新失败，请稍后重试。', cached: false }));
      return;
    }
    if (p === '/api/study') {
      try {
        const study = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'data', 'study.json'), 'utf8'));
        sendJson(res, 200, study);
      } catch (e) {
        logErr('读取学习计划数据失败', e);
        sendJson(res, 500, { error: '学习计划数据读取失败，请稍后重试；详情已记录到本机日志。' });
      }
      return;
    }
    if (p === '/api/mock/progress') {
      readMockProgress(url.searchParams)
        .then(progress => sendJson(res, progress.error ? 409 : 200, progress))
        .catch(error => {
          if (!error.status) logErr('读取模考进度失败', error);
          sendJson(res, error.status || 503, { error: error.status ? error.message : '暂时无法读取本场进度，请重试。' });
        });
      return;
    }
    if (p === '/api/snapshots') {
      withHistoryLock(() => listSnapshots())
        .then(snapshots => sendJson(res, 200, {
          ok: true, snapshots,
          policy: {
            max: SNAPSHOT_MAX,
            preRestoreMax: SNAPSHOT_PRE_RESTORE_MAX,
            totalMax: SNAPSHOT_TOTAL_MAX,
            intervalMinutes: 5,
            maxAgeMinutes: 30
          }
        }))
        .catch(e => { logErr('读取本地快照列表失败', e); sendJson(res, e && e.code === 'OJ_HISTORY_BUSY' ? 503 : 500, { ok: false, error: '读取本地快照列表失败，请稍后重试。' }); });
      return;
    }
    if (p === '/api/problems') {
      const status = statusMap();
      const {problems, broken} = readCatalog();
      const mock_sets = [...mockRosters(problems, broken)].map(([set, ids]) => ({ set, total: ids.size }));
      sendJson(res, 200, { problems, status, broken, broken_subs: brokenSubs, mock_sets });
      return;
    }
    if (/^\/api\/ref\/[\w-]+$/.test(p)) {
      const id = p.split('/').pop();
      const r = readProblemContent(id);
      if (!r.ok) { sendJson(res, 404, { error: r.reason === 'malformed' ? '题目文件有问题：' + r.detail : '题目不存在' }); return; }
      const all = r.content.statement_md || '';
      const i = all.search(/^##\s*参考实现/m);
      sendJson(res, 200, { ref_md: i >= 0 ? all.slice(i) : '' });
      return;
    }
    if (/^\/api\/case-input\/[\w-]+$/.test(p)) {
      const index = url.searchParams.get('index') ?? '';
      const hash = url.searchParams.get('hash') ?? '';
      if (!/^(0|[1-9]\d*)$/.test(index) || !Number.isSafeInteger(Number(index)) || !/^[0-9a-f]{64}$/.test(hash)) {
        sendJson(res, 400, { error:'缺少有效的失败用例编号。' });
        return;
      }
      const problem = readProblem(p.split('/').pop());
      const test = problem.ok ? problem.data.tests[Number(index)] : null;
      if (!test || inputFingerprint(test.input) !== hash) {
        sendJson(res, 404, { error:'这组测试数据已变更或不可用，请重新判题后再下载。' });
        return;
      }
      sendJson(res, 200, { input:test.input });
      return;
    }
    if (/^\/api\/problem\/[\w-]+$/.test(p)) {
      const id = p.split('/').pop();
      const r = readProblemContent(id);
      if (!r.ok) {
        // 坏文件要能一眼看出坏在哪，而不是笼统的 404
        sendJson(res, 404, r.reason === 'malformed'
          ? { error: '题目文件有问题：' + r.detail, id }
          : { error: '题目不存在', id });
        return;
      }
      const content = r.content, meta = r.meta;
      // 参考实现从题面中剥离，仅在 /api/ref/{id} 单独请求（防止练习时直接看到题解）
      const all = content.statement_md || '';
      const ri = all.search(/^##\s*参考实现/m);
      const { records, broken } = readHistory(id);
      sendJson(res, 200, {
        id, title: meta.title, set: meta.set, tags: meta.tags,
        difficulty: meta.difficulty, time_limit_ms: meta.time_limit_ms,
        statement_md: ri >= 0 ? all.slice(0, ri) : all,
        has_ref: ri >= 0,
        samples: content.samples,
        test_count: meta.test_count,
        history: records.map(briefRec),
        history_broken: broken
      });
      return;
    }
    if (/^\/api\/history\/[\w-]+$/.test(p)) {
      const id = p.split('/').pop();
      const { records } = readHistory(id);
      const submission = url.searchParams.get('submission_id');
      if (submission != null) {
        const rec = records.find(x => x.submission_id === submission);
        if (!rec) sendJson(res, 404, { error: '这条提交记录已不在存档中。' });
        else sendJson(res, 200, { ...briefRec(rec), code: rec.code || '', fail: rec.fail || null });
        return;
      }
      if (url.searchParams.has('i')) {
        sendJson(res, 400, { error: '请刷新页面，通过提交编号查看该记录。' });
        return;
      }
      // 默认返回轻量 brief；学习报告用 report=1 只取最近未通过代码（最多 1800 字）。
      // 显式 ?full=1 仍保留完整列表，兼容已有调用方。
      const full = url.searchParams.get('full') === '1';
      const report = url.searchParams.get('report') === '1';
      sendJson(res, 200, report ? reportHistory(records) : full ? records : records.map(briefRec));
      return;
    }
    if (p === '/api/stats') {
      const {problems:probs} = readCatalog();
      const st = statusMap();
      // 注意：不能用普通对象再 Object.values()——"2021" 这类整数样式的键会被 JS 提前，
      // 导致「2020-套一」被排到最后。这里用 Map 保持题目本身的先后顺序。
      const per_set = new Map();
      const per_tag = new Map();
      let ac = 0;
      for (const prob of probs) {
        const isAC = !!(st[prob.id] && (st[prob.id].ever_ac || st[prob.id].verdict === 'AC'));
        if (isAC) ac++;
        if (!per_set.has(prob.set)) per_set.set(prob.set, { set: prob.set, ac: 0, total: 0 });
        const s = per_set.get(prob.set);
        s.total++; if (isAC) s.ac++;
        for (const t of (prob.tags || [])) {
          if (!per_tag.has(t)) per_tag.set(t, { tag: t, ac: 0, total: 0 });
          const tg = per_tag.get(t);
          tg.total++; if (isAC) tg.ac++;
        }
      }
      const total_subs = probs.reduce((sum, prob) => sum + (st[prob.id]?.total_attempts || 0), 0);
      sendJson(res, 200, {
        total_problems: probs.length,
        ac,
        total_subs,
        per_set: [...per_set.values()],
        per_tag: [...per_tag.values()].sort((a, b) => b.total - a.total)
      });
      return;
    }
    if (p === '/api/ai/config') {
      sendJson(res, 200, aiConfigPublic());
      return;
    }
    if (p === '/api/links') {
      try { sendJson(res, 200, readJsonFile(path.join(ROOT, 'links.json'), [])); }
      catch { sendJson(res, 200, []); }
      return;
    }
  }
  sendJson(res, 404, { error: 'not found' });
}

server.on('error', e => {
  if (e.code === 'EADDRINUSE') {
    console.log('════════════════════════════════════════');
    console.log('  端口 ' + PORT + ' 已被占用——OJ 很可能已经在运行了。');
    console.log('  直接打开浏览器访问  http://127.0.0.1:' + PORT);
    console.log('  （若要重启：先关掉旧的 node 窗口，再运行 start.bat）');
    console.log('════════════════════════════════════════');
  } else {
    console.error('服务启动失败：' + e.message);
  }
  process.exit(1);
});

try { cleanupUpdatesDir(path.join(DATA_DIR, 'updates')); } catch {}
for (const ms of [2500, 9000]) { try { const t = setTimeout(() => { try { cleanupUpdatesDir(path.join(DATA_DIR, 'updates')); } catch {} }, ms); if (t.unref) t.unref(); } catch {} }
server.listen(PORT, HOST, async () => {
  const boundPort = server.address().port;
  localHosts.add(HOST + ':' + boundPort);
  localHosts.add('localhost:' + boundPort);
  if (boundPort === 80) { localHosts.add(HOST); localHosts.add('localhost'); }
  try {
    const recovered = await recoverPendingSubmissions({ lockWaitMs: STARTUP_RECOVERY_LOCK_WAIT_MS });
    if (recovered.recovered || recovered.cleaned) {
      console.log('  启动恢复：补记 ' + recovered.recovered + ' 条提交，清理 ' + recovered.cleaned + ' 条未完成登记。');
    }
  } catch (error) {
    logErr('启动恢复待补记提交失败（服务继续运行）', error);
  }
  if (process.connected) process.send({ type:'oj-ready', port:boundPort });
  console.log('════════════════════════════════════════');
  console.log('  华师机考真题 OJ 已启动');
  console.log('  打开浏览器访问  http://127.0.0.1:' + boundPort);
  console.log('  编译器：' + (GXX_FOUND ? GXX : '未找到 g++（判题会返回 IE，请安装 MSYS2 / MinGW-w64 或设置 OJ_GXX）'));
  console.log('  停止服务：在本窗口按 Ctrl+C');
  console.log('════════════════════════════════════════');
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log('\n正在关闭判题服务…');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 800).unref();
  });
}
