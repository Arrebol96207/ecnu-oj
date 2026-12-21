// tools/screenshot.mjs — 用 Chrome DevTools Protocol 打开真实页面，可执行 JS 后截图
// 用法: node tools/screenshot.mjs <url> <out.png> [注入JS] [等待ms] [宽] [高]
//   node tools/screenshot.mjs "http://127.0.0.1:8207/#2020a1" shot.png
//   node tools/screenshot.mjs "http://127.0.0.1:8207/" shot.png "document.title" 3000 820 900
//   第 3 个参数也可以是某个 .js 文件路径（长脚本建议写成文件，避免被 shell 拆坏）
//   设 SHOT_PROFILE=<dir> 可复用同一个 Chrome profile（用于验证 localStorage 持久化等跨次行为）
//   设 SHOT_KEYS="Tab,Tab,ArrowRight" 可在页面加载后派发真实按键（用于验证 :focus-visible、键盘操作）
// 说明: 改完 UI 用它做视觉验收（比只读 CSS 可靠）。需要本机装了 Chrome。
import { spawn, spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

const [url, out, evalJs, waitMsRaw, wRaw, hRaw] = process.argv.slice(2);
if (!url || !out) { console.error("用法: node tools/screenshot.mjs <url> <out.png> [注入JS] [等待ms] [宽] [高]"); process.exit(2); }
const waitMs = Number(waitMsRaw) || 800;
const W = Number(wRaw) || 1440, H = Number(hRaw) || 1600;
const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const port = 9333 + Math.floor(Math.random() * 200);
const profile = process.env.SHOT_PROFILE || path.join(os.tmpdir(), "oj-cdp-" + port);
if (!process.env.SHOT_PROFILE) fs.rmSync(profile, { recursive: true, force: true });


// ── 进程/目录清理 ──────────────────────────────────────────────
// 踩过的坑：这个脚本被中途 kill（或 run_in_background 被取消）时，
// Chrome 及其子进程和临时 profile 会留在机器上。攒够几次之后新起的
// Chrome 会卡住不返回（实测积到 16 个 chrome 进程时截图直接挂死）。
// 所以：① 退出时树杀（taskkill /T 连子进程一起）；② 启动时扫掉上次的残留。
function killTree(pid){
  if (!pid) return;
  // 必须同步：异步 taskkill 还没干完就去删 profile，Chrome 句柄仍在 → 删不掉
  try { spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", timeout: 8000 }); } catch {}
}
function sweepStaleProfiles(){
  try {
    for (const name of fs.readdirSync(os.tmpdir())) {
      if (name.indexOf("oj-cdp-") === 0) {
        try { fs.rmSync(path.join(os.tmpdir(), name), { recursive: true, force: true }); } catch {}
      }
    }
  } catch {}
}
sweepStaleProfiles();

let chromePid = null;
let cleaned = false;
function cleanupAll(){
  if (cleaned) return; cleaned = true;
  try { killTree(chromePid); } catch {}
  // Chrome 退出后句柄释放有延迟，删不掉就重试几次
  for (let i = 0; i < 5; i++) {
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
    if (!fs.existsSync(profile)) return;
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); } catch {}
  }
}
process.on("exit", cleanupAll);
process.on("SIGINT", function(){ cleanupAll(); process.exit(130); });
process.on("SIGTERM", function(){ cleanupAll(); process.exit(143); });
const proc = spawn(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars",
  "--remote-debugging-port=" + port, "--user-data-dir=" + profile, "about:blank"], { stdio: "ignore" });
chromePid = proc.pid;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let wsUrl = null;
for (let i = 0; i < 60 && !wsUrl; i++) {
  try { const r = await fetch("http://127.0.0.1:" + port + "/json/list"); const l = await r.json();
    const p = l.find(t => t.type === "page"); if (p) wsUrl = p.webSocketDebuggerUrl; } catch {}
  if (!wsUrl) await sleep(250);
}
if (!wsUrl) { console.error("连不上 Chrome 调试端口"); cleanupAll(); process.exit(1); }
const ws = new WebSocket(wsUrl);
let id = 0; const pending = new Map();
ws.addEventListener("message", ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
await new Promise((res, rej) => { ws.addEventListener("open", res); ws.addEventListener("error", rej); });
const send = (method, params = {}) => new Promise(res => { const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url });
await sleep(waitMs);
if (process.env.SHOT_KEYS) {   // 例如 SHOT_KEYS="Tab,Tab" —— 用真实按键事件驱动（:focus-visible 只对真实键盘生效）
  for (const k of process.env.SHOT_KEYS.split(",")) {
    const name = k.trim();
    const code = { Tab: "Tab", Enter: "Enter", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", Escape: "Escape" }[name] || name;
    const vk = { Tab: 9, Enter: 13, ArrowLeft: 37, ArrowRight: 39, Escape: 27 }[name] || 0;
    await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: name, code: code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await sleep(250);
  }
}
let evalCode = evalJs;
if (evalJs && /\.js$/.test(evalJs) && fs.existsSync(evalJs)) evalCode = fs.readFileSync(evalJs, "utf8");
if (evalCode) {
  const r = await send("Runtime.evaluate", { expression: evalCode, awaitPromise: true, returnByValue: true });
  console.log("eval:", JSON.stringify(r.result && r.result.result ? r.result.result.value : r.result));
  await sleep(1200);
}
if (process.env.SHOT_RELOAD) {   // 强制真实刷新，验证「刷新后仍生效」
  await send("Page.reload", { ignoreCache: true });
  await sleep(3500);
  const r2 = await send("Runtime.evaluate", { expression: process.env.SHOT_AFTER || "1", awaitPromise: true, returnByValue: true });
  console.log("after-reload:", JSON.stringify(r2.result && r2.result.result ? r2.result.result.value : r2.result));
}
const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
if (!shot.result || !shot.result.data) { console.error("截图失败"); ws.close(); cleanupAll(); process.exit(1); }
fs.writeFileSync(out, Buffer.from(shot.result.data, "base64"));
console.log("saved:", out, fs.statSync(out).size, "bytes", W + "x" + H);
try { await send("Browser.close"); } catch {}
ws.close();
await sleep(400);
cleanupAll();
process.exit(0);