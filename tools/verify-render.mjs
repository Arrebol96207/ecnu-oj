#!/usr/bin/env node
// tools/verify-render.mjs —— 用 35 道真题的题面验证「Markdown 渲染器不丢内容」。
//
// 为什么需要它：audit-problems.mjs 校验的是**数据**（JSON 结构、样例与 tests[0] 一致），
// 但「数据完好」不等于「渲染出来还在」——比如某个小节没被渲染、列表项被吞掉、代码块数对不上。
// 这个脚本把 index.html 里的 md() 抽出来，对全部 35 道题跑一遍，检查：
//   1. 源里每个 ## 小节都出现在渲染结果的 <h2> 里（「样例」小节由 dropSample 主动移除，跳过）
//   2. 正文里每条列表项的文本都还在（归一化后比对，容忍 ^ 转上标、行内代码转义等）
//   3. 代码块数量一致；各种标签成对出现；没有残留的内部占位符
//   4. 数据护栏：正文里不出现「< 紧跟字母」——那会被浏览器当成标签开始
// 最后还会**故意把渲染器弄坏**（删掉 li / 删掉 h2 / 注入占位符），确认上面这些检查真的能抓到问题。
//
// 用法: node tools/verify-render.mjs        （退出码 0 = 全部通过）

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ojDir = path.resolve(here, "..");
const html = fs.readFileSync(path.join(ojDir, "public", "index.html"), "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const lines = script.split("\n");
// 按「行首 function xxx(」定位到「单独一行 }」——brace 计数会被字符串里的 { 骗到
function grabFn(name){
  const s = lines.findIndex(l => l.startsWith("function " + name + "("));
  if (s < 0) return null;
  for (let i = s; i < lines.length; i++) if (lines[i] === "}") return lines.slice(s, i + 1).join("\n");
  return null;
}
const need = ["esc", "hlCpp", "supify", "md"];
for (const n of need) if (!grabFn(n)) { console.error("index.html 里找不到函数 " + n); process.exit(2); }
const mdReal = new Function(need.map(grabFn).join("\n") + "\nreturn md;")();

const stripTags = s => String(s)
  .replace(/<\/?[a-zA-Z!][^>]*>/g, "")            // 只去真标签："x < y" 里的 < 不能被吃掉
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const norm = s => stripTags(s).replace(/\^/g, "").replace(/\s+/g, "");   // 上标把 ^ 吃掉了
const stripFences = s => s.replace(/```[\s\S]*?```/g, "");

const probDir = path.join(ojDir, "problems");
const ids = fs.readdirSync(probDir).filter(f => f.endsWith(".json")).map(f => f.slice(0, -5)).sort();

function auditSrc(src, md){
  const r = md(src, { dropSample: true, wantNote: true });
  const h = typeof r === "string" ? r : r.html;
  const plainNorm = norm(h);
  const probs = [];
  if (/[\u0000\u0001]/.test(h)) probs.push("残留内部占位符");
  const prose = stripFences(src);
  for (const m of prose.matchAll(/^(#{2,3})\s+(.+?)\s*$/gm)){
    const tag = m[1].length === 3 ? "h3" : "h2";
    const hd = m[2].trim();
    if (hd === "样例") continue;
    if (!h.includes("<" + tag + ">" + hd + "</" + tag + ">")) probs.push("缺小节: " + hd);
  }
  for (const m of prose.matchAll(/^\s*-\s+(.+?)\s*$/gm)){
    const b = norm(m[1].replace(/\*\*/g, "").replace(/`/g, ""));
    if (b.length > 8 && !plainNorm.includes(b)) probs.push("丢列表项: " + m[1].slice(0, 22));
  }
  // 代码块数量要从**未剥掉围栏的原文**里数：prose 是 stripFences 之后的，数出来恒为 0。
  // （原来的写法只在「题面里没有代码块」时成立——题面确实只有样例那段围栏，而样例已被去掉；
  //   一旦开始审计题解（## 参考实现 后面就有代码块），它就立刻误报。）
  const srcNoSample = src.replace(/^##\s*样例\s*$[\s\S]*?(?=^##\s|\Z)/m, "");
  const fences = (srcNoSample.match(/```/g) || []).length / 2;
  const pres = (h.match(/<pre>/g) || []).length;
  if (fences !== pres) probs.push("代码块数不符 源" + fences + "/渲染" + pres);
  // ^ 必须真的被转成上标：norm() 会把 ^ 去掉，所以「某个 10^6 完全没转」在文本比对上
  // 看不出任何差异（两边一样），这条检查抓不到。这里单独数一遍。
  //   源文里的 ^ 个数（去代码块后）应等于渲染出的 <sup> 个数。
  // 只数**行内代码之外**的 ^：`x ^= ...` 这种是 C++ 异或、必须原样保留。
  //   （第一版没排除，于是 2020b5/2022-6/2025-1 三题的题解被误报——那些 ^ 都在反引号里。）
  const proseNoCode = prose.replace(/`[^`\n]*`/g, "");
  const carets = (proseNoCode.match(/\^/g) || []).length;
  const sups = (h.match(/<sup>/g) || []).length;
  if (carets !== sups) probs.push("上标没转全 源 ^" + carets + "/渲染 <sup>" + sups);
  for (const tag of ["pre","code","ul","ol","li","h2","sup","strong"]){
    const o = (h.match(new RegExp("<" + tag + ">", "g")) || []).length;
    const c = (h.match(new RegExp("</" + tag + ">", "g")) || []).length;
    if (o !== c) probs.push(tag + " 不配平 " + o + "/" + c);
  }
  if (/<[a-zA-Z/!]/.test(prose)) probs.push('正文含疑似标签的 "<"');
  return probs;
}

function srcOf(id, part){
  const p = JSON.parse(fs.readFileSync(path.join(probDir, id + ".json"), "utf8"));
  const all = p.statement_md || "";
  const i = all.search(/^##\s*参考实现/m);
  if (part === "ref") return i >= 0 ? all.slice(i) : "";
  return i >= 0 ? all.slice(0, i) : all;
}

let fail = 0;
for (const id of ids){
  const pr = auditSrc(srcOf(id, "stmt"), mdReal);
  if (pr.length){ console.log("  ✗ 题面 " + id + ": " + pr.join("; ")); fail++; }
}
console.log("  " + (fail === 0 ? "✓" : "✗") + " 题面渲染完整性: " + ids.length + " 道题，问题 " + fail + " 道");

// 题解区（## 参考实现 之后的「思路 / 复杂度 / 易错点」）同样要**一字不丢**地渲染出来。
// 内容量大、层级更深（有序列表、行内代码、加粗混排），最容易出现列表项被吞、代码块数不符。
let refFail = 0;
for (const id of ids){
  const src = srcOf(id, "ref");
  if (!src) { console.log("  ✗ 题解 " + id + ": 没有参考实现小节"); refFail++; continue; }
  const pr = auditSrc(src, mdReal);
  // 除了「渲染不丢内容」，还要确认题解**确实写了**这三节（否则空内容也能"通过"）。
  for (const sec of ["## 思路", "## 复杂度", "## 易错点"]) {
    if (!src.includes(sec)) pr.push("缺 " + sec);
  }
  const rr = mdReal(src, { wantNote: true });
  const rh = typeof rr === "string" ? rr : rr.html;
  if ((rh.match(/<li>/g) || []).length < 3) pr.push("题解里的条目太少（<li> " + (rh.match(/<li>/g) || []).length + " 个）");
  if (pr.length){ console.log("  ✗ 题解 " + id + ": " + pr.join("; ")); refFail++; }
}
console.log("  " + (refFail === 0 ? "✓" : "✗") + " 题解渲染完整性: " + ids.length + " 道题，问题 " + refFail + " 道");
fail += refFail;

// ── 验证「这套检查本身」有效：故意把渲染器弄坏，看能否被检出 ──
const wrap = f => (s, o) => { const r = mdReal(s, o); const h = f(typeof r === "string" ? r : r.html); return typeof r === "string" ? h : Object.assign({}, r, { html: h }); };
const breakers = [
  ["删掉所有 <li>", h => h.replace(/<li>[\s\S]*?<\/li>/g, ""), 30],
  ["删掉所有 <h2>", h => h.replace(/<h2>[\s\S]*?<\/h2>/g, ""), 35],
  ["注入占位符", h => h.replace(/<p>/g, "<p>\u0000"), 35],
];
let selfFail = 0;
for (const [label, f, minHit] of breakers){
  const md = wrap(f);
  const hit = ids.filter(id => auditSrc(srcOf(id, "stmt"), md).length > 0 || auditSrc(srcOf(id, "ref"), md).length > 0).length;
  const ok = hit >= minHit;
  if (!ok) selfFail++;
  console.log("  " + (ok ? "✓" : "✗") + " 检查有效性（" + label + "）: 检出 " + hit + "/" + ids.length + "（要求 ≥" + minHit + "）");
}

const total = fail + selfFail;
console.log(total === 0 ? "题面+题解渲染校验：全部通过 ✓" : "题面+题解渲染校验： " + total + " 项失败 ✗");
process.exit(total === 0 ? 0 : 1);
