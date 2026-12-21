(() => {
  'use strict';

  // 只去除每行末尾的空格和制表符，长空格后若还有字符，也只扫描一次。
  function outputLine(text, start) {
    const newline = text.indexOf('\n', start);
    let end = newline < 0 ? text.length : newline;
    if (newline >= 0 && end > start && text[end - 1] === '\r') end--;
    while (end > start && (text[end - 1] === ' ' || text[end - 1] === '\t')) end--;
    return {content:text.slice(start, end), next:newline < 0 ? text.length : newline + 1};
  }

  function mismatchWindow(actual, expected, line) {
    let at = 0, column = 1, start = 0;
    // 按 Unicode 码点计列，避免截断中文扩展字符或 emoji 的代理对。
    while (at < actual.length && actual.codePointAt(at) === expected.codePointAt(at)) {
      at += actual.codePointAt(at) > 0xffff ? 2 : 1;
      if (column > 32) start += actual.codePointAt(start) > 0xffff ? 2 : 1;
      column++;
    }
    const preview = text => text.slice(start, at + 64).replace(/[\uD800-\uDBFF]$/, '');
    return {
      line, column, start:Math.max(1,column - 32),
      expected:preview(expected), got:preview(actual)
    };
  }

  function outputMismatch(actual, expected) {
    if (actual === expected) return null;
    let a = 0, b = 0, line = 1;
    // 先到达末尾的一侧继续提供空行，容忍文末空行，同时保留中间的空行。
    while (a < actual.length || b < expected.length) {
      const left = outputLine(actual, a), right = outputLine(expected, b);
      if (left.content !== right.content) return mismatchWindow(left.content, right.content, line);
      a = left.next;
      b = right.next;
      line++;
    }
    return null;
  }

  const api = { outputMismatch };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJOutput = api;
})();
