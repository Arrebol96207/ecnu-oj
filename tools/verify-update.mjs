// tools/verify-update.mjs —— GitHub 更新提示：版本比较/偏好/渲染 + 本机 /api/update（mock GitHub，零外网）
// 用法：node tools/verify-update.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const require = createRequire(import.meta.url);
const U = require(path.join(oj, 'public', 'js', 'updater.js'));
const pkg = JSON.parse(fs.readFileSync(path.join(oj, 'package.json'), 'utf8'));
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const serverJs = fs.readFileSync(path.join(oj, 'server.js'), 'utf8');
const css = fs.readFileSync(path.join(oj, 'public', 'css', 'workbench.css'), 'utf8');
const CURRENT = pkg.version;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}
function memoryStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  let fail = false;
  return {
    get length() { return data.size; },
    key: i => [...data.keys()][i] ?? null,
    getItem: k => data.has(k) ? data.get(k) : null,
    setItem: (k, v) => { if (fail) throw new Error('quota'); data.set(k, String(v)); },
    removeItem: k => { if (fail) throw new Error('denied'); data.delete(k); },
    _fail(v) { fail = v; }
  };
}

console.log('\n更新提示：版本比较、偏好与渲染');

test('版本比较：v 前缀、数字逐段比较、预发布版低于正式版、非法版本返回 null', () => {
  assert.equal(U.compareVersions('2.4.0', '2.3.9'), 1);
  assert.equal(U.compareVersions('v2.10.0', '2.9.9'), 1);
  assert.equal(U.compareVersions('2.10.0', '2.10.0'), 0);
  assert.equal(U.compareVersions('2.3.0', '2.4.0'), -1);
  assert.equal(U.compareVersions('2.4.0', '2.4.0-beta.1'), 1);
  assert.equal(U.compareVersions('2.4.0-beta.1', '2.4.0'), -1);
  assert.equal(U.compareVersions('2.4.0-beta.1', '2.4.0-beta.1'), 0);
  assert.equal(U.compareVersions('2.4.0-beta.10', '2.4.0-beta.2'), 1);
  assert.equal(U.compareVersions('2.4.0-alpha.1', '2.4.0-alpha.beta'), -1);
  assert.equal(U.compareVersions('2.4.0-alpha.beta', '2.4.0-beta.1'), -1);
  assert.equal(U.compareVersions('not a version', '2.4.0'), null);
  assert.equal(U.compareVersions('2.4', '2.4.0'), null);
  assert.equal(U.isNewer('v2.4.0', '2.3.9'), true);
  assert.equal(U.isNewer('2.4.0', '2.4.0'), false);
  assert.equal(U.isNewer('2.4.0', '2.3.0'), true);
  assert.equal(U.isNewer('bad', '2.3.0'), false);
  assert.deepEqual(U.parseVersion('v2.10.3'), { major: 2, minor: 10, patch: 3, pre: '' });
  assert.equal(U.fmtDate('2026-12-21T12:00:00Z'), '2026-12-21');
  assert.equal(U.fmtDate('not-a-date'), '');
});

test('偏好：自动检查默认开启；忽略版本可持久化；损坏数据与存储失败兜底', () => {
  const s = memoryStorage();
  assert.deepEqual(U.readPrefs(s), { auto: true, dismissedVersion: '' });
  assert.equal(U.writePrefs(s, { auto: false, dismissedVersion: '2.4.0' }), true);
  assert.deepEqual(U.readPrefs(s), { auto: false, dismissedVersion: '2.4.0' });
  // 默认值（auto true 且未忽略）不占用存储
  assert.equal(U.writePrefs(s, { auto: true, dismissedVersion: '' }), true);
  assert.equal(s.getItem(U.PREFS_KEY), null);
  assert.equal(U.writePrefs(s, { auto: true, dismissedVersion: ' 2.4.0 ' }), true);
  assert.deepEqual(U.readPrefs(s), { auto: true, dismissedVersion: '2.4.0' });
  assert.deepEqual(U.sanitizePrefs({ auto: 'yes', dismissedVersion: 123 }), { auto: true, dismissedVersion: '' });
  assert.deepEqual(U.sanitizePrefs(null), { auto: true, dismissedVersion: '' });
  assert.deepEqual(U.readPrefs(memoryStorage({ updatePrefs: '{broken' })), { auto: true, dismissedVersion: '' });
  const x = memoryStorage({ updatePrefs: JSON.stringify({ auto: 'no', dismissedVersion: 'x'.repeat(80) }) });
  assert.equal(U.readPrefs(x).auto, true);
  assert.equal(U.readPrefs(x).dismissedVersion.length, 40);
  s._fail(true);
  assert.equal(U.writePrefs(s, { auto: false }), false);
  assert.equal(U.readPrefs(s).auto, true);
});

test('提示条渲染：新版本/已最新/失败/检查中；动态文本转义；恶意或非 GitHub 链接被拒绝', () => {
  const newer = {
    ok: true, currentVersion: '2.4.0', latestVersion: '2.5.0', hasUpdate: true,
    releaseName: '<img src=x onerror=1>', publishedAt: '2026-12-21T12:00:00Z',
    releaseUrl: 'https://github.com/Arrebol96207/ecnu-oj/releases/tag/v2.5.0',
    downloadUrl: 'https://github.com/Arrebol96207/ecnu-oj/releases/download/v2.5.0/ecnu-oj-2.5.0.zip'
  };
  const html = U.renderToast({ mode: 'available', info: newer, currentVersion: '2.4.0' });
  assert.ok(html.includes('发现新版本'));
  assert.ok(html.includes('v2.5.0'));
  assert.ok(html.includes('当前 v2.4.0'));
  assert.ok(html.includes('&lt;img src=x onerror=1&gt;'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('href="' + newer.downloadUrl + '"'));
  assert.ok(html.includes('href="' + newer.releaseUrl + '"'));
  assert.ok(html.includes('下载新版'));
  assert.ok(html.includes('onclick="ignoreUpdateVersion()"'));
  assert.ok(html.includes('onclick="hideUpdateToast()"'));
  const bad = U.renderToast({ mode: 'available', info: { latestVersion: '<script>1</script>', releaseName: 'x', releaseUrl: 'javascript:alert(1)', downloadUrl: 'https://evil.example/ecnu-oj.zip' }, currentVersion: '2.4.0' });
  assert.ok(!bad.includes('javascript:'));
  assert.ok(!bad.includes('evil.example'));
  assert.ok(!bad.includes('<script>'));
  assert.ok(bad.includes('&lt;script&gt;'));
  assert.equal(U.allowedUrl('https://github.com/Arrebol96207/ecnu-oj/releases/tag/v2.5.0'), true);
  assert.equal(U.allowedUrl('https://github.com/Arrebol96207/ecnu-oj/releases/download/v2.5.0/a.zip'), true);
  assert.equal(U.allowedUrl('http://github.com/Arrebol96207/ecnu-oj/releases/tag/v2.5.0'), false);
  assert.equal(U.allowedUrl('https://github.com/other/repo/releases/tag/v0'), false);
  assert.equal(U.allowedUrl('https://github.com/Arrebol96207/ecnu-oj/issues/1'), false);
  const up = U.renderToast({ mode: 'uptodate', currentVersion: CURRENT });
  assert.ok(up.includes('已是最新版本') && up.includes('v' + CURRENT));
  const err = U.renderToast({ mode: 'error', currentVersion: CURRENT, message: '<b>timeout</b>' });
  assert.ok(err.includes('检查更新失败') && err.includes('&lt;b&gt;timeout&lt;/b&gt;') && !err.includes('<b>timeout</b>'));
  assert.ok(err.includes('manualUpdateCheck()'));
  assert.ok(U.renderToast({ mode: 'checking' }).includes('正在检查更新'));
});

test('版内更新 UI 渲染：支持自更新时显示「立即更新」，进度/校验/替换/重启/错误状态与转义', () => {
  const info = { latestVersion: '9.9.9', latestTag: 'v9.9.9', hasUpdate: true, selfUpdate: true, releaseName: '新版', releaseUrl: 'https://github.com/Arrebol96207/ecnu-oj/releases/tag/v9.9.9', downloadUrl: 'https://github.com/Arrebol96207/ecnu-oj/releases/download/v9.9.9/a.exe' };
  const avail = U.renderToast({ mode: 'available', info, currentVersion: CURRENT });
  assert.ok(avail.includes('立即更新') && avail.includes('onclick="startSelfUpdate()"'));
  assert.ok(avail.includes('支持版内直接更新'));
  assert.ok(avail.includes('手动下载'));
  assert.ok(avail.includes('更新说明'));
  assert.ok(!avail.includes('>下载新版<'));
  const oldAvail = U.renderToast({ mode: 'available', info: { ...info, selfUpdate: false }, currentVersion: CURRENT });
  assert.ok(oldAvail.includes('下载新版') && !oldAvail.includes('startSelfUpdate()'));
  const downloading = U.renderToast({ mode: 'selfupdate', info, currentVersion: CURRENT, updateState: { state: 'downloading', targetVersion: '9.9.9', receivedBytes: 10 * 1048576, totalBytes: 20 * 1048576 } });
  assert.ok(downloading.includes('正在版内更新') && downloading.includes('v9.9.9'));
  assert.ok(downloading.includes('正在下载新版 EXE'));
  assert.ok(downloading.includes('10.0 / 20.0 MB（50%）'));
  assert.ok(/class="update-progress"[^>]*aria-valuenow="50"/.test(downloading));
  assert.ok(downloading.includes('style="width:50%"'));
  const verifying = U.renderToast({ mode: 'selfupdate', info, updateState: { state: 'verifying', targetVersion: '9.9.9' } });
  assert.ok(verifying.includes('校验 SHA256'));
  const applying = U.renderToast({ mode: 'selfupdate', info, updateState: { state: 'applying', targetVersion: '9.9.9' } });
  assert.ok(applying.includes('替换当前 EXE'));
  const restarting = U.renderToast({ mode: 'selfupdate', info, updateState: { state: 'restarting', targetVersion: '9.9.9' } });
  assert.ok(restarting.includes('正在重启并切换到新版本'));
  assert.ok(!restarting.includes('onclick="startSelfUpdate()"'));
  const err = U.renderToast({ mode: 'selfupdate', info, updateState: { state: 'error', error: '<img src=x> 校验失败' } });
  assert.ok(err.includes('版内更新未完成'));
  assert.ok(err.includes('&lt;img src=x&gt; 校验失败') && !err.includes('<img src=x>'));
  assert.ok(err.includes('重试自动更新') && err.includes('手动下载新版'));
  assert.ok(err.includes('onclick="startSelfUpdate()"') && err.includes('onclick="hideUpdateToast()"'));
});
test('页面接线：更新入口、提示条、帮助里的自动检查开关、自动检查延迟与版本号一致', () => {
  for (const marker of ['js/updater.js', 'id="update-entry"', 'id="update-toast"', 'id="update-entry-text"', 'help-update-auto', 'help-update-status',
    'function wbUpdateCheck', 'function wbUpdateAutoCheck', 'function manualUpdateCheck', 'function setUpdateAuto', 'function ignoreUpdateVersion', 'function hideUpdateToast', 'function onUpdateEntryClick', 'function wbUpdateRenderEntry', 'function startSelfUpdate', 'function wbSelfUpdatePoll', 'let wbSelfUpdateActive = false', 'wbSelfUpdateStatus = status', 'setTimeout(wbUpdateAutoCheck, 900)', '版本与更新', '启动时自动检查 GitHub 更新']) {
    assert.ok(indexHtml.includes(marker), 'index.html 缺少：' + marker);
  }
  assert.ok(indexHtml.includes("const APP_VERSION = '6.26.0'"));
  assert.equal(pkg.version, '6.26.0');
  for (const marker of ['/api/update', 'currentVersion: VERSION', 'version:VERSION', 'releases/latest', "redirect: 'error'", 'UPDATE_CACHE_TTL_MS']) assert.ok(serverJs.includes(marker), 'server.js 缺少：' + marker);
  for (const sel of ['.rail-update', '.update-toast', '.update-toast-box', '.help-update']) assert.ok(css.includes(sel), 'CSS 缺少 ' + sel);
});

console.log('\n更新接口：/api/update（mock GitHub API）');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-update-verify-'));
let mode = 'newer';
const hits = [];
const mock = http.createServer((req, res) => {
  hits.push({ method: req.method, url: req.url, headers: req.headers });
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (mode === 'error') return send(403, { message: 'API rate limit exceeded' });
  if (mode === 'notfound') return send(404, { message: 'Not Found' });
  if (mode === 'badjson') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('<html>not json'); return; }
  if (mode === 'notag') return send(200, { name: 'no tag' });
  if (mode === 'redirect') { res.writeHead(302, { Location: 'https://example.com/other' }); res.end(); return; }
  if (mode === 'same') return send(200, { tag_name: 'v' + CURRENT, name: '当前版本', published_at: '2026-12-21T12:00:00Z', html_url: 'https://github.com/Arrebol96207/ecnu-oj/releases/tag/v' + CURRENT, assets: [] });
  if (mode === 'older') return send(200, { tag_name: 'v2.0.0', name: '旧版本', published_at: '2026-01-01T00:00:00Z', assets: [] });
  if (mode === 'exe') return send(200, { tag_name: 'v9.9.9', name: '桌面版发布', published_at: '2026-12-21T12:00:00Z',
    assets: [
      { name: 'ecnu-oj-9.9.9.zip', browser_download_url: 'https://github.com/Arrebol96207/ecnu-oj/releases/download/v9.9.9/ecnu-oj-9.9.9.zip' },
      { name: 'ecnu-oj-9.9.9-portable.exe', browser_download_url: 'https://github.com/Arrebol96207/ecnu-oj/releases/download/v9.9.9/ecnu-oj-9.9.9-portable.exe' }
    ] });
  return send(200, {
    tag_name: 'v9.9.9', name: '华师机考工作台 v9.9.9', published_at: '2026-12-21T12:00:00Z', body: '## 更新说明\n- 新功能',
    html_url: 'https://github.com/Arrebol96207/ecnu-oj/releases/tag/v9.9.9',
    assets: [
      { name: 'evil.zip', browser_download_url: 'https://evil.example/evil.zip' },
      { name: 'readme.txt', browser_download_url: 'https://github.com/Arrebol96207/ecnu-oj/releases/download/v9.9.9/readme.txt' },
      { name: 'ecnu-oj-9.9.9.zip', browser_download_url: 'https://github.com/Arrebol96207/ecnu-oj/releases/download/v9.9.9/ecnu-oj-9.9.9.zip' }
    ]
  });
});
await once(mock.listen(0, '127.0.0.1'), 'listening');
const mockBase = 'http://127.0.0.1:' + mock.address().port;
const child = fork(path.join(oj, 'server.js'), [], {
  cwd: oj,
  env: { ...process.env, OJ_HOST: '127.0.0.1', OJ_PORT: '0', TEMP: scratch, TMP: scratch, TMPDIR: scratch, OJ_DISABLE_GXX_DISCOVERY: '1', OJ_UPDATE_API_BASE: mockBase },
  stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true
});
try {
  const [ready] = await once(child, 'message', { signal: AbortSignal.timeout(10000) });
  assert.equal(ready.type, 'oj-ready');
  const base = 'http://127.0.0.1:' + ready.port;
  const get = async (query = '') => {
    const res = await fetch(base + '/api/update' + query, { signal: AbortSignal.timeout(15000) });
    const data = await res.json();
    return { status: res.status, data };
  };
  async function asyncTest(name, fn) {
    try { await fn(); passed++; console.log('  ✓ ' + name); }
    catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
  }

  await asyncTest('发现新版本：读取 GitHub Release、跳过不安全资产、返回下载与发布页链接；请求带 User-Agent 且不带本地数据', async () => {
    mode = 'newer'; hits.length = 0;
    const r = await get();
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.equal(r.data.currentVersion, CURRENT);
    assert.equal(r.data.latestVersion, '9.9.9');
    assert.equal(r.data.latestTag, 'v9.9.9');
    assert.equal(r.data.hasUpdate, true);
    assert.equal(r.data.cached, false);
    assert.equal(r.data.releaseUrl, 'https://github.com/Arrebol96207/ecnu-oj/releases/tag/v9.9.9');
    assert.equal(r.data.downloadUrl, 'https://github.com/Arrebol96207/ecnu-oj/releases/download/v9.9.9/ecnu-oj-9.9.9.zip');
    assert.equal(r.data.zipUrl, r.data.downloadUrl);
    assert.equal(r.data.exeUrl, null);
    assert.equal(r.data.releaseName, '华师机考工作台 v9.9.9');
    assert.ok(r.data.notes.includes('更新说明'));
    assert.ok(Number.isFinite(r.data.checkedAt));
    assert.equal(hits.length, 1);
    assert.equal(hits[0].method, 'GET');
    assert.equal(hits[0].url, '/repos/Arrebol96207/ecnu-oj/releases/latest');
    assert.ok(String(hits[0].headers['user-agent']).includes('ecnu-oj-update-check'));
    assert.ok(String(hits[0].headers.accept).includes('github+json'));
    assert.equal(hits[0].headers.authorization, undefined);
  });

  await asyncTest('6 小时内使用内存缓存（cached:true、不再访问 GitHub）；force=1 强制刷新且缓存随之更新', async () => {
    const again = await get();
    assert.equal(again.data.cached, true);
    assert.equal(again.data.latestVersion, '9.9.9');
    assert.equal(hits.length, 1);
    mode = 'same';
    const forced = await get('?force=1');
    assert.equal(forced.data.cached, false);
    assert.equal(forced.data.latestVersion, CURRENT);
    assert.equal(forced.data.hasUpdate, false);
    assert.equal(hits.length, 2);
    const cachedNow = await get();
    assert.equal(cachedNow.data.cached, true);
    assert.equal(cachedNow.data.latestVersion, CURRENT);
    assert.equal(hits.length, 2);
  });

  await asyncTest('旧版本 / 404 没有 Release 都不提示更新；旧版本保留 latestVersion 供界面比较', async () => {
    mode = 'older'; let r = await get('?force=1');
    assert.equal(r.data.ok, true); assert.equal(r.data.latestVersion, '2.0.0'); assert.equal(r.data.hasUpdate, false);
    mode = 'notfound'; r = await get('?force=1');
    assert.equal(r.data.ok, true); assert.equal(r.data.latestVersion, null); assert.equal(r.data.hasUpdate, false);
    assert.equal(r.data.releaseUrl, 'https://github.com/Arrebol96207/ecnu-oj/releases');
  });

  await asyncTest('Release 同时提供 EXE 与 zip 时：downloadUrl 优先 EXE，并同时返回 exeUrl / zipUrl', async () => {
    mode = 'exe'; const r = await get('?force=1');
    assert.equal(r.data.ok, true);
    assert.equal(r.data.latestVersion, '9.9.9');
    assert.equal(r.data.hasUpdate, true);
    assert.equal(r.data.exeUrl, 'https://github.com/Arrebol96207/ecnu-oj/releases/download/v9.9.9/ecnu-oj-9.9.9-portable.exe');
    assert.equal(r.data.zipUrl, 'https://github.com/Arrebol96207/ecnu-oj/releases/download/v9.9.9/ecnu-oj-9.9.9.zip');
    assert.equal(r.data.downloadUrl, r.data.exeUrl);
  });

  await asyncTest('上游错误（403 限流）/ 非 JSON / 缺 tag / 重定向 都返回可读错误，HTTP 仍为 200 以避免控制台报错', async () => {
    for (const [m, re] of [['error', /HTTP 403/], ['badjson', /无法解析/], ['notag', /缺少版本号/], ['redirect', /无法连接 GitHub/]]) {
      mode = m; const r = await get('?force=1');
      assert.equal(r.status, 200, m);
      assert.equal(r.data.ok, false, m);
      assert.match(r.data.error, re, m + ' => ' + JSON.stringify(r.data));
      assert.equal(r.data.currentVersion, CURRENT);
    }
    mode = 'newer'; const r = await get('?force=1'); assert.equal(r.data.ok, true);
  });

  await asyncTest('/api/instance 仍兼容原字段并新增 version（与 package.json 一致）', async () => {
    const inst = await fetch(base + '/api/instance').then(r => r.json());
    assert.equal(inst.app, 'ecnu-oj');
    assert.equal(inst.version, CURRENT);
    assert.equal(typeof inst.project_id, 'string');
    assert.equal(typeof inst.pid, 'number');
  });
} finally {
  try { child.kill(); } catch {}
  await new Promise(resolve => mock.close(resolve));
  if (child.exitCode === null && child.signalCode === null) {
    try { await Promise.race([once(child, 'close'), new Promise(r => setTimeout(r, 1500))]); } catch {}
  }
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
}

console.log('\n' + (process.exitCode ? '更新提示校验未通过' : '更新提示校验全部通过 ✓ (' + passed + ' 项)'));
