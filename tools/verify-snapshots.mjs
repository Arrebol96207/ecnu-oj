// tools/verify-snapshots.mjs —— v6.10.1 自动本地快照：服务端存储 / 轮转 / 恢复 / 安全边界
// 用法：node tools/verify-snapshots.mjs（使用独立 OJ_DATA_DIR，不碰真实数据）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}

console.log('\n自动本地快照：/api/snapshots（独立数据目录）');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-snapshot-verify-'));
const submits = path.join(scratch, 'submissions');
const snapDir = path.join(scratch, 'snapshots');
fs.mkdirSync(submits, { recursive: true });
fs.writeFileSync(path.join(submits, '2020a1.json'), JSON.stringify([{ verdict: 'AC', code: 'int main(){return 1;}', time: 1 }]), 'utf8');
fs.writeFileSync(path.join(submits, '_totals.json'), JSON.stringify({ '2020a1': { ac: 1 } }), 'utf8');

const child = fork(path.join(oj, 'server.js'), [], {
  cwd: oj,
  env: { ...process.env, OJ_HOST: '127.0.0.1', OJ_PORT: '0', OJ_DATA_DIR: scratch, TEMP: scratch, TMP: scratch, TMPDIR: scratch, OJ_DISABLE_GXX_DISCOVERY: '1' },
  stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true
});
let base = '';
function rawRequest(method, route, headers = {}, body = '') {
  return new Promise((resolve, reject) => {
    const u = new URL(base + route);
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: { ...(body ? { 'Content-Length': Buffer.byteLength(body) } : {}), ...headers } }, res => {
      let data = ''; res.setEncoding('utf8'); res.on('data', d => data += d); res.on('end', () => { let json = null; try { json = JSON.parse(data); } catch {} resolve({ status: res.statusCode, data, json }); });
    });
    req.on('error', reject); if (body) req.write(body); req.end();
  });
}
const localA = { app: 'ecnu-oj', version: 1, exportedAt: '2026-12-25T10:00:00.000Z', data: { 'draft-2020a1': '// A 版草稿', theme: 'dark', studyLog: '[]' } };
const localB = { app: 'ecnu-oj', version: 1, exportedAt: '2026-12-25T11:00:00.000Z', data: { 'draft-2020a1': '// B 版草稿', theme: 'light' } };
let baseSeq = 0;

try {
  const [ready] = await once(child, 'message', { signal: AbortSignal.timeout(10000) });
  assert.equal(ready.type, 'oj-ready');
  base = 'http://127.0.0.1:' + ready.port;
  const getSnapshots = async () => { const r = await fetch(base + '/api/snapshots', { signal: AbortSignal.timeout(5000) }); return { status: r.status, data: await r.json() }; };
  const postSnapshot = async (body, headers = {}) => { const r = await fetch(base + '/api/snapshots', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body), signal: AbortSignal.timeout(15000) }); let data = null; try { data = await r.json(); } catch {} return { status: r.status, data }; };
  const postRestore = async body => { const r = await fetch(base + '/api/snapshots/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }); let data = null; try { data = await r.json(); } catch {} return { status: r.status, data }; };
  const getArchive = async () => (await fetch(base + '/api/archive/submissions', { signal: AbortSignal.timeout(5000) })).json();

  await test('初始状态：空列表、策略 max=20', async () => {
    const r = await getSnapshots();
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.deepEqual(r.data.snapshots, []);
    assert.equal(r.data.policy.max, 20);
    assert.equal(r.data.policy.intervalMinutes, 5);
  });

  await test('POST /api/snapshots：校验 local，拒绝坏格式与非法 JSON', async () => {
    for (const bad of [{}, { local: null }, { local: { app: 'x', version: 1, data: {} } }, { local: { app: 'ecnu-oj', version: 2, data: {} } }, { local: { app: 'ecnu-oj', version: 1, data: [] } }, { local: { app: 'ecnu-oj', version: 1, data: {} }, reason: 123 }]) {
      const r = await postSnapshot(bad);
      assert.equal(r.status, 400, JSON.stringify(bad).slice(0, 80));
      assert.equal(r.data.ok, false);
    }
    const badJson = await postSnapshot('{broken');
    assert.equal(badJson.status, 400);
    const empty = await getSnapshots();
    assert.equal(empty.data.snapshots.length, 0);
  });

  await test('创建快照：文件落盘、完整档案结构、index 与元数据正确', async () => {
    const r = await postSnapshot({ local: localA, reason: 'manual' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    const meta = r.data.snapshot;
    assert.match(meta.id, /^snap-\d{14}-[a-f0-9]{4}$/);
    assert.equal(meta.reason, 'manual');
    assert.equal(meta.submissionFiles, 2);
    assert.equal(meta.localItems, 3);
    assert.ok(meta.bytes > 100);
    const file = path.join(snapDir, meta.id + '.json');
    assert.equal(fs.existsSync(file), true);
    const archive = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(archive.app, 'ecnu-oj');
    assert.equal(archive.kind, 'learning-archive');
    assert.equal(archive.archiveVersion, 1);
    assert.equal(archive.snapshot.reason, 'manual');
    assert.deepEqual(archive.local.data, localA.data);
    assert.equal(archive.server.files.find(f => f.path === '2020a1.json').content.includes('return 1'), true);
    assert.equal(fs.existsSync(path.join(snapDir, 'index.json')), true);
    const index = JSON.parse(fs.readFileSync(path.join(snapDir, 'index.json'), 'utf8'));
    assert.equal(index.snapshots.length, 1);
    assert.equal(index.snapshots[0].id, meta.id);
    const list = await getSnapshots();
    assert.equal(list.data.snapshots.length, 1);
    assert.equal(list.data.snapshots[0].id, meta.id);
  });

  await test('轮转保留最近 20 份：旧文件与 index 同步清理', async () => {
    for (let i = 0; i < 24; i++) {
      const r = await postSnapshot({ local: { ...localA, data: { ...localA.data, seq: String(i) } }, reason: 'interval' });
      assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    const list = await getSnapshots();
    assert.equal(list.data.snapshots.length, 20);
    const files = fs.readdirSync(snapDir).filter(n => /^snap-.*\.json$/.test(n));
    assert.equal(files.length, 20);
    const ids = new Set(list.data.snapshots.map(s => s.id + '.json'));
    assert.equal(files.every(f => ids.has(f)), true);
    const index = JSON.parse(fs.readFileSync(path.join(snapDir, 'index.json'), 'utf8'));
    assert.equal(index.snapshots.length, 20);
  });

  await test('恢复快照：先创建 pre-restore 安全快照，再还原 submissions 与 local', async () => {
    // 先造一份可识别的目标快照（localA + 旧 submissions），再改当前数据。
    fs.writeFileSync(path.join(submits, '2020a1.json'), JSON.stringify([{ verdict: 'AC', code: 'int main(){return 1;}', time: 1 }]), 'utf8');
    const target = await postSnapshot({ local: { ...localA, data: { ...localA.data, marker: 'TARGET' } }, reason: 'manual' });
    assert.equal(target.status, 200);
    const targetId = target.data.snapshot.id;
    fs.writeFileSync(path.join(submits, '2020a1.json'), JSON.stringify([{ verdict: 'WA', code: 'int main(){return 2;}', time: 2 }]), 'utf8');
    fs.writeFileSync(path.join(submits, 'newfile.json'), JSON.stringify([{ verdict: 'AC', code: 'new', time: 3 }]), 'utf8');
    const before = await getArchive();
    assert.equal(before.files.some(f => f.path === 'newfile.json'), true);
    const r = await postRestore({ id: targetId, currentLocal: localB });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.equal(r.data.local.data.marker, 'TARGET');
    assert.equal(r.data.importedFiles, 2);
    assert.match(r.data.safetySnapshotId, /^snap-/);
    assert.ok(r.data.backupName);
    const after = await getArchive();
    assert.equal(after.files.some(f => f.path === 'newfile.json'), false);
    assert.equal(after.files.find(f => f.path === '2020a1.json').content.includes('return 1'), true);
    // 安全快照保存的是恢复前的 localB 与恢复前 submissions（含 newfile.json）。
    const safety = JSON.parse(fs.readFileSync(path.join(snapDir, r.data.safetySnapshotId + '.json'), 'utf8'));
    assert.equal(safety.snapshot.reason, 'pre-restore');
    assert.deepEqual(safety.local.data, localB.data);
    assert.equal(safety.server.files.some(f => f.path === 'newfile.json'), true);
    const list = await getSnapshots();
    assert.ok(list.data.snapshots.some(s => s.id === r.data.safetySnapshotId && s.reason === 'pre-restore'));
    assert.ok(fs.existsSync(path.join(scratch, 'archive-backups', r.data.backupName)));
  });

  await test('恢复边界：缺当前 local / 不存在 / 路径穿越 / 损坏快照 / 无效 server 均不碰当前数据', async () => {
    const list = await getSnapshots();
    const goodId = list.data.snapshots[0].id;
    const noCurrent = await postRestore({ id: goodId });
    assert.equal(noCurrent.status, 400);
    assert.equal((await postRestore({ id: 'snap-20260101000000-zzzz', currentLocal: localB })).status, 400);
    assert.equal((await postRestore({ id: '../index', currentLocal: localB })).status, 400);
    assert.equal((await postRestore({ id: 'snap-20990101000000-abcd', currentLocal: localB })).status, 404);
    const before = await getArchive();
    // 损坏一个快照文件
    const corruptId = 'snap-20990101000001-dead';
    fs.writeFileSync(path.join(snapDir, corruptId + '.json'), '{broken', 'utf8');
    const corrupt = await postRestore({ id: corruptId, currentLocal: localB });
    assert.equal(corrupt.status, 422);
    fs.unlinkSync(path.join(snapDir, corruptId + '.json'));
    // 快照内部 server.files 含无效条目：校验失败，不恢复
    const badId = 'snap-20990101000002-beef';
    const goodFile = path.join(snapDir, goodId + '.json');
    const good = JSON.parse(fs.readFileSync(goodFile, 'utf8'));
    good.server.files = [{ path: '../evil.json', content: '[]' }];
    fs.writeFileSync(path.join(snapDir, badId + '.json'), JSON.stringify(good), 'utf8');
    const bad = await postRestore({ id: badId, currentLocal: localB });
    assert.equal(bad.status, 422);
    fs.unlinkSync(path.join(snapDir, badId + '.json'));
    const after = await getArchive();
    assert.deepEqual(after.files.map(f => f.path).sort(), before.files.map(f => f.path).sort());
    assert.equal(after.files.find(f => f.path === '2020a1.json').content, before.files.find(f => f.path === '2020a1.json').content);
  });

  await test('index.json 损坏后可从快照文件重建；坏快照被跳过', async () => {
    const before = await getSnapshots();
    const count = before.data.snapshots.length;
    fs.writeFileSync(path.join(snapDir, 'index.json'), '{broken index', 'utf8');
    fs.writeFileSync(path.join(snapDir, 'snap-20990101000003-baad.json'), '{broken snapshot', 'utf8');
    const after = await getSnapshots();
    assert.equal(after.status, 200);
    assert.equal(after.data.ok, true);
    assert.equal(after.data.snapshots.length, count);
    assert.equal(after.data.snapshots.some(s => s.id === 'snap-20990101000003-baad'), false);
    assert.equal(fs.existsSync(path.join(snapDir, 'snap-20990101000003-baad.json')), true);
    fs.unlinkSync(path.join(snapDir, 'snap-20990101000003-baad.json'));
    const rebuilt = JSON.parse(fs.readFileSync(path.join(snapDir, 'index.json'), 'utf8'));
    assert.equal(rebuilt.snapshots.length, count);
  });

  await test('同源 / Content-Type 守卫：跨源 POST 403、非 JSON 415', async () => {
    const body = JSON.stringify({ local: localA, reason: 'manual' });
    const evil = await rawRequest('POST', '/api/snapshots', { 'Content-Type': 'application/json', Origin: 'http://evil.example' }, body);
    assert.equal(evil.status, 403);
    const plain = await rawRequest('POST', '/api/snapshots', { 'Content-Type': 'text/plain' }, body);
    assert.equal(plain.status, 415);
  });

  await test('写入失败：snapshots 路径被文件占用时返回 503 且不破坏已有快照', async () => {
    const before = await getSnapshots();
    const moved = path.join(scratch, 'snapshots-keep');
    fs.renameSync(snapDir, moved);
    fs.writeFileSync(snapDir, 'not a directory', 'utf8');
    try {
      const r = await postSnapshot({ local: localA, reason: 'manual' });
      assert.equal(r.status, 503, JSON.stringify(r.data));
      assert.equal(r.data.ok, false);
      assert.ok(r.data.error.includes('写入') || r.data.error.includes('快照'));
    } finally {
      fs.unlinkSync(snapDir);
      fs.renameSync(moved, snapDir);
    }
    const after = await getSnapshots();
    assert.equal(after.data.snapshots.length, before.data.snapshots.length);
  });
} catch (error) {
  console.error('测试运行失败：' + (error && error.stack || error));
  process.exitCode = 1;
} finally {
  try { child.kill(); } catch {}
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
}

console.log('\n' + (process.exitCode ? '自动快照校验未通过' : '自动快照校验全部通过 ✓ (' + passed + ' 项)'));
