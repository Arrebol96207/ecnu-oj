(() => {
  'use strict';

  // 轻量、离线的 C++17 补全候选：只收录机考常用关键字/类型/函数与少量模板片段。
  // 片段用 | 标记补全后的光标位置，applyCompletion 会把它去掉并换算为偏移。
  const CANDIDATES = [];
  function add(label, kind, detail, insertText, caretOffset) {
    CANDIDATES.push({ label, kind, detail, insertText: insertText == null ? label : insertText,
      caretOffset: Number.isInteger(caretOffset) ? caretOffset : (insertText == null ? label.length : insertText.length) });
  }
  function snippet(label, detail, marked) {
    const caret = marked.indexOf('|');
    const insertText = marked.replace('|', '');
    add(label, 'snippet', detail, insertText, caret < 0 ? insertText.length : caret);
  }

  snippet('for', 'for 循环片段', 'for (int i = 0; i < n; ++i) {\n    |\n}');
  snippet('forj', 'for 循环（j）', 'for (int j = 0; j < m; ++j) {\n    |\n}');
  snippet('whilecin', 'while (cin >> n)', 'while (cin >> n) {\n    |\n}');
  snippet('vec', 'vector<int> a(n)', 'vector<int> a(n);');
  snippet('sorta', 'sort(a.begin(), a.end())', 'sort(a.begin(), a.end());');
  snippet('memset0', '数组清零', 'memset(a, 0, sizeof(a));');
  snippet('inf', 'int INF = 0x3f3f3f3f', 'const int INF = 0x3f3f3f3f;');
  snippet('fastio', '关闭同步流', 'ios::sync_with_stdio(false);\ncin.tie(nullptr);');

  const KEYWORDS = ['auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const', 'constexpr',
    'continue', 'default', 'delete', 'do', 'double', 'else', 'enum', 'explicit', 'extern', 'false', 'float',
    'friend', 'goto', 'if', 'inline', 'int', 'long', 'mutable', 'namespace', 'new', 'noexcept', 'nullptr',
    'operator', 'private', 'protected', 'public', 'return', 'short', 'signed', 'sizeof', 'static', 'struct',
    'switch', 'template', 'this', 'throw', 'true', 'try', 'typedef', 'typename', 'union', 'unsigned', 'using',
    'virtual', 'void', 'volatile', 'while'];
  for (const word of KEYWORDS) add(word, 'keyword', '关键字');

  const TYPES = ['array', 'bitset', 'deque', 'int32_t', 'int64_t', 'll', 'map', 'multimap', 'multiset', 'pair',
    'priority_queue', 'queue', 'set', 'size_t', 'stack', 'std', 'string', 'tuple', 'uint32_t', 'uint64_t', 'ull',
    'unordered_map', 'unordered_set', 'vector'];
  for (const word of TYPES) add(word, 'type', '类型 / STL');

  const FUNCTIONS = [
    ['accumulate', '求和'], ['abs', '绝对值'], ['cin', '标准输入'], ['cout', '标准输出'], ['endl', '换行并刷新'],
    ['fill', '区间填充'], ['gcd', '最大公约数'], ['ios', 'iostream 命名空间'], ['lcm', '最小公倍数'],
    ['lower_bound', '第一个 ≥ x 的位置'], ['max', '最大值'], ['memset', '按字节填充'], ['min', '最小值'],
    ['printf', '格式化输出'], ['push_back', '尾部插入'], ['reverse', '反转区间'], ['scanf', '格式化输入'],
    ['sort', '排序区间'], ['swap', '交换两个值'], ['sync_with_stdio', '关闭 C/C++ 同步'], ['unique', '去重（需先排序）'],
    ['upper_bound', '第一个 > x 的位置']
  ];
  for (const [word, detail] of FUNCTIONS) add(word, 'function', detail);

  const KIND_ORDER = { snippet: 0, function: 1, type: 2, keyword: 3 };

  function collectCandidates(prefix, options) {
    const opts = options || {};
    if (opts.inCode === false) return [];
    const raw = String(prefix == null ? '' : prefix);
    const p = raw.toLowerCase();
    if (!p && !opts.manual) return [];
    const list = CANDIDATES.filter(item => !p || item.label.toLowerCase().startsWith(p));
    list.sort((a, b) => {
      if (!p) return (KIND_ORDER[a.kind] - KIND_ORDER[b.kind]) || a.label.localeCompare(b.label);
      const exact = Number(b.label.toLowerCase() === p) - Number(a.label.toLowerCase() === p);
      if (exact) return exact;
      const len = a.label.length - b.label.length;
      if (len) return len;
      return (KIND_ORDER[a.kind] - KIND_ORDER[b.kind]) || a.label.localeCompare(b.label);
    });
    const limit = Math.max(1, Math.min(30, Number(opts.limit) || 10));
    return list.slice(0, limit);
  }

  function identifierRange(text, caret) {
    const source = String(text == null ? '' : text);
    const pos = Math.max(0, Math.min(source.length, Number(caret) || 0));
    const m = /([A-Za-z_][A-Za-z0-9_]*)$/.exec(source.slice(0, pos));
    if (!m) return { start: pos, end: pos, prefix: '' };
    return { start: pos - m[1].length, end: pos, prefix: m[1] };
  }

  function applyCompletion(text, start, end, item) {
    const source = String(text == null ? '' : text);
    const insertText = item && item.insertText != null ? item.insertText : (item && item.label) || '';
    const caretOffset = item && Number.isInteger(item.caretOffset) ? item.caretOffset : insertText.length;
    return {
      text: source.slice(0, start) + insertText + source.slice(end),
      caret: start + caretOffset,
      from: start,
      to: end,
      insertText,
      caretOffset
    };
  }

  const api = { CANDIDATES, collectCandidates, identifierRange, applyCompletion };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJCodeComplete = api;
})();
