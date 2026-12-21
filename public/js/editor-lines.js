(() => {
  'use strict';

  // textarea 里的换行统一为 LF，定位和选区都按 UTF-16 偏移量计算。
  function indexLines(text) {
    const starts = [0];
    for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) {
      starts.push(i + 1);
    }
    function position(offset) {
      let lo = 0, hi = starts.length;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >>> 1;
        if (starts[mid] <= offset) lo = mid;
        else hi = mid;
      }
      return {line:lo + 1, column:offset - starts[lo] + 1};
    }
    function range(line) {
      if (!Number.isInteger(line) || line < 1 || line > starts.length) return null;
      return {start:starts[line - 1], end:line === starts.length ? text.length : starts[line] - 1};
    }
    return {length:starts.length, position, range};
  }

  // 仅绘制视口附近的行号。滚动跨过小段边界后才替换这一段，移动光标只改两处高亮。
  function attachGutter(field, gutter) {
    const layer = document.createElement('div');
    gutter.replaceChildren(layer);
    let source, index, lineHeight, height = 0, activeLine;
    let startLine, endLine, highlight, lastOffset;

    function render() {
      if (!index || !height) return;
      const top = field.scrollTop;
      const first = Math.floor(top / lineHeight);
      const start = Math.max(0, Math.floor(first / 8) * 8 - 4) + 1;
      const end = Math.min(index.length, start + Math.ceil(height / lineHeight) + 16);
      if (start !== startLine || end !== endLine) {
        const nodes = [];
        for (let line = start; line <= end; line++) {
          const item = document.createElement('div');
          item.textContent = line;
          nodes.push(item);
        }
        layer.replaceChildren(...nodes);
        startLine = start;
        endLine = end;
      }
      const offset = (start - 1) * lineHeight - top;
      if (offset !== lastOffset) {
        layer.style.transform = 'translateY(' + offset + 'px)';
        lastOffset = offset;
      }
      const current = layer.children[activeLine - start];
      if (current !== highlight) {
        highlight?.classList.remove('active');
        current?.classList.add('active');
        highlight = current;
      }
    }

    function resize() {
      lineHeight = parseFloat(getComputedStyle(field).lineHeight);
      height = field.clientHeight;
      render();
    }

    function update() {
      const text = field.value;
      if (source !== text) {
        source = text;
        index = indexLines(text);
        const digits = String(index.length).length;
        if (gutter.dataset.digits !== String(digits)) {
          gutter.style.width = Math.max(3, digits) + 'ch';
          gutter.dataset.digits = digits;
        }
      }
      const caret = index.position(field.selectionStart);
      activeLine = caret.line;
      render();
      return {...caret, lines:index.length, characters:text.length};
    }

    field.addEventListener('scroll', render);
    const observer = new ResizeObserver(resize);
    observer.observe(field);
    resize();
    return {update, resize, range:line => index?.range(line)};
  }

  const api = {indexLines, attachGutter};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJEditorLines = api;
})();
