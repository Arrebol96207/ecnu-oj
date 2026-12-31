// tools/verify-windows-cleanup.mjs —— 中文路径清理、更新缓存清理、档案轮转与回滚回归
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { removeTree, removeFile } = require('../safe-remove.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-cleanup-verify-'));
const dataDir = path.join(scratch, '中文 数据目录');
const submissions = path.join(dataDir, 'submissions');
let child = null;
let passed = 0;
let lastImportBackup = '';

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
let base = '';
const archive = files => JSON.stringify({ kind: 'ecnu-oj-submissions', version: 1, files });
const postArchive = files => request('/api/archive/submissions', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: archive(files)
});

try {
  fs.mkdirSync(submissions, { recursive: true });
  fs.writeFileSync(path.join(submissions, '2020a1.json'), JSON.stringify([{ verdict: 'AC', time: 0 }]), 'utf8');
  const updates = path.join(dataDir, 'updates');
  fs.mkdirSync(updates, { recursive: true });
  fs.writeFileSync(path.join(updates, 'download-old.exe'), 'old');
  fs.writeFileSync(path.join(updates, 'fresh.exe.part'), 'fresh');
  const stalePart = path.join(updates, 'stale.exe.part');
  fs.writeFileSync(stalePart, 'stale');
  const oldTime = new Date(Date.now() - 2 * 86400000);
  fs.utimesSync(stalePart, oldTime, oldTime);
  for (let i = 0; i < 5; i++) {
    const file = path.join(updates, 'backup-4.0.0-' + i + '.exe');
    fs.writeFileSync(file, 'backup-' + i);
    const time = new Date(Date.now() - (10 - i) * 60000);
    fs.utimesSync(file, time, time);
  }

  await test('删除工具递归清理含中文的目录与文件名', async () => {
    const root = path.join(scratch, '中文目录');
    fs.mkdirSync(path.join(root, '子目录', '更深一层'), { recursive: true });
    fs.writeFileSync(path.join(root, '题面 一.cpp'), 'a', 'utf8');
    fs.writeFileSync(path.join(root, '子目录', '更深一层', '测试 数据.json'), '{}', 'utf8');
    assert.equal(removeTree(root), true);
    assert.equal(fs.existsSync(root), false);
    assert.equal(removeTree(root), false, '重复清理不存在的目录应当幂等');
    const file = path.join(scratch, '中文 文件.exe');
    fs.writeFileSync(file, 'x');
    assert.equal(removeFile(file), true);
    assert.equal(fs.existsSync(file), false);
    assert.equal(removeFile(file), false, '重复清理不存在的文件应当幂等');
  });

  await test('运行时清理不再直接调用 fs.rmSync', async () => {
    for (const file of ['server.js', 'desktop/build.mjs', 'desktop/sea-entry.cjs']) {
      const source = fs.readFileSync(path.join(oj, file), 'utf8');
      assert.doesNotMatch(source, /fs\.rmSync\s*\(/, file + ' 仍直接使用 fs.rmSync');
    }
    const build = fs.readFileSync(path.join(oj, 'desktop/build.mjs'), 'utf8');
    assert.match(build, /'safe-remove\.js'/, '构建清单遗漏 safe-remove.js');
  });

  child = fork(path.join(oj, 'server.js'), [], {
    cwd: oj,
    env: {
      ...process.env, OJ_HOST: '127.0.0.1', OJ_PORT: '0', OJ_DATA_DIR: dataDir,
      TEMP: scratch, TMP: scratch, TMPDIR: scratch, OJ_DISABLE_GXX_DISCOVERY: '1'
    },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true
  });
  const [ready] = await once(child, 'message', { signal: AbortSignal.timeout(10000) });
  assert.equal(ready.type, 'oj-ready');
  base = 'http://127.0.0.1:' + ready.port;

  await test('中文数据目录启动时清理下载残留、过期分片与旧更新备份', async () => {
    assert.equal(fs.existsSync(path.join(updates, 'download-old.exe')), false);
    assert.equal(fs.existsSync(stalePart), false);
    assert.equal(fs.existsSync(path.join(updates, 'fresh.exe.part')), true);
    const backups = fs.readdirSync(updates).filter(name => /^backup-.*\.exe$/i.test(name)).sort();
    assert.deepEqual(backups, ['backup-4.0.0-2.exe', 'backup-4.0.0-3.exe', 'backup-4.0.0-4.exe']);
  });

  await test('中文数据目录导入 21 次后只保留最近 20 份档案备份', async () => {
    for (let i = 1; i <= 21; i++) {
      const imported = await postArchive([{
        path: '2020a1.json',
        content: JSON.stringify([{ verdict: 'WA', time: i }])
      }]);
      assert.equal(imported.status, 200, JSON.stringify(imported.data));
      assert.match(imported.data.backupName, /^\d{14}-[a-z0-9]{4}$/i);
      lastImportBackup = imported.data.backupName;
      const kept = fs.readdirSync(path.join(dataDir, 'archive-backups'), { withFileTypes: true })
        .filter(entry => entry.isDirectory() && /^\d{14}-[a-z0-9]{4}$/i.test(entry.name));
      assert.equal(kept.length, Math.min(i, 20), '第 ' + i + ' 次导入后的备份数不正确');
    }
    const entries = fs.readdirSync(dataDir).filter(name => /^\.archive-(?:import|rollback)-/.test(name));
    assert.deepEqual(entries, [], '导入成功后不应残留临时目录');
  });

  await test('中文数据目录回滚后清理被替换的 submissions 临时目录', async () => {
    const rolledBack = await request('/api/archive/submissions/rollback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ backupName: lastImportBackup })
    });
    assert.equal(rolledBack.status, 200, JSON.stringify(rolledBack.data));
    const current = JSON.parse(fs.readFileSync(path.join(submissions, '2020a1.json'), 'utf8'));
    assert.equal(current[0].time, 20, '回滚应恢复最近 20 份备份所保存的导入前状态');
    const entries = fs.readdirSync(dataDir).filter(name => /^\.archive-(?:import|rollback)-/.test(name));
    assert.deepEqual(entries, [], '回滚成功后不应残留临时目录');
  });
} catch (error) {
  console.error('测试运行失败：' + (error && error.stack || error));
  process.exitCode = 1;
} finally {
  if (child) {
    try { child.kill(); } catch {}
    await Promise.race([once(child, 'close'), new Promise(resolve => setTimeout(resolve, 2000))]);
  }
  try { removeTree(scratch); }
  catch (error) { console.error('清理测试目录失败：' + error.message); process.exitCode = 1; }
  if (fs.existsSync(scratch)) {
    console.error('测试目录仍存在：' + scratch);
    process.exitCode = 1;
  }
}

console.log('\n' + (process.exitCode ? '中文路径清理校验未通过' : '中文路径清理校验全部通过 ✓ (' + passed + ' 项)'));
