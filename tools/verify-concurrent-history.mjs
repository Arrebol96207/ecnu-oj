import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const source = path.resolve(import.meta.dirname, '..');
const temp = fs.realpathSync(os.tmpdir());
const work = fs.mkdtempSync(path.join(temp, 'oj-concurrent-history-'));
const project = path.join(work, 'project');
const submissions = path.join(project, 'submissions');
const id = 'zzsharedhistory';
const history = path.join(submissions, id + '.json');
const totals = path.join(submissions, '_totals.json');
const events = path.join(submissions, '_mock-events', id + '.json');
const entered = path.join(work, 'entered');
const release = path.join(work, 'release');
const children = [];
const inFlight = [];
const start = Date.now() - 10000;
const set = '双实例提交回归';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data));
const code = tag => '#include <cstdio>\nint main() { std::puts("7"); }\n// ' + tag;
const submit = '/api/submit/' + id;

async function startJudge(name, preloaded = false) {
  const scratch = path.join(work, name);
  fs.mkdirSync(scratch, {recursive:true});
  const child = fork(path.join(project, 'server.js'), [], {
    cwd:project, execArgv:preloaded ? ['--require', path.join(work, 'pause-write.cjs')] : [],
    env:{...process.env, TEMP:scratch, TMP:scratch, TMPDIR:scratch, OJ_PORT:'0', OJ_HOST:'127.0.0.1',
      PROBE_HISTORY:history, PROBE_ENTERED:entered, PROBE_RELEASE:release},
    stdio:['ignore', 'ignore', 'inherit', 'ipc'], windowsHide:true
  });
  const done = new Promise(resolve => child.once('close', resolve));
  children.push({child, done});
  const [ready] = await once(child, 'message', { signal:AbortSignal.timeout(10000) });
  assert.equal(ready.type, 'oj-ready');
  return { child, done, base:'http://127.0.0.1:' + ready.port };
}

async function request(judge, route, data) {
  const response = await fetch(judge.base + route, {
    signal:AbortSignal.timeout(45000),
    ...(data && {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)})
  });
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  return result;
}

function submitAsync(judge, tag) {
  const pending = request(judge, submit, {code:code(tag)});
  inFlight.push(pending.catch(() => {}));
  return pending;
}

async function waitForWriter() {
  const deadline = performance.now() + 20000;
  while (!fs.existsSync(entered)) {
    if (performance.now() >= deadline) throw new Error('首个提交未到达记录写入阶段');
    await sleep(20);
  }
}

try {
  fs.mkdirSync(path.join(project, 'problems'), {recursive:true});
  fs.mkdirSync(submissions);
  fs.mkdirSync(path.join(project, 'public/js'), {recursive:true});
  for (const file of ['server.js','safe-remove.js','problem-schema.js','ai-match.js','scripts-manifest.json','problem-catalog.json','public/js/output-compare.js']) fs.copyFileSync(path.join(source, file), path.join(project, file));
  write(path.join(project, 'problems', id + '.json'), {
    id, title:set, set, time_limit_ms:5000, statement_md:'输出 7。',
    tests:[{name:'样例', sample:true, input:'', output:'7\n'}]
  });
  const legacy = Array.from({length:50}, (_, i) => ({
    submission_id:'old-' + (50 - i), verdict:'WA', time:start + 50 - i, code:'int main(){}'
  }));
  write(history, legacy);
  write(totals, {[id]:{n:50, ac:false}});

  // 只在自检进程中暂停首个 JSON 替换，精确放大两个服务的写入交错。
  fs.writeFileSync(path.join(work, 'pause-write.cjs'), [
    "const fs = require('node:fs');",
    'const rename = fs.renameSync;',
    'const timer = new Int32Array(new SharedArrayBuffer(4));',
    'fs.renameSync = (from, to) => {',
    '  if (to === process.env.PROBE_HISTORY && !fs.existsSync(process.env.PROBE_RELEASE)) {',
    "    fs.writeFileSync(process.env.PROBE_ENTERED, 'ready');",
    '    const until = Date.now() + 10000;',
    '    while (!fs.existsSync(process.env.PROBE_RELEASE) && Date.now() < until) Atomics.wait(timer, 0, 0, 20);',
    "    if (!fs.existsSync(process.env.PROBE_RELEASE)) throw new Error('等待测试释放写入超时');",
    '  }',
    '  return rename(from, to);',
    '};'
  ].join('\n'));

  const [a, b] = await Promise.all([startJudge('judge-a', true), startJudge('judge-b')]);
  const warm = (judge, tag) => request(judge, '/api/run/' + id, {code:code(tag),input:''});
  const warmups = await Promise.all([warm(a, 'first'), warm(b, 'second')]);
  assert.ok(warmups.every(result => result.ok));

  const first = submitAsync(a, 'first');
  await waitForWriter();
  const second = submitAsync(b, 'second');
  // 另一个判题过程已预热。给它机会完成，再让首个写入继续。
  await Promise.race([second, sleep(1700)]);
  fs.writeFileSync(release, 'continue');
  const completed = await Promise.all([first, second]);
  assert.ok(completed.every(result => result.verdict === 'AC' && result.recorded && result.saved));
  assert.deepEqual(read(history).slice(0, 2).map(rec => rec.code), [code('second'), code('first')]);
  assert.deepEqual(read(history).slice(0, 2).map(rec => rec.total_attempts), [52, 51]);
  assert.deepEqual(read(history).slice(2), legacy.slice(0, 48));
  assert.deepEqual(read(totals)[id], {n:52,ac:true});
  assert.deepEqual(read(events).map(row => row.attempt).sort((a,b) => a-b), [1,2]);
  const scored = await request(b, '/api/mock/summary', {set,start,end:Date.now(),durMs:120000});
  assert.equal(scored.rows[0].attempts, 52);
  console.log('  ✓ 双实例提交不丢记录      两次已保存、累计增加两次，原提交和模考归档一致');

  // 杀掉一个停在记录替换前的自检实例。另一个实例应能继续，预写归档不应多计一次。
  fs.unlinkSync(entered);
  fs.unlinkSync(release);
  const interrupted = submitAsync(a, 'first');
  await waitForWriter();
  const pendingDir = path.join(submissions, '_pending-judges');
  let interruptedToken = null;
  for (const name of fs.readdirSync(pendingDir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const entry = read(path.join(pendingDir, name));
      if (entry.id === id && entry.record?.code === code('first')) {
        interruptedToken = name.slice(0, -5);
        break;
      }
    } catch {}
  }
  assert.ok(interruptedToken, '中断写入前应保留完整待补记记录');
  a.child.kill('SIGKILL');
  await a.done;
  await assert.rejects(interrupted);
  const retry = await request(b, submit, {code:code('second')});
  assert.equal(retry.recorded, true);
  assert.deepEqual(read(totals)[id], {n:53,ac:true});
  assert.equal(read(history)[0].total_attempts, 53);
  const afterRetry = await request(b, '/api/mock/summary', {set,start,end:Date.now(),durMs:120000});
  assert.equal(afterRetry.rows[0].attempts, 53);
  console.log('  ✓ 中断写入后可继续提交     另一实例可继续，累计和模考只计已落盘的提交');

  const recovered = await request(b, '/api/submissions/recover', { id, submissionId: interruptedToken });
  assert.deepEqual(recovered, { ok: true, recovered: true, saved: true });
  assert.equal(read(totals)[id].n, 54);
  const recoveredHistory = read(history);
  assert.equal(recoveredHistory.filter(row => row.submission_id === interruptedToken).length, 1);
  assert.equal(recoveredHistory.find(row => row.submission_id === interruptedToken).code, code('first'));
  assert.equal(fs.existsSync(path.join(pendingDir, interruptedToken + '.json')), false);
  const repeated = await request(b, '/api/submissions/recover', { id, submissionId: interruptedToken });
  assert.deepEqual(repeated, { ok: true, recovered: false, saved: true });
  assert.equal(read(totals)[id].n, 54);
  assert.equal(read(history).length, recoveredHistory.length);
  console.log('  ✓ 跨实例恢复中断提交       被强杀实例的完整结果补记一次，重复恢复不重复累计');
} finally {
  fs.writeFileSync(release, 'cleanup');
  for (const {child} of children) if (child.exitCode === null && child.signalCode === null) child.kill();
  await Promise.allSettled([...children.map(({done}) => done), ...inFlight]);
  const owned = fs.realpathSync(work);
  if (owned !== work || path.dirname(owned) !== temp || !path.basename(owned).startsWith('oj-concurrent-history-')) {
    throw new Error('无法确认并发记录测试目录归属');
  }
  fs.rmSync(owned, {recursive:true, force:true, maxRetries:5, retryDelay:150});
}
