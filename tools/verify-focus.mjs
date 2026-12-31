// tools/verify-focus.mjs —— v5.0 专注计时器、每日目标、focus 日志与备份兼容
// 用法：node tools/verify-focus.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const require = createRequire(import.meta.url);
const F = require(path.join(oj, 'public', 'js', 'focus.js'));
const J = require(path.join(oj, 'public', 'js', 'journal.js'));
const backup = require(path.join(oj, 'public', 'js', 'study-backup.js'));
const WB = require(path.join(oj, 'public', 'js', 'workbench.js'));
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(oj, 'public', 'css', 'workbench.css'), 'utf8');
const T0 = new Date(2026, 11, 22, 9, 0, 0).getTime();

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}
function memoryStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    get length() { return data.size; },
    key: i => [...data.keys()][i] ?? null,
    getItem: k => data.has(k) ? data.get(k) : null,
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: k => { data.delete(k); },
    _data: data
  };
}
const throwingStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };

console.log('\n专注训练：计时器与每日目标');

test('每日目标：清洗 15–240 整数，安全读写与损坏数据回退', () => {
  assert.equal(F.DEFAULT_FOCUS_GOAL, 60);
  assert.deepEqual(F.FOCUS_GOALS, [30, 60, 90, 120]);
  assert.deepEqual(F.FOCUS_PRESETS, [15, 25, 45, 60]);
  for (const [raw, out] of [[15, 15], ['30', 30], [60, 60], ['240', 240], [14, 60], [241, 60], ['abc', 60], ['90.5', 60], [60.5, 60], ['', 60], [null, 60], [undefined, 60]]) assert.equal(F.sanitizeGoal(raw), out, String(raw));
  const mem = memoryStorage();
  assert.equal(F.readGoal(mem), 60); assert.equal(F.writeGoal(mem, '90'), true); assert.equal(mem.getItem('focusGoal'), '90'); assert.equal(F.readGoal(mem), 90);
  assert.equal(F.writeGoal(mem, 15), true); assert.equal(F.readGoal(mem), 15);
  assert.equal(F.writeGoal(mem, 14), false); assert.equal(F.readGoal(mem), 15, '非法写入不覆盖旧值');
  assert.equal(F.readGoal(memoryStorage({ focusGoal: 'broken' })), 60);
  assert.equal(F.readGoal(throwingStorage), 60); assert.equal(F.writeGoal(throwingStorage, 30), false); assert.equal(F.readGoal(null), 60);
});

test('formatClock：向上取整到秒，MM:SS，边界与非法输入', () => {
  assert.equal(F.formatClock(0), '00:00'); assert.equal(F.formatClock(-100), '00:00');
  assert.equal(F.formatClock(1), '00:01'); assert.equal(F.formatClock(999), '00:01'); assert.equal(F.formatClock(1000), '00:01');
  assert.equal(F.formatClock(59000), '00:59'); assert.equal(F.formatClock(60000), '01:00'); assert.equal(F.formatClock(1500000), '25:00');
  assert.equal(F.formatClock(3600000), '60:00'); assert.equal(F.formatClock('bad'), '00:00'); assert.equal(F.formatClock(NaN), '00:00');
});

test('计时器状态机：create / remaining / elapsed / pause / resume / finish 与最短 1 分钟', () => {
  assert.equal(F.createTimer(0, T0), null); assert.equal(F.createTimer(241, T0), null); assert.equal(F.createTimer(1.5, T0), null); assert.equal(F.createTimer('abc', T0), null);
  const t = F.createTimer(25, T0);
  assert.equal(t.state, 'running'); assert.equal(t.plannedMin, 25); assert.equal(t.totalMs, 1500000); assert.equal(t.endAt, T0 + 1500000); assert.equal(t.remainingMs, null); assert.equal(t.startedAt, T0);
  assert.equal(F.remainingMs(t, T0), 1500000); assert.equal(F.remainingMs(t, T0 + 60000), 1440000); assert.equal(F.remainingMs(t, T0 + 99999999), 0);
  assert.equal(F.elapsedMs(t, T0 + 60000), 60000); assert.equal(F.elapsedMs(null, T0), 0);
  const paused = F.pauseTimer(t, T0 + 60000);
  assert.equal(paused.state, 'paused'); assert.equal(paused.remainingMs, 1440000); assert.equal(paused.endAt, null);
  assert.equal(F.remainingMs(paused, T0 + 999999), 1440000); assert.equal(F.elapsedMs(paused, T0 + 999999), 60000);
  const resumed = F.resumeTimer(paused, T0 + 600000);
  assert.equal(resumed.state, 'running'); assert.equal(resumed.endAt, T0 + 600000 + 1440000); assert.equal(resumed.remainingMs, null);
  assert.equal(F.remainingMs(resumed, T0 + 600000), 1440000);
  assert.deepEqual(F.pauseTimer(paused, T0 + 1), paused); assert.deepEqual(F.resumeTimer(resumed, T0 + 1), resumed);
  assert.equal(F.finishTimer(null, T0).ok, false);
  const early = F.finishTimer(resumed, T0 + 600000 + 60000);
  assert.equal(early.ok, true); assert.equal(early.elapsedMs, 120000); assert.equal(early.minutes, 2); assert.equal(early.plannedMin, 25); assert.equal(early.completed, false);
  const instant = F.finishTimer(t, T0 + 1); assert.equal(instant.minutes, 1, '不足 1 分钟按 1 分钟记录');
  const done = F.finishTimer(t, T0 + 1500000); assert.equal(done.completed, true); assert.equal(done.elapsedMs, 1500000); assert.equal(done.minutes, 25);
  const late = F.finishTimer(t, T0 + 9999999); assert.equal(late.completed, true); assert.equal(late.elapsedMs, 1500000); assert.equal(late.minutes, 25);
});

test('sanitizeTimer 与 sessionStorage：拒绝损坏/旧状态，读写清除容错', () => {
  const good = F.createTimer(15, T0); const paused = F.pauseTimer(good, T0 + 1000);
  assert.deepEqual(F.sanitizeTimer(good), good); assert.deepEqual(F.sanitizeTimer(paused), paused);
  for (const bad of [null, [], {}, { ...good, plannedMin: 0 }, { ...good, plannedMin: 241 }, { ...good, totalMs: 1 }, { ...good, state: 'idle' },
    { ...good, endAt: null }, { ...paused, remainingMs: -1 }, { ...paused, remainingMs: paused.totalMs + 1 }, { ...paused, endAt: T0 + 5 }, { ...good, startedAt: 'x' }, { ...good, remainingMs: 5 }]) assert.equal(F.sanitizeTimer(bad), null, JSON.stringify(bad));
  const mem = memoryStorage();
  assert.equal(F.readTimer(mem), null); assert.equal(F.writeTimer(mem, good), true); assert.deepEqual(F.readTimer(mem), good);
  assert.equal(F.writeTimer(mem, badTimer()), false); assert.deepEqual(F.readTimer(mem), good, '非法不覆盖');
  assert.equal(F.clearTimer(mem), true); assert.equal(F.readTimer(mem), null);
  assert.equal(F.readTimer(memoryStorage({ 'oj-focus-timer': '{bad json' })), null);
  assert.equal(F.readTimer(throwingStorage), null); assert.equal(F.writeTimer(throwingStorage, good), false); assert.equal(F.clearTimer(throwingStorage), false); assert.equal(F.readTimer(null), null);
});
function badTimer(){ return { state: 'running', plannedMin: 25, totalMs: 1, endAt: 0, startedAt: 0 }; }

test('今日专注统计：仅本地自然日、忽略非法事件、分钟取整/clamp', () => {
  const evs = [
    { t: T0 + 1000, k: 'focus', minutes: 25 }, { t: T0 + 2000, k: 'focus', minutes: 10.6 },
    { t: T0 - 86400000, k: 'focus', minutes: 60 }, { t: T0 + 86400000, k: 'focus', minutes: 99 },
    { t: T0 + 3000, k: 'focus', minutes: 'bad' }, { t: T0 + 4000, k: 'run', minutes: 50 },
    { t: T0 + 5000, k: 'focus', minutes: 9999 }, { t: 'bad', k: 'focus', minutes: 10 }, null
  ];
  assert.equal(F.todayFocusMinutes(evs, T0), 25 + 11 + 240);
  assert.equal(F.todayFocusSessions(evs, T0), 3);
  assert.equal(F.todayFocusMinutes([{ t: T0, k: 'focus', minutes: 0 }], T0), 0);
  assert.equal(F.todayFocusMinutes(null, T0), 0); assert.equal(F.todayFocusSessions({}, T0), 0);
});

test('学习日志：focus 进入 KINDS/筛选/详情/周报/热力图/概览，旧日志与非法事件兼容', () => {
  const mem = memoryStorage();
  assert.equal(J.add(mem, 'focus', { minutes: 25, planned: 30 }, T0), true);
  assert.equal(J.add(mem, 'focus', { minutes: 15, completed: true }, T0 + 60000), true);
  assert.equal(J.add(mem, 'focus', { minutes: 50 }, T0 - 86400000), true);
  assert.equal(J.add(mem, 'nope', { minutes: 10 }, T0), false);
  const evs = J.read(mem); assert.equal(evs.length, 3); assert.equal(evs[0].k, 'focus'); assert.equal(evs[0].minutes, 25);
  assert.equal(J.eventDetail(evs[0]), '专注学习 25 分钟（计划 30 分钟）');
  assert.equal(J.eventDetail(evs[1]), '专注学习 15 分钟');
  assert.equal(J.eventDetail({ k: 'focus', minutes: 'bad' }), '专注学习 0 分钟');
  const wk = J.weekSummary(evs, T0);
  assert.equal(wk.focusMin, 90); assert.equal(wk.prev.focusMin, 0); assert.equal(wk.days[6].focusMin, 40);
  assert.equal(wk.days.length, 7);
  const hm = J.activityHeatmap(evs, T0, 12);
  assert.equal(hm.totalEvents, 3);
  const model = J.buildModel({ events: evs, problems: [{ id: '2020a1', title: 'A', tags: ['模拟'], difficulty: 'easy', set: '2020' }], status: { '2020a1': { verdict: 'AC', ever_ac: true, total_attempts: 1 } }, now: T0 });
  assert.equal(model.overview.focusMinutes, 90); assert.equal(model.week.focusMin, 90); assert.equal(model.agg.kindCounts.focus, 3);
  const md = J.buildMarkdown({ events: evs, problems: [], status: {}, now: T0, includeCode: false });
  assert.equal(typeof md, 'string'); assert.ok(md.includes('专注') || md.includes('focus'));
  assert.ok(J.renderPage({ filter: 'focus', includeCode: false, events: evs, problems: [], status: {}, now: T0 }).includes('专注学习 25 分钟'));
});

test('学习备份：focusGoal 白名单与范围校验，studyLog 接受 focus 且旧备份继续兼容', () => {
  assert.equal(backup.isBackupKey('focusGoal'), true);
  const mem = memoryStorage(); const api = backup.createStudyBackup(() => mem);
  const good = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { focusGoal: '90', studyLog: JSON.stringify([{ t: T0, k: 'focus', minutes: 25, planned: 25 }]) } });
  assert.equal(api.importText(good, () => true), 2);
  assert.equal(mem.getItem('focusGoal'), '90');
  assert.equal(JSON.parse(mem.getItem('studyLog'))[0].k, 'focus');
  assert.equal(api.collect().data.focusGoal, '90');
  for (const bad of ['14', '241', 'abc', '30.5', '-1', '']) assert.throws(() => api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { focusGoal: bad } }), () => true), /专注目标/, bad);
  const old = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { studyLog: JSON.stringify([{ t: T0, k: 'submit', verdict: 'AC' }]) } });
  assert.doesNotThrow(() => api.importText(old, () => true));
});

test('首页渲染：专注卡 idle / running / paused、目标选项、转义与无 focus 兼容', () => {
  const base = { problems: [{ id: '2020a1', title: 'A', tags: ['模拟'], difficulty: 'easy', set: '2020' }], status: {}, plans: [], templates: [], planProgress: {}, activePlan: 'review8', today: { tasks: [] }, mockHistory: [] };
  const idle = WB.renderHome({ ...base, focus: { state: 'idle', goal: 90, todayMin: 30, todaySessions: 2, message: 'hello <b>' } });
  assert.ok(idle.includes('id="wb-focus-card"')); assert.ok(idle.includes('今日专注 30 / 90 分钟')); assert.ok(idle.includes('已记录 2 次专注'));
  assert.ok(idle.includes('data-min="15"') && idle.includes('data-min="25"') && idle.includes('data-min="45"') && idle.includes('data-min="60"'));
  assert.ok(idle.includes('<option value="90" selected>90 分钟</option>'));
  assert.ok(idle.includes('hello &lt;b&gt;')); assert.ok(!idle.includes('hello <b>'));
  const running = WB.renderHome({ ...base, focus: { state: 'running', goal: 60, todayMin: 0, todaySessions: 0, plannedMin: 25, remainingMs: 1500000, elapsedMs: 0, message: '' } });
  assert.ok(running.includes('id="wb-focus-clock"') && running.includes('25:00') && running.includes('专注中') && running.includes('暂停') && running.includes('结束并记录'));
  assert.ok(running.includes('aria-valuenow="0"') && running.includes('role="progressbar"'));
  const paused = WB.renderHome({ ...base, focus: { state: 'paused', goal: 45, todayMin: 10, todaySessions: 1, plannedMin: 45, remainingMs: 660000, elapsedMs: 2040000, message: '' } });
  assert.ok(paused.includes('已暂停') && paused.includes('继续') && paused.includes('11:00') && paused.includes('今日专注 10 / 45 分钟'));
  assert.ok(paused.includes('<option value="45" selected>'));
  const noFocus = WB.renderHome(base); assert.ok(noFocus.includes('id="wb-focus-card"') && noFocus.includes('今日专注 0 / 60 分钟'));
  assert.ok(WB.renderFocusCard(null).includes('wb-focus-card'));
});

test('接线：脚本、首页挂载、全局函数、CSS、日志/备份声明全部到位', () => {
  for (const src of ['js/focus.js', 'js/acwing.js', 'js/skills.js']) assert.ok(indexHtml.includes('<script src="' + src + '"></script>'));
  for (const marker of ['function wbFocusSnapshot', 'function wbFocusStart', 'function wbFocusToggle', 'function wbFocusFinish', 'function wbFocusComplete', 'function wbFocusTick', 'function wbFocusSetGoal', 'wbFocusEnsureInterval()', 'focus: wbFocusSnapshot()', 'wbFocusToggle()', 'wbFocusFinish()', 'function wbFocusRefreshUI', "k === 'studyLog' || k === 'focusGoal'"]) assert.ok(indexHtml.includes(marker), '缺接线 ' + marker);
  const workbenchSrc = fs.readFileSync(path.join(oj, 'public', 'js', 'workbench.js'), 'utf8');
  assert.ok(workbenchSrc.includes('wbFocusStart(this.dataset.min)'));
  assert.ok(workbenchSrc.includes('wbFocusSetGoal(this.value)'));
  assert.ok(JSON.parse(fs.readFileSync(path.join(oj, 'scripts-manifest.json'), 'utf8')).includes('focus.js'));
  assert.ok(css.includes('.wb-focus-card') && css.includes('.wb-focus-clock') && css.includes('.wb-focus-today-bar') && css.includes('.wb-focus-progress'));
  assert.ok(indexHtml.includes("focus: { label: '专注学习'") || fs.readFileSync(path.join(oj, 'public', 'js', 'journal.js'), 'utf8').includes("focus: { label: '专注学习'"));
  assert.ok(fs.readFileSync(path.join(oj, 'public', 'js', 'journal.js'), 'utf8').includes("['focus', '专注']"));
  assert.ok(fs.readFileSync(path.join(oj, 'public', 'js', 'study-backup.js'), 'utf8').includes("'focusGoal'"));
  assert.ok(fs.readFileSync(path.join(oj, 'public', 'js', 'study-backup.js'), 'utf8').includes("'focus'"));
});

console.log('\n' + (process.exitCode ? '专注训练校验未通过' : '专注训练校验全部通过 ✓ (' + passed + ' 项)'));
