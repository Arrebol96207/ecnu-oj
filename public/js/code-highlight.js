(() => {
  'use strict';

  // C++17 考点常用词：只用于着色/补全的静态词表，不参与判题。
  const KEYWORDS = new Set([
    'alignas', 'alignof', 'auto', 'bool', 'break', 'case', 'catch', 'class', 'const', 'constexpr',
    'const_cast', 'continue', 'decltype', 'default', 'delete', 'do', 'double', 'dynamic_cast', 'else',
    'enum', 'explicit', 'export', 'extern', 'false', 'float', 'for', 'friend', 'goto', 'if', 'inline',
    'int', 'long', 'mutable', 'namespace', 'new', 'noexcept', 'nullptr', 'operator', 'private',
    'protected', 'public', 'register', 'reinterpret_cast', 'return', 'short', 'signed', 'sizeof',
    'static', 'static_cast', 'struct', 'switch', 'template', 'this', 'thread_local', 'throw', 'true',
    'try', 'typedef', 'typename', 'union', 'unsigned', 'using', 'virtual', 'void', 'volatile', 'while'
  ]);
  const TYPES = new Set([
    'array', 'bitset', 'char', 'char16_t', 'char32_t', 'deque', 'int32_t', 'int64_t', 'll', 'map',
    'multimap', 'multiset', 'pair', 'priority_queue', 'queue', 'set', 'size_t', 'stack', 'std',
    'string', 'tuple', 'uint32_t', 'uint64_t', 'ull', 'unordered_map', 'unordered_set', 'vector',
    'wchar_t'
  ]);
  const TOKEN_CLASS = {
    comment: 'hc-c', string: 'hc-s', char: 'hc-s', pp: 'hc-p', number: 'hc-n', keyword: 'hc-k', type: 'hc-t'
  };
  const NON_CODE = new Set(['comment', 'string', 'char', 'pp']);

  function escapeHtml(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function tokenize(text) {
    const source = String(text == null ? '' : text);
    const starts = [0];
    for (let i = source.indexOf('\n'); i !== -1; i = source.indexOf('\n', i + 1)) starts.push(i + 1);
    const tokens = [];
    // 顺序很重要：注释、原始字符串、普通字符串/字符、预处理指令、数字、标识符。
    // 每个 token 保留原始 UTF-16 偏移，渲染时只切片并转义，不重建文本。
    // 注意：带 m 标志时 $ 只匹配行尾；块注释/原始字符串要一直吃到文件末尾，用 (?![\s\S]) 表示真正的结尾。
    const re = /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S])))|(?<raw>R"(?<delim>[^()\s\\]{0,16})\([\s\S]*?(?:\)\k<delim>"|(?![\s\S])))|(?<string>"(?:\\[\s\S]|[^"\\\n])*(?:"|$))|(?<char>'(?:\\[\s\S]|[^'\\\n])*(?:'|$))|(?<pp>^[ \t]*#[ \t]*\w+[^\n]*)|(?<number>\b(?:0[xX][0-9a-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)[uUlLfF]*\b)|(?<ident>\b[A-Za-z_]\w*\b)/gm;
    let match;
    while ((match = re.exec(source))) {
      if (!match[0]) { re.lastIndex++; continue; }
      const g = match.groups || {};
      let type = null;
      if (g.comment) type = 'comment';
      else if (g.raw) type = 'string';
      else if (g.string) type = 'string';
      else if (g.char) type = 'char';
      else if (g.pp) type = 'pp';
      else if (g.number) type = 'number';
      else if (g.ident) {
        if (KEYWORDS.has(g.ident)) type = 'keyword';
        else if (TYPES.has(g.ident)) type = 'type';
      }
      if (type) tokens.push({ type, start: match.index, end: match.index + match[0].length });
    }
    return { tokens, starts, length: starts.length };
  }

  function tokenAt(info, offset) {
    if (!info || offset < 0) return null;
    const tokens = info.tokens;
    let lo = 0, hi = tokens.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const token = tokens[mid];
      if (offset < token.start) hi = mid - 1;
      else if (offset >= token.end) lo = mid + 1;
      else return token;
    }
    return null;
  }

  function isCodeAt(text, info, offset) {
    // 光标贴着注释/字符串尾部时，继续输入的字符仍属于该 token，因此同时看 offset 与 offset-1。
    for (const pos of [offset, offset - 1]) {
      const token = tokenAt(info, pos);
      if (token && NON_CODE.has(token.type)) return false;
    }
    return true;
  }

  function bracketAt(text, info, pos) {
    if (pos < 0 || pos >= text.length) return '';
    const ch = text[pos];
    if (!'()[]{}'.includes(ch)) return '';
    const token = tokenAt(info, pos);
    if (token && NON_CODE.has(token.type)) return '';
    return ch;
  }

  function matchWithInfo(text, info, caret) {
    const source = String(text == null ? '' : text);
    if (!info) info = tokenize(source);
    for (const pos of [caret - 1, caret]) {
      const ch = bracketAt(source, info, pos);
      if (!ch) continue;
      if ('([{'.includes(ch)) {
        const close = { '(': ')', '[': ']', '{': '}' }[ch];
        let depth = 0;
        for (let i = pos; i < source.length; i++) {
          const c = bracketAt(source, info, i);
          if (c === ch) depth++;
          else if (c === close && --depth === 0) return { open: pos, close: i, matched: true };
        }
        return { open: pos, close: -1, matched: false, unmatched: pos };
      }
      const open = { ')': '(', ']': '[', '}': '{' }[ch];
      let depth = 0;
      for (let i = pos; i >= 0; i--) {
        const c = bracketAt(source, info, i);
        if (c === ch) depth++;
        else if (c === open && --depth === 0) return { open: i, close: pos, matched: true };
      }
      return { open: -1, close: pos, matched: false, unmatched: pos };
    }
    return null;
  }

  function renderRange(text, info, startLine, endLine, marks) {
    if (!info || !info.length) return '';
    const first = Math.max(1, Math.min(info.length, Number(startLine) || 1));
    const last = Math.max(first, Math.min(info.length, Number(endLine) || first));
    const startOffset = info.starts[first - 1];
    const endOffset = last < info.starts.length ? info.starts[last] - 1 : text.length;
    if (endOffset <= startOffset) return '';
    const marked = new Map();
    if (marks && marks.matched) {
      if (Number.isInteger(marks.open) && marks.open >= startOffset && marks.open < endOffset) marked.set(marks.open, 'hc-match');
      if (Number.isInteger(marks.close) && marks.close >= startOffset && marks.close < endOffset) marked.set(marks.close, 'hc-match');
    }
    if (marks && !marks.matched && Number.isInteger(marks.unmatched) && marks.unmatched >= startOffset && marks.unmatched < endOffset) marked.set(marks.unmatched, 'hc-unmatched');
    let out = '';
    function wrap(a, b, cls) {
      if (b <= a) return '';
      const body = escapeHtml(text.slice(a, b));
      return cls ? '<span class="' + cls + '">' + body + '</span>' : body;
    }
    function emit(a, b, cls) {
      if (b <= a) return;
      if (!marked.size) { out += wrap(a, b, cls); return; }
      let pos = a;
      while (pos < b) {
        let next = -1;
        for (const mark of marked.keys()) if (mark >= pos && mark < b && (next < 0 || mark < next)) next = mark;
        if (next < 0) { out += wrap(pos, b, cls); break; }
        if (next > pos) out += wrap(pos, next, cls);
        const markClass = marked.get(next);
        out += '<span class="' + (cls ? cls + ' ' : '') + markClass + '">' + escapeHtml(text[next]) + '</span>';
        pos = next + 1;
      }
    }
    const tokens = info.tokens;
    let lo = 0, hi = tokens.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (tokens[mid].end <= startOffset) lo = mid + 1;
      else hi = mid;
    }
    let cursor = startOffset;
    for (let i = lo; i < tokens.length && tokens[i].start < endOffset; i++) {
      const token = tokens[i];
      const a = Math.max(token.start, startOffset), b = Math.min(token.end, endOffset);
      if (a > cursor) emit(cursor, a, null);
      if (b > a) emit(a, b, TOKEN_CLASS[token.type] || null);
      if (b > cursor) cursor = b;
    }
    if (cursor < endOffset) emit(cursor, endOffset, null);
    return out;
  }

  function renderLines(text, startLine, endLine, marks) {
    const source = String(text == null ? '' : text);
    return renderRange(source, tokenize(source), startLine, endLine, marks);
  }

  function isCodePosition(text, offset) {
    const source = String(text == null ? '' : text);
    return isCodeAt(source, tokenize(source), offset);
  }

  function findMatchingBracket(text, caret) {
    const source = String(text == null ? '' : text);
    return matchWithInfo(source, tokenize(source), caret);
  }

  // UI 用缓存渲染器：文本变化才重新 tokenize；滚动时只渲染可视区行。
  function createRenderer() {
    let text = null, info = null;
    function setText(next) {
      const value = String(next == null ? '' : next);
      if (value !== text) { text = value; info = tokenize(value); }
    }
    return {
      setText,
      lineCount: () => info ? info.length : 0,
      render: (startLine, endLine, marks) => info ? renderRange(text, info, startLine, endLine, marks) : '',
      isCodePosition: offset => info ? isCodeAt(text, info, offset) : true,
      findMatchingBracket: offset => info ? matchWithInfo(text, info, offset) : null
    };
  }

  const api = { tokenize, renderLines, findMatchingBracket, isCodePosition, createRenderer };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJCodeHighlight = api;
})();
