// tools/verify-archive.mjs —— 完整学习档案（localStorage + submissions）外壳校验与提交记录导入/导出接口
// 用法：node tools/verify-archive.mjs （退出码 0 = 全部通过；使用独立 OJ_DATA_DIR，不碰真实 submissions）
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
const A = require(path.join(oj, 'public', 'js', 'archive.js'));
const pkg = JSON.parse(fs.readFileSync(path.join(oj, 'package.json'), 'utf8'));
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const CURRENT = pkg.version;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}

console.log('\n完整学习档案：外壳 / 校验 / 渲染');

const local = { app: 'ecnu-oj', version: 1, exportedAt: '2026-12-22T00:00:00.000Z', data: { notes: '{"2020a1":"复盘"}', templateDrills: '{}' } };
const serverExport = { ok: true, kind: A.SERVER_KIND, version: 1, appVersion: CURRENT, exportedAt: '2026-12-22T00:00:00.000Z', files: [{ path: '2020a1.json', content: '[{"verdict":"AC","code":"int main(){}"}]' }, { path: '_mock-events/m1.json', content: '[{"t":1}]' }] };

test('buildArchive：合并 local 与 server 为带版本的单一档案，只保留文件 path/content', () => {
  const archive = A.buildArchive({ local, server: serverExport, appVersion: CURRENT, exportedAt: '2026-12-22T01:02:03.000Z' });
  assert.equal(archive.app, 'ecnu-oj');
  assert.equal(archive.kind, 'learning-archive');
  assert.equal(archive.archiveVersion, 1);
  assert.equal(archive.exportedAt, '2026-12-22T01:02:03.000Z');
  assert.equal(archive.appVersion, CURRENT);
  assert.deepEqual(archive.local, local);
  assert.equal(archive.server.kind, A.SERVER_KIND);
  assert.equal(archive.server.files.length, 2);
  assert.deepEqual(archive.server.files[1], { path: '_mock-events/m1.json', content: '[{"t":1}]' });
  assert.equal(Object.keys(archive.server).sort().join(','), 'files,kind,version');
  assert.throws(() => A.buildArchive({ local: { app: 'x' }, server: serverExport }), /学习数据/);
  assert.throws(() => A.buildArchive({ local, server: { ...serverExport, kind: 'other' } }), /提交记录/);
  assert.throws(() => A.buildArchive({ local, server: { ...serverExport, files: [{ path: 'a', content: 1 }] } }), /文件条目/);
});

test('parseArchive：接受合法档案并拒绝损坏/非本应用/版本不符/条目非法的输入', () => {
  const archive = A.buildArchive({ local, server: serverExport, appVersion: CURRENT });
  const text = JSON.stringify(archive);
  const ok = A.parseArchive(text);
  assert.equal(ok.ok, true);
  assert.equal(ok.archive.kind, 'learning-archive');
  assert.equal(ok.archive.local.data.notes, local.data.notes);
  assert.deepEqual(ok.archive.server.files, serverExport.files);
  for (const bad of ['', 'not json', '{}', JSON.stringify({ ...archive, app: 'other' }), JSON.stringify({ ...archive, kind: 'other' }), JSON.stringify({ ...archive, archiveVersion: 2 }), JSON.stringify({ ...archive, local: { ...local, version: 2 } }), JSON.stringify({ ...archive, local: { ...local, data: [] } }), JSON.stringify({ ...archive, server: { ...archive.server, kind: 'other' } }), JSON.stringify({ ...archive, server: { ...archive.server, files: [{ path: 'a', content: 2 }] } }), JSON.stringify({ ...archive, server: { ...archive.server, files: 'x' } })]) {
    const r = A.parseArchive(bad);
    assert.equal(r.ok, false, bad.slice(0, 80));
    assert.ok(r.error.length > 0);
  }
  // 允许零个提交文件（空安装的迁移）
  const zero = A.parseArchive(JSON.stringify({ ...archive, server: { ...archive.server, files: [] } }));
  assert.equal(zero.ok, true);
  assert.deepEqual(zero.archive.server.files, []);
});

test('renderCard 与页面接线：完整档案入口、转义、含提交记录说明、不包含任何密钥或旧 AI 记录', () => {
  const html = A.renderCard({ status: '<img src=x> 状态' });
  assert.ok(html.includes('id="wb-archive"'));
  assert.ok(html.includes('导出完整档案 (.json)'));
  assert.ok(html.includes('导入完整档案'));
  assert.ok(html.includes('含提交记录'));
  assert.ok(html.includes('不包含任何 API Key、密钥或已停用的旧版 AI 记录'));
  assert.ok(html.includes('&lt;img src=x&gt; 状态'));
  assert.ok(!html.includes('<img src=x>'));
  assert.equal(A.escHtml('&<>"\''), '&amp;&lt;&gt;&quot;&#39;');
  for (const marker of ['js/archive.js', 'wbArchiveExport()', 'wbArchiveImport()', 'OJArchive.renderCard', "fetch('/api/archive/submissions')", 'archiveHtml: OJArchive.renderCard({ status: wbArchiveStatus })', "input.type = 'file'"]) {
    assert.ok(indexHtml.includes(marker), 'index.html 缺少：' + marker);
  }
});

console.log('\n/api/archive/submissions：真实服务 + 独立数据目录');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-archive-verify-'));
const submits = path.join(scratch, 'submissions');
fs.mkdirSync(path.join(submits, '_mock-events'), { recursive: true });
fs.mkdirSync(path.join(submits, '_pending-judges'), { recursive: true });
fs.writeFileSync(path.join(submits, '2020a1.json'), JSON.stringify([{ verdict: 'AC', code: 'old', time: 1 }]), 'utf8');
fs.writeFileSync(path.join(submits, '_totals.json'), JSON.stringify({ '2020a1': { ac: 1 } }), 'utf8');
fs.writeFileSync(path.join(submits, '_mock-events', 'm1.json'), JSON.stringify([{ t: 1 }]), 'utf8');
fs.writeFileSync(path.join(submits, '_pending-judges', 'pending.json'), JSON.stringify({ id: 'x' }), 'utf8');
fs.writeFileSync(path.join(submits, '.gitkeep'), '', 'utf8');

const child = fork(path.join(oj, 'server.js'), [], {
  cwd: oj,
  env: { ...process.env, OJ_HOST: '127.0.0.1', OJ_PORT: '0', OJ_DATA_DIR: scratch, TEMP: scratch, TMP: scratch, TMPDIR: scratch, OJ_DISABLE_GXX_DISCOVERY: '1' },
  stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true
});
let base = '';
async function asyncTest(name, fn) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; } }
function rawRequest(method, route, headers = {}, body = '') {
  return new Promise((resolve, reject) => {
    const u = new URL(base + route);
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: { ...(body ? { 'Content-Length': Buffer.byteLength(body) } : {}), ...headers } }, res => {
      let data = ''; res.setEncoding('utf8'); res.on('data', d => data += d); res.on('end', () => { let json = null; try { json = JSON.parse(data); } catch {} resolve({ status: res.statusCode, data, json }); });
    });
    req.on('error', reject); if (body) req.write(body); req.end();
  });
}

try {
  const [ready] = await once(child, 'message', { signal: AbortSignal.timeout(10000) });
  assert.equal(ready.type, 'oj-ready');
  base = 'http://127.0.0.1:' + ready.port;
  const payload = obj => JSON.stringify(obj);
  const getArchive = async () => { const r = await fetch(base + '/api/archive/submissions', { signal: AbortSignal.timeout(5000) }); return { status: r.status, data: await r.json() }; };
  const postArchive = async (obj, headers = {}) => { const r = await fetch(base + '/api/archive/submissions', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof obj === 'string' ? obj : payload(obj), signal: AbortSignal.timeout(10000) }); let data = null; try { data = await r.json(); } catch {} return { status: r.status, data }; };

  await asyncTest('GET 导出：包含 histories / _totals / _mock-events，排除 .gitkeep 与临时 _pending-judges', async () => {
    const r = await getArchive();
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.equal(r.data.kind, A.SERVER_KIND);
    assert.equal(r.data.version, 1);
    assert.equal(r.data.appVersion, CURRENT);
    assert.ok(Number.isFinite(Date.parse(r.data.exportedAt)));
    const byPath = new Map(r.data.files.map(f => [f.path, f.content]));
    assert.equal(byPath.get('2020a1.json'), JSON.stringify([{ verdict: 'AC', code: 'old', time: 1 }]));
    assert.ok(byPath.has('_totals.json'));
    assert.ok(byPath.has('_mock-events/m1.json'));
    assert.ok(!byPath.has('.gitkeep'));
    assert.ok(!byPath.has('_pending-judges/pending.json'));
    assert.ok(![...byPath.keys()].some(p => p.startsWith('_pending-judges')));
  });

  await asyncTest('POST 非法档案被拒绝（kind/version/files/路径/JSON/重复）且原数据保持不变', async () => {
    const good = { kind: A.SERVER_KIND, version: 1, files: [{ path: 'new.json', content: '[{"verdict":"WA"}]' }] };
    const cases = [
      { ...good, kind: 'other' }, { ...good, version: 2 }, { kind: A.SERVER_KIND, version: 1 },
      { ...good, files: 'x' }, { ...good, files: [{ path: '', content: '[]' }] },
      { ...good, files: [{ path: '../escape.json', content: '[]' }] },
      { ...good, files: [{ path: 'nested/../../x.json', content: '[]' }] },
      { ...good, files: [{ path: 'a\\b.json', content: '[]' }] },
      { ...good, files: [{ path: '_pending-judges/x.json', content: '[]' }] },
      { ...good, files: [{ path: 'x.txt', content: '[]' }] },
      { ...good, files: [{ path: 'a.json', content: '[]' }, { path: 'a.json', content: '[]' }] },
      { ...good, files: [{ path: 'bad.json', content: '{broken' }] },
      { ...good, files: [{ path: 'bad.json', content: '123' }] },
      { ...good, files: [{ path: 'bad.json', content: 3 }] },
      { ...good, files: [{ path: 'nested/dir/ok.json', content: '{"x":1}' }] }
    ];
    for (const bad of cases) {
      if (bad.files && bad.files[0] && bad.files[0].path === 'nested/dir/ok.json') continue; // 这是合法嵌套路径，后面单独验证
      const r = await postArchive(bad);
      assert.equal(r.status, 400, JSON.stringify(bad).slice(0, 80) + ' => ' + JSON.stringify(r.data));
      assert.equal(r.data.ok, false);
      assert.ok(r.data.error);
    }
    const r = await getArchive();
    assert.equal(r.data.files.length, 3);
    assert.ok(r.data.files.some(f => f.path === '2020a1.json' && f.content.includes('"old"')));
    assert.equal(fs.existsSync(path.join(scratch, 'archive-backups')), false);
  });

  await asyncTest('同源与 Content-Type 守卫：跨源 POST 403、非 JSON 415', async () => {
    const body = payload({ kind: A.SERVER_KIND, version: 1, files: [{ path: 'x.json', content: '[]' }] });
    const evil = await rawRequest('POST', '/api/archive/submissions', { 'Content-Type': 'application/json', Origin: 'http://evil.example' }, body);
    assert.equal(evil.status, 403);
    const plain = await rawRequest('POST', '/api/archive/submissions', { 'Content-Type': 'text/plain' }, body);
    assert.equal(plain.status, 415);
    const r = await getArchive();
    assert.equal(r.data.files.length, 3);
  });

  await asyncTest('合法导入：替换 submissions、生成旧数据备份、新数据可读（包括嵌套目录）', async () => {
    const incoming = { kind: A.SERVER_KIND, version: 1, files: [
      { path: '2020a1.json', content: '[{"verdict":"WA","code":"new","time":1797860000000}]' },
      { path: '2020b2.json', content: '[{"verdict":"AC","code":"b"}]' },
      { path: 'nested/dir/ok.json', content: '{"x":1}' }
    ] };
    const r = await postArchive(incoming);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.equal(r.data.importedFiles, 3);
    assert.match(r.data.backupName, /^\d{14}-[a-z0-9]{4}$/);
    const now = await getArchive();
    assert.deepEqual(now.data.files.map(f => f.path).sort(), ['2020a1.json', '2020b2.json', 'nested/dir/ok.json']);
    assert.equal(now.data.files.find(f => f.path === '2020a1.json').content, '[{"verdict":"WA","code":"new","time":1797860000000}]');
    const backup = path.join(scratch, 'archive-backups', r.data.backupName);
    assert.equal(fs.readFileSync(path.join(backup, '2020a1.json'), 'utf8'), JSON.stringify([{ verdict: 'AC', code: 'old', time: 1 }]));
    assert.ok(fs.existsSync(path.join(backup, '_mock-events', 'm1.json')));
    assert.equal(fs.existsSync(path.join(submits, '_totals.json')), false);
    // 新导入数据能反映到状态接口
    const problems = await fetch(base + '/api/problems', { signal: AbortSignal.timeout(5000) }).then(r => r.json());
    assert.ok(problems.problems.length > 0);
    assert.ok(Object.prototype.hasOwnProperty.call(problems.status, '2020a1'));
  });

  await asyncTest('导入空提交档案：成功替换为空目录并保留备份；旧数据可恢复', async () => {
    const r = await postArchive({ kind: A.SERVER_KIND, version: 1, files: [] });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ok, true);
    assert.equal(r.data.importedFiles, 0);
    const empty = await getArchive();
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.data.files, []);
    const backup = path.join(scratch, 'archive-backups', r.data.backupName);
    assert.ok(fs.existsSync(path.join(backup, '2020b2.json')));
    // 再用刚生成的备份恢复：导出旧备份文件内容并导入
    const old = JSON.parse(fs.readFileSync(path.join(backup, '2020a1.json'), 'utf8'));
    const restore = await postArchive({ kind: A.SERVER_KIND, version: 1, files: [{ path: '2020a1.json', content: JSON.stringify(old) }] });
    assert.equal(restore.status, 200, JSON.stringify(restore.data));
    const restored = await getArchive();
    assert.deepEqual(restored.data.files.map(f => f.path), ['2020a1.json']);
  });
} finally {
  try { child.kill(); } catch {}
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
}

console.log('\n' + (process.exitCode ? '完整学习档案校验未通过' : '完整学习档案校验全部通过 ✓ (' + passed + ' 项)'));
