// tools/verify-workbench.mjs —— 一体化工作台（总览 / 学习计划 / 模板速查）的单元与数据校验
// 用法：node tools/verify-workbench.mjs   （退出码 0 = 全部通过）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const require = createRequire(import.meta.url);
const WB = require(path.join(oj, 'public', 'js', 'workbench.js'));

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}

function memoryStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem: k => data.has(k) ? data.get(k) : null,
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: k => { data.delete(k); }
  };
}

const study = JSON.parse(fs.readFileSync(path.join(oj, 'public', 'data', 'study.json'), 'utf8'));
const problems = fs.readdirSync(path.join(oj, 'problems')).filter(f => f.endsWith('.json')).map(f => {
  const p = JSON.parse(fs.readFileSync(path.join(oj, 'problems', f), 'utf8'));
  return { id: p.id, title: p.title, set: p.set, tags: p.tags, difficulty: p.difficulty };
});
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');

console.log('\n工作台数据与逻辑校验');

test('study.json 含三条路线，任务数与原文一致（8 周 / 56 天 / 28 天）', () => {
  assert.deepEqual(study.plans.map(p => p.id), ['review8', 'days56', 'restart28']);
  const counts = Object.fromEntries(study.plans.map(p => [p.id, WB.totalOf(p)]));
  assert.deepEqual(counts, { review8: 8, days56: 56, restart28: 28 });
  assert.deepEqual(WB.PLAN_IDS, ['review8', 'days56', 'restart28']);
});

test('每条路线都能拆出对应数量的可打卡单元，且每天至少有一个字段', () => {
  for (const plan of study.plans) {
    const days = WB.daysOf(plan);
    assert.equal(days.length, WB.totalOf(plan), plan.id + ' 天数不符');
    const codes = new Set(days.map(d => d.code));
    assert.equal(codes.size, days.length, plan.id + ' 有重复编号');
    for (const day of days) {
      assert.ok(day.fields.length >= 1 && day.fields.every(f => f.text && f.text.trim()), plan.id + ' ' + day.code + ' 内容为空');
    }
  }
});

test('参考表格（考点频率 / 作息 / 题单）不会丢行', () => {
  const review = WB.parsePlan(study.plans[0]);
  const tables = review.refs.flatMap(r => r.blocks.filter(b => b.type === 'table'));
  // 8 周计划里带表格的参考小节：考点频率(14) / 每日节奏(3) / 模板对照题单(13)；
  // 平台建议、面试准备、考前清单是列表，同样要保留在参考资料里。
  assert.equal(tables.length, 3);
  assert.deepEqual(tables.map(t => t.rows.length - 1), [14, 3, 13]);
  assert.ok(review.refs.some(r => r.title.includes('练习平台建议') && r.blocks.some(b => b.type === 'li')));
  assert.ok(review.refs.some(r => r.title.includes('考前检查清单') && r.blocks.some(b => b.type === 'li')));
});

test('手册包含工程坑与考场清单两组卡片', () => {
  assert.equal(study.manual.cards.length, 2);
  assert.equal(study.manual.cards[0].items.length, 6);
  assert.equal(study.manual.cards[1].items.length, 4);
  assert.ok(study.manual.intro.includes('多组输入'));
});

test('打卡：勾选、取消、清空，并拒绝非法计划/编号', () => {
  const storage = memoryStorage();
  assert.deepEqual(WB.togglePlanItem(storage, 'days56', 'D1'), { ok: true, done: true });
  assert.equal(WB.doneCount(WB.readPlanProgress(storage), study.plans[1]), 1);
  assert.deepEqual(WB.togglePlanItem(storage, 'days56', 'D1'), { ok: true, done: false });
  assert.equal(WB.doneCount(WB.readPlanProgress(storage), study.plans[1]), 0);
  WB.togglePlanItem(storage, 'days56', 'D2');
  WB.togglePlanItem(storage, 'days56', 'D3');
  assert.equal(WB.doneCount(WB.readPlanProgress(storage), study.plans[1]), 2);
  assert.equal(WB.clearPlanProgress(storage, 'days56'), true);
  assert.equal(WB.doneCount(WB.readPlanProgress(storage), study.plans[1]), 0);
  assert.equal(WB.togglePlanItem(storage, 'nope', 'D1').ok, false);
  assert.equal(WB.togglePlanItem(storage, 'days56', 'x1').ok, false);
});

test('存储不可用时不抛异常，返回失败', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); }, removeItem() { throw new Error('denied'); } };
  assert.deepEqual(WB.readPlanProgress(broken), {});
  assert.deepEqual(WB.togglePlanItem(broken, 'days56', 'D1'), { ok: false, done: false });
  assert.equal(WB.clearPlanProgress(broken, 'days56'), false);
  assert.equal(WB.setActivePlan(broken, 'review8'), false);
  assert.equal(WB.activePlanId(broken, study.plans), 'days56');
});

test('损坏的进度数据被清洗，不会影响渲染', () => {
  assert.deepEqual(WB.sanitizeProgress(null), {});
  assert.deepEqual(WB.sanitizeProgress([]), {});
  assert.deepEqual(WB.sanitizeProgress({ days56: { D1: true, D2: 'yes', bad: true, D3: false }, hack: { D1: true } }), { days56: { D1: true } });
  const storage = memoryStorage({ planProgress: '{not json' });
  assert.deepEqual(WB.readPlanProgress(storage), {});
});

test('今日路线：优先当前路线，已完成项自动跳过，全部完成后返回 null', () => {
  const plan = study.plans[1];
  assert.equal(WB.findNextDay(plan, {}).day.code, 'D1');
  assert.equal(WB.findNextDay(plan, { days56: { D1: true, D2: true } }).day.code, 'D3');
  const all = {};
  for (const day of WB.daysOf(plan)) all[day.code] = true;
  assert.equal(WB.findNextDay(plan, { days56: all }), null);
});

test('activePlan 默认 56 天，可切换且拒绝未知路线', () => {
  const storage = memoryStorage();
  assert.equal(WB.activePlanId(storage, study.plans), 'days56');
  assert.equal(WB.setActivePlan(storage, 'restart28'), true);
  assert.equal(WB.activePlanId(storage, study.plans), 'restart28');
  assert.equal(WB.setActivePlan(storage, 'bogus'), false);
  assert.equal(WB.activePlanId(memoryStorage({ activePlan: 'bogus' }), study.plans), 'days56');
});

test('考点掌握度排序：只列未满的考点，最弱的在前', () => {
  const status = { '2025-3': { ever_ac: true } };
  const weak = WB.weakTags(problems, status, 3);
  assert.equal(weak.length, 3);
  // 2025-3 覆盖的图论/最小生成树等考点只通过了一部分，但其余 0% 的考点更弱，不会出现在最前面
  assert.equal(weak[0].ac, 0);
  assert.ok(!['图论', '最小生成树', 'LCA', '倍增', '位运算'].includes(weak[0].tag));
  assert.equal(weak.some(w => w.ac > 0), false);
  const all = WB.weakTags(problems, status, 100);
  assert.equal(all.some(w => w.tag === '位运算' && w.ac === 1 && w.total === 5), true);
  assert.equal(all.some(w => w.tag === '图论' && w.ac === 1 && w.total === 2), true);
  assert.equal(all.length, 26); // 35 题里 2025-3 涉及的图论/最小生成树已满，不列入待补
  for (let i = 1; i < weak.length; i++) assert.ok(weak[i - 1].ac / weak[i - 1].total <= weak[i].ac / weak[i].total);
  assert.equal(WB.weakTags(problems, {}, 100).length, 28);
});

test('总览渲染：空数据、进行中模考、最近模考三种状态都不崩且有内容', () => {
  const base = { problems, status: {}, plans: study.plans, templates: [], planProgress: {}, activePlan: 'days56' };
  const fresh = WB.renderHome(base);
  assert.match(fresh, /还没有开始做题/);
  assert.match(fresh, /真题 <b>35<\/b> 道/);
  assert.match(fresh, /今日路线/);
  const inMock = WB.renderHome({ ...base, mock: { set: '2023', start: 1700000000000, durMs: 7200000 }, status: { '2020a1': { ever_ac: true, total_attempts: 3 } } });
  assert.match(inMock, /模考进行中/);
  assert.match(inMock, /wb-mock-cd/);
  const recent = WB.renderHome({ ...base, mockHistory: [{ set: '2022', start: 1700000000000, end: 1700003600000, total: 6, acCount: 4, rows: [] }] });
  assert.match(recent, /4 \/ 6/);
  assert.match(recent, /共 1 场记录/);
});

test('总览渲染会转义题目名与考点里的 HTML 字符', () => {
  const html = WB.renderHome({ problems: [{ id: 'x1', title: '<img src=x onerror=1>', set: 's', tags: ['<b>t</b>'] }], status: {}, plans: study.plans, templates: [{ name: '<script>' }], planProgress: {}, activePlan: 'days56' });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<b>t</b>'));
  assert.ok(html.includes('&lt;b&gt;t&lt;/b&gt;'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('学习计划渲染：打开/关闭状态、打卡按钮状态、转义都正确', () => {
  const plan = study.plans[1];
  const { html, total } = WB.renderPlanBody(plan, { days56: { D1: true } }, new Set(['D2']));
  assert.equal(total, 56);
  assert.match(html, /class="wb-day done" data-code="D1"/);
  assert.match(html, /class="wb-day" data-code="D2"[^>]* open>/);
  assert.match(html, /aria-checked="true"/);
  assert.match(html, /已完成 1 \/ 7/);
  assert.ok(!html.includes('<img'));
});

test('模板库渲染：13 张卡片、锁定态、手册与转义', () => {
  const templates = [{ name: 'A<b>', hint: 'h', code: 'int x;' }, { name: 'B', code: 'int y;', pre: 'struct S{};' }];
  const html = WB.renderTemplateLibrary(templates, study.manual, { locked: false });
  assert.match(html, /data-index="0"/);
  assert.match(html, /data-index="1"/);
  assert.ok(html.includes('A&lt;b&gt;'));
  assert.ok(html.includes('struct S{};'));
  assert.ok(html.includes('常见工程坑'));
  assert.ok(html.includes('考场检查清单'));
  const locked = WB.renderTemplateLibrary(templates, study.manual, { locked: true });
  assert.match(locked, /模考进行中，模板已锁定/);
  assert.ok(!locked.includes('class="wb-tpl-card"'));
});

test('index.html 已接线：工作台脚本/样式、三个视图、快捷键与帮助条目', () => {
  for (const marker of ['js/workbench.js', 'css/workbench.css', 'id="view-home"', 'id="view-plan"', 'id="view-templates"',
    'id="homebox"', 'id="planbox"', 'id="templatesbox"', 'id="tab-home"', 'id="tab-plan"', 'id="tab-templates"',
    "'6': 'home'", "'7': 'plan'", "'8': 'templates'", 'function wbRenderHome', 'function wbRenderPlan', 'function wbRenderTemplates',
    'function wbTogglePlanItem', 'function wbInsertTemplate', 'function wbCopyTemplate', 'wbRenderActive();']) {
    assert.ok(indexHtml.includes(marker), '缺少接线：' + marker);
  }
  // 样式必须在行内 <style> 之后，才能覆盖旧规则
  assert.ok(indexHtml.indexOf('workbench.css') > indexHtml.indexOf('</style>'));
});

test('模板默写模式渲染：默认隐藏参考答案、显示进度与自评按钮、转义模板名', () => {
  const T0 = new Date(2026, 11, 21, 21).getTime();
  const templates = [
    { name: '万能开头', hint: '多组输入 / long long', code: '#include <bits/stdc++.h>\nint main(){return 0;}' },
    { name: '<img src=x>', hint: '<script>', code: 'int x = 1;' },
    { name: '前缀和', code: 'vector<long long> pre(n+1);' }
  ];
  const DAY = 86400000;
  const drills = {
    '万能开头': { streak: 3, attempts: 4, lastAt: T0, lastResult: 'good', due: T0 + 7 * DAY, interval: 7, ease: 2.5, reps: 3, lapses: 0 },
    '前缀和': { streak: 1, attempts: 2, lastAt: T0, lastResult: 'good', due: T0 + DAY, interval: 1, ease: 2.5, reps: 1, lapses: 0 }
  };
  const html = WB.renderDrillLibrary(templates, drills);
  assert.equal((html.match(/<article class="wb-drill-card/g) || []).length, 3);
  assert.match(html, /已掌握 1 \/ 3 · 练过 2/);
  assert.match(html, /class="wb-drill-badge ok">已掌握/);
  assert.match(html, /连续 1 \/ 3/);
  assert.match(html, /data-drill-name="万能开头"/);
  assert.match(html, /<div class="wb-drill-answer" hidden>/);
  assert.match(html, /data-drill-name="万能开头"[^>]*onclick="wbDrillReveal\(this\)"/);
  assert.match(html, /wbDrillRate\(this\.dataset\.drillName, this\.dataset\.drillResult\)/);
  for (const r of ['again', 'hard', 'good', 'easy']) assert.ok(html.includes('data-drill-result="' + r + '"'));
  for (const label of ['没记住', '有点难', '记住了', '很简单']) assert.ok(html.includes(label));
  assert.match(html, /下次 \d\d-\d\d/);
  assert.match(html, /<textarea class="wb-drill-input"/);
  assert.ok(!html.includes('<img src=x>'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;img src=x&gt;'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.equal(WB.drillStateText(null), '还没练过');
  assert.match(WB.drillStateText({ streak: 2, attempts: 2 }), /连续正确 2 次/);
  assert.match(WB.drillStateText({ streak: 0, attempts: 1, lastResult: 'hard' }), /还需巩固/);
  assert.match(WB.drillStateText({ streak: 1, attempts: 2, lastResult: 'good', due: T0 + 3 * DAY }), /下次 \d\d-\d\d/);
  const empty = WB.renderDrillLibrary([], {});
  assert.match(empty, /模板加载后开始默写/);
});

test('备份白名单接受新键，拒绝损坏的打卡数据', () => {
  const backup = require(path.join(oj, 'public', 'js', 'study-backup.js'));
  assert.equal(backup.isBackupKey('planProgress'), true);
  assert.equal(backup.isBackupKey('activePlan'), true);
  const memory = memoryStorage();
  const api = backup.createStudyBackup(() => memory);
  const good = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { planProgress: JSON.stringify({ days56: { D1: true } }), activePlan: 'review8' } });
  assert.equal(api.importText(good, () => true), 2);
  const saved = JSON.parse(memory.getItem('planProgress'));
  assert.equal(saved.days56.D1, true);
  const bad = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { planProgress: JSON.stringify({ days56: { D1: 'yes' } }) } });
  assert.throws(() => api.importText(bad, () => true), /打卡/);
  const unknown = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { activePlan: 'evil' } });
  assert.throws(() => api.importText(unknown, () => true), /activePlan/);
});

console.log('\n' + (process.exitCode ? '工作台校验未通过' : '工作台校验全部通过 ✓ (' + passed + ' 项)'));
