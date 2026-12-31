(() => {
  'use strict';

  // 轻量、离线的 C++17 补全候选：只收录机考常用关键字/类型/函数与少量模板片段。
  // 片段用 | 标记补全后的光标位置，applyCompletion 会把它去掉并换算为偏移。
  const CANDIDATES = [];
  function add(label, kind, detail, insertText, caretOffset) {
    CANDIDATES.push({ label, kind, detail, insertText: insertText == null ? label : insertText,
      caretOffset: Number.isInteger(caretOffset) ? caretOffset : (insertText == null ? label.length : insertText.length),
      order: CANDIDATES.length });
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
  snippet('main', '完整 main() 骨架', 'int main(){\n    |\n    return 0;\n}');
  snippet('vector2d', '二维 vector', 'vector<vector<int>> a(n, vector<int>(m));');
  snippet('pq', '大根堆 priority_queue', 'priority_queue<int> pq;');
  snippet('pqmin', '小根堆 priority_queue', 'priority_queue<int, vector<int>, greater<int>> pq;');
  snippet('pii', 'pair<int, int>', 'pair<int, int>');
  snippet('mp', 'map<int, int>', 'map<int, int> mp;');
  snippet('umap', 'unordered_map<int, int>', 'unordered_map<int, int> mp;');
  snippet('uset', 'unordered_set<int>', 'unordered_set<int> st;');
  snippet('setprec', '定点输出 6 位小数', 'cout << fixed << setprecision(6);');
  snippet('reversea', '反转整个数组', 'reverse(a.begin(), a.end());');
  snippet('sortdesc', '降序排序', 'sort(a.rbegin(), a.rend());');
  snippet('nextperm', '下一个排列', 'next_permutation(a.begin(), a.end());');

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
    ['upper_bound', '第一个 > x 的位置'], ['back', '尾元素'], ['begin', '起始迭代器'], ['binary_search', '二分查找（需先排序）'],
    ['clear', '清空容器'], ['count', '计数'], ['emplace_back', '尾部原地构造'], ['empty', '是否为空'],
    ['end', '结束迭代器'], ['erase', '删除元素'], ['find', '查找元素'], ['fixed', '定点输出'],
    ['front', '首元素'], ['greater', 'greater 比较器'], ['insert', '插入元素'], ['less', 'less 比较器'],
    ['make_pair', '构造 pair'], ['next_permutation', '下一个排列'], ['pop', '弹出栈顶 / 队首'], ['pop_back', '删除尾部'],
    ['push', '压入栈 / 队'], ['resize', '调整大小'], ['setprecision', '设置输出精度'], ['top', '栈顶 / 堆顶']
  ];
  for (const [word, detail] of FUNCTIONS) add(word, 'function', detail);

  const KIND_ORDER = { snippet: 0, variable: 1, member: 1, function: 2, type: 3, keyword: 4 };
  const MEMBER_WORDS = [
    ['size', '元素个数'], ['push_back', '尾部插入'], ['pop_back', '删除尾部'], ['begin', '起始迭代器'],
    ['end', '结束迭代器'], ['empty', '是否为空'], ['front', '首元素'], ['back', '尾元素'],
    ['top', '栈顶 / 堆顶'], ['first', 'pair 第一个值'], ['second', 'pair 第二个值'], ['clear', '清空容器'],
    ['erase', '删除元素'], ['insert', '插入元素'], ['find', '查找元素'], ['count', '计数'],
    ['emplace_back', '尾部原地构造'], ['push', '压入栈 / 队'], ['pop', '弹出栈顶 / 队首'], ['resize', '调整大小'],
    ['assign', '重新赋值'], ['swap', '交换内容'], ['rbegin', '反向起始迭代器'], ['rend', '反向结束迭代器'],
    ['substr', '截取子串'], ['length', '字符串长度']
  ];
  const MEMBERS = MEMBER_WORDS.map(([label, detail], order) => ({
    label, kind: 'member', detail, insertText: label, caretOffset: label.length, order
  }));

  const CONTROL_WORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'else', 'do', 'return', 'sizeof',
    'new', 'delete', 'throw', 'try', 'case', 'default', 'break', 'continue', 'goto', 'using', 'typedef',
    'template', 'namespace', 'struct', 'class', 'enum', 'public', 'private', 'protected', 'operator', 'friend',
    'virtual', 'explicit', 'inline', 'extern', 'noexcept', 'decltype', 'static_assert', 'typeid', 'alignas', 'alignof']);
  const NOT_TYPE = new Set(CONTROL_WORDS);
  const RESERVED_WORDS = new Set([...KEYWORDS, ...TYPES, ...CONTROL_WORDS]);

  function makeSignature(name, rows) {
    return { name, params: rows.map(([label, detail, optional, variadic]) => ({
      name: label, detail, optional: !!optional, variadic: !!variadic
    })) };
  }
  const SIGNATURES = new Map([
    ['sort', makeSignature('sort', [['first', '起始迭代器'], ['last', '结束迭代器'], ['comp', '比较函数（可选）', true]])],
    ['lower_bound', makeSignature('lower_bound', [['first', '起始迭代器'], ['last', '结束迭代器'], ['value', '查找值']])],
    ['upper_bound', makeSignature('upper_bound', [['first', '起始迭代器'], ['last', '结束迭代器'], ['value', '查找值']])],
    ['binary_search', makeSignature('binary_search', [['first', '起始迭代器'], ['last', '结束迭代器'], ['value', '查找值']])],
    ['find', makeSignature('find', [['first', '起始迭代器'], ['last', '结束迭代器'], ['value', '查找值']])],
    ['count', makeSignature('count', [['first', '起始迭代器'], ['last', '结束迭代器'], ['value', '计数目标']])],
    ['reverse', makeSignature('reverse', [['first', '起始迭代器'], ['last', '结束迭代器']])],
    ['unique', makeSignature('unique', [['first', '起始迭代器'], ['last', '结束迭代器']])],
    ['next_permutation', makeSignature('next_permutation', [['first', '起始迭代器'], ['last', '结束迭代器']])],
    ['accumulate', makeSignature('accumulate', [['first', '起始迭代器'], ['last', '结束迭代器'], ['init', '初始值']])],
    ['max', makeSignature('max', [['a', '第一个值'], ['b', '第二个值']])],
    ['min', makeSignature('min', [['a', '第一个值'], ['b', '第二个值']])],
    ['swap', makeSignature('swap', [['a', '第一个变量'], ['b', '第二个变量']])],
    ['memset', makeSignature('memset', [['ptr', '目标地址'], ['value', '填充字节'], ['size', '字节数']])],
    ['setprecision', makeSignature('setprecision', [['n', '小数位数']])],
    ['make_pair', makeSignature('make_pair', [['first', '第一个值'], ['second', '第二个值']])],
    ['printf', makeSignature('printf', [['format', '格式字符串'], ['...', '可变参数', false, true]])],
    ['scanf', makeSignature('scanf', [['format', '格式字符串'], ['...', '可变参数', false, true]])],
    ['push_back', makeSignature('push_back', [['value', '要插入的值']])],
    ['emplace_back', makeSignature('emplace_back', [['args', '构造参数', false, true]])],
    ['pop_back', makeSignature('pop_back', [])],
    ['resize', makeSignature('resize', [['count', '新大小'], ['value', '填充值（可选）', true]])],
    ['substr', makeSignature('substr', [['pos', '起始位置'], ['len', '长度（可选）', true]])],
    ['erase', makeSignature('erase', [['pos', '起始位置'], ['len', '删除长度（可选）', true]])],
    ['insert', makeSignature('insert', [['pos', '插入位置'], ['value', '插入值']])]
  ]);

  const IGNORED_SOURCE = /R"([^()\s\\]{0,16})\([\s\S]*?(?:\)\1"|$)|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\n])*(?:"|(?=\n)|$)|'(?:\\[\s\S]|[^'\\\n])*(?:'|(?=\n)|$)|^[ \t]*#[^\n]*/gm;
  function sanitizeCode(text) {
    return String(text == null ? '' : text).replace(IGNORED_SOURCE, token => token.replace(/[^\n]/g, ' '));
  }
  function lineLookup(text) {
    const starts = [0];
    for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
    return offset => {
      const pos = Math.max(0, Math.min(text.length, Number(offset) || 0));
      let lo = 0, hi = starts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >>> 1;
        if (starts[mid] <= pos) lo = mid; else hi = mid - 1;
      }
      return lo + 1;
    };
  }
  function splitTopLevel(text) {
    const parts = [];
    let start = 0, depth = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if ('([{<'.includes(ch)) depth++;
      else if (')]}>'.includes(ch)) depth = Math.max(0, depth - 1);
      else if (ch === ',' && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
    }
    parts.push(text.slice(start));
    return parts;
  }
  function parseParams(paramText) {
    const text = String(paramText == null ? '' : paramText);
    if (!text.trim() || text.trim() === 'void') return [];
    return splitTopLevel(text).map((part, index) => {
      const raw = part.trim();
      if (!raw) return null;
      const optional = /=/.test(raw);
      const head = raw.replace(/=.*$/, '').trim();
      const nameMatch = /([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*$/.exec(head);
      const name = nameMatch ? nameMatch[1] : '';
      const type = nameMatch ? head.slice(0, nameMatch.index).trim() : head;
      if (!name || RESERVED_WORDS.has(name)) return { name: '参数' + (index + 1), detail: head || '参数', optional };
      return { name, detail: type || '参数', optional };
    }).filter(Boolean);
  }
  function collectFunctions(text) {
    const source = String(text == null ? '' : text);
    const code = sanitizeCode(source);
    const lineAt = lineLookup(code);
    const map = new Map();
    const re = /\b([A-Za-z_]\w*)\s*\(([^()]*)\)\s*\{/g;
    let match;
    while ((match = re.exec(code))) {
      const name = match[1];
      if (RESERVED_WORDS.has(name)) continue;
      const open = match.index + match[0].indexOf('(');
      const paramsStart = open + 1;
      const paramsEnd = paramsStart + match[2].length;
      if (!map.has(name)) map.set(name, { name, params: parseParams(match[2]), line: lineAt(match.index),
        paramsStart, paramsEnd, offset: match.index, local: true });
    }
    return map;
  }

  function addCommaDeclarators(code, start, type, ranges, addSymbol) {
    let pos = start, depth = 0;
    while (pos < code.length) {
      const ch = code[pos];
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') { if (depth === 0) break; depth--; }
      else if (ch === ';' && depth === 0) break;
      else if (ch === ',' && depth === 0) {
        let p = pos + 1;
        while (p < code.length && /\s/.test(code[p])) p++;
        while (p < code.length && (code[p] === '*' || code[p] === '&')) p++;
        while (p < code.length && /[ \t]/.test(code[p])) p++;
        const nameMatch = /^[A-Za-z_]\w*/.exec(code.slice(p));
        if (nameMatch && !RESERVED_WORDS.has(nameMatch[0])) {
          const after = code.slice(p + nameMatch[0].length).match(/^\s*(.)/);
          const next = after ? after[1] : '';
          if ('=,;[()'.includes(next)) {
            const inParams = ranges.some(fn => p > fn.paramsStart && p < fn.paramsEnd);
            addSymbol(nameMatch[0], 'variable', (inParams ? '参数 · ' : '变量 · ') + type, p);
          }
        }
        pos = p + (nameMatch ? nameMatch[0].length : 0);
        continue;
      }
      pos++;
    }
  }

  function collectSymbols(text) {
    const raw = String(text == null ? '' : text);
    const code = sanitizeCode(raw);
    const lineAt = lineLookup(code);
    const functions = collectFunctions(code);
    const ranges = [...functions.values()];
    const symbols = new Map();
    const addSymbol = (label, kind, detail, offset) => {
      if (!label || symbols.has(label)) return;
      symbols.set(label, { label, kind, detail, insertText: label, caretOffset: label.length,
        order: symbols.size, local: true, line: lineAt(offset), offset });
    };
    for (const match of raw.matchAll(/^[ \t]*#[ \t]*define[ \t]+([A-Za-z_]\w*)/gm)) {
      addSymbol(match[1], 'variable', '宏', match.index + match[0].lastIndexOf(match[1]));
    }
    for (const match of code.matchAll(/\b(?:struct|class|enum)\s+([A-Za-z_]\w*)/g)) {
      addSymbol(match[1], 'type', '自定义类型', match.index + match[0].lastIndexOf(match[1]));
    }
    for (const match of code.matchAll(/\busing\s+([A-Za-z_]\w*)\s*=/g)) {
      addSymbol(match[1], 'type', '类型别名', match.index + match[0].lastIndexOf(match[1]));
    }
    for (const fn of functions.values()) addSymbol(fn.name, 'function', '当前代码函数', fn.offset);
    const typeSource = '(?:(?:const|constexpr|static|volatile|mutable|unsigned|signed|long|short|register|thread_local)\\s+)*(?:[A-Za-z_]\\w*(?:::\\w+)*(?:\\s*<[^;{}()\\n]*>)?)';
    const declRe = new RegExp('(?:^|[;{}()\\n,])[ \\t]*(' + typeSource + ')(?:[ \\t]*[*&]+[ \\t]*|[ \\t]+|(?<=>))([A-Za-z_]\\w*)[ \\t]*(?=[=,;:\\[\\](){])', 'gm');
    let match;
    while ((match = declRe.exec(code))) {
      const type = match[1].trim();
      const firstWord = type.split(/\s+/)[0];
      if (NOT_TYPE.has(firstWord)) continue;
      const name = match[2];
      if (RESERVED_WORDS.has(name)) continue;
      const nameStart = match.index + match[0].lastIndexOf(name);
      const inParams = ranges.some(fn => nameStart > fn.paramsStart && nameStart < fn.paramsEnd);
      addSymbol(name, functions.has(name) ? 'function' : 'variable',
        (inParams ? '参数 · ' : functions.has(name) ? '函数 · ' : '变量 · ') + type, nameStart);
      if (!functions.has(name)) addCommaDeclarators(code, nameStart + name.length, type, ranges, addSymbol);
    }
    return [...symbols.values()];
  }

  function parameterContext(text, caret, functions) {
    const source = String(text == null ? '' : text);
    const code = sanitizeCode(source);
    const pos = Math.max(0, Math.min(source.length, Number(caret) || 0));
    const localFunctions = functions || collectFunctions(source);
    const stack = [];
    for (let i = 0; i < pos; i++) {
      if (code[i] === '(') stack.push(i);
      else if (code[i] === ')' && stack.length) stack.pop();
    }
    while (stack.length) {
      const open = stack.pop();
      const nameMatch = /([A-Za-z_]\w*)\s*$/.exec(code.slice(0, open));
      if (!nameMatch) continue;
      const name = nameMatch[1];
      if (CONTROL_WORDS.has(name)) continue;
      const signature = (localFunctions && (typeof localFunctions.get === 'function' ? localFunctions.get(name) : localFunctions[name])) || SIGNATURES.get(name);
      if (!signature || !signature.params || !signature.params.length) continue;
      let depth = 0, index = 0;
      for (let i = open + 1; i < pos; i++) {
        const ch = code[i];
        if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') { if (depth === 0) break; depth--; }
        else if (ch === ',' && depth === 0) index++;
      }
      const params = signature.params;
      const last = params[params.length - 1];
      const variadic = !!last.variadic;
      const overflow = index >= params.length && !variadic;
      const active = variadic && index >= params.length ? params.length - 1 : Math.min(index, params.length - 1);
      return { name, openIndex: open, index, active, overflow, variadic, params, line: signature.line || 0 };
    }
    return null;
  }

  function identifierAt(text, offset) {
    const code = sanitizeCode(text);
    let pos = Math.max(0, Math.min(code.length, Number(offset) || 0));
    if (pos === code.length || !/[A-Za-z0-9_]/.test(code[pos])) pos--;
    if (pos < 0 || !/[A-Za-z0-9_]/.test(code[pos])) return null;
    let start = pos, end = pos + 1;
    while (start > 0 && /[A-Za-z0-9_]/.test(code[start - 1])) start--;
    while (end < code.length && /[A-Za-z0-9_]/.test(code[end])) end++;
    if (!/^[A-Za-z_]/.test(code.slice(start, end))) return null;
    return { start, end, label: code.slice(start, end) };
  }

  function definitionAt(text, offset) {
    const identifier = identifierAt(text, offset);
    if (!identifier) return null;
    const matches = collectSymbols(text).filter(item => item.label === identifier.label && Number.isInteger(item.offset));
    if (!matches.length) return null;
    const definition = matches.find(item => item.offset !== identifier.start) || matches[0];
    return { label: identifier.label, start: identifier.start, end: identifier.end, definition };
  }

  function collectCandidates(prefix, options) {
    const opts = options || {};
    if (opts.inCode === false) return [];
    const raw = String(prefix == null ? '' : prefix);
    const p = raw.toLowerCase();
    if (!p && !opts.manual && !opts.member) return [];
    const symbols = !opts.member && Array.isArray(opts.symbols) ? opts.symbols : [];
    let pool = opts.member ? MEMBERS : CANDIDATES;
    if (symbols.length) {
      const seen = new Set();
      pool = [];
      for (const item of [...symbols, ...CANDIDATES]) {
        if (!item || !item.label || seen.has(item.label)) continue;
        seen.add(item.label);
        pool.push(item);
      }
    }
    const allowContains = p.length >= 3;
    const list = pool.filter(item => {
      if (!p) return true;
      const label = item.label.toLowerCase();
      return label.startsWith(p) || (allowContains && label.includes(p));
    });
    list.sort((a, b) => {
      if (!p) return opts.member ? (a.order - b.order)
        : ((KIND_ORDER[a.kind] - KIND_ORDER[b.kind]) || a.label.localeCompare(b.label));
      const exact = Number(b.label.toLowerCase() === p) - Number(a.label.toLowerCase() === p);
      if (exact) return exact;
      const starts = Number(b.label.toLowerCase().startsWith(p)) - Number(a.label.toLowerCase().startsWith(p));
      if (starts) return starts;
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

  function memberAccess(text, offset) {
    const source = String(text == null ? '' : text);
    const pos = Math.max(0, Math.min(source.length, Number(offset) || 0));
    if (source.slice(Math.max(0, pos - 2), pos) === '->') return '->';
    if (source[pos - 1] === '.') return '.';
    return '';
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

  const api = { CANDIDATES, MEMBERS, SIGNATURES, collectCandidates, collectFunctions, collectSymbols,
    parameterContext, identifierAt, definitionAt, identifierRange, memberAccess, applyCompletion };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJCodeComplete = api;
})();
