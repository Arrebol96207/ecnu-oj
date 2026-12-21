#!/usr/bin/env node
// tools/verify-links.mjs —— 校验「链接」页的 52 条外部题链。
//
// 默认只做**离线**检查（不需要网络，selfcheck 里跑的就是这个）：
//   · 每条都有 lcid / name / url，URL 合法且是 https
//   · 洛谷链接的 P 编号必须和 URL 里的 /problem/Pxxxx 一致
//   · LeetCode 链接的编号不能指向同一个 slug（会说明至少一条是错的）
//   · 同一 URL 出现多次时，若不是「某周用洛谷替代 + 随时补充」这种有意重复，就报出来
//
// 加 --online 会真的去抓每个 LeetCode 页面，把 <title> 里的题号与我们的编号比对 ——
// 这是唯一能发现「slug 写错指到别的题」的办法（离线查不出来）。需要网络，较慢（约 10 秒）。
// 本轮就是靠它发现 LC 1135 的名字写成了「联通」（官方是「连通」）。
//
// 用法: node tools/verify-links.mjs [--online]

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ojDir = path.resolve(here, "..");
const online = process.argv.includes("--online");
const groups = JSON.parse(fs.readFileSync(path.join(ojDir, "links.json"), "utf8"));
const items = [];
for (const g of groups) for (const it of (g.items || [])) items.push({ ...it, group: g.group });

let fail = 0;
const bad = msg => { console.log("  ✗ " + msg); fail++; };

// ① 字段与 URL 形状
for (const it of items){
  if (!it.lcid || !it.name || !it.url) { bad("字段缺失: " + JSON.stringify(it).slice(0, 60)); continue; }
  let u;
  try { u = new URL(it.url); } catch { bad(it.lcid + " URL 非法: " + it.url); continue; }
  if (u.protocol !== "https:") bad(it.lcid + " 不是 https: " + it.url);
}
console.log("  · 链接总数 " + items.length + "（LeetCode " + items.filter(x => x.lcid.startsWith("LC")).length + " / 洛谷 " + items.filter(x => x.lcid.startsWith("P")).length + "）");

// ② 洛谷：lcid 的 P 编号必须与 URL 一致
let lgOk = 0;
for (const it of items.filter(x => x.lcid.startsWith("P"))){
  const m = /\/problem\/(P\d+)/i.exec(it.url);
  if (!m) { bad(it.lcid + " URL 里找不到 P 编号: " + it.url); continue; }
  if (m[1].toUpperCase() !== it.lcid.toUpperCase()) bad(it.lcid + " 与 URL 不一致: " + m[1]);
  else lgOk++;
}

// ③ LeetCode：一个 slug 只能对应一个编号
const bySlug = {};
for (const it of items.filter(x => x.lcid.startsWith("LC"))){
  const slug = new URL(it.url).pathname;
  (bySlug[slug] = bySlug[slug] || []).push(it.lcid);
}
const slugClash = Object.entries(bySlug).filter(([, v]) => v.length > 1);
for (const [slug, ids] of slugClash) bad("同一 slug 被多个编号引用: " + slug + " ← " + ids.join(","));
const lcOk = Object.keys(bySlug).length;

// ④ 重复 URL：只有「同一道题在不同周出现」才算有意，这里只提示不判失败
const byUrl = {};
for (const it of items) (byUrl[it.url] = byUrl[it.url] || []).push(it);
const dups = Object.entries(byUrl).filter(([, v]) => v.length > 1);
for (const [url, v] of dups){
  const names = [...new Set(v.map(x => x.name))];
  // 同一道题在不同小节出现是**有意的**（比如「洛谷补充」里放几道随时能练的），
  // 于是名字必须一致——名字不一致会让人以为是两道不同的题。
  console.log("  · 重复链接（" + v.length + " 次）: " + v[0].lcid + " " + names.join(" / ") +
    (names.length > 1 ? "  ← ⚠ 名字不一致（同一 URL 同一道题，名字应当统一）" : "  ← 有意复用（同一道题出现在多个小节），已统一命名"));
  // 名字不一致要**判失败**：同一个 URL 就是同一道题，两个名字会让人以为是两道题（实测踩过：
  // P1443 一处叫「马的遍历（洛谷）」、另一处叫「马的遍历」）。
  if (names.length > 1) { bad("同一 URL 的名字不一致（" + v[0].lcid + "）：" + names.join(" / ")); }

// ⑤ note 里如果指引了别的题（如「会员题，可用洛谷 P1443 替代」），那个目标必须**真的在页面里**。
// 否则用户照着提示去找，会发现根本没有替代题 —— 这种「空指引」比没有提示更让人困惑。
// 实测：两条这样的说明（LC 490 → P1443、LC 1135 → P3366）都是有效的，但以前没有东西守着。
for (const it of items) {
  const note = String(it.note || "");
  for (const m of note.matchAll(/([A-Z]\d+)\s*替代/g)) {
    const target = m[1];
    if (!items.some(x => x.lcid === target || String(x.lcid).replace(/\s+/g, "") === target)) {
      bad("note 指引的替代题不存在：" + it.lcid + " 的说明里提到 " + target + "，但页面里没有这一条");
    }
  }
}
}

console.log("  " + (fail === 0 ? "✓" : "✗") + " 离线检查: " + (items.length - fail) + "/" + items.length + " 条通过（洛谷编号一致 " + lgOk + "，唯一 slug " + lcOk + "）");

// ⑤ 可选：联网核对题号
if (online){
  console.log("  · 联网核对 " + items.filter(x => x.lcid.startsWith("LC")).length + " 条 LeetCode 链接的题号…");
  const lcItems = items.filter(x => x.lcid.startsWith("LC"));
  const check = async it => {
    const r = await fetch(it.url, { headers: { "user-agent": "Mozilla/5.0 oj-link-check" } });
    const html = await r.text();
    const m = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    const title = m ? m[1].trim() : "";
    const num = (title.match(/^(\d+)\./) || [])[1] || "?";
    const official = title.replace(/^\d+\.\s*/, "").replace(/\s*-\s*力扣（LeetCode）\s*$/, "").trim();
    return { it, num, official };
  };
  let numOk = 0, nameDiff = [];
  for (let i = 0; i < lcItems.length; i += 12){
    const chunk = await Promise.all(lcItems.slice(i, i + 12).map(it => check(it).catch(e => ({ it, num: "ERR", official: String(e.message || e).slice(0, 30) }))));
    for (const c of chunk){
      if (c.num === c.it.lcid.slice(3)) numOk++;
      else bad(c.it.lcid + " 题号不符: 页面 title 显示 " + c.num);
      if (c.official && c.it.name !== c.official) nameDiff.push(c.it.lcid + " 我们的「" + c.it.name + "」/ 官方「" + c.official + "」");
    }
  }
  console.log("  " + (numOk === lcItems.length ? "✓" : "✗") + " 题号核对: " + numOk + "/" + lcItems.length + " 条与 LeetCode 页面一致");
  if (nameDiff.length){
    console.log("  · 名字与官方不同（缩写可以接受，笔误要改）:");
    nameDiff.forEach(s => console.log("      " + s));
  }
} else {
  console.log("  · 跳过联网核对（加 --online 可以把每条链接的题号与 LeetCode 页面比对）");
}

console.log(fail === 0 ? "链接校验：全部通过 ✓" : "链接校验： " + fail + " 项失败 ✗");
process.exit(fail === 0 ? 0 : 1);