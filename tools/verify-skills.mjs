// tools/verify-skills.mjs —— v5.0 能力地图（算法技能树、掌握度、弱项推荐与外链接线）
// 用法：node tools/verify-skills.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const require = createRequire(import.meta.url);
const SK = require(path.join(oj, 'public', 'js', 'skills.js'));
const AC = require(path.join(oj, 'public', 'js', 'acwing.js'));
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(oj, 'public', 'css', 'workbench.css'), 'utf8');
const navSrc = fs.readFileSync(path.join(oj, 'public', 'js', 'problem-navigation.js'), 'utf8');
const serverSrc = fs.readFileSync(path.join(oj, 'server.js'), 'utf8');
const workbenchSrc = fs.readFileSync(path.join(oj, 'public', 'js', 'workbench.js'), 'utf8');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}

const problems = fs.readdirSync(path.join(oj, 'problems')).filter(f => f.endsWith('.json')).map(f => {
  const p = JSON.parse(fs.readFileSync(path.join(oj, 'problems', f), 'utf8'));
  return { id: p.id, title: p.title, tags: p.tags || [], difficulty: p.difficulty || 'medium' };
});
const templateData = require(path.join(oj, 'public', 'js', 'template-data.js'));
const names = templateData.map(t => t.name);
const templateObjs = names.map(name => ({ name }));

console.log('\n能力地图：算法技能树与掌握度');

test('4 领域 / 12 节点：结构、标签、模板名均有效且与实际题库一致', () => {
  assert.equal(SK.SKILL_DOMAINS.length, 4);
  assert.equal(SK.SKILL_NODES.length, 12);
  assert.equal(new Set(SK.SKILL_NODES.map(n => n.id)).size, 12);
  assert.equal(names.length, 66, '模板库应包含 66 个基础课 / 提高课模板，当前有 ' + names.length + ' 个');
  assert.equal(new Set(names).size, names.length, '模板名称不应重复');
  for (const node of SK.SKILL_NODES) {
    assert.ok(SK.SKILL_DOMAINS.some(d => d.id === node.domain), node.id + ' domain');
    assert.ok(node.tags.length > 0 && node.tags.every(t => typeof t === 'string' && t));
    for (const name of node.templates) assert.ok(names.includes(name), node.id + ' 模板不存在: ' + name);
    assert.ok(node.summary.length > 4);
  }
  assert.deepEqual(SK.SKILL_DOMAINS.map(d => d.id), ['basics', 'core', 'data-math', 'graph-search']);
  assert.equal(SK.MAX_STAGE, 4);
  assert.equal(SK.nodeById('graph').name, '图论与生成树');
  assert.equal(SK.nodeById('nope'), null);
});

test('模板全量覆盖：66 个模板至少归入一个能力节点，节点模板名全部存在且不重复', () => {
  assert.equal(names.length, 66);
  const nodes = new Map(SK.SKILL_NODES.map(node => [node.id, node]));
  const owners = new Map();
  let assignments = 0;
  for (const node of SK.SKILL_NODES) {
    assert.equal(new Set(node.templates).size, node.templates.length, node.id + ' 模板名重复');
    assignments += node.templates.length;
    for (const name of node.templates) {
      assert.ok(names.includes(name), node.id + ' 模板不存在: ' + name);
      if (!owners.has(name)) owners.set(name, []);
      owners.get(name).push(node.id);
    }
  }
  const uncovered = names.filter(name => !owners.has(name));
  assert.deepEqual(uncovered, [], '以下模板没有归入任何能力节点：' + uncovered.join(' / '));
  assert.equal(owners.size, 66, '所有 66 个模板都应被至少一个节点引用');
  assert.equal(assignments, 71, '12 个节点的模板引用总数（含跨节点复用）应为 71');
  // 各节点模板数量（与 SKILL_NODES 保持一致；跨领域模板允许多归）。
  assert.deepEqual(Object.fromEntries(SK.SKILL_NODES.map(node => [node.id, node.templates.length])), {
    simulation: 4, 'sorting-greedy': 8, strings: 6, bitwise: 2,
    'two-pointers': 2, 'prefix-hash': 6, 'binary-search': 4, dp: 14,
    'monotonic-stack': 2, 'number-counting': 9, graph: 12, search: 2
  });
  // 跨领域模板：应同时出现在两个合理节点，便于从不同入口找到。
  assert.deepEqual(owners.get('字符串哈希').slice().sort(), ['prefix-hash', 'strings']);
  assert.deepEqual(owners.get('单调队列（滑动窗口最值）').slice().sort(), ['monotonic-stack', 'two-pointers']);
  assert.deepEqual(owners.get('最长上升子序列（贪心+二分）').slice().sort(), ['binary-search', 'dp']);
  assert.deepEqual(owners.get('DFS 连通块').slice().sort(), ['graph', 'search']);
  assert.deepEqual(owners.get('Nim 游戏').slice().sort(), ['bitwise', 'number-counting']);
  // 原有 13 个模板的归属不丢：仍留在原节点（可多归）。
  const legacy = {
    'sorting-greedy': ['结构体排序'], strings: ['万能开头'], bitwise: ['位运算技巧'],
    'two-pointers': ['滑动窗口'], 'prefix-hash': ['前缀和'], 'binary-search': ['二分答案'],
    dp: ['完全背包'], 'monotonic-stack': ['单调栈'], 'number-counting': ['素数筛 + gcd'],
    graph: ['并查集 DSU', 'Kruskal 最小生成树', 'LCA 倍增'], search: ['BFS 网格']
  };
  for (const [nodeId, list] of Object.entries(legacy)) {
    for (const name of list) assert.ok(nodes.get(nodeId).templates.includes(name), nodeId + ' 丢失原有模板：' + name);
  }
  // 所有节点的模板名都能在模板库中反查到真实模板（无拼写漂移）。
  const byName = new Map(templateData.map(t => [t.name, t]));
  for (const [name, ids] of owners) {
    assert.ok(byName.has(name), '节点引用了不存在的模板：' + name);
    assert.ok(ids.length >= 1 && ids.every(id => nodes.has(id)), '模板归属节点无效：' + name);
  }
});

test('标签映射：实际 35 道题按考点进入节点，重叠题保留在多节点', () => {
  const map = SK.buildSkillMap({ problems, status: {}, templates: templateObjs, now: 1 });
  const node = id => map.nodes.find(n => n.id === id);
  assert.deepEqual(node('two-pointers').items.map(i => i.id), ['2020a1', '2021-3', '2021-5', '2025-4']);
  assert.deepEqual(node('bitwise').items.map(i => i.id), ['2020b5', '2022-6', '2025-3', '2025-5', '2025-6']);
  assert.deepEqual(node('graph').items.map(i => i.id), ['2025-3', '2025-7']);
  assert.ok(node('search').items.some(i => i.id === '2025-8'));
  assert.ok(node('simulation').items.some(i => i.id === '2020a2'));
  assert.ok(node('search').items.some(i => i.id === '2025-5'), '递归题也应进入搜索节点');
  assert.equal(map.overall.total, map.nodes.reduce((s, n) => s + n.total, 0));
  assert.equal(map.problemCount, problems.length);
  assert.equal(map.domains.reduce((s, d) => s + d.nodes.length, 0), 12);
  assert.deepEqual(SK.nodeIdsForTags(['递归', '位运算']).sort(), ['bitwise', 'search']);
  assert.deepEqual(SK.nodeIdsForTags(null), []);
});

test('同一题挂了多个匹配标签时每个节点只出现一次，题数文案来自实际题库', () => {
  const map = SK.buildSkillMap({ problems: [
    { id: 'x', title: '重复标签题', tags: ['双指针', '双指针', '滑动窗口'] }
  ], status: {}, templates: [] });
  const node = map.nodes.find(n => n.id === 'two-pointers');
  assert.equal(node.items.length, 1);
  assert.equal(node.total, 1);
  assert.equal(map.problemCount, 1);
  const html = SK.renderPage(map);
  assert.ok(html.includes('把 1 道真题，练成一张能力地图'));
  assert.ok(!html.includes('把 35 道真题'));
});

test('掌握度公式与边界：覆盖 60% + 独立 20% + 保持 20%，无 NaN', () => {
  const ps = ['a', 'b', 'c', 'd'].map(id => ({ id, title: 'T' + id, tags: ['双指针'] }));
  const status = {
    a: { ever_ac: true }, b: { verdict: 'AC' }, c: { verdict: 'WA', total_attempts: 3 }, d: {}
  };
  const map = SK.buildSkillMap({ problems: ps, status, reviewQueue: { a: { stage: 0 }, b: { stage: 4 } }, refBeforeAcIds: ['a'], templates: [] });
  const n = map.nodes.find(x => x.id === 'two-pointers');
  assert.equal(n.total, 4); assert.equal(n.solvedCount, 2); assert.equal(n.attemptedCount, 3); assert.equal(n.untriedCount, 1);
  assert.equal(n.coverage, 0.5); assert.equal(n.independence, 0.5); assert.equal(n.retention, 0.5);
  assert.equal(n.mastery, 50); assert.equal(n.level, 2); assert.equal(n.levelLabel, '理解');
  assert.equal(n.refBeforeAcCount, 1);
  assert.equal(n.nextProblem, 'd', '未尝试的未过题优先于已尝试未过题');
  // 全部通过 + 独立 + 不在队列 = 100；全看过题解且队列 stage0 = 60+0+0? 保持 0 → 60
  const all = SK.buildSkillMap({ problems: ps, status: Object.fromEntries(ps.map(p => [p.id, { ever_ac: true }])), templates: [] });
  assert.equal(all.nodes.find(x => x.id === 'two-pointers').mastery, 100);
  assert.equal(all.nodes.find(x => x.id === 'two-pointers').level, 4);
  const ref = SK.buildSkillMap({ problems: ps, status: Object.fromEntries(ps.map(p => [p.id, { ever_ac: true }])), refBeforeAcIds: ps.map(p => p.id), templates: [] });
  assert.equal(ref.nodes.find(x => x.id === 'two-pointers').mastery, 80);
  // 队列 stage 0 且先看题解：60 + 0 + 0 = 60
  const low = SK.buildSkillMap({ problems: [ps[0]], status: { a: { ever_ac: true } }, refBeforeAcIds: ['a'], reviewQueue: { a: { stage: 0 } }, templates: [] });
  assert.equal(low.nodes.find(x => x.id === 'two-pointers').mastery, 60);
  assert.equal(SK.levelOf(0), 0); assert.equal(SK.levelOf(39), 1); assert.equal(SK.levelOf(40), 2); assert.equal(SK.levelOf(60), 3); assert.equal(SK.levelOf(80), 4);
});

test('领域加权、弱项推荐与空/脏数据容错', () => {
  const map = SK.buildSkillMap({ problems, status: { '2021-3': { ever_ac: true } }, templates: templateObjs });
  assert.equal(map.nodes.find(n => n.id === 'two-pointers').solvedCount, 1);
  assert.equal(map.domains.find(d => d.id === 'core').total, map.nodes.filter(n => n.domain === 'core').reduce((s, n) => s + n.total, 0));
  assert.ok(map.overall.weakestNodes.length <= 3);
  assert.ok(map.overall.weakestNodes.every(n => n.mastery === 0 && n.total > 0));
  assert.ok(map.overall.recommendedNode && map.overall.recommendedNode.solvedCount < map.overall.recommendedNode.total);
  assert.ok(map.overall.recommendedNode.id !== 'two-pointers' || map.overall.recommendedNode.solvedCount < 1);
  const empty = SK.buildSkillMap({});
  assert.equal(empty.nodes.length, 12); assert.equal(empty.overall.mastery, 0); assert.equal(empty.overall.recommendedNode, null);
  assert.doesNotThrow(() => JSON.stringify(empty));
  const dirty = SK.buildSkillMap({ problems: [{ id: 'x', tags: ['双指针'] }, null, { tags: ['双指针'] }], status: { x: 'bad' }, reviewQueue: { x: { stage: 'z' } }, refBeforeAcIds: ['x', 3], templates: [] });
  assert.equal(Number.isFinite(dirty.overall.mastery), true);
  assert.ok(!JSON.stringify(dirty).includes('NaN'));
  assert.equal(dirty.nodes.find(n => n.id === 'two-pointers').items.length, 1);
  assert.equal(dirty.nodes.find(n => n.id === 'two-pointers').mastery, 0);
});

test('模板过滤只保留本项目已存在的名称，renderPage 完整渲染并可注入 AcWing', () => {
  const partial = SK.buildSkillMap({ problems, status: {}, templates: [{ name: '滑动窗口' }] });
  assert.deepEqual(partial.nodes.find(n => n.id === 'two-pointers').templates, ['滑动窗口']);
  assert.deepEqual(partial.nodes.find(n => n.id === 'strings').templates, []);
  const map = SK.buildSkillMap({ problems, status: { '2021-3': { ever_ac: true } }, templates: templateObjs });
  const html = SK.renderPage(map, { acwing: AC });
  for (const text of ['能力地图', 'wb-skill-overview', 'wb-skill-mastery', 'wb-skill-weak', 'wb-acwing-courses', '专项练习', '下一题', 'AcWing 加练', '算法基础课', '滑动窗口']) assert.ok(html.includes(text), '缺渲染文本: ' + text);
  assert.ok((html.match(/class="wb-skill-domain"/g) || []).length === 4); assert.ok(html.includes('4 领域 / 12 节点'));
  assert.ok((html.match(/class="wb-skill-node[ "]/g) || []).length === 12);
  assert.ok(html.includes('wbOpenProblem(this.dataset.id)'));
  assert.ok(!html.includes('undefined') && !html.includes('NaN'));
  assert.ok(html.includes('target="_blank"') && html.includes('rel="noopener noreferrer"'));
  const xss = SK.renderPage(SK.buildSkillMap({ problems: [{ id: 'q" onmouseover="x', title: '<img src=x onerror=alert(1)>', tags: ['位运算'] }], status: {}, templates: [] }), { acwing: AC });
  assert.ok(!xss.includes('<img src=x'));
  assert.ok(xss.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(SK.escHtml(`&<>"'`).includes('&amp;&lt;&gt;&quot;&#39;'));
});

test('页面接线：脚本、tabs、导航、视图、入口、Alt+0 与样式全部到位', () => {
  for (const src of ['js/acwing-bank.js', 'js/acwing.js', 'js/skills.js', 'js/focus.js']) assert.ok(indexHtml.includes('<script src="' + src + '"></script>'), '缺脚本 ' + src);
  for (const marker of ['id="tab-skills"', 'data-short="能力">能力地图', 'id="view-skills"', 'id="skillsbox"', 'function wbRenderSkills', 'function trainSkillNode', "'0': 'skills'", 'wbRenderAcwingLinks()', 'id="wb-acwing-links"', 'Alt + 0', '能力地图（技能树 / 弱项 / AcWing 加练）']) assert.ok(indexHtml.includes(marker), '缺接线: ' + marker);
  assert.ok(navSrc.includes("'skills'"));
  assert.ok(workbenchSrc.includes('data-tab="skills">能力地图 →'));
  const pageManifest = JSON.parse(fs.readFileSync(path.join(oj, 'scripts-manifest.json'), 'utf8'));
  for (const name of ['focus.js', 'skills.js', 'acwing-bank.js', 'acwing.js']) assert.ok(pageManifest.includes(name), 'scripts-manifest.json 缺少 ' + name);
  assert.ok(css.includes('.wb-skill-node') && css.includes('.wb-skill-grid') && css.includes('@media (max-width:820px)'));
  assert.ok(!/getItem\(['"]skills/.test(indexHtml), '技能树应实时由做题数据计算，不新增独立持久化键');
});

console.log('\n' + (process.exitCode ? '能力地图校验未通过' : '能力地图校验全部通过 ✓ (' + passed + ' 项)'));
