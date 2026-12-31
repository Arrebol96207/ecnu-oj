(() => {
  'use strict';

  // 题目输入约束校验器：供对拍反例缩小、生成器约束审计与 Node 测试共用。
  // 只校验输入格式与题面数据范围；返回空字符串表示通过，否则返回原因。
  const okInt = (s, lo, hi) => /^-?\d+$/.test(s) && Number(s) >= lo && Number(s) <= hi;
  const tokens = text => { const t = String(text == null ? '' : text).trim(); return t ? t.split(/\s+/) : []; };
  const nonEmptyLines = text => {
    const lines = String(text == null ? '' : text).replace(/\r/g, '').split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    return lines;
  };
  const validate2020a3 = text => {
    const t = tokens(text);
    if (t.length < 2 || !okInt(t[0], 1, 200000) || !/^-?\d+$/.test(t[1])) return 'n/x 无效';
    const n = +t[0];
    if (t.length !== 2 + n) return '个数不符';
    for (let i = 2; i < t.length; i++) if (!okInt(t[i], -1000000000, 1000000000)) return 'ai 越界';
    return '';
  };
  const validate2021_6 = text => {
    const t = tokens(text);
    if (!okInt(t[0], 1, 2000)) return 'N 越界';
    const n = +t[0]; let i = 1;
    for (let k = 0; k < n; k++) if (!okInt(t[i++], -1000000000, 1000000000)) return 'ai 越界';
    if (!okInt(t[i++], 1, 500)) return 'Q 越界';
    const q = +t[i - 1];
    for (let k = 0; k < q; k++) { const l = t[i++], r = t[i++]; if (!okInt(l, 1, n) || !okInt(r, +l, n)) return '查询区间非法'; }
    return i === t.length ? '' : '多余数据';
  };
  const validate2020b5 = text => {
    const t = tokens(text);
    return t.length === 3 && okInt(t[0], 0, 1000000000) && okInt(t[1], 0, 30) && okInt(t[2], 0, 30) ? '' : 'x/i/j 越界';
  };
  const validate2025_5 = text => {
    const t = tokens(text);
    if (!okInt(t[0], 1, 500) || t.length !== 1 + (+t[0])) return 'T 或行数非法';
    for (let i = 1; i < t.length; i++) if (!okInt(t[i], 0, 4294967295)) return 'x 越界';
    return '';
  };

  const validators = {
    '2020a1': text => {
      const t = tokens(text); let i = 0, cases = 0;
      while (i < t.length) {
        if (!okInt(t[i], 1, 900)) return 'n 越界: ' + t[i]; const n = +t[i++]; cases++;
        if (i + n > t.length) return '数据不足';
        for (let k = 0; k < n; k++) if (!okInt(t[i++], 0, 1000000)) return '高度越界';
      }
      return cases >= 1 && cases <= 100 ? '' : '组数越界: ' + cases;
    },
    '2020a2': text => {
      const t = tokens(text); let i = 0, cases = 0;
      while (i < t.length) {
        if (i + 3 > t.length) return '三元组不完整';
        const N = +t[i++], M = +t[i++], K = +t[i++]; cases++;
        if (!(N >= 1 && N <= 900 && M >= 1 && M <= N && K >= 0 && K <= 900)) return 'N/M/K 越界';
        let prev = 0;
        for (let k = 0; k < M; k++) { if (!okInt(t[i], 1, N)) return '灯位置越界'; const v = +t[i++]; if (v <= prev) return '灯位置未严格升序'; prev = v; }
      }
      return cases >= 1 && cases <= 100 ? '' : '组数越界';
    },
    '2020a3': validate2020a3,
    '2020a4': text => {
      const t = tokens(text); if (!okInt(t[0], 1, 1000)) return 'n 无效'; const n = +t[0];
      if (t.length !== n + 1) return '行数不符';
      for (let i = 1; i <= n; i++) if (t[i].length > 20 || !/^[0-9JQKA]+$/.test(t[i])) return '卡牌字符串非法: ' + t[i];
      return '';
    },
    '2020a5': text => { const t = tokens(text); return t.length === 1 && /^[1-9][0-9]{0,99}$/.test(t[0]) ? '' : '数字串非法'; },
    '2020b1': text => {
      const t = tokens(text); if (t.length < 2) return '缺少 d/n'; const d = +t[0], n = +t[1];
      if (!okInt(t[0], 1, 1000000000) || !okInt(t[1], 1, 2000) || t.length !== 2 + 2 * n) return 'd/n/行数无效';
      const ks = new Set();
      for (let i = 0; i < n; i++) {
        const k = t[2 + 2 * i], v = t[3 + 2 * i];
        if (!okInt(k, 0, d - 1) || !okInt(v, 1, Number.MAX_SAFE_INTEGER)) return 'k/v 越界';
        if (ks.has(k)) return 'k 重复'; ks.add(k);
      }
      return '';
    },
    '2020b2': text => {
      const t = tokens(text); if (!t.length || !/^[a-z]+$/.test(t[0]) || t[0].length > 2000) return 'S 非法'; const n = t[0].length;
      if (!okInt(t[1], 1, 500) || t.length !== 2 + 4 * (+t[1])) return 'Q 或行数非法';
      for (let i = 0; i < +t[1]; i++) {
        const a = +t[2 + 4 * i], b = +t[3 + 4 * i], c = +t[4 + 4 * i], d = +t[5 + 4 * i];
        if (!(1 <= a && a <= b && b <= n && 1 <= c && c <= d && d <= n)) return '查询下标越界';
        if (b - a !== d - c) return '长度不相等';
      }
      return '';
    },
    '2020b3': text => {
      const t = tokens(text); if (t.length !== 1 || !okInt(t[0], 1, 1000000)) return 'n 非法'; const n = +t[0];
      const rev = x => { let r = 0; while (x > 0) { r = r * 10 + x % 10; x = Math.floor(x / 10); } return r; };
      if (rev(n) === n) return 'n 本身是回文数';
      let x = n, steps = 0;
      while (rev(x) !== x) { if (steps >= 1000) return '超过 1000 步'; x += rev(x); steps++; if (x >= 2000000000) return '和达到 2e9'; }
      return '';
    },
    '2020b4': text => {
      const t = tokens(text);
      if (!okInt(t[0], 1, 1000) || !okInt(t[1], 1, Math.min(+t[0], 100)) || t.length !== 2 + 2 * (+t[0])) return 'n/k 或行数非法';
      for (let i = 2; i < t.length; i++) if (!okInt(t[i], 1, 10000)) return 'r/h 越界';
      return '';
    },
    '2020b5': validate2020b5,
    '2021-1': text => {
      const t = tokens(text); let i = 0; if (!okInt(t[i++], 1, 3)) return 't 越界'; const T = +t[0];
      for (let z = 0; z < T; z++) {
        if (!okInt(t[i++], 1, 15)) return 'n 越界'; const n = +t[i - 1];
        for (let k = 0; k < n; k++) if (!okInt(t[i++], 1, 100)) return 'w 越界';
        if (!okInt(t[i++], 1, 30)) return 'q 越界'; const q = +t[i - 1];
        for (let k = 0; k < q; k++) if (!okInt(t[i++], -2000, 2000)) return 'target 越界';
      }
      return i === t.length ? '' : '多余数据';
    },
    '2021-2': text => {
      const t = tokens(text);
      if (!okInt(t[0], 1, 20) || !okInt(t[1], 1, 20) || !okInt(t[2], 0, +t[0] * +t[1]) || !okInt(t[3], 0, 10) || t.length !== 4 + 2 * (+t[2])) return 'rows/cols/n/k 或行数非法';
      const seen = new Set();
      for (let i = 0; i < +t[2]; i++) {
        const x = t[4 + 2 * i], y = t[5 + 2 * i];
        if (!okInt(x, 1, +t[0]) || !okInt(y, 1, +t[1]) || seen.has(x + ',' + y)) return '坐标非法/重复';
        seen.add(x + ',' + y);
      }
      return '';
    },
    '2021-3': text => { const t = tokens(text); return t.length === 1 && /^[a-z]{1,2000}$/.test(t[0]) ? '' : '字符串非法'; },
    '2021-5': text => {
      const t = tokens(text);
      return t.length === 4 && okInt(t[0], 1, 2000) && okInt(t[1], 1, 100000000000000) && okInt(t[2], 0, 1000000000) && okInt(t[3], 0, 1000000000) ? '' : 'n/S/a1/b 越界';
    },
    '2021-6': validate2021_6,
    '2022-1': validate2020a3,
    '2022-2': validate2021_6,
    '2022-3': text => {
      const t = tokens(text); if (t.length < 1 || t.length > 2000) return '个数越界';
      for (const x of t) if (!okInt(x, -1000000000, 1000000000) || +x === 0) return '整数非法';
      return '';
    },
    '2022-4': text => {
      const t = tokens(text);
      if (!okInt(t[0], 1, 200) || !okInt(t[1], 1, 200) || !okInt(t[2], 1, +t[0] * +t[1]) || t.length !== 3 + (+t[0]) + (+t[1])) return 'n/m/K 或个数非法';
      for (let i = 3; i < t.length; i++) if (!okInt(t[i], -1000000000, 1000000000)) return '数组元素越界';
      return '';
    },
    '2022-5': text => { const t = tokens(text); return t.length === 1 && okInt(t[0], 1, 3999) ? '' : 'num 越界'; },
    '2022-6': validate2020b5,
    '2023-1': text => { const t = tokens(text); return t.length === 1 && okInt(t[0], 1, 300) ? '' : 'n 越界'; },
    '2023-2': text => { const t = tokens(text); return t.length === 1 && okInt(t[0], 1, 1000000) ? '' : 'x 越界'; },
    '2023-3': text => {
      const t = tokens(text); if (!okInt(t[0], 1, 2000) || t.length !== (+t[0]) + 1) return 'n 或行数非法';
      const vals = new Set();
      for (let i = 1; i < t.length; i++) {
        const s = t[i]; if (s.length > 20 || !/^[0-9.-]+$/.test(s)) return '字符串非法: ' + s;
        const v = Number(s); if (!Number.isFinite(v) || vals.has(v)) return '数值无效/重复'; vals.add(v);
      }
      return '';
    },
    '2024-1': text => {
      const t = tokens(text); if (!okInt(t[0], 1, 2000)) return 'n 越界'; const n = +t[0]; let i = 1;
      const seen = new Set();
      for (let k = 0; k < n; k++) { if (!okInt(t[i], 1, n) || seen.has(t[i])) return '排列非法'; seen.add(t[i++]); }
      if (!okInt(t[i++], 1, 2000)) return 'q 越界'; const q = +t[i - 1];
      for (let k = 0; k < q; k++) { if (!okInt(t[i], 1, n) || !okInt(t[i + 1], 1, n)) return '查询越界'; i += 2; }
      return i === t.length ? '' : '多余数据';
    },
    '2024-2': text => {
      const t = tokens(text); let i = 0; if (!okInt(t[i++], 1, 50)) return 'T 越界'; const T = +t[0];
      for (let z = 0; z < T; z++) {
        const n = t[i++], l = t[i++], r = t[i++];
        if (!okInt(n, 1, 12) || !okInt(l, 1, 1000000000000) || !okInt(r, +l, 1000000000000)) return 'n/l/r 越界';
        for (let k = 0; k < +n; k++) if (!okInt(t[i++], 2, 1000000)) return 'ai 越界';
      }
      return i === t.length ? '' : '多余数据';
    },
    '2024-3': text => {
      const t = tokens(text);
      if (!okInt(t[0], 1, 20000) || !okInt(t[1], 1, 1000000000) || t.length !== 2 + (+t[0])) return 'n/k 或个数非法';
      for (let i = 2; i < t.length; i++) if (!okInt(t[i], 1, 1000000000)) return 'ai 越界';
      return '';
    },
    '2025-1': text => {
      const t = tokens(text); if (!okInt(t[0], 1, 1000)) return 'n 越界'; const n = +t[0]; let i = 1;
      for (let k = 0; k < n; k++) if (!okInt(t[i++], 1, 1000000)) return 'ai 越界';
      if (!okInt(t[i++], 1, 50)) return 'm 越界'; const m = +t[i - 1];
      if (t.length !== i + m * m) return '矩阵个数不符';
      for (let k = 0; k < m * m; k++) if (!okInt(t[i++], -100, 100)) return '矩阵元素越界';
      return '';
    },
    '2025-2': text => {
      const t = tokens(text); if (!okInt(t[0], 1, 1000) || t.length !== 1 + 4 * (+t[0])) return 'n 或行数非法';
      const names = new Set(); const cards = new Set(['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2']);
      for (let i = 0; i < +t[0]; i++) {
        const name = t[1 + 4 * i], a = t[2 + 4 * i], b = t[3 + 4 * i], c = t[4 + 4 * i];
        if (!name || name.length > 10 || /\s/.test(name) || names.has(name)) return '名字非法/重复'; names.add(name);
        if (!cards.has(a) || !cards.has(b) || !cards.has(c)) return '牌面非法: ' + [a, b, c].join(',');
      }
      return '';
    },
    '2025-3': text => {
      const t = tokens(text);
      if (!okInt(t[0], 1, 1000) || !okInt(t[1], +t[0] - 1, 3000) || t.length !== 2 + 3 * (+t[1])) return 'n/m 或边数非法';
      const n = +t[0], m = +t[1]; const par = Array.from({ length: n + 1 }, (_, i) => i);
      const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
      const edges = new Set();
      for (let i = 0; i < m; i++) {
        const u = +t[2 + 3 * i], v = +t[3 + 3 * i], w = t[4 + 3 * i];
        if (!okInt(String(u), 1, n) || !okInt(String(v), 1, n) || u === v || !okInt(w, 0, 1000000000)) return '边非法';
        const key = Math.min(u, v) + ',' + Math.max(u, v); if (edges.has(key)) return '重边'; edges.add(key);
        par[find(u)] = find(v);
      }
      for (let i = 2; i <= n; i++) if (find(i) !== find(1)) return '图不连通';
      return '';
    },
    '2025-4': text => {
      const t = tokens(text); if (!okInt(t[0], 1, 200000) || t.length !== 1 + (+t[0])) return 'n 或个数非法';
      for (let i = 1; i < t.length; i++) if (!okInt(t[i], 1, 1000000000)) return 'ai 越界';
      return '';
    },
    '2025-5': validate2025_5,
    '2025-6': validate2025_5,
    '2025-7': text => {
      const t = tokens(text);
      if (!okInt(t[0], 1, 1000) || !okInt(t[1], +t[0] - 1, 3000) || !okInt(t[2], 1, 100) || t.length !== 3 + (+t[0]) + 3 * (+t[1])) return 'n/m/c 或行数非法';
      const n = +t[0], m = +t[1]; let i = 3;
      for (let k = 0; k < n; k++) if (!okInt(t[i++], 1, 1000000000)) return 'cost 越界';
      const par = Array.from({ length: n + 1 }, (_, k) => k);
      const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
      const edges = new Set();
      for (let k = 0; k < m; k++) {
        const u = +t[i++], v = +t[i++], len = t[i++];
        if (!okInt(String(u), 1, n) || !okInt(String(v), 1, n) || u === v || !okInt(len, 1, 1000000000)) return '边非法';
        const key = Math.min(u, v) + ',' + Math.max(u, v); if (edges.has(key)) return '重边'; edges.add(key);
        par[find(u)] = find(v);
      }
      for (let k = 2; k <= n; k++) if (find(k) !== find(1)) return '图不连通';
      return '';
    },
    '2025-8': text => {
      const lines = nonEmptyLines(text); if (lines.length < 3) return '行数不足';
      const [n, m] = lines[0].trim().split(/\s+/).map(Number);
      if (!(n >= 1 && n <= 30 && m >= 1 && m <= 30) || lines.length !== n + 2) return 'n/m 或行数非法';
      for (let i = 1; i <= n; i++) if (lines[i].length !== m || !/^[.#]+$/.test(lines[i])) return '网格行非法: ' + lines[i];
      const c = lines[n + 1].trim().split(/\s+/).map(Number);
      if (c.length !== 4) return '坐标个数非法';
      const [sx, sy, ex, ey] = c;
      if (![sx, sy, ex, ey].every(Number.isInteger) || sx < 1 || sx > n || sy < 1 || sy > m || ex < 1 || ex > n || ey < 1 || ey > m) return '坐标越界';
      if (sx === ex && sy === ey) return '起终点相同';
      if (lines[sx][sy - 1] !== '.' || lines[ex][ey - 1] !== '.') return '起终点不是空地';
      return '';
    }
  };

  function validateInput(id, text) {
    const fn = validators[id];
    if (!fn) return '';
    if (!String(text == null ? '' : text).trim()) return '输入为空';
    return fn(String(text));
  }

  // 结构化缩小候选：目前用于网格题（删首/尾行或列并同步 n/m 与坐标）。
  function structuralCandidates(id, text) {
    if (id !== '2025-8') return [];
    const lines = nonEmptyLines(text);
    if (lines.length < 3) return [];
    const [n, m] = lines[0].trim().split(/\s+/).map(Number);
    if (!Number.isInteger(n) || !Number.isInteger(m) || n < 1 || m < 1 || lines.length !== n + 2) return [];
    const grid = lines.slice(1, n + 1);
    const coords = lines[n + 1].trim().split(/\s+/).map(Number);
    if (coords.length !== 4 || !coords.every(Number.isInteger)) return [];
    const out = [];
    const seen = new Set();
    const add = (nn, nm, g, sx, sy, ex, ey) => {
      if (!(nn >= 1 && nm >= 1 && sx >= 1 && sx <= nn && ex >= 1 && ex <= nn && sy >= 1 && sy <= nm && ey >= 1 && ey <= nm)) return;
      if (sx === ex && sy === ey) return;
      const text = nn + ' ' + nm + '\n' + g.join('\n') + '\n' + [sx, sy, ex, ey].join(' ') + '\n';
      if (seen.has(text) || validateInput('2025-8', text)) return;
      seen.add(text); out.push(text);
    };
    if (n > 1) {
      // 删最后一行（起点/终点若在末行则跳过）
      add(n - 1, m, grid.slice(0, n - 1), coords[0], coords[1], coords[2], coords[3]);
      // 删第一行并上移坐标
      if (coords[0] > 1 && coords[2] > 1) add(n - 1, m, grid.slice(1), coords[0] - 1, coords[1], coords[2] - 1, coords[3]);
    }
    if (m > 1) {
      // 删最后一列
      add(n, m - 1, grid.map(row => row.slice(0, m - 1)), coords[0], coords[1], coords[2], coords[3]);
      // 删第一列并左移坐标
      if (coords[1] > 1 && coords[3] > 1) add(n, m - 1, grid.map(row => row.slice(1)), coords[0], coords[1] - 1, coords[2], coords[3] - 1);
    }
    return out;
  }

  const api = { validateInput, validators, structuralCandidates };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJStressValidate = api;
})();
