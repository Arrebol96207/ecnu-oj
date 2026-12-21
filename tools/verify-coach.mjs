// 今日任务生成器校验（纯 Node，不启动服务、不需要浏览器）
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const C = require(path.join(here, '..', 'public', 'js', 'coach.js'));
let passed = 0;
const tests = [];
function test(name, fn) { tests.push([name, fn]); }
const DAY = 86400000;
const D = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();

const NOW = D(2026, 12, 22, 12);
const problems = [
  { id: '2020a1', title: '骑车路线', tags: ['模拟', '图论'] },
  { id: '2020a2', title: '括号匹配', tags: ['模拟', '字符串'] },
  { id: '2020a3', title: '<img src=x>', tags: ['动态规划'] },
  { id: '2020b1', title: 'B', tags: ['字符串', '动态规划'] },
  { id: '2020b2', title: 'C', tags: ['图论'] },
  { id: '2020b3', title: 'D', tags: ['动态规划'] }
];
const status = {
  '2020a1': { ever_ac: true }, '2020a2': { ever_ac: false, total_attempts: 2 }, '2020a3': { ever_ac: false, total_attempts: 0 },
  '2020b1': { ever_ac: false, total_attempts: 1 }, '2020b2': { ever_ac: true }, '2020b3': { ever_ac: false, total_attempts: 0 }
};
const reviewQueue = {
  '2020a2': { due: D(2026, 12, 20, 10), stage: 0, source: 'fail' },
  '2020b1': { due: D(2026, 12, 22, 14), stage: 1, source: 'fail' },
  '2020a1': { due: D(2026, 12, 25, 10), stage: 2, source: 'manual' }
};
const templates = [{ name: '万能开头' }, { name: '前缀和' }, { name: '二分答案' }, { name: '单调栈' }];
const templateDrills = {
  '万能开头': { streak: 2, due: D(2026, 12, 22, 9), interval: 3, ease: 2.5, reps: 2, attempts: 3, lastAt: D(2026, 12, 19, 9), lastResult: 'good', lapses: 0 },
  '前缀和': { streak: 0, due: D(2026, 12, 21, 8), interval: 1, ease: 2.3, reps: 0, attempts: 2, lastAt: D(2026, 12, 20, 8), lastResult: 'again', lapses: 2 },
  '二分答案': { streak: 1, due: D(2026, 12, 23, 8), interval: 3, ease: 2.5, reps: 1, attempts: 1, lastAt: D(2026, 12, 20, 8), lastResult: 'good', lapses: 0 },
  '单调栈': { streak: 1, due: D(2026, 12, 22, 23), interval: 1, ease: 2.5, reps: 1, attempts: 1, lastAt: D(2026, 12, 21, 23), lastResult: 'good', lapses: 0 }
};
const nextPlan = { planId: 'review8', planName: '8 周复习计划', code: 'D1', focus: '数组与字符串基础', done: 3, total: 56 };

test('今日任务优先级与截断：逾期复习 > 今天复习 > 到期模板 > 薄弱考点 > 计划下一步', () => {
  const r = C.buildTodayTasks({ now: NOW, problems, status, reviewQueue, templateDrills, templates, nextPlan });
  assert.deepEqual(r.tasks.map(t => t.id), [
    'review:2020a2', 'review:2020b1',
    'template:前缀和', 'template:万能开头',
    'weak:2020a3', 'weak:2020b3',
    'plan:review8:D1'
  ]);
  assert.equal(r.tasks[0].reason, '已逾期 2 天');
  assert.equal(r.tasks[1].reason, '今天到期');
  assert.equal(r.tasks[2].reason, '已到期 · 已连续正确 0 次');
  assert.equal(r.tasks[3].reason, '今天到期 · 已连续正确 2 次');
  assert.match(r.tasks[4].reason, /^薄弱考点：动态规划（该考点已过 0\/3）$/);
  assert.equal(r.tasks[5].title, '2020b3 · D');
  assert.equal(r.tasks[6].title, '继续学习计划 · 8 周复习计划 D1');
  assert.equal(r.tasks[6].reason, '数组与字符串基础 · 已打卡 3/56');
  assert.deepEqual(r.tasks[0].action, { type: 'problem', id: '2020a2' });
  assert.deepEqual(r.tasks[2].action, { type: 'template', name: '前缀和' });
  assert.deepEqual(r.tasks[6].action, { type: 'plan' });
  assert.equal(r.hiddenReviewCount, 0);
  assert.equal(r.estimatedTotal, 2 * 12 + 2 * 5 + 2 * 15 + 10);
  assert.deepEqual(r.counts, { review: 2, template: 2, weak: 2, plan: 1 });
  assert.equal(r.dateKey, '2026-12-22');
  assert.equal(r.generatedAt, NOW);
  // 未到期模板、未来复习题、已通过题不进任务
  assert.ok(!r.tasks.some(t => t.id === 'template:二分答案' || t.id === 'review:2020a1'));
});

test('复习到期超过 4 道时隐藏多余项并给出 hiddenReviewCount；重复调用结果稳定', () => {
  const many = Array.from({ length: 6 }, (_, i) => ({ id: 'p' + i, title: '题目' + i, tags: [] }));
  const queue = Object.fromEntries(many.map((p, i) => [p.id, { due: NOW - (i + 1) * 3600 * 1000 + (i === 0 ? 0 : 0) }]));
  // 让 p3 比 p4 更早到期：p3 预期排在 p4 前面
  queue.p3.due = NOW - 6 * 3600 * 1000;
  queue.p4.due = NOW - 5 * 3600 * 1000;
  const r = C.buildTodayTasks({ now: NOW, problems: many, status: {}, reviewQueue: queue });
  assert.equal(r.tasks.filter(t => t.kind === 'review').length, C.MAX_REVIEW_TASKS);
  assert.equal(r.hiddenReviewCount, 2);
  assert.equal(r.tasks[0].id, 'review:p3');
  assert.equal(r.tasks[1].id, 'review:p5');
  assert.equal(r.tasks[2].id, 'review:p4');
  assert.equal(r.tasks[3].id, 'review:p2');
  assert.deepEqual(C.buildTodayTasks({ now: NOW, problems: many, status: {}, reviewQueue: queue }), r);
});

test('空数据 / 非法输入安全返回空任务；无计划时省略计划任务', () => {
  for (const input of [{}, { now: NOW, problems: null, status: null, reviewQueue: null, templateDrills: null, templates: null, nextPlan: null }, { now: NOW, problems: [{ id: 'x', title: 'x' }], reviewQueue: { x: { due: 'bad' } } }]) {
    const r = C.buildTodayTasks(input);
    assert.ok(Array.isArray(r.tasks));
    assert.equal(r.estimatedTotal, r.tasks.reduce((s, t) => s + t.estimateMin, 0));
    assert.ok(r.hiddenReviewCount >= 0);
  }
  const empty = C.buildTodayTasks({ now: NOW, problems: [], status: {}, reviewQueue: {}, templateDrills: {}, templates: [], nextPlan: null });
  assert.deepEqual(empty.tasks, []);
  assert.equal(empty.estimatedTotal, 0);
  assert.equal(empty.hiddenReviewCount, 0);
  assert.equal(empty.dateKey, '2026-12-22');
});

test('薄弱考点：跳过已全部通过或题目都在队列/今日复习中的考点，再选下一个', () => {
  const ps = [
    { id: 'a', title: 'A', tags: ['全部已过'] },
    { id: 'b', title: 'B', tags: ['全部已过'] },
    { id: 'c', title: 'C', tags: ['都在队列'] },
    { id: 'd', title: 'D', tags: ['可以练'] },
    { id: 'e', title: 'E', tags: ['可以练'] }
  ];
  const st = { a: { ever_ac: true }, b: { ever_ac: true }, c: { ever_ac: false, total_attempts: 1 }, d: { ever_ac: false, total_attempts: 0 }, e: { ever_ac: false, total_attempts: 0 } };
  const q = { c: { due: D(2026, 12, 23, 10) } };
  const r = C.buildTodayTasks({ now: NOW, problems: ps, status: st, reviewQueue: q });
  const weak = r.tasks.filter(t => t.kind === 'weak');
  assert.deepEqual(weak.map(t => t.action.id), ['d', 'e']);
  assert.match(weak[0].reason, /可以练/);
  // 同一题不会同时进入 review 与 weak
  const q2 = { c: { due: D(2026, 12, 22, 8) }, d: { due: D(2026, 12, 22, 9) } };
  const r2 = C.buildTodayTasks({ now: NOW, problems: ps, status: st, reviewQueue: q2 });
  assert.ok(!r2.tasks.filter(t => t.kind === 'weak').some(t => ['c', 'd'].includes(t.action.id)));
});

test('模板 due 只取今天结束前到期；无下次复习时间（缺 due）不生成模板任务；计划全部完成由调用方传 null', () => {
  const nowLate = D(2026, 12, 22, 23, 59);
  const drills = {
    '现在到期': { streak: 2, attempts: 3, lastAt: nowLate, lastResult: 'good', due: nowLate + 1000 }, // 今日 23:59:59.9 截止前后
    '明天': { streak: 0, attempts: 1, lastAt: nowLate, lastResult: 'again', due: D(2026, 12, 23, 0, 0) },
    '旧记录无 due': { streak: 2, attempts: 3, lastAt: D(2026, 12, 10), lastResult: 'know' }
  };
  const r = C.buildTodayTasks({ now: D(2026, 12, 22, 12), problems: [], status: {}, templateDrills: drills, templates: [{ name: '现在到期' }, { name: '明天' }, { name: '旧记录无 due' }] });
  assert.deepEqual(r.tasks.filter(t => t.kind === 'template').map(t => t.action.name), ['现在到期']);
  const noPlan = C.buildTodayTasks({ now: NOW, problems: [], status: {}, nextPlan: null });
  assert.equal(noPlan.tasks.length, 0);
  // 薄弱考点候选不够 2 道时只给现有的
  const one = C.buildTodayTasks({ now: NOW, problems: [{ id: 'solo', title: '唯一未过', tags: ['算法'] }, { id: 'done', title: '已过', tags: ['算法'] }], status: { done: { ever_ac: true } } });
  assert.equal(one.tasks.filter(t => t.kind === 'weak').length, 1);
});

for (const [name, fn] of tests) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name); console.error(error); process.exitCode = 1; }
}
console.log('\n' + (process.exitCode ? '今日任务校验未通过' : '今日任务校验全部通过 ✓ (' + passed + ' 项)'));
