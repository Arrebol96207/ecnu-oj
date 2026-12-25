import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const hl = require('../public/js/code-highlight.js');
const cc = require('../public/js/code-complete.js');

let passed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + ' — ' + error.message); process.exitCode = 1; }
}

console.log('编辑器智能内核：');

check('词法着色：预处理/注释/字符串/数字/关键字/类型', () => {
  const source = '#include <bits/stdc++.h>\n// note\nint main(){\n  string s = "hi";\n  char c = \'x\';\n  return 42;\n}\n';
  const types = hl.tokenize(source).tokens.map(t => t.type + ':' + source.slice(t.start, t.end));
  assert(types.includes('pp:#include <bits/stdc++.h>'));
  assert(types.includes('comment:// note'));
  assert(types.includes('keyword:int'));
  assert(types.includes('type:string'));
  assert(types.includes('string:"hi"'));
  assert(types.includes('char:\'x\''));
  assert(types.includes('number:42'));
  assert(types.includes('keyword:return'));
});

check('多行块注释跨行渲染并恢复关键字着色', () => {
  const source = 'int a;\n/* start\nstill comment\nend */\nint b;\n';
  const info = hl.tokenize(source);
  const comment = info.tokens.find(t => t.type === 'comment');
  assert.equal(source.slice(comment.start, comment.end), '/* start\nstill comment\nend */');
  const middle = hl.renderLines(source, 3, 3);
  assert(middle.includes('hc-c') && middle.includes('still comment'));
  const after = hl.renderLines(source, 5, 5);
  assert(after.includes('hc-k') && after.includes('int'));
  assert(!after.includes('hc-c'));
});

check('渲染先转义再包 span，题面/代码里的原始 HTML 不变成标签', () => {
  const source = 'int x = "<img src=x onerror=alert(1)>";\n// <script>alert(1)</script>\n';
  const html = hl.renderLines(source, 1, 2);
  assert(!html.includes('<img'));
  assert(!html.includes('<script'));
  assert(html.includes('&lt;img'));
  assert(html.includes('hc-s'));
  assert(html.includes('hc-c'));
});

check('只渲染请求的行区间，不重建整份文档', () => {
  const source = Array.from({ length: 5000 }, (_, i) => 'int variable' + i + ' = ' + i + ';').join('\n');
  const html = hl.renderLines(source, 100, 120);
  assert.equal(html.split('\n').length, 21);
  assert(html.includes('variable98') === false);
  assert(html.includes('variable99'));
  assert(html.includes('variable100'));
  assert(html.includes('variable119'));
  assert(!html.includes('variable120'));
});

check('括号配对：嵌套、反向光标、未匹配', () => {
  const source = 'int main(){\n  vector<int> a(3);\n  return (1 + (2 * 3));\n}';
  const openBrace = source.indexOf('{');
  const closeBrace = source.lastIndexOf('}');
  assert.deepEqual(hl.findMatchingBracket(source, openBrace + 1), { open: openBrace, close: closeBrace, matched: true });
  assert.deepEqual(hl.findMatchingBracket(source, closeBrace + 1), { open: openBrace, close: closeBrace, matched: true });
  const inner = source.indexOf('(1 + (2 * 3))');
  const closeInner = source.indexOf('))', inner) + 1;
  assert.deepEqual(hl.findMatchingBracket(source, inner + 1), { open: inner, close: closeInner, matched: true });
  const broken = 'int f(int x){ return (x; }';
  const brokenOpen = broken.indexOf('(x');
  assert.deepEqual(hl.findMatchingBracket(broken, brokenOpen + 1), { open: brokenOpen, close: -1, matched: false, unmatched: brokenOpen });
});

check('括号配对忽略注释、字符串与字符字面量里的括号', () => {
  const source = '// ( [ {\nstring s = "({[)";\nchar c = \'(\';\n/* } ) ] */\nint f(){\n  return (1);\n}';
  // 字符串/字符/注释里的括号都不算；f() 的 ( 与 ) 正常配对。
  const paren = source.indexOf('f()') + 1;
  assert.deepEqual(hl.findMatchingBracket(source, paren + 1), { open: paren, close: paren + 1, matched: true });
  // 注释里的 ( 不产生配对。
  assert.equal(hl.findMatchingBracket(source, 4), null);
  const brace = source.lastIndexOf('{');
  const end = source.lastIndexOf('}');
  assert.deepEqual(hl.findMatchingBracket(source, brace + 1), { open: brace, close: end, matched: true });
});

check('高亮标记只包住匹配括号字符本身', () => {
  const source = 'int f(){\n  return 1;\n}';
  const open = source.indexOf('{'), close = source.lastIndexOf('}');
  const html = hl.renderLines(source, 1, 3, { open, close, matched: true });
  assert(html.includes('<span class="hc-match">{</span>'));
  assert(html.includes('<span class="hc-match">}</span>'));
  assert.equal((html.match(/hc-match/g) || []).length, 2);
});

check('注释/字符串/预处理行内不自动补全', () => {
  const source = 'int ret;\n// ret\nstring s = "ret";\n#define RET 1\n';
  assert.equal(hl.isCodePosition(source, source.indexOf('int ret') + 3), true);
  assert.equal(hl.isCodePosition(source, source.indexOf('// ret') + 3), false);
  assert.equal(hl.isCodePosition(source, source.indexOf('"ret"') + 2), false);
  assert.equal(hl.isCodePosition(source, source.indexOf('#define') + 3), false);
});

check('补全候选：前缀匹配、片段优先、去重与上限', () => {
  const labels = cc.CANDIDATES.map(c => c.label);
  assert.equal(new Set(labels).size, labels.length);
  const fo = cc.collectCandidates('fo');
  assert.equal(fo[0].label, 'for');
  assert.equal(fo[0].kind, 'snippet');
  assert(fo.some(c => c.label === 'forj'));
  assert(cc.collectCandidates('ret').some(c => c.label === 'return'));
  assert(cc.collectCandidates('vec').some(c => c.label === 'vector'));
  assert.equal(cc.collectCandidates('zzzz').length, 0);
  assert.equal(cc.collectCandidates('for', { inCode: false }).length, 0);
  assert.equal(cc.collectCandidates('', { manual: false }).length, 0);
  assert(cc.collectCandidates('', { manual: true }).length > 0);
  assert(cc.collectCandidates('', { manual: true, limit: 3 }).length === 3);
});

check('补全范围与片段插入：for 片段光标落在循环体缩进处', () => {
  const text = 'int main(){\n    fo';
  const range = cc.identifierRange(text, text.length);
  assert.deepEqual(range, { start: text.length - 2, end: text.length, prefix: 'fo' });
  const item = cc.collectCandidates(range.prefix)[0];
  const result = cc.applyCompletion(text, range.start, range.end, item);
  assert.equal(result.text, 'int main(){\n    for (int i = 0; i < n; ++i) {\n    \n}');
  assert.equal(result.text.slice(result.caret - 4, result.caret), '    ');
  assert.equal(result.text.slice(result.caret), '\n}');
  assert.equal(result.text.length, text.length - 2 + item.insertText.length);
});

check('标识符范围支持下划线/数字，不会把中文或符号吞进前缀', () => {
  assert.deepEqual(cc.identifierRange('int _a1', 7), { start: 4, end: 7, prefix: '_a1' });
  assert.deepEqual(cc.identifierRange('int 中文', 6), { start: 6, end: 6, prefix: '' });
  assert.deepEqual(cc.identifierRange('a + ', 4), { start: 4, end: 4, prefix: '' });
  assert.deepEqual(cc.identifierRange('', 0), { start: 0, end: 0, prefix: '' });
});

if (process.exitCode) {
  console.error('编辑器智能：有失败项 ✗');
} else {
  console.log('编辑器智能：' + passed + ' 项全部通过 ✓');
}
