import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import safeRemove from '../safe-remove.js';

const pwsh = process.argv[2];
const source = path.resolve(import.meta.dirname, '..');
const tempRoot = fs.realpathSync(os.tmpdir());
const work = fs.mkdtempSync(path.join(tempRoot, 'oj-selfcheck-regression-'));
const bad = path.join(work, '中文测试来源');

function submissionSnapshot(project) {
  const records = path.join(project, 'submissions');
  const files = fs.readdirSync(records, { recursive:true, withFileTypes:true })
    .filter(entry => entry.isFile()).map(entry => path.relative(records, path.join(entry.parentPath, entry.name))).sort();
  return files.map(file => [file, fs.readFileSync(path.join(records, file))]);
}

function runQuick(project, foreignUrl) {
  const env = {
    ...process.env, TEMP:work, TMP:work, TMPDIR:work,
    OJ_URL:foreignUrl, OJ_PORT:new URL(foreignUrl).port
  };
  const child = spawn(pwsh, ['-NoLogo', '-NoProfile', '-File', path.join(project, 'tools', 'selfcheck.ps1'), '-Quick'], {
    cwd:project, env, windowsHide:true, stdio:['ignore', 'pipe', 'pipe']
  });
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  let output = '';
  const append = text => { output += text; };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  const timer = setTimeout(() => {
    if (process.platform === 'win32') spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide:true });
    else child.kill();
  }, 120000);
  return once(child, 'close').then(([code]) => ({ code, output })).finally(() => clearTimeout(timer));
}

function resultLocation(result) {
  const copy = result.output.match(/^自检副本 (.+)$/m)?.[1].trim();
  const address = result.output.match(/^自检地址 (http:\/\/127\.0\.0\.1:\d+)$/m)?.[1];
  assert.ok(copy && address, result.output);
  return { directory:path.dirname(copy), address };
}

async function released(run) {
  assert.equal(fs.existsSync(run.directory), false, '隔离目录仍然存在 ' + run.directory);
  await assert.rejects(fetch(run.address, {signal:AbortSignal.timeout(2000)}), {name:'TypeError'});
}

let strayRequests = 0;
const foreign = http.createServer((request, response) => {
  strayRequests++;
  response.writeHead(200, {'Content-Type':'application/json'}).end('{"foreign":true}');
});

try {
  foreign.listen(0, '127.0.0.1');
  await once(foreign, 'listening');
  const foreignUrl = 'http://127.0.0.1:' + foreign.address().port;

  // 让失败用例在自己的来源目录中运行，并用一份坏题目触发真实的审计失败。
  fs.mkdirSync(bad);
  for (const name of ['problems', 'src', 'tests', 'ref', 'ref-bin', 'submissions', 'tools', 'public', 'public/js']) {
    fs.mkdirSync(path.join(bad, name));
  }
  for (const name of ['server.js', 'safe-remove.js', 'problem-schema.js', 'ai-match.js', 'links.json', 'problem-catalog.json', 'scripts-manifest.json', 'package.json', 'start.bat', 'README.md', 'public/index.html']) {
    fs.copyFileSync(path.join(source, name), path.join(bad, name));
  }
  for (const dir of ['tools','public/js']) {
    for (const name of fs.readdirSync(path.join(source, dir), {withFileTypes:true})) {
      if (name.isFile()) fs.copyFileSync(path.join(source, dir, name.name), path.join(bad, dir, name.name));
    }
  }
  fs.writeFileSync(path.join(bad, 'problems', 'invalid.json'), '{ invalid');
  const original = submissionSnapshot(source);
  const badOriginal = submissionSnapshot(bad);
  const [goodResult, badResult] = await Promise.all([runQuick(source, foreignUrl), runQuick(bad, foreignUrl)]);
  const good = resultLocation(goodResult), failed = resultLocation(badResult);
  assert.equal(goodResult.code, 0, goodResult.output);
  assert.match(goodResult.output, /快速自检结束：全部通过 ✓/);
  assert.match(goodResult.output, /✓ 快速接口检查/);
  assert.match(goodResult.output, /题面渲染校验/);
  assert.doesNotMatch(goodResult.output, /全量测试复跑|独立实现验证|模板算法校验|UI 行为回归|变异测试/);
  console.log('  ✓ 快速自检范围           已运行模块、题库、页面与接口检查');

  assert.notEqual(good.directory, failed.directory);
  assert.notEqual(good.address, failed.address);
  assert.notEqual(good.address, foreignUrl);
  assert.notEqual(failed.address, foreignUrl);
  assert.equal(strayRequests, 0, '自检请求误用了外部指定的服务');
  assert.deepEqual(submissionSnapshot(source), original);
  assert.deepEqual(submissionSnapshot(bad), badOriginal);
  console.log('  ✓ 并发自检独立           并行两次使用不同目录和端口，原记录逐字节一致');

  assert.equal(badResult.code, 1, badResult.output);
  assert.match(badResult.output, /invalid: JSON 解析失败/);
  assert.match(badResult.output, /自检结束：\d+ 项失败/);
  assert.match(goodResult.output, /自检副本已清理/);
  assert.match(badResult.output, /自检副本已清理/);
  await Promise.all([released(good), released(failed)]);
  assert.equal(foreign.listening, true);
  console.log('  ✓ 成功与失败均清理       独立服务退出，副本删除，已有监听仍在');
} finally {
  if (foreign.listening) await new Promise(resolve => foreign.close(resolve));
  const target = fs.realpathSync(work);
  if (target === work && path.dirname(target) === tempRoot && path.basename(target).startsWith('oj-selfcheck-regression-')) {
    safeRemove.removeTree(target);
  }
}
