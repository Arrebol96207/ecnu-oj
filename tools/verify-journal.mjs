// tools/verify-journal.mjs —— 学习日志 / 可复制学习报告校验
// 用法：node tools/verify-journal.mjs   （退出码 0 = 全部通过）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const require = createRequire(import.meta.url);
const J = require(path.join(oj, 'public', 'js', 'journal.js'));
const backup = require(path.join(oj, 'public', 'js', 'study-backup.js'));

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

const problems = fs.readdirSync(path.join(oj, 'problems')).filter(f => f.endsWith('.json')).map(f => {
  const p = JSON.parse(fs.readFileSync(path.join(oj, 'problems', f), 'utf8'));
  return { id: p.id, title: p.title, set: p.set, tags: p.tags, difficulty: p.difficulty };
});
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const T0 = new Date(2026, 11, 20, 9, 0, 0).getTime();
const MIN = 60000;

console.log('\n学习日志与可复制学习报告校验');

test('记录事件：追加、字段截断、未知类型忽略、损坏数据清洗', () => {
  const s = memoryStorage();
  assert.equal(J.add(s, 'open', { id: '2020a1', mode: 'practice', evil: { nested: 1 } }, T0), true);
  assert.equal(J.add(s, 'nonsense', { id: 'x' }, T0), false);
  assert.equal(J.add(s, 'template', { id: '2020a1', name: 'A'.repeat(500) }, T0 + 1000), true);
  const list = J.read(s);
  assert.equal(list.length, 2);
  assert.equal(list[0].k, 'open');
  assert.equal(list[1].name.length, 200);
  assert.ok(!('evil' in list[0]));
  const bad = memoryStorage({ studyLog: '{broken' });
  assert.deepEqual(J.read(bad), []);
  const tampered = memoryStorage({ studyLog: JSON.stringify([null, { t: T0, k: 'hack' }, { t: 'x', k: 'open' }, { t: T0, k: 'open', id: '2020a1' }]) });
  assert.equal(J.read(tampered).length, 1);
});

test('存储被禁用/配额满时静默失败，不抛异常也不影响做题', () => {
  const s = memoryStorage();
  s._fail(true);
  assert.equal(J.add(s, 'open', { id: 'x' }, T0), false);
  assert.equal(J.clear(s), false);
  assert.deepEqual(J.read(s), []);
});

test('事件超过上限时裁剪最旧记录，并保持时间顺序', () => {
  const s = memoryStorage();
  for (let i = 0; i < J.MAX_EVENTS + 5; i++) J.add(s, 'open', { id: '2020a1' }, T0 + i);
  const list = J.read(s);
  assert.equal(list.length, J.MAX_EVENTS);
  assert.equal(list[0].t, T0 + 5);
  assert.equal(list[list.length - 1].t, T0 + J.MAX_EVENTS + 4);
  assert.equal(J.clear(s), true);
  assert.deepEqual(J.read(s), []);
});

test('汇总：按题统计打开/写码/自测/提交/看题解/模板/首次 AC 用时/题解依赖', () => {
  const s = memoryStorage();
  J.add(s, 'open', { id: '2020a1', mode: 'practice' }, T0);
  J.add(s, 'code', { id: '2020a1' }, T0 + 1000);
  J.add(s, 'run', { id: '2020a1', status: 'ce' }, T0 + 2 * MIN);
  J.add(s, 'run', { id: '2020a1', status: 'ok' }, T0 + 3 * MIN);
  J.add(s, 'submit', { id: '2020a1', verdict: 'WA', passed: 3, total: 12 }, T0 + 5 * MIN);
  J.add(s, 'ref', { id: '2020a1' }, T0 + 7 * MIN);
  J.add(s, 'template', { id: '2020a1', name: '前缀和' }, T0 + 8 * MIN);
  J.add(s, 'submit', { id: '2020a1', verdict: 'AC', passed: 12, total: 12 }, T0 + 12 * MIN);
  J.add(s, 'open', { id: '2020a2', mode: 'practice' }, T0 + 20 * MIN);
  J.add(s, 'ref', { id: '2020a2' }, T0 + 21 * MIN);
  J.add(s, 'submit', { id: '2020a2', verdict: 'TLE' }, T0 + 25 * MIN);
  J.add(s, 'submit', { id: '2020a2', verdict: 'RE' }, T0 + 28 * MIN);
  const events = J.read(s);
  const { rows, agg } = J.problemRows(events, problems, { '2020a1': { ever_ac: true, total_attempts: 2, verdict: 'AC', last_time: T0 + 12 * MIN }, '2020a2': { ever_ac: false, total_attempts: 2, verdict: 'RE', last_time: T0 + 28 * MIN } });
  assert.deepEqual(agg.verdicts, { WA: 1, AC: 1, TLE: 1, RE: 1 });
  assert.deepEqual(agg.runStats, { ok: 1, ce: 1, tle: 0, re: 0, error: 0 });
  assert.deepEqual(agg.templateCounts, { '前缀和': 1 });
  assert.deepEqual(agg.days, ['2026-12-20']);
  const a1 = rows.find(r => r.id === '2020a1'), a2 = rows.find(r => r.id === '2020a2');
  assert.equal(a1.opens, 1); assert.equal(a1.codeStarts, 1); assert.equal(a1.runs, 2); assert.equal(a1.submits, 2); assert.equal(a1.acs, 1);
  assert.equal(a1.refs, 1); assert.deepEqual(a1.templates, ['前缀和']);
  assert.equal(a1.firstToAcMin, 12); assert.equal(a1.refBeforeAc, true);
  assert.equal(a2.refBeforeAc, true); assert.equal(a2.solved, false);
  // 未通过且有提交排最前
  assert.equal(rows[0].id, '2020a2');
  assert.ok(agg.total === 12);
});

test('lookup: 近 400 条日志/报告里的统计与按题表保持一致', () => {
  const s = memoryStorage();
  for (let i = 0; i < 450; i++) J.add(s, 'submit', { id: '2020a3', verdict: i % 3 === 0 ? 'AC' : 'WA', passed: i % 3 === 0 ? 12 : 2, total: 12 }, T0 + i * 1000);
  const md = J.buildMarkdown({ events: J.read(s), problems, status: { '2020a3': { ever_ac: true, total_attempts: 450, verdict: 'AC' } }, exportedAt: T0 + 10 * MIN, includeCode: false, histories: {} });
  assert.match(md, /最近 400 条过程日志/);
  assert.match(md, /450/);
  assert.match(md, /日志内提交：\*\*450\*\* 次/);
  assert.ok(!md.includes('undefined'), '报告不应出现 undefined');
});

test('学习报告（Markdown）：包含给 AI 的任务、概况、能力地图、AcWing 进度、错题复盘、证据、信号、时间线和代码开关', () => {
  const s = memoryStorage();
  J.add(s, 'open', { id: '2020a1', mode: 'practice' }, T0);
  J.add(s, 'submit', { id: '2020a1', verdict: 'WA', passed: 4, total: 12, mode: 'practice' }, T0 + 3 * MIN);
  J.add(s, 'ref', { id: '2020a1' }, T0 + 10 * MIN);
  const events = J.read(s);
  const histories = { '2020a1': [
    { submission_id: 's1', verdict: 'WA', time: T0 + 3 * MIN, code: 'int main(){return 1;}' },
    { submission_id: 's2', verdict: 'CE', time: T0 + 20 * MIN, code: 'int main(){ broken' }
  ] };
  const data = {
    events, problems, status: { '2020a1': { ever_ac: false, total_attempts: 1, verdict: 'WA' } },
    histories, mockHistory: [{ set: '2024', start: T0, end: T0 + 3600000, total: 3, acCount: 2, rows: [] }],
    planSummary: [{ id: 'days56', name: '56 天详细日程', done: 2, total: 56 }], activePlan: 'days56',
    includeCode: true, exportedAt: T0 + 30 * MIN, appVersion: '2.1.0'
  };
  const md = J.buildMarkdown(data);
  const model = J.buildModel(data);
  assert.equal(J.buildMarkdown(data, { model }), md);
  assert.deepEqual(J.buildJson(data, { model }), J.buildJson(data));
  assert.equal(J.renderPage(data, { model }), J.renderPage(data));
  for (const needle of [
    '# 华师机考 · 学习诊断报告', '## 使用说明（给 AI）', '薄弱考点排序', '未来 7 天计划',
    '## 一、学习概况', '已通过 **0 / 35**', '## 二、能力地图摘要', '## 三、AcWing 本地刷题进度',
    '## 四、考点掌握度', '## 五、错题与四问复盘摘要', '## 六、按题证据表', '2020a1', '骑车路线',
    '## 七、AI 题解对比', '暂无 AI 题解对比记录', '## 八、过程信号', '## 九、最近未通过提交与代码', '最近未通过：CE', 'int main(){ broken',
    '## 十、学习过程时间线', '提交判题', '查看题解', '56 天详细日程 2/56', '最近一场：2024',
    '## 十一、建议向 AI 提问', '## 十二、使用提示'
  ]) assert.ok(md.includes(needle), '缺少内容：' + needle);
  assert.ok(!md.includes('undefined'));
  const noCode = J.buildMarkdown({ ...data, includeCode: false });
  assert.ok(!noCode.includes('int main(){ broken'));
  assert.match(noCode, /未勾选「包含最近未通过代码」/);
});

test('代码截断到 1800 字；JSON 只保留最近未通过代码或去掉 code 字段', () => {
  const s = memoryStorage();
  J.add(s, 'submit', { id: '2020a1', verdict: 'WA' }, T0);
  const big = 'x'.repeat(2500);
  const data = { events: J.read(s), problems, status: {}, histories: { '2020a1': [{ verdict: 'WA', time: T0, code: big }] }, includeCode: true, exportedAt: T0 };
  const md = J.buildMarkdown(data);
  assert.ok(!md.includes('x'.repeat(1801)));
  assert.ok(md.includes('x'.repeat(1800)));
  assert.match(md, /已截断/);
  const jNo = J.buildJson({ ...data, includeCode: false });
  assert.equal(jNo.events.length, 1);
  assert.equal('code' in jNo.histories['2020a1'][0], false);
  assert.match(jNo.privacyNote, /未包含代码/);
  const jYes = J.buildJson({ ...data, includeCode: true });
  assert.equal(jYes.histories['2020a1'][0].code.length, 1800);
  const projected = { ...data, histories: { '2020a1': [{ verdict: 'WA', time: T0, code: 'y'.repeat(1800), code_truncated: true }] } };
  const mdProjected = J.buildMarkdown(projected);
  assert.ok(mdProjected.includes('y'.repeat(1800)));
  assert.match(mdProjected, /已截断/);
  assert.equal(J.buildJson(projected).histories['2020a1'][0].code_truncated, true);
  assert.equal(jYes.reportPrompt, J.REPORT_PROMPT);
  assert.equal(jYes.kind, 'study-report');
  assert.deepEqual(jYes.reportQuestions, J.REPORT_QUESTIONS);
  assert.equal('aiPrompt' in jYes, false);
  const jCompact = J.buildJson({ ...data, reportMode: 'compact', includeCode: true });
  assert.equal(jCompact.reportMode, 'compact');
  assert.equal('code' in jCompact.histories['2020a1'][0], false);
  const parsed = JSON.stringify(jYes);
  assert.ok(!parsed.includes('undefined'));
});

test('输出会转义 HTML：日志模板名/题目名里的标签不会变成可执行标签', () => {
  const s = memoryStorage();
  J.add(s, 'template', { id: '2020a1', name: '<img src=x onerror=1>' }, T0);
  J.add(s, 'open', { id: '2020a1', mode: 'practice' }, T0 + 1);
  const html = J.renderPage({ events: J.read(s), problems, status: {}, planSummary: [], includeCode: false, filter: 'all' });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img src=x onerror=1&gt;'));
  const md = J.buildMarkdown({ events: J.read(s), problems, status: {}, includeCode: false, exportedAt: T0 });
  assert.ok(md.includes('&lt;img src=x') || md.includes('<img src=x onerror=1>')); // Markdown 表格内只做管道/换行转义
});

test('页面渲染：空状态、筛选（只看提交）、代码开关、统计数字、清空按钮禁用态', () => {
  const empty = J.renderPage({ events: [], problems, status: {}, planSummary: [], includeCode: true, filter: 'all' });
  assert.match(empty, /还没有做题记录/);
  assert.match(empty, /日志是空的/);
  assert.match(empty, /onclick="wbJournalClear\(\)" disabled/);
  const s = memoryStorage();
  J.add(s, 'open', { id: '2020a1', mode: 'practice' }, T0);
  J.add(s, 'submit', { id: '2020a1', verdict: 'WA', passed: 4, total: 12, mode: 'practice' }, T0 + 1 * MIN);
  const html = J.renderPage({ events: J.read(s), problems, status: { '2020a1': { total_attempts: 1, verdict: 'WA' } }, planSummary: [], includeCode: false, filter: 'submit' });
  assert.match(html, /提交 → WA（通过 4\/12 组）/);
  assert.ok(!html.includes('打开题目（练习）'));
  assert.match(html, /aria-pressed="true"[^>]*data-group="submit"|data-group="submit"[^>]*aria-pressed="true"/);
  assert.match(html, /id="journal-include-code"/);
  assert.ok(!html.includes('id="journal-include-code" checked'));
  assert.match(html, /给 AI 的学习报告/);
});

test('日志页新卡片：最近 7 天小结、错因 / 复盘列与周报数据', () => {
  const now = new Date(2026, 11, 21, 18, 0, 0).getTime();
  const s = memoryStorage();
  J.add(s, 'submit', { id: '2020a1', verdict: 'WA', passed: 4, total: 12, mode: 'practice' }, now - 3600000);
  J.add(s, 'run', { id: '2020a1', status: 'ok', ms: 12 }, now - 1800000);
  const events = J.read(s);
  const problems2 = [{ id: '2020a1', title: '骑车路线', set: '2020-套一', tags: ['前缀和'], difficulty: 'medium' }];
  const mistakes = { '2020a1': { tags: ['边界'], note: 'r 可能等于 n' } };
  const html = J.renderPage({ events, problems: problems2, status: { '2020a1': { total_attempts: 1, verdict: 'WA' } }, mistakes, planSummary: [], includeCode: false, filter: 'all', exportedAt: now });
  for (const needle of ['最近 7 天小结', '连续学习 1 天', '有记录 <b>1</b> 天', '事件数较前 7 天增加 2', '错因 / 复盘', '边界', 'r 可能等于 n', '错因标记', '错因标签（自我复盘）']) {
    assert.ok(html.includes(needle), '日志页缺少：' + needle);
  }
  assert.ok(!html.includes('<img src=x'));
  const md = J.buildMarkdown({ events, problems: problems2, status: { '2020a1': { total_attempts: 1, verdict: 'WA' } }, mistakes, includeCode: false, exportedAt: now });
  assert.match(md, /最近 7 天（2026-12-15 ~ 2026-12-21）/);
  assert.match(md, /错因自我标记：\*\*1\*\* 题有标签/);
  assert.match(md, /边界；备注：r 可能等于 n/);
});

test('备份白名单：studyLog 可导出/导入，坏事件/未知类型被拒绝', () => {
  assert.equal(backup.isBackupKey('studyLog'), true);
  const s = memoryStorage();
  const api = backup.createStudyBackup(() => s);
  const good = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { studyLog: JSON.stringify([{ t: T0, k: 'open', id: '2020a1' }, { t: T0 + 1, k: 'template', name: '前缀和' }]) } });
  assert.equal(api.importText(good, () => true), 1);
  assert.equal(J.read(s).length, 2);
  assert.equal(api.collect().data.studyLog.includes('"k":"open"'), true);
  const bad = tag => assert.throws(() => api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { studyLog: tag } }), () => true), /事件无效|学习日志|JSON 无效/);
  bad('"not-an-array"');
  bad(JSON.stringify([{ t: T0, k: 'hack' }]));
  bad(JSON.stringify([{ t: 'x', k: 'open' }]));
  bad('{broken');
});

test('index.html 已接入日志：脚本、入口、视图、记录钩子、导出按钮、帮助和快捷键', () => {
  for (const marker of ['js/journal.js', 'id="tab-journal"', 'id="view-journal"', 'id="journalbox"',
    "if (t==='journal') wbRenderJournal();", "else if (tab === 'journal') wbRenderJournal();",
    "journalRecord('open'", "journalRecord('ref'", "journalRecord('template'", "journalRecord('plan'", "journalRecord('mock_start'", "journalRecord('mock_end'", "journalRecord('mock_abort'",
    "journalRecord('ai_compare'",
    'journalRecordSubmit', 'journalRecordRun', 'journalCodeEdit', 'function wbRenderJournal', 'function wbJournalExport', 'function wbJournalCopy', 'function wbJournalClear',
    "'9': 'journal'", 'Alt + 6 ~ 9']) {
    assert.ok(indexHtml.includes(marker), '缺少接线：' + marker);
  }
  const journalJs = fs.readFileSync(path.join(oj, 'public', 'js', 'journal.js'), 'utf8');
  for (const marker of ['id="journal-include-code"', 'wbJournalCopy()', "wbJournalExport(\\'md\\')", "wbJournalExport(\\'json\\')", 'wbJournalClear()']) {
    assert.ok(journalJs.includes(marker), 'journal.js 缺少按钮：' + marker);
  }
  assert.ok(indexHtml.includes("(needCode ? '?report=1' : '?brief=1')"), '报告取数应使用轻量 report 投影');
  assert.ok(!indexHtml.includes('?full=1'), '报告构建不应再请求全部源码');
});

test('近 12 周热力图：周一起始、自然日分桶、未来格为 null、level 分档与非法事件过滤', () => {
  const now = new Date(2026, 11, 22, 12).getTime(); // 2026-12-22 周二
  const at = (d, h = 10) => new Date(2026, 11, d, h).getTime();
  const events = [
    { t: at(22, 9), k: 'open' }, { t: at(22, 11), k: 'run' },
    { t: at(21, 8), k: 'open' }, { t: at(21, 9), k: 'run' }, { t: at(21, 10), k: 'template' },
    ...Array.from({ length: 6 }, (_, i) => ({ t: at(20, 8 + i), k: 'open' })),
    ...Array.from({ length: 10 }, (_, i) => ({ t: at(19, i), k: 'run' })),
    { t: new Date(2026, 9, 5, 23, 59).getTime(), k: 'plan' }, // 窗口第一天
    { t: new Date(2026, 9, 4, 23, 59).getTime(), k: 'open' }, // 窗口前一天，忽略
    { t: 'bad', k: 'open' }, { t: at(22, 8), k: 'hack' }
  ];
  const hm = J.activityHeatmap(events, now, 12);
  assert.equal(hm.weeks.length, 12);
  assert.ok(hm.weeks.every(w => w.days.length === 7));
  assert.equal(hm.start, '2026-10-05');
  assert.equal(hm.end, '2026-12-27');
  assert.equal(hm.today, '2026-12-22');
  const cells = hm.weeks.flatMap(w => w.days);
  assert.equal(cells.filter(Boolean).length, 79); // 10-05 ~ 12-22 含首尾
  assert.equal(cells.filter(c => c === null).length, 5); // 12-23 ~ 12-27
  const get = date => cells.find(c => c && c.date === date);
  assert.deepEqual(get('2026-10-05'), { date: '2026-10-05', count: 1, level: 1 });
  assert.equal(get('2026-12-22').count, 2); assert.equal(get('2026-12-22').level, 1);
  assert.equal(get('2026-12-21').count, 3); assert.equal(get('2026-12-21').level, 2);
  assert.equal(get('2026-12-20').count, 6); assert.equal(get('2026-12-20').level, 3);
  assert.equal(get('2026-12-19').count, 10); assert.equal(get('2026-12-19').level, 4);
  assert.equal(get('2026-10-04'), undefined);
  assert.equal(hm.activeDays, 5);
  assert.equal(hm.totalEvents, 22);
  assert.equal(hm.maxCount, 10);
  // 周一必为第一行
  assert.equal(new Date(get('2026-10-05').date + 'T12:00:00').getDay(), 1);
  const empty = J.activityHeatmap([], now, 12);
  assert.equal(empty.activeDays, 0); assert.equal(empty.totalEvents, 0); assert.equal(empty.maxCount, 0);
  assert.ok(empty.weeks.flatMap(w => w.days).filter(Boolean).every(c => c.count === 0 && c.level === 0));
  assert.equal(J.activityHeatmap([], now, 1).weeks.length, 1);
});

test('热力图卡片与完整学习档案卡片接入日志页（顺序、转义、空状态）', () => {
  const now = new Date(2026, 11, 22, 12).getTime();
  const events = [{ t: now, k: 'open', id: '2020a1' }];
  const html = J.renderPage({ events, problems: [{ id: '2020a1', title: 'A', tags: [], difficulty: 'easy', set: '2020-套一' }], status: {}, exportedAt: now, archiveHtml: '<section id="wb-archive">完整学习档案</section>' });
  assert.ok(html.includes('id="wb-heatmap"'));
  assert.ok(html.includes('近 12 周学习热力图'));
  assert.ok(html.includes('活跃 1 天'));
  assert.ok(html.includes('wb-hm-cell lv-1'));
  assert.ok(html.includes('id="wb-archive"'));
  assert.ok(html.indexOf('id="wb-report-card"') < html.indexOf('id="wb-archive"'));
  assert.ok(html.includes('给 AI 的学习报告') && !html.includes('id="ai-card"'));
  assert.ok(html.indexOf('id="wb-archive"') < html.indexOf('id="wb-heatmap"'));
  const empty = J.renderPage({ events: [], problems: [], status: {}, exportedAt: now });
  assert.ok(empty.includes('id="wb-heatmap"'));
  assert.ok(empty.includes('活跃 0 天'));
  const model = J.buildModel({ events, problems: [], status: {}, exportedAt: now });
  assert.ok(model.heatmap && model.heatmap.weeks.length === 12);
});
test('四问复盘进入学习报告：Markdown / JSON 包含四项，空复盘不产生多余文本，旧记录兼容', () => {
  const T0 = new Date(2026, 11, 22, 9).getTime();
  const problems = [{ id: '2020a1', title: 'A', tags: ['模拟'], difficulty: 'easy', set: '2020-套一' }];
  const status = { '2020a1': { ever_ac: false, verdict: 'WA', attempts: 2, total_attempts: 2, last_time: T0 } };
  const events = [{ t: T0, k: 'open', id: '2020a1' }];
  const reflection = { approach: '排序 + 双指针', complexity: 'O(n log n) / O(1)', blocker: '没想到可以排序', signal: '看到两两配对先想排序' };
  const data = { events, problems, status, exportedAt: T0, appVersion: '4.0.0', mistakes: { '2020a1': { tags: ['边界'], note: '边界 n=1 没处理', reflection, updatedAt: T0 } } };
  const md = J.buildMarkdown(data);
  assert.ok(md.includes('做法：排序 + 双指针'));
  assert.ok(md.includes('复杂度：O(n log n) / O(1)'));
  assert.ok(md.includes('卡点：没想到可以排序'));
  assert.ok(md.includes('下次信号：看到两两配对先想排序'));
  const compactMd = J.buildMarkdown({ ...data, reportMode: 'compact', includeCode: true });
  assert.ok(compactMd.includes('精简速诊版') && compactMd.includes('做法：排序 + 双指针'));
  assert.ok(compactMd.includes('精简模式不包含逐题证据表') && compactMd.includes('精简模式不包含最近未通过提交的代码'));
  assert.ok(!md.includes('aiPrompt') && !compactMd.includes('undefined'));
  const json = J.buildJson(data);
  const row = json.problems.find(p => p.id === '2020a1');
  assert.deepEqual(row.mistakeReflection, reflection);
  assert.deepEqual(row.mistakeTags, ['边界']);
  assert.equal(row.mistakeNote, '边界 n=1 没处理');
  assert.deepEqual(json.mistakes['2020a1'].reflection, reflection);
  assert.equal(json.mistakeSummary.reflectionCount, 1);
  // 旧记录/空 reflection 兼容
  const old = J.buildModel({ events, problems, status, exportedAt: T0, mistakes: { '2020a1': { tags: ['边界'], note: '旧备注' } } });
  assert.deepEqual(old.rows.find(r => r.id === '2020a1').mistakeReflection, { approach: '', complexity: '', blocker: '', signal: '' });
  assert.deepEqual(old.mistakes['2020a1'].reflection, { approach: '', complexity: '', blocker: '', signal: '' });
  const mdOld = J.buildMarkdown({ events, problems, status, exportedAt: T0, mistakes: { '2020a1': { tags: ['边界'], note: '旧备注' } } });
  assert.ok(mdOld.includes('备注：旧备注'));
  assert.ok(!mdOld.includes('做法：')); assert.ok(!mdOld.includes('复杂度：')); assert.ok(!mdOld.includes('卡点：'));
});

test('AI 题解对比事件：只保存轻量元数据，非法 methodIndex 拒绝，标题截断，未知/损坏事件兼容', () => {
  assert.equal(J.KINDS.ai_compare.group, 'ref');
  assert.equal(J.LOG_KINDS.includes('ai_compare'), true);
  const s = memoryStorage();
  assert.equal(J.add(s, 'ai_compare', {
    id: '2020a1', methodIndex: 2, methodTitle: 'T'.repeat(300), submissionId: 'sub-1',
    code: 'SECRET_CODE()', note: '完整对比正文', apiKey: 'sk-secret', key: 'k', extra: { deep: 1 }
  }, T0), true);
  const list = J.read(s);
  assert.equal(list.length, 1);
  assert.equal(list[0].k, 'ai_compare');
  assert.equal(list[0].methodIndex, 2);
  assert.equal(list[0].methodTitle.length, J.MAX_AI_METHOD_TITLE);
  assert.equal(list[0].submissionId, 'sub-1');
  for (const key of ['code', 'note', 'apiKey', 'key', 'extra']) assert.equal(key in list[0], false, '不应保存 ' + key);
  // 非法方法编号 / 题号：add 拒绝，不污染已有日志
  for (const bad of [
    { id: '2020a1', methodIndex: 0 },
    { id: '2020a1', methodIndex: -1 },
    { id: '2020a1', methodIndex: 1.5 },
    { id: '2020a1', methodIndex: '2' },
    { methodIndex: 1 },
    { id: 'bad id', methodIndex: 1 }
  ]) assert.equal(J.add(s, 'ai_compare', bad, T0 + 1), false, JSON.stringify(bad));
  assert.equal(J.read(s).length, 1);
  // 已有损坏数据：read 过滤掉非法 ai_compare，保留合法记录
  const tampered = memoryStorage({ studyLog: JSON.stringify([
    { t: T0, k: 'ai_compare', id: '2020a1', methodIndex: 0, methodTitle: 'x' },
    { t: T0, k: 'ai_compare', id: '2020a1', methodIndex: 1, methodTitle: 'ok', submissionId: 's', code: 'SECRET' },
    { t: T0, k: 'hack', id: '2020a1' }
  ]) });
  const cleaned = J.read(tampered);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].methodIndex, 1);
  assert.equal('code' in cleaned[0], false);
});

test('AI 题解对比：按题聚合次数与最近一次信息，周报分桶计数，概览汇总', () => {
  const s = memoryStorage();
  J.add(s, 'ai_compare', { id: '2020a1', methodIndex: 1, methodTitle: '方法一：前缀和', submissionId: 'sub-a' }, T0);
  J.add(s, 'ai_compare', { id: '2020a1', methodIndex: 3, methodTitle: '方法三：差分', submissionId: 'sub-b' }, T0 + 10 * MIN);
  J.add(s, 'ai_compare', { id: '2020a2', methodIndex: 2, methodTitle: '方法二：贪心', submissionId: 'sub-c' }, T0 + 20 * MIN);
  const events = J.read(s);
  const agg = J.aggregate(events);
  assert.equal(agg.aiCompares, 3);
  assert.equal(agg.kindCounts.ai_compare, 3);
  const p1 = agg.perProblem.get('2020a1');
  assert.equal(p1.aiCompareCount, 2);
  assert.deepEqual(p1.lastAiCompare, { methodIndex: 3, methodTitle: '方法三：差分', submissionId: 'sub-b', t: T0 + 10 * MIN });
  const p2 = agg.perProblem.get('2020a2');
  assert.equal(p2.aiCompareCount, 1);
  const { rows } = J.problemRows(events, problems, {});
  const r1 = rows.find(r => r.id === '2020a1');
  assert.equal(r1.aiCompareCount, 2);
  assert.equal(r1.lastAiCompare.methodTitle, '方法三：差分');
  // 当前 7 天与之前 7 天分开计数
  const now = new Date(2026, 11, 30, 12, 0, 0).getTime();
  const weekEvents = [
    { t: now - 24 * 60 * MIN, k: 'ai_compare', id: '2020a1', methodIndex: 1, methodTitle: 'A', submissionId: 's1' },
    { t: now - 8 * 24 * 60 * MIN, k: 'ai_compare', id: '2020a2', methodIndex: 2, methodTitle: 'B', submissionId: 's2' }
  ];
  const w = J.weekSummary(weekEvents, now);
  assert.equal(w.aiCompares, 1);
  assert.equal(w.prev.aiCompares, 1);
  assert.equal(w.days.reduce((n, d) => n + (d.aiCompares || 0), 0), 1);
  const model = J.buildModel({ events, problems, status: {}, exportedAt: T0 + 30 * MIN });
  assert.equal(model.overview.aiCompareCount, 3);
  assert.equal(model.aiCompare.total, 3);
  assert.equal(model.aiCompare.problemCount, 2);
});

test('学习报告 AI 题解对比：完整版按题记录，精简版仅计数，JSON 汇总且不含代码/密钥', () => {
  const s = memoryStorage();
  const SECRET = 'SECRET_AI_COMPARE_CODE_42';
  J.add(s, 'ai_compare', {
    id: '2020a1', methodIndex: 2, methodTitle: '方法二：贪心', submissionId: 'sub-1',
    code: SECRET, note: '完整对比正文 ' + SECRET, apiKey: 'sk-' + SECRET
  }, T0);
  J.add(s, 'ai_compare', { id: '2020a1', methodIndex: 1, methodTitle: '方法一：暴力', submissionId: 'sub-0' }, T0 - 5 * MIN);
  const events = J.read(s);
  const problems2 = [{ id: '2020a1', title: '骑车路线', tags: ['前缀和'], difficulty: 'medium', set: '2020-套一' }];
  const data = { events, problems: problems2, status: {}, includeCode: false, exportedAt: T0 + 10 * MIN, histories: {} };
  const md = J.buildMarkdown(data);
  assert.ok(md.includes('## 七、AI 题解对比'));
  assert.match(md, /AI 题解对比：共 \*\*2\*\* 次/);
  assert.ok(md.includes('2020a1 骑车路线'));
  assert.ok(md.includes('方法二：贪心'));
  assert.ok(md.includes('sub-1'));
  assert.ok(md.includes(J.fmtTime(T0)));
  assert.ok(!md.includes(SECRET));
  assert.ok(!md.includes('完整对比正文 ' + SECRET));
  const compact = J.buildMarkdown({ ...data, reportMode: 'compact' });
  assert.ok(compact.includes('精简速诊版'));
  assert.match(compact, /AI 题解对比：\*\*2\*\* 次/);
  assert.ok(!compact.includes('方法二：贪心'), '精简模式不应包含匹配方法明细');
  assert.ok(!compact.includes('sub-1'), '精简模式不应包含提交编号明细');
  assert.ok(!compact.includes('| 题目 | 匹配方法 |'));
  const json = J.buildJson(data);
  assert.equal(json.version, 4);
  assert.equal(json.aiCompare.total, 2);
  assert.equal(json.aiCompare.problemCount, 1);
  assert.equal(json.aiCompare.problems[0].id, '2020a1');
  assert.equal(json.aiCompare.problems[0].title, '骑车路线');
  assert.equal(json.aiCompare.problems[0].count, 2);
  assert.deepEqual(json.aiCompare.problems[0].lastAiCompare, { methodIndex: 2, methodTitle: '方法二：贪心', submissionId: 'sub-1', t: T0 });
  assert.equal(json.overview.aiCompareCount, 2);
  assert.equal(json.weekSummary.aiCompares, 2);
  const parsed = JSON.stringify(json);
  assert.ok(!parsed.includes(SECRET));
  assert.ok(!parsed.includes('sk-'));
  assert.ok(!parsed.includes('完整对比正文'));
});

test('备份往返：ai_compare 可导出导入；坏字段/密钥字段/未知字段被拒绝', () => {
  const s = memoryStorage();
  assert.equal(J.add(s, 'ai_compare', {
    id: '2020a1', methodIndex: 2, methodTitle: '方法二：贪心', submissionId: 'sub-1',
    code: 'SECRET_CODE', apiKey: 'sk-secret'
  }, T0), true);
  const api = backup.createStudyBackup(() => s);
  const exported = api.collect();
  assert.equal(exported.data.studyLog.includes('"k":"ai_compare"'), true);
  assert.ok(!exported.data.studyLog.includes('SECRET_CODE'));
  assert.deepEqual(Object.keys(JSON.parse(exported.data.studyLog)[0]).sort(), ['id', 'k', 'methodIndex', 'methodTitle', 'submissionId', 't']);
  const s2 = memoryStorage();
  const api2 = backup.createStudyBackup(() => s2);
  assert.equal(api2.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { studyLog: exported.data.studyLog } }), () => true), 1);
  const back = J.read(s2);
  assert.equal(back.length, 1);
  assert.equal(back[0].methodIndex, 2);
  assert.equal(back[0].methodTitle, '方法二：贪心');
  const badLog = events => assert.throws(() => api2.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { studyLog: JSON.stringify(events) } }), () => true), /AI 对比事件无效|事件无效/);
  badLog([{ t: T0, k: 'ai_compare', id: '2020a1', methodIndex: 0 }]);
  badLog([{ t: T0, k: 'ai_compare', id: '2020a1', methodIndex: 1.5 }]);
  badLog([{ t: T0, k: 'ai_compare', id: '2020a1', methodIndex: '1' }]);
  badLog([{ t: T0, k: 'ai_compare', id: '2020a1', methodIndex: 1, methodTitle: 'x'.repeat(201) }]);
  badLog([{ t: T0, k: 'ai_compare', id: '2020a1', methodIndex: 1, methodTitle: 123 }]);
  badLog([{ t: T0, k: 'ai_compare', id: '2020a1', methodIndex: 1, code: 'SECRET' }]);
  badLog([{ t: T0, k: 'ai_compare', id: '2020a1', methodIndex: 1, apiKey: 'sk-secret' }]);
  badLog([{ t: T0, k: 'ai_compare', id: '2020a1', methodIndex: 1, key: 'sk-secret' }]);
  badLog([{ t: T0, k: 'ai_compare', methodIndex: 1 }]);
  badLog([{ t: T0, k: 'open', id: '2020a1', apiKey: 'sk-secret' }]);
  // 旧事件与合法 ai_compare 仍可导入
  const old = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { studyLog: JSON.stringify([
    { t: T0, k: 'open', id: '2020a1' }, { t: T0 + 1, k: 'submit', id: '2020a1', verdict: 'WA' },
    { t: T0 + 2, k: 'ai_compare', id: '2020a1', methodIndex: 1 }
  ]) } });
  assert.equal(api2.importText(old, () => true), 1);
  assert.equal(J.read(s2).length, 3);
});

test('报告 v4 兼容：无 AI 对比的旧数据仍可生成报告，旧 v3 JSON 字段保持可读', () => {
  const s = memoryStorage();
  J.add(s, 'open', { id: '2020a1', mode: 'practice' }, T0);
  J.add(s, 'submit', { id: '2020a1', verdict: 'WA', passed: 1, total: 2 }, T0 + 1000);
  const data = { events: J.read(s), problems, status: { '2020a1': { total_attempts: 1, verdict: 'WA' } }, includeCode: false, exportedAt: T0 + 2000 };
  const json = J.buildJson(data);
  assert.equal(json.version, 4);
  assert.deepEqual(json.aiCompare, { total: 0, problemCount: 0, problems: [] });
  assert.equal(json.overview.aiCompareCount, 0);
  assert.equal(json.weekSummary.aiCompares, 0);
  const md = J.buildMarkdown(data);
  assert.ok(md.includes('## 七、AI 题解对比'));
  assert.ok(md.includes('暂无 AI 题解对比记录'));
  // 模拟旧版 v3 报告（缺少新增字段）：作为 JSON 仍可读取，原有字段保持完整
  const old = JSON.parse(JSON.stringify(json));
  old.version = 3;
  delete old.aiCompare;
  delete old.overview.aiCompareCount;
  delete old.weekSummary.aiCompares;
  const reparsed = JSON.parse(JSON.stringify(old));
  assert.equal(reparsed.version, 3);
  assert.equal(reparsed.kind, 'study-report');
  assert.equal(reparsed.problems[0].id, '2020a1');
  assert.ok(Array.isArray(reparsed.events));
  for (const key of ['app', 'kind', 'reportMode', 'exportedAt', 'overview', 'tags', 'problems', 'events', 'weekSummary', 'mistakeSummary', 'mistakes', 'histories']) {
    assert.ok(key in json, 'v4 应保留旧字段 ' + key);
  }
});
console.log('\n' + (process.exitCode ? '学习日志校验未通过' : '学习日志校验全部通过 ✓ (' + passed + ' 项)'));
