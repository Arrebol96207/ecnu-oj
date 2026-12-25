// verify-ui.mjs — 行为级 UI 回归（不是「源码里有没有这段字」，而是「点了之后真的对不对」）
//
// 用法：在 oj 目录执行   node tools/verify-ui.mjs
//   默认创建临时副本并分配独立端口。指定 OJ_URL 时，使用给定的测试服务。
//   CHROME_PATH 可指定 Chrome 路径。浏览器回归会实际交卷并写入测试提交。
// 退出码：全部通过 0，否则 1
//
// 和 selfcheck.ps1 的分工：
//   selfcheck  → 数据/判题/接口，快、只依赖 node
//   verify-ui  → 真实浏览器里的交互行为，能抓到「代码在、逻辑错」的问题
import { spawn, spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { setTimeout as sleep } from "node:timers/promises";
import { createHash } from "node:crypto";

if (!process.env.OJ_URL) {
  const {runBrowserSuite} = await import('./selfcheck-session.mjs');
  process.exit(await runBrowserSuite());
}
const URL_BASE = process.env.OJ_URL;
// 深色模式：主题靠 URL 参数 ?theme=dark 生效（index.html 里就是这么读的），
// 所以不用改页面代码就能把整套检查在深色下再跑一遍。
const THEME = process.env.VUI_THEME || "";
const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const profileParent = fs.realpathSync(os.tmpdir());
const profile = fs.mkdtempSync(path.join(profileParent, 'oj-verifyui-'));
const portFile = path.join(profile, 'DevToolsActivePort');
// Chrome 也会在系统临时目录创建下载和解包文件。把它们放入同一个运行目录。
const browserEnv = { ...process.env, TEMP:profile, TMP:profile, TMPDIR:profile };
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--disable-popup-blocking',
  '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'],
  { env:browserEnv, stdio:'ignore', windowsHide:true });
const closed = new Promise(resolve => proc.once('close', resolve));
let launchError;
proc.once('error', error => { launchError = error.message; });

let ws;
let cleanupTask;
const waitForExit = ms => Promise.race([closed.then(() => true), sleep(ms, false, { ref:false })]);

function cleanup() {
  return cleanupTask ||= closeAndRemoveProfile();
}

async function closeAndRemoveProfile() {
  if (proc.pid && proc.exitCode === null && proc.signalCode === null) {
    if (ws?.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify({ id:2147483647, method:'Browser.close' })); } catch {}
    }
    if (!await waitForExit(8000)) {
      if (process.platform === 'win32') {
        spawnSync('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'],
          { stdio:'ignore', windowsHide:true, timeout:15000 });
      }
      if (proc.exitCode === null && proc.signalCode === null) proc.kill();
      if (!await waitForExit(25000)) throw new Error('Chrome 未退出');
    }
  }
  ws?.close();
  if (fs.existsSync(profile)) {
    const resolved = fs.realpathSync(profile);
    if (resolved !== profile || path.dirname(resolved) !== profileParent ||
        !path.basename(resolved).startsWith('oj-verifyui-')) throw new Error('无法确认目录归属');
    await fs.promises.rm(resolved, { recursive:true, force:true, maxRetries:8, retryDelay:160 });
  }
  if (fs.existsSync(profile)) throw new Error('目录仍存在');
  console.log('  ✓ 浏览器临时目录已清理');
}

function reportCleanupError(error) {
  console.error('  ✗ 浏览器临时目录清理失败 ' + profile + ' · ' + error.message);
}
let interrupted = false;
async function stopOnSignal(exitCode) {
  interrupted = true;
  try { await cleanup(); } catch (error) { reportCleanupError(error); }
  process.exit(exitCode);
}
process.once('SIGINT', () => { void stopOnSignal(130); });
process.once('SIGTERM', () => { void stopOnSignal(143); });

async function evaluatePage(send, expression, awaitPromise = false) {
  const response = await send('Runtime.evaluate', {expression, returnByValue:true, awaitPromise}, 15000);
  const error = response.result?.exceptionDetails;
  if (error) throw new Error(error.exception?.description || error.text);
  return response.result?.result?.value;
}

async function pressKey(send, key, code, keyCode, modifiers = 0) {
  const params = {key, code, windowsVirtualKeyCode:keyCode, nativeVirtualKeyCode:keyCode, modifiers};
  const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined;
  await send('Input.dispatchKeyEvent', {type:text ? 'keyDown' : 'rawKeyDown', ...params, text, unmodifiedText:text});
  await send('Input.dispatchKeyEvent', {type:'keyUp', ...params});
}

async function checkKeyboardImport(send) {
  const check = { name:'Tab、Enter 和空格可打开备份导入', pass:false, detail:'' };
  const evaluate = expression => evaluatePage(send, expression);
  const choices = [];
  const onMessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Page.fileChooserOpened') choices.push(message.params);
  };
  ws.addEventListener('message', onMessage);
  try {
    await send('Page.setInterceptFileChooserDialog', {enabled:true});
    await evaluate("document.getElementById('tab-stats').click()");
    const deadline = performance.now() + 15000;
    let exportFocused = false;
    while (!exportFocused && performance.now() < deadline) {
      exportFocused = await evaluate(`(() => {
        const button = document.querySelector('#statsbox button[onclick="exportData()"]');
        if (!button) return false;
        button.focus();
        return document.activeElement === button;
      })()`);
      if (!exportFocused) await sleep(60);
    }
    if (!exportFocused) throw new Error('备份控件未加载');
    await pressKey(send, 'Tab', 'Tab', 9);
    const focused = await evaluate("document.activeElement.id === 'backup-import'");
    if (!focused) throw new Error('Tab 跳过了导入备份按钮');

    async function opensFileChooser(key, code, keyCode) {
      const index = choices.length;
      await pressKey(send, key, code, keyCode);
      const deadline = performance.now() + 5000;
      while (!choices[index] && performance.now() < deadline) await sleep(50);
      const picker = choices[index];
      if (picker?.mode !== 'selectSingle' || !picker.backendNodeId) return false;
      const response = await send('DOM.describeNode', {backendNodeId:picker.backendNodeId});
      const attributes = response.result?.node?.attributes || [];
      const inputId = attributes[attributes.indexOf('id') + 1];
      await send('DOM.setFileInputFiles', {backendNodeId:picker.backendNodeId, files:[]});
      return inputId === 'backup-file';
    }
    const enter = await opensFileChooser('Enter', 'Enter', 13);
    const space = await opensFileChooser(' ', 'Space', 32);
    check.pass = enter && space;
    check.detail = 'Tab 聚焦' + focused + ' Enter 打开' + enter + ' 空格打开' + space;
  } catch (error) { check.detail = error.message; }
  finally {
    ws.removeEventListener('message', onMessage);
    await send('Page.setInterceptFileChooserDialog', {enabled:false});
    await evaluate("document.getElementById('tab-oj').click()");
  }
  return check;
}

async function checkEditorKeyboard(send) {
  const check = {name:'键盘移出编辑器并撤销缩进', pass:false, detail:''};
  const evaluate = (expression, awaitPromise) => evaluatePage(send, expression, awaitPromise);
  const editorState = () => evaluate("document.getElementById('code').value");
  const seed = (text, start, end = start) => evaluate(
    "(() => {const editor = document.getElementById('code'); editor.value = " + JSON.stringify(text) +
    "; editor.focus(); editor.setSelectionRange(" + start + "," + end + ");})()");
  const tab = (backward = false) => pressKey(send, 'Tab', 'Tab', 9, backward ? 8 : 0);
  const escape = () => pressKey(send, 'Escape', 'Escape', 27);
  const undo = () => pressKey(send, 'z', 'KeyZ', 90, 2);
  const initialProblem = await evaluate("lsGet('lastProblem')");
  const draftKeys = await evaluate(
    "OJEditVersions.storageKeys(localStorage).filter(k => k === 'draft-2020a1' || OJEditVersions.versionBase(k) === 'draft-2020a1')" +
    ".map(k => [k, localStorage.getItem(k)])");
  try {
    if (!await evaluate("openProblem('2020a1')", true)) throw new Error('题目没有打开');
    const original = 'int a;\nint b;';
    await seed(original, 0);
    await send('Input.insertText', {text:'x'});
    await tab();
    const indented = await editorState() === 'x    ' + original;
    await undo();
    const indentUndone = await editorState() === 'x' + original;
    await undo();
    const typingUndone = await editorState() === original;

    const block = '    int a;\n    int b;\nint c;';
    await seed(block, 0, block.indexOf('int c;'));
    await tab(true);
    const outdented = await editorState() === original + '\nint c;';
    await undo();
    const outdentUndone = await editorState() === block;

    const stayedOnProblem = "problemNavigation.ready && problemNavigation.problemId === '2020a1'";
    await escape();
    const hint = await evaluate("document.activeElement.id === 'code' && " + stayedOnProblem +
      " && document.getElementById('editorstatus').textContent.includes('离开编辑器')");
    await tab();
    const forward = await evaluate("document.activeElement.id === 'submitbtn' && " + stayedOnProblem);
    await evaluate("document.getElementById('code').focus()");
    await escape();
    await tab(true);
    const backward = await evaluate("document.activeElement.id !== 'code' && document.activeElement !== document.body && " + stayedOnProblem);
    const draft = '// 待保留的草稿\nint main(){return 31;}';
    const old = 'int main(){return 17;}';
    await seed(draft, draft.length);
    const restored = await evaluate(`(async () => {
      const nativeFetch = window.fetch;
      const nativeConfirm = window.confirm;
      window.confirm = () => true;
      window.fetch = (url, init) => url === '/api/history/2020a1?submission_id=probe-undo'
        ? Promise.resolve(Response.json({submission_id:'probe-undo',code:${JSON.stringify(old)},verdict:'AC'})) : nativeFetch(url,init);
      try {
        await restoreCode('probe-undo');
        return document.getElementById('code').value === ${JSON.stringify(old)};
      } finally {
        window.fetch = nativeFetch;
        window.confirm = nativeConfirm;
      }
    })()`, true);
    await undo();
    const restoreUndone = restored && await editorState() === draft &&
      await evaluate("editStore.current('draft-2020a1').text") === draft;

    const helper = 'int twice(int n){return n*2;}\n';
    await seed(helper, helper.length);
    await evaluate("document.getElementById('tplbtn').click(); document.querySelector('#tplpanel button[onclick=\"insertTemplateAt(5)\"]').click();");
    const afterTemplate = await editorState();
    const insertedTemplate = afterTemplate.startsWith(helper) && afterTemplate.includes('struct DSU') && afterTemplate.includes('int main()');
    await undo();
    const templateUndone = insertedTemplate && await editorState() === helper && await evaluate("editStore.current('draft-2020a1').text") === helper;
    await evaluate("if (tplOpen) document.getElementById('tplbtn').click()");
    check.pass = indented && indentUndone && typingUndone && outdented && outdentUndone && hint && forward && backward &&
      restoreUndone && templateUndone;
    check.detail = '缩进' + indented + ' 撤销缩进' + indentUndone + ' 撤销输入' + typingUndone +
      ' 多行反缩进' + outdented + ' 撤销反缩进' + outdentUndone + ' 提示' + hint + ' 双向离开' + (forward && backward) +
      ' 回填后 Ctrl+Z 恢复草稿' + restoreUndone + ' 整次模板插入可撤销' + templateUndone;
  } catch (error) { check.detail = error.message; }
  finally {
    await evaluate("(() => {backToList();" +
      "for (const k of OJEditVersions.storageKeys(localStorage)) {" +
      "if (k === 'draft-2020a1' || OJEditVersions.versionBase(k) === 'draft-2020a1') lsDel(k);}" +
      "for (const [k, v] of " + JSON.stringify(draftKeys) + ") lsSet(k, v);" +
      (initialProblem === null ? "lsDel('lastProblem');" : "lsSet('lastProblem', " + JSON.stringify(initialProblem) + ");") +
      "renderSidebar();})()");
  }
  return check;
}

async function checkEditorFeel(send) {
  const check = { name:'编辑手感：智能缩进/括号/查找替换/快捷编辑', pass:false, detail:'' };
  const evaluate = (expression, awaitPromise) => evaluatePage(send, expression, awaitPromise);
  const state = () => evaluate("document.getElementById('code').value");
  const seed = (text, start, end = start) => evaluate(
    "(() => {const editor = document.getElementById('code'); editor.value = " + JSON.stringify(text) +
    "; editor.dispatchEvent(new Event('input', {bubbles:true})); editor.focus(); editor.setSelectionRange(" + start + "," + end + "); syncEditor();})()");
  const key = (key, code, keyCode, modifiers = 0) => pressKey(send, key, code, keyCode, modifiers);
  const initialProblem = await evaluate("lsGet('lastProblem')");
  const originalSize = await evaluate("lsGet('codeSize')");
  const draftKeys = await evaluate(
    "OJEditVersions.storageKeys(localStorage).filter(k => k === 'draft-2020a1' || OJEditVersions.versionBase(k) === 'draft-2020a1')" +
    ".map(k => [k, localStorage.getItem(k)])");
  try {
    if (!await evaluate("openProblem('2020a1')", true)) throw new Error('题目没有打开');
    const braceBody = 'int main(){}';
    await seed(braceBody, braceBody.indexOf('{') + 1);
    await key('Enter', 'Enter', 13);
    const braceOk = await state() === 'int main(){\n    \n}';
    const halfIndent = 'int main(){\n        ';
    await seed(halfIndent, halfIndent.length);
    await key('}', 'BracketRight', 221);
    const dedentOk = await state() === 'int main(){\n    }';
    await seed('int x = ();', 'int x = ('.length);
    await key('Backspace', 'Backspace', 8);
    const pairDeleteOk = await state() === 'int x = ;';
    const twoLines = 'int a;\nint b;';
    await seed(twoLines, 0, twoLines.length);
    await key('/', 'Slash', 191, 2);
    const commented = await state() === '// int a;\n// int b;';
    await key('/', 'Slash', 191, 2);
    const uncommented = await state() === twoLines;
    await seed(twoLines, 'int a;\n'.length);
    await key('ArrowUp', 'ArrowUp', 38, 1);
    const movedUp = await state() === 'int b;\nint a;';
    await seed(twoLines, 0);
    await key('ArrowDown', 'ArrowDown', 40, 1);
    const movedDown = await state() === 'int b;\nint a;';
    await seed('int a;', 6);
    await key('d', 'KeyD', 68, 2);
    const duplicated = await state() === 'int a;\nint a;';
    const numbers = 'int a = 1;\nint b = 1;\nint c = 1;';
    await seed(numbers, 0);
    await key('f', 'KeyF', 70, 2);
    const findOpen = await evaluate("document.activeElement.id === 'code-find-input' && !document.getElementById('code-findbar').classList.contains('hidden')");
    await evaluate("(() => {const i = document.getElementById('code-find-input'); i.value = '1'; i.dispatchEvent(new Event('input', {bubbles:true}));})()");
    const count1 = await evaluate("document.getElementById('code-find-count').textContent");
    await key('Enter', 'Enter', 13);
    const count2 = await evaluate("document.getElementById('code-find-count').textContent");
    await evaluate("document.getElementById('code-find-replace-toggle').click(); const r = document.getElementById('code-replace-input'); r.value = '2';");
    await evaluate("document.getElementById('code-replace-all').click()");
    const replaced = await state() === 'int a = 2;\nint b = 2;\nint c = 2;';
    const replaceStatus = await evaluate("document.getElementById('code-find-count').textContent");
    await evaluate("document.getElementById('code').focus()");
    await key('z', 'KeyZ', 90, 2);
    const undone = await state() === numbers;
    await key('Escape', 'Escape', 27);
    const closed = await evaluate("document.getElementById('code-findbar').classList.contains('hidden') && document.activeElement.id === 'code'");
    await seed('foo foo foo', 0, 3);
    await key('f', 'KeyF', 70, 2);
    const selectionFindOk = await evaluate("document.getElementById('code-find-count').textContent") === '1 / 3' && await evaluate("document.getElementById('code').selectionStart") === 0;
    await key('Escape', 'Escape', 27);
    await seed('    int a;', 10);
    await key('Home', 'Home', 36);
    const homeFirst = await evaluate("document.getElementById('code').selectionStart") === 4;
    await key('Home', 'Home', 36);
    const homeStart = await evaluate("document.getElementById('code').selectionStart") === 0;
    await key('=', 'Equal', 187, 2);
    const fontUp = await evaluate("getComputedStyle(document.documentElement).getPropertyValue('--code-size').trim()") === '15px';
    await key('0', 'Digit0', 48, 2);
    const fontReset = await evaluate("getComputedStyle(document.documentElement).getPropertyValue('--code-size').trim()") === '14px';
    await seed('int keep = 1;', 13);
    await evaluate("(() => {window.__confirmOrig = window.confirm; window.confirm = () => true; clearCode(); window.confirm = window.__confirmOrig;})()");
    const clearedUndoable = await state() === '';
    await key('z', 'KeyZ', 90, 2);
    const clearUndone = await state() === 'int keep = 1;';
    check.pass = braceOk && dedentOk && pairDeleteOk && commented && uncommented && movedUp && movedDown && duplicated &&
      findOpen && count1 === '1 / 3' && count2 === '2 / 3' && replaced && replaceStatus === '已替换 3 处' && undone && closed && selectionFindOk &&
      homeFirst && homeStart && fontUp && fontReset && clearedUndoable && clearUndone;
    check.detail = '自动缩进' + braceOk + ' 退格缩进' + dedentOk + ' 成对删除' + pairDeleteOk + ' 注释' + (commented && uncommented) +
      ' 移动行' + (movedUp && movedDown) + ' 复制行' + duplicated + ' 查找' + (findOpen && count1 === '1 / 3' && count2 === '2 / 3') +
      ' 替换全部' + replaced + ' 一次撤销' + undone + ' 关闭' + closed + ' 选词查找' + selectionFindOk + ' Home' + (homeFirst && homeStart) + ' 字号' + (fontUp && fontReset) + ' 清空可撤销' + (clearedUndoable && clearUndone);
  } catch (error) { check.detail = error.message; }
  finally {
    await evaluate("(() => {closeCodeFind(); backToList();" +
      "for (const k of OJEditVersions.storageKeys(localStorage)) {" +
      "if (k === 'draft-2020a1' || OJEditVersions.versionBase(k) === 'draft-2020a1') lsDel(k);}" +
      "for (const [k, v] of " + JSON.stringify(draftKeys) + ") lsSet(k, v);" +
      (initialProblem === null ? "lsDel('lastProblem');" : "lsSet('lastProblem', " + JSON.stringify(initialProblem) + ");") +
      (originalSize === null ? "lsDel('codeSize');" : "lsSet('codeSize', " + JSON.stringify(originalSize) + ");") +
      "restoreCodeSize(); renderSidebar();})()");
  }
  return check;
}

async function checkEditorIntelligence(send) {
  const check = { name:'编辑器智能：语法高亮、括号匹配与 C++ 补全', pass:false, detail:'' };
  const evaluate = (expression, awaitPromise) => evaluatePage(send, expression, awaitPromise);
  const state = () => evaluate("document.getElementById('code').value");
  const seed = (text, start, end = start) => evaluate(
    "(() => {const editor = document.getElementById('code'); editor.value = " + JSON.stringify(text) +
    "; editor.dispatchEvent(new Event('input', {bubbles:true})); editor.focus(); editor.setSelectionRange(" + start + "," + end + "); syncEditor();})()");
  const key = (key, code, keyCode, modifiers = 0) => pressKey(send, key, code, keyCode, modifiers);
  const insert = text => send('Input.insertText', {text});
  const popupOpen = () => evaluate("!document.getElementById('code-complete').classList.contains('hidden')");
  const items = () => evaluate("[...document.querySelectorAll('#code-complete .code-complete-item')].map(x => x.querySelector('.cc-label').textContent)");
  const waitUntil = async (fn, timeout = 4000) => { const deadline = Date.now() + timeout; while (Date.now() < deadline) { if (await fn()) return true; await new Promise(resolve => setTimeout(resolve, 50)); } return false; };
  const initialProblem = await evaluate("lsGet('lastProblem')");
  const draftKeys = await evaluate(
    "OJEditVersions.storageKeys(localStorage).filter(k => k === 'draft-2020a1' || OJEditVersions.versionBase(k) === 'draft-2020a1')" +
    ".map(k => [k, localStorage.getItem(k)])");
  try {
    if (!await evaluate("openProblem('2020a1')", true)) throw new Error('题目没有打开');
    await seed('', 0);
    await insert('fo');
    const opened = await waitUntil(() => popupOpen()) && JSON.stringify(await items()) === JSON.stringify(['for','forj']);
    await key('ArrowDown', 'ArrowDown', 40);
    await key('ArrowUp', 'ArrowUp', 38);
    await key('Enter', 'Enter', 13);
    const forSnippet = await state();
    const accepted = forSnippet === 'for (int i = 0; i < n; ++i) {\n    \n}' && await evaluate("document.getElementById('code').selectionStart") === 34 && !await popupOpen();
    await key('z', 'KeyZ', 90, 2);
    const undone = await state() === 'fo';
    await key('Escape', 'Escape', 27);
    await seed('', 0); await insert('whi');
    const whileOpened = await waitUntil(() => popupOpen());
    await key('ArrowDown', 'ArrowDown', 40);
    await key('Tab', 'Tab', 9);
    const tabSnippet = await state();
    const tabAccepted = whileOpened && tabSnippet === 'while (cin >> n) {\n    \n}' && !await popupOpen();
    await key('z', 'KeyZ', 90, 2); await key('Escape', 'Escape', 27);
    await seed('', 0); await insert('re');
    const reOpened = await waitUntil(() => popupOpen());
    await key('Escape', 'Escape', 27);
    const escClosed = !await popupOpen() && await state() === 're';
    await key('Tab', 'Tab', 9);
    const escDoesNotAccept = await state() === 're    ';
    await seed('// ', 3); await insert('fo');
    await new Promise(resolve => setTimeout(resolve, 120));
    const commentSuppressed = !await popupOpen() && await state() === '// fo';
    await seed('', 0);
    await key(' ', 'Space', 32, 2);
    const manualOpen = await waitUntil(() => popupOpen()) && (await items()).length > 0;
    await key('Escape', 'Escape', 27);
    check.pass = opened && accepted && undone && tabAccepted && reOpened && escClosed && escDoesNotAccept && commentSuppressed && manualOpen;
    check.detail = '输入 fo 弹出' + opened + ' Enter 接受片段' + accepted + ' Ctrl+Z 撤销' + undone + ' Tab 接受 whilecin' + tabAccepted +
      ' Esc 关闭' + (reOpened && escClosed) + ' Esc 后 Tab 仍缩进' + escDoesNotAccept + ' 注释内不补全' + commentSuppressed + ' Ctrl+Space' + manualOpen;
  } catch (error) { check.detail = error.message; }
  finally {
    await evaluate("(() => {closeCodeComplete(); backToList();" +
      "for (const k of OJEditVersions.storageKeys(localStorage)) {" +
      "if (k === 'draft-2020a1' || OJEditVersions.versionBase(k) === 'draft-2020a1') lsDel(k);}" +
      "for (const [k, v] of " + JSON.stringify(draftKeys) + ") lsSet(k, v);" +
      (initialProblem === null ? "lsDel('lastProblem');" : "lsSet('lastProblem', " + JSON.stringify(initialProblem) + ");") +
      "renderSidebar();})()");
  }
  return check;
}

async function checkNarrowRunFeedback(send, viewport) {
  const check = {name:'窄屏快捷键自测可见进度并能定位结果', pass:false, detail:''};
  const evaluate = (expression, wait) => evaluatePage(send, expression, wait);
  const previousLast = await evaluate("lsGet('lastProblem')");
  try {
    await send('Emulation.setDeviceMetricsOverride', {width:320,height:700,deviceScaleFactor:1,mobile:false});
    if (!await evaluate("openProblem('2020a1')", true)) throw new Error('未打开自测题目');
    await evaluate(`(() => {
      const nativeFetch = window.fetch;
      let release;
      const gate = new Promise(resolve => release = resolve);
      window.verifyRunFeedback = {nativeFetch,release};
      window.fetch = (url, init) => url === '/api/run/2020a1' ? gate.then(() => nativeFetch(url,init)) : nativeFetch(url,init);
      const code = document.getElementById('code');
      code.value = '#include <cstdio>\\nint main(){std::puts("narrow keyboard run output");}\\n';
      code.scrollIntoView({block:'center'});
      code.focus({preventScroll:true});
      code.setSelectionRange(0,0);
    })()`);
    await pressKey(send,'Enter','Enter',13,10);
    const progress = await evaluate(`(() => {
      const status = document.getElementById('editor-run-status');
      const rect = status.getBoundingClientRect();
      return activeRun?.id === '2020a1' && document.activeElement.id === 'code' && innerWidth === 320 &&
        status.textContent.includes('自测进行中') && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight;
    })()`);
    await evaluate('window.verifyRunFeedback.release()');
    const deadline = performance.now() + 45000;
    let completed = false;
    while (!completed && performance.now() < deadline) {
      completed = await evaluate(`(() => {
        const status = document.getElementById('editor-run-status');
        const rect = status.getBoundingClientRect();
        return status.textContent === '自测完成' && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight &&
          document.getElementById('customout').textContent.includes('narrow keyboard run output');
      })()`);
      if (!completed) await sleep(65);
    }
    const resultVisible = await evaluate(`(() => {
      document.getElementById('editor-run-view').click();
      const item = document.querySelector('#customout .runhd');
      const rect = item?.getBoundingClientRect();
      return document.activeElement.id === 'customout' && rect?.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight;
    })()`);
    check.pass = progress && completed && resultVisible;
    check.detail = '320 像素内有运行状态' + progress + ' 原位反馈真实运行完成' + completed + ' 点击后结果可见' + resultVisible;
  } catch (error) { check.detail = error.message; }
  finally {
    await evaluate(`(() => {
      const probe = window.verifyRunFeedback;
      if (probe){ probe.release(); window.fetch = probe.nativeFetch; delete window.verifyRunFeedback; }
      runReceipts.delete('runin-2020a1');
      backToList();
      const last = ${JSON.stringify(previousLast)};
      if (last == null) lsDel('lastProblem'); else lsSet('lastProblem', last);
    })()`);
    await send('Emulation.setDeviceMetricsOverride', {...viewport,deviceScaleFactor:1,mobile:false});
  }
  return check;
}

async function runChecks() {
  let wsUrl = null;
  for (let i = 0; i < 60 && !wsUrl && !launchError && proc.exitCode === null && proc.signalCode === null; i++) {
    await sleep(250);
    try {
      const port = Number(fs.readFileSync(portFile, 'utf8').split(/\r?\n/, 1)[0]);
      if (!Number.isInteger(port) || port <= 0 || port > 65535) continue;
      const list = await (await fetch("http://127.0.0.1:" + port + "/json/list", { signal:AbortSignal.timeout(1000) })).json();
      const pg = list.find(t => t.type === "page");
      if (pg) wsUrl = pg.webSocketDebuggerUrl;
    } catch {}
  }
  if (!wsUrl) { console.log("无法连上 headless Chrome，请检查 CHROME_PATH" + (launchError ? "：" + launchError : "")); return 2; }

  ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('等待浏览器连接超时')), 10000);
    ws.onopen = () => { clearTimeout(timer); resolve(); };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('浏览器连接失败')); };
    ws.onclose = ws.onerror;
  });

  let id = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    pending.get(message.id)?.finish(null, message);
  };
  ws.onclose = () => {
    for (const request of pending.values()) request.finish(new Error('浏览器连接已关闭'));
  };
  const send = (method, params = {}, timeout = 120000) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timer = setTimeout(() => finish(new Error(method + ' 响应超时')), timeout);
    function finish(error, message) {
      clearTimeout(timer);
      pending.delete(requestId);
      if (error) reject(error); else resolve(message);
    }
    pending.set(requestId, {finish});
    try { ws.send(JSON.stringify({ id:requestId, method, params })); }
    catch (error) { finish(error); }
  });

  const VW = Number(process.env.VUI_W) || 1440;
  const VH = Number(process.env.VUI_H) || 900;
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
  await send("Runtime.enable");
  const pageUrl = new URL(URL_BASE + "/" + (THEME ? "?theme=" + THEME : "") + "#oj").href;
  const navigation = await send("Page.navigate", { url: pageUrl });
  const navigationError = navigation.error?.message || navigation.result?.errorText;
  if (navigationError) {
    console.log("无法打开 OJ 页面：" + navigationError);
    return 2;
  }

  // 键盘检查要求 OJ 页面实际获得焦点，题库行出现后才开始操作。
  await send("Page.bringToFront");
  const readyExpression = `(() => {
    if (location.href !== ${JSON.stringify(pageUrl)} || document.readyState !== "complete" ||
        !document.querySelector("#setlist tr.prow")) return false;
    window.focus();
    return document.hasFocus();
  })()`;
  const readyDeadline = performance.now() + 15000;
  let ready = false;
  while (performance.now() < readyDeadline) {
    const state = await send("Runtime.evaluate", { expression: readyExpression, returnByValue: true });
    ready = state.result?.result?.value === true;
    if (ready) break;
    await sleep(50);
  }
  if (!ready) {
    console.log("OJ 页面未就绪：等待题库渲染或页面焦点超时。");
    return 2;
  }

  const keyboardImport = await checkKeyboardImport(send);
  const editorKeyboard = await checkEditorKeyboard(send);
  const editorFeel = await checkEditorFeel(send);
  const editorIntelligence = await checkEditorIntelligence(send);
  const narrowRunFeedback = await checkNarrowRunFeedback(send, {width:VW,height:VH});

  // 注意：工作目录含中文时 new URL(...).pathname 是百分号编码的，必须用 fileURLToPath
  const toolsDir = path.dirname(fileURLToPath(import.meta.url));
  const payload = fs.readFileSync(path.join(toolsDir, "verify-ui-payload.js"), "utf8").trimEnd();
  const problem = JSON.parse(fs.readFileSync(path.join(toolsDir, "..", "problems", "2020a3.json"), "utf8"));
  const index = problem.tests.findIndex(test => !test.sample && test.input.length > 900);
  const test = problem.tests[index];
  const caseFixture = {
    id:problem.id, name:test.name, index,
    hash:createHash('sha256').update(test.input).digest('hex'),
    preview:test.input.slice(0, 900), length:test.input.length
  };
  const expression = payload + "(" + JSON.stringify(caseFixture) + ")";
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, 240000);
  let out = null;
  // 页面如果在求值过程中刷新/跳转（比如某条检查触发了 location.reload），CDP 会丢掉上下文，
  // r.result 直接不存在。这时要给一句人话，而不是抛 "Cannot read properties of undefined"。
  if (!r || !r.result) {
    console.log("探针执行失败：求值上下文丢失（页面在检查过程中刷新或跳转了？）");
    return 2;
  }
  // 探针里抛异常时，CDP 把异常放在 exceptionDetails，而 result.value 是空的。
  // 以前这里只打印 description（同样是 undefined），于是页面崩了却只看到一句「undefined」——
  // 完全不知道错在哪。把真实的异常信息和行号打出来。
  const ex = r.result.exceptionDetails;
  if (ex) {
    const raw = (ex.exception && (ex.exception.description || ex.exception.value)) || ex.text || "(没有描述)";
    console.log("探针执行失败：探针里抛异常 →");
    String(raw).split("\n").slice(0, 5).forEach(function(l){ console.log("    " + l); });
    // 行号是页面内联脚本的，不是 payload 文件的——别写错地方误导人
    return 2;
  }
  try { out = JSON.parse(r.result.result.value); } catch (e) { console.log("探针执行失败:", r.result.result && r.result.result.description); return 2; }

  // 防「套件自己被悄悄削弱」：检查项被误删/改名时，套件会少跑几条却照样退出 0。
  // 这里把期望条数写死，少一条就报错（加检查时必须同步改这个数）。
  const EXPECTED_CHECKS = Number(process.env.VUI_EXPECT || 152);
  if (!out || !Array.isArray(out.checks)) { console.log("探针没有返回 checks，套件可能被改坏"); return 2; }
  out.checks.push(keyboardImport, editorKeyboard, editorFeel, editorIntelligence, narrowRunFeedback);
  if (out.checks.length < EXPECTED_CHECKS) {
    console.log("✗ 检查项少了：只跑了 " + out.checks.length + " 条，预期至少 " + EXPECTED_CHECKS + " 条（有检查被删掉或提前中断？）");
    return 1;
  }
  let pass = 0, fail = 0;
  for (const c of out.checks) {
    if (c.pass) { pass++; console.log("  ✓ " + c.name.padEnd(20) + (c.detail || "")); }
    else { fail++; console.log("  ✗ " + c.name.padEnd(20) + (c.detail || "")); }
  }
  console.log("");
  if (out.uncaught && out.uncaught.length) { console.log("未捕获异常 " + out.uncaught.length + " 个："); out.uncaught.forEach(e => console.log("  · " + e)); fail++; }
  else console.log("  未捕获异常            0 个");
  console.log("");
  console.log("UI 行为自检" + (THEME ? "·" + THEME : "") + "（" + VW + "x" + VH + "）：" + pass + " 通过 / " + fail + " 失败（共 " + out.checks.length + " 条）");
  return fail ? 1 : 0;
}

try {
  process.exitCode = await runChecks();
} catch (error) {
  if (!interrupted) console.error('浏览器检查失败 ' + error.message);
  process.exitCode = 2;
} finally {
  try { await cleanup(); }
  catch (error) {
    if (!interrupted) reportCleanupError(error);
    process.exitCode = 1;
  }
}
