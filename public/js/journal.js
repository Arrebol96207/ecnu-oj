/*
 * 学习日志与 AI 诊断分析包（零依赖，可在 Node 中直接测试）
 * - 记录做题过程事件到 localStorage['studyLog']（最多 3000 条，写满/禁用时静默失败，不影响做题）
 * - 汇总过程证据，生成供 AI 阅读的 Markdown 分析包和原始 JSON
 * - 渲染「学习日志」页面
 */
(() => {
  'use strict';

  const LOG_KEY = 'studyLog';
  const MAX_EVENTS = 3000;
  const MAX_REPORT_EVENTS = 400;
  const MAX_PAGE_EVENTS = 120;
  const MAX_CODE_CHARS = 1800;

  const KINDS = {
    open: { label: '打开题目', group: 'open' },
    code: { label: '开始写码', group: 'open' },
    run: { label: '自测运行', group: 'run' },
    submit: { label: '提交判题', group: 'submit' },
    ref: { label: '查看题解', group: 'ref' },
    template: { label: '插入模板', group: 'template' },
    plan: { label: '计划打卡', group: 'plan' },
    focus: { label: '专注学习', group: 'focus' },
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
    const out = { t: raw.t, k: raw.k };
    for (const [key, value] of Object.entries(raw)) {
      if (key === 't' || key === 'k') continue;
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
    let firstT = null, lastT = null, mockStarts = 0, mockEnds = 0, mockAborts = 0, planChecks = 0, planUnchecks = 0;
    const getP = id => {
      if (!perProblem.has(id)) perProblem.set(id, {
        id, opens: 0, codeStarts: 0, runs: 0, submits: 0, acs: 0, refs: 0,
        verdicts: {}, templates: [], firstOpen: null, firstCode: null, firstRun: null,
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
      days: [...days].sort(), firstT, lastT, mockStarts, mockEnds, mockAborts, planChecks, planUnchecks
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
      const x = per || { opens: 0, codeStarts: 0, runs: 0, submits: 0, acs: 0, refs: 0, verdicts: {}, templates: [], firstOpen: null, firstRun: null, firstSubmit: null, firstAc: null, firstRef: null, lastT: null };
      const firstToAcMin = (x.firstOpen !== null && x.firstAc !== null && x.firstAc >= x.firstOpen) ? Math.round((x.firstAc - x.firstOpen) / 60000) : null;
      rows.push({
        id: p.id, title: p.title, set: p.set || '', difficulty: p.difficulty || '', tags: p.tags || [],
        solved, verdict: typeof st.verdict === 'string' ? st.verdict : '',
        totalAttempts, attemptsCount: num(st.attempts != null ? st.attempts : st.total_attempts),
        lastTime: Number.isFinite(st.last_time) ? st.last_time : null,
        opens: x.opens, codeStarts: x.codeStarts, runs: x.runs, submits: x.submits, acs: x.acs,
        verdicts: x.verdicts, refs: x.refs, templates: x.templates,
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
      const tech = Object.entries(agg.templateCounts).sort((a, b) => b[1] - a[1]);
      if (tech.length) out.push('插入模板：' + tech.slice(0, 6).map(([n, c]) => n + '×' + c).join('、') + (tech.length > 6 ? ' 等 ' + tech.length + ' 种' : '') + '。');
    }
    if (mistakeInfo && mistakeInfo.counts.length) {
      out.push('你的错因标签（自我复盘）：' + mistakeInfo.counts.slice(0, 6).map(c => c.tag + '×' + c.count).join('、') + '；共 ' + mistakeInfo.tagged + ' 题标记、' + mistakeInfo.noteCount + ' 条备注。');
    }
    if (!out.length) out.push('还没有日志事件。先去做一两道题、跑一次自测或看一次题解，这里就会有记录。');
    return out;
  }

  const AI_PROMPT = [
    '你是一名熟悉华东师范大学计算机 / 软件工程复试上机考试的 C++ 算法教练。请根据下面的真实学习数据，做证据驱动的薄弱点诊断；不要泛泛鼓励，不要编造数据里没有的信息。',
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
      buckets.push({ key, date: key, events: 0, submits: 0, ac: 0, runs: 0, refs: 0, templates: 0, planChecks: 0, focusMin: 0, mockEnds: 0, acProblems: new Set() });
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
      planChecks: list.reduce((s, d) => s + d.planChecks, 0),
      focusMin: list.reduce((s, d) => s + d.focusMin, 0),
      mockEnds: list.reduce((s, d) => s + d.mockEnds, 0),
      acProblems: new Set(list.flatMap(d => [...d.acProblems])).size
    });
    const prev = shape(buckets.slice(0, 7));
    const curRaw = buckets.slice(7);
    const cur = shape(curRaw);
    return {
      from: dateKey(buckets[7].key), to: dateKey(buckets[13].key), ...cur, prev,
      streak: streakDays(events, now),
      days: curRaw.map(d => ({ date: d.date, events: d.events, submits: d.submits, ac: d.ac, runs: d.runs, refs: d.refs, templates: d.templates, planChecks: d.planChecks, focusMin: d.focusMin }))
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

  // 供页面和导出复用的完整数据模型
  function buildModel(data) {
    const events = Array.isArray(data.events) ? data.events : [];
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
    const now = data.exportedAt || Date.now();
    const week = weekSummary(events, now);
    const heatmap = activityHeatmap(events, now, 12);
    const signalsList = signals(rows, agg, problems, mistakeInfo);
    const totalProblems = problems.length;
    const solved = problems.filter(p => { const s = status[p.id]; return !!(s && (s.ever_ac || s.verdict === 'AC')); }).length;
    const pending = rows.filter(r => !r.solved && r.totalAttempts > 0).length;
    const mockHistory = Array.isArray(data.mockHistory) ? data.mockHistory : [];
    const planSummary = Array.isArray(data.planSummary) ? data.planSummary : [];
    return {
      events, problems, status, rows, agg, tags, signals: signalsList,
      mistakes, mistakeSummary: mistakeInfo, week, heatmap,
      overview: {
        totalProblems, solved, solvedPct: totalProblems ? Math.round(solved / totalProblems * 100) : 0,
        pending, logDays: agg.days.length, logFirst: agg.firstT, logLast: agg.lastT,
        submitCount: agg.kindCounts.submit || 0, runCount: agg.kindCounts.run || 0,
        refCount: agg.kindCounts.ref || 0, templateCount: agg.kindCounts.template || 0,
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

  function buildMarkdown(data) {
    const model = buildModel(data);
    const agg = model.agg, ov = model.overview;
    const histories = data.histories && typeof data.histories === 'object' ? data.histories : {};
    const lines = [];
    const exported = new Date(model.exportedAt);
    lines.push('# 华师机考 · AI 学习诊断分析包', '');
    lines.push('> 导出时间：' + fmtTime(model.exportedAt), '> 应用版本：华师机考工作台' + (model.appVersion ? ' v' + model.appVersion : ''), '> 数据来源：本机浏览器学习日志 `studyLog` + 本机判题服务的提交记录；所有数据由你的电脑本地生成。');
    lines.push('> 日志记录时间是 ' + (agg.firstT ? fmtTime(agg.firstT) : '（暂无记录）') + ' 至 ' + (agg.lastT ? fmtTime(agg.lastT) : '（暂无记录）') + '。日志是过程记录，开始记录之前的提交仍计入「累计提交」，但不会出现在「日志内」统计里。');
    lines.push('> 复现/更新方式：工作台「学习日志」页 → 导出 AI 分析包（.md）。本文件包含最近 ' + Math.min(agg.total, MAX_REPORT_EVENTS) + ' 条过程日志；原始 JSON 含全部 ' + agg.total + ' 条（上限 ' + MAX_EVENTS + '）。');
    lines.push('> 隐私提醒：文件包含你的学习记录' + (model.includeCode ? '与最近未通过提交的代码片段' : '（未包含代码）') + '，请自行决定是否分享或上传。', '');
    lines.push('## 使用说明（给 AI）', '', AI_PROMPT, '');
    lines.push('## 一、学习概况', '');
    lines.push('- 真题进度：已通过 **' + ov.solved + ' / ' + ov.totalProblems + '**（' + ov.solvedPct + '%）；提交过但尚未通过：**' + ov.pending + '** 题。');
    lines.push('- 过程日志：共 **' + agg.total + '** 条，覆盖 **' + ov.logDays + '** 个自然日、' + agg.perProblem.size + ' 道题。');
    lines.push('- 日志内提交：**' + ov.submitCount + '** 次，判定分布 ' + fmtVerdicts(agg.verdicts) + '。');
    lines.push('- 最近 7 天（' + model.week.from + ' ~ ' + model.week.to + '）：有记录 **' + model.week.activeDays + '** 天，事件 ' + model.week.events + ' 条，提交 ' + model.week.submits + ' 次（AC ' + model.week.ac + ' 次，涉及 ' + model.week.acProblems + ' 道题），自测 ' + model.week.runs + ' 次，看题解 ' + model.week.refs + ' 次，计划打卡 ' + model.week.planChecks + ' 次；较前 7 天事件数' + deltaText(model.week.events, model.week.prev.events) + '。连续学习 **' + model.week.streak + '** 天。');
    lines.push('- 错因自我标记：**' + model.mistakeSummary.tagged + '** 题有标签，' + model.mistakeSummary.noteCount + ' 题有复盘备注' + (model.mistakeSummary.counts.length ? '；最高频：' + model.mistakeSummary.counts.slice(0, 5).map(c => c.tag + '×' + c.count).join('、') : '') + '。');
    lines.push('- 日志内自测：**' + ov.runCount + '** 次（正常 ' + agg.runStats.ok + ' / 编译错误 ' + agg.runStats.ce + ' / 超时 ' + agg.runStats.tle + ' / 异常退出 ' + agg.runStats.re + ' / 运行失败 ' + agg.runStats.error + '）。');
    lines.push('- 查看题解：**' + ov.refCount + '** 次；插入模板：**' + ov.templateCount + '** 次' + (Object.keys(agg.templateCounts).length ? '（' + Object.entries(agg.templateCounts).sort((a, b) => b[1] - a[1]).map(([n, c]) => n + '×' + c).join('、') + '）' : '') + '。');
    lines.push('- 计划打卡：日志内完成 ' + agg.planChecks + ' 次、取消 ' + agg.planUnchecks + ' 次；当前路线进度：' + planLine(model.planSummary) + (model.activePlan ? '（当前路线 ' + model.activePlan + '）' : '') + '。');
    lines.push('- 模考：本机历史 ' + model.mockHistory.length + ' 场；日志内开始 ' + agg.mockStarts + ' 次、交卷 ' + agg.mockEnds + ' 次、放弃 ' + agg.mockAborts + ' 次。');
    if (model.mockHistory.length) {
      const last = model.mockHistory.slice().sort((a, b) => num(a.end || a.start) - num(b.end || b.start)).pop();
      if (last) lines.push('  - 最近一场：' + (last.set || '—') + '，限时内通过 ' + num(last.acCount) + '/' + num(last.total) + '，时间 ' + fmtTime(last.end || last.start) + '。');
    }
    lines.push('');
    lines.push('## 二、考点掌握度（来自判题服务，按掌握率升序）', '');
    if (model.tags.length) {
      lines.push('| 考点 | 已通过 / 总数 | 掌握率 |', '| --- | --- | --- |');
      for (const t of model.tags) lines.push('| ' + mdCell(t.tag) + ' | ' + t.ac + ' / ' + t.total + ' | ' + Math.round(t.ac / t.total * 100) + '% |');
    } else lines.push('_暂无题目数据。_');
    lines.push('');
    lines.push('## 三、按题证据表', '');
    const evidenceRows = model.rows;
    if (!evidenceRows.length) lines.push('_日志与提交记录里还没有做题证据。_');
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
    lines.push('## 四、过程信号（脚本汇总，不是 AI 结论）', '');
    for (const s of model.signals) lines.push('- ' + s);
    lines.push('');
    lines.push('## 五、最近未通过提交与代码' + (model.includeCode ? '' : '（未包含代码）'), '');
    const codeBlocks = [];
    if (model.includeCode) {
      for (const r of evidenceRows) {
        const rec = latestFailed(histories[r.id]);
        if (!rec || typeof rec.code !== 'string' || !rec.code.trim()) continue;
        let code = rec.code;
        let truncated = false;
        if (code.length > MAX_CODE_CHARS) { code = code.slice(0, MAX_CODE_CHARS); truncated = true; }
        const ticks = code.includes('```') ? '````' : '```';
        codeBlocks.push('### ' + r.id + ' ' + r.title + ' · 最近未通过：' + (rec.verdict || '—') + ' · ' + fmtTime(rec.time));
        codeBlocks.push('```cpp', code, '```');
        if (truncated) codeBlocks.push('_（代码超过 ' + MAX_CODE_CHARS + ' 字符，已截断；完整代码在本机提交记录中。）_');
        codeBlocks.push('');
      }
    }
    if (!model.includeCode) lines.push('_导出时未勾选「包含最近错误代码」。如需从代码层面诊断写法问题，请回到「学习日志」勾选后重新导出。_');
    else if (!codeBlocks.length) lines.push('_没有可展示的未通过提交代码（可能尚未提交，或历史提交没有保存代码）。_');
    else lines.push(...codeBlocks);
    lines.push('');
    lines.push('## 六、学习过程时间线（最近 ' + Math.min(agg.total, MAX_REPORT_EVENTS) + ' 条，按时间先后）', '');
    const titles = new Map(model.problems.map(p => [p.id, p.title]));
    const planNames = new Map(model.planSummary.map(p => [p.id, p.name]));
    const shown = model.events.slice(-MAX_REPORT_EVENTS);
    if (!shown.length) lines.push('_暂无日志事件。_');
    else {
      lines.push('| 时间 | 事件 | 详情 |', '| --- | --- | --- |');
      for (const ev of shown) lines.push('| ' + fmtTime(ev.t) + ' | ' + KINDS[ev.k].label + ' | ' + mdCell(eventDetail(ev, titles, planNames)) + ' |');
    }
    lines.push('');
    lines.push('## 七、使用提示', '');
    lines.push('- 把本文件整体发给 AI（上传 .md 或复制全文），即可让它按第一节的问题结构输出诊断；不需要另外填写背景。');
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
      default: return where || KINDS[ev.k] ? KINDS[ev.k].label : '';
    }
  }

  function stripHistoryCode(histories, includeCode) {
    if (!histories || typeof histories !== 'object') return {};
    const out = {};
    for (const [id, records] of Object.entries(histories)) {
      if (!Array.isArray(records)) continue;
      out[id] = records.map(rec => {
        if (!rec || typeof rec !== 'object') return rec;
        if (includeCode) return rec;
        const { code, ...rest } = rec;
        return rest;
      });
    }
    return out;
  }

  function buildJson(data) {
    const model = buildModel(data);
    const histories = stripHistoryCode(data.histories || {}, model.includeCode);
    return {
      app: 'ecnu-oj', kind: 'ai-diagnosis-export', version: 2, exportedAt: new Date(model.exportedAt).toISOString(), appVersion: model.appVersion,
      privacyNote: '本文件由本机浏览器学习日志与判题记录生成，包含个人学习数据' + (model.includeCode ? '及最近未通过提交的代码' : '，未包含代码') + '，请谨慎分享。',
      aiPrompt: AI_PROMPT,
      overview: model.overview,
      tags: model.tags,
      problems: model.rows,
      events: model.events,
      weekSummary: model.week,
      mistakeSummary: model.mistakeSummary,
      mistakes: model.mistakes,
      planSummary: model.planSummary,
      activePlan: model.activePlan,
      mockHistory: model.mockHistory,
      histories
    };
  }

  function pageStat(label, value, sub) {
    return '<div class="wb-jstat"><b>' + esc(value) + '</b><span>' + esc(label) + '</span>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>';
  }

  function renderPage(data) {
    const model = buildModel(data);
    const ov = model.overview, agg = model.agg;
    const filter = data.filter || 'all';
    const includeCode = data.includeCode !== false;
    const planNames = new Map(model.planSummary.map(p => [p.id, p.name]));
    let html = '<div class="wb-page-head"><div><span class="eyebrow">学习日志 · AI 诊断</span><h1>把做题过程变成可分析的证据</h1>' +
      '<p>打开题目、自测、提交、看题解、插入模板、计划打卡和模考都会自动记在本机。导出「AI 分析包」后，直接丢给任意 AI，让它按证据指出你的漏洞并给出未来 7 天计划。</p></div></div>';

    html += '<section class="wb-card wb-journal-export"><div class="wb-card-head"><h2>AI 诊断分析包</h2><span class="np-pill">仅在本机生成</span></div>' +
      '<div class="wb-journal-export-grid"><div><p class="wb-muted">Markdown 分析包里已经写好给 AI 的任务和输出结构：薄弱考点排序、错误模式、看题解依赖、错因复盘、节奏判断、7 天计划；并附上学习概况、考点掌握表、错因标签与一句话复盘、最近 ' + MAX_REPORT_EVENTS + ' 条过程日志。复制后粘贴到对话框，或导出 .md 上传即可。</p>' +
      '<label class="wb-checkline"><input type="checkbox" id="journal-include-code" ' + (includeCode ? 'checked ' : '') + 'onchange="wbJournalSetIncludeCode(this.checked)"><span>包含每道题<strong>最近一次未通过</strong>的代码（每题最多 ' + MAX_CODE_CHARS + ' 字符，方便 AI 从代码层面定位问题）</span></label>' +
      '<div class="wb-muted">日志保存在当前浏览器，最多保留 ' + MAX_EVENTS + ' 条；勾选/清空日志不会影响判题服务里的提交记录。分享分析包前请留意其中包含你的学习数据' + (includeCode ? '与代码' : '') + '。</div></div>' +
      '<div class="wb-journal-actions"><button type="button" class="primary" onclick="wbJournalCopy()">复制给 AI 的分析包</button>' +
      '<button type="button" class="tchip" onclick="wbJournalExport(\'md\')">导出分析包 (.md)</button>' +
      '<button type="button" class="tchip" onclick="wbJournalExport(\'json\')">导出原始数据 (.json)</button>' +
      '<button type="button" class="tchip danger" onclick="wbJournalClear()"' + (agg.total ? '' : ' disabled') + '>清空日志</button>' +
      '<div class="wb-journal-status wb-muted" id="journal-status" role="status" aria-live="polite">还没有导出。导出的文件名会带日期和时间。</div></div></div></section>';

    if (data.aiHtml) html += data.aiHtml;
    if (data.archiveHtml) html += data.archiveHtml;

    // 最近 7 天小结 + 连续学习天数
    const wk = model.week;
    const maxDay = Math.max(1, ...wk.days.map(d => d.events));
    const weekBars = wk.days.map(d => '<div class="wb-week-day" title="' + esc(d.date) + ' · ' + d.events + ' 条事件"><div class="wb-week-bar"><i style="height:' + Math.round(d.events / maxDay * 100) + '%"></i></div><span>' + esc(d.date.slice(5)) + '</span></div>').join('');
    const weekCard = '<section class="wb-card wb-week-card"><div class="wb-card-head"><h2>最近 7 天小结</h2><span class="np-pill">连续学习 ' + wk.streak + ' 天</span></div>' +
      '<div class="wb-week-lead">' + esc(wk.from) + ' ~ ' + esc(wk.to) + ' · 有记录 <b>' + wk.activeDays + '</b> 天 · 事件数较前 7 天' + deltaText(wk.events, wk.prev.events) + '</div>' +
      '<div class="wb-week-layout"><div class="wb-week-bars" aria-label="最近 7 天每日事件数">' + weekBars + '</div>' +
      '<div class="wb-week-facts"><div><b>' + wk.submits + '</b><span>提交（AC ' + wk.ac + ' 次，' + wk.acProblems + ' 题）</span></div>' +
      '<div><b>' + wk.runs + '</b><span>自测</span></div><div><b>' + wk.refs + '</b><span>看题解</span></div>' +
      '<div><b>' + wk.templates + '</b><span>插模板</span></div><div><b>' + wk.planChecks + '</b><span>计划打卡</span></div>' +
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
    const evidence = '<section class="wb-card"><div class="wb-card-head"><h2>按题证据</h2><span class="wb-muted">' + model.rows.length + ' 道题有记录</span></div>' + rowsHtml + '</section>';

    html += weekCard + heatmapCard + evidence;
    html += '<div class="wb-journal-grid"><div class="wb-home-col">' + stats + '</div><div class="wb-home-col">' + sigHtml + '</div></div>';

    // 时间线
    const events = model.events;
    const filtered = filter === 'all' ? events : events.filter(ev => KINDS[ev.k].group === filter);
    const shown = filtered.slice(-MAX_PAGE_EVENTS).reverse();
    const titles = new Map(model.problems.map(p => [p.id, p.title]));
    const chips = FILTERS.map(([g, label]) => '<button type="button" class="tchip' + (g === filter ? ' on' : '') + '" aria-pressed="' + (g === filter) + '" data-group="' + g + '" onclick="wbJournalSetFilter(this.dataset.group)">' + esc(label) + '</button>').join('');
    html += '<section class="wb-card wb-journal-timeline"><div class="wb-card-head"><h2>过程时间线</h2><span class="wb-muted">最新在前 · 页面显示最近 ' + MAX_PAGE_EVENTS + ' 条 · 导出包含最近 ' + MAX_REPORT_EVENTS + ' 条</span></div>' +
      '<div class="wb-jfilter" role="group" aria-label="按事件类型筛选">' + chips + '</div>';
    if (!shown.length) html += '<div class="wb-empty-line">' + (events.length ? '这个分类下还没有记录。' : '日志是空的。去题库做一道题、跑一次自测，或插入一个模板，再回来看看。') + '</div>';
    else {
      html += '<ol class="wb-timeline">' + shown.map(ev => '<li><time>' + esc(fmtTime(ev.t)) + '</time><span class="wb-tl-kind k-' + esc(KINDS[ev.k].group) + '">' + esc(KINDS[ev.k].label) + '</span><span class="wb-tl-detail">' + esc(eventDetail(ev, titles, planNames)) + '</span></li>').join('') + '</ol>';
      if (filtered.length > shown.length) html += '<div class="wb-muted" style="margin-top:10px">该分类共 ' + filtered.length + ' 条，仅显示最近 ' + shown.length + ' 条。</div>';
    }
    html += '</section>';
    return html;
  }

  const api = {
    LOG_KEY, MAX_EVENTS, MAX_REPORT_EVENTS, KINDS, FILTERS, AI_PROMPT,
    read, add, clear, aggregate, problemRows, tagRows, signals, buildModel,
    weekSummary, streakDays, mistakeSummary, normalizeMistakes, deltaText, activityHeatmap,
    buildMarkdown, buildJson, renderPage, fmtTime, eventDetail, latestFailed, stripHistoryCode
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJJournal = api;
})();
