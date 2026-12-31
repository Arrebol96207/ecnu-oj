import assert from 'node:assert/strict';
import { execFile, fork } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import { createServer } from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';

const run = promisify(execFile);
const source = path.resolve(import.meta.dirname, '..');
const temp = fs.realpathSync(os.tmpdir());
const work = fs.mkdtempSync(path.join(temp, 'oj-launcher-'));
const children = [];

function makeProject(name) {
  const project = path.join(work, name);
  fs.mkdirSync(path.join(project, 'tools'), {recursive:true});
  fs.mkdirSync(path.join(project, 'public/js'), {recursive:true});
  for (const file of ['server.js', 'safe-remove.js', 'problem-schema.js', 'ai-match.js', 'scripts-manifest.json', 'problem-catalog.json', 'public/js/output-compare.js', 'start.bat', 'tools/probe-instance.js']) {
    fs.copyFileSync(path.join(source, file), path.join(project, file));
  }
  return project;
}

async function serve(project, port = 0) {
  const child = fork(path.join(project, 'server.js'), [], {
    cwd:project, execArgv:[], stdio:['ignore','ignore','inherit','ipc'], windowsHide:true,
    env:{...process.env, OJ_HOST:'127.0.0.1', OJ_PORT:String(port)}
  });
  const stopped = new Promise(resolve => child.once('close', resolve));
  children.push({child, stopped});
  const [ready] = await once(child, 'message', {signal:AbortSignal.timeout(8000)});
  assert.equal(ready.type, 'oj-ready');
  return {pid:child.pid, port:ready.port};
}

async function launch(project, port, wait) {
  const launcher = wait ? process.execPath : 'cmd.exe';
  const args = wait ? ['tools/probe-instance.js','--wait'] : ['/d','/s','/c','start.bat'];
  const options = {
    cwd:project, windowsHide:true, encoding:'buffer', timeout:25000,
    env:{...process.env, OJ_PORT:String(port), OJ_NO_BROWSER:'1'}
  };
  const finish = (status, stdout) => ({status, output:new TextDecoder('gbk').decode(stdout).trim()});
  try {
    const {stdout} = await run(launcher, args, options);
    return finish(0, stdout);
  } catch (error) {
    if (!Number.isInteger(error.code)) throw error;
    return finish(error.code, error.stdout);
  }
}

async function identity({port}) {
  const response = await fetch('http://127.0.0.1:' + port + '/api/instance', {signal:AbortSignal.timeout(4000)});
  assert.equal(response.status, 200);
  return response.json();
}

try {
  const one = makeProject('本项目'), another = makeProject('另一份项目');
  const [current, foreign] = await Promise.all([serve(one), serve(another)]);
  const [same, different] = await Promise.all([identity(current), identity(foreign)]);
  assert.notEqual(same.project_id, different.project_id);
  assert.equal(same.pid, current.pid);
  assert.equal(different.pid, foreign.pid);

  const already = await launch(one, current.port, false);
  assert.equal(already.status, 0, already.output);
  assert.match(already.output, /本项目 OJ 已经在运行/);
  const conflict = await launch(one, foreign.port, false);
  assert.equal(conflict.status, 1, conflict.output);
  assert.match(conflict.output, /其他项目或服务占用/);
  assert.doesNotMatch(conflict.output, /已经在运行|服务已就绪|正在启动/);
  assert.deepEqual(await identity(foreign), different);

  assert.equal((await launch(one, current.port, true)).status, 0);
  assert.equal((await launch(one, foreign.port, true)).status, 2);
  const invalid = await launch(one, 'invalid', false);
  assert.equal(invalid.status, 1, invalid.output);
  assert.match(invalid.output, /确认 OJ_PORT/);
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const {port} = reservation.address();
  await new Promise(resolve => reservation.close(resolve));
  const waiting = launch(one, port, true);
  try {
    await sleep(550);
    const ready = await serve(one, port);
    assert.equal(ready.port, port);
    assert.equal((await waiting).status, 0);
  } finally { await Promise.allSettled([waiting]); }
  console.log('  ✓ 启动校验项目身份        只复用本项目，等待就绪拒绝其他项目并能识别随后启动的本项目');
} finally {
  for (const {child} of children) if (child.exitCode === null && child.signalCode === null) child.kill();
  await Promise.allSettled(children.map(({stopped}) => stopped));
  const owned = fs.realpathSync(work);
  if (owned !== work || path.dirname(owned) !== temp || !path.basename(owned).startsWith('oj-launcher-')) {
    throw new Error('无法确认启动测试目录归属');
  }
  fs.rmSync(owned, {recursive:true, force:true, maxRetries:5, retryDelay:150});
}
