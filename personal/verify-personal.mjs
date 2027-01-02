import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { loadPersonalPlan } from './extract-plan.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const sourceHtml = path.join(here, '华师复试60天学习计划.html');
const expected = loadPersonalPlan(sourceHtml);
const outDir = path.join(here, 'out');
const exeName = fs.readdirSync(outDir).find(name => name.endsWith('-6.26.4-portable.exe'));
if (!exeName) throw new Error('未找到个人计划 EXE');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-personal-verify-'));
const exeCopy = path.join(temp, 'personal-portable.exe');
fs.copyFileSync(path.join(outDir, exeName), exeCopy);
const dataDir = path.join(temp, 'data');
const profile = path.join(temp, 'chrome');
fs.mkdirSync(profile);
const port = 18431;
const exe = spawn(exeCopy, [], {
  env: { ...process.env, OJ_EXE_DATA_DIR: dataDir, OJ_EXE_PORT: String(port), OJ_EXE_NO_BROWSER: '1' },
  stdio: 'ignore', windowsHide: true
});
const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const chromeProfile = path.join(temp, 'chrome-profile');
fs.mkdirSync(chromeProfile);
const browser = spawn(chromePath, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--disable-popup-blocking',
  '--remote-debugging-port=0', '--user-data-dir=' + chromeProfile, 'about:blank'], { stdio: 'ignore', windowsHide: true });
let ws;
let acceptDialogs = false;
const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? ' — ' + detail : ''));
  if (!ok) throw new Error(name + (detail ? '：' + detail : ''));
}

async function killTree(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  try { spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 }); } catch {}
  await Promise.race([new Promise(resolve => child.once('close', resolve)), sleep(5000)]);
}

try {
  let instance = null;
  for (let i = 0; i < 100 && !instance; i++) {
    await sleep(250);
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/api/instance', { signal: AbortSignal.timeout(1000) });
      if (r.ok) instance = await r.json();
    } catch {}
  }
  assert.ok(instance, '个人计划 EXE 服务未就绪');
  check('EXE 服务启动并返回版本', instance.app === 'ecnu-oj' && instance.version === '6.26.4', JSON.stringify({ app: instance.app, version: instance.version }));

  const embedded = await (await fetch('http://127.0.0.1:' + port + '/personal-plan')).text();
  check('EXE 内置完整个人计划原文', embedded === expected.html, 'SHA256=' + expected.sha256);
  const planScript = await fetch('http://127.0.0.1:' + port + '/js/personal-plan.js');
  check('个人计划外壳脚本可读取', planScript.status === 200 && (await planScript.text()).includes('PLAN_SUMMARY'));
  const stressScript = await fetch('http://127.0.0.1:' + port + '/js/stress-test.js');
  check('EXE 内置对拍中心脚本', stressScript.status === 200 && (await stressScript.text()).includes('GENERATORS'));
  const stressPage = await (await fetch('http://127.0.0.1:' + port + '/')).text();
  check('EXE 页面包含对拍面板控件', stressPage.includes('id="stresscard"') && stressPage.includes('js/stress-test.js'));
  const data = await (await fetch('http://127.0.0.1:' + port + '/api/study')).json();
  check('原有三条机考路线数据仍保留', Array.isArray(data.plans) && data.plans.length === 3, data.plans.map(p => p.id).join(', '));

  let wsUrl = '';
  for (let i = 0; i < 80 && !wsUrl; i++) {
    await sleep(200);
    try {
      const devPort = Number(fs.readFileSync(path.join(chromeProfile, 'DevToolsActivePort'), 'utf8').split(/\r?\n/, 1)[0]);
      const list = await (await fetch('http://127.0.0.1:' + devPort + '/json/list', { signal: AbortSignal.timeout(1000) })).json();
      wsUrl = list.find(item => item.type === 'page')?.webSocketDebuggerUrl || '';
    } catch {}
  }
  assert.ok(wsUrl, '无法连接 headless Chrome');
  ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('WebSocket 连接失败')); });
  let seq = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Page.javascriptDialogOpening' && acceptDialogs) {
      acceptDialogs = false;
      send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    }
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); p.resolve(msg); }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + ' 超时')); }, 30000);
    pending.set(id, { resolve: msg => { clearTimeout(timer); resolve(msg); } });
    ws.send(JSON.stringify({ id, method, params }));
  });
  async function evaluate(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
    return r.result?.result?.value;
  }
  async function waitFor(expression, label, timeout = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try { if (await evaluate(expression)) return true; } catch {}
      await sleep(120);
    }
    throw new Error('等待超时：' + label);
  }
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/#home' });
  await waitFor("document.readyState==='complete' && !!document.getElementById('wb-personal-plan-card')", '首页个人计划摘要卡');
  const home = await evaluate(`(() => {
    const card = document.getElementById('wb-personal-plan-card');
    return { text: card.textContent, routes: document.querySelector('#wb-routes h2')?.textContent, button: document.querySelector('#wb-routes .wb-btn-arrow')?.textContent };
  })()`);
  check('首页显示个人计划摘要与今日/总进度', home.text.includes('我的个人计划 · 60 天') && home.text.includes('今日任务 0 / 10 项') && home.text.includes('总完成 0 / 599 项（0%）') && home.text.includes('Day 1'), home.text.replace(/\s+/g, ' ').slice(0, 170));
  check('旧版路线降级为次级入口', home.routes === '原机考复习路线（旧版）' && home.button === '查看旧版路线 →', home.routes + ' / ' + home.button);
  const execution = await evaluate(`(() => ({
    card: !!document.getElementById('wb-personal-today'),
    rows: document.querySelectorAll('#wb-personal-today [data-pp-home-task]').length,
    loads: document.querySelectorAll('#wb-personal-today .pp-load-btn').length,
    pressed: [...document.querySelectorAll('#wb-personal-today .pp-load-btn')].every(button => button.hasAttribute('aria-pressed')),
    rowLabels: [...document.querySelectorAll('#wb-personal-today [data-pp-home-task]')].every(input => input.hasAttribute('aria-label')),
    summary: !!document.querySelector('#wb-personal-today .pp-exec-summary'),
    capacityTrack: !!document.querySelector('#wb-personal-today .pp-capacity-track'),
    output: !!document.querySelector('#wb-personal-today .pp-output'),
    weekly: !!document.getElementById('wb-personal-weekly'),
    exam: !!document.querySelector('#wb-personal-today .pp-exam-row input[type=date]')
  }))()`);
  check('首页显示个人计划今日执行台和周检视', execution.card && execution.rows === 10 && execution.loads === 3 && execution.output && execution.weekly && execution.exam, JSON.stringify(execution));
  check('执行台提供容量摘要、进度条和可访问标签', execution.pressed && execution.rowLabels && execution.summary && execution.capacityTrack, JSON.stringify(execution));
  await evaluate("document.querySelector('#wb-personal-today .pp-load-btn[onclick*=\"minimum\"]').click()");
  const minimumRows = await evaluate("document.querySelectorAll('#wb-personal-today [data-pp-home-task]').length");
  check('最低完成模式只保留核心任务', minimumRows === 5, '当前显示=' + minimumRows);
  await evaluate("document.querySelector('#wb-personal-today .pp-load-btn[onclick*=\"standard\"]').click()");
  await evaluate("wbPersonalSetExamDate('2027-02-01')");
  const examText = await evaluate("({ value: document.querySelector('#wb-personal-today .pp-exam-row input[type=date]').value, text: document.querySelector('#wb-personal-today .pp-exam-row').textContent })");
  check('考试日期倒计时设置可保存', examText.value === '2027-02-01' && examText.text.includes('剩余'), JSON.stringify(examText).replace(/\s+/g, ' '));
  await evaluate("wbPersonalSaveOutput(1,'gap','内容缺口与表达问题测试')");
  const metaAfterHome = await evaluate("JSON.parse(localStorage.getItem('ecnu-personal-plan-meta-v1') || '{}')");
  check('面试英语产物记录写入增强数据', metaAfterHome.outputs?.['1']?.gap === '内容缺口与表达问题测试' && metaAfterHome.examDate === '2027-02-01', JSON.stringify({ examDate: metaAfterHome.examDate, output: metaAfterHome.outputs?.['1'] }));
  const capacityCheck = await evaluate(`(() => {
    const state = JSON.parse(localStorage.getItem('ecnu-reexam-60-day-plan-v1') || '{}');
    const oldStart = state.startDate;
    const d = new Date(); d.setDate(d.getDate() - 7);
    state.startDate = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    localStorage.setItem('ecnu-reexam-60-day-plan-v1', JSON.stringify(state));
    wbPersonalSetDailyCapacity(500); wbPersonalSetLoadMode('intensive');
    const meta = JSON.parse(localStorage.getItem('ecnu-personal-plan-meta-v1') || '{}');
    const summary = document.querySelector('#wb-personal-today .pp-exec-summary')?.textContent || '';
    state.startDate = oldStart; localStorage.setItem('ecnu-reexam-60-day-plan-v1', JSON.stringify(state));
    wbPersonalSetDailyCapacity(390); wbPersonalSetLoadMode('standard');
    return { summary, catchUp: meta.catchUp, hasOverflow: Number(meta.catchUp?.overflowCount) > 0, hasReason: meta.catchUp?.items?.some(item => ['missed', 'exam-risk', 'overdue-review'].includes(item.reason)), hasEstimate: meta.catchUp?.items?.every(item => Number.isInteger(item.estimateMin) && item.estimateMin > 0) };
  })()`);
  check('自适应容量生成补做队列和溢出统计', capacityCheck.hasOverflow && capacityCheck.hasReason && capacityCheck.hasEstimate && capacityCheck.summary.includes('日容量'), JSON.stringify({ summary: capacityCheck.summary, overflow: capacityCheck.catchUp?.overflowCount, items: capacityCheck.catchUp?.items?.length }));
  const overCapacityCheck = await evaluate(`(() => {
    const state = JSON.parse(localStorage.getItem('ecnu-reexam-60-day-plan-v1') || '{}');
    const oldStart = state.startDate;
    const d = new Date(); d.setDate(d.getDate() - 7);
    state.startDate = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    localStorage.setItem('ecnu-reexam-60-day-plan-v1', JSON.stringify(state));
    wbPersonalSetDailyCapacity(120); wbPersonalSetLoadMode('intensive');
    const meta = JSON.parse(localStorage.getItem('ecnu-personal-plan-meta-v1') || '{}');
    const result = {
      rows: document.querySelectorAll('#wb-personal-today [data-pp-home-task]').length,
      overcap: !!document.querySelector('#wb-personal-today .pp-overcap'),
      overflow: meta.catchUp?.overflowCount,
      history: !!document.querySelector('#wb-personal-today .pp-history-note'),
      catchItems: (meta.catchUp?.items || []).filter(item => !['deferred', 'skipped'].includes(item.status)).length
    };
    state.startDate = oldStart; localStorage.setItem('ecnu-reexam-60-day-plan-v1', JSON.stringify(state));
    wbPersonalSetDailyCapacity(390); wbPersonalSetLoadMode('standard');
    return result;
  })()`);
  check('容量不足时今日任务仍完整保留且不产生溢出', overCapacityCheck.rows === 10 && overCapacityCheck.overcap && overCapacityCheck.overflow === 0 && overCapacityCheck.history && overCapacityCheck.catchItems === 0, JSON.stringify(overCapacityCheck));
  const backlogCapCheck = await evaluate(`(() => {
    const state = JSON.parse(localStorage.getItem('ecnu-reexam-60-day-plan-v1') || '{}');
    const oldStart = state.startDate;
    const d = new Date(); d.setDate(d.getDate() - 30);
    state.startDate = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    localStorage.setItem('ecnu-reexam-60-day-plan-v1', JSON.stringify(state));
    wbPersonalSetDailyCapacity(500); wbPersonalSetLoadMode('intensive');
    const meta = JSON.parse(localStorage.getItem('ecnu-personal-plan-meta-v1') || '{}');
    const historyText = document.querySelector('#wb-personal-today .pp-history-note')?.textContent || '';
    const result = { overflow: meta.catchUp?.overflowCount, historyCount: Number((historyText.match(/另有 (\\d+) 项/) || [])[1] || 0) };
    state.startDate = oldStart; localStorage.setItem('ecnu-reexam-60-day-plan-v1', JSON.stringify(state));
    wbPersonalSetDailyCapacity(390); wbPersonalSetLoadMode('standard');
    return result;
  })()`);
  check('补做只评估最近窗口且溢出有上限', backlogCapCheck.overflow > 0 && backlogCapCheck.overflow <= 24 && backlogCapCheck.historyCount > 0, JSON.stringify(backlogCapCheck));
  const catchUpWriteCheck = await evaluate(`(async () => {
    const before = JSON.parse(localStorage.getItem('ecnu-personal-plan-meta-v1') || '{}').catchUp?.generatedAt || 0;
    wbPersonalRefresh();
    await new Promise(resolve => setTimeout(resolve, 80));
    const after = JSON.parse(localStorage.getItem('ecnu-personal-plan-meta-v1') || '{}').catchUp?.generatedAt || 0;
    return { before, after, stable: before === after };
  })()`);
  check('重复刷新不重写补做生成时间', catchUpWriteCheck.stable, JSON.stringify(catchUpWriteCheck));
  const homeScroll = await evaluate(`(async () => {
    const target = Math.min(280, Math.max(0, document.documentElement.scrollHeight - window.innerHeight));
    window.scrollTo({ top: target, left: 0, behavior: 'instant' });
    await new Promise(resolve => setTimeout(resolve, 40));
    const before = Math.round(window.scrollY);
    wbPersonalSetLoadMode('minimum');
    await new Promise(resolve => setTimeout(resolve, 120));
    return { before, after: Math.round(window.scrollY) };
  })()`);
  check('首页执行台刷新保留页面滚动位置', Math.abs(homeScroll.after - homeScroll.before) <= 4, JSON.stringify(homeScroll));
  await evaluate("wbPersonalSetLoadMode('standard')");
  const catchUpHandling = await evaluate(`(async () => {
    const STATE_KEY = 'ecnu-reexam-60-day-plan-v1', META_KEY = 'ecnu-personal-plan-meta-v1';
    const state = JSON.parse(localStorage.getItem(STATE_KEY) || '{}');
    const oldStart = state.startDate;
    const pad = n => String(n).padStart(2, '0');
    const key = date => date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
    const d = new Date(); d.setDate(d.getDate() - 7); state.startDate = key(d);
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
    wbPersonalSetDailyCapacity(500); wbPersonalSetLoadMode('intensive');
    const meta = JSON.parse(localStorage.getItem(META_KEY) || '{}');
    const active = (meta.catchUp?.items || []).filter(item => item.status === 'queued' || item.status === 'started');
    const item = active[0];
    if (!item) {
      state.startDate = oldStart; localStorage.setItem(STATE_KEY, JSON.stringify(state));
      wbPersonalSetDailyCapacity(390); wbPersonalSetLoadMode('standard');
      return { error: 'no active catch-up item' };
    }
    const before = { spent: meta.catchUp.spentMin, rows: document.querySelectorAll('#wb-personal-today [data-pp-home-task]').length };
    wbPersonalCatchUpAction(item.taskId, 'deferred');
    await new Promise(r => setTimeout(r, 100));
    const metaDeferred = JSON.parse(localStorage.getItem(META_KEY) || '{}');
    const report = OJPersonalPlan.readReportSnapshot();
    const deferred = {
      status: (metaDeferred.catchUp?.items || []).find(it => it.taskId === item.taskId)?.status,
      itemRows: !!document.querySelector('#wb-personal-today [data-pp-home-task="' + item.taskId + '"]'),
      handled: !!document.querySelector('#wb-personal-today .pp-handled'),
      spent: metaDeferred.catchUp?.spentMin,
      capacity: metaDeferred.catchUp?.capacityMin,
      queuedCount: report.catchUp?.queuedCount,
      expectedQueued: (metaDeferred.catchUp?.items || []).filter(it => it.status === 'queued' || it.status === 'started').length
    };
    wbPersonalCatchUpAction(item.taskId, 'restore');
    await new Promise(r => setTimeout(r, 100));
    const metaRestored = JSON.parse(localStorage.getItem(META_KEY) || '{}');
    const restored = { status: (metaRestored.catchUp?.items || []).find(it => it.taskId === item.taskId)?.status, itemRows: !!document.querySelector('#wb-personal-today [data-pp-home-task="' + item.taskId + '"]'), spent: metaRestored.catchUp?.spentMin };
    wbPersonalCatchUpAction(item.taskId, 'skipped');
    await new Promise(r => setTimeout(r, 100));
    const metaSkipped = JSON.parse(localStorage.getItem(META_KEY) || '{}');
    const skipped = { status: (metaSkipped.catchUp?.items || []).find(it => it.taskId === item.taskId)?.status, itemRows: !!document.querySelector('#wb-personal-today [data-pp-home-task="' + item.taskId + '"]'), handled: !!document.querySelector('#wb-personal-today .pp-handled') };
    wbPersonalCatchUpAction(item.taskId, 'restore');
    await new Promise(r => setTimeout(r, 80));
    wbPersonalSetDailyCapacity(120);
    await new Promise(r => setTimeout(r, 100));
    wbPersonalCatchUpAction(item.taskId, 'deferred');
    await new Promise(r => setTimeout(r, 100));
    wbPersonalCatchUpAction(item.taskId, 'restore');
    await new Promise(r => setTimeout(r, 120));
    const metaPinned = JSON.parse(localStorage.getItem(META_KEY) || '{}');
    const pinned = {
      status: (metaPinned.catchUp?.items || []).find(it => it.taskId === item.taskId)?.status,
      itemRows: !!document.querySelector('#wb-personal-today [data-pp-home-task="' + item.taskId + '"]'),
      overcap: !!document.querySelector('#wb-personal-today .pp-overcap'),
      spent: metaPinned.catchUp?.spentMin,
      capacity: metaPinned.catchUp?.capacityMin
    };
    state.startDate = oldStart; localStorage.setItem(STATE_KEY, JSON.stringify(state));
    wbPersonalSetDailyCapacity(390); wbPersonalSetLoadMode('standard');
    return { id: item.taskId, before, deferred, restored, skipped, pinned };
  })()`);
  check('补做延后/跳过释放容量并可从首页恢复', catchUpHandling.id && catchUpHandling.deferred.status === 'deferred' && catchUpHandling.deferred.itemRows === false && catchUpHandling.deferred.handled && catchUpHandling.deferred.spent <= catchUpHandling.deferred.capacity && catchUpHandling.deferred.queuedCount === catchUpHandling.deferred.expectedQueued && catchUpHandling.restored.status === 'queued' && catchUpHandling.restored.itemRows === true && catchUpHandling.skipped.status === 'skipped' && catchUpHandling.skipped.itemRows === false && catchUpHandling.skipped.handled, JSON.stringify(catchUpHandling));
  check('超容量时恢复的补做项仍固定回到今日计划', catchUpHandling.pinned?.status === 'queued' && catchUpHandling.pinned.itemRows === true && catchUpHandling.pinned.overcap && catchUpHandling.pinned.spent > catchUpHandling.pinned.capacity, JSON.stringify(catchUpHandling.pinned));

  await evaluate("document.querySelector('#wb-personal-plan-card .pp-home-primary').click()");
  try {
    await waitFor(`(() => {
      const f = document.getElementById('wb-personal-plan-frame');
      return !!f && !!f.contentDocument && f.contentDocument.readyState === 'complete' && f.contentDocument.querySelectorAll('#dayList .day-button').length === 60;
    })()`, '个人计划 iframe 加载');
  } catch (error) {
    console.log('DEBUG iframe:', await evaluate(`(() => {
      const f = document.getElementById('wb-personal-plan-frame');
      let inner = null;
      try { inner = f ? { ready: f.contentDocument?.readyState, href: f.contentSrc || f.src, btn: f.contentDocument?.querySelectorAll('#dayList .day-button').length, text: f.contentDocument?.body?.innerText?.slice(0, 200) } : null; } catch (e) { inner = String(e); }
      return { tab: document.body.dataset.tab, plan: document.getElementById('planbox')?.innerHTML.slice(0, 900), hasFrame: !!f, mode: window.wbPlanMode, inner };
    })()`));
    throw error;
  }
  const frameInfo = await evaluate(`(() => {
    const f = document.getElementById('wb-personal-plan-frame');
    const d = f.contentDocument;
    return {
      height: Math.round(f.getBoundingClientRect().height),
      days: d.querySelectorAll('#dayList .day-button').length,
      phases: d.querySelector('#phaseFilter').options.length,
      summary: d.querySelector('#summaryGrid').textContent.replace(/\\s+/g, ' ').trim(),
      taskCount: d.querySelectorAll('.task input[type=checkbox]').length,
      materials: d.querySelectorAll('[data-material-tab]').length,
      modeButtons: document.querySelectorAll('#planbox .pp-mode-btn').length
    };
  })()`);
  check('计划页默认展示完整 60 天个人计划', frameInfo.days === 60 && frameInfo.phases === 10 && frameInfo.taskCount >= 9 && frameInfo.modeButtons === 2, JSON.stringify(frameInfo));
  check('iframe 使用有界视口而非拉成长页', frameInfo.height >= 620 && frameInfo.height <= 1040 && frameInfo.summary.includes('599'), '高度=' + frameInfo.height + '，摘要=' + frameInfo.summary.slice(0, 120));
  const enhancedFrame = await evaluate(`(() => { const d = document.getElementById('wb-personal-plan-frame').contentDocument; const toolbar = d.getElementById('wb-pp-enhanced-toolbar'); const settings = d.querySelector('.toolbar'); const style = toolbar ? d.defaultView.getComputedStyle(toolbar) : null; return { toolbar: !!toolbar, toolbarClass: toolbar?.classList.contains('pp-enhanced-toolbar'), styled: !!style && style.display === 'flex' && style.borderLeftWidth !== '0px', toolbarRole: toolbar?.getAttribute('role'), toolbarBeforeSettings: !!(toolbar && settings && toolbar.nextElementSibling === settings), settingsClass: settings?.classList.contains('pp-plan-settings'), settingsLabel: settings?.getAttribute('aria-label'), reviews: d.querySelectorAll('.pp-review-actions').length, dots: d.querySelectorAll('.pp-review-dots').length, resultButtons: d.querySelectorAll('button[data-review-result]').length, labelledButtons: [...d.querySelectorAll('button[data-review-result]')].every(button => button.hasAttribute('aria-label')), dayBanner: !!d.getElementById('wb-pp-day60-banner') }; })()`);
  check('个人计划页顶部显示执行增强工具栏和四种复习结果', enhancedFrame.toolbar && enhancedFrame.toolbarClass && enhancedFrame.styled && enhancedFrame.toolbarRole === 'toolbar' && enhancedFrame.toolbarBeforeSettings && enhancedFrame.settingsClass && enhancedFrame.settingsLabel === '计划设置' && enhancedFrame.reviews === frameInfo.taskCount && enhancedFrame.dots === frameInfo.taskCount && enhancedFrame.resultButtons === frameInfo.taskCount * 4 && enhancedFrame.labelledButtons && !enhancedFrame.dayBanner, JSON.stringify(enhancedFrame));
  const daySwitch = await evaluate(`(async () => {
    const f = document.getElementById('wb-personal-plan-frame'), d = f.contentDocument;
    const clickDay = day => Array.from(d.querySelectorAll('#dayList .day-button')).find(b => b.dataset.day === String(day))?.click();
    clickDay(2);
    await new Promise(r => setTimeout(r, 180));
    const tasks = d.querySelectorAll('.task input[type=checkbox]').length;
    const actions = d.querySelectorAll('.pp-review-actions').length;
    const active = d.querySelector('.day-button.active')?.dataset.day;
    const toolbar = !!d.getElementById('wb-pp-enhanced-toolbar');
    clickDay(1);
    await new Promise(r => setTimeout(r, 180));
    return { tasks, actions, active, toolbar, back: d.querySelector('.day-button.active')?.dataset.day };
  })()`);
  check('切换日期后复习增强控件立即恢复', daySwitch.active === '2' && daySwitch.tasks > 0 && daySwitch.actions === daySwitch.tasks && daySwitch.toolbar && daySwitch.back === '1', JSON.stringify(daySwitch));
  const sticky = await evaluate(`(async () => {
    const f = document.getElementById('wb-personal-plan-frame');
    const w = f.contentWindow, d = f.contentDocument;
    w.scrollTo({ top: 2200, left: 0, behavior: 'instant' });
    await new Promise(resolve => setTimeout(resolve, 150));
    const sidebar = d.querySelector('.sidebar');
    const style = sidebar && w.getComputedStyle(sidebar);
    const rect = sidebar && sidebar.getBoundingClientRect();
    return { position: style?.position, top: Math.round(rect?.top || -1), scrollTop: Math.round(w.scrollY), innerHeight: w.innerHeight, stickyWorks: style?.position === 'sticky' && rect && rect.top >= -1 && rect.top <= 40 };
  })()`);
  check('个人计划内部滚动并保留左侧日程粘性导航', sticky.position === 'sticky' && sticky.scrollTop > 1000 && sticky.stickyWorks, JSON.stringify(sticky));
  await evaluate(`(async () => { const d = document.getElementById('wb-personal-plan-frame').contentDocument; for (const result of ['good', 'good', 'good', 'good']) { const button = d.querySelector('button[data-review-result="' + result + '"]'); button.click(); await new Promise(resolve => setTimeout(resolve, 40)); } })()`);
  const reviewMeta = await evaluate("JSON.parse(localStorage.getItem('ecnu-personal-plan-meta-v1') || '{}')");
  check('个人任务支持完整 1-2-4-7 四槽位复习', reviewMeta.review?.['d1-machine-0']?.slots?.length === 4 && JSON.stringify(reviewMeta.review['d1-machine-0'].slots.map(slot => slot.offsetDays)) === JSON.stringify([1, 2, 4, 7]) && reviewMeta.review['d1-machine-0'].status === 'completed' && reviewMeta.review['d1-machine-0'].stage === 4, JSON.stringify(reviewMeta.review?.['d1-machine-0']));
  const reviewAgain = await evaluate(`(async () => { const d = document.getElementById('wb-personal-plan-frame').contentDocument; const id = d.querySelectorAll('input[data-task]')[1].dataset.task; d.querySelectorAll('.pp-review-actions')[1].querySelector('button[data-review-result="again"]').click(); await new Promise(resolve => setTimeout(resolve, 80)); const first = JSON.parse(localStorage.getItem('ecnu-personal-plan-meta-v1') || '{}').review[id]; d.querySelectorAll('.pp-review-actions')[1].querySelector('button[data-review-result="hard"]').click(); await new Promise(resolve => setTimeout(resolve, 80)); const second = JSON.parse(localStorage.getItem('ecnu-personal-plan-meta-v1') || '{}').review[id]; return { id, again: first, advanced: second }; })()`);
  check('个人复习再来一次会保留当前槽并累计困难次数', reviewAgain.again?.stage === 0 && reviewAgain.again?.slots?.[0]?.result === 'again' && reviewAgain.again?.lapses === 1 && reviewAgain.advanced?.stage === 1 && reviewAgain.advanced?.slots?.[0]?.status === 'done', JSON.stringify({ id: reviewAgain.id, again: reviewAgain.again, advanced: reviewAgain.advanced }));
  await evaluate("document.querySelector('#planbox .pp-mode-btn[onclick*=\"legacy\"]').click()");
  await waitFor("document.querySelectorAll('#planbox .wb-plan-option').length === 3", '切到旧路线以测试滚动恢复');
  await evaluate("document.querySelector('#planbox .pp-mode-btn[onclick*=\"personal\"]').click()");
  await waitFor(`(() => { const f = document.getElementById('wb-personal-plan-frame'); return !!f && !!f.contentDocument && f.contentDocument.querySelectorAll('#dayList .day-button').length === 60; })()`, '切回个人计划以测试滚动恢复');
  await sleep(300);
  const scrollRestore = await evaluate(`(() => { const f = document.getElementById('wb-personal-plan-frame'); return { scrollTop: Math.round(f.contentWindow.scrollY), innerHeight: f.contentWindow.innerHeight }; })()`);
  check('切走再返回个人计划保留阅读位置', scrollRestore.scrollTop > 1500 && scrollRestore.scrollTop <= 2200, JSON.stringify(scrollRestore));

  const firstTask = await evaluate(`(() => {
    const d = document.getElementById('wb-personal-plan-frame').contentDocument;
    const cb = d.querySelector('input[data-task]');
    const id = cb.dataset.task;
    cb.click();
    return id;
  })()`);
  await sleep(350);
  const stored = await evaluate(`(() => {
    const raw = localStorage.getItem('ecnu-reexam-60-day-plan-v1');
    return { state: raw ? JSON.parse(raw) : null };
  })()`);
  check('勾选任务写入个人计划进度', stored.state && stored.state.done && stored.state.done[firstTask] === true && /^\d{4}-\d{2}-\d{2}$/.test(stored.state.startDate), firstTask);

  await evaluate(`(() => {
    const d = document.getElementById('wb-personal-plan-frame').contentDocument;
    const note = d.querySelector('[data-note="1"]');
    note.value = '个人计划复盘写入验证';
    note.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(200);
  const noteSaved = await evaluate(`(() => {
    const raw = JSON.parse(localStorage.getItem('ecnu-reexam-60-day-plan-v1') || '{}');
    return { note: raw.notes?.['1'], backup: studyBackup.collect()?.data?.['ecnu-reexam-60-day-plan-v1'] };
  })()`);
  check('今日复盘可保存并纳入学习数据备份', noteSaved.note === '个人计划复盘写入验证' && typeof noteSaved.backup === 'string' && noteSaved.backup.includes('个人计划复盘写入验证'), '备份键存在=' + Boolean(noteSaved.backup));

  const interactions = await evaluate(`(() => {
    const d = document.getElementById('wb-personal-plan-frame').contentDocument;
    const search = d.querySelector('#search');
    const phase = d.querySelector('#phaseFilter');
    const results = {};
    phase.value = '考前冲刺';
    phase.dispatchEvent(new Event('change', { bubbles: true }));
    results.phaseDays = d.querySelectorAll('#dayList .day-button').length;
    phase.value = '全部阶段';
    phase.dispatchEvent(new Event('change', { bubbles: true }));
    search.value = '自我介绍';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    results.searchDays = d.querySelectorAll('#dayList .day-button').length;
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    d.querySelector('[data-view="all"]').click();
    results.allDays = d.querySelectorAll('.day-card').length;
    d.querySelector('[data-view="day"]').click();
    results.buttons = {};
    for (const tab of ['english', 'comprehensive', 'subjects', 'scope', 'dialogue']) {
      const btn = d.querySelector('[data-material-tab="' + tab + '"]');
      btn.click();
      const content = d.querySelector('#materialsContent');
      results.buttons[tab] = { text: content.textContent.length, cards: content.querySelectorAll('.question-card,.curriculum-card,.practice-card').length };
    }
    results.copy = d.querySelectorAll('#materialsContent [data-copy]').length;
    results.totalText = d.querySelector('#summaryGrid').textContent.replace(/\\s+/g, ' ');
    return results;
  })()`);
  check('阶段和搜索筛选保留完整范围', interactions.phaseDays === 11 && interactions.searchDays > 0 && interactions.allDays === 60 && interactions.searchDays < 60, JSON.stringify({ phaseDays: interactions.phaseDays, searchDays: interactions.searchDays, allDays: interactions.allDays }));
  check('五组资料区全部可打开且有内容', ['english', 'comprehensive', 'subjects', 'scope', 'dialogue'].every(k => interactions.buttons[k].text > 300 && interactions.buttons[k].cards > 0), JSON.stringify(interactions.buttons));
  check('对话口令复制按钮存在', interactions.copy === 6, '按钮=' + interactions.copy);
  check('iframe 内勾选后的进度已刷新', interactions.totalText.includes('1 / 599'), interactions.totalText.slice(0, 120));
  const searchRerender = await evaluate(`(async () => {
    const d = document.getElementById('wb-personal-plan-frame').contentDocument;
    const search = d.querySelector('#search');
    search.focus();
    search.value = '自我介绍';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 180));
    const tasks = d.querySelectorAll('.task input[type=checkbox]').length;
    const actions = d.querySelectorAll('.pp-review-actions').length;
    const focus = d.activeElement?.id === 'search';
    const toolbar = !!d.getElementById('wb-pp-enhanced-toolbar');
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 180));
    return { tasks, actions, focus, toolbar, back: d.querySelectorAll('.task input[type=checkbox]').length };
  })()`);
  check('搜索重渲染后复习控件仍在且焦点不丢失', searchRerender.tasks > 0 && searchRerender.actions === searchRerender.tasks && searchRerender.focus && searchRerender.toolbar && searchRerender.back > 0, JSON.stringify(searchRerender));

  await evaluate("document.querySelector('#planbox .pp-mode-btn[onclick*=\"legacy\"]').click()");
  await waitFor("document.querySelectorAll('#planbox .wb-plan-option').length === 3 && !!document.querySelector('#planbox .wb-plan-body')", '旧版路线切换');
  const legacy = await evaluate("({ options: document.querySelectorAll('#planbox .wb-plan-option').length, day: document.querySelectorAll('#planbox .wb-day').length, frame: !!document.getElementById('wb-personal-plan-frame') })");
  check('旧版三条机考路线仍可切换', legacy.options === 3 && legacy.day > 0 && !legacy.frame, JSON.stringify(legacy));
  await evaluate("document.querySelector('#planbox .pp-mode-btn[onclick*=\"personal\"]').click()");
  await waitFor(`(() => { const f = document.getElementById('wb-personal-plan-frame'); return !!f && !!f.contentDocument && f.contentDocument.querySelectorAll('#dayList .day-button').length === 60; })()`, '切回个人计划');
  const restored = await evaluate(`(() => {
    const d = document.getElementById('wb-personal-plan-frame').contentDocument;
    const dayOne = Array.from(d.querySelectorAll('#dayList .day-button')).find(b => b.dataset.day === '1');
    if (dayOne) dayOne.click();
    const checked = d.querySelectorAll('input[data-task]:checked').length;
    const note = d.querySelector('[data-note="1"]')?.value;
    return { checked, note, summary: d.querySelector('#summaryGrid').textContent.replace(/\\s+/g, ' '), activeDay: d.querySelector('.day-button.active')?.dataset.day };
  })()`);
  check('切回个人计划后勾选和复盘仍在', restored.checked === 1 && restored.note === '个人计划复盘写入验证' && restored.summary.includes('1 / 599'), JSON.stringify(restored));

  await evaluate("document.querySelector('#tab-home').click()");
  await waitFor("document.body.dataset.tab === 'home' && !!document.getElementById('wb-personal-plan-card')", '返回首页');
  const home2 = await evaluate("document.getElementById('wb-personal-plan-card').textContent.replace(/\\s+/g, ' ')");
  check('首页摘要卡同步今日与总进度', home2.includes('今日任务 1 / 10 项') && home2.includes('总完成 1 / 599 项（0.2%）'), home2.slice(0, 180));
  const homeDone = await evaluate(`(() => {
    const rows = [...document.querySelectorAll('#wb-personal-today [data-pp-home-task]')];
    return { rows: rows.length, checked: rows.filter(input => input.checked).length, doneRows: rows.filter(input => input.closest('.pp-exec-row')?.classList.contains('done')).length };
  })()`);
  check('首页执行台保留已完成任务并显示勾选状态', homeDone.rows === 10 && homeDone.checked === 1 && homeDone.doneRows === 1, JSON.stringify(homeDone));
  const weekly = await evaluate(`(() => {
    const card = document.getElementById('wb-personal-weekly');
    return { facts: [...card.querySelectorAll('.pp-week-facts > div')].map(item => item.textContent.trim()), note: card.querySelector('.pp-week-note')?.textContent || '', zero: card.querySelectorAll('.pp-week-bar.zero').length };
  })()`);
  check('周检视按最近 7 天显示活跃天数和推进最少分类', weekly.facts.some(text => /^1.*活跃天数/.test(text)) && weekly.note.includes('近 7 天推进最少：') && weekly.zero === 6, JSON.stringify(weekly));
  const reportContext = await evaluate(`(async () => { const c = await wbJournalBuildContext(); const j = OJJournal.buildJson(c); return { personal: j.personalPlan, md: OJJournal.buildMarkdown(c).slice(0, 5000) }; })()`);
  check('学习报告包含个人计划快照', reportContext.personal && reportContext.personal.currentDay?.day === 1 && reportContext.personal.total?.done === 1 && reportContext.md.includes('个人 60 天复试计划') && reportContext.md.includes('内容缺口与表达问题测试'), JSON.stringify({ day: reportContext.personal?.currentDay?.day, total: reportContext.personal?.total, hasHeading: reportContext.md.includes('个人 60 天复试计划') }));
  const reviewQueue = await evaluate(`(async () => {
    const meta = JSON.parse(localStorage.getItem(OJPersonalPlan.META_KEY) || '{}');
    const row = OJPersonalPlan.taskRowsForDay(2)[0];
    const pad = n => String(n).padStart(2, '0');
    const key = date => date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
    const now = new Date();
    const today = key(now);
    const day = offset => key(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
    meta.review = meta.review && typeof meta.review === 'object' ? meta.review : {};
    meta.review[row.id] = { anchorDate: today, stage: 0, status: 'active', lapses: 0, updatedAt: Date.now(), slots: [
      { offsetDays: 1, dueDate: today, status: 'pending', result: null, doneAt: null },
      { offsetDays: 2, dueDate: day(2), status: 'pending', result: null, doneAt: null },
      { offsetDays: 4, dueDate: day(4), status: 'pending', result: null, doneAt: null },
      { offsetDays: 7, dueDate: day(7), status: 'pending', result: null, doneAt: null }
    ] };
    localStorage.setItem(OJPersonalPlan.META_KEY, JSON.stringify(meta));
    wbRenderHome();
    await new Promise(r => setTimeout(r, 120));
    const queue = document.querySelector('#wb-personal-today .pp-review-queue');
    return { id: row.id, queue: !!queue, rows: queue ? queue.querySelectorAll('.pp-review-queue-row').length : 0, buttons: queue ? queue.querySelectorAll('button[data-review-result]').length : 0, text: queue ? queue.textContent : '', inToday: !!document.querySelector('#wb-personal-today [data-pp-home-task="' + row.id + '"]') };
  })()`);
  check('首页到期复习队列显示非今日任务及四种结果', reviewQueue.queue && reviewQueue.rows === 1 && reviewQueue.buttons === 4 && reviewQueue.text.includes('第 1/4 槽') && !reviewQueue.inToday, JSON.stringify({ id: reviewQueue.id, queue: reviewQueue.queue, rows: reviewQueue.rows, buttons: reviewQueue.buttons, inToday: reviewQueue.inToday }));
  const reviewQueueAction = await evaluate(`(async () => {
    const id = ${JSON.stringify(reviewQueue.id)};
    const button = document.querySelector('#wb-personal-today .pp-review-queue button[data-review-result="good"]');
    if (button) button.click();
    await new Promise(r => setTimeout(r, 160));
    const meta = JSON.parse(localStorage.getItem(OJPersonalPlan.META_KEY) || '{}');
    return { stage: meta.review?.[id]?.stage, status: meta.review?.[id]?.status, queue: !!document.querySelector('#wb-personal-today .pp-review-queue') };
  })()`);
  check('首页复习队列记录结果后推进槽位', reviewQueueAction.stage === 1 && reviewQueueAction.status === 'active' && !reviewQueueAction.queue, JSON.stringify(reviewQueueAction));
  const homeToggle = await evaluate(`(async () => {
    const id = 'd1-machine-0';
    let input = document.querySelector('#wb-personal-today [data-pp-home-task="' + id + '"]');
    input.click();
    await new Promise(r => setTimeout(r, 160));
    const uncheck = { checked: document.querySelector('#wb-personal-today [data-pp-home-task="' + id + '"]')?.checked, state: JSON.parse(localStorage.getItem('ecnu-reexam-60-day-plan-v1') || '{}').done?.[id], rows: document.querySelectorAll('#wb-personal-today [data-pp-home-task]').length };
    input = document.querySelector('#wb-personal-today [data-pp-home-task="' + id + '"]');
    input.click();
    await new Promise(r => setTimeout(r, 160));
    const recheck = { checked: document.querySelector('#wb-personal-today [data-pp-home-task="' + id + '"]')?.checked, state: JSON.parse(localStorage.getItem('ecnu-reexam-60-day-plan-v1') || '{}').done?.[id] };
    return { uncheck, recheck };
  })()`);
  check('首页执行台可取消并重新勾选已完成任务', homeToggle.uncheck.checked === false && homeToggle.uncheck.state === false && homeToggle.uncheck.rows === 10 && homeToggle.recheck.checked === true && homeToggle.recheck.state === true, JSON.stringify(homeToggle));

  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 1, mobile: false });
  await evaluate("document.querySelector('#wb-personal-plan-card .pp-home-primary').click()");
  await waitFor(`(() => { const f = document.getElementById('wb-personal-plan-frame'); return !!f && !!f.contentDocument && f.contentDocument.querySelectorAll('#dayList .day-button').length === 60; })()`, '320px 下个人计划');
  await sleep(500);
  const narrow = await evaluate(`(() => {
    const f = document.getElementById('wb-personal-plan-frame');
    const d = f.contentDocument;
    return { parent: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2,
      frame: d.documentElement.scrollWidth <= d.documentElement.clientWidth + 2,
      frameWidth: Math.round(f.getBoundingClientRect().width), height: Math.round(f.getBoundingClientRect().height) };
  })()`);
  check('320px 下个人计划自动适配且无横向溢出', narrow.parent && narrow.frame && narrow.frameWidth <= 320 && narrow.height >= 560 && narrow.height <= 760, JSON.stringify(narrow));
  const toolbarNext = await evaluate(`(async () => {
    const f = document.getElementById('wb-personal-plan-frame'), d = f.contentDocument;
    const raw = localStorage.getItem('ecnu-reexam-60-day-plan-v1');
    const state = JSON.parse(raw);
    for (const input of d.querySelectorAll('input[data-task]')) state.done[input.dataset.task] = true;
    localStorage.setItem('ecnu-reexam-60-day-plan-v1', JSON.stringify(state));
    d.querySelector('#wb-pp-enhanced-toolbar [data-pp-quick="next"]').click();
    await new Promise(r => setTimeout(r, 220));
    const active = d.querySelector('.day-button.active')?.dataset.day;
    localStorage.setItem('ecnu-reexam-60-day-plan-v1', raw);
    const day1 = Array.from(d.querySelectorAll('#dayList .day-button')).find(b => b.dataset.day === '1');
    if (day1) day1.click();
    await new Promise(r => setTimeout(r, 160));
    return { active, back: d.querySelector('.day-button.active')?.dataset.day };
  })()`);
  check('工具栏“下个未完成”使用最新状态跳到下一天', toolbarNext.active === '2' && toolbarNext.back === '1', JSON.stringify(toolbarNext));
  acceptDialogs = true;
  await evaluate("(() => { const d = document.getElementById('wb-personal-plan-frame').contentDocument; d.querySelector('[data-action=\"reset\"]').click(); return true; })()");
  await sleep(400);
  const reset = await evaluate(`(() => {
    const state = JSON.parse(localStorage.getItem('ecnu-reexam-60-day-plan-v1') || '{}');
    const meta = JSON.parse(localStorage.getItem('ecnu-personal-plan-meta-v1') || '{}');
    return { done: Object.keys(state.done || {}).length, notes: Object.keys(state.notes || {}).length, review: Object.keys(meta.review || {}).length, doneAt: Object.keys(meta.doneAt || {}).length, catchUp: meta.catchUp, output: meta.outputs?.['1']?.gap, examDate: meta.examDate, loadMode: meta.loadMode, capacity: meta.dailyCapacityMin };
  })()`);
  check('重置同步清理复习、完成日期和补做队列并保留产物与设置', reset.done === 0 && reset.notes === 0 && reset.review === 0 && reset.doneAt === 0 && reset.catchUp === null && reset.output === '内容缺口与表达问题测试' && reset.examDate === '2027-02-01' && reset.loadMode === 'standard' && reset.capacity === 390, JSON.stringify(reset));
  await evaluate("document.querySelector('#tab-home').click()");
  await waitFor("document.body.dataset.tab === 'home' && !!document.getElementById('wb-personal-plan-card')", '重置后返回首页');
  const resetHome = await evaluate("document.getElementById('wb-personal-plan-card').textContent.replace(/\\s+/g, ' ')");
  check('重置后首页进度归零', resetHome.includes('今日任务 0 / 10 项') && resetHome.includes('总完成 0 / 599 项（0%）'), resetHome.slice(0, 180));

  console.log('\n个人计划 EXE 验证通过：' + checks.length + ' 项');
} finally {
  try { if (ws) ws.close(); } catch {}
  await Promise.race([killTree(browser), sleep(8000)]);
  await Promise.race([killTree(exe), sleep(8000)]);
  try {
    const log = fs.readFileSync(path.join(dataDir, 'launcher.log'), 'utf8');
    const enginePid = Number((log.match(/engine started pid=(\d+)/) || [])[1]);
    if (enginePid > 0) spawnSync('taskkill.exe', ['/PID', String(enginePid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 });
  } catch {}
  try { if (fs.existsSync(profile)) fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  try { if (fs.existsSync(temp)) fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }); } catch {}
}
