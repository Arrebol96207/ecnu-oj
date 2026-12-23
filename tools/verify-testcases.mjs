// tools/verify-testcases.mjs —— 自定义用例本（localStorage）与备份校验
// 用法：node tools/verify-testcases.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const require = createRequire(import.meta.url);
const TC = require(path.join(oj, 'public', 'js', 'testcases.js'));
const backup = require(path.join(oj, 'public', 'js', 'study-backup.js'));
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(oj, 'public', 'css', 'workbench.css'), 'utf8');
const T0 = new Date(2026, 11, 22, 9).getTime();

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}
function memoryStorage(seed = {}) {
  const data = new Map(Object.entries(seed)); let fail = false;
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

test('保存 / 读取 / 按题隔离 / 删除与稳定性', () => {
  const s = memoryStorage();
  let r = TC.addCase(s, '2020a1', { name: '  n=1 边界  ', input: '1\n0\n', expected: '0\n' }, T0, () => 0.123);
  assert.equal(r.ok, true);
  assert.match(r.item.id, /^c-[a-z0-9-]+$/);
  assert.equal(r.item.name, 'n=1 边界');
  assert.equal(r.item.expected, '0\n');
  assert.equal(r.item.createdAt, T0);
  r = TC.addCase(s, '2020a1', { name: '不设置期望', input: '2 3\n' }, T0 + 1);
  assert.equal(r.ok, true); assert.equal(r.item.expected, '');
  r = TC.addCase(s, '2020a2', { name: 'n=1 边界', input: 'x', expected: 'y' }, T0 + 2);
  assert.equal(r.ok, true);
  assert.equal(TC.casesForProblem(s, '2020a1').length, 2);
  assert.equal(TC.casesForProblem(s, '2020a2').length, 1);
  assert.equal(TC.casesForProblem(s, 'bad id').length, 0);
  const savedRaw = JSON.parse(s.getItem(TC.CUSTOM_CASES_KEY));
  assert.equal(savedRaw['2020a1'][0].name, 'n=1 边界');
  // 删除
  const removed = TC.removeCase(s, '2020a1', r.item.id); // 用跨题 id，不应误删其他题
  assert.deepEqual(removed, { ok: true, removed: false });
  const idA1 = TC.casesForProblem(s, '2020a1')[0].id;
  assert.deepEqual(TC.removeCase(s, '2020a1', idA1), { ok: true, removed: true });
  assert.equal(TC.casesForProblem(s, '2020a1').length, 1);
  assert.deepEqual(TC.removeCase(s, '2020a1', 'c-not-exist'), { ok: true, removed: false });
  // 重复读取稳定
  assert.deepEqual(TC.readCases(s), TC.readCases(s));
});

test('非法题号/名称/输入/期望/长度/同名被拒绝，不覆盖已有数据', () => {
  const s = memoryStorage();
  const ok = TC.addCase(s, '2020a1', { name: '正常', input: '1', expected: '1' }, T0);
  assert.equal(ok.ok, true);
  const bad = [
    [TC.addCase(s, 'bad id', { name: 'x', input: '' }, T0), /题号/],
    [TC.addCase(s, '2020a1', { name: '   ', input: '' }, T0), /名称/],
    [TC.addCase(s, '2020a1', { name: 'x'.repeat(41), input: '' }, T0), /名称/],
    [TC.addCase(s, '2020a1', { name: '正常', input: '' }, T0), /同名/],
    [TC.addCase(s, '2020a1', { name: 'a', input: 123 }, T0), /输入/],
    [TC.addCase(s, '2020a1', { name: 'b', input: 'x'.repeat(TC.MAX_CASE_INPUT + 1) }, T0), /输入/],
    [TC.addCase(s, '2020a1', { name: 'c', input: 'x', expected: 3 }, T0), /期望/],
    [TC.addCase(s, '2020a1', { name: 'd', input: 'x', expected: 'e'.repeat(TC.MAX_CASE_EXPECTED + 1) }, T0), /期望/]
  ];
  for (const [r, re] of bad) { assert.equal(r.ok, false); assert.match(r.error, re); }
  assert.equal(TC.casesForProblem(s, '2020a1').length, 1);
  assert.equal(TC.casesForProblem(s, '2020a1')[0].name, '正常');
  // 名称清洗控制字符与折行
  const c = TC.addCase(s, '2020a1', { name: 'a\u0001b\nc', input: '' }, T0 + 1);
  assert.equal(c.ok, true); assert.equal(c.item.name, 'a b c');
});

test('单题最多 20 条；存储失败返回错误且保留旧数据；无数据时移除键', () => {
  const s = memoryStorage();
  for (let i = 0; i < TC.MAX_CASES_PER_PROBLEM; i++) assert.equal(TC.addCase(s, '2020a1', { name: '用例' + i, input: 'x' + i }, T0 + i).ok, true);
  const over = TC.addCase(s, '2020a1', { name: '第 21 条', input: 'x' }, T0 + 100);
  assert.equal(over.ok, false); assert.match(over.error, /最多保存 20/);
  assert.equal(TC.casesForProblem(s, '2020a1').length, 20);
  s._fail(true);
  const failed = TC.addCase(s, '2020a2', { name: '新用例', input: 'x' }, T0 + 101);
  assert.equal(failed.ok, false); assert.match(failed.error, /存储/);
  assert.equal(TC.readCases(s)['2020a1'].length, 20);
  s._fail(false);
  for (const c of TC.casesForProblem(s, '2020a1')) TC.removeCase(s, '2020a1', c.id);
  assert.equal(s.getItem(TC.CUSTOM_CASES_KEY), null);
  assert.equal(TC.readCases(s)['2020a1'], undefined);
});

test('清洗损坏数据：丢弃非法题号/条目/重复 id/重名/超长；单题与总量上限', () => {
  const raw = {
    '2020a1': [
      { id: 'c-1', name: '好', input: '1', expected: '1', createdAt: T0, updatedAt: T0 },
      { id: 'c-1', name: '重复id', input: '1', expected: '', createdAt: T0, updatedAt: T0 },
      { id: 'c-2', name: '好', input: '1', expected: '', createdAt: T0, updatedAt: T0 },
      { id: 'bad id', name: 'x', input: '', expected: '', createdAt: T0, updatedAt: T0 },
      { id: 'c-3', name: 'x', input: 3, expected: '', createdAt: T0, updatedAt: T0 },
      { id: 'c-4', name: 'ok', input: '', expected: '', createdAt: 'x', updatedAt: T0 },
      { id: 'c-5', name: 'ok2', input: 'x'.repeat(TC.MAX_CASE_INPUT + 1), expected: '', createdAt: T0, updatedAt: T0 }
    ],
    'bad id': [{ id: 'c-6', name: 'x', input: '', expected: '', createdAt: T0, updatedAt: T0 }],
    '2020a2': 'oops'
  };
  assert.deepEqual(TC.sanitizeCases(raw), { '2020a1': [{ id: 'c-1', name: '好', input: '1', expected: '1', createdAt: T0, updatedAt: T0 }] });
  assert.deepEqual(TC.sanitizeCases(null), {});
  const many = { '2020a1': Array.from({ length: 25 }, (_, i) => ({ id: 'c-' + i, name: 'n' + i, input: 'x', expected: '', createdAt: T0, updatedAt: T0 })) };
  assert.equal(TC.sanitizeCases(many)['2020a1'].length, 20);
  const huge = {};
  for (let p = 0; p < 10; p++) huge['p' + p] = Array.from({ length: 5 }, (_, i) => ({ id: 'c-' + p + '-' + i, name: 'n' + i, input: 'x'.repeat(100000), expected: '', createdAt: T0, updatedAt: T0 }));
  const sanitized = TC.sanitizeCases(huge);
  assert.ok(JSON.stringify(sanitized).length <= TC.MAX_TOTAL_CHARS);
  assert.ok(Object.keys(sanitized).length >= 1);
  // addCase 总量上限
  const s = memoryStorage();
  let last = null;
  for (let i = 0; i < 8; i++) last = TC.addCase(s, 'p' + i, { name: 'big' + i, input: 'x'.repeat(250000) }, T0 + i);
  assert.equal(last.ok, false); assert.match(last.error, /1.5 MB/);
});

test('用例本题数上限：第 81 道题要明确报错，不能提示「已保存」后静默丢掉', () => {
  const s = memoryStorage();
  for (let i = 0; i < TC.MAX_PROBLEMS; i++) {
    assert.equal(TC.addCase(s, 'p' + i, { name: 'n', input: 'x' }, T0 + i).ok, true);
  }
  const over = TC.addCase(s, 'p' + TC.MAX_PROBLEMS, { name: 'n', input: 'x' }, T0 + 999);
  assert.equal(over.ok, false);
  assert.match(over.error, /最多保存 80 道题/);
  assert.equal(Object.keys(TC.readCases(s)).length, TC.MAX_PROBLEMS);
  // 已有题的用例仍然可以继续追加，不受 80 题上限影响
  assert.equal(TC.addCase(s, 'p0', { name: 'n2', input: 'y' }, T0 + 1000).ok, true);
});

test('备份白名单：customCases 可导出 / 导入，非法内容报错，旧备份无该键兼容', () => {
  assert.equal(backup.isBackupKey('customCases'), true);
  const s = memoryStorage();
  const api = backup.createStudyBackup(() => s);
  const cases = { '2020a1': [{ id: 'c-1', name: '边界', input: '1\n', expected: '1\n', createdAt: T0, updatedAt: T0 }] };
  const good = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { customCases: JSON.stringify(cases) } });
  assert.equal(api.importText(good, () => true), 1);
  assert.equal(JSON.parse(api.collect().data.customCases)['2020a1'][0].name, '边界');
  const oldBackup = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { theme: 'dark' } });
  assert.equal(api.importText(oldBackup, () => true), 1);
  const bad = tag => assert.throws(() => api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { customCases: tag } }), () => true), /用例/);
  bad('not json'); bad('[]'); bad(JSON.stringify({ 'bad id': [] }));
  bad(JSON.stringify({ '2020a1': 'x' }));
  bad(JSON.stringify({ '2020a1': [['x']] }));
  bad(JSON.stringify({ '2020a1': [{ id: 'bad', name: 'x', input: '', expected: '', createdAt: T0, updatedAt: T0 }] }));
  bad(JSON.stringify({ '2020a1': [{ id: 'c-1', name: '', input: '', expected: '', createdAt: T0, updatedAt: T0 }] }));
  bad(JSON.stringify({ '2020a1': [{ id: 'c-1', name: 'x', input: 3, expected: '', createdAt: T0, updatedAt: T0 }] }));
  bad(JSON.stringify({ '2020a1': [{ id: 'c-1', name: 'x', input: 'x'.repeat(262145), expected: '', createdAt: T0, updatedAt: T0 }] }));
  bad(JSON.stringify({ '2020a1': [{ id: 'c-1', name: 'x', input: '', expected: 'e'.repeat(65537), createdAt: T0, updatedAt: T0 }] }));
  bad(JSON.stringify({ '2020a1': Array.from({ length: 21 }, (_, i) => ({ id: 'c-' + i, name: 'n' + i, input: '', expected: '', createdAt: T0, updatedAt: T0 })) }));
  bad(JSON.stringify({ '2020a1': [{ id: 'c-1', name: 'x', input: '', expected: '', createdAt: 'bad', updatedAt: T0 }] }));
});

test('页面接线：testcases 脚本、用例本容器、交互函数与样式', () => {
  for (const marker of ['js/testcases.js', 'id="wb-casebook"', 'function wbRenderCasebook()', 'function wbCaseSave()', 'function wbCaseDelete(', 'function wbCaseLoad(', 'function wbCaseRunAll()', 'function wbCaseRunOne(', 'function wbCaseRunSet(', '/api/run/', 'wbCaseJudge(', 'wbCaseCodeHash', 'wbCaseSyncStale', 'wb-case-stale', '旧代码结果', 'OJTestCases.addCase', 'OJTestCases.removeCase', 'OJOutput.outputMismatch']) {
    assert.ok(indexHtml.includes(marker), 'index.html 缺少：' + marker);
  }
  for (const marker of ['.wb-casebook', '.wb-case-row', '.wb-case-result.ok', '.wb-case-result.bad']) assert.ok(css.includes(marker), 'workbench.css 缺少：' + marker);
});

console.log('\n' + (process.exitCode ? '自定义用例本校验未通过' : '自定义用例本校验全部通过 ✓ (' + passed + ' 项)'));
