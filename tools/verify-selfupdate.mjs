// tools/verify-selfupdate.mjs —— 版内自更新：下载 → SHA256/PE 校验 → 备份 → 替换当前 EXE（独立临时目录 + mock GitHub/资产服务器，不联网）
// 用法：node tools/verify-selfupdate.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(oj, 'package.json'), 'utf8'));
const CURRENT = pkg.version;
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-selfupdate-'));
const dataDir = path.join(scratch, 'data');
const fakeLauncher = path.join(scratch, '华师机考工作台.exe');
const OLD_BYTES = Buffer.from('MZ-OLD-LAUNCHER-CONTENT');
fs.writeFileSync(fakeLauncher, OLD_BYTES);

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}

const assets = new Map();
let current = null;
const assetServer = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const item = assets.get(u.pathname);
  if (!item) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': item.bytes ? item.bytes.length : Buffer.byteLength(item.text || '') });
  res.end(item.bytes || item.text);
});
const ghServer = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/repos/Arrebol96207/ecnu-oj/releases/latest') {
    if (!current) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
    const exeName = 'ecnu-oj-' + current.version + '-portable.exe';
    const list = [
      { name: exeName, size: current.bytes.length, browser_download_url: assetBase + '/download/pkg.exe' },
      { name: 'ecnu-oj-' + current.version + '.zip', size: 3, browser_download_url: assetBase + '/download/pkg.zip' }
    ];
    if (current.digest !== undefined) list[0].digest = current.digest;
    if (current.checksum) list.push({ name: exeName + '.sha256', size: 80, browser_download_url: assetBase + '/download/pkg.exe.sha256' });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ tag_name: 'v' + current.version, name: '测试新版 ' + current.version, body: '测试更新说明', published_at: '2026-12-22T00:00:00Z', assets: list }));
    return;
  }
  res.writeHead(404); res.end('{}');
});
await once(assetServer.listen(0, '127.0.0.1'), 'listening');
await once(ghServer.listen(0, '127.0.0.1'), 'listening');
const assetBase = 'http://127.0.0.1:' + assetServer.address().port;
const ghBase = 'http://127.0.0.1:' + ghServer.address().port;
assets.set('/download/pkg.zip', { text: 'zip' });
assets.set('/download/pkg.exe.sha256', { text: '' });

function setRelease(version, bytes, { digest = true, checksum = true, badDigest = false } = {}) {
  const sha = crypto.createHash('sha256').update(bytes).digest('hex');
  assets.set('/download/pkg.exe', { bytes });
  assets.set('/download/pkg.exe.sha256', { text: (badDigest ? '0'.repeat(64) : sha) + '  pkg.exe\n' });
  current = { version, bytes, sha, digest: digest ? 'sha256:' + (badDigest ? '0'.repeat(64) : sha) : undefined, checksum };
  return sha;
}

const child = fork(path.join(oj, 'server.js'), [], {
  cwd: oj,
  env: { ...process.env, OJ_HOST: '127.0.0.1', OJ_PORT: '0', OJ_DATA_DIR: dataDir, TEMP: scratch, TMP: scratch, TMPDIR: scratch,
    OJ_DISABLE_GXX_DISCOVERY: '1', OJ_UPDATE_API_BASE: ghBase, OJ_UPDATE_TEST_ALLOW_LOCAL_ASSET: '1',
    OJ_EXE_LAUNCHER: fakeLauncher, OJ_EXE_UPDATE_NO_RESTART: '1', OJ_EXE_LAUNCHER_PID: String(process.pid), OJ_EXE_UPDATE_LAUNCHER_WAIT_MS: '300' },
  stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true
});
let base = '';
async function waitState(predicate, timeout = 15000) {
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    try { last = await fetch(base + '/api/update/status', { signal: AbortSignal.timeout(2000) }).then(r => r.json()); } catch {}
    if (last && predicate(last)) return last;
    await delay(100);
  }
  throw new Error('等待更新状态超时：' + JSON.stringify(last));
}
async function postApply() {
  const res = await fetch(base + '/api/update/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
function backupFiles() {
  const dir = path.join(dataDir, 'updates');
  try { return fs.readdirSync(dir).filter(f => f.startsWith('backup-')); } catch { return []; }
}

try {
  const [ready] = await once(child, 'message', { signal: AbortSignal.timeout(10000) });
  base = 'http://127.0.0.1:' + ready.port;
  console.log('\n版内自更新：/api/update、/api/update/apply、/api/update/status（mock GitHub / 本地资产）');

  await test('诊断：/api/instance.desktop=true，/api/update 携带 exe 哈希/大小/校验文件与 selfUpdate=true', async () => {
    const bytes = Buffer.concat([Buffer.from('MZ'), Buffer.from('NEW-VERSION-4-1-0')]);
    const sha = setRelease('9.9.9', bytes);
    const inst = await fetch(base + '/api/instance').then(r => r.json());
    assert.equal(inst.desktop, true);
    const info = await fetch(base + '/api/update?force=1').then(r => r.json());
    assert.equal(info.ok, true); assert.equal(info.hasUpdate, true);
    assert.equal(info.exeUrl, assetBase + '/download/pkg.exe');
    assert.equal(info.exeSha256, sha);
    assert.equal(info.exeSize, bytes.length);
    assert.equal(info.checksumUrl, assetBase + '/download/pkg.exe.sha256');
    assert.equal(info.selfUpdate, true);
    const st = await fetch(base + '/api/update/status').then(r => r.json());
    assert.equal(st.state, 'idle'); assert.equal(st.canSelfUpdate, true);
  });

  await test('哈希不匹配：拒绝替换，原 EXE 内容不变，不产生备份，状态为可读错误', async () => {
    const bytes = Buffer.concat([Buffer.from('MZ'), Buffer.from('BAD-HASH-NEW')]);
    setRelease('9.9.9', bytes, { digest: true, badDigest: true });
    const r = await postApply();
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.ok, true);
    const st = await waitState(s => s.state === 'error' || s.state === 'restart-requested');
    assert.equal(st.state, 'error');
    assert.match(st.error, /SHA256/);
    assert.deepEqual(fs.readFileSync(fakeLauncher), OLD_BYTES);
    assert.deepEqual(backupFiles(), []);
    assert.ok(!fs.existsSync(path.join(dataDir, 'updates', 'download-9.9.9.exe.part')));
  });

  await test('成功更新（digest 校验）：等待启动器 PID 退出 → 下载 stream → 校验 → 清理临时/旧备份 → 备份旧 EXE → 原子替换当前 EXE', async () => {
    const updates = path.join(dataDir, 'updates'); fs.mkdirSync(updates, { recursive: true });
    for (let i = 0; i < 5; i++) { const f = path.join(updates, 'backup-4.0.0-' + i + '.exe'); fs.writeFileSync(f, Buffer.from('fake-old-backup-' + i)); const tm = new Date(Date.now() - (10 - i) * 60000); fs.utimesSync(f, tm, tm); }
    fs.writeFileSync(path.join(updates, 'download-old.exe'), 'x');
    const stalePart = path.join(updates, 'stale.exe.part'); fs.writeFileSync(stalePart, 'x'); const oldT = new Date(Date.now() - 2 * 86400000); fs.utimesSync(stalePart, oldT, oldT);
    fs.writeFileSync(path.join(updates, 'fresh.exe.part'), 'x');
    const bytes = Buffer.concat([Buffer.from('MZ'), Buffer.from('NEW-VERSION-OK-9.9.9'), crypto.randomBytes(200000)]);
    const sha = setRelease('9.9.9', bytes);
    const t0 = Date.now();
    const r = await postApply();
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const st = await waitState(s => s.state === 'restart-requested' || s.state === 'error');
    assert.equal(st.state, 'restart-requested');
    assert.equal(st.targetVersion, '9.9.9');
    assert.equal(st.receivedBytes, bytes.length);
    assert.equal(st.totalBytes, bytes.length);
    assert.ok(st.backupName.startsWith('backup-' + CURRENT + '-')); assert.match(st.backupName, /\d+\.exe$/);
    assert.deepEqual(fs.readFileSync(fakeLauncher), bytes);
    assert.ok(Date.now() - t0 >= 250, '应等待仍存活的启动器 PID');
    const baks = backupFiles(); assert.equal(baks.length, 3); assert.ok(baks.includes(st.backupName));
    assert.deepEqual(fs.readFileSync(path.join(dataDir, 'updates', st.backupName)), OLD_BYTES);
    assert.ok(!fs.existsSync(path.join(dataDir, 'updates', 'download-9.9.9.exe')));
    assert.ok(!fs.existsSync(path.join(dataDir, 'updates', 'download-old.exe')));
    assert.ok(!fs.existsSync(stalePart)); assert.ok(fs.existsSync(path.join(dataDir, 'updates', 'fresh.exe.part')));
    const leftovers = fs.readdirSync(path.dirname(fakeLauncher)).filter(n => n.includes('update-'));
    assert.deepEqual(leftovers, []);
    assert.equal(st.canSelfUpdate, true);
  });

  await test('重试 / checksum 回退：没有 asset.digest 时读取 .sha256 文件并校验，可再次替换已有 EXE', async () => {
    // 把假 EXE 恢复成另一份“旧版”内容，验证第二次更新（版本号不同）
    const old2 = Buffer.from('MZ-OLD-SECOND'); fs.writeFileSync(fakeLauncher, old2);
    const bytes = Buffer.concat([Buffer.from('MZ'), Buffer.from('NEW-VERSION-CHECKSUM-9.9.10'), crypto.randomBytes(50000)]);
    setRelease('9.9.10', bytes, { digest: false, checksum: true });
    const info = await fetch(base + '/api/update?force=1').then(r => r.json());
    assert.equal(info.exeSha256, null); assert.equal(info.selfUpdate, true); assert.ok(info.checksumUrl);
    const r = await postApply();
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const st = await waitState(s => s.state === 'restart-requested' || s.state === 'error');
    assert.equal(st.state, 'restart-requested');
    assert.equal(st.targetVersion, '9.9.10');
    assert.deepEqual(fs.readFileSync(fakeLauncher), bytes);
    assert.equal(backupFiles().length, 3);
    assert.ok(backupFiles().includes(st.backupName));
  });

  await test('没有 digest 也没有 .sha256 校验文件：拒绝版内更新，不改动当前 EXE', async () => {
    const oldBytes = fs.readFileSync(fakeLauncher);
    const bytes = Buffer.concat([Buffer.from('MZ'), Buffer.from('NO-DIGEST')]);
    setRelease('9.9.11', bytes, { digest: false, checksum: false });
    const r = await postApply();
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const st = await waitState(s => s.state === 'error' || s.state === 'restart-requested');
    assert.equal(st.state, 'error');
    assert.match(st.error, /哈希/);
    assert.deepEqual(fs.readFileSync(fakeLauncher), oldBytes);
  });

  await test('已是最新版本（mock 回到当前版本）：/api/update 不提示更新，不触发下载', async () => {
    setRelease(CURRENT, Buffer.from('MZ-CURRENT'));
    const info = await fetch(base + '/api/update?force=1').then(r => r.json());
    assert.equal(info.hasUpdate, false);
    const oldBytes = fs.readFileSync(fakeLauncher);
    const r = await postApply();
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const st = await waitState(s => s.state === 'error' || s.state === 'restart-requested');
    assert.equal(st.state, 'error'); assert.match(st.error, /已是最新/);
    assert.deepEqual(fs.readFileSync(fakeLauncher), oldBytes);
  });
} finally {
  try { child.kill(); } catch {}
  try { await new Promise(resolve => assetServer.close(resolve)); } catch {}
  try { await new Promise(resolve => ghServer.close(resolve)); } catch {}
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
}

console.log('\n' + (process.exitCode ? '版内自更新校验未通过' : '版内自更新校验全部通过 ✓ (' + passed + ' 项)'));
