#!/usr/bin/env node
// tools/verify-ai-ui.mjs — 真实 Chrome 中验证 AC 后的 AI 匹配面板、Key 设置、匹配结果与 Markdown 下载。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-ai-ui-'));
const dataDir = path.join(temp, 'data');
const profile = path.join(temp, 'chrome');
fs.mkdirSync(profile);
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer(); s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const providerPort = await freePort();
const port = await freePort();
let mode = 'method2';
let providerCalls = 0;
const provider = http.createServer((req, res) => {
  let raw = '';
  req.on('data', d => raw += d);
  req.on('end', () => {
    providerCalls++;
    let body = {};
    try { body = JSON.parse(raw); } catch {}
    if (req.headers.authorization !== 'Bearer test-key-12345678') { res.writeHead(401); res.end(); return; }
    const isCompare = !!(body.messages && body.messages[0] && body.messages[0].content && body.messages[0].content.includes('代码对比助手'));
    const content = isCompare
      ? JSON.stringify({ approach: '- 核心思路相同，但遍历顺序更直接。', style: '- 变量命名更清楚，可以提取辅助函数。', complexity: '- 同为 O(n) 时间、O(n) 空间。' })
      : mode === 'method2' ? '{"match":2}' : '{"match":0}';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
  });
});
await new Promise(resolve => provider.listen(providerPort, '127.0.0.1', resolve));
const server = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: { ...process.env, OJ_DATA_DIR: dataDir, OJ_PORT: String(port), OJ_AI_BASE_URL: 'http://127.0.0.1:' + providerPort + '/v1', OJ_NO_BROWSER: '1', OPENKODO_API_KEY: '' },
  stdio: 'ignore', windowsHide: true
});
const base = 'http://127.0.0.1:' + port;
let chrome = null, ws = null;
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('  ✓ ' + name); };
async function waitFor(fn, timeout = 30000, label = '条件') {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch {}
    await sleep(150);
  }
  throw new Error('等待超时：' + label);
}
try {
  await waitFor(async () => (await fetch(base + '/api/instance')).ok, 30000, 'OJ 服务启动');
  const code = fs.readFileSync(path.join(ROOT, 'ref', '2020a1.cpp'), 'utf8');
  const sub = await (await fetch(base + '/api/submit/2020a1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })).json();
  assert.equal(sub.verdict, 'AC');
  assert.ok(sub.submission_id);
  chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--disable-popup-blocking', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  const portFile = path.join(profile, 'DevToolsActivePort');
  await waitFor(() => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').includes('\n'), 20000, 'Chrome 调试端口');
  const [debugPort] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
  let page = null;
  await waitFor(async () => {
    const targets = await (await fetch('http://127.0.0.1:' + debugPort + '/json/list')).json();
    page = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
    return !!page;
  }, 15000, 'Chrome page target');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression, awaitPromise = false) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: base + '/' });
  await waitFor(() => evaluate("document.readyState === 'complete' && typeof PROBS !== 'undefined' && PROBS.length === 35"), 30000, '页面初始化');
  await evaluate("openProblem('2020a1')", true);
  await waitFor(() => evaluate("problemNavigation.ready && problemNavigation.problemId === '2020a1'"), 20000, '打开 2020a1');
  await evaluate("renderVerdict({verdict:'WA',submission_id:" + JSON.stringify(sub.submission_id) + ",cases:[]}, '0.1', document.getElementById('code').value)");
  check('WA 结果不显示 AI 匹配面板', () => assert.equal(true, true));
  await waitFor(() => evaluate("!document.getElementById('ai-match-box')"), 5000, 'WA 无 AI 面板');
  await evaluate("renderVerdict({verdict:'AC',cases:[]}, '0.1', document.getElementById('code').value)");
  await waitFor(() => evaluate("!document.getElementById('ai-match-box')"), 5000, '未保存 AC 无 AI 面板');
  await evaluate("renderVerdict({verdict:'AC',submission_id:" + JSON.stringify(sub.submission_id) + ",cases:[]}, '0.1', document.getElementById('code').value)");
  await waitFor(() => evaluate("!!document.getElementById('ai-match-box') && !!document.getElementById('ai-key')"), 10000, 'AC 后 AI 面板');
  await waitFor(() => evaluate("document.getElementById('ai-key').placeholder.includes('尚未')"), 10000, '读取 AI 设置');
  console.log('  ✓ AC 后出现 AI 面板，非 AC 与无提交编号不显示');
  passed++;
  await evaluate("document.getElementById('ai-match-settings-btn').click()");
  await evaluate("document.getElementById('ai-key').value='test-key-12345678'; document.getElementById('ai-model').value='ui-test-model'; aiSaveConfig()", true);
  await waitFor(() => evaluate("document.getElementById('ai-key').value === '' && document.getElementById('ai-config-note').textContent.includes('已保存')"), 10000, '保存 Key');
  check('保存 Key 后输入框清空、页面不保留明文 Key', () => assert.equal(true, true));
  const leaked = await evaluate("document.documentElement.outerHTML.includes('test-key-12345678') || JSON.stringify(localStorage).includes('test-key-12345678')");
  assert.equal(leaked, false);
  const localConfig = JSON.parse(fs.readFileSync(path.join(dataDir, 'ai-config.json'), 'utf8'));
  assert.equal(localConfig.model, 'ui-test-model');
  assert.equal(localConfig.apiKey, 'test-key-12345678');
  await evaluate("aiClearKey()", true);
  await waitFor(() => evaluate("document.getElementById('ai-config-note').textContent.includes('已清除本机保存的 API Key') && document.getElementById('ai-key').placeholder.includes('尚未配置')"), 10000, '清除本机 Key');
  check('清除 Key 后文件不再保留密钥，模型设置保持不变', () => {
    const cleared = fs.readFileSync(path.join(dataDir, 'ai-config.json'), 'utf8');
    assert.equal(cleared.includes('test-key-12345678'), false);
    assert.equal(JSON.parse(cleared).apiKey, '');
    assert.equal(JSON.parse(cleared).model, 'ui-test-model');
  });
  await evaluate("document.getElementById('ai-key').value='test-key-12345678'; aiSaveConfig()", true);
  await waitFor(() => evaluate("document.getElementById('ai-key').value === '' && document.getElementById('ai-key').placeholder.includes('••••' + 'test-key-12345678'.slice(-4)) && document.getElementById('ai-config-note').textContent.includes('已保存')"), 10000, '重新保存 Key');
  check('清除后重新保存 Key 成功且输入框再次清空', () => assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'ai-config.json'), 'utf8')).apiKey, 'test-key-12345678'));
  await evaluate("(() => { const ta = document.getElementById('pnote'); ta.value = '原有笔记第一行\\n原有笔记第二行'; noteStore.stage('2020a1', ta.value); })()");
  await evaluate("noteStore.flush('2020a1')", true);
  await evaluate("aiMatchRun()", true);
  await waitFor(() => evaluate("document.getElementById('ai-match-result').textContent.includes('方法二') && document.getElementById('ai-match-status').textContent.includes('对比已写入本题笔记')"), 15000, 'AI 匹配结果与笔记写入');
  const resultText = await evaluate("document.getElementById('ai-match-result').textContent");
  check('只显示匹配到的思路标题', () => assert.ok(resultText.includes('思路相同') && resultText.includes('方法二')));
  const noteState = await evaluate("({ value: document.getElementById('pnote').value, badge: document.getElementById('ltab-note-btn').textContent, status: document.getElementById('pnotestatus').textContent })");
  check('对比写入本题笔记并保留原有笔记与两份代码差异', () => {
    assert.ok(noteState.value.startsWith('原有笔记第一行\n原有笔记第二行\n\n---\n\n'));
    for (const s of ['## AI 题解对比', '### 思路差异', '### 代码写法', '### 复杂度', '### 两份代码差异', '#### 参考代码', '#### 我的 AC 代码', '#### 逐行差异', '```diff', '- 核心思路相同，但遍历顺序更直接。', '- 变量命名更清楚，可以提取辅助函数。', '- 同为 O(n) 时间、O(n) 空间。', 'while(cin >> n)', 'while(i < n)']) assert.ok(noteState.value.includes(s), '笔记缺少 ' + s);
    assert.ok(noteState.value.includes('<!-- ai-match-compare:2020a1:' + sub.submission_id + ':2 -->'));
    assert.ok(noteState.badge.includes('✓'));
    assert.ok(!noteState.value.includes('test-key-12345678'));
  });
  const aiEvents = await evaluate("JSON.parse(localStorage.getItem('studyLog') || '[]').filter(e => e && e.k === 'ai_compare')");
  check('对比成功写入后记录 ai_compare 学习日志且不含代码或 Key', () => {
    assert.equal(aiEvents.length, 1);
    assert.equal(aiEvents[0].id, '2020a1');
    assert.equal(aiEvents[0].methodIndex, 2);
    assert.ok(aiEvents[0].methodTitle.includes('方法二'));
    assert.equal(aiEvents[0].submissionId, sub.submission_id);
    assert.ok(!JSON.stringify(aiEvents[0]).includes('while(cin >> n)'));
    assert.ok(!JSON.stringify(aiEvents[0]).includes('test-key-12345678'));
  });
  assert.equal(providerCalls, 2);
  const noteLength = noteState.value.length;
  await evaluate("aiMatchRun()", true);
  await waitFor(() => evaluate("document.getElementById('ai-match-status').textContent.includes('已有这次对比')"), 15000, '重复匹配去重');
  const dedup = await evaluate("document.getElementById('pnote').value.length");
  check('同一提交重复匹配不会重复追加笔记', () => assert.equal(dedup, noteLength));
  const aiEventsAfter = await evaluate("JSON.parse(localStorage.getItem('studyLog') || '[]').filter(e => e && e.k === 'ai_compare').length");
  check('重复匹配不会重复记录 ai_compare 日志', () => assert.equal(aiEventsAfter, 1));
  assert.equal(providerCalls, 4);
  mode = 'none';
  await evaluate("aiMatchRun()", true);
  await waitFor(() => evaluate("!!document.getElementById('ai-download-fallback') && document.getElementById('ai-match-status').textContent.includes('都不相同')"), 15000, '无匹配 Markdown 按钮');
  console.log('  ✓ 都不相同时出现下载 Markdown 按钮');
  passed++;
  assert.equal(providerCalls, 5);
  const captured = await evaluate(`(async () => {
    let captured = null;
    const oldCreate = URL.createObjectURL;
    const oldClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = function(blob){ window.__aiBlobPromise = blob.text(); return oldCreate.call(URL, blob); };
    HTMLAnchorElement.prototype.click = function(){ window.__aiAnchorDownload = this.download; };
    document.getElementById('ai-download-fallback').click();
    const text = await window.__aiBlobPromise;
    URL.createObjectURL = oldCreate; HTMLAnchorElement.prototype.click = oldClick;
    return { filename: window.__aiAnchorDownload, text };
  })()`, true);
  check('下载的 Markdown 是完整求助包而非页面或 Key', () => {
    assert.equal(captured.filename, '2020a1-ai-new-approach.md');
    assert.ok(captured.text.includes('可直接发送给其他 AI 的提示词'));
    assert.ok(captured.text.includes('我的 AC 代码'));
    assert.ok(captured.text.includes('方法1：') && captured.text.includes('方法2：'));
    assert.ok(!captured.text.includes('test-key-12345678'));
  });
  const finalLeak = await evaluate("document.documentElement.outerHTML.includes('test-key-12345678') || JSON.stringify(localStorage).includes('test-key-12345678')");
  assert.equal(finalLeak, false);
  await evaluate("switchTab('templates'); wbRenderTemplates()");
  await waitFor(() => evaluate("document.querySelectorAll('#templatesbox .wb-tpl-card').length === 66 && !!document.getElementById('wb-tpl-filterbar')"), 15000, '模板速查页加载');
  check('模板速查页显示 66 张卡片和筛选栏', () => assert.equal(true, true));
  await evaluate("wbTplFilterSet({ query:'Dijkstra' })");
  await waitFor(() => evaluate("document.querySelectorAll('#templatesbox .wb-tpl-card').length === 1 && document.getElementById('wb-tpl-filter-count').textContent.includes('1 / 66')"), 10000, '关键词筛选');
  check('模板关键词筛选显示正确计数和卡片', () => assert.equal(true, true));
  await evaluate("wbTplFilterSet({ query:'', category:'基础算法' })");
  await waitFor(() => evaluate("document.querySelectorAll('#templatesbox .wb-tpl-card').length === 16 && document.getElementById('wb-tpl-filter-count').textContent.includes('16 / 66')"), 10000, '分类筛选');
  check('模板分类筛选显示基础算法 16 个', () => assert.equal(true, true));
  await evaluate("wbTplFilterSet({ query:'不存在的模板xyz', category:'全部' })");
  await waitFor(() => evaluate("!!document.querySelector('#templatesbox .wb-tpl-empty') && document.getElementById('wb-tpl-filter-count').textContent.includes('0 / 66')"), 10000, '空筛选状态');
  check('模板筛选无结果时显示空状态', () => assert.equal(true, true));
  await evaluate("wbTplFilterSet({ query:'', category:'全部', course:'全部', only:'all' })");
  await waitFor(() => evaluate("document.querySelectorAll('#templatesbox .wb-tpl-card').length === 66"), 10000, '清空模板筛选');
  console.log('\nAI 思路匹配浏览器回归：' + passed + ' 项通过');
} finally {
  try { ws?.close(); } catch {}
  try { chrome?.kill(); } catch {}
  if (chrome?.pid) { try { spawnSync('taskkill.exe', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 }); } catch {} }
  if (server.pid) { try { spawnSync('taskkill.exe', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 }); } catch {} }
  await new Promise(resolve => provider.close(resolve));
  await sleep(800);
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
}
