// tools/verify-route-acw.mjs —— 学习路线 × AcWing 配套联动校验（纯 Node）
// 覆盖：三条路线的每天 / 每周都有配套映射；AcWing 题号、真题 ID、模板名、套卷名全部存在；
//       进度计算 / 下一道未刷题 / 汇总 / 渲染 / 今日任务接线 / index.html 接线。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const require = createRequire(import.meta.url);
const R = require(path.join(oj, 'public', 'js', 'route-acw.js'));
const BANK = require(path.join(oj, 'public', 'js', 'acwing-bank.js'));
const WB = require(path.join(oj, 'public', 'js', 'workbench.js'));
const C = require(path.join(oj, 'public', 'js', 'coach.js'));
const study = JSON.parse(fs.readFileSync(path.join(oj, 'public', 'data', 'study.json'), 'utf8'));
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const serverSrc = fs.readFileSync(path.join(oj, 'server.js'), 'utf8');
const routeSrc = fs.readFileSync(path.join(oj, 'public', 'js', 'route-acw.js'), 'utf8');

const problemIds = new Set(fs.readdirSync(path.join(oj, 'problems')).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, '')));
let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}

console.log('\n学习路线 × AcWing 配套校验');

test('三条路线的每个单元都有配套映射，没有空缺 / 多余', () => {
  for (const plan of study.plans) {
    const codes = WB.daysOf(plan).map(d => d.code);
    const keys = Object.keys(R.ROUTE_DATA[plan.id] || {});
    assert.deepEqual(keys.slice().sort(), codes.slice().sort(), plan.id + ' 的映射单元与 study.json 不一致');
    assert.equal(keys.length, WB.totalOf(plan), plan.id + ' 数量不符');
  }
  assert.deepEqual(Object.keys(R.ROUTE_DATA).sort(), ['days56', 'restart28', 'review8']);
  assert.equal(R.specFor('days56', 'D1').title, '万能开头与排序入门');
  assert.equal(R.focusOf('days56', 'D1', 'fallback'), '万能开头与排序入门');
  assert.equal(R.focusOf('nope', 'D1', 'fallback'), 'fallback');
});

test('所有 AcWing 题号、真题 ID、模板名、套卷名都真实存在；每条路线都覆盖基础课与提高课', () => {
  const templateNames = new Set(R.ALL_TEMPLATES);
  for (const [planId, units] of Object.entries(R.ROUTE_DATA)) {
    let basic = 0, improve = 0;
    for (const [code, spec] of Object.entries(units)) {
      const seen = new Set();
      for (const id of spec.acw) {
        const p = BANK.problemById(id);
        assert.ok(p, planId + ' ' + code + ' AcWing 题号不存在：' + id);
        assert.ok(!seen.has('a' + id), planId + ' ' + code + ' 重复 AcWing 题 ' + id);
        seen.add('a' + id);
        if (p.chapterId[0] === 'b') basic++; else if (p.chapterId[0] === 'i') improve++;
      }
      for (const id of spec.oj) assert.ok(problemIds.has(id), planId + ' ' + code + ' 真题 ID 不存在：' + id);
      for (const name of spec.templates) assert.ok(templateNames.has(name), planId + ' ' + code + ' 模板名不存在：' + name);
      for (const set of spec.mockSets) assert.ok(R.MOCK_SETS.includes(set), planId + ' ' + code + ' 套卷名不存在：' + set);
    }
    assert.ok(basic > 0 && improve > 0, planId + ' 没有同时覆盖基础课 / 提高课');
  }
  assert.ok(R.planAcwSummary('days56', new Set()).total >= 40, '56 天路线的 AcWing 配套题覆盖太少');
});

test('进度计算：AcWing 勾选、真题 AC、模板掌握、模考成绩都能计入配套完成', () => {
  assert.deepEqual(R.progressFor('days56', 'D1', {}), { done: 0, total: 5 });
  const done = R.progressFor('days56', 'D1', {
    acwDone: new Set([785]),
    status: { '2020a4': { ever_ac: true, verdict: 'AC' } },
    drills: { '万能开头': { streak: 3, attempts: 3 } }
  });
  assert.deepEqual(done, { done: 3, total: 5 });
  const m = R.progressFor('review8', 'W7', { mockHistory: [{ set: '2023' }, { set: '2023' }] });
  assert.equal(m.total, 7);
  assert.equal(m.done, 1, '做过的套卷应计为完成');
  const it = R.itemsFor('days56', 'D1', { acwDone: new Set([785]) });
  assert.equal(it.acw.find(x => x.id === 785).done, true);
  assert.equal(it.acw.find(x => x.id === 786).done, false);
  assert.equal(it.acw.find(x => x.id === 785).url, 'https://www.acwing.com/problem/content/787/');
  assert.deepEqual(R.progressFor('days56', 'D56', {}), { done: 0, total: 0 }, '留白日没有配套任务，不能报错');
});

test('下一道未刷的 AcWing 题：跳过已勾选、尊重 limit、未知单元返回空数组', () => {
  assert.deepEqual(R.nextUnfinishedAcw('days56', 'D1', new Set([785])).map(x => x.id), [786, 788]);
  assert.deepEqual(R.nextUnfinishedAcw('days56', 'D1', new Set([785, 786, 788])), []);
  assert.deepEqual(R.nextUnfinishedAcw('days56', 'D1', new Set(), 1).map(x => x.id), [785]);
  assert.deepEqual(R.nextUnfinishedAcw('nope', 'D1', new Set()), []);
  const a = R.planAcwSummary('days56', new Set([785, 786, 788]));
  assert.equal(a.done, 3);
  assert.ok(a.total >= 40);
});

test('renderDayRoute 输出可操作 DOM 且全部转义：检查按钮、外链、真题、模板、模考', () => {
  const html = R.renderDayRoute('days56', 'D1', { acwDone: new Set([785]) });
  assert.ok(html.includes('wb-racw'));
  assert.ok(html.includes('data-acw-id="785"'));
  assert.ok(html.includes('aria-pressed="true"'));
  assert.ok(html.includes('wbPlanToggleAcw(this.dataset.acwId,this.dataset.plan,this.dataset.code)'));
  assert.ok(html.includes('wb-oj-chip') && html.includes('wbOpenProblem(this.dataset.id)'));
  assert.ok(html.includes('wb-tpl-mini') && html.includes('wbOpenDrillCard(this.dataset.name)'));
  assert.ok(html.includes('https://www.acwing.com/problem/content/787/'));
  assert.ok(html.includes('target="_blank" rel="noopener noreferrer"'));
  assert.ok(!html.includes('undefined'));
  const w7 = R.renderDayRoute('review8', 'W7', {});
  assert.equal((w7.match(/wb-mock-chip/g) || []).length >= 7, true);
  assert.ok(w7.includes('wbPlanOpenMock(this.dataset.set)'));
  const xss = R.renderDayRoute('days56', 'D1', { titles: { '2020a4': '<img src=x onerror=1>' } });
  assert.ok(!xss.includes('<img src=x'));
  assert.ok(xss.includes('&lt;img src=x onerror=1&gt;'));
  assert.equal(R.renderDayRoute('days56', 'D56', {}).includes('以休息与复盘为主'), true);
});

test('workbench：renderPlanBody 每天带配套区 + 原版文字折叠；renderHome 今日路线给 AcWing 直达', () => {
  const plan = study.plans.find(p => p.id === 'days56');
  const body = WB.renderPlanBody(plan, { days56: { D1: true } }, new Set(['D1']), { acwDone: new Set([785]), status: {}, drills: {}, mockHistory: [] });
  assert.equal(body.total, 56);
  assert.ok(body.html.includes('wb-racw'));
  assert.ok(body.html.includes('wb-day-orig'));
  assert.ok(body.html.includes('原版文字安排'));
  assert.ok(body.html.includes('配套 1 / 5'));
  const home = WB.renderHome({ problems: [], status: {}, plans: study.plans, templates: [], planProgress: {}, activePlan: 'days56', routeState: { acwDone: new Set(), status: {}, drills: {}, mockHistory: [] }, today: { tasks: [] } });
  assert.ok(home.includes('wb-next-acw-link'));
  assert.ok(home.includes('AcWing 785'));
  assert.ok(home.includes('万能开头与排序入门'));
});

test('今日任务：当前路线下一单元的未刷 AcWing 题排进任务（≤2，排在计划前）', () => {
  const nextPlan = { planId: 'days56', planName: '56 天详细日程', code: 'D1', focus: 'x', done: 1, total: 56, acw: R.nextUnfinishedAcw('days56', 'D1', new Set([785]), 2) };
  const r = C.buildTodayTasks({ now: Date.now(), problems: [], status: {}, reviewQueue: {}, templateDrills: {}, templates: [], nextPlan });
  const acw = r.tasks.filter(t => t.kind === 'acw');
  assert.deepEqual(acw.map(t => t.id), ['plan-acw:786', 'plan-acw:788']);
  assert.deepEqual(acw[0].action, { type: 'acw', id: 786 });
  assert.equal(r.counts.acw, 2);
  const planTask = r.tasks.find(t => t.kind === 'plan');
  assert.equal(planTask.planCode, 'D1');
  assert.equal(planTask.planId, 'days56');
  assert.ok(r.tasks.indexOf(acw[0]) < r.tasks.indexOf(planTask), 'AcWing 配套题应排在计划项之前');
});

test('index.html / server.js 接线完整，且模块不发起网络请求', () => {
  for (const marker of ['js/route-acw.js', 'function wbRouteState', 'function wbPlanToggleAcw', 'function wbOpenPlanDay',
    'function wbPlanOpenMock', 'function wbRouteOpenAcw', 'function wbPlanDayToggle',
    'routeState: wbRouteState()', 'OJWorkbench.renderPlanBody(plan, progress, wbOpenDays, routeState)',
    "k === OJReview.TEMPLATE_DRILLS_KEY", "problemNavigation.tab === 'plan') wbRenderPlan()"]) {
    assert.ok(indexHtml.includes(marker), 'index.html 缺少接线：' + marker);
  }
  assert.ok(JSON.parse(fs.readFileSync(path.join(oj, 'scripts-manifest.json'), 'utf8')).includes('route-acw.js'), 'scripts-manifest.json 未包含 route-acw.js');
  assert.ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|WebSocket|EventSource/i.test(routeSrc), '路线映射模块不应发起网络请求');
});

console.log('\n' + (process.exitCode ? '学习路线 × AcWing 配套校验未通过' : '学习路线 × AcWing 配套校验全部通过 ✓ (' + passed + ' 项)'));
