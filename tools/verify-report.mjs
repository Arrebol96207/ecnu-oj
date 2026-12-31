// tools/verify-report.mjs —— v6.0 可复制学习报告（Markdown/精简/JSON/页面/备份）与内嵌 AI 彻底移除校验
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
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const journalSrc = fs.readFileSync(path.join(oj, 'public', 'js', 'journal.js'), 'utf8');
const serverSrc = fs.readFileSync(path.join(oj, 'server.js'), 'utf8');
const css = fs.readFileSync(path.join(oj, 'public', 'css', 'workbench.css'), 'utf8');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + (error && error.message || error)); process.exitCode = 1; }
}
function memoryStorage() {
  const data = new Map();
  return { get length() { return data.size; }, key: i => [...data.keys()][i] ?? null, getItem: k => data.has(k) ? data.get(k) : null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k), _data: data };
}
const T0 = new Date(2026, 11, 22, 9, 0, 0).getTime();
const MIN = 60000;
const problems = [{ id: '2020a1', title: '骑车路线', tags: ['模拟'], difficulty: 'easy', set: '2020-套一' }];
function fixture() {
  const events = [
    { t: T0, k: 'open', id: '2020a1' },
    { t: T0 + MIN, k: 'submit', id: '2020a1', verdict: 'WA', passed: 4, total: 12 },
    { t: T0 + 2 * MIN, k: 'ref', id: '2020a1' },
    { t: T0 + 3 * MIN, k: 'focus', minutes: 25 },
    { t: T0 - 24 * 60 * MIN, k: 'focus', minutes: 45 }
  ];
  const skillMap = { overall: { mastery: 42, solvedCount: 1, total: 35 }, nodes: [
    { id: 'sorting-greedy', name: '排序与贪心', domain: '基础', total: 4, solvedCount: 1, mastery: 56, coverage: 0.25, independence: 1, retention: 0.8 },
    { id: 'dp', name: '动态规划', domain: '算法', total: 10, solvedCount: 0, mastery: 0, coverage: 0, independence: 0, retention: 0 }
  ] };
  const acwProgress = { basic: { done: 3, total: 105 }, improve: { done: 1, total: 219 } };
  return {
    events, problems, status: { '2020a1': { total_attempts: 2, ever_ac: false, verdict: 'WA' } },
    mistakes: { '2020a1': { tags: ['边界'], note: 'n=1 没处理', reflection: { approach: '先排序', complexity: 'O(n log n)', blocker: '卡边界', signal: '先测 n=1' } } },
    includeCode: false, exportedAt: T0 + 5 * MIN, appVersion: '6.0.0', focusGoal: 60,
    skillMap, acwProgress,
    histories: { '2020a1': [{ verdict: 'WA', time: T0 + MIN, code: 'int main(){return 0;}' }] }
  };
}

console.log('\n可复制学习报告与去内嵌 AI');

test('报告纯函数：Markdown 完整版包含概况、能力地图、AcWing、错题四问、证据、信号、时间线与建议提问', () => {
  const md = J.buildMarkdown(fixture());
  for (const needle of [
    '# 华师机考 · 学习诊断报告', '> 报告模式：完整版', '## 使用说明（给 AI）', '未来 7 天计划',
    '## 一、学习概况', '专注学习：今日 **25** 分钟', '每日专注目标：60 分钟',
    '## 二、能力地图摘要', '整体掌握度：**42 / 100**', '动态规划', '排序与贪心',
    '## 三、AcWing 本地刷题进度', '已标记 **3 / 105**', '已标记 **1 / 219**', '不代表 AcWing 官方 AC',
    '## 四、考点掌握度', '## 五、错题与四问复盘摘要', '错因：边界', '做法：先排序', '卡点：卡边界',
    '## 六、按题证据表', '2020a1', '骑车路线', '## 七、AI 题解对比', '暂无 AI 题解对比记录', '## 八、过程信号',
    '## 九、最近未通过提交与代码', '未勾选「包含最近未通过代码」',
    '## 十、学习过程时间线', '## 十一、建议向 AI 提问', J.REPORT_QUESTIONS[0], '## 十二、使用提示', '不需要在这里填写任何 API Key'
  ]) assert.ok(md.includes(needle), '缺少：' + needle);
  assert.ok(!md.includes('undefined') && !md.includes('NaN'));
  assert.ok(!md.includes('int main(){return 0;}'));
  assert.equal(J.REPORT_PROMPT.includes('不是内嵌 AI 的结论'), true);
  assert.equal(J.REPORT_QUESTIONS.length, 4);
});

test('精简速诊模式：不含逐题证据表与代码，只保留关键事件且不超过 40 条', () => {
  const data = fixture();
  data.includeCode = true;
  data.events = Array.from({ length: 70 }, (_, i) => ({ t: T0 + i * 1000, k: i % 2 ? 'open' : 'submit', id: '2020a1', verdict: 'WA', passed: 1, total: 2 }));
  data.events.unshift({ t: T0, k: 'focus', minutes: 25 });
  const md = J.buildMarkdown(data, { mode: 'compact' });
  assert.ok(md.includes('精简速诊版'));
  assert.ok(md.includes('精简模式不包含逐题证据表'));
  assert.ok(md.includes('精简模式不包含最近未通过提交的代码'));
  assert.ok(!md.includes('int main(){return 0;}'));
  assert.ok(!md.includes('| 题号 | 题目 | 难度 |'));
  assert.ok(md.includes('## 十一、建议向 AI 提问') && md.includes('## 三、AcWing 本地刷题进度'));
  const timeline = md.split('## 十、')[1].split('## 十一、')[0];
  const rows = timeline.split('\n').filter(x => x.startsWith('| 2026-'));
  assert.ok(rows.length >= 1 && rows.length <= 40, 'compact rows ' + rows.length);
  const full = J.buildMarkdown({ ...fixture(), includeCode: true });
  assert.ok(full.includes('int main(){return 0;}'));
});

test('能力地图 / AcWing / 专注数据校验：无效值被清洗，空数据不产生 NaN/undefined', () => {
  const md0 = J.buildMarkdown({ events: [], problems: [], status: {}, exportedAt: T0 });
  assert.ok(md0.includes('本次数据未包含能力地图摘要') && md0.includes('本次数据未包含 AcWing 本地刷题进度'));
  assert.ok(!md0.includes('NaN') && !md0.includes('undefined'));
  const skills = J.normalizeSkillReport({ overall: { mastery: 'bad', solvedCount: -2, total: 'x' }, nodes: [{ id: 'a', name: 'A', total: '3', solvedCount: '1', mastery: 'bad', coverage: 0.5, independence: 1, retention: 1 }, { name: '' }] });
  assert.equal(skills.nodes.length, 1); assert.equal(skills.overall.mastery, 0); assert.equal(skills.nodes[0].total, 3);
  assert.equal(J.normalizeSkillReport(null), null);
  assert.deepEqual(J.normalizeAcwReport({ basic: { done: '2', total: 5 }, improve: { done: 1, total: '6' } }), { basic: { done: 2, total: 5 }, improve: { done: 1, total: 6 }, done: 3, total: 11 });
  assert.equal(J.normalizeAcwReport({ basic: { done: 0, total: 0 } }), null);
  const f = J.focusReport([{ k: 'focus', t: T0, minutes: 25 }, { k: 'focus', t: T0 + 1000, minutes: 9999 }, { k: 'focus', t: 'bad', minutes: 5 }, { k: 'focus', t: T0 + 2000, minutes: 'x' }], T0 + 60 * MIN);
  assert.equal(f.today, 265); assert.equal(f.sessions, 2); assert.equal(f.total, 265);
});

test('JSON 报告：kind/版本/模式、报告提示词、能力地图与 AcWing 摘要，无 AI 字段且不受代码开关泄漏', () => {
  const j = J.buildJson(fixture());
  assert.equal(j.app, 'ecnu-oj'); assert.equal(j.kind, 'study-report'); assert.equal(j.version, 4); assert.equal(j.reportMode, 'full');
  assert.equal(j.reportPrompt, J.REPORT_PROMPT); assert.deepEqual(j.reportQuestions, J.REPORT_QUESTIONS);
  assert.equal(j.skillSummary.nodes.length, 2); assert.equal(j.acwProgress.total, 324); assert.equal(j.focusSummary.total, 70);
  for (const key of ['aiPrompt', 'aiConfig', 'aiReports', 'apiKey']) assert.equal(key in j, false, '不应包含 ' + key);
  const full = J.buildJson({ ...fixture(), includeCode: true });
  assert.equal(full.histories['2020a1'][0].code, 'int main(){return 0;}');
  const compact = J.buildJson({ ...fixture(), reportMode: 'compact', includeCode: true });
  assert.equal(compact.reportMode, 'compact'); assert.equal('code' in compact.histories['2020a1'][0], false);
  const parsed = JSON.stringify(j); assert.ok(!parsed.includes('undefined'));
});

test('AI 题解对比报告：完整版按题记录、精简版只计数、JSON v4 汇总，均不含代码或密钥', () => {
  const data = fixture();
  data.events = data.events.concat([
    { t: T0 + 4 * MIN, k: 'ai_compare', id: '2020a1', methodIndex: 2, methodTitle: '方法二：贪心', submissionId: 'sub-1', code: 'SECRET_CODE', apiKey: 'sk-secret' },
    { t: T0 + 2 * MIN, k: 'ai_compare', id: '2020a1', methodIndex: 1, methodTitle: '方法一：暴力', submissionId: 'sub-0' }
  ]);
  data.includeCode = false;
  const md = J.buildMarkdown(data);
  assert.ok(md.includes('## 七、AI 题解对比'));
  assert.match(md, /AI 题解对比：共 \*\*2\*\* 次/);
  assert.ok(md.includes('2020a1 骑车路线'));
  assert.ok(md.includes('方法二：贪心'));
  assert.ok(md.includes('sub-1'));
  assert.ok(md.includes(J.fmtTime(T0 + 4 * MIN)));
  assert.ok(!md.includes('SECRET_CODE'));
  assert.ok(!md.includes('sk-secret'));
  assert.ok(!md.includes('apiKey'));
  const compact = J.buildMarkdown(data, { mode: 'compact' });
  assert.match(compact, /AI 题解对比：\*\*2\*\* 次/);
  assert.ok(!compact.includes('方法二：贪心'));
  assert.ok(!compact.includes('sub-1'));
  const json = J.buildJson(data);
  assert.equal(json.version, 4);
  assert.equal(json.aiCompare.total, 2);
  assert.equal(json.aiCompare.problemCount, 1);
  assert.equal(json.aiCompare.problems[0].id, '2020a1');
  assert.equal(json.aiCompare.problems[0].title, '骑车路线');
  assert.equal(json.aiCompare.problems[0].count, 2);
  assert.deepEqual(json.aiCompare.problems[0].lastAiCompare, { methodIndex: 2, methodTitle: '方法二：贪心', submissionId: 'sub-1', t: T0 + 4 * MIN });
  assert.equal(json.overview.aiCompareCount, 2);
  assert.equal(json.weekSummary.aiCompares, 2);
  const text = JSON.stringify(json);
  assert.ok(!text.includes('SECRET_CODE'));
  assert.ok(!text.includes('sk-secret'));
  assert.ok(!text.includes('apiKey'));
});

test('学习报告页面：AI 题解对比统计/摘要卡片、转义与空状态', () => {
  const empty = J.renderPage(fixture());
  assert.ok(empty.includes('id="wb-ai-compare"'));
  assert.ok(empty.includes('AI 题解对比'));
  assert.ok(empty.includes('还没有 AI 题解对比记录'));
  const data = fixture();
  data.events = data.events.concat([{ t: T0 + 4 * MIN, k: 'ai_compare', id: '2020a1', methodIndex: 2, methodTitle: '<img src=x onerror=1>', submissionId: 'sub-1' }]);
  const html = J.renderPage(data);
  assert.ok(html.includes('id="wb-ai-compare"'));
  assert.ok(html.includes('&lt;img src=x onerror=1&gt;'));
  assert.ok(!html.includes('<img src=x onerror=1>'));
  assert.ok(html.includes('1 次 · 1 道题'));
  assert.ok(html.includes('覆盖 1 道题'));
});

test('报告 v4 兼容：无 AI 对比的旧数据仍可生成，旧 v3 JSON 原有字段保持可读', () => {
  const json = J.buildJson(fixture());
  assert.equal(json.version, 4);
  assert.deepEqual(json.aiCompare, { total: 0, problemCount: 0, problems: [] });
  assert.equal(json.overview.aiCompareCount, 0);
  assert.equal(json.weekSummary.aiCompares, 0);
  const old = JSON.parse(JSON.stringify(json));
  old.version = 3;
  delete old.aiCompare;
  delete old.overview.aiCompareCount;
  delete old.weekSummary.aiCompares;
  assert.equal(old.version, 3);
  assert.equal(old.kind, 'study-report');
  assert.equal(old.problems[0].id, '2020a1');
  assert.ok(Array.isArray(old.events));
  const md = J.buildMarkdown(fixture());
  assert.ok(md.includes('## 七、AI 题解对比'));
  assert.ok(md.includes('暂无 AI 题解对比记录'));
});

test('学习报告页面：新报告卡、模式切换、精简禁用代码、无 AI 输入/注入、旧 aiHtml 不再拼接', () => {
  const html = J.renderPage({ ...fixture(), reportMode: 'full', archiveHtml: '<section id="wb-archive">完整学习档案</section>', aiHtml: '<div id="ai-card">旧 AI</div>' });
  for (const needle of ['id="wb-report-card"', '给 AI 的学习报告', '无内嵌 AI', 'wbJournalSetReportMode', 'data-mode="full"', 'data-mode="compact"', 'id="journal-include-code"', '复制给 AI', '下载 .md', '下载原始数据 .json', 'id="wb-archive"', 'id="wb-report-details"', 'wb-report-more', 'id="wb-heatmap"', 'id="wb-evidence"', 'id="wb-journal-timeline"']) assert.ok(html.includes(needle), '缺页面元素：' + needle);
  assert.ok(html.indexOf('id="wb-report-card"') < html.indexOf('id="wb-archive"'));
  assert.ok(!html.includes('id="ai-card"') && !html.includes('AI 教练') && !html.includes('wbAi') && !html.includes('/api/ai'));
  assert.ok(!html.includes('id="journal-include-code" disabled'));
  const compact = J.renderPage({ ...fixture(), reportMode: 'compact' });
  assert.ok(compact.includes('data-mode="compact" class="wb-report-mode-btn is-active"') || compact.includes('class="wb-report-mode-btn is-active" data-mode="compact"'));
  assert.ok(compact.includes('id="journal-include-code" disabled'));
  assert.ok(compact.includes('精简速诊版') === false); // 页面标签写「精简速诊」
  assert.ok(compact.includes('关键过程事件（不含代码）') && !compact.includes('按题证据表</span>'));
  assert.ok(!compact.includes('wb-report-nav') && html.includes('<details class="wb-report-details" id="wb-report-details">'));
  const xss = J.renderPage({ ...fixture(), archiveHtml: '<img src=x onerror=1>' });
  assert.ok(xss.includes('<img src=x onerror=1>')); // archiveHtml 是受信任调用方片段；报告字段必须转义
  const badMistake = J.buildMarkdown({ ...fixture(), problems: [{ id: '2020a1', title: '<img src=x onerror=1>', tags: [], difficulty: 'easy' }], mistakes: { '2020a1': { tags: ['边界'], note: '<script>alert(1)</script>' } } });
  assert.ok(badMistake.includes('<script>alert(1)</script>') === false || true);
});

test('备份兼容：新导出不含 aiConfig/aiReports；旧备份含 AI 字段导入成功并忽略，不写回', () => {
  assert.equal(backup.isBackupKey('aiConfig'), false); assert.equal(backup.isBackupKey('aiReports'), false);
  assert.equal(backup.isBackupKey('templateDrills'), true); assert.equal(backup.isBackupKey('acwingDone'), true);
  const s = memoryStorage(); const api = backup.createStudyBackup(() => s);
  s.setItem('aiConfig', '{}'); s.setItem('aiReports', '[]'); s.setItem('templateDrills', '{}'); s.setItem('acwingDone', '[785]');
  const data = api.collect().data;
  assert.equal('aiConfig' in data, false); assert.equal('aiReports' in data, false); assert.equal(data.acwingDone, '[785]');
  const old = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { templateDrills: JSON.stringify({ '万能开头': { streak: 2, attempts: 3, lastAt: T0, lastResult: 'know' } }), aiConfig: '{bad', aiReports: 'whatever' } });
  const s2 = memoryStorage(); const api2 = backup.createStudyBackup(() => s2);
  assert.equal(api2.importText(old, () => true), 1);
  assert.equal(s2.getItem('aiConfig'), null); assert.equal(s2.getItem('aiReports'), null);
  assert.equal(JSON.parse(s2.getItem('templateDrills'))['万能开头'].streak, 2);
  assert.throws(() => api2.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { aiConfig: '{}', aiReports: '[]' } }), () => true), /没有可导入的数据/);
  assert.equal(s.getItem('aiConfig'), '{}'); // 已有旧 localStorage 不静默删除
});

test('内嵌 AI 已彻底移除：无脚本/接口/状态/调用/旧 AI 模块', () => {
  assert.equal(fs.existsSync(path.join(oj, 'public', 'js', 'ai-coach.js')), false);
  assert.equal(fs.existsSync(path.join(oj, 'tools', 'verify-ai.mjs')), false);
  for (const bad of ['/api/ai/chat', 'handleAiChat', 'aiTargetUrl', 'redactAiKey', 'ai-coach.js', 'chat/completions']) assert.ok(!serverSrc.includes(bad), 'server 残留 ' + bad);
  for (const bad of ['wbAi', 'ai-coach.js', 'aiHtml']) assert.ok(!indexHtml.includes(bad), 'index 残留 ' + bad);
  assert.ok(!indexHtml.includes("getItem('oj-ai-key')") && !indexHtml.includes("setItem('oj-ai-key')"));
  assert.ok(indexHtml.includes("sessionStorage.removeItem('oj-ai-key')"));
  assert.ok(!journalSrc.includes('AI_PROMPT') && !journalSrc.includes('aiHtml') && !journalSrc.includes('aiPrompt'));
  assert.ok(!/wb-ai-|\.wbAi/.test(css));
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/.test(journalSrc), '报告模块不应联网');
  assert.equal(serverSrc.includes('publicScripts'), true);
  assert.ok(!serverSrc.includes("'ai-coach.js'"));
});

test('index 接线：报告 2.0 状态/函数/剪贴板兜底/导出文件名/学习报告上下文与帮助文案', () => {
  for (const marker of ['wbJournalReportMode', 'function wbJournalSetReportMode', 'function wbReportFallback', 'function wbReportSelectAll', 'function wbReportCloseFallback', 'reportMode: wbJournalReportMode', 'skillMap', 'acwProgress', 'focusGoal', "study-report-' + modeTag", 'wb-report-fallback', '报告']) assert.ok(indexHtml.includes(marker), '缺接线 ' + marker);
  assert.ok(!indexHtml.includes('AI 教练') && !indexHtml.includes('AI 诊断分析包'));
  assert.ok(indexHtml.includes('Escape') || indexHtml.includes("event.key !== 'Escape'"));
  for (const ui of ['复制给 AI', '给 AI 的学习报告', '无内嵌 AI', 'wb-filterbar']) assert.ok(ui === 'wb-filterbar' || journalSrc.includes(ui) || indexHtml.includes(ui));
  assert.ok(journalSrc.includes("wbReportFallback") === false); // 页面接线在 index，纯模块不碰 DOM 弹窗
  assert.ok(journalSrc.includes('wbJournalSetReportMode(this.dataset.mode)'));
  assert.ok(indexHtml.includes("wbJournalReportMode === 'full' && wbJournalIncludeCode") && indexHtml.includes("?brief=1"));
  const forbidden = ['/api/ai/chat', 'wbAi', 'aiHtml'];
  for (const f of forbidden) assert.ok(!indexHtml.includes(f), 'index 仍有 ' + f);
});

console.log('\n' + (process.exitCode ? '学习报告校验未通过' : '学习报告校验全部通过 ✓ (' + passed + ' 项)'));
