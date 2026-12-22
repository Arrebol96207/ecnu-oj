// tools/verify-ai.mjs —— 应用内 AI 教练：本地存储/渲染 + 本机代理端点（mock 上游，不联网）
// 用法：node tools/verify-ai.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const require = createRequire(import.meta.url);
const AI = require(path.join(oj, 'public', 'js', 'ai-coach.js'));
const backup = require(path.join(oj, 'public', 'js', 'study-backup.js'));
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}
function memoryStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  let fail = false;
  return {
    get length() { return data.size; },
    key: i => [...data.keys()][i] ?? null,
    getItem: k => data.has(k) ? data.get(k) : null,
    setItem: (k, v) => { if (fail) throw new Error('quota'); data.set(k, String(v)); },
    removeItem: k => { if (fail) throw new Error('denied'); data.delete(k); },
    _fail(v) { fail = v; },
    _dump: () => Object.fromEntries(data)
  };
}

console.log('\nAI 教练：本地存储与渲染');

test('配置只保存 baseUrl / model，密钥等未知字段被丢弃；存储失败不抛异常', () => {
  const s = memoryStorage();
  AI.writeConfig(s, { baseUrl: ' https://api.deepseek.com ', model: ' deepseek-chat ', apiKey: 'sk-should-drop', extra: 1 });
  assert.deepEqual(AI.readConfig(s), { baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' });
  assert.ok(!s.getItem('aiConfig').includes('sk-should-drop'));
  assert.equal(AI.writeConfig(s, { baseUrl: '', model: '' }), true);
  assert.equal(s.getItem('aiConfig'), null);
  s._fail(true);
  assert.equal(AI.writeConfig(s, { baseUrl: 'https://x', model: 'm' }), false);
  assert.deepEqual(AI.readConfig(s), { baseUrl: '', model: '' });
});

test('诊断档案：保存/清洗/删除/清空，最新在前，上限 10 条，内容截断 30000', () => {
  const s = memoryStorage();
  const now = new Date(2026, 11, 21, 21).getTime();
  let last = null;
  for (let i = 0; i < 12; i++) last = AI.saveReport(s, { model: 'm' + i, providerHost: 'api.example', content: '回复' + i }, now + i, () => 0.1 + i * 0.01);
  assert.equal(last.ok, true);
  const reports = AI.readReports(s);
  assert.equal(reports.length, 10);
  assert.equal(reports[0].content, '回复11');
  assert.equal(reports[9].content, '回复2');
  assert.match(reports[0].id, /^[a-z0-9-]{4,60}$/);
  assert.equal(AI.removeReport(s, reports[0].id), true);
  assert.equal(AI.readReports(s).length, 9);
  const long = AI.saveReport(s, { model: 'm', providerHost: 'localhost:11434', content: 'x'.repeat(35000) }, now + 100, () => 0.5);
  assert.equal(long.report.content.length, AI.MAX_REPLY_CHARS);
  assert.equal(AI.readReports(s)[0].id, long.report.id);
  assert.equal(AI.clearReports(s), true);
  assert.deepEqual(AI.readReports(s), []);
  // 非法数据清洗
  assert.deepEqual(AI.sanitizeReports([null, { id: 'bad id', createdAt: 1, content: 'x' }, { id: 'good-1', createdAt: 1, model: '', content: 'ok' }]), [{ id: 'good-1', createdAt: 1, model: '未知模型', providerHost: '', content: 'ok' }]);
  assert.equal(AI.saveReport(s, { content: '   ' }).ok, false);
  s._fail(true);
  assert.equal(AI.saveReport(s, { content: 'hi' }).ok, false);
  assert.equal(AI.readReports(s).length, 0);
});

test('渲染：表单/状态/错误/回复/档案都转义，密钥不会出现在 HTML 中，busy 时按钮禁用', () => {
  const reports = [{ id: 'r-abc-123', createdAt: 1797850122675, model: '<b>m</b>', providerHost: 'api.example', content: '<img src=x onerror=1>\n<script>alert(1)</script>' }];
  const html = AI.renderCard({
    config: { baseUrl: 'https://api.example/v1', model: 'm" x="1' }, hasKey: true, busy: true,
    status: '<i>status</i>', error: '<b>err</b>', reply: '**回复** <img src=x onerror=1>', reports
  });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(!html.includes('<i>status</i>'));
  assert.ok(!html.includes('<b>err</b>'));
  assert.ok(html.includes('&lt;img src=x onerror=1&gt;'));
  assert.ok(html.includes('已在本页会话中保存'));
  assert.ok(html.includes('开始 AI 分析…') || html.includes('AI 正在分析…'));
  assert.ok(/id="wb-ai-key"[^>]*type="password"/.test(html) || /type="password"[^>]*id="wb-ai-key"/.test(html));
  assert.ok(!/id="wb-ai-key"[^>]*value=/.test(html)); // 永不回显密钥
  assert.ok(html.includes('清空密钥'));
  assert.ok(html.includes('诊断档案'));
  assert.ok(html.includes('wbAiRun()') && html.includes('wbAiTest()') && html.includes('wbAiCopyReply()'));
  const empty = AI.renderCard({ config: {}, hasKey: false, reports: [], busy: false });
  assert.ok(!empty.includes('wb-ai-error'));
  assert.ok(!empty.includes('决策') && empty.includes('DeepSeek') && empty.includes('本地 Ollama'));
});

test('多轮追问 prompt：包含背景/历史顺序/最新问题；空问题与超长被拒；只保留最近 6 轮并裁剪超长内容', () => {
  const context = '【分析包】\n错题数据 2020a1 WA。\n';
  let r = AI.buildFollowupPrompt(context, [{ question: '第一问', answer: '第一答' }, { question: '第二问', answer: '第二答' }], '  第三问？  ');
  assert.equal(r.ok, true); assert.equal(r.usedTurns, 2);
  assert.ok(r.content.includes('错题数据 2020a1 WA'));
  assert.ok(r.content.includes('第一问') && r.content.includes('第一答') && r.content.includes('第二问') && r.content.includes('第二答'));
  assert.ok(r.content.indexOf('第一问') < r.content.indexOf('第二问'));
  assert.ok(r.content.includes('用户最新追问】\n第三问？'));
  assert.equal(AI.buildFollowupPrompt(context, [], '   ').ok, false);
  assert.equal(AI.buildFollowupPrompt(context, [], 'x'.repeat(1001)).ok, false);
  assert.equal(AI.buildFollowupPrompt('', [], '问题').ok, false);
  assert.equal(AI.buildFollowupPrompt(context, [], 3).ok, false);
  assert.equal(AI.FOLLOWUP_MAX_QUESTION, 1000); assert.equal(AI.FOLLOWUP_MAX_HISTORY_TURNS, 6);
  const turns = Array.from({ length: 9 }, (_, i) => ({ question: 'Q' + i, answer: 'A' + i }));
  r = AI.buildFollowupPrompt('context', turns, '新问题');
  assert.equal(r.usedTurns, 6);
  assert.ok(!r.content.includes('Q0') && !r.content.includes('Q2'));
  assert.ok(r.content.includes('Q3') && r.content.includes('Q8'));
  const bigTurns = Array.from({ length: 6 }, (_, i) => ({ question: 'BQ' + i, answer: 'A'.repeat(30000) }));
  r = AI.buildFollowupPrompt('背景'.repeat(60000), bigTurns, '最后问');
  assert.equal(r.ok, true); assert.ok(r.content.length <= AI.FOLLOWUP_MAX_CONTEXT_CHARS);
  assert.ok(r.usedTurns < 6); assert.ok(r.content.includes('最后问'));
  r = AI.buildFollowupPrompt('背景'.repeat(200000), [{ question: '旧问', answer: '旧答' }], '新问');
  assert.equal(r.ok, true); assert.ok(r.content.length <= AI.FOLLOWUP_MAX_CONTEXT_CHARS);
  assert.ok(r.content.includes('原始分析包过长，已截断')); assert.ok(r.content.includes('新问')); assert.equal(r.usedTurns, 0);
});

test('追问区渲染：threadOpen 才出现，快捷问题与用户文本转义，busy 时禁用，无 threadOpen 兼容旧调用', () => {
  const off = AI.renderCard({ config: {}, hasKey: false, reports: [], busy: false });
  assert.ok(!off.includes('id="wb-ai-followup"')); assert.ok(!off.includes('wbAiFollowup()'));
  const on = AI.renderCard({ config: {}, hasKey: true, reports: [], busy: false, reply: '首轮回答', threadOpen: true });
  assert.ok(on.includes('id="wb-ai-followup"'));
  assert.ok(on.includes('继续追问') && on.includes('发送追问'));
  assert.ok(on.includes('id="wb-ai-followup-input"') && on.includes('maxlength="1000"'));
  assert.ok(on.includes('wbAiFollowup()') && on.includes('wbAiAsk(this.dataset.question)'));
  assert.ok(on.includes('会追加保存到「诊断档案」'));
  for (const q of AI.FOLLOWUP_QUICK_QUESTIONS) assert.ok(on.includes(q.replace(/"/g, '&quot;')));
  assert.ok(!/id="wb-ai-followup-input"[^>]*disabled/.test(on));
  const draft = AI.renderCard({ config: {}, hasKey: false, reports: [], busy: false, reply: '首轮回答', threadOpen: true, followupDraft: '<b>我的追问草稿</b>' });
  assert.ok(draft.includes('&lt;b&gt;我的追问草稿&lt;/b&gt;')); assert.ok(!draft.includes('<b>我的追问草稿</b>'));
  assert.ok(draft.includes('oninput="wbAiSetDraft(this.value)"'));
  const busy = AI.renderCard({ config: {}, hasKey: true, reports: [], busy: true, reply: 'x', threadOpen: true });
  assert.ok(/id="wb-ai-followup-input"[^>]*disabled/.test(busy));
  assert.ok(/onclick="wbAiFollowup\(\)"[^>]*disabled/.test(busy));
  const xss = AI.renderCard({ config: {}, hasKey: false, reports: [], busy: false, reply: '<img src=x onerror=1>', threadOpen: true });
  assert.ok(!xss.includes('<img src=x'));
});
test('index.html 已接线：脚本、AI 卡片注入、全局函数、模板默写与帮助文案', () => {
  for (const marker of ['js/ai-coach.js', 'aiHtml: wbAiCardHtml()', 'function wbAiCardHtml', 'function wbAiReadInputs', 'function wbAiRun', 'function wbAiAsk', 'function wbAiFollowup', 'let wbAiFollowupDraft = ', 'function wbAiSetDraft', 'let wbAiThread = null', 'threadOpen: !!wbAiThread', 'buildFollowupPrompt', 'wbAiThread = { context: markdown, turns: [{ question:',
    'function wbAiTest', 'function wbAiCopyReply', 'function wbAiClearKey', 'function wbAiDeleteReport', 'function wbAiClearReports', 'function wbAiPreset',
    'function wbTplSetDrill', 'function wbDrillReveal', 'function wbDrillRate', 'renderDrillLibrary', 'wbTplDrillMode = false', 'sessionStorage.setItem(\'oj-ai-key\'', 'let wbTplDrillMode = false']) {
    assert.ok(indexHtml.includes(marker), '缺少接线：' + marker);
  }
  assert.ok(indexHtml.includes("const APP_VERSION = '5.0.1'"));
  const journalJs = fs.readFileSync(path.join(oj, 'public', 'js', 'journal.js'), 'utf8');
  assert.ok(journalJs.includes('if (data.aiHtml) html += data.aiHtml;'));
  const css = fs.readFileSync(path.join(oj, 'public', 'css', 'workbench.css'), 'utf8');
  for (const cls of ['.wb-ai-card', '.wb-ai-reply', '.wb-drill-card', '.wb-drill-answer[hidden]']) assert.ok(css.includes(cls), 'CSS 缺少 ' + cls);
});

console.log('\nAI 教练：本机代理 /api/ai/chat（mock 上游）');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-ai-verify-'));
const SECRET = 'sk-test-secret-123456';
const received = [];
let mockMode = 'ok';
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', d => { body += d; });
  req.on('end', () => {
    let parsed = null;
    try { parsed = JSON.parse(body); } catch {}
    received.push({ method: req.method, url: req.url, headers: req.headers, body: parsed });
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (mockMode === 'error401') return send(401, { error: { message: 'Incorrect API key provided: ' + SECRET } });
    if (mockMode === 'badjson') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('not json at all'); return; }
    if (mockMode === 'empty') return send(200, { choices: [{ message: { content: '   ' } }] });
    if (mockMode === 'parts') return send(200, { model: 'mock-model-returned', choices: [{ message: { content: [{ type: 'text', text: '第一段' }, { type: 'text', text: '第二段' }] } }] });
    if (mockMode === 'long') return send(200, { model: 'mock-model-returned', choices: [{ message: { content: '诊'.repeat(30050) } }] });
    if (mockMode === 'redirect') { res.writeHead(302, { Location: 'http://127.0.0.1:1/steal' }); res.end(); return; }
    return send(200, { id: 'mock', model: 'mock-model-returned', choices: [{ message: { role: 'assistant', content: '模拟诊断回复：先补边界。' } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } });
  });
});
await once(mock.listen(0, '127.0.0.1'), 'listening');
const mockBase = 'http://127.0.0.1:' + mock.address().port;
const child = fork(path.join(oj, 'server.js'), [], {
  cwd: oj,
  env: { ...process.env, OJ_HOST: '127.0.0.1', OJ_PORT: '0', TEMP: scratch, TMP: scratch, TMPDIR: scratch, OJ_DISABLE_GXX_DISCOVERY: '1' },
  stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true
});
let childOut = '';
child.stdout.on('data', d => { childOut += d; });
child.stderr.on('data', d => { childOut += d; });
let base = '';
try {
  const [ready] = await once(child, 'message', { signal: AbortSignal.timeout(10000) });
  assert.equal(ready.type, 'oj-ready');
  base = 'http://127.0.0.1:' + ready.port;
  async function postAi(payload, extra = {}) {
    const res = await fetch(base + '/api/ai/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15000)
    });
    let data = null; try { data = await res.json(); } catch {}
    return { status: res.status, data, raw: JSON.stringify(data) };
  }
  const valid = () => ({ baseUrl: mockBase + '/v1', apiKey: SECRET, model: 'mock-model', messages: [{ role: 'system', content: '你是教练' }, { role: 'user', content: '请分析我的学习数据' }] });

  async function asyncTest(name, fn) {
    try { await fn(); passed++; console.log('  ✓ ' + name); }
    catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
  }

  await asyncTest('成功调用：拼出 /v1/chat/completions，带上 Authorization、model、messages、stream:false', async () => {
    mockMode = 'ok'; received.length = 0;
    const r = await postAi(valid());
    assert.equal(r.status, 200, r.raw);
    assert.equal(r.data.ok, true);
    assert.match(r.data.content, /模拟诊断回复/);
    assert.equal(r.data.model, 'mock-model-returned');
    assert.equal(r.data.usage.total_tokens, 15);
    assert.equal(received.length, 1);
    assert.equal(received[0].method, 'POST');
    assert.equal(received[0].url, '/v1/chat/completions');
    assert.equal(received[0].headers.authorization, 'Bearer ' + SECRET);
    assert.equal(received[0].body.model, 'mock-model');
    assert.equal(received[0].body.stream, false);
    assert.equal(received[0].body.messages[1].content, '请分析我的学习数据');
  });

  await asyncTest('baseUrl 已以 /chat/completions 结尾时不重复拼接；内容为数组时拼接各段文本', async () => {
    mockMode = 'parts'; received.length = 0;
    const payload = valid(); payload.baseUrl = mockBase + '/v1/chat/completions/'; payload.apiKey = ''; // 本机接口可以不带 key
    const r = await postAi(payload);
    assert.equal(r.status, 200, r.raw);
    assert.equal(r.data.content, '第一段第二段');
    assert.equal(received[0].url, '/v1/chat/completions');
    assert.equal(received[0].headers.authorization, undefined);
  });

  await asyncTest('超长回复截断到 30000 并标记 truncated', async () => {
    mockMode = 'long';
    const r = await postAi(valid());
    assert.equal(r.status, 200, r.raw);
    assert.equal(r.data.truncated, true);
    assert.equal(r.data.content.length, 30000);
  });

  await asyncTest('参数校验：缺字段、非法 URL、远程 http、URL 凭据/查询/hash、非法 key/model/messages 均返回 400', async () => {
    mockMode = 'ok';
    const cases = [
      [{ ...valid(), baseUrl: '' }, 'Base URL'],
      [{ ...valid(), baseUrl: 'not a url' }, 'URL'],
      [{ ...valid(), baseUrl: 'ftp://127.0.0.1/x' }, 'http(s)'],
      [{ ...valid(), baseUrl: 'http://example.com/v1' }, 'https'],
      [{ ...valid(), baseUrl: 'https://user@example.com/v1' }, '用户名'],
      [{ ...valid(), baseUrl: 'https://example.com/v1?x=1' }, '查询参数'],
      [{ ...valid(), baseUrl: 'https://example.com/v1#x' }, '查询参数'],
      [{ ...valid(), baseUrl: 'https://example.com/v1', apiKey: '' }, 'API Key'],
      [{ ...valid(), model: '' }, '模型'],
      [{ ...valid(), model: 'a\nb' }, '模型'],
      [{ ...valid(), apiKey: 'sk-abc\ndef' }, 'API Key'],
      [{ ...valid(), messages: [] }, '消息'],
      [{ ...valid(), messages: Array(9).fill({ role: 'user', content: 'x' }) }, '消息'],
      [{ ...valid(), messages: [{ role: 'tool', content: 'x' }] }, '消息'],
      [{ ...valid(), messages: [{ role: 'user', content: '   ' }] }, '消息'],
      [{ ...valid(), messages: [{ role: 'user', content: 'x'.repeat(300001) }] }, '过大']
    ];
    for (const [payload, word] of cases) {
      const r = await postAi(payload);
      assert.equal(r.status, 400, word + ' => ' + r.status + ' ' + r.raw);
      assert.equal(r.data.ok, false);
      assert.ok(r.raw.includes(word), '错误信息应提到「' + word + '」：' + r.raw);
      assert.ok(!r.raw.includes(SECRET), '错误信息不应回显 API Key');
    }
  });

  await asyncTest('上游 401 变为 502 友好错误，回显的 key 被抹掉；不把 key 写进响应', async () => {
    mockMode = 'error401'; received.length = 0;
    const r = await postAi(valid());
    assert.equal(r.status, 502, r.raw);
    assert.equal(r.data.ok, false);
    assert.match(r.data.error, /HTTP 401/);
    assert.ok(!r.raw.includes(SECRET), '上游错误里的 key 必须被抹掉：' + r.raw);
    assert.ok(r.raw.includes('***'), '应保留脱敏后的错误提示');
    assert.equal(received[0].headers.authorization, 'Bearer ' + SECRET);
  });

  await asyncTest('上游非 JSON / 空 content / 连接失败 / 重定向均转为可读错误，不泄露 key', async () => {
    mockMode = 'badjson'; let r = await postAi(valid());
    assert.equal(r.status, 502); assert.match(r.data.error, /不是有效 JSON/); assert.ok(!r.raw.includes(SECRET));
    mockMode = 'empty'; r = await postAi(valid());
    assert.equal(r.status, 502); assert.match(r.data.error, /没有返回诊断内容/);
    const refused = await postAi({ ...valid(), baseUrl: 'http://127.0.0.1:1/v1' });
    assert.equal(refused.status, 502); assert.match(refused.data.error, /无法连接 AI 服务/); assert.ok(!refused.raw.includes(SECRET));
    mockMode = 'redirect'; r = await postAi(valid());
    assert.equal(r.status, 502); assert.match(r.data.error, /无法连接 AI 服务/);
    assert.equal(r.data.ok, false);
  });

  await asyncTest('跨站来源被原守卫拒绝（403），不触达上游', async () => {
    mockMode = 'ok'; received.length = 0;
    const r = await postAi(valid(), { 'Sec-Fetch-Site': 'cross-site' });
    assert.equal(r.status, 403, r.raw);
    assert.equal(received.length, 0);
  });

  await asyncTest('服务端输出不包含测试用的 API Key；/api/instance 健康检查仍正常', async () => {
    assert.ok(!childOut.includes(SECRET), '服务端 stdout/stderr 不应出现 key');
    const inst = await fetch(base + '/api/instance').then(r => r.json());
    assert.equal(inst.app, 'ecnu-oj');
  });
} finally {
  try { child.kill(); } catch {}
  await new Promise(resolve => mock.close(resolve));
  // 等子进程退出后再删临时目录（Windows 文件锁）
  if (child.exitCode === null && child.signalCode === null) {
    try { await Promise.race([once(child, 'close'), new Promise(r => setTimeout(r, 1500))]); } catch {}
  }
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
}

console.log('\n' + (process.exitCode ? 'AI 教练校验未通过' : 'AI 教练校验全部通过 ✓ (' + passed + ' 项)'));
