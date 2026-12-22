// tools/verify-acwing.mjs —— v5.0 AcWing 课程/加练外链接入（静态映射、URL 白名单、无账号读取）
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
const SK = require(path.join(oj, 'public', 'js', 'skills.js'));
const acwingSrc = fs.readFileSync(path.join(oj, 'public', 'js', 'acwing.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const serverSrc = fs.readFileSync(path.join(oj, 'server.js'), 'utf8');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}

console.log('\nAcWing 课程与加练外链接入');

test('URL 生成与 safeUrl：只允许 https://www.acwing.com，拒绝非法题号/课程号与危险协议', () => {
  assert.equal(AC.courseUrl(11), 'https://www.acwing.com/activity/content/introduction/11/');
  assert.equal(AC.punchUrl(11), 'https://www.acwing.com/activity/content/punch_the_clock/11/');
  assert.equal(AC.problemUrl(801), 'https://www.acwing.com/problem/content/801/');
  for (const bad of [0, -1, 1.5, 'abc', '', null, undefined, 99999999]) {
    assert.equal(AC.courseUrl(bad), ''); assert.equal(AC.punchUrl(bad), ''); assert.equal(AC.problemUrl(bad), '');
  }
  assert.equal(AC.safeUrl('https://www.acwing.com/problem/content/799/'), true);
  assert.equal(AC.safeUrl('https://www.acwing.com/activity/content/introduction/11/'), true);
  for (const bad of [
    'http://www.acwing.com/problem/content/799/', 'https://acwing.com/problem/content/799/',
    'https://www.acwing.com.evil.example/problem/content/799/', 'https://user:pass@www.acwing.com/problem/content/799/',
    'javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'https://www.acwing.com:8443/problem/',
    '/problem/content/799/', '', null, 123, 'https://evil.example/?https://www.acwing.com/'
  ]) assert.equal(AC.safeUrl(bad), false, '应拒绝 ' + String(bad));
});

test('课程清单：课程 ID/链接有效、核心课与更多课程分组、外链白名单通过', () => {
  const ids = AC.COURSES.map(c => c.id);
  for (const id of [11, 16, 32, 19, 21, 2230, 3425, 31, 23, 39, 3343]) assert.ok(ids.includes(id), '缺课程 ' + id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(AC.COURSES.filter(c => c.group === 'core').length >= 4);
  assert.ok(AC.COURSES.filter(c => c.group === 'more').length >= 5);
  for (const c of AC.COURSES) {
    assert.ok(c.name && c.kind && c.desc);
    assert.equal(AC.safeUrl(AC.courseUrl(c.id)), true);
    assert.equal(AC.safeUrl(AC.punchUrl(c.id)), true);
    if (c.introOnly) assert.equal(c.id, 3343);
  }
  for (const link of AC.QUICK_LINKS) assert.equal(AC.safeUrl(link.url), true);
  assert.equal(AC.QUICK_LINKS[0].url, 'https://www.acwing.com/activity/1/course/');
  assert.equal(AC.QUICK_LINKS[1].url, 'https://www.acwing.com/problem/');
});

test('节点资源映射：只引用已有技能节点，题号/标题合法且节点内不重复', () => {
  const skillIds = new Set(SK.SKILL_NODES.map(n => n.id));
  assert.deepEqual(Object.keys(AC.NODE_COURSE).sort(), [...skillIds].sort());
  assert.deepEqual(Object.keys(AC.NODE_PROBLEMS).sort(), [...skillIds].sort());
  for (const [nodeId, ref] of Object.entries(AC.NODE_COURSE)) {
    assert.ok(skillIds.has(nodeId)); assert.ok(AC.safeUrl(AC.punchUrl(ref.courseId)), nodeId + ' 课程链接');
    assert.ok(ref.course && ref.chapter, nodeId + ' 章节');
  }
  for (const [nodeId, list] of Object.entries(AC.NODE_PROBLEMS)) {
    const seen = new Set();
    for (const item of list) {
      assert.ok(Number.isInteger(item.id) && item.id > 0, nodeId + ' 题号');
      assert.ok(typeof item.title === 'string' && item.title.trim().length > 0, nodeId + ' 标题');
      assert.ok(!seen.has(item.id), nodeId + ' 重复题 ' + item.id); seen.add(item.id);
      assert.equal(AC.safeUrl(AC.problemUrl(item.id)), true);
    }
  }
  assert.deepEqual(AC.NODE_PROBLEMS.dp.map(x => x.id), [2, 3, 898, 895, 900]);
  assert.deepEqual(AC.NODE_PROBLEMS.graph.map(x => x.id), [836, 837, 858, 859, 1172]);
  assert.ok(AC.NODE_PROBLEMS['two-pointers'].some(x => x.id === 799 && x.title.includes('最长连续不重复子序列')));
});

test('课程/节点/题目渲染：安全外链属性、转义与去重、各节点有课程与加练入口', () => {
  const courses = AC.renderCourses();
  assert.ok(courses.includes('id="wb-acwing-courses"'));
  assert.ok(courses.includes('算法基础课') && courses.includes('算法提高课') && courses.includes('蓝桥杯辅导课'));
  assert.ok(courses.includes('更多 AcWing 课程') && courses.includes('<details'));
  assert.ok(courses.includes('不读取账号、Cookie、排名或做题进度'));
  assert.ok(courses.includes('target="_blank"') && courses.includes('rel="noopener noreferrer"') && courses.includes('referrerpolicy="no-referrer"'));
  const hrefs = [...courses.matchAll(/href="([^"]+)"/g)].map(m => m[1].replaceAll('&amp;', '&'));
  assert.ok(hrefs.length >= 8 && hrefs.every(h => AC.safeUrl(h)));
  for (const node of SK.SKILL_NODES) {
    const html = AC.renderNodeResources(node.id);
    assert.ok(html.includes('AcWing 加练'), node.id + ' 缺 AcWing 加练');
    assert.ok(html.includes('activity/content/punch_the_clock/11/'), node.id + ' 缺课程章节链接');
    const anchors = [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>/g)];
    assert.ok(anchors.length >= 1 + (AC.NODE_PROBLEMS[node.id] || []).length, node.id + ' 链接不足');
    for (const m of anchors) { assert.ok(AC.safeUrl(m[1]), node.id + ' 非法 href'); assert.ok(m[0].includes('target="_blank"') && m[0].includes('rel="noopener noreferrer"')); }
  }
  assert.equal(AC.renderNodeResources('nope'), '');
  const multi = AC.renderProblemResources(['binary-search', 'two-pointers', 'binary-search']);
  assert.ok(multi.includes('data-acwing-problem="1"'));
  assert.ok(multi.includes('AcWing 799') && multi.includes('AcWing 789'));
  assert.ok(multi.includes('算法基础课') && multi.match(/class="wb-acw-link is-problem"/g).length <= 4);
  assert.equal(AC.renderProblemResources([]), '');
  assert.equal(AC.renderProblemResources(['nope']), '');
  const xss = AC.renderNodeResources('__proto__');
  assert.equal(xss, '');
});

test('接线与隐私边界：脚本加载、题目页挂载、无 fetch/XHR/Cookie 读取', () => {
  assert.ok(indexHtml.includes('<script src="js/acwing.js"></script>'));
  assert.ok(serverSrc.includes("'acwing.js'"));
  for (const marker of ['id="wb-acwing-links"', 'function wbRenderAcwingLinks', 'OJAcwing.renderProblemResources', 'OJSkills.renderPage(map, { acwing: window.OJAcwing || null })', 'wbRenderAcwingLinks();']) assert.ok(indexHtml.includes(marker), '缺接线: ' + marker);
  assert.ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon|document\.cookie|navigator\.sendBeacon|WebSocket|EventSource/i.test(acwingSrc), 'AcWing 模块不应发起请求或读取 Cookie');
  assert.ok(!/passport|oauth2?\b|login\s*\(|localStorage|sessionStorage/i.test(acwingSrc), 'AcWing 模块不应包含登录或本地存储逻辑');
  assert.ok(!acwingSrc.includes('Arrebol') && !acwingSrc.includes('355460') && !acwingSrc.includes('875113'), '不得写入个人账号/学号/个人进度页');
  assert.ok(AC.ACWING_ORIGIN === 'https://www.acwing.com');
});

console.log('\n' + (process.exitCode ? 'AcWing 接入校验未通过' : 'AcWing 接入校验全部通过 ✓ (' + passed + ' 项)'));
