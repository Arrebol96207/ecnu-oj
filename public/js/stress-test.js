(() => {
  'use strict';

  // ── 纯函数内核（可 Node 单测）────────────────────────────────────────────
  function hashString(text) {
    let h = 2166136261;
    const s = String(text == null ? '' : text);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function parseSeed(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return 1;
    if (/^\d+$/.test(raw)) {
      const n = Number(raw);
      if (Number.isSafeInteger(n) && n >= 0) return n >>> 0;
    }
    return hashString(raw) || 1;
  }

  // mulberry32：同一 seed 得到同一序列，跨浏览器/机器一致。
  function mulberry32(seed) {
    let a = Number(seed) >>> 0;
    return function next() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randInt(rng, min, max) {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    if (hi < lo) return lo;
    return lo + Math.floor(rng() * (hi - lo + 1));
  }

  function parseReferenceMethods(markdown) {
    const text = String(markdown == null ? '' : markdown).replace(/\r\n/g, '\n');
    const head = text.match(/^##\s*参考实现\s*$/m);
    if (!head) return [];
    const rest = text.slice(head.index + head[0].length);
    const next = rest.search(/^##\s/m);
    const section = next >= 0 ? rest.slice(0, next) : rest;
    const methods = [];
    const re = /^###\s+(.+?)\s*\n+```cpp\r?\n([\s\S]*?)```/gm;
    let m;
    while ((m = re.exec(section))) {
      methods.push({ index: methods.length + 1, title: m[1].trim(), code: m[2].replace(/\s+$/, '') });
    }
    return methods;
  }

  function clampSettings(input) {
    const src = input || {};
    const num = value => (value === '' || value == null || !Number.isFinite(Number(value))) ? NaN : Number(value);
    const rounds = Math.min(500, Math.max(1, Number.isFinite(num(src.rounds)) ? Math.floor(num(src.rounds)) : 10));
    const maxInput = Math.min(1000000, Math.max(1000, Number.isFinite(num(src.maxInput)) ? Math.floor(num(src.maxInput)) : 200000));
    return { seed: parseSeed(src.seed), rounds, maxInput };
  }

  function normalizeGeneratedOutput(text) {
    const raw = String(text == null ? '' : text).replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    return raw ? raw + '\n' : '';
  }

  function caseName(seed, round, limit) {
    const max = Number.isInteger(limit) && limit > 0 ? limit : 40;
    return ('对拍反例 seed=' + String(seed) + ' #' + String(round)).slice(0, max);
  }

  function compareOutputs(actual, expected) {
    const output = typeof globalThis !== 'undefined' && globalThis.OJOutput;
    if (output && typeof output.outputMismatch === 'function') {
      return output.outputMismatch(String(actual == null ? '' : actual), String(expected == null ? '' : expected));
    }
    // 无 OJOutput 时（Node 单测）使用相同规则：去行尾空白、容忍文末空行。
    const lines = text => {
      const arr = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n').map(line => line.replace(/[ \t]+$/, ''));
      while (arr.length && arr[arr.length - 1] === '') arr.pop();
      return arr;
    };
    const left = lines(actual), right = lines(expected);
    const count = Math.max(left.length, right.length);
    for (let i = 0; i < count; i++) {
      const a = left[i] ?? '', b = right[i] ?? '';
      if (a === b) continue;
      let at = 0, column = 1;
      while (at < a.length && at < b.length && a.codePointAt(at) === b.codePointAt(at)) {
        at += a.codePointAt(at) > 0xffff ? 2 : 1;
        column++;
      }
      return { line: i + 1, column, start: Math.max(1, column - 32), expected: b.slice(at, at + 80), got: a.slice(at, at + 80) };
    }
    return null;
  }

  // ── 内置生成器（C++，stdin 读取 seed 与 round）──────────────────────────
  // 每个模板都生成符合题面数据范围的小规模随机输入；用户也可以粘贴自定义生成器。
  const R = String.raw;
  const GENERATORS = {
    generic: R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; cin >> seed;
    mt19937_64 rng(seed * 0x9e3779b97f4a7c15ULL + 0x1234567ULL);
    // TODO: 按题目输入格式修改这里，例如输出一行 n 和 n 个整数。
    int n = rng() % 10 + 1;
    cout << n << "\n";
    for (int i = 0; i < n; ++i) cout << (int)(rng() % 1000) << (i + 1 == n ? '\n' : ' ');
    return 0;
}`,
    '2020a1': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int T = 1 + rng() % 5; while (T--) { int n = 1 + rng() % 20; cout << n << "\n"; for (int i = 0; i < n; ++i) cout << (int)(rng() % 100) << (i + 1 == n ? '\n' : ' '); } return 0; }`,
    '2020a2': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int T = 1 + rng() % 5; while (T--) { int N = 1 + rng() % 30, M = 1 + rng() % min(N, 8), K = rng() % 8; vector<int> v(N); iota(v.begin(), v.end(), 1); shuffle(v.begin(), v.end(), rng); sort(v.begin(), v.begin() + M); cout << N << " " << M << " " << K << "\n"; for (int i = 0; i < M; ++i) cout << v[i] << (i + 1 == M ? '\n' : ' '); } return 0; }`,
    '2020a3': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937_64 rng(seed); int n = 1 + rng() % 30; long long x = (long long)(rng() % 41) - 20; cout << n << " " << x << "\n"; for (int i = 0; i < n; ++i) cout << (long long)(rng() % 41) - 20 << (i + 1 == n ? '\n' : ' '); return 0; }`,
    '2020a4': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); const string cards = "0688771191JQKA"; int n = 1 + rng() % 20; cout << n << "\n"; while (n--) { int len = 1 + rng() % 20; string s; while (len--) s += cards[rng() % cards.size()]; cout << s << "\n"; } return 0; }`,
    '2020a5': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int len = 1 + rng() % 40; string s; s += char('1' + rng() % 9); while (--len) s += char('0' + rng() % 10); cout << s << "\n"; return 0; }`,
    '2020b1': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int d = 10 + rng() % 200, n = 1 + rng() % min(20, d); set<int> used; cout << d << "\n" << n << "\n"; while ((int)used.size() < n) { int k = rng() % d; if (used.insert(k).second) cout << k << " " << 1 + rng() % 100 << "\n"; } return 0; }`,
    '2020b2': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int len = 1 + rng() % 30; string s; while (len--) s += char('a' + rng() % 4); int n = (int)s.size(), q = 1 + rng() % 15; cout << s << "\n" << q << "\n"; while (q--) { int d = rng() % n, a = 1 + rng() % (n - d), c = 1 + rng() % (n - d); cout << a << " " << a + d << " " << c << " " << c + d << "\n"; } return 0; }`,
    '2020b3': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); for (int tries = 0; tries < 5000; ++tries) { long long cand = 10 + rng() % 990; string s = to_string(cand), r = s; reverse(r.begin(), r.end()); if (s == r) continue; long long x = cand; bool ok = false; for (int steps = 0; steps < 1000; ++steps) { long long t = x, rev = 0; while (t > 0) { rev = rev * 10 + t % 10; t /= 10; } if (rev == x) { ok = true; break; } x += rev; if (x >= 2000000000LL) break; } if (ok && x < 2000000000LL) { cout << cand << "\n"; return 0; } } cout << 12 << "\n"; return 0; }`,
    '2020b4': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 1 + rng() % 20, k = 1 + rng() % n; cout << n << " " << k << "\n"; while (n--) cout << 1 + rng() % 100 << " " << 1 + rng() % 100 << "\n"; return 0; }`,
    '2020b5': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937_64 rng(seed); cout << (long long)(rng() % 1000000001ULL) << " " << rng() % 31 << " " << rng() % 31 << "\n"; return 0; }`,
    '2021-1': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int t = 1 + rng() % 2; cout << t << "\n"; while (t--) { int n = 1 + rng() % 10, q = 1 + rng() % 8; cout << n << "\n"; for (int i = 0; i < n; ++i) cout << 1 + rng() % 30 << (i + 1 == n ? '\n' : ' '); cout << q << "\n"; while (q--) cout << (int)(rng() % 61) - 30 << "\n"; } return 0; }`,
    '2021-2': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int rows = 1 + rng() % 5, cols = 1 + rng() % 5; vector<pair<int,int>> all; for (int i = 1; i <= rows; ++i) for (int j = 1; j <= cols; ++j) all.push_back({i, j}); shuffle(all.begin(), all.end(), rng); int n = rng() % (all.size() + 1), k = rng() % 4; cout << rows << " " << cols << " " << n << " " << k << "\n"; for (int i = 0; i < n; ++i) cout << all[i].first << " " << all[i].second << "\n"; return 0; }`,
    '2021-3': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int len = 1 + rng() % 30; string s; while (len--) s += char('a' + rng() % 5); cout << s << "\n"; return 0; }`,
    '2021-5': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937_64 rng(seed); int n = 1 + rng() % 30; long long S = 1 + rng() % 1000; cout << n << " " << S << "\n" << rng() % 1000 << " " << rng() % 50 << "\n"; return 0; }`,
    '2021-6': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 1 + rng() % 20, q = 1 + rng() % 10; cout << n << "\n"; for (int i = 0; i < n; ++i) cout << (int)(rng() % 41) - 20 << (i + 1 == n ? '\n' : ' '); cout << q << "\n"; while (q--) { int l = 1 + rng() % n, r = 1 + rng() % n; if (l > r) swap(l, r); cout << l << " " << r << "\n"; } return 0; }`,
    '2022-1': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937_64 rng(seed); int n = 1 + rng() % 30; long long x = (long long)(rng() % 41) - 20; cout << n << " " << x << "\n"; for (int i = 0; i < n; ++i) cout << (long long)(rng() % 41) - 20 << (i + 1 == n ? '\n' : ' '); return 0; }`,
    '2022-2': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 1 + rng() % 20, q = 1 + rng() % 10; cout << n << "\n"; for (int i = 0; i < n; ++i) cout << (int)(rng() % 41) - 20 << (i + 1 == n ? '\n' : ' '); cout << q << "\n"; while (q--) { int l = 1 + rng() % n, r = 1 + rng() % n; if (l > r) swap(l, r); cout << l << " " << r << "\n"; } return 0; }`,
    '2022-3': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 1 + rng() % 30; for (int i = 0; i < n; ++i) { long long v = (long long)(rng() % 201) - 100; if (v == 0) v = 1; cout << v << (i + 1 == n ? '\n' : ' '); } return 0; }`,
    '2022-4': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 1 + rng() % 8, m = 1 + rng() % 8, K = 1 + rng() % (n * m); cout << n << " " << m << " " << K << "\n"; for (int i = 0; i < n; ++i) cout << (int)(rng() % 21) - 10 << (i + 1 == n ? '\n' : ' '); for (int i = 0; i < m; ++i) cout << (int)(rng() % 21) - 10 << (i + 1 == m ? '\n' : ' '); return 0; }`,
    '2022-5': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); cout << 1 + rng() % 3999 << "\n"; return 0; }`,
    '2022-6': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937_64 rng(seed); cout << (long long)(rng() % 1000000001ULL) << " " << rng() % 31 << " " << rng() % 31 << "\n"; return 0; }`,
    '2023-1': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); cout << 1 + rng() % 300 << "\n"; return 0; }`,
    '2023-2': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); cout << 1 + rng() % 100 << "\n"; return 0; }`,
    '2023-3': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 1 + rng() % 20; set<int> used; cout << n << "\n"; while ((int)used.size() < n) { int v = (int)(rng() % 401) - 200; if (used.insert(v).second) cout << v << "\n"; } return 0; }`,
    '2024-1': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 1 + rng() % 30, q = 1 + rng() % 15; vector<int> p(n); iota(p.begin(), p.end(), 1); shuffle(p.begin(), p.end(), rng); cout << n << "\n"; for (int i = 0; i < n; ++i) cout << p[i] << (i + 1 == n ? '\n' : ' '); cout << q << "\n"; while (q--) cout << 1 + rng() % n << " " << 1 + rng() % n << "\n"; return 0; }`,
    '2024-2': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int T = 1 + rng() % 3; cout << T << "\n"; while (T--) { int n = 1 + rng() % 6; long long l = 1, r = 1 + rng() % 100; cout << n << " " << l << " " << r << "\n"; for (int i = 0; i < n; ++i) cout << 2 + rng() % 30 << (i + 1 == n ? '\n' : ' '); } return 0; }`,
    '2024-3': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 1 + rng() % 20, k = 1 + rng() % 50; cout << n << " " << k << "\n"; for (int i = 0; i < n; ++i) cout << 1 + rng() % 100 << (i + 1 == n ? '\n' : ' '); return 0; }`,
    '2025-1': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 1 + rng() % 10, m = 1 + rng() % 4; cout << n << "\n"; for (int i = 0; i < n; ++i) cout << 1 + rng() % 100 << (i + 1 == n ? '\n' : ' '); cout << m << "\n"; for (int i = 0; i < m; ++i) { for (int j = 0; j < m; ++j) cout << (int)(rng() % 21) - 10 << (j + 1 == m ? '\n' : ' '); } return 0; }`,
    '2025-2': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); const vector<string> cards = {"3","4","5","6","7","8","9","10","J","Q","K","A","2"}; int n = 1 + rng() % 10; cout << n << "\n"; for (int i = 0; i < n; ++i) cout << "p" << i << " " << cards[rng() % cards.size()] << " " << cards[rng() % cards.size()] << " " << cards[rng() % cards.size()] << "\n"; return 0; }`,
    '2025-3': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 2 + rng() % 14, maxm = n * (n - 1) / 2, m = (n - 1) + rng() % (maxm - (n - 1) + 1); set<pair<int,int>> used; vector<tuple<int,int,int>> edges; for (int i = 2; i <= n; ++i) { edges.push_back({i, i - 1, (int)(rng() % 20)}); used.insert({i - 1, i}); } while ((int)edges.size() < m) { int u = 1 + rng() % n, v = 1 + rng() % n; if (u == v) continue; if (!used.insert({min(u, v), max(u, v)}).second) continue; edges.push_back({u, v, (int)(rng() % 20)}); } shuffle(edges.begin(), edges.end(), rng); cout << n << " " << edges.size() << "\n"; for (auto [u, v, w] : edges) cout << u << " " << v << " " << w << "\n"; return 0; }`,
    '2025-4': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 1 + rng() % 30; cout << n << "\n"; for (int i = 0; i < n; ++i) cout << 1 + rng() % 50 << (i + 1 == n ? '\n' : ' '); return 0; }`,
    '2025-5': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937_64 rng(seed); int T = 1 + rng() % 10; cout << T << "\n"; while (T--) cout << rng() % 4294967296ULL << "\n"; return 0; }`,
    '2025-6': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937_64 rng(seed); int T = 1 + rng() % 10; cout << T << "\n"; while (T--) cout << rng() % 4294967296ULL << "\n"; return 0; }`,
    '2025-8': R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 2 + rng() % 8, m = 2 + rng() % 8; vector<string> g(n, string(m, '.')); for (int i = 0; i < n; ++i) for (int j = 0; j < m; ++j) if (rng() % 5 == 0) g[i][j] = '#'; int sx = 1 + rng() % n, sy = 1 + rng() % m, ex = 1 + rng() % n, ey = 1 + rng() % m; while (ex == sx && ey == sy) { ex = 1 + rng() % n; ey = 1 + rng() % m; } g[sx - 1][sy - 1] = g[ex - 1][ey - 1] = '.'; cout << n << " " << m << "\n"; for (auto &s : g) cout << s << "\n"; cout << sx << " " << sy << " " << ex << " " << ey << "\n"; return 0; }`
  };
  GENERATORS['2025-7'] = R`#include <bits/stdc++.h>
using namespace std;
int main(){ unsigned long long seed; cin >> seed; mt19937 rng(seed); int n = 2 + rng() % 14, maxm = n * (n - 1) / 2, m = (n - 1) + rng() % (maxm - (n - 1) + 1), c = 1 + rng() % 10; set<pair<int,int>> used; vector<tuple<int,int,int>> edges; for (int i = 2; i <= n; ++i) { edges.push_back({i, i - 1, (int)(1 + rng() % 100)}); used.insert({i - 1, i}); } while ((int)edges.size() < m) { int u = 1 + rng() % n, v = 1 + rng() % n; if (u == v) continue; if (!used.insert({min(u, v), max(u, v)}).second) continue; edges.push_back({u, v, (int)(1 + rng() % 100)}); } shuffle(edges.begin(), edges.end(), rng); cout << n << " " << edges.size() << " " << c << "\n"; for (int i = 0; i < n; ++i) cout << 1 + rng() % 100 << (i + 1 == n ? '\n' : ' '); for (auto [u, v, w] : edges) cout << u << " " << v << " " << w << "\n"; return 0; }`;

  function generatorTemplate(id) {
    return GENERATORS[id] || GENERATORS.generic;
  }

  const api = { hashString, parseSeed, mulberry32, randInt, parseReferenceMethods, clampSettings,
    normalizeGeneratedOutput, caseName, compareOutputs, generatorTemplate, GENERATORS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJStress = api;

  // ── 浏览器 UI 控制器（仅在浏览器中执行）──────────────────────────────────
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const state = {
    running: false, paused: false, cancel: false, problemId: '', round: 0, seed: 1, rounds: 0,
    completed: 0, locked: false, refs: [], refsLoadedFor: '', drafts: new Map(), outputs: null,
    sourceCode: '', sourceRef: '', sourceGen: ''
  };

  const $ = id => document.getElementById(id);
  const escText = value => String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const setStatus = text => { const el = $('stress-status'); if (el) el.textContent = text || ''; };
  const setResult = html => { const el = $('stress-result'); if (el) el.innerHTML = html || ''; };
  const problemId = () => (typeof wbCaseProblemId === 'function' ? wbCaseProblemId() : '');
  const storage = () => (typeof wbCaseStorage === 'function' ? wbCaseStorage() : null);

  function saveDraft() {
    if (!state.problemId) return;
    state.drafts.set(state.problemId, {
      generator: $('stress-generator')?.value || '',
      reference: $('stress-ref-code')?.value || '',
      seed: $('stress-seed')?.value || '1',
      rounds: $('stress-rounds')?.value || '10',
      maxInput: $('stress-max-input')?.value || '200000'
    });
  }

  function loadDraft(id) {
    const draft = state.drafts.get(id);
    if ($('stress-generator')) $('stress-generator').value = draft ? draft.generator : generatorTemplate(id);
    if ($('stress-ref-code')) $('stress-ref-code').value = draft ? draft.reference : '';
    if ($('stress-seed')) $('stress-seed').value = draft ? draft.seed : '1';
    if ($('stress-rounds')) $('stress-rounds').value = draft ? draft.rounds : '10';
    if ($('stress-max-input')) $('stress-max-input').value = draft ? draft.maxInput : '200000';
  }

  function fillMethods(methods, keepSelection) {
    const select = $('stress-ref-method');
    if (!select) return;
    state.refs = methods;
    const previous = keepSelection ? select.value : '-1';
    select.innerHTML = '<option value="-1">（手动粘贴参考代码）</option>' + methods.map(m =>
      '<option value="' + (m.index - 1) + '">方法 ' + m.index + ' · ' + escText(m.title) + '</option>').join('');
    const currentCode = ($('stress-ref-code') && $('stress-ref-code').value || '').trim();
    const matched = methods.findIndex(m => m.code.trim() === currentCode);
    if (matched >= 0) select.value = String(matched);
    else if (currentCode) select.value = '-1';
    else if (methods.some(m => String(m.index - 1) === previous)) select.value = previous;
    else select.value = methods.length ? '0' : '-1';
  }

  async function loadReference(silent) {
    const id = problemId();
    if (!id) return;
    if (isLocked()) {
      if (!silent) setStatus('模考进行中或已结束，题解参考实现已锁定。');
      fillMethods([], false);
      return;
    }
    try {
      const data = await apiJson('/api/ref/' + id, {}, () => problemId() === id);
      if (problemId() !== id || isLocked()) return;
      const methods = parseReferenceMethods(data && data.ref_md || '');
      state.refsLoadedFor = id;
      fillMethods(methods, true);
      if (methods.length && $('stress-ref-code') && !$('stress-ref-code').value.trim()) {
        $('stress-ref-code').value = methods[0].code;
        if ($('stress-ref-method')) $('stress-ref-method').value = '0';
      }
      if (!silent) setStatus(methods.length ? '已载入本题 ' + methods.length + ' 份参考实现。' : '本题没有参考实现，请手动粘贴参考代码。');
    } catch (e) {
      if (problemId() === id) state.refsLoadedFor = '';
      if (!silent) setStatus('参考实现加载失败：' + (e && e.message || e));
    }
  }

  function isLocked() {
    return (typeof getMock === 'function' && !!getMock()) ||
      (typeof endedMockEditor === 'function' && !!endedMockEditor());
  }

  function syncProblem(id) {
    if (!id) return;
    if (id !== state.problemId) {
      if (!state.locked) saveDraft();
      if (state.running) state.cancel = true;
      state.problemId = id;
      state.refsLoadedFor = '';
      state.outputs = null;
      loadDraft(id);
      setResult('');
      setStatus('');
    }
    if (isLocked()) {
      state.refs = [];
      state.refsLoadedFor = '';
      if ($('stress-ref-code')) $('stress-ref-code').value = '';
      fillMethods([], false);
    } else if (!state.refsLoadedFor && !state.running) {
      state.refsLoadedFor = id;
      loadReference(true);
    }
    syncState();
  }

  function syncState() {
    const locked = isLocked();
    if (locked && !state.locked) {
      // 进入模考：先保存用户输入，再把参考代码从界面收起，结束后恢复。
      state.locked = true;
      if (state.running) state.cancel = true;
      saveDraft();
      if ($('stress-ref-code')) $('stress-ref-code').value = '';
      state.outputs = null;
      setResult('');
      state.refs = [];
      state.refsLoadedFor = '';
      fillMethods([], false);
    } else if (!locked && state.locked) {
      state.locked = false;
      if (state.problemId) {
        loadDraft(state.problemId);
        state.refsLoadedFor = state.problemId;
        loadReference(true);
      }
    }
    const start = $('stress-start'), pause = $('stress-pause'), stop = $('stress-stop');
    if (start) start.disabled = state.running || locked;
    if (pause) { pause.disabled = !state.running; pause.textContent = state.paused ? '继续' : '暂停'; }
    if (stop) stop.disabled = !state.running;
    if (locked && !state.running) setStatus(typeof getMock === 'function' && getMock()
      ? '模考进行中，题解已锁定，对拍暂不可用。' : '本场模考已结束，切回练习后才能继续对拍。');
  }

  function waitWhilePaused() {
    if (!state.paused) return Promise.resolve();
    setStatus('已暂停（已完成 ' + state.completed + ' / ' + state.rounds + ' 轮）');
    return new Promise(resolve => {
      const check = () => {
        if (state.cancel || !state.paused) { resolve(); return; }
        setTimeout(check, 120);
      };
      check();
    });
  }

  function compileFailureHtml(title, result) {
    return '<div class="stress-fail"><b>' + escText(title) + '</b><pre>' + escText(result.ce || result.error || '') + '</pre></div>';
  }

  function showCounterexample(round, seed, input, refOut, myOut, mismatch, myResult) {
    state.outputs = { round, seed, input, expected: refOut || '', actual: myOut || '' };
    const diff = mismatch ? '<div class="stress-cmp"><b>首处差异：第 ' + mismatch.line + ' 行，第 ' + mismatch.column + ' 列</b><p>期望片段：<code>' + escText(mismatch.expected) + '</code></p><p>实际片段：<code>' + escText(mismatch.got) + '</code></p></div>' : '';
    const abnormal = myResult && (myResult.exit_code !== 0 || myResult.tle || myResult.signal)
      ? '<div class="stress-cmp"><b>我的代码运行异常</b><p>' + escText(myResult.error || (myResult.tle ? '超出时限' : '退出码 ' + myResult.exit_code)) + '</p></div>' : '';
    setResult('<div class="stress-fail"><b>找到反例 · 第 ' + round + ' 轮 · seed=' + escText(seed) + '</b>' + diff + abnormal +
      '<div class="stress-col"><b>测试输入</b><pre>' + escText(input) + '</pre><button type="button" class="tchip" onclick="wbStressSaveCase()">保存到用例本</button></div>' +
      '<div class="stress-col"><b>参考输出</b><pre>' + escText(refOut || '（无输出）') + '</pre></div>' +
      '<div class="stress-col"><b>我的输出</b><pre>' + escText(myOut || '（无输出）') + '</pre></div></div>');
  }

  async function runOne(id, code, input) {
    return await apiJson('/api/run/' + id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, input }) });
  }

  async function start() {
    if (state.running) return;
    const id = problemId();
    if (!id) return;
    const myCode = $('code')?.value || '';
    const genCode = $('stress-generator')?.value || '';
    const refCode = $('stress-ref-code')?.value || '';
    if (!myCode.trim()) { setStatus('编辑器是空的，先写“我的代码”。'); return; }
    if (!genCode.trim()) { setStatus('请填写生成器，或点击“插入生成器模板”。'); return; }
    if (!refCode.trim()) { setStatus('请填写参考代码，或点击“重新载入本题参考代码”。'); return; }
    if (typeof getMock === 'function' && getMock()) { setStatus('模考进行中，不能运行对拍。'); return; }
    if (typeof endedMockEditor === 'function' && endedMockEditor()) { setStatus('本场模考已结束，不能运行对拍。'); return; }
    const settings = clampSettings({ seed: $('stress-seed')?.value, rounds: $('stress-rounds')?.value, maxInput: $('stress-max-input')?.value });
    state.running = true; state.paused = false; state.cancel = false; state.round = 0;
    state.completed = 0;
    state.seed = settings.seed; state.rounds = settings.rounds;
    state.sourceCode = myCode; state.sourceRef = refCode; state.sourceGen = genCode;
    state.outputs = null;
    setResult(''); setStatus('准备对拍…'); syncState();
    let finished = false, completed = 0;
    try {
      for (let round = 1; round <= settings.rounds; round++) {
        if (state.cancel) break;
        await waitWhilePaused();
        if (state.cancel) break;
        state.round = round;
        const roundSeed = (settings.seed + Math.imul(round - 1, 2654435761)) >>> 0;
        setStatus('第 ' + round + ' / ' + settings.rounds + ' 轮 · 生成数据…');
        const genResult = await runOne(id, genCode, String(roundSeed) + '\n' + String(round) + '\n');
        if (state.cancel) break;
        if (genResult.ce) { setResult(compileFailureHtml('生成器编译失败', genResult)); finished = true; break; }
        if (genResult.error || genResult.tle || genResult.exit_code !== 0) {
          setStatus('生成器运行失败：' + (genResult.error || (genResult.tle ? '超时' : '退出码 ' + genResult.exit_code)));
          finished = true; break;
        }
        const input = normalizeGeneratedOutput(genResult.out || '');
        if (!input) { setStatus('生成器没有输出测试输入，已停止。'); finished = true; break; }
        if (genResult.out_truncated) { setStatus('生成器输出超过判题引擎的捕获上限，已被截断；请缩小生成器规模。'); finished = true; break; }
        if (input.length > settings.maxInput) { setStatus('生成器输出 ' + input.length + ' 字符，超过上限 ' + settings.maxInput + '，已停止。'); finished = true; break; }
        setStatus('第 ' + round + ' / ' + settings.rounds + ' 轮 · 运行参考代码…');
        const refResult = await runOne(id, refCode, input);
        if (state.cancel) break;
        if (refResult.ce) { setResult(compileFailureHtml('参考代码编译失败', refResult)); finished = true; break; }
        if (refResult.error || refResult.tle || refResult.exit_code !== 0) {
          setStatus('参考代码运行失败：' + (refResult.error || (refResult.tle ? '超时' : '退出码 ' + refResult.exit_code)));
          finished = true; break;
        }
        if (refResult.out_truncated) {
          setStatus('第 ' + round + ' 轮：参考代码输出超过判题引擎的捕获上限，无法可靠比较；请缩小生成器规模。');
          finished = true; break;
        }
        setStatus('第 ' + round + ' / ' + settings.rounds + ' 轮 · 运行我的代码…');
        const myResult = await runOne(id, myCode, input);
        if (state.cancel) break;
        if (myResult.ce) { setResult(compileFailureHtml('我的代码编译失败', myResult)); finished = true; break; }
        if (myResult.out_truncated) {
          setStatus('第 ' + round + ' 轮：输出超过判题引擎的捕获上限，无法可靠比较；请缩小生成器规模。');
          finished = true; break;
        }
        if (myResult.error || myResult.tle || myResult.exit_code !== 0) {
          setStatus('第 ' + round + ' 轮：我的代码异常退出，找到反例。');
          showCounterexample(round, roundSeed, input, refResult.out || '', myResult.out || '', null, myResult);
          finished = true; break;
        }
        const mismatch = compareOutputs(myResult.out || '', refResult.out || '');
        if (mismatch) {
          setStatus('第 ' + round + ' 轮发现输出不一致，已找到反例！');
          showCounterexample(round, roundSeed, input, refResult.out || '', myResult.out || '', mismatch, myResult);
          finished = true; break;
        }
        completed = round;
        state.completed = round;
      }
      if (problemId() === id) {
        if (!finished && state.cancel) setStatus('已停止（共完成 ' + completed + ' / ' + settings.rounds + ' 轮）。');
        else if (!finished) setStatus('完成 ' + settings.rounds + ' 轮，未发现差异。');
      }
    } catch (e) {
      setStatus('对拍中断：' + (e && e.message || e));
    } finally {
      state.running = false; state.paused = false;
      syncState();
    }
  }

  function togglePause() {
    if (!state.running) return;
    state.paused = !state.paused;
    syncState();
    setStatus(state.paused ? '将在当前轮结束后暂停（已完成 ' + state.completed + ' / ' + state.rounds + ' 轮）' : '继续运行…');
  }

  function stop() {
    if (!state.running) return;
    state.cancel = true; state.paused = false;
    syncState();
    setStatus('正在停止（当前运行结束后生效）…');
  }

  function saveCase() {
    const id = problemId(); const out = state.outputs;
    if (!id || !out) return;
    let name = caseName(out.seed, out.round, (typeof OJTestCases !== 'undefined' && OJTestCases.MAX_CASE_NAME) || 40);
    const existing = typeof OJTestCases !== 'undefined' ? OJTestCases.casesForProblem(storage(), id) : [];
    const maxName = (typeof OJTestCases !== 'undefined' && OJTestCases.MAX_CASE_NAME) || 40;
    let suffix = 2; const base = name;
    while (existing.some(item => item.name === name) && suffix < 100) {
      const tag = ' (' + suffix++ + ')';
      name = base.slice(0, Math.max(1, maxName - tag.length)) + tag;
    }
    const result = OJTestCases.addCase(storage(), id, { name, input: out.input, expected: out.expected }, Date.now());
    if (!result.ok) { setStatus('保存失败：' + (result.error || '存储不可用')); return; }
    const cin = $('customin');
    if (cin) { cin.value = out.input; cin.dispatchEvent(new Event('input', { bubbles: true })); }
    setStatus('已保存到用例本「' + name + '」。');
    if (typeof wbRenderCasebook === 'function') wbRenderCasebook();
  }

  function setup() {
    if (setup.done) return;
    setup.done = true;
    $('stress-start')?.addEventListener('click', start);
    $('stress-stop')?.addEventListener('click', stop);
    $('stress-pause')?.addEventListener('click', togglePause);
    $('stress-gen-template')?.addEventListener('click', () => {
      const id = problemId(); const gen = $('stress-generator');
      if (!gen || !id) return;
      gen.value = generatorTemplate(id);
      setStatus('已插入生成器模板。');
    });
    $('stress-load-ref')?.addEventListener('click', () => loadReference(false));
    $('stress-ref-method')?.addEventListener('change', event => {
      const index = Number(event.target.value);
      const item = state.refs[index];
      if (item && $('stress-ref-code')) { $('stress-ref-code').value = item.code; setStatus('已选择参考方法 ' + item.index + '。'); }
      else setStatus('已选择手动粘贴参考代码。');
    });
    $('stresscard')?.addEventListener('toggle', () => {
      if (!$('stresscard').open) return;
      if (typeof getMock === 'function' && getMock()) { syncProblem(problemId()); return; }
      if (!state.refsLoadedFor) loadReference(true);
    });
    syncState();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
  window.wbStressStart = start;
  window.wbStressSaveCase = saveCase;
  window.wbStressSyncProblem = syncProblem;
  window.wbStressLoadReference = loadReference;
  window.wbStressSyncState = syncState;
})();
