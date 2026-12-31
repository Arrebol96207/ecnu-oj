// tools/verify-archive-hardening.mjs —— 归档边界、语义校验、目录错误与 UTF-8 字节上限
// 用法：node tools/verify-archive-hardening.mjs（使用独立 OJ_DATA_DIR，不碰真实数据）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-archive-hardening-'));
const submissions = path.join(scratch, 'submissions');
fs.mkdirSync(path.join(submissions, '_PENDING-JUDGES'), { recursive: true });
fs.mkdirSync(path.join(submissions, '_mock-events'), { recursive: true });
fs.writeFileSync(path.join(submissions, '2020a1.json'), JSON.stringify([{ verdict: 'AC', time: 1 }]), 'utf8');
fs.writeFileSync(path.join(submissions, '_totals.json'), JSON.stringify({ '2020a1': { n: 1 } }), 'utf8');
fs.writeFileSync(path.join(submissions, '_mock-events', 'm1.json'), '[]', 'utf8');
fs.writeFileSync(path.join(submissions, '_PENDING-JUDGES', 'pending.json'), '{}', 'utf8');
fs.writeFileSync(path.join(submissions, 'left.TMP'), '{}', 'utf8');
fs.writeFileSync(path.join(submissions, 'left.tmp'), '{}', 'utf8');

const child = fork(path.join(oj, 'server.js'), [], {
  cwd: oj,
  env: { ...process.env, OJ_HOST: '127.0.0.1', OJ_PORT: '0', OJ_DATA_DIR: scratch, TEMP: scratch, TMP: scratch, TMPDIR: scratch, OJ_DISABLE_GXX_DISCOVERY: '1' },
  stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true
});
let base = '';
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}
async function request(route, options = {}) {
  const response = await fetch(base + route, { signal: AbortSignal.timeout(10000), ...options });
  let data = null;
  try { data = await response.json(); } catch {}
  return { status: response.status, data };
}
const json = value => JSON.stringify(value);
const archive = files => ({ kind: 'ecnu-oj-submissions', version: 1, files });

try {
  const [ready] = await once(child, 'message', { signal: AbortSignal.timeout(10000) });
  assert.equal(ready.type, 'oj-ready');
  base = 'http://127.0.0.1:' + ready.port;

  await test('导出排除大小写等价的待判题目录与 .tmp 文件', async () => {
    const result = await request('/api/archive/submissions');
    assert.equal(result.status, 200, JSON.stringify(result.data));
    const paths = result.data.files.map(file => file.path);
    assert.deepEqual(paths.sort(), ['2020a1.json', '_mock-events/m1.json', '_totals.json']);
  });

  await test('导入拒绝大小写绕过、临时文件与已知文件语义错误', async () => {
    const bad = [
      [{ path: '_PENDING-JUDGES/x.json', content: '[]' }],
      [{ path: 'x.TMP', content: '[]' }],
      [{ path: '2020a1.json', content: '{}' }],
      [{ path: 'x.json', content: '[]' }, { path: 'X.json', content: '[]' }],
      [{ path: '_totals.json', content: '[]' }],
      [{ path: '_mock-events/x.json', content: '{}' }],
      [{ path: '_unknown/x.json', content: '{}' }]
    ];
    for (const files of bad) {
      const result = await request('/api/archive/submissions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json(archive(files)) });
      assert.equal(result.status, 400, JSON.stringify(result.data));
      assert.equal(result.data.ok, false);
    }
  });

  await test('导入失败时可按返回编号回滚，缺少编号会被拒绝', async () => {
    const original = fs.readFileSync(path.join(submissions, '2020a1.json'), 'utf8');
    const imported = await request('/api/archive/submissions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: json(archive([{ path: '2020a1.json', content: JSON.stringify([{ verdict: 'WA', time: 2 }]) }]))
    });
    assert.equal(imported.status, 200, JSON.stringify(imported.data));
    assert.match(imported.data.backupName, /^\d{14}-[a-z0-9]{4}$/i);
    assert.notEqual(fs.readFileSync(path.join(submissions, '2020a1.json'), 'utf8'), original);
    const missing = await request('/api/archive/submissions/rollback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json({})
    });
    assert.equal(missing.status, 400, JSON.stringify(missing.data));
    const rolledBack = await request('/api/archive/submissions/rollback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json({ backupName: imported.data.backupName })
    });
    assert.equal(rolledBack.status, 200, JSON.stringify(rolledBack.data));
    assert.equal(fs.readFileSync(path.join(submissions, '2020a1.json'), 'utf8'), original);
  });

  await test('报告历史只投影最近未通过代码并截断到 1800 字', async () => {
    const longCode = '报告代码'.repeat(700);
    const fixture = [
      { verdict: 'AC', time: 5, submission_id: 'ac-5', code: 'ac-should-not-leak' },
      { verdict: 'WA', time: 2, submission_id: 'wa-2', code: 'older-failure' },
      { verdict: 'WA', time: 4, submission_id: 'wa-4', code: longCode },
      { verdict: 'CE', time: 3, submission_id: 'ce-3', code: 'newer-than-older-but-not-latest' }
    ];
    fs.writeFileSync(path.join(submissions, '2020a1.json'), JSON.stringify(fixture), 'utf8');
    const report = await request('/api/history/2020a1?report=1');
    assert.equal(report.status, 200, JSON.stringify(report.data));
    assert.equal(report.data.length, 4);
    assert.deepEqual(report.data.filter(row => 'code' in row).map(row => row.submission_id), ['wa-4']);
    const latest = report.data.find(row => row.submission_id === 'wa-4');
    assert.equal(latest.code.length, 1800);
    assert.equal(latest.code_truncated, true);
    assert.equal(report.data.find(row => row.submission_id === 'wa-2').code, undefined);
    assert.equal(report.data.find(row => row.submission_id === 'ac-5').code, undefined);
    assert.equal(report.data.find(row => row.submission_id === 'wa-4').has_fail, false);
    const bounded = await request('/api/history/2020a1?report=1&full=1');
    assert.equal(bounded.data.filter(row => 'code' in row).length, 1, 'report 模式优先于 full');
    assert.equal(bounded.data.find(row => row.submission_id === 'ac-5').code, undefined);
    const brief = await request('/api/history/2020a1?brief=1');
    assert.equal(brief.data.some(row => 'code' in row), false);
    const full = await request('/api/history/2020a1?full=1');
    assert.equal(full.data.find(row => row.submission_id === 'ac-5').code, 'ac-should-not-leak');
    assert.equal(full.data.find(row => row.submission_id === 'wa-4').code.length, longCode.length);
  });

  await test('快照目录读失败返回错误而不是空列表', async () => {
    const snapshotDir = path.join(scratch, 'snapshots');
    fs.writeFileSync(snapshotDir, 'not a directory', 'utf8');
    try {
      const result = await request('/api/snapshots');
      assert.equal(result.status, 500, JSON.stringify(result.data));
      assert.match(result.data.error, /读取本地快照列表/);
    } finally {
      fs.unlinkSync(snapshotDir);
    }
  });

  await test('提交目录读失败返回 503 而不是空档案', async () => {
    const moved = path.join(scratch, 'submissions-keep');
    fs.renameSync(submissions, moved);
    fs.writeFileSync(submissions, 'not a directory', 'utf8');
    try {
      const result = await request('/api/archive/submissions');
      assert.equal(result.status, 503, JSON.stringify(result.data));
      assert.equal(result.data.ok, false);
      assert.match(result.data.error, /读取提交记录失败/);
    } finally {
      fs.unlinkSync(submissions);
      fs.renameSync(moved, submissions);
    }
  });

  await test('请求体按 UTF-8 字节数限制', async () => {
    const body = json({ reason: '啊'.repeat(1400) });
    assert.ok(Buffer.byteLength(body, 'utf8') > 4096);
    assert.ok(body.length < 4096);
    const result = await request('/api/update/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    assert.equal(result.status, 413, JSON.stringify(result.data));
  });
} catch (error) {
  console.error('测试运行失败：' + (error && error.stack || error));
  process.exitCode = 1;
} finally {
  try { child.kill(); } catch {}
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
}

console.log('\n' + (process.exitCode ? '归档加固校验未通过' : '归档加固校验全部通过 ✓ (' + passed + ' 项)'));
