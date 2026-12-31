import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { loadPersonalPlan } from './extract-plan.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const expected = loadPersonalPlan(path.join(here, '华师复试60天学习计划.html'));
const appDir = path.join(process.env.LOCALAPPDATA, 'ecnu-oj-workbench');
const launcher = path.join(appDir, '华师机考工作台.exe');
const port = 8207;
const beforeLog = fs.existsSync(path.join(appDir, 'launcher.log')) ? fs.readFileSync(path.join(appDir, 'launcher.log'), 'utf8') : '';
let enginePid = 0;
let child = null;
try {
  const hash = (await import('node:crypto')).createHash('sha256').update(fs.readFileSync(launcher)).digest('hex');
  assert.equal(hash, '47e029a85245fd48741adf17bd7f580909b6b48c22b511e7900da5a5fb9888b1');
  child = spawn(launcher, [], { cwd: appDir, env: { ...process.env, OJ_EXE_NO_BROWSER: '1' }, stdio: 'ignore', windowsHide: true });
  let instance = null;
  for (let i = 0; i < 160 && !instance; i++) {
    await sleep(250);
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/api/instance', { signal: AbortSignal.timeout(1000) });
      if (r.ok) instance = await r.json();
    } catch {}
  }
  assert.ok(instance, '已安装版服务没有在 40 秒内就绪');
  assert.equal(instance.app, 'ecnu-oj');
  assert.equal(instance.version, '6.26.2');
  const html = await (await fetch('http://127.0.0.1:' + port + '/personal-plan')).text();
  assert.equal(html, expected.html);
  const js = await fetch('http://127.0.0.1:' + port + '/js/personal-plan.js');
  assert.equal(js.status, 200);
  assert.ok((await js.text()).includes('savedScroll'), '已安装版应包含优化后的个人计划外壳');
  const enhancements = await fetch('http://127.0.0.1:' + port + '/js/personal-plan-enhancements.js');
  assert.equal(enhancements.status, 200);
  const enhancementText = await enhancements.text();
  assert.ok(enhancementText.includes('catchUp') && enhancementText.includes('slots') && enhancementText.includes('dailyCapacityMin'), '已安装版应包含容量补做和四槽位复习');
  const css = await (await fetch('http://127.0.0.1:' + port + '/css/workbench.css')).text();
  assert.ok(css.includes('height:clamp(620px,calc(100vh - 170px),1040px)'), '已安装版应包含有界视口样式');
  assert.ok(css.includes('.compile-table') && css.includes('.code-error-line'), '已安装版应包含编译错误摘要与错误行高亮样式');
  const page = await (await fetch('http://127.0.0.1:' + port + '/')).text();
  const stressApi = await fetch('http://127.0.0.1:' + port + '/js/stress-test.js');
  assert.equal(stressApi.status, 200);
  assert.ok((await stressApi.text()).includes('GENERATORS'), '已安装版应包含对拍中心脚本');
  assert.ok(page.includes('id="stresscard"') && page.includes('js/stress-test.js'), '已安装版应包含对拍面板');
  assert.ok(page.includes('js/personal-plan.js'));
  assert.ok(page.includes('id="editor-run-locate"') && page.includes('id="code-error-line"') && page.includes('function copyRunBlock'), '已安装版应包含首错定位和运行输出复制');
  const completion = await fetch('http://127.0.0.1:' + port + '/js/code-complete.js');
  assert.equal(completion.status, 200);
  const completionText = await completion.text();
  assert.ok(completionText.includes('memberAccess') && completionText.includes('MEMBERS') && completionText.includes('vector2d') &&
    completionText.includes('collectSymbols') && completionText.includes('parameterContext') &&
    completionText.includes('definitionAt') && completionText.includes('identifierAt'), '已安装版应包含成员补全、当前代码符号、参数提示与定义跳转');
  assert.ok(page.includes('id="code-param-hint"') && page.includes('updateParamHint') && page.includes('id="code-sig-preview"') &&
    page.includes('jumpToDefinitionAt') && page.includes('showSignaturePreviewAt'), '已安装版应包含参数提示、定义跳转和签名预览控件');
  assert.ok(page.includes('id="code-current-line"') && page.includes('id="code-guides"') && page.includes('id="code-squiggles"') &&
    page.includes('setEditorDiagnostics') && page.includes('renderCodeGuides') && page.includes('renderCodeSquiggles'),
    '已安装版应包含当前行高亮、缩进引导线和编译错误波浪线');
  assert.ok(css.includes('.cc-kind.cc-variable') && css.includes('.code-param-hint'), '已安装版应包含变量候选和参数提示样式');
  assert.ok(page.includes('function aiAppendComparisonToNote') && page.includes('思路差异 / 代码写法 / 复杂度'), '已安装版应包含匹配后写入笔记的代码对比功能');
  const ref = await (await fetch('http://127.0.0.1:' + port + '/api/ref/2020a1')).json();
  assert.ok(ref.ref_md.includes('### 方法一：') && ref.ref_md.includes('### 方法二：'), '已安装版第一题应包含两种完整解法');
  assert.ok((ref.ref_md.match(/```cpp/g) || []).length >= 2, '已安装版第一题应返回两份 C++ 代码');
  assert.ok(ref.ref_md.includes('#include <bits/stdc++.h>') && !ref.ref_md.includes('std::'), '题解应保持朴素竞赛风格');
  const tpl = await fetch('http://127.0.0.1:' + port + '/js/template-data.js');
  assert.equal(tpl.status, 200);
  const tplText = await tpl.text();
  assert.ok((tplText.match(/"name":/g) || []).length >= 60, '已安装版应包含扩展后的模板库');
  assert.ok(tplText.includes('Dijkstra 堆优化') && tplText.includes('AC 自动机'), '已安装版模板库应包含图论与字符串提高课模板');
  const aiCfg = await (await fetch('http://127.0.0.1:' + port + '/api/ai/config')).json();
  assert.equal(aiCfg.baseUrl, 'https://api.openkodo.ai/v1');
  assert.ok(!Object.prototype.hasOwnProperty.call(aiCfg, 'apiKey'), 'AI 配置接口不能返回 Key');
  const log = fs.readFileSync(path.join(appDir, 'launcher.log'), 'utf8').slice(beforeLog.length);
  enginePid = Number((log.match(/engine started pid=(\d+)/) || [])[1]) || 0;
  console.log('桌面快捷方式对应的已安装版启动成功：');
  console.log('  version=' + instance.version + ' desktop=' + instance.desktop + ' compiler_ready=' + instance.compiler_ready);
  console.log('  /personal-plan 与源个人计划 SHA256 完全一致：' + expected.sha256);
  console.log('  installed engine pid=' + enginePid);
  console.log('  runtime 6.26.2=' + fs.existsSync(path.join(appDir, 'runtime', '6.26.2', 'server.js')));
  console.log('  bin 6.26.2=' + fs.readdirSync(path.join(appDir, 'bin')).some(name => name.endsWith('server-6.26.2.exe')));
} finally {
  if (child) { try { spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 10000 }); } catch {} }
  if (enginePid) { try { spawnSync('taskkill.exe', ['/PID', String(enginePid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 10000 }); } catch {} }
  await sleep(800);
}
