/*
 * 学习日志与可复制学习报告（零依赖，可在 Node 中直接测试）
 * - 记录做题过程事件到 localStorage['studyLog']（最多 3000 条，写满/禁用时静默失败，不影响做题）
 * - 汇总过程证据，生成可复制给外部 AI 的 Markdown 学习报告（完整 / 精简）和原始 JSON
 * - 渲染「学习日志」页面
 */
(() => {
  'use strict';

  const LOG_KEY = 'studyLog';
  const MAX_EVENTS = 3000;
  const MAX_REPORT_EVENTS = 400;
  const MAX_PAGE_EVENTS = 120;
  const MAX_CODE_CHARS = 1800;
  const REPORT_VERSION = 4;
  const MAX_AI_METHOD_TITLE = 200;

  const KINDS = {
    open: { label: '打开题目', group: 'open' },
    code: { label: '开始写码', group: 'open' },
    run: { label: '自测运行', group: 'run' },
    submit: { label: '提交判题', group: 'submit' },
    ref: { label: '查看题解', group: 'ref' },
    template: { label: '插入模板', group: 'template' },
    plan: { label: '计划打卡', group: 'plan' },
    focus: { label: '专注学习', group: 'focus' },
    ai_compare: { label: 'AI 题解对比', group: 'ref' },
    mock_start: { label: '开始模考', group: 'mock' },
    mock_end: { label: '模考交卷', group: 'mock' },
    mock_abort: { label: '放弃模考', group: 'mock' }
  };
  const FILTERS = [
    ['all', '全部'], ['submit', '提交'], ['run', '自测'], ['ref', '看题解'],
    ['template', '模板'], ['plan', '计划'], ['focus', '专注'], ['mock', '模考'], ['open', '打开题目']
  ];
  const RUN_LABEL = { ok: '正常结束', ce: '编译错误', tle: '超时', re: '异常退出', error: '运行失败' };
  const VERDICT_LABEL = { AC: '通过', WA: '答案错误', TLE: '超时', RE: '运行时错误', CE: '编译错误', IE: '内部错误', PE: '格式错误', MLE: '内存超限', OLE: '输出超限' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function str(v, max = 200) {
    const s = String(v == null ? '' : v);
    return s.length > max ? s.slice(0, max) : s;
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function fmtTime(t, seconds = true) {
    const d = new Date(t);
    if (isNaN(d.getTime())) return '—';
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + (seconds ? ':' + pad(d.getSeconds()) : '');
  }
  function dateKey(t) {
    const d = new Date(t);
    return isNaN(d.getTime()) ? '' : d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }

  function validKind(k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(KINDS, k); }
  function sanitizeEvent(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (!Number.isFinite(raw.t) || !validKind(raw.k)) return null;
    if (raw.k === 'ai_compare') {
      // AI 对比只保存轻量元数据：题号、方法编号/标题、提交编号与时间。
      // 代码、完整对比正文、API Key 等字段一律不进入学习日志。
      if (typeof raw.id !== 'string' || !/^[\w-]{1,80}$/.test(raw.id)) return null;
      if (!Number.isSafeInteger(raw.methodIndex) || raw.methodIndex < 1) return null;
      const title = typeof raw.methodTitle === 'string' ? raw.methodTitle.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim() : '';
      const submissionId = typeof raw.submissionId === 'string' ? raw.submissionId.trim().replace(/[^\w-]/g, '') : '';
      return {
        t: raw.t, k: raw.k, id: raw.id, methodIndex: raw.methodIndex,
        methodTitle: str(title, MAX_AI_METHOD_TITLE), submissionId: str(submissionId, 200)
      };
    }
    const out = { t: raw.t, k: raw.k };
    for (const [key, value] of Object.entries(raw)) {
      if (key === 't' || key === 'k') continue;
      if (/^(?:api[-_]?key|key|secret|token|access[-_]?token|authorization)$/i.test(key)) continue;
      if (typeof value === 'string') out[key] = str(value, 200);
      else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
      else if (typeof value === 'boolean') out[key] = value;
      else if (key === 'verdicts' && value && typeof value === 'object' && !Array.isArray(value)) {
        const v = {};
        for (const [vk, vv] of Object.entries(value)) if (typeof vv === 'number' && Number.isFinite(vv)) v[vk] = vv;
        out[key] = v;
      }
    }
    return out;
  }
  function read(storage) {
    try {
      if (!storage) return [];
      const raw = storage.getItem(LOG_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.map(sanitizeEvent).filter(Boolean);
    } catch { return []; }
  }
  function add(storage, kind, fields = {}, now = Date.now()) {
    if (!validKind(kind)) return false;
    try {
      const arr = read(storage);
      const event = sanitizeEvent({ ...fields, t: now, k: kind });
      if (!event) return false;
      arr.push(event);
      if (arr.length > MAX_EVENTS) arr.splice(0, arr.length - MAX_EVENTS);
      storage.setItem(LOG_KEY, JSON.stringify(arr));
      return true;
    } catch { return false; }
  }
  function clear(storage) {
    try { storage.removeItem(LOG_KEY); return true; } catch { return false; }
  }

  // ── 汇总：把事件流按题、按类型聚合 ──
  function aggregate(events) {
    const list = Array.isArray(events) ? events : [];
    const perProblem = new Map();
    const kindCounts = {};
    const verdicts = {};
    const runStats = { ok: 0, ce: 0, tle: 0, re: 0, error: 0 };
    const templateCounts = {};
    const days = new Set();
    let firstT = null, lastT = null, mockStarts = 0, mockEnds = 0, mockAborts = 0, planChecks = 0, planUnchecks = 0, aiCompares = 0;
    const getP = id => {
      if (!perProblem.has(id)) perProblem.set(id, {
        id, opens: 0, codeStarts: 0, runs: 0, submits: 0, acs: 0, refs: 0,
        verdicts: {}, templates: [], aiCompareCount: 0, lastAiCompare: null,
        firstOpen: null, firstCode: null, firstRun: null,
        firstSubmit: null, firstAc: null, firstRef: null, lastT: null
      });
      return perProblem.get(id);
    };
    for (const ev of list) {
      if (!ev || !Number.isFinite(ev.t) || !validKind(ev.k)) continue;
      kindCounts[ev.k] = (kindCounts[ev.k] || 0) + 1;
      const dk = dateKey(ev.t); if (dk) days.add(dk);
      if (firstT === null || ev.t < firstT) firstT = ev.t;
      if (lastT === null || ev.t > lastT) lastT = ev.t;
      const id = typeof ev.id === 'string' && ev.id ? ev.id : null;
      const p = id ? getP(id) : null;
      if (p) { p.lastT = ev.t; }
      switch (ev.k) {
        case 'open': if (p) { p.opens++; if (p.firstOpen === null) p.firstOpen = ev.t; } break;
        case 'code': if (p) { p.codeStarts++; if (p.firstCode === null) p.firstCode = ev.t; } break;
        case 'run': {
          const st = RUN_LABEL[ev.status] ? ev.status : 'error';
          runStats[st]++;
          if (p) { p.runs++; if (p.firstRun === null) p.firstRun = ev.t; }
          break;
        }
        case 'submit': {
          const v = typeof ev.verdict === 'string' && ev.verdict ? ev.verdict : 'UNKNOWN';
          verdicts[v] = (verdicts[v] || 0) + 1;
          if (p) {
            p.submits++; p.verdicts[v] = (p.verdicts[v] || 0) + 1;
            if (p.firstSubmit === null) p.firstSubmit = ev.t;
            if (v === 'AC') { p.acs++; if (p.firstAc === null) p.firstAc = ev.t; }
          }
          break;
        }
        case 'ref': if (p) { p.refs++; if (p.firstRef === null) p.firstRef = ev.t; } break;
        case 'ai_compare': {
          if (!Number.isSafeInteger(ev.methodIndex) || ev.methodIndex < 1) break;
          aiCompares++;
          if (p) {
            p.aiCompareCount++;
            if (!p.lastAiCompare || ev.t >= p.lastAiCompare.t) {
              p.lastAiCompare = {
                methodIndex: ev.methodIndex,
                methodTitle: typeof ev.methodTitle === 'string' ? ev.methodTitle : '',
                submissionId: typeof ev.submissionId === 'string' ? ev.submissionId : '',
                t: ev.t
              };
            }
          }
          break;
        }
        case 'template': {
          const name = typeof ev.name === 'string' && ev.name ? ev.name : '未知模板';
          templateCounts[name] = (templateCounts[name] || 0) + 1;
          if (p) p.templates.push(name);
          break;
        }
        case 'plan': if (ev.done === false) planUnchecks++; else planChecks++; break;
        case 'mock_start': mockStarts++; break;
        case 'mock_end': mockEnds++; break;
        case 'mock_abort': mockAborts++; break;
      }
    }
    return {
      total: list.length, perProblem, kindCounts, verdicts, runStats, templateCounts,
      days: [...days].sort(), firstT, lastT, mockStarts, mockEnds, mockAborts, planChecks, planUnchecks, aiCompares
    };
  }

  function problemRows(events, problems, status) {
    const list = Array.isArray(problems) ? problems : [];
    const agg = aggregate(events);
    const smap = status || {};
    const byId = new Map(list.map(p => [p.id, p]));
    const ids = new Set([...Object.keys(smap), ...agg.perProblem.keys()]);
    const rows = [];
    for (const id of ids) {
      const p = byId.get(id);
      if (!p) continue;
      const st = smap[id] || {};
      const solved = !!(st.ever_ac || st.verdict === 'AC');
      const totalAttempts = num(st.total_attempts != null ? st.total_attempts : st.attempts);
      const per = agg.perProblem.get(id) || null;
      if (!per && !totalAttempts && !st.verdict) continue;
      const x = per || { opens: 0, codeStarts: 0, runs: 0, submits: 0, acs: 0, refs: 0, verdicts: {}, templates: [], aiCompareCount: 0, lastAiCompare: null, firstOpen: null, firstRun: null, firstSubmit: null, firstAc: null, firstRef: null, lastT: null };
      const firstToAcMin = (x.firstOpen !== null && x.firstAc !== null && x.firstAc >= x.firstOpen) ? Math.round((x.firstAc - x.firstOpen) / 60000) : null;
      rows.push({
        id: p.id, title: p.title, set: p.set || '', difficulty: p.difficulty || '', tags: p.tags || [],
        solved, verdict: typeof st.verdict === 'string' ? st.verdict : '',
        totalAttempts, attemptsCount: num(st.attempts != null ? st.attempts : st.total_attempts),
        lastTime: Number.isFinite(st.last_time) ? st.last_time : null,
        opens: x.opens, codeStarts: x.codeStarts, runs: x.runs, submits: x.submits, acs: x.acs,
        verdicts: x.verdicts, refs: x.refs, templates: x.templates,
        aiCompareCount: x.aiCompareCount || 0, lastAiCompare: x.lastAiCompare || null,
        firstOpen: x.firstOpen, firstRun: x.firstRun, firstSubmit: x.firstSubmit, firstAc: x.firstAc, firstRef: x.firstRef,
        firstToAcMin,
        refBeforeAc: x.firstRef !== null && x.submits > 0 && (x.firstAc === null || x.firstRef <= x.firstAc),
        lastLogTime: x.lastT
      });
    }
    // 最值得担心的排在前面：未过且有提交 > 未过 > 已过但重交多/看题解
    const order = new Map(list.map((p, i) => [p.id, i]));
    rows.sort((a, b) => {
      const score = r => (r.solved ? 0 : 100000) + (r.totalAttempts > 0 ? 10000 : 0) + Math.min(r.totalAttempts, 99) * 100 + (r.refBeforeAc ? 40 : 0) + (r.solved && r.submits >= 2 ? 20 : 0);
      return score(b) - score(a) || (order.get(a.id) || 0) - (order.get(b.id) || 0);
    });
    return { rows, agg };
  }

  function tagRows(problems, status) {
    const smap = status || {};
    const map = new Map();
    for (const p of (problems || [])) {
      for (const tag of (p.tags || [])) {
        if (!map.has(tag)) map.set(tag, { tag, ac: 0, total: 0 });
        const x = map.get(tag); x.total++;
        const st = smap[p.id] || {};
        if (st.ever_ac || st.verdict === 'AC') x.ac++;
      }
    }
    return [...map.values()].sort((a, b) => (a.ac / a.total) - (b.ac / b.total) || b.total - a.total || a.tag.localeCompare(b.tag, 'zh-CN'));
  }

  function fmtVerdicts(v) {
    return Object.entries(v || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => k + '×' + n).join(' / ') || '—';
  }
  function fmtTemplateNames(templates) {
    if (!templates || !templates.length) return '—';
    const counts = {};
    for (const t of templates) counts[t] = (counts[t] || 0) + 1;
    return Object.entries(counts).map(([n, c]) => c > 1 ? n + '×' + c : n).join('、');
  }
  function planLine(planSummary) {
    if (!Array.isArray(planSummary) || !planSummary.length) return '暂无计划数据';
    return planSummary.map(p => p.name + ' ' + p.done + '/' + p.total).join('；');
  }
  function signals(rows, agg, problems, mistakeInfo) {
    const out = [];
    const pending = rows.filter(r => !r.solved && r.totalAttempts > 0);
    if (pending.length) out.push('提交过但还没通过的题：' + pending.slice(0, 8).map(r => r.id + '（累计 ' + r.totalAttempts + ' 次，最近 ' + (r.verdict || '—') + '）').join('、') + (pending.length > 8 ? ' 等 ' + pending.length + ' 题' : ''));
    const refBefore = rows.filter(r => r.refBeforeAc);
    if (refBefore.length) out.push('日志显示在通过前查看过题解的题：' + refBefore.slice(0, 8).map(r => r.id + (r.solved ? '（已过）' : '（仍未过）')).join('、') + (refBefore.length > 8 ? ' 等 ' + refBefore.length + ' 题' : '') + '；建议合上题解脱稿重写。');
    const retry = rows.filter(r => r.totalAttempts >= 3 && !r.solved);
    if (retry.length) out.push('重复提交 ≥3 次仍未通过：' + retry.map(r => r.id + '（' + r.totalAttempts + ' 次）').join('、'));
    if (agg && agg.total) {
      const runs = agg.runStats;
      out.push('自测记录：共 ' + (agg.kindCounts.run || 0) + ' 次（正常 ' + runs.ok + '，编译错误 ' + runs.ce + '，超时 ' + runs.tle + '，异常退出 ' + runs.re + '，运行失败 ' + runs.error + '）。');
      const refCount = agg.kindCounts.ref || 0;
      if (refCount) out.push('查看题解共 ' + refCount + ' 次，分布在 ' + [...agg.perProblem.values()].filter(p => p.refs > 0).length + ' 道题。');
      const aiCompareCount = agg.aiCompares || 0;
      if (aiCompareCount) out.push('AI 题解对比共 ' + aiCompareCount + ' 次，覆盖 ' + [...agg.perProblem.values()].filter(p => p.aiCompareCount > 0).length + ' 道题；建议对照参考思路后合上实现独立重写。');
      const tech = Object.entries(agg.templateCounts).sort((a, b) => b[1] - a[1]);
      if (tech.length) out.push('插入模板：' + tech.slice(0, 6).map(([n, c]) => n + '×' + c).join('、') + (tech.length > 6 ? ' 等 ' + tech.length + ' 种' : '') + '。');
    }
    if (mistakeInfo && mistakeInfo.counts.length) {
      out.push('你的错因标签（自我复盘）：' + mistakeInfo.counts.slice(0, 6).map(c => c.tag + '×' + c.count).join('、') + '；共 ' + mistakeInfo.tagged + ' 题标记、' + mistakeInfo.noteCount + ' 条备注。');
    }
    if (!out.length) out.push('还没有日志事件。先去做一两道题、跑一次自测或看一次题解，这里就会有记录。');
    return out;
  }

  const REPORT_PROMPT = [
    '你是一名熟悉华东师范大学计算机 / 软件工程复试上机考试的 C++ 算法教练。下面是一份由我本机导出的学习诊断报告（不是内嵌 AI 的结论）。请只根据报告里的真实数据做证据驱动的薄弱点诊断；不要泛泛鼓励，不要编造数据里没有的信息；数据不足时请直接写「数据不足」。',
    '',
    '请按以下结构输出：',
    '1. 薄弱考点排序：给出前 3–5 个，按「失分频率 × 考点权重 × 是否依赖题解」排序，每条引用题号或日志证据。',
    '2. 错误模式：从 WA / TLE / RE / CE 的分布、自测记录与最近的错误代码，判断最可能的编码习惯问题（边界、溢出、多组输入、复杂度等）。',
    '3. 看题解依赖：哪些题在查看题解后才通过或提交？列出需要合上重写和间隔复习的题号。',
    '4. 错因复盘：结合我的错因标签、一句话复盘与失败代码，指出最常重复的错误习惯，并给出考前自查清单。',
    '5. 节奏与时间：结合模考、提交记录和打卡记录，判断问题更偏速度、卡题、练习量还是复盘不足。',
    '6. 未来 7 天计划：每天 2–4 个具体动作（具体到题号、模板、重写或自测要求），可执行、可验证。',
    '7. 数据不足的地方请直接写「数据不足」，不要猜测；若日志记录时间晚于部分历史提交，请以「累计提交」字段为准。'
  ].join('\n');

  const REPORT_QUESTIONS = [
    '请按优先级列出我最该补的 3 个薄弱考点，并引用报告中的题目 / 日志证据说明原因。',
    '请给我未来 7 天具体可执行的刷题与复盘计划，每天 2–4 个动作（具体到题号、模板或自测要求）。',
    '请总结我反复出现的错因和编码习惯问题，并给出考前自查清单。',
    '如果接下来只允许我再刷 5 道题或 3 个模板，你建议选哪些？为什么？'
  ];

  function localDate(t) {
    const d = new Date(t);
    return { date: dateKey(t), time: fmtTime(t, false), full: fmtTime(t) };
  }

  function mdCell(v) {
    return String(v == null ? '—' : v).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  }

  // ── 错因标签与最近 7 天小结（错因存储由 review.js 负责；这里兼容缺失/旧数据）──
  function normalizeMistakes(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const allowed = ['边界', '溢出', '复杂度', '审题', '输入输出', '多组数据', '语法/模板', '实现失误'];
    for (const [id, item] of Object.entries(raw)) {
      if (!/^[\w-]+$/.test(id) || !item || typeof item !== 'object' || Array.isArray(item)) continue;
      const tags = Array.isArray(item.tags) ? allowed.filter(t => item.tags.includes(t)) : [];
      const note = typeof item.note === 'string' ? item.note.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
      const src = item.reflection && typeof item.reflection === 'object' && !Array.isArray(item.reflection) ? item.reflection : {};
      const reflection = {};
      for (const key of ['approach', 'complexity', 'blocker', 'signal']) reflection[key] = typeof src[key] === 'string' ? src[key].replace(/\s+/g, ' ').trim().slice(0, 400) : '';
      if (tags.length || note || Object.values(reflection).some(Boolean)) out[id] = { tags, note, reflection };
    }
    return out;
  }

  function mistakeSummary(mistakes) {
    const counts = {};
    let tagged = 0, noteCount = 0, reflectionCount = 0;
    for (const item of Object.values(mistakes || {})) {
      if (!item) continue;
      const tags = Array.isArray(item.tags) ? item.tags : [];
      if (tags.length) tagged++;
      if (item.note) noteCount++;
      if (item.reflection && Object.values(item.reflection).some(Boolean)) reflectionCount++;
      for (const tag of new Set(tags)) counts[tag] = (counts[tag] || 0) + 1;
    }
    const list = Object.entries(counts).map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));
    return { counts: list, tagged, noteCount, reflectionCount };
  }

  function localDayStart(ts) {
    const d = new Date(ts);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  function addLocalDays(ts, n) {
    const d = new Date(ts);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
  }
  function validEventList(events) {
    return (Array.isArray(events) ? events : []).filter(ev => ev && Number.isFinite(ev.t) && validKind(ev.k));
  }
  function streakDays(events, now = Date.now()) {
    const days = new Set(validEventList(events).map(ev => dateKey(ev.t)).filter(Boolean));
    let cursor = localDayStart(now);
    if (!days.has(dateKey(cursor))) cursor = addLocalDays(cursor, -1);
    let n = 0;
    while (days.has(dateKey(cursor))) { n++; cursor = addLocalDays(cursor, -1); }
    return n;
  }

  // 最近 7 天（含今天）与之前 7 天的对比；按本地自然日分桶
  function weekSummary(events, now = Date.now()) {
    const today = localDayStart(now);
    const buckets = [];
    for (let i = -13; i <= 0; i++) {
      const key = dateKey(addLocalDays(today, i));
      buckets.push({ key, date: key, events: 0, submits: 0, ac: 0, runs: 0, refs: 0, templates: 0, aiCompares: 0, planChecks: 0, focusMin: 0, mockEnds: 0, acProblems: new Set() });
    }
    const byKey = new Map(buckets.map(b => [b.key, b]));
    for (const ev of validEventList(events)) {
      const b = byKey.get(dateKey(ev.t));
      if (!b) continue;
      b.events++;
      if (ev.k === 'submit') {
        b.submits++;
        if (ev.verdict === 'AC') { b.ac++; if (typeof ev.id === 'string' && ev.id) b.acProblems.add(ev.id); }
      } else if (ev.k === 'run') b.runs++;
      else if (ev.k === 'ref') b.refs++;
      else if (ev.k === 'template') b.templates++;
      else if (ev.k === 'ai_compare') b.aiCompares++;
      else if (ev.k === 'plan' && ev.done !== false) b.planChecks++;
      else if (ev.k === 'focus') { const m = Number(ev.minutes); if (Number.isFinite(m)) b.focusMin += Math.max(0, Math.min(240, Math.round(m))); }
      else if (ev.k === 'mock_end') b.mockEnds++;
    }
    const shape = list => ({
      activeDays: list.filter(d => d.events > 0).length,
      events: list.reduce((s, d) => s + d.events, 0),
      submits: list.reduce((s, d) => s + d.submits, 0),
      ac: list.reduce((s, d) => s + d.ac, 0),
      runs: list.reduce((s, d) => s + d.runs, 0),
      refs: list.reduce((s, d) => s + d.refs, 0),
      templates: list.reduce((s, d) => s + d.templates, 0),
      aiCompares: list.reduce((s, d) => s + d.aiCompares, 0),
      planChecks: list.reduce((s, d) => s + d.planChecks, 0),
      focusMin: list.reduce((s, d) => s + d.focusMin, 0),
      mockEnds: list.reduce((s, d) => s + d.mockEnds, 0),
      acProblems: new Set(list.flatMap(d => [...d.acProblems])).size
    });
    const prev = shape(buckets.slice(0, 7));
    const curRaw = buckets.slice(7);
    const cur = shape(curRaw);
    return {
      // buckets[].key 已经是本地日期 'YYYY-MM-DD'；再喂给 dateKey 会被 new Date(str) 当成 UTC 零点，
      // 在西半球时区会整体回退一天。这里直接用算好的 key。
      from: buckets[7].key, to: buckets[13].key, ...cur, prev,
      streak: streakDays(events, now),
      days: curRaw.map(d => ({ date: d.date, events: d.events, submits: d.submits, ac: d.ac, runs: d.runs, refs: d.refs, templates: d.templates, aiCompares: d.aiCompares, planChecks: d.planChecks, focusMin: d.focusMin }))
    };
  }
  function deltaText(cur, prev) {
    if (cur === prev) return '持平';
    return cur > prev ? '增加 ' + (cur - prev) : '减少 ' + (prev - cur);
  }

  // 近 N 周学习热力图（周一起始的本地自然日网格；只统计合法日志事件）
  function activityHeatmap(events, now = Date.now(), weeks = 12) {
    const count = Math.max(1, Math.min(26, Math.floor(Number(weeks) || 12)));
    const today = localDayStart(now);
    const mondayOffset = (new Date(today).getDay() + 6) % 7;
    const thisMonday = addLocalDays(today, -mondayOffset);
    const start = addLocalDays(thisMonday, -(count - 1) * 7);
    const endTs = addLocalDays(thisMonday, 6);
    const buckets = new Map();
    for (let i = 0; i < count * 7; i++) {
      const ts = addLocalDays(start, i);
      if (ts > today) break;
      buckets.set(dateKey(ts), { date: dateKey(ts), count: 0, ts });
    }
    for (const ev of validEventList(events)) {
      const key = dateKey(ev.t);
      const b = buckets.get(key);
      if (b) b.count++;
    }
    const levelOf = n => n <= 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 9 ? 3 : 4;
    let maxCount = 0, activeDays = 0, totalEvents = 0;
    const grid = [];
    for (let w = 0; w < count; w++) {
      const days = [];
      for (let d = 0; d < 7; d++) {
        const ts = addLocalDays(addLocalDays(start, w * 7), d);
        const b = ts <= today ? buckets.get(dateKey(ts)) : null;
        if (!b) { days.push(null); continue; }
        const level = levelOf(b.count);
        days.push({ date: b.date, count: b.count, level });
        if (b.count > 0) activeDays++;
        totalEvents += b.count;
        if (b.count > maxCount) maxCount = b.count;
      }
      grid.push({ days });
    }
    return { start: dateKey(start), end: dateKey(endTs), today: dateKey(today), weeks: grid, activeDays, totalEvents, maxCount };
  }

  // AI 题解对比的按题轻量汇总（只含题目、匹配方法、提交编号与时间）
  function aiCompareSummary(agg, problems) {
    const titles = new Map((Array.isArray(problems) ? problems : []).map(p => [p.id, p.title]));
    const list = [];
    for (const p of (agg && agg.perProblem ? agg.perProblem.values() : [])) {
      if (!p || !p.aiCompareCount) continue;
      list.push({
        id: p.id, title: titles.get(p.id) || '', count: p.aiCompareCount,
        lastAiCompare: p.lastAiCompare ? { ...p.lastAiCompare } : null
      });
    }
    list.sort((a, b) => num(b.lastAiCompare && b.lastAiCompare.t) - num(a.lastAiCompare && a.lastAiCompare.t) ||
      String(a.id).localeCompare(String(b.id), 'zh-CN'));
    const total = (agg && agg.aiCompares) || (agg && agg.kindCounts && agg.kindCounts.ai_compare) || 0;
    return { total, problemCount: list.length, problems: list };
  }

  // 供页面和导出复用的完整数据模型
  function buildModel(data) {
    // 重新清洗一次：外部传入的旧数据/损坏事件不应把未知类型或多余字段带进报告。
    const events = (Array.isArray(data.events) ? data.events : []).map(sanitizeEvent).filter(Boolean);
    const problems = Array.isArray(data.problems) ? data.problems : [];
    const status = data.status || {};
    const { rows, agg } = problemRows(events, problems, status);
    const tags = tagRows(problems, status);
    const mistakes = normalizeMistakes(data.mistakes);
    for (const r of rows) {
      const m = mistakes[r.id] || { tags: [], note: '', reflection: {} };
      r.mistakeTags = m.tags.slice();
      r.mistakeNote = m.note;
      r.mistakeReflection = { approach: '', complexity: '', blocker: '', signal: '', ...(m.reflection || {}) };
    }
    const mistakeInfo = mistakeSummary(mistakes);
    const now = Number.isFinite(data.now) ? data.now : (data.exportedAt || Date.now());
    const week = weekSummary(events, now);
    const heatmap = activityHeatmap(events, now, 12);
    const signalsList = signals(rows, agg, problems, mistakeInfo);
    const totalProblems = problems.length;
    const solved = problems.filter(p => { const s = status[p.id]; return !!(s && (s.ever_ac || s.verdict === 'AC')); }).length;
    const pending = rows.filter(r => !r.solved && r.totalAttempts > 0).length;
    const mockHistory = Array.isArray(data.mockHistory) ? data.mockHistory : [];
    const planSummary = Array.isArray(data.planSummary) ? data.planSummary : [];
    const aiCompare = aiCompareSummary(agg, problems);
    return {
      events, problems, status, rows, agg, tags, signals: signalsList, aiCompare,
      mistakes, mistakeSummary: mistakeInfo, week, heatmap,
      overview: {
        totalProblems, solved, solvedPct: totalProblems ? Math.round(solved / totalProblems * 100) : 0,
        pending, logDays: agg.days.length, logFirst: agg.firstT, logLast: agg.lastT,
        submitCount: agg.kindCounts.submit || 0, runCount: agg.kindCounts.run || 0,
        refCount: agg.kindCounts.ref || 0, templateCount: agg.kindCounts.template || 0,
        aiCompareCount: agg.aiCompares || 0,
        planCheckCount: agg.planChecks || 0, mockHistoryCount: mockHistory.length,
        streakDays: week.streak, mistakeCount: mistakeInfo.tagged, mistakeNoteCount: mistakeInfo.noteCount,
        weekEvents: week.events, weekSubmits: week.submits, weekAc: week.ac, focusMinutes: week.focusMin
      },
      mockHistory, planSummary, activePlan: data.activePlan || null,
      includeCode: !!data.includeCode,
      exportedAt: data.exportedAt || Date.now(),
      appVersion: data.appVersion || ''
    };
  }

  function latestFailed(history) {
    if (!Array.isArray(history)) return null;
    let best = null;
    for (const rec of history) {
      if (!rec || rec.verdict === 'AC') continue;
      if (typeof rec.submission_id !== 'string' && !Number.isFinite(rec.time)) continue;
      if (!best || num(rec.time) > num(best.time)) best = rec;
    }
    return best;
  }

  function mistakeCell(row) {
    if (!row) return '—';
    const tags = Array.isArray(row.mistakeTags) && row.mistakeTags.length ? row.mistakeTags.join('、') : '';
    const note = row.mistakeNote ? '备注：' + row.mistakeNote : '';
    const rf = row.mistakeReflection || {};
    const parts = [];
    if (rf.approach) parts.push('思路：' + rf.approach);
    if (rf.complexity) parts.push('复杂度：' + rf.complexity);
    if (rf.blocker) parts.push('卡点：' + rf.blocker);
    if (rf.signal) parts.push('下次信号：' + rf.signal);
    return [tags, ...parts, note].filter(Boolean).join('；') || '—';
  }

﻿  function numberOrZero(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }

  function normalizeSkillReport(map) {
    if (!map || typeof map !== 'object' || !Array.isArray(map.nodes)) return null;
    const nodes = map.nodes.filter(n => n && typeof n === 'object').map(n => ({
      id: String(n.id || ''), name: String(n.name || ''), domain: String(n.domain || ''),
      total: numberOrZero(n.total), solvedCount: numberOrZero(n.solvedCount),
      mastery: numberOrZero(n.mastery), coverage: numberOrZero(n.coverage),
      independence: numberOrZero(n.independence), retention: numberOrZero(n.retention),
      levelLabel: String(n.levelLabel || '')
    })).filter(n => n.name);
    if (!nodes.length) return null;
    const overall = map.overall && typeof map.overall === 'object' ? map.overall : {};
    nodes.sort((a, b) => a.mastery - b.mastery || (b.total - b.solvedCount) - (a.total - a.solvedCount));
    return {
      overall: {
        mastery: numberOrZero(overall.mastery),
        solvedCount: numberOrZero(overall.solvedCount),
        total: numberOrZero(overall.total) || nodes.reduce((sum, n) => sum + n.total, 0)
      },
      nodes
    };
  }

  function normalizeAcwReport(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const part = p => p && typeof p === 'object' ? { done: numberOrZero(p.done), total: numberOrZero(p.total) } : null;
    const basic = part(raw.basic), improve = part(raw.improve);
    if (!basic || !improve || (!basic.total && !improve.total)) return null;
    return { basic, improve, done: basic.done + improve.done, total: basic.total + improve.total };
  }

  function focusReport(events, now) {
    const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now();
    const d = new Date(nowMs);
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    // 与 weekSummary 一样用「本地自然日」减天数，不用 6*86400000 硬减（跨夏令时会差一小时）。
    const weekStart = addLocalDays(dayStart, -6);
    let today = 0, todayCount = 0, week = 0, total = 0, sessions = 0;
    for (const ev of events) {
      if (!ev || ev.k !== 'focus') continue;
      const m = Number(ev.minutes), t = Number(ev.t);
      if (!Number.isFinite(m) || !Number.isFinite(t) || t > nowMs + 60000) continue;
      const mins = Math.max(0, Math.min(240, Math.round(m)));
      total += mins; sessions++;
      if (t >= dayStart) { today += mins; todayCount++; }
      if (t >= weekStart) week += mins;
    }
    return { today, todayCount, week, total, sessions };
  }

  function mistakeReportLines(mistakes, titles, limit) {
    const lines = [];
    for (const [id, m] of Object.entries(mistakes || {})) {
      if (lines.length >= limit) break;
      const parts = [];
      if (Array.isArray(m.tags) && m.tags.length) parts.push('错因：' + m.tags.join('、'));
      if (m.note) parts.push('一句话复盘：' + m.note);
      const r = m.reflection || {};
      if (r.approach) parts.push('做法：' + r.approach);
      if (r.complexity) parts.push('复杂度：' + r.complexity);
      if (r.blocker) parts.push('卡点：' + r.blocker);
      if (r.signal) parts.push('下次信号：' + r.signal);
      if (!parts.length) continue;
      lines.push('- ' + mdCell(id) + ' ' + mdCell(titles.get(id) || '') + '：' + parts.join('；'));
    }
    return lines;
  }

  function buildMarkdown(data, options = {}) {
    const mode = (options.mode || data.reportMode) === 'compact' ? 'compact' : 'full';
    const compact = mode === 'compact';
    const model = options.model || buildModel(data);
    const agg = model.agg, ov = model.overview;
    const aiCompare = model.aiCompare || aiCompareSummary(agg, model.problems);
    const histories = data.histories && typeof data.histories === 'object' ? data.histories : {};
    const skills = normalizeSkillReport(data.skillMap);
    const acw = normalizeAcwReport(data.acwProgress);
    const focus = focusReport(model.events, model.exportedAt);
    const focusGoal = Number.isFinite(Number(data.focusGoal)) && Number(data.focusGoal) > 0 ? Math.round(Number(data.focusGoal)) : null;
    const includeCode = !compact && model.includeCode === true;
    const maxEvents = compact ? 40 : MAX_REPORT_EVENTS;
    const lines = [];
    const titles = new Map(model.problems.map(p => [p.id, p.title]));
    lines.push('# 华师机考 · 学习诊断报告', '');
    lines.push('> 报告模式：' + (compact ? '精简速诊版（不含逐题证据表与代码）' : '完整版'), '> 导出时间：' + fmtTime(model.exportedAt), '> 应用版本：华师机考工作台' + (model.appVersion ? ' v' + model.appVersion : ''), '> 数据来源：本机浏览器学习日志 `studyLog` + 本机判题服务的提交记录 + 本机能力地图 / AcWing 本地打卡；全部由你的电脑本地生成，不调用任何 AI 接口。');
    lines.push('> 日志记录时间是 ' + (agg.firstT ? fmtTime(agg.firstT) : '（暂无记录）') + ' 至 ' + (agg.lastT ? fmtTime(agg.lastT) : '（暂无记录）') + '。日志是过程记录，开始记录之前的提交仍计入「累计提交」，但不会出现在「日志内」统计里。');
    lines.push('> 复现/更新方式：工作台「学习日志」页 → 复制或导出学习报告。本文件' + (compact ? '为精简模式，只含最多 ' + maxEvents + ' 条关键过程事件；原始 JSON 含全部 ' + agg.total + ' 条记录' : '包含最近 ' + Math.min(agg.total, MAX_REPORT_EVENTS) + ' 条过程日志；原始 JSON 含全部 ' + agg.total + ' 条（上限 ' + MAX_EVENTS + '），并含逐题证据表') + '。');
    lines.push('> 隐私提醒：报告包含你的学习记录' + (includeCode ? '与最近未通过提交的代码片段' : '（未包含未通过代码）') + '，请自行决定是否分享或上传给外部 AI。', '');
    const historyErrors = data.historyErrors && typeof data.historyErrors === 'object' ? data.historyErrors : {};
    if (Object.keys(historyErrors).length) {
      lines.push('> ⚠️ 数据完整性提示：有 ' + Object.keys(historyErrors).length + ' 道题的提交历史未能读取，本报告标记为不完整。请恢复服务后重试导出。', '');
    }
    lines.push('## 使用说明（给 AI）', '', REPORT_PROMPT, '');

    lines.push('## 一、学习概况', '');
    lines.push('- 真题进度：已通过 **' + ov.solved + ' / ' + ov.totalProblems + '**（' + ov.solvedPct + '%）；提交过但尚未通过：**' + ov.pending + '** 题。');
    lines.push('- 过程日志：共 **' + agg.total + '** 条，覆盖 **' + ov.logDays + '** 个自然日、' + agg.perProblem.size + ' 道题。');
    lines.push('- 日志内提交：**' + ov.submitCount + '** 次，判定分布 ' + fmtVerdicts(agg.verdicts) + '。');
    lines.push('- 最近 7 天（' + model.week.from + ' ~ ' + model.week.to + '）：有记录 **' + model.week.activeDays + '** 天，事件 ' + model.week.events + ' 条，提交 ' + model.week.submits + ' 次（AC ' + model.week.ac + ' 次，涉及 ' + model.week.acProblems + ' 道题），自测 ' + model.week.runs + ' 次，看题解 ' + model.week.refs + ' 次，AI 对比 ' + (model.week.aiCompares || 0) + ' 次，计划打卡 ' + model.week.planChecks + ' 次；较前 7 天事件数' + deltaText(model.week.events, model.week.prev.events) + '。连续学习 **' + model.week.streak + '** 天。');
    lines.push('- 专注学习：今日 **' + focus.today + '** 分钟（' + focus.todayCount + ' 次），近 7 天 **' + focus.week + '** 分钟，累计 **' + focus.total + '** 分钟（' + focus.sessions + ' 次）；每日专注目标：' + (focusGoal ? focusGoal + ' 分钟' : '未设置') + '。');
    lines.push('- 错因自我标记：**' + model.mistakeSummary.tagged + '** 题有标签，' + model.mistakeSummary.noteCount + ' 题有复盘备注' + (model.mistakeSummary.counts.length ? '；最高频：' + model.mistakeSummary.counts.slice(0, 5).map(c => c.tag + '×' + c.count).join('、') : '') + '。');
    lines.push('- 日志内自测：**' + ov.runCount + '** 次（正常 ' + agg.runStats.ok + ' / 编译错误 ' + agg.runStats.ce + ' / 超时 ' + agg.runStats.tle + ' / 异常退出 ' + agg.runStats.re + ' / 运行失败 ' + agg.runStats.error + '）。');
    lines.push('- 查看题解：**' + ov.refCount + '** 次；插入模板：**' + ov.templateCount + '** 次' + (Object.keys(agg.templateCounts).length ? '（' + Object.entries(agg.templateCounts).sort((a, b) => b[1] - a[1]).map(([n, c]) => n + '×' + c).join('、') + '）' : '') + '。');
    lines.push('- AI 题解对比：**' + aiCompare.total + '** 次，覆盖 **' + aiCompare.problemCount + '** 道题；仅记录题目、匹配方法、提交编号与时间等轻量元数据，不含代码或完整对比正文。');
    lines.push('- 计划打卡：日志内完成 ' + agg.planChecks + ' 次、取消 ' + agg.planUnchecks + ' 次；当前路线进度：' + planLine(model.planSummary) + (model.activePlan ? '（当前路线 ' + model.activePlan + '）' : '') + '。');
    lines.push('- 模考：本机历史 ' + model.mockHistory.length + ' 场；日志内开始 ' + agg.mockStarts + ' 次、交卷 ' + agg.mockEnds + ' 次、放弃 ' + agg.mockAborts + ' 次。');
    if (model.mockHistory.length) {
      const last = model.mockHistory.slice().sort((a, b) => num(a.end || a.start) - num(b.end || b.start)).pop();
      if (last) lines.push('  - 最近一场：' + (last.set || '—') + '，限时内通过 ' + num(last.acCount) + '/' + num(last.total) + '，时间 ' + fmtTime(last.end || last.start) + '。');
    }
    lines.push('');

    lines.push('## 二、能力地图摘要（本地计算，按掌握度升序）', '');
    if (skills) {
      lines.push('- 整体掌握度：**' + skills.overall.mastery + ' / 100**；已通过覆盖 ' + skills.overall.solvedCount + ' 题次（' + skills.nodes.length + ' 个能力节点）。');
      lines.push('- 掌握度 = 通过覆盖 60% + 独立通过 20% + 复习保持 20%；由本机题库和提交记录计算，仅用于定位薄弱方向。', '');
      lines.push('| 能力节点 | 已通过 / 总数 | 掌握度 | 覆盖 | 独立 | 保持 |', '| --- | --- | --- | --- | --- | --- |');
      for (const n of skills.nodes.slice(0, compact ? 4 : 8)) {
        lines.push('| ' + mdCell(n.name) + ' | ' + n.solvedCount + ' / ' + n.total + ' | ' + n.mastery + ' | ' + Math.round(n.coverage * 100) + '% | ' + Math.round(n.independence * 100) + '% | ' + Math.round(n.retention * 100) + '% |');
      }
      if (skills.nodes.length > (compact ? 4 : 8)) lines.push('', '_仅列出掌握度最低的 ' + (compact ? 4 : 8) + ' 个节点；完整节点数据见原始 JSON 或应用能力地图。_');
    } else lines.push('_本次数据未包含能力地图摘要。_');
    lines.push('');

    lines.push('## 三、AcWing 本地刷题进度', '');
    if (acw) {
      lines.push('- 算法基础课：已标记 **' + acw.basic.done + ' / ' + acw.basic.total + '** 道（剩余 ' + Math.max(0, acw.basic.total - acw.basic.done) + ' 道）。');
      lines.push('- 算法提高课：已标记 **' + acw.improve.done + ' / ' + acw.improve.total + '** 道（剩余 ' + Math.max(0, acw.improve.total - acw.improve.done) + ' 道）。');
      lines.push('- 合计已标记 **' + acw.done + ' / ' + acw.total + '** 道。说明：这是本机手动「标记已刷」的题单进度，不代表 AcWing 官方 AC 或提交记录。');
    } else lines.push('_本次数据未包含 AcWing 本地刷题进度。_');
    lines.push('');

    lines.push('## 四、考点掌握度（来自判题服务，按掌握率升序）', '');
    if (model.tags.length) {
      lines.push('| 考点 | 已通过 / 总数 | 掌握率 |', '| --- | --- | --- |');
      for (const t of model.tags) lines.push('| ' + mdCell(t.tag) + ' | ' + t.ac + ' / ' + t.total + ' | ' + Math.round(t.ac / t.total * 100) + '% |');
    } else lines.push('_暂无题目数据。_');
    lines.push('');

    lines.push('## 五、错题与四问复盘摘要', '');
    const ms = model.mistakes || {};
    const mistakeLines = mistakeReportLines(ms, titles, compact ? 8 : 20);
    if (mistakeLines.length) lines.push(...mistakeLines);
    else lines.push('_暂无错题自我标记或四问复盘。_');
    lines.push('');

    lines.push('## 六、按题证据表', '');
    const evidenceRows = model.rows;
    if (compact) lines.push('_精简模式不包含逐题证据表；如需完整逐题数据请导出完整版报告或原始 JSON。_');
    else if (!evidenceRows.length) lines.push('_日志与提交记录里还没有做题证据。_');
    else {
      lines.push('| 题号 | 题目 | 难度 | 标签 | 状态 | 累计提交 | 日志内提交（判定） | 自测 | 看题解 | 插入模板 | 错因 / 复盘 | 首次打开→首次 AC | 备注 |');
      lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
      const diffCN = { easy: '简单', medium: '中等', hard: '困难' };
      for (const r of evidenceRows) {
        const notes = [];
        if (r.refBeforeAc) notes.push(r.solved ? '看题解后通过' : '看题解后仍未过');
        if (r.totalAttempts >= 3 && !r.solved) notes.push('重复提交未过');
        if (r.solved && r.submits >= 2) notes.push('通过后仍有日志提交');
        if (r.lastTime) notes.push('最近 ' + fmtTime(r.lastTime, false));
        lines.push('| ' + [r.id, r.title, diffCN[r.difficulty] || r.difficulty || '—', (r.tags || []).join('、') || '—',
          r.solved ? '已通过' : (r.totalAttempts ? '未过' : '未做'), r.totalAttempts,
          (r.submits ? r.submits + ' 次（' + fmtVerdicts(r.verdicts) + '）' : '—'), r.runs, r.refs,
          fmtTemplateNames(r.templates), mistakeCell(r), (r.firstToAcMin !== null ? r.firstToAcMin + ' 分钟' : '—'), notes.join('；') || '—'
        ].map(mdCell).join(' | ') + ' |');
      }
    }
    lines.push('');

    lines.push('## 七、AI 题解对比', '');
    lines.push('- AI 题解对比：共 **' + aiCompare.total + '** 次，覆盖 **' + aiCompare.problemCount + '** 道题；仅记录题目、匹配方法、提交编号与时间等轻量元数据，不含代码或完整对比正文。');
    if (compact) {
      lines.push('', '_精简模式仅保留 AI 题解对比计数，不列按题明细；完整版与原始 JSON 提供按题轻量记录。_');
    } else if (!aiCompare.problems.length) {
      lines.push('', '_暂无 AI 题解对比记录。_');
    } else {
      lines.push('', '| 题目 | 匹配方法 | 提交编号 | 对比次数 | 最近对比时间 |', '| --- | --- | --- | --- | --- |');
      for (const p of aiCompare.problems) {
        const last = p.lastAiCompare || {};
        const method = (last.methodIndex ? '#' + last.methodIndex + ' ' : '') + (last.methodTitle || '—');
        lines.push('| ' + [String(p.id) + (p.title ? ' ' + p.title : ''), method, last.submissionId || '—', p.count,
          last.t ? fmtTime(last.t) : '—'].map(mdCell).join(' | ') + ' |');
      }
    }
    lines.push('');

    lines.push('## 八、过程信号（脚本汇总，不是 AI 结论）', '');
    for (const s of model.signals) lines.push('- ' + s);
    lines.push('');

    lines.push('## 九、最近未通过提交与代码' + (includeCode ? '' : '（未包含代码）'), '');
    if (compact) lines.push('_精简模式不包含最近未通过提交的代码；如需从代码层面分析，请在完整版报告中勾选「包含最近未通过代码」。_');
    else {
      const codeBlocks = [];
      if (includeCode) {
        for (const r of evidenceRows) {
          const rec = latestFailed(histories[r.id]);
          if (!rec || typeof rec.code !== 'string' || !rec.code.trim()) continue;
          let code = rec.code;
          let truncated = rec.code_truncated === true;
          if (code.length > MAX_CODE_CHARS) { code = code.slice(0, MAX_CODE_CHARS); truncated = true; }
          codeBlocks.push('### ' + r.id + ' ' + r.title + ' · 最近未通过：' + (rec.verdict || '—') + ' · ' + fmtTime(rec.time));
          codeBlocks.push('```cpp', code, '```');
          if (truncated) codeBlocks.push('_（代码超过 ' + MAX_CODE_CHARS + ' 字符，已截断；完整代码在本机提交记录中。）_');
          codeBlocks.push('');
        }
      }
      if (!includeCode) lines.push('_导出时未勾选「包含最近未通过代码」。如需从代码层面诊断写法问题，请回到「学习日志」勾选后重新导出。_');
      else if (!codeBlocks.length) lines.push('_没有可展示的未通过提交代码（可能尚未提交，或历史提交没有保存代码）。_');
      else lines.push(...codeBlocks);
    }
    lines.push('');

    const keyKinds = new Set(['submit', 'ref', 'plan', 'focus', 'mock_start', 'mock_end', 'mock_abort']);
    const planNames = new Map(model.planSummary.map(p => [p.id, p.name]));
    let shown;
    if (compact) {
      // 精简模式对 AI 对比只保留计数；时间线也不再展示其匹配方法等明细。
      const nonAi = model.events.filter(ev => ev.k !== 'ai_compare');
      const keyEvents = nonAi.filter(ev => keyKinds.has(ev.k));
      shown = (keyEvents.length ? keyEvents : nonAi).slice(-maxEvents);
    }
    else shown = model.events.slice(-maxEvents);
    lines.push('## 十、学习过程时间线（' + (compact ? '最近 ' + shown.length + ' 条关键事件' : '最近 ' + shown.length + ' 条，按时间先后') + '）', '');
    if (!shown.length) lines.push(compact && model.events.length ? '_精简模式仅保留 AI 题解对比计数，没有其他关键事件可列。_' : '_暂无日志事件。_');
    else {
      lines.push('| 时间 | 事件 | 详情 |', '| --- | --- | --- |');
      for (const ev of shown) lines.push('| ' + fmtTime(ev.t) + ' | ' + KINDS[ev.k].label + ' | ' + mdCell(eventDetail(ev, titles, planNames)) + ' |');
    }
    lines.push('');

    lines.push('## 十一、建议向 AI 提问', '');
    for (const q of REPORT_QUESTIONS) lines.push('- ' + q);
    lines.push('');
    lines.push('## 十二、使用提示', '');
    lines.push('- 本报告由本机生成，可直接粘贴或上传给任意外部 AI；应用内不再包含内嵌 AI，也不需要在这里填写任何 API Key。');
    lines.push('- 完整版包含学习概况、能力地图、AcWing 本地进度、错题复盘、逐题证据、AI 题解对比、过程信号与最近 ' + MAX_REPORT_EVENTS + ' 条事件；精简版适合上下文较小的模型，快速给出下一步建议。');
    lines.push('- 如果只需要更原始的数据交给程序处理，请导出「原始数据 (.json)」。');
    lines.push('- 日志只保存在本机浏览器；清空日志不会删除判题服务里的提交记录（提交历史仍可在各题「提交记录」查看）。');
    lines.push('');
    return lines.join('\n');
  }

  function eventDetail(ev, titles, planNames) {
    const id = typeof ev.id === 'string' ? ev.id : '';
    const title = id && titles && titles.has(id) ? ' ' + titles.get(id) : '';
    const where = id ? id + title : '';
    switch (ev.k) {
      case 'open': return where + '（' + ({ practice: '练习', mock: '模考', review: '复盘' }[ev.mode] || '练习') + '）';
      case 'code': return where + ' 开始编写代码';
      case 'run': {
        let s = where + ' 自测：' + (RUN_LABEL[ev.status] || ev.status || '—');
        if (Number.isFinite(ev.ms)) s += '，用时 ' + ev.ms + 'ms';
        if (ev.exit_code != null && ev.exit_code !== 0) s += '，退出码 ' + ev.exit_code;
        return s;
      }
      case 'submit': {
        let s = where + ' 提交 → ' + (ev.verdict || '—') + (ev.passed != null && ev.total != null ? '（通过 ' + ev.passed + '/' + ev.total + ' 组）' : '');
        if (ev.saved === false) s += '（记录未保存）';
        if (ev.mode === 'mock') s += ' · 模考';
        else if (ev.mode === 'review') s += ' · 复盘';
        return s;
      }
      case 'ref': return where + ' 查看题解' + (ev.mode === 'review' ? '（复盘）' : '');
      case 'ai_compare': return where + ' AI 题解对比 · 方法 #' + (ev.methodIndex != null ? ev.methodIndex : '—') + (ev.methodTitle ? '「' + ev.methodTitle + '」' : '');
      case 'template': return where + ' 插入模板「' + (ev.name || '未知') + '」';
      case 'plan': return (planNames && planNames.get(ev.plan) ? planNames.get(ev.plan) : (ev.plan || '学习计划')) + ' · ' + (ev.code || '—') + (ev.done === false ? ' 取消打卡' : ' 打卡完成');
      case 'focus': {
        const m = Number.isFinite(Number(ev.minutes)) ? Math.max(0, Math.round(Number(ev.minutes))) : 0;
        const planned = Number(ev.planned);
        return '专注学习 ' + m + ' 分钟' + (Number.isFinite(planned) && planned > 0 && planned !== m ? '（计划 ' + Math.round(planned) + ' 分钟）' : '');
      }
      case 'mock_start': return (ev.set || '—') + ' · ' + (ev.durMin != null ? ev.durMin + ' 分钟' : '—') + (ev.total != null ? ' · ' + ev.total + ' 题' : '');
      case 'mock_end': return (ev.set || '—') + ' · 限时内通过 ' + (ev.ac != null ? ev.ac : '—') + '/' + (ev.total != null ? ev.total : '—') + (ev.usedMin != null ? ' · 用时 ' + ev.usedMin + ' 分钟' : '');
      case 'mock_abort': return (ev.set || '—') + ' · 主动放弃（不计成绩）';
      default: return where || (KINDS[ev.k] && KINDS[ev.k].label) || '';
    }
  }

  function stripHistoryCode(histories, includeCode) {
    if (!histories || typeof histories !== 'object') return {};
    const out = {};
    for (const [id, records] of Object.entries(histories)) {
      if (!Array.isArray(records)) continue;
      if (includeCode) {
        // 报告只需要与 Markdown 一致的“每题最近一次未通过代码”。
        // 不能把所有 AC 与旧失败源码原样打进 JSON，避免隐私和体积失控。
        const latest = latestFailed(records);
        if (!latest) { out[id] = []; continue; }
        const { code, ...rest } = latest;
        const codeText = typeof code === 'string' ? code.slice(0, MAX_CODE_CHARS) : '';
        const truncated = latest.code_truncated === true || (typeof code === 'string' && code.length > MAX_CODE_CHARS);
        out[id] = [{ ...rest, code: codeText, ...(truncated ? { code_truncated: true } : {}) }];
      } else {
        out[id] = records.map(rec => {
          if (!rec || typeof rec !== 'object') return rec;
          const { code, ...rest } = rec;
          return rest;
        });
      }
    }
    return out;
  }

  function buildJson(data, options = {}) {
    const mode = (data.reportMode === 'compact') ? 'compact' : 'full';
    const model = options.model || buildModel(data);
    const includeCode = mode === 'full' && model.includeCode === true;
    const histories = stripHistoryCode(data.histories || {}, includeCode);
    return {
      app: 'ecnu-oj', kind: 'study-report', version: REPORT_VERSION, reportMode: mode, exportedAt: new Date(model.exportedAt).toISOString(), appVersion: model.appVersion,
      privacyNote: '本文件由本机浏览器学习日志、判题记录与本地打卡生成，包含个人学习数据' + (includeCode ? '及每题最近一次未通过提交的代码片段（每题最多 ' + MAX_CODE_CHARS + ' 字符）' : '，未包含代码') + '，请谨慎分享。',
      reportPrompt: REPORT_PROMPT,
      reportQuestions: REPORT_QUESTIONS,
      overview: model.overview,
      skillSummary: normalizeSkillReport(data.skillMap),
      acwProgress: normalizeAcwReport(data.acwProgress),
      focusSummary: focusReport(model.events, model.exportedAt),
      tags: model.tags,
      problems: model.rows,
      events: model.events,
      weekSummary: model.week,
      aiCompare: model.aiCompare || aiCompareSummary(model.agg, model.problems),
      mistakeSummary: model.mistakeSummary,
      mistakes: model.mistakes,
      planSummary: model.planSummary,
      activePlan: model.activePlan,
      mockHistory: model.mockHistory,
      histories,
      historyErrors: data.historyErrors && typeof data.historyErrors === 'object' ? data.historyErrors : {},
      incomplete: !!(data.historyErrors && Object.keys(data.historyErrors).length)
    };
  }

  function pageStat(label, value, sub) {
    return '<div class="wb-jstat"><b>' + esc(value) + '</b><span>' + esc(label) + '</span>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>';
  }

  function renderPage(data, options = {}) {
    const model = options.model || buildModel(data);
    const ov = model.overview, agg = model.agg;
    const aiCompare = model.aiCompare || aiCompareSummary(agg, model.problems);
    const filter = data.filter || 'all';
    const includeCode = data.includeCode !== false;
    const planNames = new Map(model.planSummary.map(p => [p.id, p.name]));
    const reportMode = data.reportMode === 'compact' ? 'compact' : 'full';
    const compact = reportMode === 'compact';
    const includeCodeActive = includeCode && !compact;
    let html = '<div class="wb-page-head"><div><span class="eyebrow">学习报告</span><h1>把做题过程，变成一份可以带走的报告</h1>' +
      '<p>本地生成，复制或下载后粘贴给外部 AI；应用内无 AI、无需 API Key。</p></div></div>';

    html += '<section class="wb-card wb-report-composer" id="wb-report-card"><div class="wb-card-head"><h2>给 AI 的学习报告</h2><span class="np-pill">本地生成 · 无内嵌 AI</span></div>' +
      '<div class="wb-report-grid"><div class="wb-report-main"><p class="wb-muted">选模式后复制给外部 AI，或下载文件。报告包含学习概况、能力地图、AcWing 本地进度、错题与四问复盘、AI 题解对比（当前 ' + aiCompare.total + ' 次）和过程记录，数据只在本机生成。</p>' +
      '<div class="wb-report-options"><div class="wb-report-mode" role="group" aria-label="报告模式">' +
      '<button type="button" class="wb-report-mode-btn' + (!compact ? ' is-active' : '') + '" data-mode="full" aria-pressed="' + (!compact) + '" onclick="wbJournalSetReportMode(this.dataset.mode)">完整报告</button>' +
      '<button type="button" class="wb-report-mode-btn' + (compact ? ' is-active' : '') + '" data-mode="compact" aria-pressed="' + compact + '" onclick="wbJournalSetReportMode(this.dataset.mode)">精简速诊</button></div>' +
      '<label class="wb-checkline wb-report-code-toggle"><input type="checkbox" id="journal-include-code" ' + (includeCodeActive ? 'checked ' : '') + (compact ? 'disabled ' : '') + 'onchange="wbJournalSetIncludeCode(this.checked)"><span>包含最近未通过代码<small>（每题最多 ' + MAX_CODE_CHARS + ' 字符；精简版不含代码）</small></span></label></div>' +
      '<div class="wb-report-includes">包含：学习概况 · 能力地图 · AcWing 进度 · 错题复盘 · AI 题解对比 · ' + (compact ? '关键过程事件（不含代码）' : '按题证据 · 过程记录 · 可选代码') + '</div>' +
      '<div class="wb-muted wb-report-privacy">报告不自动上传；分享前请确认是否包含学习数据' + (includeCodeActive ? '与最近未通过代码' : '') + '。</div></div>' +
      '<div class="wb-report-actions"><button type="button" class="primary wb-report-copy" onclick="wbJournalCopy()">复制给 AI</button>' +
      '<div class="wb-report-secondary"><button type="button" class="tchip" onclick="wbJournalExport(\'md\')">下载 .md</button>' +
      '<details class="wb-report-more"><summary class="tchip">更多</summary><div class="wb-report-more-menu"><button type="button" class="tchip" onclick="wbJournalExport(\'json\')">下载原始数据 .json</button>' +
      '<button type="button" class="tchip danger" onclick="wbJournalClear()"' + (agg.total ? '' : ' disabled') + '>清空日志</button></div></details></div>' +
      '<div class="wb-journal-status wb-muted" id="journal-status" role="status" aria-live="polite">还没有生成。复制或下载时会按当前模式和选项生成报告。</div></div></div></section>';

    html += '<details class="wb-report-details" id="wb-report-details"><summary><span class="wb-report-details-title">详细记录与完整档案</span><span class="wb-report-details-sub">最近 7 天 ' + model.week.events + ' 条 · 累计 ' + agg.total + ' 条 · 周报 / 热力图 / 按题证据 / AI 对比 / 时间线 / 备份</span></summary><div class="wb-report-details-body">';
    if (data.archiveHtml) html += data.archiveHtml;
    // 最近 7 天小结 + 连续学习天数
    const wk = model.week;
    const maxDay = Math.max(1, ...wk.days.map(d => d.events));
    const weekBars = wk.days.map(d => '<div class="wb-week-day" title="' + esc(d.date) + ' · ' + d.events + ' 条事件"><div class="wb-week-bar"><i style="height:' + Math.round(d.events / maxDay * 100) + '%"></i></div><span>' + esc(d.date.slice(5)) + '</span></div>').join('');
    const weekCard = '<section class="wb-card wb-week-card" id="wb-week"><div class="wb-card-head"><h2>最近 7 天小结</h2><span class="np-pill">连续学习 ' + wk.streak + ' 天</span></div>' +
      '<div class="wb-week-lead">' + esc(wk.from) + ' ~ ' + esc(wk.to) + ' · 有记录 <b>' + wk.activeDays + '</b> 天 · 事件数较前 7 天' + deltaText(wk.events, wk.prev.events) + '</div>' +
      '<div class="wb-week-layout"><div class="wb-week-bars" aria-label="最近 7 天每日事件数">' + weekBars + '</div>' +
      '<div class="wb-week-facts"><div><b>' + wk.submits + '</b><span>提交（AC ' + wk.ac + ' 次，' + wk.acProblems + ' 题）</span></div>' +
      '<div><b>' + wk.runs + '</b><span>自测</span></div><div><b>' + wk.refs + '</b><span>看题解</span></div>' +
      '<div><b>' + wk.templates + '</b><span>插模板</span></div><div><b>' + (wk.aiCompares || 0) + '</b><span>AI 对比</span></div><div><b>' + wk.planChecks + '</b><span>计划打卡</span></div>' +
      (wk.focusMin > 0 ? '<div><b>' + wk.focusMin + '</b><span>专注（分钟）</span></div>' : '') + '</div></div>' +
      '<div class="wb-muted" style="margin-top:8px">对比窗口：' + esc(wk.prev.activeDays) + ' 天有记录、' + wk.prev.events + ' 条事件、' + wk.prev.submits + ' 次提交。连续学习天数按有日志的自然日计算；今天还没记录时从昨天往前算。</div></section>';

    // 近 12 周学习热力图（周一起始）
    const hm = model.heatmap;
    const hmCols = hm.weeks.map(week => '<div class="wb-hm-week">' + week.days.map(d =>
      d ? '<i class="wb-hm-cell lv-' + d.level + '" title="' + esc(d.date) + ' · ' + d.count + ' 条记录" aria-label="' + esc(d.date) + '，' + d.count + ' 条记录"></i>'
        : '<i class="wb-hm-cell future" aria-hidden="true"></i>').join('') + '</div>').join('');
    const hmLabels = ['一', '', '三', '', '五', '', '日'].map(x => '<span>' + x + '</span>').join('');
    const hmLegend = '<span class="wb-hm-legend">少 <i class="wb-hm-cell lv-0"></i><i class="wb-hm-cell lv-1"></i><i class="wb-hm-cell lv-2"></i><i class="wb-hm-cell lv-3"></i><i class="wb-hm-cell lv-4"></i> 多</span>';
    const heatmapCard = '<section class="wb-card wb-heatmap-card" id="wb-heatmap"><div class="wb-card-head"><h2>近 12 周学习热力图</h2><span class="np-pill">活跃 ' + hm.activeDays + ' 天 · ' + hm.totalEvents + ' 条</span></div>' +
      '<div class="wb-hm-scroll"><div class="wb-hm-labels" aria-hidden="true">' + hmLabels + '</div><div class="wb-hm-grid" role="group" aria-label="近 12 周每日学习日志条数热力图">' + hmCols + '</div></div>' +
      '<div class="wb-hm-foot"><span>周期 ' + esc(hm.start) + ' ~ ' + esc(hm.end) + '</span>' + hmLegend + '</div>' +
      '<div class="wb-muted" style="margin-top:6px">每格一天，颜色越深表示当天日志条数越多（≥10 条为最深）；只统计本机学习日志，不代表学习时长。</div></section>';
    // 过程统计 + 信号
    const verdictSummary = fmtVerdicts(agg.verdicts);
    const stats = '<section class="wb-card"><div class="wb-card-head"><h2>过程统计</h2><span class="wb-muted">' + (agg.firstT ? esc(fmtTime(agg.firstT, false)) + ' 起' : '暂无记录') + '</span></div>' +
      '<div class="wb-jstats">' + pageStat('日志条数', agg.total, agg.total ? '覆盖 ' + ov.logDays + ' 天' : '') +
      pageStat('日志内提交', ov.submitCount, verdictSummary) +
      pageStat('日志内自测', ov.runCount, '正常 ' + agg.runStats.ok + ' · CE ' + agg.runStats.ce + ' · TLE ' + agg.runStats.tle + ' · RE ' + agg.runStats.re) +
      pageStat('看题解 / 插模板', ov.refCount + ' / ' + ov.templateCount, Object.keys(agg.templateCounts).length ? '用过 ' + Object.keys(agg.templateCounts).length + ' 种模板' : '') +
      pageStat('AI 题解对比', aiCompare.total, aiCompare.total ? '覆盖 ' + aiCompare.problemCount + ' 道题' : '暂无记录') +
      pageStat('计划打卡', agg.planChecks, planLine(model.planSummary)) +
      pageStat('模考记录', model.mockHistory.length, '日志内开考 ' + agg.mockStarts + ' 次') +
      pageStat('错因标记', model.mistakeSummary.tagged + ' 题', model.mistakeSummary.noteCount + ' 条复盘备注') +
      pageStat('连续学习', wk.streak + ' 天', '按有日志的自然日') + '</div>' +
      '<div class="wb-muted" style="margin-top:12px">「累计提交」和「已通过」来自判题服务，是完整数据；「日志内」统计从 ' + (agg.firstT ? esc(fmtTime(agg.firstT, false)) : '第一次记录') + ' 才开始，更早的过程不在日志里。</div></section>';

    const sigHtml = '<section class="wb-card"><div class="wb-card-head"><h2>脚本发现的线索</h2><span class="wb-muted">不是结论，交给 AI 分析</span></div><ul class="wb-checklist">' +
      model.signals.map(s => '<li>' + esc(s) + '</li>').join('') + '</ul></section>';

    // 按题证据
    const diffCN = { easy: '简单', medium: '中等', hard: '困难' };
    let rowsHtml = '';
    if (model.rows.length) {
      rowsHtml = '<div class="wb-table-scroll"><table class="wb-plan-table wb-journal-table"><thead><tr><th>题号</th><th>题目</th><th>状态</th><th>累计提交</th><th>日志内提交</th><th>自测</th><th>看题解</th><th>模板</th><th>错因 / 复盘</th><th>最近记录</th></tr></thead><tbody>' +
        model.rows.map(r => '<tr><td>' + esc(r.id) + '</td><td><b>' + esc(r.title) + '</b><div class="wb-muted">' + esc((r.set || '') + ' · ' + (diffCN[r.difficulty] || r.difficulty || '—') + (r.tags.length ? ' · ' + r.tags.join(' / ') : '')) + '</div></td>' +
          '<td><span class="wb-jstate ' + (r.solved ? 'ok' : r.totalAttempts ? 'bad' : 'none') + '">' + (r.solved ? '已通过' : r.totalAttempts ? '未过' : '未做') + '</span>' + (r.verdict && !r.solved ? '<div class="wb-muted">最近 ' + esc(r.verdict) + '</div>' : '') + '</td>' +
          '<td>' + r.totalAttempts + '</td><td>' + (r.submits ? r.submits + ' 次<div class="wb-muted">' + esc(fmtVerdicts(r.verdicts)) + '</div>' : '—') + '</td>' +
          '<td>' + r.runs + '</td><td>' + r.refs + (r.refBeforeAc ? '<div class="wb-muted">' + (r.solved ? '通过前看过' : '看过仍未过') + '</div>' : '') + '</td>' +
          '<td>' + esc(fmtTemplateNames(r.templates)) + '</td><td>' + (r.mistakeTags.length ? esc(r.mistakeTags.join('、')) : '—') + (r.mistakeNote ? '<div class="wb-muted">' + esc(r.mistakeNote) + '</div>' : '') + '</td><td>' + esc(r.lastTime ? fmtTime(r.lastTime, false) : (r.lastLogTime ? fmtTime(r.lastLogTime, false) : '—')) + '</td></tr>').join('') + '</tbody></table></div>';
    } else rowsHtml = '<div class="wb-empty-line">还没有做题记录。去「题库」打开一道题，日志就会开始记录。</div>';
    const evidence = '<section class="wb-card" id="wb-evidence"><div class="wb-card-head"><h2>按题证据</h2><span class="wb-muted">' + model.rows.length + ' 道题有记录</span></div>' + rowsHtml + '</section>';

    const aiCompareRows = aiCompare.problems.map(p => {
      const last = p.lastAiCompare || {};
      const method = (last.methodIndex ? '#' + last.methodIndex + ' ' : '') + (last.methodTitle || '—');
      return '<tr><td>' + esc(p.id) + '</td><td><b>' + esc(p.title || '—') + '</b></td><td>' + esc(method) + '</td><td>' + p.count + '</td><td>' + esc(last.submissionId || '—') + '</td><td>' + esc(last.t ? fmtTime(last.t) : '—') + '</td></tr>';
    }).join('');
    const aiCompareCard = '<section class="wb-card" id="wb-ai-compare"><div class="wb-card-head"><h2>AI 题解对比</h2><span class="wb-muted">' + aiCompare.total + ' 次 · ' + aiCompare.problemCount + ' 道题</span></div>' +
      (aiCompare.problems.length
        ? '<div class="wb-table-scroll"><table class="wb-plan-table wb-journal-table"><thead><tr><th>题号</th><th>题目</th><th>匹配方法</th><th>次数</th><th>最近提交</th><th>最近对比</th></tr></thead><tbody>' + aiCompareRows + '</tbody></table></div>'
        : '<div class="wb-empty-line">还没有 AI 题解对比记录。在题目通过后使用「匹配思路」并成功写入笔记，这里会记录题目、匹配方法、提交编号与时间。</div>') +
      '<div class="wb-muted" style="margin-top:8px">只记录题目、匹配方法、提交编号与时间等轻量元数据，不保存代码或完整对比正文。</div></section>';

    html += weekCard + heatmapCard + evidence + aiCompareCard;
    html += '<div class="wb-journal-grid"><div class="wb-home-col">' + stats + '</div><div class="wb-home-col">' + sigHtml + '</div></div>';

    // 时间线
    const events = model.events;
    const filtered = filter === 'all' ? events : events.filter(ev => KINDS[ev.k].group === filter);
    const shown = filtered.slice(-MAX_PAGE_EVENTS).reverse();
    const titles = new Map(model.problems.map(p => [p.id, p.title]));
    const chips = FILTERS.map(([g, label]) => '<button type="button" class="tchip' + (g === filter ? ' on' : '') + '" aria-pressed="' + (g === filter) + '" data-group="' + g + '" onclick="wbJournalSetFilter(this.dataset.group)">' + esc(label) + '</button>').join('');
    html += '<section class="wb-card wb-journal-timeline" id="wb-journal-timeline"><div class="wb-card-head"><h2>过程时间线</h2><span class="wb-muted">最新在前 · 页面显示最近 ' + MAX_PAGE_EVENTS + ' 条 · 报告包含最近 ' + MAX_REPORT_EVENTS + ' 条</span></div>' +
      '<div class="wb-jfilter" role="group" aria-label="按事件类型筛选">' + chips + '</div>';
    if (!shown.length) html += '<div class="wb-empty-line">' + (events.length ? '这个分类下还没有记录。' : '日志是空的。去题库做一道题、跑一次自测，或插入一个模板，再回来看看。') + '</div>';
    else {
      html += '<ol class="wb-timeline">' + shown.map(ev => '<li><time>' + esc(fmtTime(ev.t)) + '</time><span class="wb-tl-kind k-' + esc(KINDS[ev.k].group) + '">' + esc(KINDS[ev.k].label) + '</span><span class="wb-tl-detail">' + esc(eventDetail(ev, titles, planNames)) + '</span></li>').join('') + '</ol>';
      if (filtered.length > shown.length) html += '<div class="wb-muted" style="margin-top:10px">该分类共 ' + filtered.length + ' 条，仅显示最近 ' + shown.length + ' 条。</div>';
    }
    html += '</section>';
    html += '</div></details>';
    return html;
  }

  const api = {
    LOG_KEY, MAX_EVENTS, MAX_REPORT_EVENTS, REPORT_VERSION, MAX_AI_METHOD_TITLE, KINDS, LOG_KINDS: Object.keys(KINDS), FILTERS, REPORT_PROMPT, REPORT_QUESTIONS,
    normalizeSkillReport, normalizeAcwReport, focusReport,
    read, add, clear, aggregate, problemRows, tagRows, signals, buildModel, aiCompareSummary,
    weekSummary, streakDays, mistakeSummary, normalizeMistakes, deltaText, activityHeatmap,
    buildMarkdown, buildJson, renderPage, fmtTime, eventDetail, latestFailed, stripHistoryCode
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJJournal = api;
})();
