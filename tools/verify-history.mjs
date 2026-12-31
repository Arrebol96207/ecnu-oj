import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { fork, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const tmpId = 'zz-selfcheck-history';
const set = '自检套卷';
const dir = path.resolve(import.meta.dirname, '..');
const scratchRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-history-verify-'));
const problemsDir = path.join(scratchRoot, 'problems');
const dataDir = path.join(scratchRoot, 'data');
const judgeScratch = path.join(scratchRoot, 'judge');
fs.mkdirSync(problemsDir, { recursive: true });
fs.mkdirSync(path.join(dataDir, 'submissions'), { recursive: true });
fs.mkdirSync(judgeScratch, { recursive: true });
fs.copyFileSync(path.join(dir, 'problems', '2020a1.json'), path.join(problemsDir, '2020a1.json'));
const profileFile = path.join(problemsDir, tmpId + '.json');
const recordsFile = path.join(dataDir, 'submissions', tmpId + '.json');
const totalsFile = path.join(dataDir, 'submissions', '_totals.json');
const eventsFile = path.join(dataDir, 'submissions', '_mock-events', tmpId + '.json');
const problem = JSON.parse(fs.readFileSync(path.join(dir, 'problems', '2020a1.json'), 'utf8'));
const probe = {
  ...problem, id:tmpId, title:'提交记录回归', set, time_limit_ms:5000,
  tests:[{name:'test-1',input:'',output:'7\n',sample:true}]
};

const jsonHeaders = {'Content-Type':'application/json'};
const history = '/api/history/' + tmpId;
const child = fork(path.join(dir, 'server.js'), [], {
  cwd: dir,
  env: { ...process.env, OJ_HOST: '127.0.0.1', OJ_PORT: '0', OJ_DATA_DIR: dataDir, OJ_PROBLEMS_DIR: problemsDir, OJ_JUDGE_TMP: judgeScratch, TEMP: judgeScratch, TMP: judgeScratch, TMPDIR: judgeScratch, OJ_NO_BROWSER: '1' },
  stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true
});
let base = '';
function stopChild(proc = child) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
  if (process.platform === 'win32') {
    const result = spawnSync('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 });
    if (result.status === 0) return;
  }
  try { proc.kill(); } catch {}
}
async function request(url, options={}, status=200) {
  const r = await fetch(base+url, {signal:AbortSignal.timeout(120000), ...options});
  const body = await r.json();
  assert.equal(r.status,status, url + ': ' + (body.error || ''));
  return body;
}

const post = (url, value, status=200) =>
  request(url, {method:'POST', headers:jsonHeaders, body:JSON.stringify(value)}, status);
const code = '#include <cstdio>\n/* 很长的代码注释 ' + 'x'.repeat(21000) + ' */\nint main(){std::puts("7");}\n';
const start = Date.now() - 10000;
const deadline = start + 5000;
const old = {
  verdict:'WA', time:start + 1000, code:'int main(){return 1;}',
  fail:{name:'test-1',status:'WA',input:'',expected:'7',got:'8'}
};
const late = {verdict:'AC', time:deadline + 100, code:'int main(){}'};
const beforeStart = {verdict:'AC', time:start - 100, code:'int main(){return 0;}'};
const summaryBody = {set,start,durMs:deadline-start,end:Date.now()};

if ([profileFile, recordsFile, eventsFile].some(file => fs.existsSync(file))) throw new Error('已有同名自检文件');
try {
  const [ready] = await once(child, 'message', { signal: AbortSignal.timeout(15000) });
  assert.equal(ready?.type, 'oj-ready');
  assert.ok(Number.isInteger(ready.port) && ready.port > 0 && ready.port <= 65535);
  base = 'http://127.0.0.1:' + ready.port;
  const originalCount = (await request('/api/stats')).total_problems;
  const badFields = [
    ['tags', { name: '模拟' }],
    ['tags', ['模拟', 1]],
    ['id', 'different-problem'],
    ['title', 42],
    ['set', []],
    ['statement_md', {}],
    ['difficulty', 'unknown'],
    ['tests', [{...probe.tests[0], sample:'true'}]]
  ];
  for (const [field, value] of badFields) {
    fs.writeFileSync(profileFile, JSON.stringify({ ...probe, [field]: value }));
    const list = await request('/api/problems');
    const item = list.broken.find(row => row.id === tmpId);
    const detail = field === 'tests' ? 'sample' : field;
    assert.ok(item?.detail.includes(detail), field + ' 校验失败后应指出字段');
    assert.equal(list.problems.length, originalCount);
    assert.ok(!list.problems.some(row => row.id === tmpId));
    assert.equal((await request('/api/stats')).total_problems, originalCount);
    assert.ok((await request('/api/problem/' + tmpId, {}, 404)).error.includes(detail));
  }
  fs.writeFileSync(profileFile, JSON.stringify(probe));
  assert.equal((await request('/api/problem/' + tmpId)).id, tmpId);
  assert.equal((await request('/api/stats')).total_problems, originalCount + 1);
  console.log('  ✓ 题库字段校验           类型或题号错误只隐藏单题，字段修复后题库与统计恢复');
  fs.writeFileSync(recordsFile, JSON.stringify([late, old, beforeStart]), {flag:'wx'});
  const original = (await request(history+'?brief=1')).find(row=>row.time===old.time);
  assert.match(original.submission_id, /^legacy-/);
  assert.equal(original.code, undefined);
  assert.equal((await post('/api/mock/summary', summaryBody)).rows[0].attempts, 1);

  // 前一个提交改动列表下标，原提交编号须仍能定位同一份源码和失败详情。
  const result = await post('/api/submit/'+tmpId, {code});
  assert.equal(result.verdict,'AC');
  assert.equal(result.saved,true);
  assert.equal(result.recorded,true);
  const [latest] = await request(history+'?brief=1');
  assert.equal((await request('/api/problems')).status[tmpId].last_practice_ac, latest.time);
  assert.notEqual(latest.submission_id,original.submission_id);
  assert.equal((await request(history+'?submission_id='+latest.submission_id)).code, code);
  const restored = await request(history+'?submission_id='+original.submission_id);
  assert.equal(restored.code,old.code);
  assert.deepEqual(restored.fail,old.fail);
  await request(history+'?submission_id=expired',{},404);
  console.log('  ✓ 提交历史               旧记录编号稳定，源码完整，过期编号返回 404');

  // 用浏览器同一个结算接口验证时间窗和损坏记录。
  const mock = await post('/api/mock/summary', {...summaryBody,end:Date.now()});
  assert.equal(mock.end,deadline);
  assert.equal(mock.rows[0].attempts,1);
  assert.equal(mock.rows[0].ac,false);
  assert.equal(mock.rows[0].fail_submission_id,original.submission_id);
  assert.equal((await post('/api/mock/summary',{set,start,durMs:10000,end:old.time})).rows[0].attempts,1);

  const rawRecords = fs.readFileSync(recordsFile,'utf8');
  fs.writeFileSync(recordsFile,rawRecords.replace('[','[\n null,'));
  const damaged = fs.readFileSync(recordsFile);
  assert.ok((await request('/api/problems')).broken_subs.includes(tmpId));
  assert.equal((await request('/api/problem/'+tmpId)).history_broken,true);
  assert.equal((await request(history+'?brief=1')).length,4);
  assert.ok((await request('/api/stats')).total_subs >= 4);
  await post('/api/mock/summary',summaryBody,409);
  const notSaved = await post('/api/submit/'+tmpId,{code});
  assert.equal(notSaved.verdict,'AC');
  assert.equal(notSaved.saved,false);
  assert.equal(notSaved.recorded,false);
  assert.deepEqual(fs.readFileSync(recordsFile),damaged);
  console.log('  ✓ 模考结算与坏记录隔离     截止时间生效，坏记录保留原件并暂停结算');

  fs.writeFileSync(recordsFile, rawRecords);
  const liveStart = Date.now();
  const queuedSource = '#include <cstdio>\n#include <chrono>\n#include <thread>\n' +
    'int main(){std::this_thread::sleep_for(std::chrono::milliseconds(800));std::puts("7");}\n';
  let submitted = false;
  const judging = post('/api/submit/'+tmpId, {code:queuedSource}).then(result => {
    submitted = true;
    return result;
  });
  for (let i = 0; i < 100 && !submitted; i++) {
    const compiling = fs.readdirSync(judgeScratch).some(file => {
      if (!file.endsWith('.cpp')) return false;
      try { return fs.readFileSync(path.join(judgeScratch,file),'utf8') === queuedSource; } catch { return false; }
    });
    if (compiling) break;
    await delay(80);
  }
  const scored = await post('/api/mock/summary',{set,start:liveStart,durMs:60000,end:Date.now()});
  assert.equal((await judging).verdict,'AC');
  assert.equal(scored.rows[0].attempts,1);
  assert.equal(scored.rows[0].ac,true);
  console.log('  ✓ 模考等待入队提交       及时提交的 AC 在判题完成后计入成绩');

  const examStart = Date.now() - 60000;
  const exam = {set, start:examStart, durMs:120000, end:examStart + 50000};
  const fifty = Array.from({length:50}, (_, i) => {
    const n = 50 - i;
    return {submission_id:'archive-probe-' + n, time:examStart + n*1000,
      verdict:n === 2 ? 'AC' : 'WA', code:old.code, ...(n !== 2 && {fail:old.fail})};
  });
  const writeProbeTotal = n => {
    const totals = JSON.parse(fs.readFileSync(totalsFile, 'utf8'));
    totals[tmpId] = { n, ac:true };
    fs.writeFileSync(totalsFile, JSON.stringify(totals));
  };
  fs.writeFileSync(recordsFile, JSON.stringify(fifty));
  writeProbeTotal(55);
  const gap = await post('/api/mock/summary', exam, 409);
  assert.match(gap.error, /升级前/);
  const afterGap = await post('/api/mock/summary', {...exam, start:examStart + 1500});
  assert.equal(afterGap.rows[0].attempts, 49);
  writeProbeTotal(50);
  assert.equal((await post('/api/mock/summary', exam)).rows[0].attempts, 50);
  console.log('  ✓ 模考旧记录兼容         可计分的旧场次仍可结算，升级前已缺失的提交给出明确提示');

  fs.mkdirSync(path.dirname(eventsFile), {recursive:true});
  fs.writeFileSync(eventsFile, '[null]', {flag:'wx'});
  const beforeOverflow = fs.readFileSync(recordsFile);
  const archiveFailure = await post('/api/submit/' + tmpId, {code});
  assert.equal(archiveFailure.saved, false);
  assert.deepEqual(fs.readFileSync(recordsFile), beforeOverflow);
  const firstEvent = {attempt:1, time:fifty.at(-1).time, verdict:'WA'};
  fs.writeFileSync(eventsFile, JSON.stringify([firstEvent]));
  assert.equal((await post('/api/mock/summary', exam)).rows[0].attempts, 50);
  console.log('  ✓ 计分归档失败保护       归档失败可重试，原提交文件保持完整，预写事件不会重复计分');

  for (let i = 0; i < 2; i++) {
    const saved = await post('/api/submit/' + tmpId, {code});
    assert.equal(saved.recorded, true);
    assert.equal(saved.verdict, 'AC');
  }
  const events = JSON.parse(fs.readFileSync(eventsFile, 'utf8'));
  assert.deepEqual(events, [firstEvent, {attempt:2, time:fifty.at(-2).time, verdict:'AC'}]);
  const archivedScore = (await post('/api/mock/summary', exam)).rows[0];
  assert.equal(archivedScore.attempts, 50);
  assert.equal(archivedScore.acAt, 2000);
  assert.equal(archivedScore.fail_submission_id, fifty[0].submission_id);
  assert.equal(archivedScore.hasFail, true);
  const earlyScore = (await post('/api/mock/summary', {...exam, end:examStart + 2000})).rows[0];
  assert.equal(earlyScore.attempts, 2);
  assert.equal(earlyScore.acAt, 2000);
  assert.equal(earlyScore.failAt, firstEvent.time);
  assert.equal(earlyScore.failArchived, true);
  assert.equal(earlyScore.hasFail, false);
  const fullScore = (await post('/api/mock/summary', {...exam, end:Date.now()})).rows[0];
  assert.equal(fullScore.attempts, 52);
  assert.equal(fullScore.acAt, 2000);
  assert.equal((await request(history+'?brief=1')).length, 50);
  await request(history+'?submission_id='+fifty.at(-1).submission_id, {}, 404);
  console.log('  ✓ 模考计分独立于源码存档 超出 50 条的提交计入成绩和首次 AC，源码存档保持 50 条');

  const largeInput = '中文 123\n'.repeat(60000);
  const longCase = {name:'long-case', input:largeInput, output:'y'.repeat(1400), sample:false};
  const shortCase = {name:'short-case', input:'a'.repeat(900), output:'y'.repeat(900), sample:false};
  fs.writeFileSync(profileFile, JSON.stringify({...probe,tests:[longCase,shortCase]}));
  const failing = await post('/api/submit/' + tmpId, {
    code:'#include <cstdio>\nint main(){for(int i=0;i<1000;++i) std::putchar(120);}\n'
  });
  assert.equal(failing.verdict, 'WA');
  assert.equal(failing.recorded, true);
  const [fullPreview, exactPreview] = failing.cases;
  assert.equal(exactPreview.input_truncated, false);
  assert.equal(exactPreview.expected_truncated, false);
  const [fresh, previousAC] = await request(history + '?brief=1');
  const practiceAfterMock = (await request('/api/problems')).status[tmpId].last_practice_ac;
  assert.equal(previousAC.verdict,'AC');
  assert.equal(practiceAfterMock, previousAC.time);
  const archivedFail = (await request(history + '?submission_id=' + fresh.submission_id)).fail;
  for (const [preview, size] of [[fullPreview,900], [archivedFail,600]]) {
    assert.equal(preview.input, largeInput.slice(0, size));
    assert.equal(preview.expected.length, size);
    assert.equal(preview.got.length, size);
    assert.equal(preview.input_truncated, true);
    assert.equal(preview.expected_truncated, true);
    assert.equal(preview.got_truncated, true);
    const query = new URLSearchParams({index:preview.case_index, hash:preview.input_sha256});
    assert.deepEqual(await request('/api/case-input/' + tmpId + '?' + query), {input:largeInput});
  }
  const retryRoute = '/api/retest/' + tmpId;
  const historyBeforeRetry = fs.readFileSync(recordsFile);
  const totalsBeforeRetry = fs.readFileSync(totalsFile);
  const retryPayload = {
    index:archivedFail.case_index, hash:archivedFail.input_sha256, expectedHash:archivedFail.expected_sha256,
    code:'#include <cstdio>\nint main(){char buf[4096];size_t n=0;while(auto k=std::fread(buf,1,sizeof buf,stdin)) n+=k;' +
      'if(n!=' + Buffer.byteLength(largeInput) + ') return 4; for(int i=0;i<1400;i++) std::putchar(121);}'
  };
  assert.equal(archivedFail.expected_sha256, fullPreview.expected_sha256);
  assert.equal(archivedFail.mismatch.column,1);
  assert.match(retryPayload.expectedHash,/^[a-f0-9]{64}$/);
  const retry = await post(retryRoute, retryPayload);
  assert.equal(retry.verdict,'AC');
  assert.equal(retry.cases.length,1);
  assert.equal(retry.recorded,false);
  assert.equal(retry.cases[0].name,longCase.name);
  const stillWrong = await post(retryRoute, {...retryPayload, code:'#include <cstdio>\nint main(){std::printf("%*s1",20000,"");}'});
  assert.equal(stillWrong.verdict,'WA');
  assert.equal(stillWrong.cases[0].case_index,archivedFail.case_index);
  await post(retryRoute, {...retryPayload, sessionId:'mock'}, 400);
  await post(retryRoute, {...retryPayload, index:-1}, 400);
  await post(retryRoute, {...retryPayload, index:1}, 409);
  await post(retryRoute, {...retryPayload, expectedHash:'0'.repeat(64)}, 409);
  assert.deepEqual(fs.readFileSync(recordsFile), historyBeforeRetry);
  assert.deepEqual(fs.readFileSync(totalsFile), totalsBeforeRetry);
  console.log('  ✓ 单组复测                读取完整大输入，校验原期望输出，练习提交和总计保持原值');

  await request('/api/case-input/' + tmpId, {}, 400);
  const query = new URLSearchParams({index:archivedFail.case_index, hash:archivedFail.input_sha256});
  fs.writeFileSync(profileFile, JSON.stringify({...probe,tests:[{...longCase,input:largeInput + '改动'}]}));
  assert.match((await request('/api/case-input/' + tmpId + '?' + query, {}, 404)).error, /已变更/);
  await post(retryRoute,retryPayload,409);
  console.log('  ✓ 失败用例预览与下载     即时和历史如实标注截断，完整输入匹配，数据变更后提示重判');

  const stored = JSON.parse(fs.readFileSync(recordsFile,'utf8'));
  // 模拟练习 AC 已超出源码档案，另一次模考 AC 仍在档案中。
  const examAC = {verdict:'AC',time:stored[0].time+1,sessionId:'f0bf0192-1573-4f83-ad71-48e9354ae675'};
  fs.writeFileSync(recordsFile, JSON.stringify([stored[0], examAC, ...stored.slice(1).filter(row => row.verdict !== 'AC')]));
  assert.equal((await request('/api/problems')).status[tmpId].last_practice_ac, practiceAfterMock);
  console.log('  ✓ 补做进度                练习 AC 的时间在后续失败和源码档案裁剪后仍可读取');

  // 第一组晚于第二组结束。结果顺序、首错及三份预览都应遵循测试清单。
  const mixed = Array.from({length:7}, (_,index) => ({
    name:'parallel-' + index, input:String(index) + '\n', output:'ok\n', sample:index === 0
  }));
  fs.writeFileSync(profileFile,JSON.stringify({...probe, time_limit_ms:1500, tests:mixed}));
  const mixedProgram = [
    '#include <cstdio>',
    '#include <thread>',
    '#include <chrono>',
    'int main(){',
    '  int n; if (std::scanf("%d",&n)!=1) return 10;',
    '  if (auto f=std::fopen("local.tmp","r")) { std::fclose(f); return 11; }',
    '  auto f=std::fopen("local.tmp","w"); if(!f) return 12;',
    '  std::fprintf(f,"%d",n); std::fclose(f);',
    '  if(n==0) std::this_thread::sleep_for(std::chrono::milliseconds(150));',
    '  if(n==1) return 7;',
    '  if(n==4) std::this_thread::sleep_for(std::chrono::milliseconds(2500));',
    '  std::puts(n==2 || n==6 ? "ok" : "no");',
    '}'
  ].join('\n');
  const previousFiles = fs.readdirSync(judgeScratch).filter(name => name.startsWith('case-')).sort();
  const resultMixed = await post('/api/submit/' + tmpId, {code:mixedProgram});
  assert.equal(resultMixed.verdict,'WA',JSON.stringify(resultMixed).slice(0,240));
  assert.deepEqual(resultMixed.cases.map(t => t.name),mixed.map(t => t.name));
  assert.deepEqual(resultMixed.cases.map(t => t.status),['WA','RE','AC','WA','TLE','WA','AC']);
  assert.deepEqual(resultMixed.cases.filter(t => 'input' in t).map(t => t.case_index),[0,1,3]);
  assert.equal(resultMixed.cases[1].exit_code,7);
  const [savedMixed] = await request(history + '?brief=1');
  const recordedMixed = await request(history + '?submission_id=' + savedMixed.submission_id);
  assert.equal(recordedMixed.fail.case_index,0);
  assert.equal(recordedMixed.fail.name,'parallel-0');
  assert.deepEqual(fs.readdirSync(judgeScratch).filter(name => name.startsWith('case-')).sort(),previousFiles);
  console.log('  ✓ 多用例判题              工作目录隔离，超时、非零退出、首错、历史与三份预览按题库顺序返回');

  // 练习提交在历史写入失败时也必须保留完整判题结果，之后可经接口或重启恢复且只补记一次。
  for (const [suffix, source, verdict] of [
    ['wa', '#include <cstdio>\nint main(){std::puts("8");}\n', 'WA'],
    ['ac', '#include <cstdio>\nint main(){std::puts("7");}\n', 'AC']
  ]) {
    const rid = tmpId + '-recover-' + suffix;
    const recFile = path.join(dataDir, 'submissions', rid + '.json');
    fs.writeFileSync(path.join(problemsDir, rid + '.json'), JSON.stringify({ ...probe, id: rid, title: '提交恢复回归' }));
    fs.mkdirSync(recFile, { recursive: true });
    const failed = await post('/api/submit/' + rid, { code: source });
    assert.equal(failed.verdict, verdict);
    assert.equal(failed.saved, false);
    assert.equal(failed.recorded, false);
    assert.match(failed.submission_id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    const marker = path.join(dataDir, 'submissions', '_pending-judges', failed.submission_id + '.json');
    const markerEntry = JSON.parse(fs.readFileSync(marker, 'utf8'));
    assert.equal(markerEntry.id, rid);
    assert.equal(markerEntry.record.submission_id, failed.submission_id);
    assert.equal(markerEntry.record.verdict, verdict);
    assert.equal(markerEntry.record.code, source);
    assert.equal(markerEntry.record.time, markerEntry.time);

    const blocked = await post('/api/submissions/recover', { id: rid, submissionId: failed.submission_id }, 409);
    assert.match(blocked.error, /待补记|补记/);
    assert.equal(fs.existsSync(marker), true, '恢复失败时 marker 必须保留');
    assert.equal((await request('/api/history/' + rid + '?full=1')).length, 0);

    fs.rmSync(recFile, { recursive: true, force: true });
    const recovered = await post('/api/submissions/recover', { id: rid, submissionId: failed.submission_id });
    assert.deepEqual(recovered, { ok: true, recovered: true, saved: true });
    assert.equal(fs.existsSync(marker), false);
    const rows = await request('/api/history/' + rid + '?full=1');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].submission_id, failed.submission_id);
    assert.equal(rows[0].verdict, verdict);
    assert.equal(rows[0].code, source);
    const repeated = await post('/api/submissions/recover', { id: rid, submissionId: failed.submission_id });
    assert.deepEqual(repeated, { ok: true, recovered: false, saved: true });
    assert.equal((await request('/api/history/' + rid + '?full=1')).length, 1);
  }
  console.log('  ✓ 练习追加失败可恢复      WA/AC 均保留完整 marker，响应含 submission_id，重复 recover 不重复入档');

  // 独立数据目录验证启动扫描：补记练习/模考、清理无结果练习、保留无结果模考并继续阻塞结算。
  {
    const recoveryData = path.join(scratchRoot, 'recovery-data');
    const recoverySubs = path.join(recoveryData, 'submissions');
    const recoveryPending = path.join(recoverySubs, '_pending-judges');
    fs.mkdirSync(recoveryPending, { recursive: true });
    const rid = tmpId + '-startup';
    fs.writeFileSync(path.join(problemsDir, rid + '.json'), JSON.stringify({ ...probe, id: rid, title: '启动恢复回归' }));
    const t0 = Date.now() - 60000;
    const practiceToken = randomUUID();
    const alreadyToken = randomUUID();
    const emptyPracticeToken = randomUUID();
    const emptyMockToken = randomUUID();
    const mockToken = randomUUID();
    const mockSessionId = randomUUID();
    const emptyMockSessionId = randomUUID();
    const practiceRecord = {
      verdict: 'AC', time: t0, submission_id: practiceToken, cases: 1,
      max_ms: 1, compile_ms: 0, cached: false, code: 'int main(){return 0;}'
    };
    const alreadyRecord = {
      verdict: 'WA', time: t0 + 1, submission_id: alreadyToken, cases: 1,
      max_ms: 1, compile_ms: 0, cached: false, code: 'int main(){return 1;}', total_attempts: 1
    };
    const mockRecord = {
      verdict: 'AC', time: t0 + 4, submission_id: mockToken, sessionId: mockSessionId,
      cases: 1, max_ms: 1, compile_ms: 0, cached: false, code: 'int main(){return 0;}'
    };
    fs.writeFileSync(path.join(recoverySubs, rid + '.json'), JSON.stringify([alreadyRecord]));
    fs.writeFileSync(path.join(recoverySubs, '_totals.json'), JSON.stringify({ [rid]: { n: 1, ac: true } }));
    fs.writeFileSync(path.join(recoveryPending, practiceToken + '.json'), JSON.stringify({ id: rid, time: t0, record: practiceRecord }));
    fs.writeFileSync(path.join(recoveryPending, alreadyToken + '.json'), JSON.stringify({ id: rid, time: t0 + 1, record: alreadyRecord }));
    fs.writeFileSync(path.join(recoveryPending, emptyPracticeToken + '.json'), JSON.stringify({ id: rid, time: t0 + 2 }));
    fs.writeFileSync(path.join(recoveryPending, emptyMockToken + '.json'), JSON.stringify({ id: rid, time: t0 + 3, sessionId: emptyMockSessionId }));
    fs.writeFileSync(path.join(recoveryPending, mockToken + '.json'), JSON.stringify({ id: rid, time: t0 + 4, sessionId: mockSessionId, record: mockRecord }));
    fs.mkdirSync(path.join(recoverySubs, '_mock-sessions'), { recursive: true });
    fs.writeFileSync(path.join(recoverySubs, '_mock-sessions', emptyMockSessionId + '.json'), JSON.stringify({
      sessionId: emptyMockSessionId, set, start: t0 - 5000, durMs: 60000, problemIds: [rid]
    }));
    const startRecovery = async () => {
      const proc = fork(path.join(dir, 'server.js'), [], {
        cwd: dir,
        env: { ...process.env, OJ_HOST: '127.0.0.1', OJ_PORT: '0', OJ_DATA_DIR: recoveryData, OJ_PROBLEMS_DIR: problemsDir,
          OJ_JUDGE_TMP: judgeScratch, TEMP: judgeScratch, TMP: judgeScratch, TMPDIR: judgeScratch, OJ_NO_BROWSER: '1' },
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true
      });
      const [ready] = await once(proc, 'message', { signal: AbortSignal.timeout(15000) });
      assert.equal(ready?.type, 'oj-ready');
      return { proc, base: 'http://127.0.0.1:' + ready.port };
    };
    const stopAndWait = async proc => {
      if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
      const closed = once(proc, 'close');
      stopChild(proc);
      await closed;
    };
    let recoveryChild = null;
    const mainBase = base;
    try {
      let started = await startRecovery();
      recoveryChild = started.proc;
      base = started.base;
      const rows = await request('/api/history/' + rid + '?full=1');
      const ids = rows.map(row => row.submission_id);
      assert.equal(ids.filter(id => id === practiceToken).length, 1);
      assert.equal(ids.filter(id => id === alreadyToken).length, 1);
      assert.equal(ids.filter(id => id === mockToken).length, 1);
      assert.equal(ids.includes(emptyPracticeToken), false);
      assert.equal(fs.existsSync(path.join(recoveryPending, practiceToken + '.json')), false);
      assert.equal(fs.existsSync(path.join(recoveryPending, alreadyToken + '.json')), false);
      assert.equal(fs.existsSync(path.join(recoveryPending, mockToken + '.json')), false);
      assert.equal(fs.existsSync(path.join(recoveryPending, emptyPracticeToken + '.json')), false, '无结果练习 marker 应安全清理');
      assert.equal(fs.existsSync(path.join(recoveryPending, emptyMockToken + '.json')), true, '无结果模考 marker 必须保留');
      const blocked = await post('/api/mock/summary', { sessionId: emptyMockSessionId, end: t0 + 5000 }, 409);
      assert.match(blocked.error, /判题结果未能保存|待补记|尚未入档/);
      assert.equal(fs.existsSync(path.join(recoveryPending, emptyMockToken + '.json')), true);

      await stopAndWait(recoveryChild);
      recoveryChild = null;
      started = await startRecovery();
      recoveryChild = started.proc;
      base = started.base;
      const again = await request('/api/history/' + rid + '?full=1');
      assert.equal(again.length, rows.length);
      assert.deepEqual(again.map(row => row.submission_id), ids);
      assert.equal(fs.existsSync(path.join(recoveryPending, emptyMockToken + '.json')), true);
    } finally {
      await stopAndWait(recoveryChild).catch(() => {});
      base = mainBase;
    }
  }
  console.log('  ✓ 启动恢复幂等            补记练习/模考各一次，清理无结果练习，保留无结果模考并继续阻塞结算');

  await request('/api/run/'+tmpId, {
    method:'POST', headers:{...jsonHeaders,Origin:'https://local-check.invalid'}, body:'{}'
  },403);
  await request('/api/run/'+tmpId, {
    method:'POST', headers:{'Content-Type':'text/plain'}, body:'{}'
  },415);
  const rejectedHost = await new Promise((resolve, reject) => {
    const req = http.get(base+'/api/problems', {headers:{Host:'local-check.invalid'}, timeout:5000}, res => {
      res.resume();
      res.once('end', () => resolve(res.statusCode));
    });
    req.once('error', reject);
    req.once('timeout', () => req.destroy(new Error('检查本机地址请求超时')));
  });
  assert.equal(rejectedHost,403);
  console.log('  ✓ 本机访问限制           拒绝非本机站点来源和非 JSON 判题请求');
} finally {
  stopChild();
  try { fs.rmSync(scratchRoot, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch {}
}
