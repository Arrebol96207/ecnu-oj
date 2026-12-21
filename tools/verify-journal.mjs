// tools/verify-journal.mjs —— 学习日志 / AI 诊断分析包校验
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

console.log('\n学习日志与 AI 分析包校验');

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

test('AI 分析包（Markdown）：包含给 AI 的任务、概况、考点表、按题证据、信号、时间线和代码开关', () => {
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
  for (const needle of [
    '# 华师机考 · AI 学习诊断分析包', '## 使用说明（给 AI）', '薄弱考点排序', '未来 7 天计划',
    '## 一、学习概况', '已通过 **0 / 35**', '## 二、考点掌握度', '## 三、按题证据表', '2020a1', '骑车路线',
    '## 四、过程信号', '## 五、最近未通过提交与代码', '最近未通过：CE', 'int main(){ broken',
    '## 六、学习过程时间线', '提交判题', '查看题解', '56 天详细日程 2/56', '最近一场：2024'
  ]) assert.ok(md.includes(needle), '缺少内容：' + needle);
  assert.ok(!md.includes('undefined'));
  const noCode = J.buildMarkdown({ ...data, includeCode: false });
  assert.ok(!noCode.includes('int main(){ broken'));
  assert.match(noCode, /未勾选「包含最近错误代码」/);
});

test('代码截断到 1800 字；JSON 导出在未勾选时去掉 code 字段', () => {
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
  assert.equal(jYes.histories['2020a1'][0].code.length, 2500);
  assert.equal(jYes.aiPrompt, J.AI_PROMPT);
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
  assert.match(html, /AI 诊断分析包/);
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
    'journalRecordSubmit', 'journalRecordRun', 'journalCodeEdit', 'function wbRenderJournal', 'function wbJournalExport', 'function wbJournalCopy', 'function wbJournalClear',
    "'9': 'journal'", 'Alt + 6 ~ 9']) {
    assert.ok(indexHtml.includes(marker), '缺少接线：' + marker);
  }
  const journalJs = fs.readFileSync(path.join(oj, 'public', 'js', 'journal.js'), 'utf8');
  for (const marker of ['id="journal-include-code"', 'wbJournalCopy()', "wbJournalExport(\\'md\\')", "wbJournalExport(\\'json\\')", 'wbJournalClear()']) {
    assert.ok(journalJs.includes(marker), 'journal.js 缺少按钮：' + marker);
  }
});

console.log('\n' + (process.exitCode ? '学习日志校验未通过' : '学习日志校验全部通过 ✓ (' + passed + ' 项)'));
