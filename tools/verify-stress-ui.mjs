#!/usr/bin/env node
// tools/verify-stress-ui.mjs — 真实 Chrome 中验证对拍中心：参考代码加载、发现反例、保存用例本、
// 无差异完成、暂停/继续、停止、生成器超限与模考锁定。独立数据目录，不接触用户数据。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-stress-ui-'));
const dataDir = path.join(temp, 'data');
const profile = path.join(temp, 'chrome');
fs.mkdirSync(profile);
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer(); s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const port = await freePort();
const env = { ...process.env, OJ_DATA_DIR: dataDir, OJ_PORT: String(port), OJ_NO_BROWSER: '1', OPENKODO_API_KEY: '' };
const pathSep = process.platform === 'win32' ? ';' : ':';
if (process.platform === 'win32' && fs.existsSync('C:\\msys64\\mingw64\\bin')) env.PATH = 'C:\\msys64\\mingw64\\bin' + pathSep + (env.PATH || env.Path || '');
const server = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore', windowsHide: true });
const base = 'http://127.0.0.1:' + port;
let chrome = null, ws = null;
let passed = 0;
const netStats = { run: 0, submit: 0 };
const resetNet = () => { netStats.run = 0; netStats.submit = 0; };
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
  const exceptions = [];
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'exception');
    if (msg.method === 'Network.requestWillBeSent') {
      const url = msg.params.request.url || '';
      if (url.includes('/api/run/')) netStats.run++;
      else if (url.includes('/api/submit/') || url.includes('/api/retest/')) netStats.submit++;
    }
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
  await send('Network.enable');
  await send('Page.navigate', { url: base + '/' });
  await waitFor(() => evaluate("document.readyState === 'complete' && typeof PROBS !== 'undefined' && PROBS.length === 35"), 30000, '页面初始化');
  await evaluate("openProblem('2020a1')", true);
  await waitFor(() => evaluate("problemNavigation.ready && problemNavigation.problemId === '2020a1'"), 20000, '打开 2020a1');
  await evaluate("document.getElementById('stresscard').open = true");
  await waitFor(() => evaluate("document.querySelectorAll('#stress-ref-method option').length > 1 && document.getElementById('stress-ref-code').value.includes('int main')"), 20000, '加载本题参考实现');
  const initial = await evaluate("({ options: document.querySelectorAll('#stress-ref-method option').length, gen: document.getElementById('stress-generator').value, ref: document.getElementById('stress-ref-code').value, startDisabled: document.getElementById('stress-start').disabled, maxInputMax: document.getElementById('stress-max-input').max })");
  check('打开面板后自动载入本题参考实现与内置生成器模板', () => {
    assert.ok(initial.options >= 2);
    assert.ok(initial.gen.includes('int main') && initial.gen.includes('cin >> seed'));
    assert.ok(initial.ref.includes('int main'));
    assert.equal(initial.startDisabled, false);
    assert.equal(initial.maxInputMax, '262144');
  });

  // 1) 错误代码（恒输出 0）vs 正确参考实现 → 找到反例，展示输入/输出/首处差异。
  const wrong = '#include <bits/stdc++.h>\nusing namespace std;\nint main(){ cout << 0 << "\\n"; return 0; }\n';
  await evaluate(`document.getElementById('code').value = ${JSON.stringify(wrong)}; document.getElementById('stress-seed').value = '7'; document.getElementById('stress-rounds').value = '3'; document.getElementById('stress-start').click()`);
  await waitFor(() => evaluate("document.getElementById('stress-result').textContent.includes('找到反例')"), 60000, '对拍发现反例');
  const failState = await evaluate("({ status: document.getElementById('stress-status').textContent, html: document.getElementById('stress-result').innerHTML, text: document.getElementById('stress-result').textContent, running: !document.getElementById('stress-start').disabled === false, startDisabled: document.getElementById('stress-start').disabled, pauseDisabled: document.getElementById('stress-pause').disabled })");
  check('错误代码被对拍发现：展示 seed、轮次、测试输入、参考输出、我的输出与首处差异', () => {
    assert.ok(failState.status.includes('发现输出不一致') || failState.status.includes('反例'));
    assert.ok(failState.text.includes('找到反例'));
    assert.ok(failState.text.includes('seed=7'));
    assert.ok(failState.text.includes('测试输入') && failState.text.includes('参考输出') && failState.text.includes('我的输出'));
    assert.ok(failState.text.includes('首处差异'));
    assert.equal(failState.startDisabled, false);
    assert.equal(failState.pauseDisabled, true);
  });

  // 2) 保存反例到既有用例本：期望输出是参考输出，输入同步到自测框。
  const historyBefore = (await (await fetch(base + '/api/history/2020a1')).json()).length;
  await evaluate("wbStressSaveCase()");
  await waitFor(() => evaluate("document.getElementById('stress-status').textContent.includes('已保存到用例本') && document.querySelectorAll('#wb-casebook .wb-case-row').length >= 1"), 10000, '保存反例到用例本');
  const saved = await evaluate("({ msg: document.getElementById('stress-status').textContent, rows: document.querySelectorAll('#wb-casebook .wb-case-row').length, customIn: document.getElementById('customin').value, cases: JSON.parse(localStorage.getItem('customCases') || '{}')['2020a1'] || [], resultHtml: document.getElementById('stress-result').innerHTML })");
  const historyAfter = (await (await fetch(base + '/api/history/2020a1')).json()).length;
  check('反例一键保存到用例本并回填自测输入，不产生正式提交记录', () => {
    assert.ok(saved.msg.includes('对拍反例 seed=7'));
    assert.equal(saved.rows, 1);
    assert.equal(saved.cases.length, 1);
    assert.ok(saved.cases[0].name.startsWith('对拍反例 seed=7'));
    assert.equal(saved.customIn, saved.cases[0].input);
    assert.ok(saved.cases[0].expected.length > 0);
    assert.equal(historyAfter, historyBefore);
  });
  // 再次保存同名反例：去重命名，不覆盖旧用例。
  await evaluate("wbStressSaveCase()");
  await waitFor(() => evaluate("(JSON.parse(localStorage.getItem('customCases') || '{}')['2020a1'] || []).length === 2"), 10000, '重复保存去重');
  const twice = await evaluate("JSON.parse(localStorage.getItem('customCases') || '{}')['2020a1'].map(c => c.name)");
  check('重复保存同名反例自动追加后缀，不覆盖已有用例', () => { assert.equal(twice.length, 2); assert.notEqual(twice[0], twice[1]); assert.ok(twice[1].includes('(2)')); });

  // 2.5) 反例缩小：自定义多组生成器输出 4 组数据，缩小后应删掉多余组且仍符合约束。
  await evaluate(`document.getElementById('stress-generator').value = '#include <bits/stdc++.h>\\nusing namespace std;\\nint main(){ for(int i=0;i<4;i++) cout << "2\\\\n1 2\\\\n"; }'; document.getElementById('stress-seed').value='5'; document.getElementById('stress-rounds').value='1'; document.getElementById('stress-start').click()`);
  await waitFor(() => evaluate("document.getElementById('stress-result').textContent.includes('找到反例') && !document.getElementById('stress-start').disabled"), 60000, '缩小前找到反例');
  const beforeShrink = await evaluate("document.getElementById('stress-result').querySelector('.stress-col pre').textContent");
  await evaluate("wbStressShrink()");
  await waitFor(() => evaluate("document.getElementById('stress-status').textContent.includes('已缩小反例') && !document.getElementById('stress-start').disabled"), 60000, '反例缩小完成');
  const afterShrink = await evaluate("({ input: document.getElementById('stress-result').querySelector('.stress-col pre').textContent, status: document.getElementById('stress-status').textContent, valid: OJStressValidate.validateInput('2020a1', document.getElementById('stress-result').querySelector('.stress-col pre').textContent) })");
  check('反例缩小：多组输入被删到更短，且仍满足题面约束并复现差异', () => {
    assert.ok(afterShrink.input.length < beforeShrink.length);
    assert.equal(afterShrink.valid, '');
    assert.ok(afterShrink.input.trim().length > 0);
    assert.ok(afterShrink.status.includes('已缩小反例'));
  });
  // 2.6) 超大反例只做截断预览，避免把 2 万多字符整块塞进 DOM。
  await evaluate(`document.getElementById('stress-generator').value = '#include <bits/stdc++.h>\\nusing namespace std;\\nint main(){ for(int t=0;t<3500;t++) cout << "2\\\\n1 2\\\\n"; }'; document.getElementById('stress-seed').value='6'; document.getElementById('stress-rounds').value='1'; document.getElementById('stress-start').click()`);
  await waitFor(() => evaluate("document.getElementById('stress-result').textContent.includes('找到反例') && !document.getElementById('stress-start').disabled"), 60000, '超大反例生成');
  const large = await evaluate("({ pre: document.getElementById('stress-result').querySelector('.stress-col pre').textContent, text: document.getElementById('stress-result').textContent })");
  check('超大反例只截断预览显示，保留完整输入用于保存/缩小', () => {
    assert.ok(large.text.includes('已截断显示'));
    assert.ok(large.pre.length < 13000);
    assert.ok(large.pre.includes('已截断显示'));
  });
  await evaluate("document.getElementById('stress-gen-template').click()");

  // 3) 用正确代码对拍：跑满 8 轮，未发现差异；每轮 3 次 /api/run 请求。
  const right = initial.ref;
  const slowRight = '#include <thread>\n#include <chrono>\n' + right.replace(/int\s+main\s*\(\s*\)\s*\{/, m => m + ' this_thread::sleep_for(chrono::milliseconds(600)); ');
  if (!slowRight.includes('this_thread::sleep_for')) throw new Error('无法注入慢速代码');
  resetNet();
  await evaluate(`document.getElementById('code').value = ${JSON.stringify(right)}; document.getElementById('stress-rounds').value = '8'; document.getElementById('stress-seed').value = '11'; document.getElementById('stress-start').click()`);
  await waitFor(() => evaluate("document.getElementById('stress-status').textContent.includes('未发现差异') && !document.getElementById('stress-start').disabled"), 90000, '正确代码完成对拍');
  const okState = await evaluate("({ status: document.getElementById('stress-status').textContent, result: document.getElementById('stress-result').textContent, startDisabled: document.getElementById('stress-start').disabled, pauseDisabled: document.getElementById('stress-pause').disabled, stopDisabled: document.getElementById('stress-stop').disabled })");
  check('正确代码跑满 8 轮未发现差异，请求数为 24 且无提交请求', () => {
    assert.ok(okState.status.includes('完成 8 轮'));
    assert.equal(okState.result, '');
    assert.equal(netStats.run, 24);
    assert.equal(netStats.submit, 0);
    assert.equal(okState.startDisabled, false);
    assert.equal(okState.pauseDisabled, true);
    assert.equal(okState.stopDisabled, true);
  });

  // 4) 暂停 / 继续：暂停会立即中断当前请求并在轮次边界等待，继续后完成。
  await evaluate(`document.getElementById('stress-rounds').value = '20'; document.getElementById('stress-seed').value = '21'; document.getElementById('stress-start').click()`);
  await waitFor(() => evaluate("document.getElementById('stress-status').textContent.includes('生成数据') || document.getElementById('stress-status').textContent.includes('运行参考代码')"), 15000, '对拍开始');
  await evaluate("document.getElementById('stress-pause').click()");
  const pausedLabel = await evaluate("({ text: document.getElementById('stress-pause').textContent, status: document.getElementById('stress-status').textContent })");
  await waitFor(() => evaluate("document.getElementById('stress-status').textContent.startsWith('已暂停')"), 30000, '暂停生效');
  const pausedStatus = await evaluate("document.getElementById('stress-status').textContent");
  const pausedPauseBtn = await evaluate("document.getElementById('stress-pause').textContent");
  await sleep(500);
  const stillPaused = await evaluate("document.getElementById('stress-status').textContent");
  check('暂停立即中断当前请求并等待，按钮变为“继续”，等待期间不再推进', () => {
    assert.equal(pausedLabel.text, '继续');
    assert.ok(pausedLabel.status.includes('正在暂停') || pausedLabel.status.includes('已暂停'));
    assert.ok(pausedStatus.includes('已暂停') && pausedStatus.includes('已完成'));
    const pausedDone = Number((pausedStatus.match(/已完成 (\d+) \/ 20 轮/) || [])[1]);
    assert.ok(Number.isInteger(pausedDone) && pausedDone >= 0 && pausedDone < 20, '暂停轮数应介于 0 和 19：' + pausedStatus);
    assert.equal(pausedPauseBtn, '继续');
    assert.equal(stillPaused, pausedStatus);
  });
  await evaluate("document.getElementById('stress-pause').click()");
  await waitFor(() => evaluate("document.getElementById('stress-status').textContent.includes('未发现差异') && !document.getElementById('stress-start').disabled"), 90000, '继续后完成');
  const resumed = await evaluate("document.getElementById('stress-status').textContent");
  check('点击继续后跑完剩余轮次', () => assert.ok(resumed.includes('完成 20 轮')));

  // 5) 停止：完成 3 轮后在第 4 轮点击停止，验证立即中断、计数准确且不再发请求。
  resetNet();
  await evaluate(`document.getElementById('code').value = ${JSON.stringify(slowRight)}; document.getElementById('stress-rounds').value = '20'; document.getElementById('stress-seed').value = '31'; document.getElementById('stress-start').click()`);
  await waitFor(() => evaluate("document.getElementById('stress-status').textContent.includes('第 4 / 20 轮') && document.getElementById('stress-status').textContent.includes('并行运行参考代码与我的代码')"), 30000, '进入第 4 轮', 20);
  const stopStarted = Date.now();
  await evaluate("document.getElementById('stress-stop').click()");
  await waitFor(() => evaluate("!document.getElementById('stress-start').disabled && document.getElementById('stress-status').textContent.includes('已停止')"), 10000, '停止生效', 20);
  const stopMs = Date.now() - stopStarted;
  const stopped = await evaluate("({ status: document.getElementById('stress-status').textContent, result: document.getElementById('stress-result').textContent, stopDisabled: document.getElementById('stress-stop').disabled, pauseDisabled: document.getElementById('stress-pause').disabled, startDisabled: document.getElementById('stress-start').disabled })");
  const reqAtStop = netStats.run;
  await sleep(1500);
  const stopLater = await evaluate("document.getElementById('stress-status').textContent");
  const reqLater = netStats.run;
  check('停止立即中断第 4 轮，显示已完成 3 / 20 轮且之后不再发请求', () => {
    assert.ok(stopped.status.includes('已停止（共完成 3 / 20 轮）'), stopped.status);
    assert.ok(stopMs < 1000, '停止耗时过长：' + stopMs + 'ms');
    assert.equal(stopLater, stopped.status);
    assert.ok(reqAtStop >= 9, '停止前请求数异常：' + reqAtStop);
    assert.equal(reqLater, reqAtStop);
    assert.equal(stopped.result, '');
    assert.equal(stopped.startDisabled, false);
    assert.equal(stopped.stopDisabled, true);
    assert.equal(stopped.pauseDisabled, true);
  });

  // 6) 生成器输出超过最大输入字符上限 → 明确停止，不运行参考/我的代码。
  await evaluate("document.getElementById('stress-generator').value = '#include <bits/stdc++.h>\\nint main(){ for(int i=0;i<5000;i++) std::cout << \"1 2 3 4 5\\\\n\"; }'; document.getElementById('stress-max-input').value = '1000'; document.getElementById('stress-rounds').value = '1'; document.getElementById('stress-start').click()");
  await waitFor(() => evaluate("document.getElementById('stress-status').textContent.includes('超过上限') && !document.getElementById('stress-start').disabled"), 60000, '生成器超限停止');
  const over = await evaluate("document.getElementById('stress-status').textContent");
  check('生成器输出超过最大输入字符上限时停止并提示', () => { assert.ok(over.includes('超过上限 1000')); });

  // 7) 生成器编译失败 → 显示编译错误，不崩溃。
  await evaluate("document.getElementById('stress-generator').value = 'int main( { bad }'; document.getElementById('stress-start').click()");
  await waitFor(() => evaluate("document.getElementById('stress-result').textContent.includes('生成器编译失败') && !document.getElementById('stress-start').disabled"), 60000, '生成器编译失败提示');
  const genCe = await evaluate("document.getElementById('stress-result').textContent");
  check('生成器编译失败时在结果区展示错误摘要', () => assert.ok(genCe.includes('生成器编译失败')));

  // 8) 自定义参考代码：选择手动粘贴后修改参考为错误程序，正确我的代码应被报反例（说明比较对象是参考代码）。
  await evaluate("document.getElementById('stress-gen-template').click(); document.getElementById('stress-ref-method').value = '-1'; document.getElementById('stress-ref-method').dispatchEvent(new Event('change')); document.getElementById('stress-ref-code').value = " + JSON.stringify(wrong) + "; document.getElementById('stress-max-input').value = '200000'; document.getElementById('stress-rounds').value = '1'; document.getElementById('stress-start').click()");
  await waitFor(() => evaluate("document.getElementById('stress-result').textContent.includes('找到反例') && !document.getElementById('stress-start').disabled"), 60000, '自定义参考代码对拍');
  const customRef = await evaluate("({ text: document.getElementById('stress-result').textContent, refCode: document.getElementById('stress-ref-code').value })");
  check('自定义参考代码参与比较，正确代码对错误参考会报反例', () => { assert.ok(customRef.refCode.includes('cout << 0')); assert.ok(customRef.text.includes('找到反例')); });

  // 9) 切题：草稿保留，参考实现按题重新加载。
  await evaluate("document.getElementById('stress-generator').value = '// my custom generator'; openProblem('2020a4')", true);
  await waitFor(() => evaluate("problemNavigation.ready && problemNavigation.problemId === '2020a4'"), 20000, '切到 2020a4');
  await waitFor(() => evaluate("document.getElementById('stress-generator').value.includes('0123456789JQKA') && document.getElementById('stress-ref-code').value.includes('int main')"), 20000, '2020a4 生成器与参考代码');
  const other = await evaluate("({ gen: document.getElementById('stress-generator').value, ref: document.getElementById('stress-ref-code').value, result: document.getElementById('stress-result').textContent })");
  check('切换题目后载入对应生成器与参考实现，并清空上一题反例', () => { assert.ok(other.gen.includes('0123456789JQKA')); assert.ok(other.ref.includes('int main')); assert.equal(other.result, ''); });
  await evaluate("openProblem('2020a1')", true);
  await waitFor(() => evaluate("problemNavigation.ready && problemNavigation.problemId === '2020a1'"), 20000, '切回 2020a1');
  await waitFor(() => evaluate("document.getElementById('stress-generator').value === '// my custom generator'"), 10000, '恢复 2020a1 草稿');
  check('切回原题恢复对拍草稿', () => assert.equal(true, true));

  // 10) 模考锁定：开始模考后对拍按钮禁用、参考代码清空、题解不泄露；结束后恢复。
  await evaluate("(() => { const now = Date.now(); lsSet('mock', JSON.stringify({ set: '2020-套一', start: now, durMs: 3600000, problemIds: ['2020a1'] })); syncMockState(); })()");
  await waitFor(() => evaluate("document.getElementById('stress-start').disabled && document.getElementById('stress-ref-code').value === ''"), 15000, '模考锁定对拍');
  const locked = await evaluate("({ status: document.getElementById('stress-status').textContent, options: document.querySelectorAll('#stress-ref-method option').length, ref: document.getElementById('stress-ref-code').value, open: document.getElementById('stresscard').open })");
  check('模考进行中禁用对拍并收起参考代码，不泄露题解', () => {
    assert.equal(locked.ref, '');
    assert.equal(locked.options, 1);
    assert.ok(locked.status.includes('模考进行中'));
    assert.ok(locked.status.includes('暂不可用'));
  });
  await evaluate("lsDel('mock'); syncMockState(); resumePracticeAfterMock()", true);
  await waitFor(() => evaluate("!document.getElementById('stress-start').disabled && document.getElementById('stress-ref-code').value.includes('int main')"), 20000, '模考结束后解锁');
  const unlocked = await evaluate("({ status: document.getElementById('stress-status').textContent, ref: document.getElementById('stress-ref-code').value })");
  check('模考结束后解锁对拍并恢复参考代码', () => { assert.ok(unlocked.ref.includes('int main')); assert.ok(!unlocked.status.includes('暂不可用')); });

  // 10.5) 刷新页面后，自定义生成器、参考代码与设置从 stressDrafts 恢复。
  await evaluate("document.getElementById('stresscard').open = true; document.getElementById('stress-generator').value = '// persisted generator'; document.getElementById('stress-seed').value = '4242'; document.getElementById('stress-rounds').value = '7'; document.getElementById('stress-max-input').value = '150000'; document.getElementById('stress-ref-code').value = '// persisted ref'; for (const id of ['stress-generator','stress-seed','stress-rounds','stress-max-input','stress-ref-code']) document.getElementById(id).dispatchEvent(new Event('input', { bubbles: true }));");
  await sleep(700);
  await evaluate("location.reload()");
  await waitFor(() => evaluate("document.readyState === 'complete' && typeof PROBS !== 'undefined' && PROBS.length === 35"), 30000, '刷新后页面初始化');
  await evaluate("openProblem('2020a1')", true);
  await waitFor(() => evaluate("problemNavigation.ready && problemNavigation.problemId === '2020a1'"), 20000, '刷新后打开 2020a1');
  await evaluate("document.getElementById('stresscard').open = true");
  await waitFor(() => evaluate("document.getElementById('stress-generator').value === '// persisted generator' && document.getElementById('stress-ref-code').value === '// persisted ref' && document.getElementById('stress-seed').value === '4242' && document.getElementById('stress-rounds').value === '7' && document.getElementById('stress-max-input').value === '150000'"), 15000, '刷新后恢复草稿');
  const persisted = await evaluate("JSON.parse(localStorage.getItem('stressDrafts') || '{}')['2020a1']");
  check('刷新页面后自定义生成器、参考代码与设置从 stressDrafts 恢复', () => {
    assert.ok(persisted && persisted.generator === '// persisted generator' && persisted.reference === '// persisted ref' && persisted.seed === '4242' && persisted.rounds === '7' && persisted.maxInput === '150000');
  });

  // 10.6) 草稿写入失败时明确提示，恢复后重新保存并清除提示。
  await evaluate("window.__origStressSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function(k, v){ if (k === 'stressDrafts') throw new DOMException('quota', 'QuotaExceededError'); return window.__origStressSetItem.call(this, k, v); }; document.getElementById('stress-generator').value += '\\n// quota'; document.getElementById('stress-generator').dispatchEvent(new Event('input', { bubbles: true }));");
  await sleep(600);
  const draftWarn = await evaluate("document.getElementById('stress-status').textContent");
  check('草稿写入失败时给出明确提示', () => assert.ok(draftWarn.includes('草稿未保存')));
  await evaluate("Storage.prototype.setItem = window.__origStressSetItem; delete window.__origStressSetItem; document.getElementById('stress-generator').dispatchEvent(new Event('input', { bubbles: true }));");
  await sleep(500);
  const draftWarnCleared = await evaluate("document.getElementById('stress-status').textContent");
  check('恢复存储后草稿重新保存并清除提示', () => assert.equal(draftWarnCleared, ''));

  // 12) 服务端取消：中断一个慢速 /api/run 后，紧接着的快速请求不应排在它后面等待。
  const slowCode = '#include <thread>\n#include <chrono>\n#include <bits/stdc++.h>\nusing namespace std;\nint main(){ this_thread::sleep_for(chrono::seconds(4)); return 0; }\n';
  const slowController = new AbortController();
  const slowPromise = fetch(base + '/api/run/2020a1', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: slowCode, input: '1\n1\n' }), signal: slowController.signal
  }).catch(e => e);
  await sleep(300);
  slowController.abort();
  const fastStarted = Date.now();
  const fastRes = await (await fetch(base + '/api/run/2020a1', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: right, input: '1\n1\n' })
  })).json();
  const fastMs = Date.now() - fastStarted;
  await slowPromise;
  check('服务端取消：中断慢速运行后，后续快速请求无需等待其跑完', () => {
    assert.ok(fastRes.ok, JSON.stringify(fastRes));
    assert.ok(fastMs < 2500, '后续请求耗时过长：' + fastMs + 'ms');
  });

  // 11) 页面无未捕获异常，且所有请求完成后按钮状态一致。
  await evaluate("document.getElementById('stresscard').open = false");
  const finalState = await evaluate("({ exceptions: 0, startDisabled: document.getElementById('stress-start').disabled, rows: document.querySelectorAll('#wb-casebook .wb-case-row').length })");
  check('全程无未捕获异常，结束后控件状态一致', () => { assert.equal(exceptions.length, 0); assert.equal(finalState.startDisabled, false); assert.equal(finalState.rows, 2); });
  console.log('\n对拍中心浏览器回归：' + passed + ' 项通过');
} catch (error) {
  console.error('\n对拍中心浏览器回归失败：' + (error && error.stack || error));
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  try { chrome?.kill(); } catch {}
  if (chrome?.pid) { try { spawnSync('taskkill.exe', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 }); } catch {} }
  if (server.pid) { try { spawnSync('taskkill.exe', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 }); } catch {} }
  await sleep(800);
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
}
