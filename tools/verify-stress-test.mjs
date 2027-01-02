// tools/verify-stress-test.mjs —— 对拍 / 压力测试中心：纯函数、内置生成器覆盖与页面接线
// 用法：node tools/verify-stress-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const require = createRequire(import.meta.url);
const stress = require(path.join(oj, 'public', 'js', 'stress-test.js'));
const TC = require(path.join(oj, 'public', 'js', 'testcases.js'));
const backup = require(path.join(oj, 'public', 'js', 'study-backup.js'));
const serverJs = fs.readFileSync(path.join(oj, 'server.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(oj, 'public', 'css', 'workbench.css'), 'utf8');
const problemIds = fs.readdirSync(path.join(oj, 'problems')).filter(name => name.endsWith('.json')).map(name => name.slice(0, -5)).sort();

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}
function memoryStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
    _dump: () => Object.fromEntries(data)
  };
}

test('mulberry32 确定性：同种子同序列、不同种子不同序列、范围为 [0,1)', () => {
  const draw = seed => { const rng = stress.mulberry32(seed); return Array.from({ length: 12 }, () => rng()); };
  assert.deepEqual(draw(1), draw(1));
  assert.deepEqual(draw(123456), draw(123456));
  assert.notDeepEqual(draw(1), draw(2));
  assert.notDeepEqual(draw(0), draw(1));
  for (const value of draw(42)) assert.ok(value >= 0 && value < 1);
  // 固定快照：防止随机算法被无意改动导致历史 seed 不可复现。
  assert.equal(stress.mulberry32(1)().toFixed(12), '0.627073940588');
  assert.equal(stress.mulberry32(2025)().toFixed(12), '0.425480789039');
});

test('parseSeed：数字、字符串、空值和非法值归一化', () => {
  assert.equal(stress.parseSeed('1'), 1);
  assert.equal(stress.parseSeed(' 42 '), 42);
  assert.equal(stress.parseSeed(0), 0);
  assert.equal(stress.parseSeed(''), 1);
  assert.equal(stress.parseSeed(null), 1);
  assert.equal(stress.parseSeed('abc'), stress.hashString('abc'));
  assert.equal(stress.parseSeed('abc'), stress.parseSeed('abc'));
  assert.ok(stress.parseSeed('abc') > 0);
  assert.equal(stress.parseSeed('4294967296'), stress.parseSeed('4294967296'));
  assert.equal(stress.parseSeed('999999999999999999999999'), stress.hashString('999999999999999999999999'));
  assert.equal(stress.parseSeed('-5'), stress.hashString('-5'));
});

test('clampSettings：轮数与输入上限边界', () => {
  assert.deepEqual(stress.clampSettings({ seed: '7', rounds: 20, maxInput: 50000 }), { seed: 7, rounds: 20, maxInput: 50000 });
  assert.deepEqual(stress.clampSettings({ seed: 'x', rounds: 9999, maxInput: 1 }), { seed: stress.parseSeed('x'), rounds: 500, maxInput: 1000 });
  assert.deepEqual(stress.clampSettings({ seed: '1', rounds: -3, maxInput: 99999999 }), { seed: 1, rounds: 1, maxInput: 262144 });
  assert.deepEqual(stress.clampSettings({ seed: '1', rounds: '12.9', maxInput: 'abc' }), { seed: 1, rounds: 12, maxInput: 200000 });
  assert.deepEqual(stress.clampSettings({ seed: '', rounds: '', maxInput: '' }), { seed: 1, rounds: 10, maxInput: 200000 });
  assert.deepEqual(stress.clampSettings(), { seed: 1, rounds: 10, maxInput: 200000 });
});

test('randInt：闭区间、反向区间也能返回合法整数', () => {
  const rng = stress.mulberry32(9);
  for (let i = 0; i < 200; i++) {
    const v = stress.randInt(rng, -3, 5);
    assert.ok(Number.isInteger(v) && v >= -3 && v <= 5);
  }
  assert.equal(stress.randInt(() => 0, 4, 4), 4);
  assert.equal(stress.randInt(() => 0.999999, 0, 2), 2);
  assert.equal(stress.randInt(() => 0.5, 5, 1), 3);
});

test('parseReferenceMethods：多种解法按顺序解析并去掉尾部空白', () => {
  const markdown = [
    '# 题解', '', '## 参考实现', '', '### 方法一：暴力枚举', '', '```cpp', 'int main() { return 0; }', '```', '',
    '### 方法二：动态规划', '', '```cpp', 'int main() { return 1; }   ', '```', '', '## 思路', '', '正文'
  ].join('\n');
  const methods = stress.parseReferenceMethods(markdown);
  assert.equal(methods.length, 2);
  assert.deepEqual(methods.map(m => m.index), [1, 2]);
  assert.equal(methods[0].title, '方法一：暴力枚举');
  assert.equal(methods[0].code, 'int main() { return 0; }');
  assert.equal(methods[1].code, 'int main() { return 1; }');
  assert.deepEqual(stress.parseReferenceMethods('没有参考实现'), []);
  assert.deepEqual(stress.parseReferenceMethods(''), []);
  assert.deepEqual(stress.parseReferenceMethods(null), []);
});

test('normalizeGeneratedOutput：统一换行并保证单个结尾换行', () => {
  assert.equal(stress.normalizeGeneratedOutput('1 2\n3 4'), '1 2\n3 4\n');
  assert.equal(stress.normalizeGeneratedOutput('1\r\n2\r\n\r\n'), '1\n2\n');
  assert.equal(stress.normalizeGeneratedOutput(''), '');
  assert.equal(stress.normalizeGeneratedOutput('\n\n'), '');
  assert.equal(stress.normalizeGeneratedOutput(null), '');
});

test('caseName：包含可复现 seed 与轮次，并遵守用例本长度上限', () => {
  assert.equal(stress.caseName(123, 2, 40), '对拍反例 seed=123 #2');
  assert.equal(stress.caseName('abc', 1).length <= 40, true);
  const long = stress.caseName('x'.repeat(80), 999999, 40);
  assert.ok(long.length <= 40);
  assert.ok(long.startsWith('对拍反例 seed='));
});

test('compareOutputs：容忍行尾空白与文末空行，识别真实差异位置', () => {
  assert.equal(stress.compareOutputs('1\n2\n', '1   \r\n2\t\n\n'), null);
  assert.equal(stress.compareOutputs('', '\n \n'), null);
  assert.equal(stress.compareOutputs('1\n\n2\n', '1\n\n2\n'), null);
  const diff = stress.compareOutputs('1\n3\n', '1\n2\n');
  assert.ok(diff);
  assert.equal(diff.line, 2);
  assert.equal(diff.column, 1);
  assert.equal(diff.expected, '2');
  assert.equal(diff.got, '3');
  assert.ok(stress.compareOutputs('1 2', '1 3'));
});

test('compareOutputs 复用 OJOutput.outputMismatch（浏览器共享规则）', () => {
  const source = fs.readFileSync(path.join(oj, 'public', 'js', 'output-compare.js'), 'utf8');
  assert.ok(source.includes('function outputMismatch'));
  assert.ok(fs.readFileSync(path.join(oj, 'public', 'js', 'stress-test.js'), 'utf8').includes('globalThis.OJOutput'));
});

test('内置生成器覆盖全部真题且结构完整', () => {
  assert.deepEqual(problemIds.filter(id => !stress.GENERATORS[id]), []);
  assert.equal(Object.keys(stress.GENERATORS).length, problemIds.length + 1);
  for (const id of problemIds) {
    const code = stress.generatorTemplate(id);
    assert.equal(typeof code, 'string');
    assert.ok(code.includes('#include <bits/stdc++.h>'), id + ' 缺少头文件');
    assert.ok(code.includes('int main()'), id + ' 缺少 main');
    assert.ok(code.includes('cin >> seed'), id + ' 未读取 seed');
    assert.ok(code.includes('cout'), id + ' 未输出测试数据');
  }
  assert.equal(stress.generatorTemplate('unknown-problem'), stress.GENERATORS.generic);
  // 2020a4 卡牌字符集必须严格符合题面（仅 0-9 与 J/Q/K/A）
  const cards = (stress.GENERATORS['2020a4'].match(/const string cards = "([^"]*)"/) || [])[1] || '';
  assert.ok(cards.length > 0);
  assert.ok(cards.includes('J') && cards.includes('Q') && cards.includes('K') && cards.includes('A'));
  for (const ch of cards) assert.ok('0123456789JQKA'.includes(ch), '2020a4 卡牌字符集含非法字符：' + ch);
  // 2020b3 生成器必须严格遵守 <1000 次加法与和 <2e9 的题面保证
  assert.ok(stress.GENERATORS['2020b3'].includes('steps < 1000'));
  assert.ok(stress.GENERATORS['2020b3'].includes('x >= 2000000000LL'));
  assert.ok(stress.GENERATORS['2020b3'].includes('ok && x < 2000000000LL'));
});

test('生成器模板按 seed 确定且不同 seed 一般会生成不同输入', () => {
  // 生成器是 C++ 程序；这里验证所有模板源码中的随机源都显式使用 seed。
  for (const [id, code] of Object.entries(stress.GENERATORS)) {
    if (id === 'generic') continue;
    assert.ok(/mt19937(_64)?\s+rng\(seed\)/.test(code), id + ' 未用 seed 初始化随机源');
    assert.ok(!/time\s*\(|random_device|srand\s*\(/.test(code), id + ' 使用了非确定性随机源');
  }
});

test('对拍不写入正式提交：只调用 /api/run，不调用 submit/retest', () => {
  const js = fs.readFileSync(path.join(oj, 'public', 'js', 'stress-test.js'), 'utf8');
  assert.ok(js.includes("'/api/run/' + id"));
  assert.ok(!/\/api\/(?:submit|retest)/.test(js));
  assert.ok(!js.includes('localStorage.setItem'));
});

test('失败反例可保存到既有用例本并去重命名', () => {
  const storage = memoryStorage();
  const out = { round: 3, seed: 777, input: '3\n1 2 3\n', expected: '6\n', actual: '5\n' };
  const base = stress.caseName(out.seed, out.round, TC.MAX_CASE_NAME);
  const first = TC.addCase(storage, '2020a1', { name: base, input: out.input, expected: out.expected }, 1000);
  assert.equal(first.ok, true);
  let name = base;
  const existing = TC.casesForProblem(storage, '2020a1');
  let suffix = 2;
  while (existing.some(item => item.name === name) && suffix < 100) name = base.slice(0, Math.max(1, base.length - 3)) + ' (' + suffix++ + ')';
  const second = TC.addCase(storage, '2020a1', { name, input: out.input, expected: out.expected }, 1001);
  assert.equal(second.ok, true);
  assert.notEqual(second.item.name, first.item.name);
  assert.equal(TC.casesForProblem(storage, '2020a1').length, 2);
  const saved = TC.casesForProblem(storage, '2020a1')[0];
  assert.equal(saved.input, out.input);
  assert.equal(saved.expected, out.expected);
});

test('页面接线：脚本白名单、页面加载顺序、面板控件与样式', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(oj, 'scripts-manifest.json'), 'utf8'));
  assert.ok(serverJs.includes("path.join(ROOT, 'scripts-manifest.json')"), 'server.js 应从 scripts-manifest.json 读取白名单');
  for (const name of ['stress-generators.js', 'stress-validate.js', 'stress-test.js', 'output-compare.js']) assert.ok(manifest.includes(name), 'scripts-manifest.json 缺少 ' + name);
  assert.ok(manifest.indexOf('output-compare.js') < manifest.indexOf('stress-test.js'));
  assert.ok(manifest.indexOf('stress-generators.js') < manifest.indexOf('stress-test.js'));
  assert.ok(manifest.indexOf('stress-validate.js') < manifest.indexOf('stress-test.js'));
  assert.ok(indexHtml.includes('<script src="js/stress-test.js"></script>'));
  assert.ok(indexHtml.includes('<script src="js/stress-generators.js"></script>'));
  assert.ok(indexHtml.includes('<script src="js/stress-validate.js"></script>'));
  assert.ok(indexHtml.indexOf('js/output-compare.js') < indexHtml.indexOf('js/stress-test.js'), 'stress-test.js 必须在 output-compare.js 之后加载');
  for (const marker of [
    'id="stresscard"', 'id="stress-seed"', 'id="stress-rounds"', 'id="stress-max-input"', 'max="262144"', 'id="stress-ref-method"',
    'id="stress-generator"', 'id="stress-gen-template"', 'id="stress-load-ref"', 'id="stress-ref-code"',
    'id="stress-start"', 'id="stress-pause"', 'id="stress-stop"', 'id="stress-status"', 'id="stress-result"',
    'wbStressSyncProblem', 'wbStressSyncState'
  ]) assert.ok(indexHtml.includes(marker), 'index.html 缺少：' + marker);
  const stressJs = fs.readFileSync(path.join(oj, 'public', 'js', 'stress-test.js'), 'utf8');
  for (const marker of ['wbStressSaveCase', 'wbStressLoadReference', 'wbStressSyncProblem', 'wbStressSyncState', 'wbStressStart', 'wbStressShrink']) {
    assert.ok(stressJs.includes('window.' + marker + ' ='), 'stress-test.js 未导出：' + marker);
  }
  for (const marker of [
    '.stress-card', '.stress-grid', '.stress-note', '.stress-label', '.stress-code', '.stress-actions',
    '.stress-status', '.stress-result', '.stress-fail', '.stress-cmp', '.stress-col'
  ]) assert.ok(css.includes(marker), 'workbench.css 缺少：' + marker);
});

test('运行控制：暂停/停止可中断当前请求，参考与我的代码并行运行', () => {
  const js = fs.readFileSync(path.join(oj, 'public', 'js', 'stress-test.js'), 'utf8');
  assert.ok(js.includes('await waitWhilePaused()'));
  assert.ok(js.includes('if (state.cancel) break;'));
  assert.ok(js.includes('state.running = false; state.paused = false;'));
  assert.ok(js.includes('模考进行中，题解已锁定'));
  assert.ok(js.includes('if (state.running) { state.cancel = true; abortActive(); }'));
  assert.ok(js.includes('Promise.all(['));
  assert.ok(js.includes("e.name === 'AbortError'"));
  assert.ok(js.includes("const DRAFT_KEY = 'stressDrafts'"));
  assert.ok(js.includes('validateInput(id, input)'));
  assert.ok(js.includes('wbStressShrink'));
});

test('草稿不静默截断：读写上限一致，350K 生成器可通过备份校验', () => {
  const js = fs.readFileSync(path.join(oj, 'public', 'js', 'stress-test.js'), 'utf8');
  assert.ok(!js.includes('slice(0, 300000)'), 'readStoredDrafts 不应把草稿截断到 30 万字符');
  const data = new Map();
  const storage = {
    get length() { return data.size; }, key: i => [...data.keys()][i] ?? null,
    getItem: k => data.has(k) ? data.get(k) : null,
    setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k)
  };
  const api = backup.createStudyBackup(() => storage);
  const draft = JSON.stringify({ '2020a1': { generator: 'g'.repeat(350000), reference: 'r', seed: '1', rounds: '2', maxInput: '200000' } });
  assert.equal(api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { stressDrafts: draft } }), () => true), 1);
  assert.equal(storage.getItem('stressDrafts'), draft);
});

test('完整题目缓存有容量上限和 LRU 淘汰', () => {
  for (const marker of ['PROBLEM_CACHE_MAX_BYTES', 'cacheFullProblem', 'touchFullProblem', 'dropFullProblem', 'bytes: st.size']) {
    assert.ok(serverJs.includes(marker), 'server.js 缺少完整题目缓存控制：' + marker);
  }
});

console.log('\n' + (process.exitCode ? '对拍中心校验未通过' : '对拍中心校验全部通过 ✓ (' + passed + ' 项)'));
