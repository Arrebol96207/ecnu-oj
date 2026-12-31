// tools/verify-acwing.mjs —— v5.1 AcWing 基础课 + 提高课刷题路线（数据、URL 映射、进度、页面、备份）
// 用法：node tools/verify-acwing.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const require = createRequire(import.meta.url);
const AC = require(path.join(oj, 'public', 'js', 'acwing.js'));
const BANK = require(path.join(oj, 'public', 'js', 'acwing-bank.js'));
const backup = require(path.join(oj, 'public', 'js', 'study-backup.js'));
const acwingSrc = fs.readFileSync(path.join(oj, 'public', 'js', 'acwing.js'), 'utf8');
const bankSrc = fs.readFileSync(path.join(oj, 'public', 'js', 'acwing-bank.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const serverSrc = fs.readFileSync(path.join(oj, 'server.js'), 'utf8');
const navSrc = fs.readFileSync(path.join(oj, 'public', 'js', 'problem-navigation.js'), 'utf8');
const css = fs.readFileSync(path.join(oj, 'public', 'css', 'workbench.css'), 'utf8');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}
function memoryStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    get length() { return data.size; }, key: i => [...data.keys()][i] ?? null,
    getItem: k => data.has(k) ? data.get(k) : null,
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: k => { data.delete(k); },
    _data: data
  };
}

console.log('\nAcWing 基础课 + 提高课刷题路线');

test('官方题目 URL：题号→content id 映射已修正（2–12 原样，其余 +2）', () => {
  assert.equal(AC.contentIdFor(2), 2); assert.equal(AC.contentIdFor(12), 12); assert.equal(AC.contentIdFor(13), 15);
  assert.equal(AC.contentIdFor(785), 787); assert.equal(AC.contentIdFor(799), 801); assert.equal(AC.contentIdFor(801), 803);
  assert.equal(AC.contentIdFor(90), 92); assert.equal(AC.contentIdFor(95), 97); assert.equal(AC.contentIdFor(1015), 1017);
  assert.equal(AC.contentIdFor(1227), 1229); assert.equal(AC.contentIdFor(2816), 2818);
  assert.equal(AC.problemUrl(785), 'https://www.acwing.com/problem/content/787/');
  assert.equal(AC.problemUrl(2), 'https://www.acwing.com/problem/content/2/');
  assert.equal(AC.problemUrl(1227), 'https://www.acwing.com/problem/content/1229/');
  for (const bad of [0, -1, 1.5, 'abc', '', null, undefined, 99999999]) assert.equal(AC.problemUrl(bad), '');
  assert.equal(AC.safeUrl('https://www.acwing.com/problem/content/787/'), true);
  for (const bad of ['http://www.acwing.com/problem/content/787/', 'https://acwing.com/problem/content/787/', 'https://www.acwing.com.evil.example/problem/787/', 'https://u:p@www.acwing.com/problem/787/', 'javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'https://www.acwing.com:8443/problem/787/', '/problem/content/787/', null, 123]) assert.equal(AC.safeUrl(bad), false, String(bad));
});

test('题单数据完整：基础课 105 + 提高课 219 = 324 道，6+6 章且题号不重复', () => {
  assert.equal(BANK.PROBLEMS.length, 324);
  const basic = BANK.PROBLEMS.filter(p => p.course === 'basic');
  const improve = BANK.PROBLEMS.filter(p => p.course === 'improve');
  assert.equal(basic.length, 105); assert.equal(improve.length, 219);
  assert.equal(Object.keys(BANK.TITLES).length, 324);
  assert.equal(new Set(BANK.PROBLEMS.map(p => p.id)).size, 324);
  assert.deepEqual(BANK.COURSE_ORDER, ['basic', 'improve']);
  assert.equal(BANK.CHAPTERS.basic.length, 6); assert.equal(BANK.CHAPTERS.improve.length, 6);
  assert.deepEqual(BANK.CHAPTERS.basic.map(c => c.name), ['第一讲 基础算法', '第二讲 数据结构', '第三讲 搜索与图论', '第四讲 数学知识', '第五讲 动态规划', '第六讲 贪心']);
  assert.deepEqual(BANK.CHAPTERS.improve.map(c => c.name), ['第一章 动态规划', '第二章 搜索', '第三章 图论', '第四章 高级数据结构', '第五章 数学知识', '第六章 基础算法']);
  for (const course of BANK.COURSE_ORDER) {
    const summary = BANK.courseSummary(course, new Set());
    assert.equal(summary.total, course === 'basic' ? 105 : 219);
    assert.ok(summary.chapters.every(c => c.total > 0 && c.sections.every(s => s.ids.length > 0)));
  }
  for (const p of BANK.PROBLEMS) {
    assert.ok(Number.isInteger(p.id) && p.id > 0);
    assert.ok(typeof p.title === 'string' && p.title.trim().length > 0);
    assert.ok(['basic', 'improve'].includes(p.course));
    assert.ok(['基础', '提高'].includes(p.tier));
    assert.ok(p.chapterId && p.chapterName && p.sectionName);
    assert.ok(AC.problemUrl(p.id).startsWith('https://www.acwing.com/problem/content/'));
  }
  assert.equal(BANK.problemById(785).title, '快速排序');
  assert.equal(BANK.problemById(799).title, '最长连续不重复子序列');
  assert.equal(BANK.problemById(1015).title, '摘花生');
  assert.equal(BANK.problemById(1172).title, '祖孙询问');
  assert.equal(BANK.problemById(204).title, '表达整数的奇怪方式');
});

test('能力节点映射：12 个节点都有加练，题号均在题单内，题单顺序为基础课在前', () => {
  const skillIds = ['simulation','sorting-greedy','strings','bitwise','two-pointers','prefix-hash','binary-search','dp','monotonic-stack','number-counting','graph','search'];
  for (const id of skillIds) {
    const ids = BANK.nodeIdsFor(id);
    assert.ok(ids.length > 0, id + ' 没有题');
    assert.equal(new Set(ids).size, ids.length);
    for (const problemId of ids) assert.ok(BANK.problemById(problemId), id + ' 含非题单题号 ' + problemId);
  }
  assert.ok(BANK.nodeIdsFor('dp').length >= 80);
  assert.ok(BANK.nodeIdsFor('graph').length >= 70);
  assert.ok(BANK.nodeIdsFor('search').length >= 20);
  const dpIds = BANK.nodeIdsFor('dp'); dpIds.push(999999);
  assert.equal(BANK.nodeIdsFor('dp').includes(999999), false);
  assert.equal(new Set(BANK.nodeProblems('dp', new Set([2, 1015])).filter(p => p.done).map(p => p.id)).size, 2);
  const firstBasic = BANK.PROBLEMS.findIndex(p => p.course === 'basic');
  const firstImprove = BANK.PROBLEMS.findIndex(p => p.course === 'improve');
  assert.ok(firstBasic < firstImprove, '基础课应排在提高课前面');
  assert.equal(AC.renderNodeResources('nope'), '');
});

test('本地已刷进度：读写、切换、课程/节点统计和下一题', () => {
  const mem = memoryStorage();
  assert.deepEqual([...AC.readDone(mem)], []);
  const d1 = AC.toggleDone(new Set(), 785); assert.equal(d1.ok, true); assert.equal(d1.isDone, true);
  const d2 = AC.toggleDone(d1.done, 785); assert.equal(d2.ok, true); assert.equal(d2.isDone, false);
  const d3 = AC.toggleDone(new Set([785, 787, 2, 1227]), 999999); assert.equal(d3.ok, false);
  assert.deepEqual([...d3.done].sort((a,b)=>a-b), [2, 785, 787, 1227]);
  assert.equal(AC.writeDone(mem, new Set([785, 787])), true);
  assert.equal(mem.getItem('acwingDone'), '[785,787]');
  assert.deepEqual([...AC.readDone(mem)].sort((a,b)=>a-b), [785, 787]);
  assert.deepEqual([...AC.readDone(memoryStorage({ acwingDone: 'broken' }))], []);
  assert.deepEqual([...AC.readDone(memoryStorage({ acwingDone: '[0,1,99999999,"x"]' }))], []);
  assert.equal(AC.writeDone(null, new Set([785])), false);
  const throwing = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.deepEqual([...AC.readDone(throwing)], []); assert.equal(AC.writeDone(throwing, new Set([785])), false);
  const s = AC.courseSummary('basic', new Set([785, 787]));
  assert.equal(s.done, 2); assert.equal(s.total, 105); assert.equal(s.chapters[0].done, 2);
  const next = AC.nextProblem('basic', new Set([785, 786])); assert.equal(next.id, 787);
  const all = new Set(BANK.courseProblems('basic', new Set()).map(p => p.id));
  assert.equal(AC.nextProblem('basic', all), null);
  assert.equal(AC.nodeSummary('bitwise', new Set([801])).done, 1);
  assert.equal(AC.nodeSummary('bitwise', new Set([801])).total, BANK.nodeIdsFor('bitwise').length);
});

test('刷题页渲染：课程页与考点页都有安全外链、本地勾选、进度和下一题', () => {
  const done = new Set([785, 787]);
  const html = AC.renderPlanPage({ course: 'basic', done, open: new Set(['b1']) });
  assert.ok(html.includes('AcWing 刷题'));
  assert.ok(html.includes('基础课 + 提高课'));
  assert.ok(html.includes('wb-acw-links') && html.includes('课程链接'));
  assert.ok(html.includes('324'));
  assert.ok(html.includes('算法基础课') && html.includes('算法提高课'));
  assert.ok(html.includes('快速排序') && html.includes('归并排序'));
  assert.ok(html.includes('继续下一题'));
  assert.ok(html.includes('problem/content/788/'), '下一题应为 AcWing 786，content 788');
  assert.ok(html.includes('data-acw-id="785"') && html.includes('aria-pressed="true"'));
  assert.ok(html.includes('wbAcwToggleDone(this.dataset.acwId)'));
  assert.ok(html.includes('本地已标记') && html.includes('不代表 AcWing 官方提交记录'));
  assert.ok(html.includes('wbAcwSwitchCourse'));
  const anchors = [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>/g)];
  assert.ok(anchors.length >= 100);
  for (const m of anchors) { assert.ok(m[1].startsWith('https://www.acwing.com/'), '非法 href ' + m[1]); assert.ok(m[0].includes('target="_blank"') && m[0].includes('rel="noopener noreferrer"')); }
  const nodeHtml = AC.renderPlanPage({ course: 'basic', node: 'dp', nodeLabel: '动态规划', done: new Set([2]), open: new Set() });
  assert.ok(nodeHtml.includes('考点加练 · 动态规划'));
  assert.ok(nodeHtml.includes('返回完整题单') && nodeHtml.includes('wbAcwClearNode'));
  assert.ok(nodeHtml.includes('AcWing 1015') || nodeHtml.includes('摘花生'));
  assert.ok(nodeHtml.includes('data-acw-id="2"'));
  assert.ok(nodeHtml.includes('动态规划') && nodeHtml.includes('89') || nodeHtml.includes('已标记'));
  const xss = AC.escHtml('<img src=x onerror=alert(1)>');
  assert.equal(xss, '&lt;img src=x onerror=alert(1)&gt;');
  assert.ok(AC.renderPlanPage({ course: 'basic', done: new Set() }).includes('aria-pressed="false"'));
  const filtered = AC.renderPlanPage({ course: 'basic', done, query: '背包', status: 'all' });
  assert.ok(filtered.includes('id="wb-acw-search"') && filtered.includes('wbAcwSearchSubmit'));
  assert.ok(filtered.includes('当前显示') && filtered.includes('data-acw-row="2"'));
  assert.ok(!filtered.includes('data-acw-row="785"'), '搜索背包不应显示快速排序');
  const todoOnly = AC.renderPlanPage({ course: 'basic', done, status: 'todo' });
  assert.ok(todoOnly.includes('只看未刷') && todoOnly.includes('data-acw-row="786"') && !todoOnly.includes('data-acw-row="785"'));
  const doneOnly = AC.renderPlanPage({ course: 'basic', done, status: 'done' });
  assert.ok(doneOnly.includes('data-acw-row="785"') && !doneOnly.includes('data-acw-row="786"'));
  const noneFiltered = AC.renderPlanPage({ course: 'basic', done, query: 'zzzz不存在', status: 'all' });
  assert.ok(noneFiltered.includes('没有符合当前搜索') && noneFiltered.includes('wbAcwClearFilters'));

});

test('节点/题目页加练与课程入口：保留原有精选链接，并显示完整题单计数', () => {
  const done = new Set([785]);
  const node = AC.renderNodeResources('sorting-greedy', done);
  assert.ok(node.includes('AcWing 加练'));
  assert.ok(node.includes('刷题台') && node.includes('本考点'));
  assert.ok(node.includes('已完成 1 /'));
  assert.ok(node.includes('activity/content/punch_the_clock/11/'));
  const anchors = [...node.matchAll(/<a [^>]*href="([^"]+)"[^>]*>/g)];
  assert.ok(anchors.length >= 1 + AC.NODE_PROBLEMS['sorting-greedy'].length);
  for (const m of anchors) { assert.ok(AC.safeUrl(m[1])); assert.ok(m[0].includes('target="_blank"') && m[0].includes('rel="noopener noreferrer"')); }
  const problem = AC.renderProblemResources(['sorting-greedy'], done);
  assert.ok(problem.includes('problem/content/787/'));
  assert.ok(problem.includes('刷题路线') && problem.includes('AcWing 加练'));
  const courses = AC.renderCourses();
  assert.ok(courses.includes('进入刷题路线（324 题）'));
  assert.ok(courses.includes('wbAcwSwitchCourse') === false);
  assert.ok(courses.includes('算法基础课') && courses.includes('算法提高课'));
});

test('学习备份：acwingDone 白名单、数组校验、导出/导入兼容旧备份', () => {
  assert.equal(backup.isBackupKey('acwingDone'), true);
  const mem = memoryStorage(); const api = backup.createStudyBackup(() => mem);
  const good = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { acwingDone: JSON.stringify([785, 787, 1015]) } });
  assert.ok(api.importText(good, () => true) >= 1);
  assert.equal(mem.getItem('acwingDone'), '[785,787,1015]');
  assert.deepEqual([...AC.readDone(mem)].sort((a,b)=>a-b), [785, 787, 1015]);
  for (const bad of ['{}', '["785"]', '[0]', '[-1]', '[785,785]', '[99999999]', 'not-json']) {
    assert.throws(() => api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { acwingDone: bad } }), () => true), /AcWing|刷题|题号/, bad);
  }
  const old = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { studyLog: '[]' } });
  assert.doesNotThrow(() => api.importText(old, () => true));
  assert.ok(api.collect().data.acwingDone === undefined || Array.isArray(JSON.parse(api.collect().data.acwingDone)));
});

test('每日刷题目标：本地时间戳、今日计数、连续天数、目标校验、页面渲染与备份', () => {
  assert.deepEqual(AC.DAILY_GOALS, [5, 8, 10, 15]); assert.equal(AC.DEFAULT_GOAL, 5);
  const mem = memoryStorage();
  assert.equal(AC.readGoal(mem), 5);
  assert.equal(AC.writeGoal(mem, 10), true); assert.equal(mem.getItem('acwingGoal'), '10');
  assert.equal(AC.readGoal(mem), 10); assert.equal(AC.writeGoal(mem, 7), false); assert.equal(AC.writeGoal(null, 5), false);
  assert.deepEqual([...AC.DAILY_GOALS].sort((a,b)=>a-b), [5,8,10,15]);
  const now = new Date(2026, 11, 23, 15, 0, 0).getTime();
  const day = 86400000;
  let m = {};
  m = AC.markDoneAt(m, 785, true, now);
  m = AC.markDoneAt(m, 786, true, now + 1000);
  m = AC.markDoneAt(m, 787, true, now - day);
  m = AC.markDoneAt(m, 788, true, now - day - 1000);
  m = AC.markDoneAt(m, 789, true, now - 2 * day);
  m = AC.markDoneAt(m, 999999, true, now); // 非题单 ID 被忽略
  assert.equal(AC.writeDoneAt(mem, m), true);
  const saved = AC.readDoneAt(mem);
  assert.equal(saved[785], now); assert.equal(saved[786], now + 1000); assert.equal(saved[999999], undefined);
  let s = AC.dailyStats(saved, 5, now);
  assert.equal(s.today, 2); assert.equal(s.goal, 5); assert.equal(s.pct, 40); assert.equal(s.streak, 3); assert.equal(s.activeDays, 3);
  s = AC.dailyStats(AC.markDoneAt(saved, 785, false, now), 8, now);
  assert.equal(s.today, 1); assert.equal(s.goal, 8); assert.equal(s.streak, 3); assert.equal(s.pct, 13);
  s = AC.dailyStats(saved, 10, now); assert.equal(s.pct, 20);
  s = AC.dailyStats(saved, 2, now); assert.equal(s.goal, 5, '非法目标回退到 5');
  const ghost = AC.dailyStats({ 785: now, 786: now }, 5, now, new Set([785]));
  assert.equal(ghost.today, 1, '未在已勾选集合里的时间戳不应计入今日');
  assert.equal(ghost.streak, 1);
  // 昨日有记录、今日无记录时连续天数仍从昨天起算；跨两天中断归零
  let noToday = AC.markDoneAt(m, 785, false, now); noToday = AC.markDoneAt(noToday, 786, false, now);
  assert.equal(AC.dailyStats(noToday, 5, now).streak, 2);
  const old = { 785: now - 3 * day, 787: now - 4 * day };
  assert.equal(AC.dailyStats(old, 5, now).streak, 0);
  // 目标完成
  const full = { 785: now, 786: now, 787: now, 788: now, 789: now };
  s = AC.dailyStats(full, 5, now); assert.equal(s.today, 5); assert.equal(s.pct, 100); assert.equal(s.streak, 1);
  // 清洗非法记录
  assert.deepEqual(AC.parseDoneAt({ bad: 1, 0: now, 785: -1, 786: 'x', 787: now, 788: Infinity }), { 787: now });
  assert.deepEqual(AC.parseDoneAt('not-json'), {}); assert.deepEqual(AC.parseDoneAt([1,2]), {});
  const badStorage = { getItem(){ throw new Error('x'); }, setItem(){ throw new Error('x'); } };
  assert.deepEqual(AC.readDoneAt(badStorage), {}); assert.equal(AC.writeDoneAt(badStorage, m), false); assert.equal(AC.readGoal(badStorage), 5); assert.equal(AC.writeGoal(badStorage, 8), false);
  // 页面渲染
  const html = AC.renderPlanPage({ course: 'basic', done: new Set([785, 786]), daily: s, open: new Set(['b1']) });
  for (const needle of ['id="wb-acw-daily"', '今日刷题', '<b>5</b><span>/ 5 题</span>', '今日目标已完成 ✓', '连续刷题 1 天', 'id="wb-acw-goal"', 'wbAcwSetGoal(this.value)', '<option value="5" selected>5 题</option>', 'wb-acw-daily-bar is-done']) assert.ok(html.includes(needle), '缺每日目标元素：' + needle);
  const emptyHtml = AC.renderPlanPage({ course: 'basic', done: new Set(), daily: AC.dailyStats({}, 8, now) });
  assert.ok(emptyHtml.includes('再刷 8 题达成今日目标 · 连续刷题 0 天') && emptyHtml.includes('<option value="8" selected>8 题</option>'));
  // 备份白名单与校验
  for (const key of ['acwingDoneAt', 'acwingGoal']) assert.equal(backup.isBackupKey(key), true);
  const bmem = memoryStorage(); const bapi = backup.createStudyBackup(() => bmem);
  const good = { acwingDoneAt: JSON.stringify({ 785: now, 786: now + 1000 }), acwingGoal: '10' };
  assert.ok(bapi.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: good }), () => true) >= 2);
  assert.equal(JSON.parse(bmem.getItem('acwingDoneAt'))['785'], now); assert.equal(bmem.getItem('acwingGoal'), '10');
  const bad = (data, re) => assert.throws(() => bapi.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data }), () => true), re);
  bad({ acwingGoal: '7' }, /每日目标/);
  bad({ acwingDoneAt: '[]' }, /时间/);
  bad({ acwingDoneAt: JSON.stringify({ 785: -5 }) }, /时间戳/);
  bad({ acwingDoneAt: JSON.stringify({ bad: now }) }, /题号/);
  assert.ok(bapi.collect().data.acwingGoal === '10');
});

test('页面接线与边界：脚本、tabs、侧栏、视图、Alt+B、存储同步、样式、无账号抓取', () => {
  for (const src of ['js/acwing-bank.js', 'js/acwing.js']) assert.ok(indexHtml.includes('<script src="' + src + '"></script>'), '缺脚本 ' + src);
  const pageManifest = JSON.parse(fs.readFileSync(path.join(oj, 'scripts-manifest.json'), 'utf8'));
  assert.ok(pageManifest.includes('acwing-bank.js') && pageManifest.includes('acwing.js'));
  assert.ok(navSrc.includes("'acwing'"));
  for (const marker of ['id="tab-acwing"', 'id="view-acwing"', 'id="acwingbox"', 'function wbRenderAcwingPlan', 'function wbAcwToggleDone', 'function wbOpenAcwNode', 'function wbAcwChapterToggle', 'function wbAcwSearchSubmit', 'function wbAcwSetStatus', 'function wbAcwHomeData', 'function wbAcwSetGoal', 'wbAcwDaily', 'function wbOpenTab(target)', "typeof target === 'string'", 'acw: wbAcwHomeData()', 'function wbAcwClearFilters', 'wbAcwQuery', 'wbAcwStatus', "problemNavigation.tab === 'acwing'", "k === 'acwingDone'", 'Alt + B', 'AcWing 刷题路线']) assert.ok(indexHtml.includes(marker), '缺接线 ' + marker);
  assert.ok(css.includes('.wb-acw-plan-page') && css.includes('.wb-acw-plan-tabs') && css.includes('.wb-acw-chapter') && css.includes('.wb-acw-check'));
  assert.ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|WebSocket|EventSource/i.test(acwingSrc + bankSrc), 'AcWing 模块不应发起网络请求或读取 Cookie');
  assert.ok(!/Arrebol|355460|875113|myspace\/activity/i.test(acwingSrc + bankSrc), '不得写入个人账号/个人进度页');
  assert.ok(BANK.PROBLEMS.some(p => p.id === 785) && BANK.PROBLEMS.some(p => p.id === 1172));
  const WB = require(path.join(oj, 'public', 'js', 'workbench.js'));
  const homeHtml = WB.renderHome({ problems: [], status: {}, plans: [], templates: [], planProgress: {}, activePlan: 'review8', today: { tasks: [], hiddenReviewCount: 0, estimatedTotal: 0 }, mockHistory: [], focus: { state: 'idle', goal: 60, todayMin: 0 }, acw: { total: 324, done: 3, basic: { done: 2, total: 105 }, improve: { done: 1, total: 219 }, daily: { today: 2, goal: 5, streak: 3 }, next: { id: 787, title: '归并排序', url: 'https://www.acwing.com/problem/content/789/' } } });
  assert.ok(homeHtml.includes('id="wb-acw-home-card"') && homeHtml.includes('3 / 324') && homeHtml.includes('problem/content/789/'));
  assert.ok(homeHtml.includes('data-tab="acwing"'));
  assert.ok(homeHtml.includes('今日目标 <b>2 / 5</b>') && homeHtml.includes('连续刷题 <b>3</b> 天'));
  assert.ok(!bankSrc.includes('题解内容') && !bankSrc.includes('视频内容'));
});

console.log('\n' + (process.exitCode ? 'AcWing 刷题路线校验未通过' : 'AcWing 刷题路线校验全部通过 ✓ (' + passed + ' 项)'));
