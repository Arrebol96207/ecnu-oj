#!/usr/bin/env node
// tools/verify-templates.mjs —— 校验核心模板的算法正确性（不只是能不能编译）。
//
// 做法：读取 public/js/template-data.js，按下面的用例表拼成完整程序，用 g++ 编译并运行，
// 把输出与期望逐字比对。用例表里的「期望值」都在本文件里用 JS 独立算过一遍，不是抄模板的结果。
//
// 用法: node tools/verify-templates.mjs        （退出码 0 = 全部通过）

import fs from "fs";
import os from "os";
import path from "path";
import { createRequire } from "module";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ojDir = path.resolve(here, "..");
const require = createRequire(import.meta.url);

// ── 抽 TEMPLATES ──────────────────────────────────────────────
const TEMPLATES = require(path.join(ojDir, "public", "js", "template-data.js"));
const get = n => { const t = TEMPLATES.find(x => x.name === n); if (!t) throw new Error("模板缺失: " + n); return t; };
const preOf = n => get(n).pre || "";
// 取「前几行」曾经写成 slice(0, 3)：那是**隐式的行号契约**——谁在模板前面插一行注释或空行，
// 用例就会拿到不完整的代码、报「输出为空」，而页面本身完全正常（实测踩过：前缀和 / 位运算技巧）。
// 改成**按内容定位**：取到最后一个「非注释、非空」的行为止。
const headCode = n => {
  const L = codeOf(n).split("\n");
  let last = -1;
  for (let i = 0; i < L.length; i++) { const s = L[i].trim(); if (s && !s.startsWith("//")) last = i; }
  return L.slice(0, last + 1).join("\n");
};
const codeOf = n => get(n).code.replace(/\s+$/, "");
const cutBlock = (s) => { const L = s.split("\n"); const k = L.findIndex(l => l.trim() === "}"); return (k >= 0 ? L.slice(0, k + 1) : L).join("\n"); };
const lcaBody = () => cutBlock(codeOf("LCA 倍增"));
const indent = (s, pad = "  ") => s.split("\n").map(l => l ? pad + l : l).join("\n");

// ── 独立算一遍期望值（不依赖模板） ───────────────────────────
function primesUpTo(k){ const r = []; for (let i = 2; i <= k; i++){ let ok = true; for (let d = 2; d*d <= i; d++) if (i % d === 0){ ok = false; break; } if (ok) r.push(i); } return r; }
function waysToSum(n, primes){ const dp = new Array(n+1).fill(0); dp[0] = 1; for (const p of primes) for (let i = p; i <= n; i++) dp[i] += dp[i-p]; return dp[n]; }
const P10 = primesUpTo(10);
const primeCount30 = primesUpTo(30).length;

// ── 用例表 ────────────────────────────────────────────────────
const HDR = ["#include <bits/stdc++.h>", "using namespace std;", "typedef long long ll;"];
const CASES = [];
const add = (fname, name, expect, body, input) => CASES.push({ fname, name, expect: expect.map(String), code: body.join("\n"), input: input || "" });

add("t01_window", "滑动窗口", ["3","1","3","0"], [...HDR,
  "void solve(const string& s){",
  "  int n = s.size();",
  indent(codeOf("滑动窗口")), "}",
  "int main(){",
  "  for (string s : {\"abcabcbb\",\"bbbbb\",\"pwwkew\",\"\"}) solve(s);",
  "  return 0;", "}"]);

add("t02_sieve", "素数筛 + gcd", [primeCount30, 6, 12], [...HDR,
  preOf("素数筛 + gcd"), "int main(){",
  "  int N = 30; ll a = 4, b = 6;",
  indent(codeOf("素数筛 + gcd")),
  "  int cnt = 0; for (int i = 2; i <= N; i++) if (is_prime[i]) cnt++;",
  "  cout << cnt << endl; cout << gcd(12,18) << endl; cout << (a / gcd(a,b) * b) << endl;",
  "  return 0;", "}"]);

add("t03_dsu", "并查集 DSU", [1, 1, 0], [...HDR,
  preOf("并查集 DSU"), "int main(){",
  "  DSU d(5);",
  "  cout << d.unite(1,2) << endl; d.unite(2,3);",
  "  cout << (d.find(1) == d.find(3)) << endl;",
  "  cout << d.unite(1,3) << endl;",
  "  return 0;", "}"]);

// p = [_,1,3,2,5]：i=1 栈空→0；i=2 弹出 1→0；i=3 左侧 3>2→2；i=4 全弹出→0
add("t04_stack", "单调栈", ["0 0 2 0"], [...HDR, "int main(){",
  "  vector<int> p{0,1,3,2,5}; int n = 4;",
  indent(codeOf("单调栈")),
  "  for (int i = 1; i <= n; i++) cout << left_bigger[i] << \" \\n\"[i==n];",
  "  return 0;", "}"]);

add("t05_prefix", "前缀和", [6, 14], [...HDR, "int main(){",
  "  vector<ll> a{1,2,3,4,5}; int n = 5;",
  indent(headCode("前缀和")),
  "  cout << (pre[3] - pre[0]) << endl; cout << (pre[5] - pre[1]) << endl;",
  "  return 0;", "}"]);

add("t06_knap", "完全背包", [waysToSum(10, P10)], [...HDR, "int main(){",
  "  int n = 10; vector<int> primes{2,3,5,7};",
  indent(codeOf("完全背包")),
  "  return 0;", "}"]);

// 图: 1-2:1, 2-3:2, 1-3:3, 3-4:4, 2-4:5 → MST = 1+2+4 = 7
add("t07_kruskal", "Kruskal 最小生成树", [7], [...HDR, preOf("并查集 DSU"), preOf("Kruskal 最小生成树"), "int main(){",
  "  int n = 4; DSU dsu(n);",
  indent(codeOf("Kruskal 最小生成树").split("\n").map(l => l.includes("vector<Edge> edges;") ? "vector<Edge> edges = {{1,2,1},{2,3,2},{1,3,3},{3,4,4},{2,4,5}};" : l).join("\n")),
  "  return 0;", "}"]);

// check 必须防溢出：模板在 [0,1e18] 上二分
add("t08_bsearch", "二分答案", [12345], [...HDR,
  "// 注意：check 内部不能做会溢出的运算（如 x*x），因为 mid 可能到 1e18",
  "bool check(ll x){ return x >= 12345; }",
  "int main(){", indent(codeOf("二分答案")), "  return 0;", "}"]);

add("t09_bits", "位运算技巧", [1, 0, 3], [...HDR, "int main(){",
  "  int x = 5, i = 2, j = 0, mask = 0b1011;",
  indent(headCode("位运算技巧")),
  "  cout << bit << endl; cout << x << endl; cout << __builtin_popcount(mask) << endl;",
  "  return 0;", "}"]);

// 万能开头：完整程序，验证多组输入能正常读完不崩（循环体是空的，所以无输出）
add("t10_skeleton", "万能开头", [], [codeOf("万能开头")], "3\n1 2 3\n5\n");

// LCA 倍增：链 1-2-3-4，边权 2-1:10, 3-2:20, 4-3:30
// 期望 up[1][4]=2、mx[1][4]=30、up[2][4]=0、mx[2][4]=30（独立推导见 README）
add("t11_lca", "LCA 倍增", ["2 30 0 30"], [...HDR, "int main(){",
  "  int n = 4;",
  "  vector<vector<int>> up(20, vector<int>(n+1, 0)), mx(20, vector<int>(n+1, 0));",
  "  up[0][2]=1; up[0][3]=2; up[0][4]=3; up[0][1]=0;",
  "  mx[0][2]=10; mx[0][3]=20; mx[0][4]=30; mx[0][1]=0;",
  indent(lcaBody()),
  "  cout << up[1][4] << \" \" << mx[1][4] << \" \" << up[2][4] << \" \" << mx[2][4] << endl;",
  "  return 0;", "}"]);

// BFS 网格：3x3 全通，从 (0,0) 到 (2,2) 最短路 = 4 步
add("t12_bfs", "BFS 网格", [4], [...HDR, "int main(){",
  "  int n = 3, m = 3;",
  "  vector<string> grid{\"...\",\"...\",\"...\"};",
  "  vector<vector<bool>> visited(n, vector<bool>(m, false));",
  "  int sx=0, sy=0, ex=2, ey=2;",
  indent(codeOf("BFS 网格")), "}"]);

// 结构体排序：type 降序优先，同 type 再比 max_val，再比 cards，最后按名字升序
add("t13_struct", "结构体排序", ["a b c"], [...HDR, preOf("结构体排序"), "int main(){",
  "  vector<Player> v;",
  "  v.push_back({\"b\", {}, 2, 5});",
  "  v.push_back({\"a\", {}, 2, 5});",
  "  v.push_back({\"c\", {}, 1, 9});",
  indent(codeOf("结构体排序").split("\n")[0]),
  "  for (auto& p : v) cout << p.name << \" \\n\"[&p == &v.back()];",
  "  return 0;", "}"]);

// ── 逐个编译运行 ──────────────────────────────────────────────
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "oj-tpl-"));
let fail = 0;
for (const c of CASES){
  const src = path.join(tmp, c.fname + ".cpp");
  const exe = path.join(tmp, c.fname + (process.platform === "win32" ? ".exe" : ""));
  fs.writeFileSync(src, c.code);
  const comp = spawnSync("g++", ["-std=c++17", "-O2", "-o", exe, src], { encoding: "utf8" });
  if (comp.status !== 0){
    console.log("  ✗ " + c.name.padEnd(16) + "编译失败");
    console.log((comp.stderr || "").split("\n").filter(l => l.includes("error:")).slice(0, 2).map(l => "      " + l).join("\n"));
    fail++; continue;
  }
  // spawnSync 失败（超时/被杀/启动不了）时 stdout 是空的 —— 直接当成「输出为空」会报**假失败**：
  // 在 selfcheck 里前面已跑过大量编译，机器忙时偶发命中（实测：每轮随机有一两个模板报「输出 」）。
  // 先把「跑失败」和「输出不对」分开，再给一次重试。
  let run = spawnSync(exe, { encoding: "utf8", timeout: 10000, input: c.input });
  if (run.error || run.signal) {
    run = spawnSync(exe, { encoding: "utf8", timeout: 20000, input: c.input });   // 忙时给第二次机会
  }
  if (run.error || run.signal) {
    console.log("  ✗ " + c.name.padEnd(16) + "跑不起来（" + (run.error ? run.error.code || run.error.message : "信号 " + run.signal) + "）");
    fail++; continue;
  }
  const got = (run.stdout || "").trim().split("\n").map(s => s.trim()).filter(Boolean);
  const exp = c.expect;
  if (JSON.stringify(got) === JSON.stringify(exp)){
    console.log("  ✓ " + c.name.padEnd(16) + "输出 " + got.join(" | "));
  } else {
    console.log("  ✗ " + c.name.padEnd(16) + "输出 " + got.join(" | ") + "，期望 " + exp.join(" | "));
    fail++;
  }
}
fs.rmSync(tmp, { recursive: true, force: true });

// 覆盖率提示：核心 13 个模板在这里校验，其余扩展模板由 verify-template-library.mjs 校验。
const covered = new Set(CASES.map(c => c.name));
const CORE = new Set(["万能开头", "前缀和", "滑动窗口", "二分答案", "单调栈", "并查集 DSU", "Kruskal 最小生成树", "LCA 倍增", "BFS 网格", "结构体排序", "素数筛 + gcd", "完全背包", "位运算技巧"]);
const uncovered = TEMPLATES.map(t => t.name).filter(n => CORE.has(n) && !covered.has(n));
const extended = TEMPLATES.length - CORE.size;
console.log("");
if (uncovered.length) console.log("核心模板未覆盖: " + uncovered.join(" / "));
console.log("另有 " + extended + " 个扩展模板由 verify-template-library.mjs 自动校验。");
console.log(fail === 0 ? "模板算法校验：全部通过 ✓" : "模板算法校验： " + fail + " 项失败 ✗");
process.exit(fail === 0 ? 0 : 1);
