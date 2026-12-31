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
const templateData = require(path.join(oj, 'public', 'js', 'template-data.js'));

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

test('模板库渲染：分组卡片、锁定态、手册与转义', () => {
  const templates = [{ name: 'A<b>', hint: 'h', code: 'int x;' }, { name: 'B', code: 'int y;', pre: 'struct S{};' }];
  const html = WB.renderTemplateLibrary(templates, study.manual, { locked: false });
  assert.match(html, /data-index="0"/);
  assert.match(html, /data-index="1"/);
  // 每个分类自身应只占一个卡片网格；分类外面不能再套一层 wb-tpl-grid，否则每个分类会被挤成外层网格的一列。
  assert.equal((html.match(/class="wb-tpl-grid"/g) || []).length, 1);
  assert.ok(!html.includes('<div class="wb-tpl-grid"><section'));
  assert.ok(html.includes('class="tpl-main"') && html.includes('class="tpl-title-row"'));
  assert.ok(html.includes('A&lt;b&gt;'));
  assert.ok(html.includes('struct S{};'));
  assert.ok(html.includes('常见工程坑'));
  assert.ok(html.includes('考场检查清单'));
  const locked = WB.renderTemplateLibrary(templates, study.manual, { locked: true });
  assert.match(locked, /模考进行中，模板已锁定/);
  assert.ok(!locked.includes('class="wb-tpl-card"'));
});

test('模板筛选：关键词（名称/hint/分类/课程，不区分大小写）、分类、课程与原始下标', () => {
  assert.equal(templateData.length, 66);
  assert.equal(WB.filterTemplates(templateData).length, 66);
  assert.equal(WB.filterTemplates(templateData, { category: '全部', course: '全部' }).length, 66);
  assert.equal(WB.filterTemplates(templateData, { category: 'all', course: 'ALL' }).length, 66);

  // 名称关键词（大小写不敏感）
  let list = WB.filterTemplates(templateData, { query: 'kruskal' });
  assert.deepEqual(list.map(t => t.name), ['Kruskal 最小生成树']);
  assert.equal(list[0].index, 6);
  assert.equal(templateData[6].name, list[0].name);

  // hint 关键词
  list = WB.filterTemplates(templateData, { query: 'LOWER_BOUND' });
  assert.deepEqual(list.map(t => t.name), ['整数二分（lower/upper）', '离散化', '最长上升子序列（贪心+二分）']);

  // 分类 / 课程字段也参与关键词匹配
  assert.equal(WB.filterTemplates(templateData, { query: '动态规划' }).length, 14);
  assert.equal(WB.filterTemplates(templateData, { query: '提高课' }).length, 13);
  assert.equal(WB.filterTemplates(templateData, { query: '  提高课  ' }).length, 13);

  // 分类
  list = WB.filterTemplates(templateData, { category: '字符串' });
  assert.deepEqual(list.map(t => t.name), ['字符串哈希', 'KMP', 'Manacher 最长回文子串', 'AC 自动机（Trie + fail）']);
  assert.ok(list.every(t => templateData[t.index].name === t.name && templateData[t.index].category === '字符串'));

  // 课程
  list = WB.filterTemplates(templateData, { course: '提高课' });
  assert.equal(list.length, 13);
  assert.ok(list.every(t => templateData[t.index].course === '提高课'));
  assert.equal(WB.filterTemplates(templateData, { course: '基础课' }).length, 53);

  // 组合筛选：index 始终是 TEMPLATES 原始下标
  list = WB.filterTemplates(templateData, { category: '动态规划', course: '提高课' });
  assert.equal(list.length, 4);
  assert.deepEqual(list.map(t => t.index), list.map(t => templateData.findIndex(x => x.name === t.name)));
  assert.ok(list.every(t => Number.isInteger(t.index) && templateData[t.index].name === t.name));

  list = WB.filterTemplates(templateData, { query: 'huffman', category: '贪心', course: '基础课' });
  assert.deepEqual(list.map(t => t.name), ['贪心合并果子（Huffman）']);
  assert.equal(list[0].index, 65);

  // 空结果与脏输入
  assert.deepEqual(WB.filterTemplates(templateData, { query: '不存在的模板zzz' }), []);
  assert.deepEqual(WB.filterTemplates(templateData, { category: '不存在分类' }), []);
  assert.deepEqual(WB.filterTemplates(null, { query: 'x' }), []);
  // 不修改原始数据（不写入 index）
  assert.ok(templateData.every(t => !('index' in t)));
  // 幂等：已带 index 的列表再次筛选仍保留原始下标
  const once = WB.filterTemplates(templateData, { category: '字符串' });
  const twice = WB.filterTemplates(once, { category: '字符串', query: 'kmp' });
  assert.deepEqual(twice.map(t => t.index), [31]);
  // 分类 / 课程列表
  assert.deepEqual(WB.templateCategories(templateData), ['通用', '基础算法', '数据结构', '搜索与图论', '数学知识', '动态规划', '字符串', '贪心']);
  assert.deepEqual(WB.templateCourses(templateData), ['基础课', '提高课']);
});

test('模板筛选 only：查看模式忽略，默写模式支持 all / unmastered / due', () => {
  const now = new Date(2026, 11, 21, 12, 0, 0).getTime();
  const DAY = 86400000;
  const drills = {
    '万能开头': { streak: 3, attempts: 4, due: now - DAY, lastResult: 'good' },
    '前缀和': { streak: 1, attempts: 2, due: now - 1000, lastResult: 'good' },
    '滑动窗口': { streak: 0, attempts: 1, due: now + 3 * DAY, lastResult: 'again' },
    '二分答案': { streak: 3, attempts: 5, due: now + 7 * DAY, lastResult: 'easy' }
  };
  // 查看模式（未传 drill）忽略 only
  assert.equal(WB.filterTemplates(templateData, { only: 'unmastered', drills, now }).length, 66);
  assert.equal(WB.filterTemplates(templateData, { only: 'due', drills, now }).length, 66);
  // 默写模式 all = 全量
  assert.equal(WB.filterTemplates(templateData, { only: 'all', drill: true, drills, now }).length, 66);
  // 未掌握：排除连续正确 >= 3 的「万能开头」「二分答案」
  let list = WB.filterTemplates(templateData, { only: 'unmastered', drill: true, drills, now });
  assert.equal(list.length, 64);
  assert.ok(!list.some(t => t.name === '万能开头' || t.name === '二分答案'));
  assert.ok(list.some(t => t.name === '前缀和'));
  assert.ok(list.some(t => t.name === '滑动窗口'));
  // 今日到期：仅已练过且 due <= 当天结束；未练过不算到期
  list = WB.filterTemplates(templateData, { only: 'due', drill: true, drills, now });
  assert.deepEqual(list.map(t => t.name).sort(), ['万能开头', '前缀和'].sort());
  // 当天稍晚到期也算今日到期（与 review.dueTemplateDrills 一致）
  const laterToday = new Date(2026, 11, 21, 23, 30, 0).getTime();
  list = WB.filterTemplates(templateData, { only: 'due', drill: true, drills: { ...drills, 'KMP': { streak: 0, attempts: 1, due: laterToday, lastResult: 'again' } }, now });
  assert.deepEqual(list.map(t => t.name).sort(), ['KMP', '万能开头', '前缀和'].sort());
  // 明天到期不算今天
  const tomorrow = new Date(2026, 11, 22, 0, 0, 1).getTime();
  assert.equal(WB.filterTemplates(templateData, { only: 'due', drill: true, drills: { 'KMP': { streak: 0, attempts: 1, due: tomorrow } }, now }).length, 0);
  // 未知 only 回退 all；mode: 'drill' 与 drill: true 等价；脏数据不抛异常
  assert.equal(WB.filterTemplates(templateData, { only: 'bogus', drill: true, drills, now }).length, 66);
  assert.equal(WB.filterTemplates(templateData, { only: 'unmastered', mode: 'drill', drills, now }).length, 64);
  assert.equal(WB.filterTemplates(templateData, { only: 'due', drill: true, drills: null, now }).length, 0);
  assert.equal(WB.filterTemplates(templateData, { only: 'due', drill: true, drills: {}, now: 'bad' }).length, 0);
});

test('模板库渲染支持筛选：data-index 保留原始下标、空状态与转义', () => {
  const html = WB.renderTemplateLibrary(templateData, study.manual, { query: 'huffman' });
  assert.ok(html.includes('data-index="65"'));
  assert.ok(!html.includes('data-index="0"'));
  assert.ok(html.includes('贪心合并果子（Huffman）'));
  assert.ok(html.includes('常见工程坑'));

  // 先 filterTemplates 再传入渲染：data-index 仍指向 TEMPLATES 原始下标
  const list = WB.filterTemplates(templateData, { category: '字符串', course: '提高课' });
  const html2 = WB.renderTemplateLibrary(list, study.manual, {});
  for (const t of list) assert.ok(html2.includes('data-index="' + t.index + '"'), '缺原始下标 ' + t.index);
  assert.equal((html2.match(/class="wb-tpl-card"/g) || []).length, list.length);
  assert.ok(html2.includes('Manacher 最长回文子串'));
  assert.ok(!html2.includes('data-index="31"'), 'KMP 应被课程筛选排除');

  // 通过 opts 直接传筛选参数（等价于先 filterTemplates）
  const html3 = WB.renderTemplateLibrary(templateData, study.manual, { category: '字符串', course: '提高课' });
  assert.equal((html3.match(/class="wb-tpl-card"/g) || []).length, 2);

  // 空结果有提示，不渲染卡片
  const empty = WB.renderTemplateLibrary(templateData, study.manual, { query: 'zzz-no-such-template' });
  assert.ok(empty.includes('没有符合筛选条件的模板'));
  assert.ok(!empty.includes('class="wb-tpl-card"'));

  // 锁定优先于筛选
  const locked = WB.renderTemplateLibrary(templateData, study.manual, { locked: true, query: 'huffman' });
  assert.match(locked, /模考进行中，模板已锁定/);
  assert.ok(!locked.includes('class="wb-tpl-card"'));

  // 筛选关键词里的 HTML 不会进入输出
  const xss = WB.renderTemplateLibrary(templateData, study.manual, { query: '<img src=x onerror=1>' });
  assert.ok(!xss.includes('<img src=x'));
});

test('默写模式渲染支持筛选：only unmastered / due、关键词、原始序号、空状态与全量统计', () => {
  const now = new Date(2026, 11, 21, 12, 0, 0).getTime();
  const DAY = 86400000;
  const drills = {
    '万能开头': { streak: 3, attempts: 4, due: now - DAY, lastResult: 'good' },
    '前缀和': { streak: 1, attempts: 2, due: now - 1000, lastResult: 'good' },
    '滑动窗口': { streak: 0, attempts: 1, due: now + 3 * DAY, lastResult: 'again' }
  };
  const un = WB.renderDrillLibrary(templateData, drills, { only: 'unmastered', now });
  assert.ok(!un.includes('data-drill-name="万能开头"'));
  assert.ok(un.includes('data-drill-name="前缀和"'));
  assert.equal((un.match(/<article class="wb-drill-card/g) || []).length, 65);
  assert.match(un, /已掌握 1 \/ 66 · 练过 3/); // 进度统计基于传入的全量列表

  const due = WB.renderDrillLibrary(templateData, drills, { only: 'due', now });
  assert.ok(due.includes('data-drill-name="万能开头"'));
  assert.ok(due.includes('data-drill-name="前缀和"'));
  assert.ok(!due.includes('data-drill-name="滑动窗口"'));
  assert.equal((due.match(/<article class="wb-drill-card/g) || []).length, 2);

  // 关键词 + 课程：序号仍是 TEMPLATES 原始下标 + 1
  const q = WB.renderDrillLibrary(templateData, drills, { query: 'huffman', course: '基础课', now });
  assert.ok(q.includes('data-drill-name="贪心合并果子（Huffman）"'));
  assert.ok(q.includes('<span class="tpl-index">66</span>'));
  assert.ok(!q.includes('data-drill-name="万能开头"'));

  // 空结果（有模板但筛选后为空）
  const empty = WB.renderDrillLibrary(templateData, drills, { query: 'zzz-no-such-template', now });
  assert.ok(empty.includes('没有符合筛选条件的模板'));
  assert.ok(!empty.includes('<article class="wb-drill-card'));

  // 全量列表为空时保持旧文案
  assert.match(WB.renderDrillLibrary([], {}), /模板加载后开始默写/);
});

test('模板筛选栏渲染：搜索框、分类/课程/默写范围、计数与转义，锁定隐藏', () => {
  const now = new Date(2026, 11, 21, 12, 0, 0).getTime();
  const state = { query: 'a"b<c>', category: '字符串', course: '提高课', only: 'due' };
  const html = WB.renderTemplateFilterBar(templateData, state, { mode: 'drill', drills: {}, now });
  assert.ok(html.includes('id="wb-tpl-filterbar"'));
  assert.ok(html.includes('id="wb-tpl-query"'));
  assert.ok(html.includes('value="a&quot;b&lt;c&gt;"'));
  assert.ok(!html.includes('a"b<c>'));
  assert.ok(html.includes('data-tpl-filter="category"'));
  assert.ok(html.includes('data-tpl-filter="course"'));
  assert.ok(html.includes('data-tpl-filter="only"'));
  for (const cat of ['全部', '通用', '基础算法', '数据结构', '搜索与图论', '数学知识', '动态规划', '字符串', '贪心']) {
    assert.ok(html.includes('data-value="' + cat + '"'), '缺分类 ' + cat);
  }
  for (const course of ['全部', '基础课', '提高课']) assert.ok(html.includes('data-value="' + course + '"'), '缺课程 ' + course);
  assert.ok(html.includes('data-value="unmastered"') && html.includes('data-value="due"'));
  assert.ok(html.includes('onclick="wbTplFilter(this)"'));
  assert.ok(html.includes('oninput="wbTplFilterQuery(this.value)"'));
  assert.ok(html.includes('显示 <b>0</b> / 66 个'));

  // 查看模式不显示默写范围，计数按 state 过滤
  const view = WB.renderTemplateFilterBar(templateData, { query: 'huffman' }, { mode: 'view' });
  assert.ok(!view.includes('data-tpl-filter="only"'));
  assert.ok(view.includes('显示 <b>1</b> / 66 个'));
  assert.ok(view.includes('data-value="全部"'));
  assert.ok(view.includes('aria-pressed="true"'));

  // 自定义回调名
  const custom = WB.renderTemplateFilterBar(templateData, {}, { chipHandler: 'myChip', queryHandler: 'myQuery' });
  assert.ok(custom.includes('onclick="myChip(this)"'));
  assert.ok(custom.includes('oninput="myQuery(this.value)"'));

  // 锁定态隐藏筛选栏
  assert.equal(WB.renderTemplateFilterBar(templateData, {}, { locked: true }), '');
  // 回调名里的引号会被转义，不会逃逸属性
  const escaped = WB.renderTemplateFilterBar(templateData, {}, { chipHandler: 'x" onclick="y' });
  assert.ok(!escaped.includes('x" onclick="y'));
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
