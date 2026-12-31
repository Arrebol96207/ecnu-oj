import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import problemNavigation from '../public/js/problem-navigation.js';
import problemNotes from '../public/js/problem-notes.js';
import editVersions from '../public/js/edit-versions.js';
import studyBackup from '../public/js/study-backup.js';
import editorLines from '../public/js/editor-lines.js';
import outputCompare from '../public/js/output-compare.js';
import codeHighlight from '../public/js/code-highlight.js';
import codeComplete from '../public/js/code-complete.js';
import snapshotClient from '../public/js/snapshot-client.js';

describe('输出比对', () => {
  const {outputMismatch} = outputCompare;
  test('自测与完整判题共用行尾空白规则，保留开头和中间空行', () => {
    for (const [expected, got] of [
      ['a\nb','a   \r\nb\t\n\n'], ['', '\n  \n\t\n'], ['\n\n',' \t\r\n'],
      ['a\n\nb','a\n\t \nb'], ['1  2','1  2 \t'], ['\r','\r']
    ]) assert.equal(outputMismatch(got,expected),null);
    for (const [expected, got, line, column] of [
      ['a\nb','a\n\nb',2,1], ['a',' a',1,1], ['a\nb','a',2,1],
      ['a\tb','a b',1,2], ['abc','abc\r',1,4], ['中🙂文','中🙂字',1,3]
    ]) {
      const result = outputMismatch(got,expected);
      assert.equal(result.line,line);
      assert.equal(result.column,column);
    }
  });

  test('长行只截取首处差异附近的内容，列号按字符计算', () => {
    const prefix = '🙂'.repeat(100) + ' '.repeat(100000);
    const diff = outputMismatch(prefix + '3',prefix + '4');
    assert.equal(diff.column,100101);
    assert.equal(diff.start,100069);
    assert.equal(diff.got,' '.repeat(32)+'3');
    assert.equal(diff.expected,' '.repeat(32)+'4');
    assert.equal(outputMismatch(' '.repeat(120000) + 'X','X').column,1);
  });
});

describe('组合搜索与保存版本索引', () => {
  test('按题号、套卷、题名、考点组合搜索，可识别全角和多余空格', () => {
    const problems = [
      {id:'2020a2',title:'街灯',set:'2020-套一',tags:['模拟','贪心']},
      {id:'2020a3',title:'差分计数',set:'2020-套一',tags:['哈希']},
      {id:'2020b2',title:'字符串查询',set:'2020-套二',tags:['哈希']}
    ];
    assert.deepEqual(problemNavigation.searchProblems(problems,'  模拟\t２０２０Ａ  街灯 '),[problems[0]]);
    assert.deepEqual(problemNavigation.searchProblems(problems,'  套一  哈希  '),[problems[1]]);
    assert.deepEqual(problemNavigation.searchProblems(problems,'哈希'),problems.slice(1));
    assert.deepEqual(problemNavigation.searchProblems(problems,'套一 字符串'),[]);
    assert.equal(problemNavigation.searchProblems(problems,'   '),problems);
    const index = problemNavigation.buildSearchIndex(problems);
    assert.deepEqual(problemNavigation.searchProblems(problems,' ２０２０Ａ 街灯 ', index), [problems[0]]);
    assert.deepEqual(problemNavigation.searchProblems(problems.slice(1),'套一 哈希', index), [problems[1]]);
  });

  test('批量版本读取与单项一致，跨标签页更新后重新取快照', () => {
    const initial = {'note-old':'旧记录'};
    const fixture = editFixture(initial);
    const store = fixture.create();
    const keys = Array.from({length:80}, (_, i) => 'draft-mock-practice' + i + '_2020a2');
    for (const key of keys) store.save(key, key);
    const previous = fixture.create();
    previous.open(keys[0]);
    store.save(keys[0], '新版本');
    previous.save(keys[0], '并行修改');
    const groups = editVersions.groupVersionKeys(editVersions.storageKeys(fixture.storage));
    for (const key of [...keys,'note-old']) assert.deepEqual(store.read(key,groups.get(key) || []), store.read(key));
    assert.equal(groups.size,80);
    const file = studyBackup.createStudyBackup(() => fixture.storage,now).exportFile();
    assert.equal(file.count,81);
    const target = editFixture();
    const backup = studyBackup.createStudyBackup(() => target.storage,now);
    assert.equal(backup.importText(file.text, () => true),81);
    assert.deepEqual(new Set(target.create().read(keys[0]).versions.map(v=>v.text)), new Set(['新版本','并行修改']));
    let counts;
    backup.importText(file.text, preview => { counts = preview; return false; });
    assert.deepEqual(counts,{added:0,replaced:0,unchanged:81});
  });
});

describe('编辑器行号', () => {
  test('空文件、空行、选区边界和中文字符与 textarea 偏移一致', () => {
    for (const text of ['', '\n', 'ab\n\n中\n', '🙂 + 2\n末行', 'int n;\n'.repeat(5000)]) {
      const index = editorLines.indexLines(text);
      const lines = text.split('\n');
      assert.equal(index.length, lines.length);
      let start = 0;
      for (const [i, line] of lines.entries()) {
        const end = start + line.length;
        assert.deepEqual(index.position(start), {line:i+1,column:1});
        assert.deepEqual(index.position(end), {line:i+1,column:line.length+1});
        assert.deepEqual(index.range(i+1), {start,end});
        start = end + 1;
      }
      for (const invalid of [0, -1, 1.5, lines.length + 1]) assert.equal(index.range(invalid), null);
    }
  });
});

function navigationFixture(initialHash = '') {
  let hash = initialHash;
  const requests = [], events = [], pushes = [];
  const nav = problemNavigation.createProblemNavigation({
    loadProblem(id, isCurrent) {
      return new Promise((resolve, reject) => requests.push({ id, isCurrent, resolve, reject }));
    },
    flushNote: id => events.push(['flush', id]),
    renderProblem: (data, id) => events.push(['render', id, data.title, nav.ready]),
    renderState: state => events.push(['state', state, nav.ready]),
    renderTab: tab => events.push(['tab', tab]),
    readHash: () => hash,
    writeHash: next => { hash = next; pushes.push(next); }
  });
  return {
    nav, requests, events, pushes,
    restoreHash(value) { hash = value; return nav.applyHash(); }
  };
}

describe('切题', () => {
  test('上一题和下一题沿用过滤后的顺序及边界', () => {
    const { neighboringProblemId } = problemNavigation;
    const list = [{id:'a'}, {id:'b'}, {id:'c'}];
    assert.equal(neighboringProblemId([], null, 1), null);
    assert.equal(neighboringProblemId(list, null, -1), 'a');
    assert.equal(neighboringProblemId(list, 'uncataloged', 1), 'a');
    assert.equal(neighboringProblemId(list, 'a', -1), null);
    assert.equal(neighboringProblemId(list, 'a', 1), 'b');
    assert.equal(neighboringProblemId(list, 'c', 1), null);
    assert.equal(neighboringProblemId(list, 'c', -1), 'b');
  });

  test('题目移出筛选后沿之前的顺序寻找未移出的邻居', () => {
    const { neighboringProblemId } = problemNavigation;
    const order = ['first','previous','finished','skipped','next','last'];
    const visible = ['first','previous','next','last'].map(id => ({id}));
    assert.equal(neighboringProblemId(visible, 'finished', -1, order), 'previous');
    assert.equal(neighboringProblemId(visible, 'finished', 1, order), 'next');
    assert.equal(neighboringProblemId(visible.slice(0,2), 'finished', 1, order), null);
    assert.equal(neighboringProblemId(visible.slice(2), 'finished', -1, order), null);
  });

  test('显示完整题目后才解锁操作，切题先保存当前题笔记', async () => {
    const {nav, requests, events, pushes} = navigationFixture();
    const first = nav.openProblem('a');
    assert.equal(nav.problemId, 'a');
    assert.equal(nav.ready, false);
    assert.deepEqual(events[0], ['state', {status:'loading', id:'a'}, false]);
    requests[0].resolve({title:'第一题'});
    assert.equal(await first, true);
    assert.deepEqual(events.slice(-2), [
      ['render', 'a', '第一题', false], ['state', {status:'ready', id:'a'}, true]
    ]);
    const isFirst = nav.capture();
    const second = nav.openProblem('b');
    assert.deepEqual(events.slice(-3), [
      ['flush','a'], ['state', {status:'loading', id:'b'}, false], ['tab','oj']
    ]);
    assert.equal(isFirst(), false);
    requests[1].resolve({title:'第二题'});
    assert.equal(await second, true);
    assert.deepEqual(pushes, ['#a','#b']);
  });

  test('交错返回的成功和失败响应都无法覆盖当前题', async () => {
    const {nav, requests, events} = navigationFixture();
    const olderSuccess = nav.openProblem('a');
    const olderFailure = nav.openProblem('b');
    const latest = nav.openProblem('c');
    assert.equal(requests[0].isCurrent(), false);
    assert.equal(requests[1].isCurrent(), false);
    assert.equal(requests[2].isCurrent(), true);
    requests[2].resolve({title:'当前题'});
    assert.equal(await latest, true);
    const settled = events.slice();
    requests[1].reject(new Error('迟到的错误'));
    requests[0].resolve({title:'迟到的题面'});
    assert.deepEqual(await Promise.all([olderFailure, olderSuccess]), [undefined, undefined]);
    assert.deepEqual(events, settled);
  });

  test('加载报错后可重试，旧的重试按钮失效', async () => {
    const {nav, requests, events, pushes} = navigationFixture();
    const attempt = nav.openProblem('a');
    const error = new Error('读取失败');
    requests[0].reject(error);
    assert.equal(await attempt, undefined);
    const state = events.at(-1)[1];
    assert.equal(state.status, 'error');
    assert.equal(state.error, error);
    assert.equal(nav.ready, false);
    const retry = state.retry();
    assert.equal(requests.length, 2);
    assert.equal(state.retry(), undefined);
    assert.equal(requests.length, 2);
    requests[1].resolve({title:'重试成功'});
    assert.equal(await retry, true);
    assert.equal(nav.ready, true);
    assert.deepEqual(pushes, ['#a']);
  });

  test('离开再打开同一题会废弃旧题面和旧操作', async () => {
    const {nav, requests, events} = navigationFixture();
    const noProblem = nav.capture();
    const oldView = nav.openProblem('a');
    const oldAction = nav.capture();
    nav.switchTab('stats');
    assert.equal(nav.problemId, null);
    assert.equal(nav.ready, false);
    assert.deepEqual(events.slice(-3), [['flush','a'], ['state',{status:'idle'},false], ['tab','stats']]);
    const currentView = nav.openProblem('a');
    assert.equal(noProblem(), false);
    assert.equal(oldAction(), false);
    requests[1].resolve({title:'重开后的题面'});
    assert.equal(await currentView, true);
    requests[0].resolve({title:'之前的题面'});
    assert.equal(await oldView, undefined);
    assert.deepEqual(events.filter(event => event[0] === 'render'), [['render','a','重开后的题面',false]]);
  });

  test('恢复直达题目、列表和其他页签时保留浏览器历史', async () => {
    const {nav, requests, events, pushes, restoreHash} = navigationFixture('#a');
    const fromUrl = nav.applyHash();
    assert.equal(nav.applyHash(), undefined);
    assert.equal(requests.length, 1);
    requests[0].resolve({title:'收藏的题'});
    await fromUrl;
    restoreHash('#stats');
    assert.equal(nav.tab, 'stats');
    assert.equal(nav.problemId, null);
    const forward = restoreHash('#a');
    assert.equal(nav.tab, 'oj');
    restoreHash('#oj');
    assert.equal(nav.problemId, null);
    assert.deepEqual(pushes, []);
    assert.equal(events.at(-1)[1], 'oj');
    requests[1].resolve({title:'返回列表后到达'});
    assert.equal(await forward, undefined);
  });
});

function noteFixture(initial = {}) {
  const data = new Map(Object.entries(initial));
  const timers = new Map(), writes = [], outcomes = [];
  let nextTimer = 0, fail = false;
  const store = problemNotes.createNoteStore({
    readValue: key => data.get(key) ?? '',
    writeValue(key, value) {
      writes.push([key, value]);
      if (fail) return {ok:false, msg:'浏览器存储已满'};
      data.set(key, value);
      return {ok:true};
    },
    onSave: (id, value, result) => outcomes.push([id, value, result]),
    schedule(callback, delay) {
      const timer = { callback, delay, id:++nextTimer };
      timers.set(timer.id, timer);
      return timer.id;
    },
    cancel: id => timers.delete(id)
  });
  return {store, timers, data, writes, outcomes, setFailure: value => { fail = value; }};
}

describe('笔记', () => {
  test('短时间连续输入只保存最后一稿', () => {
    const {store, timers, writes} = noteFixture({'note-a':'已保存'});
    store.stage('a', '草稿一');
    const first = [...timers.values()][0];
    assert.equal(first.delay, 400);
    store.stage('a', '草稿二');
    assert.deepEqual(store.read('a'), {text:'草稿二', saved:'已保存', pending:true});
    assert.equal(timers.size, 1);
    first.callback();
    assert.deepEqual(writes, []);
    [...timers.values()][0].callback();
    assert.deepEqual(writes, [['note-a','草稿二']]);
    assert.deepEqual(store.read('a'), {text:'草稿二', saved:'草稿二', pending:false});
  });

  test('离开前立即保存，已取消的定时任务不会重复写入', () => {
    const {store, timers, writes} = noteFixture();
    store.stage('a', '立即返回');
    const beforeLeave = [...timers.values()][0];
    assert.deepEqual(store.flush('a'), {ok:true});
    assert.equal(timers.size, 0);
    beforeLeave.callback();
    assert.deepEqual(writes, [['note-a','立即返回']]);
  });

  test('退出页面时逐题保存，清空笔记也会落盘', () => {
    const {store, timers, data} = noteFixture({'note-b':'删除这条'});
    store.stage('a', '题 A');
    store.stage('b', '');
    store.flushAll();
    assert.equal(data.get('note-a'), '题 A');
    assert.equal(data.get('note-b'), '');
    assert.equal(timers.size, 0);
    assert.deepEqual(store.read('b'), {text:'', saved:'', pending:false});
  });

  test('排队删短时的后续输入只保存新稿', async () => {
    const failure = {ok:false, quota:true};
    const writes = [], callbacks = [], outcomes = [];
    const notes = problemNotes.createNoteStore({
      readValue: () => writes.at(-1) ?? '初稿',
      writeValue: () => failure,
      recoverQuota: (_key, text, result, isCurrent) => new Promise(resolve => {
        callbacks.push(() => {
          if (!isCurrent()) { resolve(result); return; }
          writes.push(text);
          resolve({ok:true});
        });
      }),
      onSave: (_id, text) => outcomes.push(text),
      schedule: () => 1, cancel: () => {}
    });
    notes.stage('a', '较早的删短');
    const stale = notes.flush('a');
    assert.equal(notes.flush('a'), stale);
    notes.stage('a', '新稿');
    const current = notes.flush('a');
    callbacks[0]();
    assert.equal(await stale, failure);
    assert.equal(notes.read('a').pending, true);
    callbacks[1]();
    assert.equal((await current).ok, true);
    assert.deepEqual(notes.read('a'), {text:'新稿', saved:'新稿', pending:false});
    assert.deepEqual(writes, ['新稿']);
    assert.deepEqual(outcomes, ['新稿']);
  });

  test('配额错误后保留待保存内容，恢复后可重试', () => {
    const {store, timers, data, outcomes, setFailure} = noteFixture({'note-a':'旧笔记'});
    setFailure(true);
    store.stage('a', '写入受阻的内容');
    const timer = [...timers.values()][0];
    timer.callback();
    assert.deepEqual(store.read('a'), {text:'写入受阻的内容', saved:'旧笔记', pending:true});
    assert.deepEqual(outcomes.at(-1), ['a','写入受阻的内容',{ok:false,msg:'浏览器存储已满'}]);
    setFailure(false);
    timer.callback();
    assert.equal(data.get('note-a'), '旧笔记');
    store.stage('b', '另一题内容');
    store.flushAll();
    assert.equal(data.get('note-a'), '写入受阻的内容');
    assert.equal(data.get('note-b'), '另一题内容');
    assert.equal(store.read('a').pending, false);
  });
});

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    get length() { return data.size; },
    key: index => Array.from(data.keys())[index] ?? null,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: key => { data.delete(key); },
    snapshot: () => Object.fromEntries(data)
  };
}
const now = () => new Date('2026-11-27T01:02:03Z');
const backupText = (data, version = 1) => JSON.stringify({app:'ecnu-oj', version, data});
const oldLink = 'https://example.invalid/old', newLink = 'https://example.invalid/new';
const olderSummary = JSON.stringify({
  set:'2020-套一', start:10000, end:20000, total:1, acCount:0,
  rows:[{id:'2020a1', title:'第一题', attempts:2, ac:false, acAt:null, hasFail:true, failAt:19000}]
});

describe('备份', () => {
  test('导出保持版本和文件名格式，合并两个版本的勾选数据', () => {
    const storage = memoryStorage({
      'note-a':'笔记', 'draft-b':'草稿', unrelated:'其他应用数据',
      linkDone:JSON.stringify({[oldLink]:true}),
      ['linkDone:' + oldLink]:'0', ['linkDone:' + newLink]:'1'
    });
    const backup = studyBackup.createStudyBackup(() => storage, now);
    const file = backup.exportFile();
    assert.equal(file.filename, 'oj-backup-2026-11-27.json');
    assert.equal(file.count, 3);
    assert.deepEqual(JSON.parse(file.text), {
      app:'ecnu-oj', version:1, exportedAt:now().toISOString(),
      data:{'note-a':'笔记', 'draft-b':'草稿', linkDone:JSON.stringify({[newLink]:true})}
    });
  });

  test('导入接受旧版单场成绩和勾选，保留其他场次与本地数据', () => {
    const storage = memoryStorage({
      mockHistory:'[]', 'note-a':'旧笔记', 'draft-b':'保留的草稿', unrelated:'原有',
      ['linkDone:' + newLink]:'1'
    });
    const backup = studyBackup.createStudyBackup(() => storage);
    let confirmed;
    const count = backup.importText(backupText({
      'note-a':'新笔记', mockSummary:olderSummary,
      linkDone:JSON.stringify({[oldLink]:true}), unrelated:'不在白名单中'
    }), preview => { confirmed = preview; return true; });
    assert.equal(count, 3);
    assert.deepEqual(confirmed, {added:1, replaced:2, unchanged:0});
    assert.deepEqual(storage.snapshot(), {
      mockHistory:'[]', 'note-a':'新笔记', 'draft-b':'保留的草稿', unrelated:'原有',
      mockSummary:olderSummary, linkDone:JSON.stringify({[oldLink]:true})
    });
    assert.deepEqual({...backup.readLinkDone()}, {[oldLink]:true});
  });

  test('版本、结构或项目无效时不确认、不读取存储，也不写入', () => {
    const cases = [
      ['{', /JSON/],
      [backupText({'note-a':'新笔记'}, 2), /版本/],
      [backupText([]), /备份文件/],
      [backupText({unrelated:'x'}), /没有可导入/],
      [backupText({'note-a':'新笔记', linkDone:'[]'}), /linkDone/],
      [backupText({'note-a':'新笔记', theme:1}), /theme.*应为文本/],
      [backupText({'note-a':'新笔记', codeSize:'99'}), /codeSize/],
      [backupText({'note-a':'新笔记', mock:JSON.stringify({set:'2020-套一', start:1000, durMs:500, end:2000})}), /mock.*时间/],
      [backupText({'note-a':'新笔记', mockHistory:JSON.stringify([JSON.parse(olderSummary), {set:'2021', start:100, end:200}])}), /mockHistory.*第 2 场.*rows/],
      [backupText({'note-a':'新笔记', mockSummary:JSON.stringify({...JSON.parse(olderSummary), acCount:1})}), /mockSummary.*汇总/]
    ];
    let accessed = 0, confirmed = 0;
    const backup = studyBackup.createStudyBackup(() => { accessed++; return memoryStorage(); });
    for (const [text, error] of cases) {
      assert.throws(() => backup.importText(text, () => { confirmed++; return true; }), error);
    }
    assert.equal(accessed, 0);
    assert.equal(confirmed, 0);
  });

  test('导入只去掉与有效保存版本同文的兼容副本', () => {
    const storage = memoryStorage({'draft-a':'现有旧格式草稿'});
    const backup = studyBackup.createStudyBackup(() => storage);
    const version = text => JSON.stringify({text,savedAt:1,replaces:[]});
    const imports = {
      'draft-a':'同文',
      'edit-version:draft-a:one':version('同文'),
      'note-b':'不同的兼容文本',
      'edit-version:note-b:two':version('新笔记'),
      'note-c':'只有旧格式'
    };
    assert.equal(backup.importText(backupText(imports), () => true), 3);
    assert.equal(storage.getItem('draft-a'), null);
    assert.equal(storage.getItem('edit-version:draft-a:one'), imports['edit-version:draft-a:one']);
    assert.equal(storage.getItem('note-b'), '不同的兼容文本');
    assert.equal(storage.getItem('note-c'), '只有旧格式');
  });

  test('备份按实际内容预览新增、覆盖和未变化的项目', () => {
    const link = 'https://example.invalid/practice';
    const storage = memoryStorage({'draft-a':'旧草稿', theme:'dark', ['linkDone:' + link]:'1'});
    const backup = studyBackup.createStudyBackup(() => storage);
    const version = text => JSON.stringify({text,savedAt:1,replaces:[]});
    const text = backupText({
      'edit-version:draft-a:one':version('替换后的草稿'),
      'note-b':'新笔记', 'edit-version:note-b:two':version('新笔记'),
      'edit-version:note-b:three':version('另一份新笔记'),
      theme:'dark', linkDone:JSON.stringify({[link]:true})
    });
    const old = storage.snapshot();
    const alternate = {added:1, replaced:1, unchanged:2};
    assert.equal(backup.importText(text, preview => {
      assert.deepEqual(preview, alternate);
      return false;
    }, action => {
      assert.deepEqual(storage.snapshot(), old);
      return action();
    }), 0);
    assert.deepEqual(storage.snapshot(), old);
    assert.equal(backup.importText(text, preview => {
      assert.deepEqual(preview, alternate);
      return true;
    }), 4);
    assert.equal(editVersions.readEdit(storage, 'draft-a').current.text, '替换后的草稿');
    assert.equal(editVersions.readEdit(storage, 'note-b').versions.length, 2);
    assert.equal(backup.exportFile().count, 4);
  });

  test('去重后的导入失败时恢复原有兼容文本和保存版本', () => {
    const old = JSON.stringify({text:'旧版本',savedAt:1,replaces:[]});
    const initial = {'draft-a':'原有兼容文本','edit-version:draft-a:old':old,theme:'light'};
    const storage = memoryStorage(initial);
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key === 'theme' && value === 'dark') throw new Error('quota');
      setItem(key, value);
    };
    const backup = studyBackup.createStudyBackup(() => storage);
    const text = backupText({
      'draft-a':'导入新稿',
      'edit-version:draft-a:new':JSON.stringify({text:'导入新稿',savedAt:2,replaces:[]}),
      theme:'dark'
    });
    assert.throws(() => backup.importText(text, () => true), /已撤回本次写入/);
    assert.deepEqual(storage.snapshot(), initial);
  });

  test('模考清单可随备份往返并兼容旧场次', () => {
    const storage = memoryStorage();
    const backup = studyBackup.createStudyBackup(() => storage);
    const session = {sessionId:'3b2a0e94-e22c-4acc-841c-b86da604b75d',set:'2021',start:1000,durMs:4000,problemIds:['2021-1','2021-2']};
    const data = problemIds => backupText({mock:JSON.stringify({...session,problemIds})});
    assert.equal(backup.importText(data(session.problemIds), () => true), 1);
    assert.deepEqual(JSON.parse(backup.collect().data.mock), session);
    assert.throws(() => backup.importText(data(['2021-1','2021-1']), () => true), /场次或时间无效/);
    assert.throws(() => backup.importText(data([]), () => true), /场次或时间无效/);
    assert.throws(() => backup.importText(data(undefined), () => true), /场次或时间无效/);
    assert.throws(() => backup.importText(backupText({mock:JSON.stringify({...session,sessionId:'bad-id'})}), () => true), /场次或时间无效/);
    const legacy = {set:session.set,start:session.start,durMs:session.durMs};
    assert.equal(backup.importText(backupText({mock:JSON.stringify(legacy)}), () => true), 1);
    assert.deepEqual(JSON.parse(backup.collect().data.mock), legacy);
  });

  test('用户取消后未覆盖原有值', () => {
    const storage = memoryStorage({'note-a':'原值'});
    const backup = studyBackup.createStudyBackup(() => storage);
    assert.equal(backup.importText(backupText({'note-a':'新值'}), () => false), 0);
    assert.deepEqual(storage.snapshot(), {'note-a':'原值'});
  });

  test('存储配额错误时恢复已写入的值和已移除的勾选', () => {
    const initial = {'note-a':'原值', theme:'dark', ['linkDone:' + newLink]:'1'};
    const storage = memoryStorage(initial);
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key === 'theme') throw Object.assign(new Error('quota'), {name:'QuotaExceededError'});
      setItem(key, value);
    };
    const backup = studyBackup.createStudyBackup(() => storage);
    const text = backupText({'note-a':'新值', linkDone:'{}', theme:'light'});
    assert.throws(() => backup.importText(text, () => true), /已撤回本次写入/);
    assert.deepEqual(storage.snapshot(), initial);
  });

  test('回退时保留同一存储项上其他标签页的更新', () => {
    const storage = memoryStorage({'note-a':'原值', theme:'dark'});
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key === 'theme') {
        setItem('note-a', '另一标签页的修改');
        throw new Error('quota');
      }
      setItem(key, value);
    };
    const backup = studyBackup.createStudyBackup(() => storage);
    assert.throws(() => backup.importText(backupText({'note-a':'导入内容', theme:'light'}), () => true), /已撤回/);
    assert.deepEqual(storage.snapshot(), {'note-a':'另一标签页的修改', theme:'dark'});
  });

  test('存储不可用时导出有空结果，勾选读取和清理能退出', () => {
    const backup = studyBackup.createStudyBackup(() => { throw new Error('storage unavailable'); });
    assert.equal(backup.exportFile(), null);
    assert.deepEqual(Object.keys(backup.readLinkDone()), []);
    assert.equal(backup.replaceLinkDone('{}'), false);
    assert.throws(() => backup.importText(backupText({'note-a':'笔记'}), () => true), /storage unavailable/);
  });
});

function editFixture(initial = {}, lockEdits) {
  const storage = memoryStorage(initial);
  let nextId = 0;
  const create = (writeValue = (key, text) => {
    storage.setItem(key, text);
    return {ok:true};
  }) => editVersions.createEditStore({
    getStorage: () => storage, writeValue, lockEdits,
    newId: () => 'session-' + ++nextId,
    now: () => 10000 + nextId
  });
  return {storage, create};
}

function quotaEditFixture(initial, headroom) {
  let chain = Promise.resolve();
  const lockEdits = action => {
    const result = chain.then(action);
    chain = result.catch(() => {});
    return result;
  };
  const {storage, create} = editFixture(initial, lockEdits);
  const size = () => Object.entries(storage.snapshot()).reduce((sum, [key, value]) => sum + key.length + value.length, 0);
  const limit = size() + headroom;
  const write = (key, value) => {
    const previous = storage.getItem(key);
    const oldSize = previous === null ? 0 : key.length + previous.length;
    if (size() - oldSize + key.length + value.length > limit) return {ok:false, quota:true};
    storage.setItem(key, value);
    return {ok:true};
  };
  return {storage, create, write, lockEdits};
}

describe('笔记与草稿的保存版本', () => {
  test('配额不足时删短同一底稿，保留另一标签页的交错写入', async () => {
    const slot = 'edit-version:note-a:old';
    const long = '原'.repeat(650), short = '精'.repeat(350), other = '另一个页面的笔记';
    const {storage, create, write, lockEdits} = quotaEditFixture({
      [slot]:JSON.stringify({text:long,savedAt:1,replaces:[]}), 'draft-other':'另一题'
    }, 150);
    const peer = create(write);
    let peerSaved = false;
    const first = create((key, value) => {
      if (key === slot && !peerSaved) {
        peerSaved = true;
        assert.equal(peer.save('note-a', other).ok, true);
      }
      return write(key, value);
    });
    assert.equal(first.open('note-a').id, peer.open('note-a').id);
    const failure = first.save('note-a', short);
    assert.equal(failure.quota, true);
    assert.equal(first.read('note-a').current.text, long);
    assert.equal((await first.recoverQuota('note-a', short, failure, () => true)).ok, true);
    await lockEdits(() => {});
    assert.equal(peerSaved, true);
    assert.notEqual(first.current('note-a').id, 'old');
    assert.deepEqual(new Set(first.read('note-a').versions.map(v => v.text)), new Set([short,other]));
    assert.equal(storage.getItem('draft-other'), '另一题');

    const exported = studyBackup.createStudyBackup(() => storage, now).exportFile();
    const target = editFixture();
    studyBackup.createStudyBackup(() => target.storage, now).importText(exported.text, () => true);
    assert.deepEqual(new Set(target.create().read('note-a').versions.map(v => v.text)), new Set([short,other]));
  });

  test('两个页面删短同一旧键时，后到的旧底稿不会覆盖已保存版本', async () => {
    const slot = 'edit-version:note-a:old';
    const text = 'x'.repeat(800);
    const {storage, create, write} = quotaEditFixture({
      [slot]:JSON.stringify({text,savedAt:1,replaces:[]}), pad:'p'.repeat(100)
    }, 0);
    const a = create(write), b = create(write);
    const first = 'a'.repeat(690), second = 'b'.repeat(670);
    a.open('note-a'); b.open('note-a');
    const failureA = a.save('note-a', first), failureB = b.save('note-a', second);
    assert.equal(failureA.quota && failureB.quota, true);
    assert.equal((await a.recoverQuota('note-a', first, failureA, () => true)).ok, true);
    assert.equal((await b.recoverQuota('note-a', second, failureB, () => true)).ok, false);
    assert.equal(b.read('note-a').current.text, first);
    assert.equal(b.current('note-a').text, text);
    assert.ok(storage.getItem(slot));
  });

  test('旧版纯文本笔记配额不足时也能删短并按备份版本 1 恢复', async () => {
    const key = 'note-a', short = '删短后的笔记';
    const {storage, create, write} = quotaEditFixture({[key]:'旧'.repeat(650)}, 0);
    const editor = create(write);
    editor.open(key);
    const failure = editor.save(key, short);
    assert.equal(failure.quota, true);
    assert.equal((await editor.recoverQuota(key, short, failure, () => true)).ok, true);
    assert.equal(create().open(key).text, short);
    const exported = studyBackup.createStudyBackup(() => storage, now).exportFile();
    const payload = JSON.parse(exported.text).data;
    assert.equal(payload[key], short);
    const restored = editFixture();
    studyBackup.createStudyBackup(() => restored.storage, now).importText(exported.text, () => true);
    assert.equal(restored.create().open(key).text, short);
  });

  test('同一底稿的两个写入交错时，两个版本都被保存', () => {
    const {storage, create} = editFixture({'note-a':'旧版笔记'});
    const setup = create();
    assert.equal(setup.open('note-a').text, '旧版笔记');
    setup.save('note-a', '共同底稿');
    const second = create();
    const first = create((key, text) => {
      // 第一个页面已经读了底稿，第二个页面先完成自己的写入。
      assert.equal(second.save('note-a', '第二页的新稿').ok, true);
      storage.setItem(key, text);
      return {ok:true};
    });
    assert.equal(first.open('note-a').id, second.open('note-a').id);
    assert.equal(first.save('note-a', '第一页的新稿').ok, true);
    const copies = first.read('note-a').versions.map(version => version.text).sort();
    assert.deepEqual(copies, ['第一页的新稿', '第二页的新稿'].sort());
    assert.equal(first.current('note-a').text, '第一页的新稿');
    assert.equal(second.current('note-a').text, '第二页的新稿');
    assert.equal(storage.getItem('note-a'), '旧版笔记');
  });

  test('选择后继续保存只替换当前选择的版本', () => {
    const {create} = editFixture();
    const first = create(), second = create();
    first.open('draft-a');
    second.open('draft-a');
    first.save('draft-a', '// 第一份');
    second.save('draft-a', '// 第二份');
    assert.equal(first.select('draft-a', second.current('draft-a').id).text, '// 第二份');
    first.save('draft-a', '// 从第二份继续编辑');
    assert.deepEqual(first.read('draft-a').versions.map(version => version.text), ['// 从第二份继续编辑','// 第一份']);
    assert.equal(second.current('draft-a').text, '// 第二份');
  });

  test('将已载入的旧草稿设为当前，重开仍优先且保留另一版', () => {
    const key = 'draft-a';
    const {create} = editFixture({[key]:'原稿'});
    const edits = create();
    assert.equal(edits.save(key, '另一个版本', {keepPrevious:true}).ok, true);
    const original = edits.read(key).versions.find(version => version.text === '原稿');
    assert.equal(edits.select(key, original.id).text, '原稿');
    assert.equal(create().open(key).text, '另一个版本');
    assert.equal(edits.makeCurrent(key, original.id).ok, true);
    assert.equal(create().open(key).text, '原稿');
    assert.deepEqual(edits.read(key).versions.map(version => version.text), ['原稿','另一个版本']);
    assert.equal(edits.save(key, '原稿上继续写').ok, true);
    assert.equal(create().open(key).text, '原稿上继续写');
  });

  test('写入成功但去除旧键失败时仍只显示最新版本', () => {
    const {storage, create} = editFixture();
    const edits = create();
    edits.save('note-a', '初稿');
    const remove = storage.removeItem;
    storage.removeItem = () => { throw new Error('temporarily unavailable'); };
    edits.save('note-a', '二稿');
    assert.equal(storage.length, 2);
    assert.deepEqual(edits.read('note-a').versions.map(version => version.text), ['二稿']);
    storage.removeItem = remove;
    edits.save('note-a', '三稿');
    assert.equal(storage.length, 1);
    assert.deepEqual(edits.read('note-a').versions.map(version => version.text), ['三稿']);
  });

  test('写入失败时保留原底稿，恢复存储后可以保存冲突版本', () => {
    const {storage, create} = editFixture({'draft-a':'// 旧代码'});
    let denied = true;
    const main = create(), peer = create((key, text) => {
      if (denied) return {ok:false, msg:'存储已满'};
      storage.setItem(key, text);
      return {ok:true};
    });
    main.open('draft-a'); peer.open('draft-a');
    main.save('draft-a', '// 主页面的新代码');
    assert.equal(peer.save('draft-a', '// 另一个版本').ok, false);
    assert.equal(peer.read('draft-a').current.text, '// 主页面的新代码');
    assert.equal(peer.current('draft-a').text, '// 旧代码');
    denied = false;
    assert.equal(peer.save('draft-a', '// 另一个版本').ok, true);
    assert.equal(peer.read('draft-a').versions.length, 2);
  });

  test('回填历史可留住旧草稿，支持旧格式和保存冲突', () => {
    for (const legacy of [true, false]) {
      const initial = legacy ? {'draft-a':'旧文本草稿'} : {};
      const current = legacy ? '旧文本草稿' : '已写入版本';
      const {create} = editFixture(initial);
      const main = create(), peer = create();
      const key = 'draft-a';
      main.open(key);
      peer.open(key);
      if (!legacy) main.save(key, current);
      peer.save(key, '另一标签页的冲突草稿');
      assert.equal(main.save(key, '回填的代码', {keepPrevious:true}).ok, true);
      assert.equal(create().open(key).text, '回填的代码');
      assert.deepEqual(new Set(main.read(key).versions.map(v => v.text)),
        new Set(['回填的代码', current, '另一标签页的冲突草稿']));
      main.save(key, '回填后再编辑');
      assert.ok(create().read(key).versions.some(v => v.text === current));
    }
  });

  test('回填保存失败时保留原草稿', () => {
    const {storage, create} = editFixture({'draft-a':'检查用旧稿'});
    const main = create((key, data) => {
      if (JSON.parse(data).text === '新代码') return {ok:false, quota:true};
      storage.setItem(key, data);
      return {ok:true};
    });
    main.open('draft-a');
    assert.equal(main.save('draft-a', '新代码', {keepPrevious:true}).ok, false);
    assert.equal(create().open('draft-a').text, '检查用旧稿');
    assert.ok(!main.read('draft-a').versions.some(version => version.text === '新代码'));
  });

  test('自测输入续写可在空间紧张时更新本版，且两份冲突能随备份恢复', async () => {
    const key = 'runin-2020a1';
    const slot = editVersions.versionKey(key, 'old');
    const long = '1 '.repeat(800);
    const {storage, create, write} = quotaEditFixture({
      [slot]:JSON.stringify({text:long,savedAt:1,replaces:[]})
    }, 250);
    const first = create(write), peer = create(write);
    assert.equal(first.open(key).text, long);
    assert.equal(peer.open(key).text, long);
    const edited = long + '9';
    const failure = first.save(key, edited);
    assert.equal(failure.quota, true);
    assert.equal((await first.recoverQuota(key, edited, failure, () => true, {allowGrowth:true})).ok, true);
    assert.equal(peer.save(key, '6 7 8').ok,true);
    const file = studyBackup.createStudyBackup(() => storage, now).exportFile();
    assert.equal(file.count,1);
    const target = editFixture();
    const backup = studyBackup.createStudyBackup(() => target.storage, now);
    assert.equal(backup.importText(file.text, () => true), 1);
    assert.deepEqual(new Set(target.create().read(key).versions.map(version => version.text)), new Set([edited, '6 7 8']));
  });

  test('学习备份保留冲突版本，旧备份按同题恢复', () => {
    const source = editFixture();
    const first = source.create(), second = source.create();
    first.open('draft-a'); second.open('draft-a');
    first.save('draft-a', '// 第一份');
    second.save('draft-a', '// 第二份');
    const payload = studyBackup.createStudyBackup(() => source.storage, now).exportFile().text;
    assert.equal(JSON.parse(payload).data['draft-a'], '// 第二份');

    const target = editFixture({'note-z':'另一题已有笔记'});
    const editor = target.create();
    editor.save('draft-a', '// 旧草稿');
    const backup = studyBackup.createStudyBackup(() => target.storage, now);
    assert.equal(backup.importText(payload, () => true), 1);
    assert.deepEqual(editor.read('draft-a').versions.map(version => version.text), ['// 第二份', '// 第一份']);
    assert.equal(target.storage.getItem('note-z'), '另一题已有笔记');
    assert.equal(backup.importText(backupText({'draft-a':'// 旧格式备份'}), () => true), 1);
    assert.equal(editor.read('draft-a').current.text, '// 旧格式备份');
    assert.deepEqual(editor.read('draft-a').versions, []);
  });

  test('完整替换恢复会清掉目标快照不存在的学习键和旧版本', () => {
    const source = editFixture({'note-a':'快照里的笔记', theme:'dark'});
    const payload = studyBackup.createStudyBackup(() => source.storage, now).exportFile().text;
    const target = editFixture({
      'note-a':'当前笔记', 'note-z':'恢复后不应残留', theme:'light',
      linkDone: JSON.stringify({old:true}), 'linkDone:old':'1',
      [editVersions.versionKey('note-a', 'old')]: JSON.stringify({text:'旧版本', savedAt:1, replaces:[]})
    });
    const backup = studyBackup.createStudyBackup(() => target.storage, now);
    assert.equal(backup.importText(payload, () => true, action => action(), {replace:true}) > 0, true);
    assert.equal(target.storage.getItem('note-z'), null);
    assert.equal(target.storage.getItem('linkDone:old'), null);
    assert.equal(target.storage.getItem(editVersions.versionKey('note-a', 'old')), null);
    assert.equal(target.storage.getItem('theme'), 'dark');
    assert.equal(target.create().open('note-a').text, '快照里的笔记');
  });
});


describe('编辑器智能模块', () => {
  test('浏览器模块导出高亮/括号匹配/补全纯函数', () => {
    assert.equal(typeof codeHighlight.createRenderer, 'function');
    assert.equal(typeof codeHighlight.findMatchingBracket, 'function');
    const src = 'int main(){\n  return (1);\n}';
    assert.equal(codeHighlight.findMatchingBracket(src, src.indexOf('{') + 1).matched, true);
    assert.equal(codeComplete.collectCandidates('fo')[0].label, 'for');
    assert.equal(codeComplete.applyCompletion('fo', 0, 2, codeComplete.collectCandidates('fo')[0]).caret > 2, true);
  });
});

describe('自动快照客户端纯函数', () => {
  test('指纹稳定、策略判断、年龄/大小格式化', () => {
    const local = { data: { b: 1, a: 'x' } };
    const localReordered = { data: { a: 'x', b: 1 } };
    assert.equal(snapshotClient.fingerprint(local, { p: 1 }), snapshotClient.fingerprint(localReordered, { p: 1 }));
    assert.notEqual(snapshotClient.fingerprint(local, { p: 1 }), snapshotClient.fingerprint(local, { p: 2 }));
    const now = 1000000000000;
    assert.equal(snapshotClient.shouldSnapshot({ now, fingerprint: 'a', lastAt: 0 }).why, 'first');
    assert.equal(snapshotClient.shouldSnapshot({ now, fingerprint: 'b', lastFingerprint: 'a', lastAt: now - 6 * 60000 }).why, 'changed');
    assert.equal(snapshotClient.shouldSnapshot({ now, fingerprint: 'b', lastFingerprint: 'a', lastAt: now - 2 * 60000 }).ok, false);
    assert.equal(snapshotClient.shouldSnapshot({ now, fingerprint: 'a', lastFingerprint: 'a', lastAt: now - 31 * 60000 }).why, 'refresh');
    assert.equal(snapshotClient.shouldSnapshot({ now, fingerprint: 'a', lastFingerprint: 'a', lastAt: now, reason: 'manual' }).why, 'explicit');
    assert.equal(snapshotClient.formatAge(30000), '刚刚');
    assert.equal(snapshotClient.formatAge(3 * 60000), '3 分钟前');
    assert.equal(snapshotClient.formatAge(2 * 3600000), '2 小时前');
    assert.equal(snapshotClient.formatBytes(1536), '1.5 KB');
  });
  test('快照面板 HTML：转义、健康度与恢复按钮 data 属性', () => {
    const snap = { id: 'snap-20261225120000-abcd', createdAt: '2026-12-25T04:00:00.000Z', reason: 'pre-restore', bytes: 2048, localItems: 3, submissionFiles: 2 };
    const html = snapshotClient.renderPanel({ snapshots: [snap], now: Date.parse('2026-12-25T04:02:00.000Z'), status: '<img>' });
    assert.ok(html.includes('id="wb-snapshot-panel"'));
    assert.ok(html.includes('data-snapshot-id="snap-20261225120000-abcd"'));
    assert.ok(html.includes('恢复前'));
    assert.ok(html.includes('备份正常'));
    assert.equal(snapshotClient.POLICY.preRestoreMax, 3);
    assert.equal(snapshotClient.POLICY.totalMax, 23);
    assert.ok(html.includes('恢复前安全快照独立保留最近 3 份') && html.includes('合计最多 23 份'));
    assert.ok(html.includes('&lt;img&gt;'));
    assert.ok(!html.includes('<img>'));
    const minute = 60 * 1000;
    const base = Date.parse(snap.createdAt);
    for (const age of [0, 30 * minute]) {
      const result = snapshotClient.health([snap], base + age);
      assert.equal(result.level, 'good');
      assert.ok(result.label.startsWith('备份正常 · '));
    }
    for (const age of [30 * minute + 1, 60 * minute, 24 * 3600 * 1000]) {
      const result = snapshotClient.health([snap], base + age);
      assert.equal(result.level, 'notice');
      assert.ok(result.label.startsWith('超过 30 分钟未自动快照'));
      assert.equal(result.label.includes('24 小时'), false);
    }
    const expired = snapshotClient.health([snap], base + 24 * 3600 * 1000 + 1);
    assert.equal(expired.level, 'warn');
    assert.equal(expired.label, '超过 24 小时未快照');
    assert.equal(snapshotClient.health([], base).level, 'none');
    assert.equal(snapshotClient.health([{ createdAt: 'bad' }], base).level, 'warn');
    assert.equal(snapshotClient.health([snap], base + 31 * minute, 30 * minute, 24 * 3600 * 1000).label, '超过 30 分钟未自动快照 · 31 分钟前');
    const stale = snapshotClient.renderPanel({ snapshots: [snap], now: Date.parse('2026-12-27T04:00:00.000Z') });
    assert.ok(stale.includes('超过 24 小时未快照'));
    const notice = snapshotClient.renderPanel({ snapshots: [snap], now: Date.parse('2026-12-25T04:31:00.000Z') });
    assert.ok(notice.includes('超过 30 分钟未自动快照'));
    assert.ok(!notice.includes('超过 24 小时未快照'));
    assert.ok(snapshotClient.renderPanel({ snapshots: [] }).includes('还没有自动快照'));
  });
});
