#!/usr/bin/env node
// tools/verify-template-library.mjs — 校验扩展模板库的数据结构，并编译运行 53 个扩展知识点用例。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const templates = require(path.join(ROOT, 'public', 'js', 'template-data.js'));
const originalNames = new Set(['万能开头', '前缀和', '滑动窗口', '二分答案', '单调栈', '并查集 DSU', 'Kruskal 最小生成树', 'LCA 倍增', 'BFS 网格', '结构体排序', '素数筛 + gcd', '完全背包', '位运算技巧']);
let failures = 0;
const names = new Set();
const allowedCats = new Set(['通用', '基础算法', '数据结构', '字符串', '搜索与图论', '数学知识', '动态规划', '贪心']);
for (const t of templates) {
  if (!t || typeof t !== 'object') { console.log('  ✗ 模板不是对象'); failures++; continue; }
  for (const key of ['name', 'category', 'course', 'hint', 'code']) {
    if (typeof t[key] !== 'string' || !t[key].trim()) { console.log('  ✗ 模板缺字段 ' + key + '：' + (t.name || '?')); failures++; }
  }
  if (names.has(t.name)) { console.log('  ✗ 模板重名：' + t.name); failures++; }
  names.add(t.name);
  if (!allowedCats.has(t.category)) { console.log('  ✗ 分类无效：' + t.name + ' / ' + t.category); failures++; }
  if (!['基础课', '提高课'].includes(t.course)) { console.log('  ✗ 课程标记无效：' + t.name + ' / ' + t.course); failures++; }
  if (t.name !== '万能开头' && typeof t.code === 'string' && (/\bstd::/.test(t.code) || /#include\s*</.test(t.code))) { console.log('  ✗ 片段不应包含 std:: 或 #include：' + t.name); failures++; }
}
if (templates.length < 60) { console.log('  ✗ 模板总数不足：' + templates.length); failures++; }
const byName = new Map(templates.map(t => [t.name, t]));
console.log('  ✓ 模板数据：' + templates.length + ' 个模板，名称唯一、字段与分类有效');

const caseFiles = ['basic.mjs', 'graph-math.mjs', 'dp-strings.mjs'];
const cases = [];
for (const file of caseFiles) {
  const mod = await import(pathToFileURL(path.join(ROOT, 'tools', 'template-cases', file)).href + '?t=' + Date.now());
  if (!Array.isArray(mod.default)) { console.log('  ✗ 用例模块没有默认数组：' + file); failures++; continue; }
  for (const c of mod.default) cases.push({ ...c, file });
}
const caseNames = new Set();
for (const c of cases) {
  if (caseNames.has(c.name)) { console.log('  ✗ 用例重复：' + c.name); failures++; }
  caseNames.add(c.name);
  if (!byName.has(c.name)) { console.log('  ✗ 用例对应的模板不存在：' + c.name); failures++; }
  if (originalNames.has(c.name)) { console.log('  ✗ 扩展用例不应重复核心模板：' + c.name); failures++; }
  if (!Array.isArray(c.expect)) { console.log('  ✗ 用例缺少 expect：' + c.name); failures++; }
}
const missing = templates.filter(t => !originalNames.has(t.name) && !caseNames.has(t.name));
if (missing.length) { console.log('  ✗ 以下扩展模板没有自动用例：' + missing.map(t => t.name).join(' / ')); failures++; }
console.log('  ✓ 扩展用例覆盖：' + caseNames.size + ' / ' + (templates.length - originalNames.size) + ' 个模板');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-template-library-'));
function trimOut(s) {
  const lines = String(s).replace(/\r\n/g, '\n').split('\n').map(l => l.replace(/[ \t]+$/, ''));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}
try {
  for (let idx = 0; idx < cases.length; idx++) {
    const c = cases[idx];
    if (!byName.has(c.name) || typeof c.code !== 'string') continue;
    const source = path.join(tmp, 'case-' + String(idx + 1).padStart(3, '0') + '.cpp');
    const exe = source.replace(/\.cpp$/, process.platform === 'win32' ? '.exe' : '');
    fs.writeFileSync(source, c.code, 'utf8');
    const cc = spawnSync('g++', ['-std=c++17', '-O2', '-Wall', '-Wextra', source, '-o', exe], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
    if (cc.status !== 0) {
      console.log('  ✗ ' + c.name + ' 编译失败：' + (cc.stderr || '').split('\n').filter(l => /error:|warning:/.test(l)).slice(0, 2).join(' | '));
      failures++; continue;
    }
    const run = spawnSync(exe, [], { input: c.input || '', encoding: 'utf8', windowsHide: true, timeout: 30000, maxBuffer: 16 * 1024 * 1024 });
    if (run.status !== 0) { console.log('  ✗ ' + c.name + ' 运行失败：status=' + run.status); failures++; continue; }
    const got = trimOut(run.stdout);
    const exp = trimOut(c.expect.join('\n'));
    if (JSON.stringify(got) !== JSON.stringify(exp)) {
      console.log('  ✗ ' + c.name + ' 输出不一致：got=' + JSON.stringify(got.slice(0, 3)) + ' exp=' + JSON.stringify(exp.slice(0, 3)));
      failures++; continue;
    }
    console.log('  ✓ ' + c.name + ' ' + exp.length + ' 行');
  }
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
console.log('\n扩展模板库校验：' + cases.length + ' 个用例，失败 ' + failures + ' 项');
process.exit(failures ? 1 : 0);
