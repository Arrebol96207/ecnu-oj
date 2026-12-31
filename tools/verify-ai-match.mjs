#!/usr/bin/env node
// tools/verify-ai-match.mjs — 校验 AI 思路匹配的纯逻辑与真实 HTTP 流程（使用本地假 OpenAI 兼容服务）。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AI = require(path.join(ROOT, 'ai-match.js'));
let passed = 0;
function check(name, fn){ fn(); passed++; console.log('  ✓ ' + name); }
async function asyncCheck(name, fn){ await fn(); passed++; console.log('  ✓ ' + name); }

const sampleMd = [
  '# 测试题', '', '## 题目描述', '求一个例子。', '', '## 参考实现', '',
  '### 方法一：暴力枚举', '', '```cpp', 'int solve(){ return 1; }', '```', '',
  '### 方法二：二分答案', '', '```cpp', 'int solve(){ return 2; }', '```', '', '## 思路', '说明'
].join('\n');
const methods = AI.parseReferenceMethods(sampleMd);
check('解析参考实现的多个方法', () => {
  assert.equal(methods.length, 2);
  assert.equal(methods[0].title, '方法一：暴力枚举');
  assert.equal(methods[1].title, '方法二：二分答案');
  assert.ok(methods[1].code.includes('return 2'));
});
check('构造只分类的提示词', () => {
  const messages = AI.buildMatchMessages({ title: '测试题', statementMd: sampleMd, methods, userCode: 'int main(){return 0;}' });
  assert.equal(messages.length, 2);
  assert.ok(messages[0].content.includes('{"match": 整数}'));
  assert.ok(messages[0].content.includes('不要解释'));
  assert.ok(messages[1].content.includes('return 2'));
  assert.ok(messages[1].content.includes('int main(){return 0;}'));
});
check('严格解析 AI 返回的方法编号', () => {
  assert.equal(AI.parseMatchResponse('{"match": 2}', 2), 2);
  assert.equal(AI.parseMatchResponse('```json\n{"match": 0}\n```', 2), 0);
  assert.equal(AI.parseMatchResponse('{"match":"1"}', 2), 1);
  assert.equal(AI.parseMatchResponse('none', 2), 0);
  assert.throws(() => AI.parseMatchResponse('{"match": 3}', 2));
  assert.throws(() => AI.parseMatchResponse('方法二', 2));
  assert.throws(() => AI.parseMatchResponse('', 2));
});
check('生成给其他 AI 的可下载 Markdown', () => {
  const md = AI.buildFallbackMarkdown({ id: 'x1', title: '测试题', statementMd: sampleMd, methods, userCode: 'int main(){return 0;}', generatedAt: new Date('2026-01-02T03:04:05Z') });
  assert.ok(md.includes('# 华师机考 · AI 思路求助包'));
  assert.ok(md.includes('## 可直接发送给其他 AI 的提示词'));
  assert.ok(md.includes('方法1：暴力枚举') || md.includes('方法1：方法一：暴力枚举'));
  assert.ok(md.includes('方法2：二分答案') || md.includes('方法二：二分答案'));
  assert.ok(md.includes('int main(){return 0;}'));
});
check('解析三栏代码对比并拒绝缺项或空项', () => {
  const good = AI.parseComparisonResponse('{"approach":"- 思路差距","style":"- 写法差距","complexity":"- 同为 O(n)"}');
  assert.equal(good.approach, '- 思路差距');
  assert.equal(good.style, '- 写法差距');
  assert.equal(good.complexity, '- 同为 O(n)');
  assert.throws(() => AI.parseComparisonResponse('{"approach":"x","style":"y"}'));
  assert.throws(() => AI.parseComparisonResponse('{"approach":"x","style":"","complexity":"z"}'));
  assert.throws(() => AI.parseComparisonResponse('not json'));
});
check('构造代码对比提示词与逐行 diff', () => {
  const messages = AI.buildComparisonMessages({ title: '测试题', matchedTitle: '方法一：暴力枚举', userCode: 'int a;\nint b;\nint c;', refCode: 'int a;\nint x;\nint c;' });
  assert.ok(messages[0].content.includes('思路差异') && messages[0].content.includes('代码写法') && messages[0].content.includes('复杂度'));
  assert.ok(messages[1].content.includes('int a;') && messages[1].content.includes('int x;'));
  assert.equal(AI.AI_MATCH_MAX_TOKENS, 120);
  assert.equal(AI.AI_COMPARISON_MAX_TOKENS, 1800);
  const diff = AI.buildCodeDiff('int a;\nint x;\nint c;', 'int a;\nint b;\nint c;');
  assert.ok(diff.includes('  int a;'));
  assert.ok(diff.includes('- int x;'));
  assert.ok(diff.includes('+ int b;'));
  assert.ok(diff.includes('  int c;'));
  assert.ok(AI.buildCodeDiff('int a;', 'int a;').includes('完全一致'));
});
check('生成笔记对比块：三栏分析 + 两份完整代码 + diff + 去重标记', () => {
  const note = AI.buildComparisonNote({
    id: 'x1', submissionId: 'sub-1', title: '测试题', matchedTitle: '方法一：暴力枚举', index: 1,
    userCode: 'int a;\nint b;\nint c;', refCode: 'int a;\nint x;\nint c;',
    comparison: { approach: '- 思路差距', style: '- 写法差距', complexity: '- 复杂度差距' },
    generatedAt: new Date('2026-01-02T03:04:05Z')
  });
  assert.ok(note.marker.includes('x1:sub-1:1'));
  for (const s of ['### 思路差异', '### 代码写法', '### 复杂度', '### 两份代码差异', '#### 参考代码', '#### 我的 AC 代码', '#### 逐行差异', '```diff', '- int x;', '+ int b;']) assert.ok(note.markdown.includes(s), '缺 ' + s);
});
check('页面只在 AC 且有提交编号的非模考结果上挂载 AI 面板', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'css', 'workbench.css'), 'utf8');
  assert.ok(html.includes("d.verdict === 'AC' && typeof d.submission_id === 'string' && !getMock()"));
  assert.ok(html.includes('id="ai-match-box"') && html.includes('id="ai-match-run"'));
  assert.ok(html.includes("apiJson('/api/ai/match'"));
  assert.ok(html.includes("apiJson('/api/ai/config'"));
  assert.ok(html.includes('下载 Markdown') && html.includes('downloadPlainText(aiLastFallback.markdown'));
  assert.ok(html.includes('function aiAppendComparisonToNote') && html.includes('思路差异 / 代码写法 / 复杂度'));
  assert.ok(html.includes('id="ai-key"') && html.includes('type="password"'));
  assert.ok(!html.includes("localStorage.setItem('ai") && !html.includes("localStorage.setItem(\"ai"));
  assert.ok(css.includes('.ai-match-box') && css.includes('.ai-match-hit'));
});

function freePort(){
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
async function waitUrl(url, timeoutMs = 30000){
  const end = Date.now() + timeoutMs;
  while (Date.now() < end){
    try { const r = await fetch(url, { signal: AbortSignal.timeout(1000) }); if (r.ok) return r; } catch {}
    await sleep(150);
  }
  throw new Error('服务未在限定时间内启动: ' + url);
}
async function json(res){ return await res.json(); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-ai-match-'));
const providerPort = await freePort();
const port = await freePort();
const requests = [];
let providerMode = 'method2';
const provider = http.createServer((req, res) => {
  let raw = '';
  req.on('data', d => raw += d);
  req.on('end', async () => {
    let body = null;
    try { body = JSON.parse(raw); } catch {}
    requests.push({ url: req.url, auth: req.headers.authorization, body });
    if (req.url !== '/v1/chat/completions' || req.method !== 'POST'){ res.writeHead(404); res.end(); return; }
    if (providerMode === 'auth'){ res.writeHead(401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'bad key' } })); return; }
    if (providerMode === 'rate'){ res.writeHead(429); res.end(); return; }
    const isCompare = !!(body && body.messages && body.messages[0] && body.messages[0].content && body.messages[0].content.includes('代码对比助手'));
    let content;
    if (isCompare) {
      content = providerMode === 'compare-bad' ? 'not-json-at-all' : JSON.stringify({
        approach: '- 核心思路相同，但遍历顺序更直接。',
        style: '- 变量命名更清楚，可以提取辅助函数。',
        complexity: '- 同为 O(n) 时间、O(n) 空间。'
      });
    } else {
      content = providerMode === 'none' ? '{"match":0}' : providerMode === 'bad' ? 'not-json-at-all' : (providerMode === 'method2' || providerMode === 'compare-bad') ? '{"match":2}' : '{"match":1}';
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: 'fake', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }] }));
  });
});
await new Promise(resolve => provider.listen(providerPort, '127.0.0.1', resolve));
const child = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: { ...process.env, OJ_DATA_DIR: tmp, OJ_PORT: String(port), OJ_AI_BASE_URL: 'http://127.0.0.1:' + providerPort + '/v1', OJ_NO_BROWSER: '1', OPENKODO_API_KEY: '' },
  stdio: 'ignore', windowsHide: true
});
let childExit = null;
child.on('exit', (code) => { childExit = code; });
const base = 'http://127.0.0.1:' + port;
const post = (p, body, method = 'POST') => fetch(base + p, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
try {
  await waitUrl(base + '/api/instance');
  await asyncCheck('未配置 Key 时不调用外部 AI', async () => {
    const cfg = await json(await fetch(base + '/api/ai/config'));
    assert.equal(cfg.configured, false);
    assert.equal(cfg.baseUrl, 'http://127.0.0.1:' + providerPort + '/v1');
    assert.equal(requests.length, 0);
  });
  let waId = '';
  await asyncCheck('非 AC 提交不能请求 AI 匹配', async () => {
    const r = await post('/api/submit/2020a1', { code: 'int main(){ return 0; }' });
    const d = await json(r);
    assert.equal(d.verdict, 'WA');
    assert.ok(d.submission_id, '判题结果应返回 submission_id 用于后续匹配');
    waId = d.submission_id;
    const m = await post('/api/ai/match', { id: '2020a1', submissionId: waId });
    assert.equal(m.status, 409);
    assert.ok((await m.text()).includes('AC'));
    assert.equal(requests.length, 0);
  });
  const goodCode = fs.readFileSync(path.join(ROOT, 'ref', '2020a1.cpp'), 'utf8');
  let acId = '';
  await asyncCheck('AC 提交得到提交编号且未配置 Key 时不外发', async () => {
    const d = await json(await post('/api/submit/2020a1', { code: goodCode }));
    assert.equal(d.verdict, 'AC');
    assert.equal(d.saved, true);
    assert.ok(d.submission_id);
    acId = d.submission_id;
    const m = await post('/api/ai/match', { id: '2020a1', submissionId: acId });
    assert.equal(m.status, 400);
    const e = await json(m);
    assert.equal(e.code, 'AI_NOT_CONFIGURED');
    assert.equal(requests.length, 0);
  });
  await asyncCheck('保存配置不回传 Key，文件落在本机数据目录', async () => {
    const secret = 'test-key-12345678';
    const c = await json(await post('/api/ai/config', { apiKey: secret, model: 'test-model' }));
    assert.equal(c.configured, true);
    assert.equal(c.keyHint, '••••5678');
    assert.equal(c.model, 'test-model');
    assert.ok(!JSON.stringify(c).includes(secret));
    const got = await json(await fetch(base + '/api/ai/config'));
    assert.ok(!JSON.stringify(got).includes(secret));
    const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'ai-config.json'), 'utf8'));
    assert.equal(saved.apiKey, secret);
    assert.equal(saved.model, 'test-model');
  });
  await asyncCheck('AI 返回方法编号时只展示匹配的思路', async () => {
    providerMode = 'method2';
    const d = await json(await post('/api/ai/match', { id: '2020a1', submissionId: acId }));
    assert.equal(d.ok, true);
    assert.equal(d.matched, true);
    assert.equal(d.index, 2);
    assert.ok(d.title.includes('方法二'));
    assert.equal(d.methodCount, 2);
    assert.equal(requests.length, 2);
    const req = requests[0];
    assert.equal(req.url, '/v1/chat/completions');
    assert.equal(req.auth, 'Bearer test-key-12345678');
    assert.equal(req.body.model, 'test-model');
    assert.equal(req.body.max_tokens, AI.AI_MATCH_MAX_TOKENS);
    assert.equal(req.body.messages.length, 2);
    assert.ok(req.body.messages[0].content.includes('{"match"'));
    assert.ok(req.body.messages[1].content.includes(goodCode.trim().slice(0, 30)));
    assert.ok(!JSON.stringify(d).includes('test-key-12345678'));
    assert.ok(d.comparison.approach.includes('核心思路相同'));
    assert.ok(d.note_markdown.includes('### 思路差异') && d.note_markdown.includes('### 代码写法') && d.note_markdown.includes('### 复杂度'));
    assert.ok(d.note_markdown.includes('### 两份代码差异') && d.note_markdown.includes('```diff'));
    assert.ok(d.note_markdown.includes(goodCode.trim().slice(0, 40)));
    assert.ok(d.note_markdown.includes('方法二：存数组后按非下降段扫描'));
    assert.ok(d.note_marker.includes('2020a1:' + acId + ':2'));
    const compareReq = requests[1];
    assert.equal(compareReq.body.max_tokens, AI.AI_COMPARISON_MAX_TOKENS);
    assert.ok(compareReq.body.max_tokens >= 1200, '代码对比必须有足够 token 预算');
    assert.ok(compareReq.body.messages[0].content.includes('思路差异') && compareReq.body.messages[0].content.includes('代码写法') && compareReq.body.messages[0].content.includes('复杂度'));
    assert.ok(compareReq.body.messages[1].content.includes(goodCode.trim().slice(0, 30)));
    assert.ok(compareReq.body.messages[1].content.includes('while(i < n)') || compareReq.body.messages[1].content.includes('while (i < n)'));
  });
  await asyncCheck('AI 返回 0 时生成可下载 Markdown（含题面、全部参考方法、AC 代码）', async () => {
    providerMode = 'none';
    const d = await json(await post('/api/ai/match', { id: '2020a1', submissionId: acId }));
    assert.equal(d.ok, true);
    assert.equal(d.matched, false);
    assert.equal(d.filename, '2020a1-ai-new-approach.md');
    assert.ok(d.markdown.includes('## 可直接发送给其他 AI 的提示词'));
    assert.ok(d.markdown.includes('我的 AC 代码'));
    assert.ok(d.markdown.includes('方法1：') && d.markdown.includes('方法2：'));
    assert.ok(d.markdown.includes(goodCode.trim().slice(0, 40)));
    assert.ok(!d.markdown.includes('test-key-12345678'));
  });
  await asyncCheck('AI 返回无法识别的内容时报错而不是误判为不匹配', async () => {
    providerMode = 'bad';
    const r = await post('/api/ai/match', { id: '2020a1', submissionId: acId });
    assert.equal(r.status, 502);
    const d = await json(r);
    assert.equal(d.code, 'AI_BAD_RESPONSE');
    assert.equal(d.matched, undefined);
  });
  await asyncCheck('匹配成功但代码对比失败时不生成笔记，并保留匹配到的思路', async () => {
    providerMode = 'compare-bad';
    const r = await post('/api/ai/match', { id: '2020a1', submissionId: acId });
    assert.equal(r.status, 502);
    const d = await json(r);
    assert.equal(d.code, 'AI_COMPARE_FAILED');
    assert.equal(d.matched, true);
    assert.ok(d.title.includes('方法二'));
    assert.equal(d.note_markdown, undefined);
  });
  await asyncCheck('接口 401/429 转为可读错误且不泄漏 Key', async () => {
    providerMode = 'auth';
    const r = await post('/api/ai/match', { id: '2020a1', submissionId: acId });
    const d = await json(r);
    assert.equal(d.code, 'AI_AUTH');
    assert.ok(!JSON.stringify(d).includes('test-key-12345678'));
    providerMode = 'rate';
    const d2 = await json(await post('/api/ai/match', { id: '2020a1', submissionId: acId }));
    assert.equal(d2.code, 'AI_RATE_LIMIT');
  });
  await asyncCheck('清除 Key 后不再配置', async () => {
    const c = await json(await post('/api/ai/config', { clearKey: true }));
    assert.equal(c.configured, false);
    const m = await json(await post('/api/ai/match', { id: '2020a1', submissionId: acId }));
    assert.equal(m.code, 'AI_NOT_CONFIGURED');
  });
  await asyncCheck('环境变量 Key 只在内存生效；仅改模型或清除 Key 不会写入配置文件', async () => {
    await post('/api/ai/config', { clearKey: true });
    const envPort = await freePort();
    const envChild = spawn(process.execPath, ['server.js'], {
      cwd: ROOT,
      env: {
        ...process.env, OJ_DATA_DIR: tmp, OJ_PORT: String(envPort),
        OJ_AI_BASE_URL: 'http://127.0.0.1:' + providerPort + '/v1', OJ_NO_BROWSER: '1',
        OPENKODO_API_KEY: 'env-only-92837465'
      },
      stdio: 'ignore', windowsHide: true
    });
    const envBase = 'http://127.0.0.1:' + envPort;
    try {
      await waitUrl(envBase + '/api/instance');
      const getCfg = async () => json(await fetch(envBase + '/api/ai/config'));
      const putCfg = async body => json(await fetch(envBase + '/api/ai/config', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      }));
      const before = await getCfg();
      assert.equal(before.configured, true);
      assert.equal(before.keySource, 'env');
      assert.equal(before.hasEnvKey, true);
      assert.equal(before.hasFileKey, false);
      assert.ok(!JSON.stringify(before).includes('env-only-92837465'));
      const changed = await putCfg({ model: 'model-only-change' });
      assert.equal(changed.configured, true);
      assert.equal(changed.keySource, 'env');
      assert.equal(changed.model, 'model-only-change');
      const raw1 = fs.readFileSync(path.join(tmp, 'ai-config.json'), 'utf8');
      const saved1 = JSON.parse(raw1);
      assert.equal(saved1.model, 'model-only-change');
      assert.ok(!raw1.includes('env-only-92837465'));
      assert.equal(saved1.apiKey || '', '');
      const cleared = await putCfg({ clearKey: true, model: 'env-model-clear' });
      assert.equal(cleared.configured, true);
      assert.equal(cleared.keySource, 'env');
      assert.equal(cleared.hasFileKey, false);
      const saved2 = JSON.parse(fs.readFileSync(path.join(tmp, 'ai-config.json'), 'utf8'));
      assert.equal(saved2.model, 'env-model-clear');
      assert.equal(saved2.apiKey || '', '');
      assert.ok(!fs.readFileSync(path.join(tmp, 'ai-config.json'), 'utf8').includes('env-only-92837465'));
      const explicit = await putCfg({ apiKey: 'explicit-new-key-12345678' });
      assert.equal(explicit.configured, true);
      assert.equal(explicit.keySource, 'env+file');
      assert.equal(explicit.hasFileKey, true);
      assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'ai-config.json'), 'utf8')).apiKey, 'explicit-new-key-12345678');
      const fileCleared = await putCfg({ clearKey: true, model: 'env-model-after-clear' });
      assert.equal(fileCleared.configured, true);
      assert.equal(fileCleared.keySource, 'env');
      assert.equal(fileCleared.hasEnvKey, true);
      assert.equal(fileCleared.hasFileKey, false);
      const saved3 = JSON.parse(fs.readFileSync(path.join(tmp, 'ai-config.json'), 'utf8'));
      assert.equal(saved3.model, 'env-model-after-clear');
      assert.equal(saved3.apiKey || '', '');
      assert.ok(!fs.readFileSync(path.join(tmp, 'ai-config.json'), 'utf8').includes('explicit-new-key-12345678'));
      assert.ok(!JSON.stringify(fileCleared).includes('env-only-92837465'));
    } finally {
      try { envChild.kill(); } catch {}
      if (envChild.pid) {
        try { spawnSync('taskkill.exe', ['/PID', String(envChild.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 }); } catch {}
      }
    }
  });
  console.log('\nAI 思路匹配校验全部通过 ✓ (' + passed + ' 项)');
} finally {
  try { child.kill(); } catch {}
  if (child.pid) {
    try { spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 }); } catch {}
  }
  await new Promise(resolve => provider.close(resolve));
  await sleep(500);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
