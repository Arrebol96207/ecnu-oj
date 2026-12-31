import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const source = path.resolve(import.meta.dirname,'..');
const tempRoot = fs.realpathSync(os.tmpdir());
const work = fs.mkdtempSync(path.join(tempRoot,'oj-settlement-compiler-'));
const processes = [];
const requests = [];
const suite = '本机结算回归';
const aId = 'zzroster-a', bId = 'zzroster-b', cId = 'zzroster-c';

function makeProject(name) {
  const project = path.join(work,name);
  const problems = path.join(project,'problems');
  fs.mkdirSync(problems,{recursive:true});
  fs.mkdirSync(path.join(project,'submissions'));
  fs.mkdirSync(path.join(project, 'public/js'), {recursive:true});
  for (const file of ['server.js','safe-remove.js','problem-schema.js','ai-match.js','scripts-manifest.json','problem-catalog.json','public/js/output-compare.js']) fs.copyFileSync(path.join(source,file),path.join(project,file));
  const writeProblem = (id,tests=[{name:'样例',input:'',output:'7\n',sample:true}]) => {
    fs.writeFileSync(path.join(problems,id+'.json'),JSON.stringify({
      id, title:id, set:suite, statement_md:'输出 7。', time_limit_ms:20000, tests
    }));
  };
  writeProblem(aId);
  writeProblem(bId);
  return {project,writeProblem};
}

async function serve(project,name, options={}) {
  const scratch = path.join(work,name);
  fs.mkdirSync(scratch);
  const child = fork(path.join(project,'server.js'),[],{
    cwd:project,execArgv:options.preload ? ['--require',options.preload] : [],
    env:{...process.env,OJ_HOST:'127.0.0.1',OJ_PORT:'0',TEMP:scratch,TMP:scratch,TMPDIR:scratch,...options.env},
    stdio:['ignore','ignore','inherit','ipc'],windowsHide:true
  });
  const stopped = new Promise(resolve=>child.once('close',resolve));
  processes.push({child,stopped});
  const [ready] = await once(child,'message',{signal:AbortSignal.timeout(10000)});
  assert.equal(ready.type,'oj-ready');
  return {base:'http://127.0.0.1:'+ready.port,scratch,stop:async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await stopped;
  }};
}

function post(judge,route,data) {
  const active = (async()=>{
    const response = await fetch(judge.base+route,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(55000)
    });
    return {status:response.status,data:await response.json()};
  })();
  requests.push(active.catch(()=>{}));
  return active;
}

async function mockProgress(judge, fields) {
  const response = await fetch(judge.base + '/api/mock/progress?' + new URLSearchParams(fields), {
    signal:AbortSignal.timeout(12000)
  });
  return {status:response.status, data:await response.json()};
}

async function until(check,message) {
  const deadline = performance.now()+10000;
  do {
    const value = check();
    if (value) return value;
    await delay(25);
  } while (performance.now()<deadline);
  throw new Error(message);
}

const sleepCode = ms => '#include <cstdio>\n#include <thread>\n#include <chrono>\n' +
  'int main(){std::this_thread::sleep_for(std::chrono::milliseconds('+ms+'));std::puts("7");}';
const summary = '/api/mock/summary';
const expectedIds = [aId,bId];

async function settlementTest() {
  const fixture = makeProject('settlement');
  const [a,b] = await Promise.all([serve(fixture.project,'settle-a'),serve(fixture.project,'settle-b')]);
  const pending = path.join(fixture.project,'submissions','_pending-judges');
  function registered() {
    if (!fs.existsSync(pending)) return null;
    for (const name of fs.readdirSync(pending)) {
      if (!name.endsWith('.json')) continue;
      try {
        const entry = JSON.parse(fs.readFileSync(path.join(pending,name),'utf8'));
        if (entry.id===aId) return entry;
      } catch (error) { if (error.code!=='ENOENT') throw error; }
    }
    return null;
  }
  const begin = () => ({set:suite,start:Date.now(),durMs:120000,problemIds:expectedIds});
  const initialCode = sleepCode(1300);
  const warm = await post(a,'/api/run/'+aId,{code:initialCode,input:''});
  assert.equal(warm.data.exit_code,0,JSON.stringify(warm));
  const quick = begin();
  const first = post(a,'/api/submit/'+aId,{code:initialCode});
  const timely = await until(registered,'第一个提交未完成共享登记');
  const closing = {...quick,end:timely.time};
  let settled = false;
  const closingInB = post(b,summary,closing).finally(()=>{settled=true;});
  await delay(200);
  assert.equal(settled,false,'另一实例还在判题时不应提前给出成绩');
  const [passed,score] = await Promise.all([first,closingInB]);
  assert.equal(passed.data.verdict,'AC');
  assert.equal(passed.data.recorded,true);
  assert.equal(score.status,200);
  assert.equal(score.data.end,closing.end);
  assert.deepEqual(score.data.rows.map(row=>[row.id,row.attempts,row.ac]),[[aId,1,true],[bId,0,false]]);
  console.log('  ✓ 跨实例等待截止前提交     原截止时间下，另一实例完成后计入成绩');

  fixture.writeProblem(cId);
  const grown = await post(b,summary,closing);
  assert.equal(grown.status,200);
  assert.deepEqual(grown.data.rows.map(row=>row.id),expectedIds,'开考后新增题不得进入成绩单');
  fixture.writeProblem(bId,[]);
  const broken = await post(b,summary,closing);
  assert.equal(broken.status,409);
  assert.match(broken.data.error,new RegExp(bId));
  const legacy = await post(b,summary,{...closing,problemIds:undefined});
  assert.equal(legacy.status,409);
  assert.match(legacy.data.error,new RegExp(bId));
  fixture.writeProblem(bId);
  const repaired = await post(a,summary,closing);
  assert.deepEqual(repaired,score);
  assert.equal((await post(b,summary,{...closing,problemIds:[aId,aId]})).status,400);
  console.log('  ✓ 模考清单固定并可重试     坏题报出题号，修复后完整还原原分母和截止时间');

  await delay(15);
  const captured = begin();
  const slow = post(a,'/api/submit/'+aId,{code:sleepCode(17200)});
  const job = await until(registered,'第二个提交未完成共享登记');
  const earlyCutoff = {...captured,end:job.time-1,start:Math.min(captured.start,job.time-1)};
  const afterCutoff = await post(b,summary,earlyCutoff);
  assert.equal(afterCutoff.status,200);
  assert.equal(afterCutoff.data.rows[0].attempts,0);
  const finalCutoff = {...captured,end:job.time};
  const timedOut = await post(b,summary,finalCutoff);
  assert.equal(timedOut.status,409,JSON.stringify(timedOut));
  assert.match(timedOut.data.error,/待确认/);
  assert.equal((await slow).data.recorded,true);
  const retried = await post(b,summary,finalCutoff);
  assert.equal(retried.status,200);
  assert.equal(retried.data.end,finalCutoff.end);
  assert.equal(retried.data.rows[0].attempts,1);
  assert.equal(retried.data.rows[0].ac,true);
  console.log('  ✓ 模考等待超时可重试       截止后提交即时排除，待确认提交结算失败后按原截止时间重试');
}


const startRoute = '/api/mock/start';
const sampleCode = {code:'#include <cstdio>\nint main(){std::puts("7");}'};
const begin = (judge, set = suite) => post(judge, startRoute, {set,durMs:120000});
const settle = (judge, sessionId, end = Date.now()) => post(judge, summary, {sessionId,end});
const sessionDir = project => path.join(project, 'submissions', '_mock-sessions');

async function openSession(judge, set) {
  const opened = await begin(judge, set);
  assert.equal(opened.status,200,JSON.stringify(opened));
  assert.match(opened.data.sessionId,/^[a-f0-9-]{36}$/);
  return opened.data;
}

function findPending(project, sessionId) {
  const folder = path.join(project,'submissions','_pending-judges');
  if (!fs.existsSync(folder)) return null;
  for (const name of fs.readdirSync(folder)) {
    if (!name.endsWith('.json')) continue;
    const file = path.join(folder,name);
    try {
      const entry = JSON.parse(fs.readFileSync(file,'utf8'));
      if (entry.sessionId === sessionId) return {file,entry};
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return null;
}

async function scopedSettlementTest() {
  const {project} = makeProject('scoped');
  const [a,b] = await Promise.all([serve(project,'scoped-a'),serve(project,'scoped-b')]);
  const slowCode = sleepCode(1300);
  // 这里验证等待正在运行的提交，不让冷预编译耗尽交卷的 15 秒等待上限。
  const warm = await post(a,'/api/run/'+aId,{code:slowCode,input:''});
  assert.equal(warm.data.ok,true,JSON.stringify(warm));
  assert.equal(warm.data.exit_code,0,JSON.stringify(warm));
  const [one,two] = await Promise.all([openSession(a),openSession(b)]);
  assert.notEqual(one.sessionId,two.sessionId);
  assert.equal((await post(b,'/api/submit/'+bId,sampleCode)).data.recorded,true);
  const scopedCode = sessionId => ({...sampleCode,sessionId});
  assert.equal((await post(b,'/api/submit/'+cId,scopedCode(one.sessionId))).status,409);
  const other = await post(b,'/api/submit/'+aId,scopedCode(two.sessionId));
  assert.equal(other.data.verdict,'AC');
  assert.equal(other.data.recorded,true);

  const firstProgress = await mockProgress(b, {sessionId:one.sessionId});
  const otherProgress = await mockProgress(a, {sessionId:two.sessionId});
  assert.equal(firstProgress.status,200);
  assert.equal(otherProgress.status,200);
  assert.equal(firstProgress.data.closed,false);
  assert.equal(otherProgress.data.closed,false);
  const attempts = progress => progress.data.rows.map(row=>[row.id,row.attempts,row.ac]);
  assert.deepEqual(attempts(firstProgress), [[aId,0,false],[bId,0,false]]);
  assert.deepEqual(attempts(otherProgress), [[aId,1,true],[bId,0,false]]);
  assert.equal(firstProgress.data.sessionId, one.sessionId);
  assert.equal(firstProgress.data.total, 2);
  const onDisk = JSON.parse(fs.readFileSync(path.join(sessionDir(project),one.sessionId+'.json'),'utf8'));
  assert.equal(onDisk.end, undefined, '进度接口应保持模考可提交');
  assert.equal((await mockProgress(a, {sessionId:'incorrect'})).status, 400);
  const legacyProgress = await mockProgress(a, {set:suite,start:Math.min(one.start,two.start),durMs:120000});
  assert.equal(legacyProgress.status, 200);
  assert.deepEqual(attempts(legacyProgress), [[aId,0,false],[bId,1,true]]);

  // 交卷在另一实例，只有带本场编号的待判提交和结果可以计入成绩。
  const own = post(a,'/api/submit/'+aId,{code:slowCode,sessionId:one.sessionId});
  const pending = await until(()=>findPending(project,one.sessionId),'带场次编号的提交未登记');
  const cutoff = pending.entry.time;
  const requestedAt = performance.now();
  const firstReply = await settle(b,one.sessionId,cutoff);
  // 系统很忙时也允许走真实的等待超时分支，但必须保留已固定的截止时间。
  if (firstReply.status === 409) {
    assert.ok(performance.now()-requestedAt >= 14500,'超时前应等待正在判题的提交');
    assert.match(firstReply.data.error,/待确认/);
    assert.equal(firstReply.data.end,cutoff);
  }
  assert.equal((await own).data.recorded,true);
  const brief = async id => {
    const response = await fetch(b.base + '/api/history/' + id + '?brief=1', {signal:AbortSignal.timeout(12000)});
    assert.equal(response.status,200);
    return response.json();
  };
  const scopedHistory = await brief(aId);
  assert.deepEqual(scopedHistory.map(row => row.sessionId).sort(), [one.sessionId,two.sessionId].sort());
  const practiceHistory = await brief(bId);
  assert.equal(practiceHistory.length,1);
  assert.equal(practiceHistory[0].sessionId,undefined);
  const firstScore = firstReply.status === 409 ? await settle(b,one.sessionId) : firstReply;
  assert.equal(firstScore.status,200,JSON.stringify(firstScore));
  assert.equal(firstScore.data.sessionId,one.sessionId);
  assert.equal(firstScore.data.end,cutoff);
  assert.deepEqual(firstScore.data.rows.map(row=>[row.id,row.attempts,row.ac]),[[aId,1,true],[bId,0,false]]);
  assert.equal(firstScore.data.rows[0].acAt,cutoff-one.start);
  const otherScore = await settle(a,two.sessionId);
  assert.equal(otherScore.status,200,JSON.stringify(otherScore));
  assert.deepEqual(otherScore.data.rows.map(row=>[row.id,row.attempts,row.ac]),[[aId,1,true],[bId,0,false]]);
  assert.equal((await post(b,'/api/submit/'+aId,scopedCode(one.sessionId))).status,409);
  assert.deepEqual(await settle(a,one.sessionId,Date.now()),firstScore,'两实例共用固定截止时间');

  const legacy = await post(a,summary,{set:suite,start:Math.min(one.start,two.start),end:Date.now(),durMs:120000});
  assert.equal(legacy.status,200);
  assert.deepEqual(legacy.data.rows.map(row=>[row.id,row.attempts]),[[aId,0],[bId,1]],'旧场次不会收到带编号的提交');

  for (let i = 0; i < 50; i++) {
    const stored = await post(b,'/api/submit/'+aId,sampleCode);
    assert.equal(stored.data.recorded,true,JSON.stringify(stored));
  }
  assert.deepEqual(await settle(b,one.sessionId),firstScore);
  assert.deepEqual(await mockProgress(b, {sessionId:one.sessionId}), {...firstScore, data:{...firstScore.data, closed:true}},
    '交卷后的进度标记为已截止，保留原截止时间和已移出源码历史的提交');
  console.log('  ✓ 模考实时进度           各实例按场次读取，只读接口不关闭场次，历史归档和已定截止时间仍有效');
  assert.deepEqual(await settle(b,two.sessionId),otherScore);
  console.log('  ✓ 模考按场次隔离提交     普通练习与同套并行场次各自计分，跨实例判题和超出 50 条归档仍准确');
}

async function preflightTest() {
  const {project} = makeProject('preflight');
  const official = ['2023-1','2023-2','2023-3'];
  const catalog = path.join(project,'problems');
  for (const id of official) {
    fs.copyFileSync(path.join(source,'problems',id+'.json'),path.join(catalog,id+'.json'));
  }
  const judge = await serve(project,'preflight-scratch');
  const target = path.join(catalog,'2023-2.json');
  const original = fs.readFileSync(target);
  for (const invalid of [
    JSON.stringify({...JSON.parse(original),tests:[]}), '{', null,
    JSON.stringify({...JSON.parse(original),set:'2024'})
  ]) {
    if (invalid === null) fs.unlinkSync(target);
    else fs.writeFileSync(target,invalid);
    const list = await (await fetch(judge.base+'/api/problems',{signal:AbortSignal.timeout(5000)})).json();
    assert.deepEqual(list.mock_sets.find(set=>set.set==='2023'),{set:'2023',total:3});
    const rejected = await begin(judge,'2023');
    assert.equal(rejected.status,409,JSON.stringify(rejected));
    assert.match(rejected.data.error,/2023-2/);
    assert.equal(fs.existsSync(sessionDir(project)),false,'坏题不能创建缩水场次');
  }
  fs.writeFileSync(target,original);
  const restored = await openSession(judge,'2023');
  assert.deepEqual(restored.problemIds,official);
  assert.equal((await settle(judge,restored.sessionId)).data.total,3);
  console.log('  ✓ 开考校验正式套卷       缺测试、坏 JSON、缺题文件或套卷归属变化均指出题号，修复后恢复 3 道');
}

async function recoverHistoryTest() {
  const {project} = makeProject('recovery');
  const target = path.join(project,'submissions',aId+'.json');
  const blocked = path.join(work,'blocked-history');
  const preload = path.join(work,'reject-history-write.cjs');
  const prior = [{submission_id:'prior-wa',time:Date.now()-60000,verdict:'WA',code:'int main(){}'}];
  const priorBytes = JSON.stringify(prior);
  fs.writeFileSync(target,priorBytes);
  fs.writeFileSync(blocked,'blocked');
  fs.writeFileSync(preload,[
    "const fs = require('node:fs');",
    'const rename = fs.renameSync;',
    'fs.renameSync = (from, to) => {',
    '  if (to === process.env.OJ_PROBE_HISTORY && fs.existsSync(process.env.OJ_PROBE_BLOCKED)) {',
    "    throw Object.assign(new Error('测试锁定提交记录'), {code:'EBUSY'});",
    '  }',
    '  return rename(from, to);',
    '};'
  ].join('\n'));

  const options = {preload,env:{OJ_PROBE_HISTORY:target,OJ_PROBE_BLOCKED:blocked}};
  const [a,b] = await Promise.all([serve(project,'recovery-a',options),serve(project,'recovery-b',options)]);
  const session = await openSession(a);
  const result = await post(a,'/api/submit/'+aId,{...sampleCode,sessionId:session.sessionId});
  assert.deepEqual([result.data.verdict,result.data.saved,result.data.recorded,result.data.mockPending],['AC',false,false,true]);
  const {file,entry} = findPending(project,session.sessionId);
  assert.equal(entry.record.verdict,'AC');
  const checkpoint = fs.readFileSync(file);

  await a.stop();
  const end = entry.time;
  const waiting = await settle(b,session.sessionId,end);
  assert.equal(waiting.status,409);
  assert.equal(waiting.data.end,end);
  assert.equal(waiting.data.sessionId,session.sessionId);
  assert.match(waiting.data.error,new RegExp(aId+'.*尚未入档'));
  assert.equal(waiting.data.rows,undefined);
  assert.equal(fs.readFileSync(target,'utf8'),priorBytes);
  assert.deepEqual(fs.readFileSync(file),checkpoint);
  fs.unlinkSync(blocked);

  const restarted = await serve(project,'recovery-restarted',options);
  const [recovered,retried] = await Promise.all([settle(b,session.sessionId),settle(restarted,session.sessionId)]);
  assert.equal(recovered.status,200,JSON.stringify(recovered));
  assert.deepEqual(retried,recovered);
  assert.equal(recovered.data.end,end);
  assert.deepEqual(recovered.data.rows.map(row=>[row.attempts,row.ac]),[[1,true],[0,false]]);
  assert.equal(recovered.data.rows[0].acAt,end-session.start);
  assert.equal(fs.existsSync(file),false);

  // 模拟已落盘后、删除待补记文件前退出时遗留的完整凭据。
  fs.writeFileSync(file,checkpoint);
  assert.deepEqual(await settle(b,session.sessionId),recovered);
  const persisted = JSON.parse(fs.readFileSync(target,'utf8'));
  assert.deepEqual(persisted.slice(1),prior);
  assert.equal(persisted[0].submission_id,entry.record.submission_id);
  assert.equal(persisted[0].time,end);
  assert.equal(persisted[0].code,sampleCode.code);
  assert.equal(persisted[0].total_attempts,2);
  assert.equal(fs.existsSync(file),false);
  console.log('  ✓ 模考写入失败可补记     原判题进程退出后仍可恢复，阻塞时保留截止，跨实例重试只入档一次');
}

async function compilerTest() {
  const {project} = makeProject('compiler');
  const marker = path.join(work,'pch-invocations.txt');
  const preload = path.join(work,'pause-pch.cjs');
  fs.writeFileSync(preload,[
    "const fs = require('node:fs');",
    "const cp = require('node:child_process');",
    'const spawn = cp.spawn;',
    'cp.spawn = (name, args, options) => {',
    "  if (name !== 'g++' || !args.includes('c++-header')) return spawn(name,args,options);",
    "  fs.appendFileSync(process.env.OJ_PROBE_PCH, 'started\\n');",
    "  fs.writeFileSync(args[args.indexOf('-o')+1], 'partial');",
    "  return spawn(process.execPath, ['-e','setTimeout(() => process.exit(1), 60000)'], options);",
    '};'
  ].join('\n'));
  const judge = await serve(project,'compiler-scratch',{preload,env:{OJ_PROBE_PCH:marker}});
  const pchDir = path.join(judge.scratch,'ecnu-oj-judge');
  const plain = await post(judge, '/api/run/'+aId, sampleCode);
  assert.equal(plain.data.exit_code,0);
  assert.equal(fs.existsSync(marker), false, '只用 cstdio 的程序无需等待万能头构建');
  const missing = await post(judge, '/api/run/'+aId, {code:'int main(){std::cout << 7;}'});
  assert.equal(missing.data.ok, false);
  assert.match(missing.data.ce, /cout/);
  assert.equal(fs.existsSync(marker), false);
  const sample = n => ({code:'#include <bits/stdc++.h>\nint main(){std::puts("'+n+'");}',input:''});
  const began = performance.now();
  const first = post(judge,'/api/run/'+aId,sample(7));
  await until(()=>fs.existsSync(marker),'预编译测试没有启动');
  await until(()=>fs.readdirSync(pchDir).some(name=>name.startsWith('pch.hpp.gch')),'预编译临时文件未出现');
  assert.equal(fs.existsSync(path.join(pchDir,'pch.hpp.gch')),false,'半成品不应作为公共预编译文件发布');
  const second = post(judge,'/api/run/'+bId,sample(8));
  const [one,two] = await Promise.all([first,second]);
  const elapsed = performance.now()-began;
  for (const [result,output] of [[one,'7'],[two,'8']]) {
    assert.equal(result.status,200);
    assert.equal(result.data.ok,true,JSON.stringify(result));
    assert.equal(result.data.exit_code,0);
    assert.equal(result.data.out.trim(),output);
  }
  // 模拟预编译进程 60 秒后才自然失败；仍须在 30 秒编译超时后回退，给繁忙机器留出清理与重跑余量。
  assert.ok(elapsed >= 29000 && elapsed < 59000,'等待与回退用时 '+Math.round(elapsed)+'ms');
  assert.equal(fs.readFileSync(marker,'utf8').trim().split('\n').length,1,'排队的自测不应立刻再次尝试预编译');
  assert.equal(fs.readdirSync(pchDir).some(name=>name.startsWith('pch.hpp.gch')),false);
  console.log('  ✓ 预编译超时回退           两个自测用普通编译完成，失败的预编译文件已清理');
}

try {
  const outcomes = await Promise.allSettled([
    (async () => {
      await preflightTest();
      await scopedSettlementTest();
      await recoverHistoryTest();
      await settlementTest();
    })(),
    compilerTest()
  ]);
  for (const result of outcomes) if (result.status==='rejected') {
    process.exitCode = 1;
    console.error(result.reason);
  }
} finally {
  for (const {child} of processes) if (child.exitCode===null && child.signalCode===null) child.kill();
  await Promise.allSettled([...processes.map(record=>record.stopped),...requests]);
  const owned = fs.realpathSync(work);
  if (owned!==work || path.dirname(owned)!==tempRoot || !path.basename(owned).startsWith('oj-settlement-compiler-')) {
    throw new Error('无法确认结算与编译回归的临时目录');
  }
  fs.rmSync(owned,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
