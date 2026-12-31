// tools/verify-review.mjs —— 错因标签与间隔复习队列校验
// 用法：node tools/verify-review.mjs   （退出码 0 = 全部通过）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const oj = path.join(here, '..');
const require = createRequire(import.meta.url);
const R = require(path.join(oj, 'public', 'js', 'review.js'));
const backup = require(path.join(oj, 'public', 'js', 'study-backup.js'));
const J = require(path.join(oj, 'public', 'js', 'journal.js'));
const WB = require(path.join(oj, 'public', 'js', 'workbench.js'));

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (error) { console.error('  ✗ ' + name + '\n      ' + error.message); process.exitCode = 1; }
}
function memoryStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  let fail = false;
  return {
    get length() { return data.size; },
    key: i => [...data.keys()][i] ?? null,
    getItem: k => data.has(k) ? data.get(k) : null,
    setItem: (k, v) => { if (fail) throw new Error('quota'); data.set(k, String(v)); },
    removeItem: k => { if (fail) throw new Error('denied'); data.delete(k); },
    _fail(v) { fail = v; },
    _dump: () => Object.fromEntries(data)
  };
}

const DAY = R.DAY;
const T0 = new Date(2026, 11, 21, 9, 0, 0).getTime();
const indexHtml = fs.readFileSync(path.join(oj, 'public', 'index.html'), 'utf8');
const workbenchJs = fs.readFileSync(path.join(oj, 'public', 'js', 'workbench.js'), 'utf8');

console.log('\n错因标签与间隔复习队列校验');

test('错因标签：切换、保存、取消、备注清洗（折叠空白/截断 240 字）', () => {
  const s = memoryStorage();
  assert.deepEqual(R.toggleMistakeTag(s, '2020a1', '边界', T0), { ok: true, tags: ['边界'], note: '' });
  assert.deepEqual(R.toggleMistakeTag(s, '2020a1', '溢出', T0 + 1).tags, ['边界', '溢出']);
  assert.equal(R.readMistakes(s)['2020a1'].tags[0], '边界'); // 固定顺序
  assert.deepEqual(R.setMistakeNote(s, '2020a1', '  r 可能等于 n\n下次写 r-1  ', T0 + 2), { ok: true, tags: ['边界', '溢出'], note: 'r 可能等于 n 下次写 r-1' });
  R.setMistakeNote(s, '2020a1', 'x'.repeat(400), T0 + 3);
  assert.equal(R.readMistakes(s)['2020a1'].note.length, 240);
  // 去掉全部标签与备注 → 条目删除
  R.toggleMistakeTag(s, '2020a1', '边界', T0 + 4);
  R.toggleMistakeTag(s, '2020a1', '溢出', T0 + 5);
  R.setMistakeNote(s, '2020a1', '', T0 + 6);
  assert.deepEqual(R.readMistakes(s), {});
  assert.equal(s.getItem('mistakeTags'), null);
});

test('四问复盘：保存/清洗/截断、保留标签与一句话复盘、旧记录补空字段、存储失败兜底', () => {
  const s = memoryStorage();
  const empty = { approach: '', complexity: '', blocker: '', signal: '' };
  let r = R.setMistakeReflection(s, '2020a1', { approach: '  排序后\n双指针  ', complexity: 'O(n log n) / O(1)', blocker: '', signal: '看到任意顺序先想排序' }, T0);
  assert.equal(r.ok, true);
  assert.equal(r.reflection.approach, '排序后 双指针');
  assert.equal(r.reflection.complexity, 'O(n log n) / O(1)');
  assert.equal(r.reflection.blocker, '');
  assert.equal(r.reflection.signal, '看到任意顺序先想排序');
  let rec = R.readMistakes(s)['2020a1'];
  assert.deepEqual(rec.tags, []);
  assert.equal(rec.note, '');
  assert.equal(rec.reflection.approach, '排序后 双指针');
  // 已有标签/备注时保留，四问可独立保存
  R.toggleMistakeTag(s, '2020a1', '边界', T0 + 1);
  R.setMistakeNote(s, '2020a1', '边界没考虑', T0 + 2);
  r = R.setMistakeReflection(s, '2020a1', { approach: '前缀和', complexity: 'x'.repeat(500), blocker: '没想到', signal: 's'.repeat(500) }, T0 + 3);
  rec = R.readMistakes(s)['2020a1'];
  assert.deepEqual(rec.tags, ['边界']);
  assert.equal(rec.note, '边界没考虑');
  assert.equal(rec.reflection.approach, '前缀和');
  assert.equal(rec.reflection.complexity.length, 400);
  assert.equal(rec.reflection.signal.length, 400);
  assert.equal(rec.reflection.blocker, '没想到');
  // 修改标签与备注后四问仍在
  R.toggleMistakeTag(s, '2020a1', '溢出', T0 + 4);
  R.setMistakeNote(s, '2020a1', '', T0 + 5);
  rec = R.readMistakes(s)['2020a1'];
  assert.deepEqual(rec.tags, ['边界', '溢出']);
  assert.equal(rec.reflection.approach, '前缀和');
  // 清空四问不会删除标签；全部清空才删除记录
  R.setMistakeReflection(s, '2020a1', {}, T0 + 6);
  assert.deepEqual(R.readMistakes(s)['2020a1'].reflection, empty);
  assert.deepEqual(R.readMistakes(s)['2020a1'].tags, ['边界', '溢出']);
  R.toggleMistakeTag(s, '2020a1', '边界', T0 + 7);
  R.toggleMistakeTag(s, '2020a1', '溢出', T0 + 8);
  assert.deepEqual(R.readMistakes(s), {});
  // 非法题号与存储失败
  assert.equal(R.setMistakeReflection(s, 'bad id', { approach: 'x' }, T0).ok, false);
  assert.equal(R.setMistakeReflection(s, '2020a2', { approach: 'ok' }, T0).ok, true);
  s._fail(true);
  const failed = R.setMistakeReflection(s, '2020a2', { approach: 'write fail' }, T0 + 1);
  assert.equal(failed.ok, false);
  assert.equal(R.readMistakes(s)['2020a2'].reflection.approach, 'ok');
});

test('错因标签：非法题号/标签被拒绝，存储故障不抛异常', () => {
  const s = memoryStorage();
  assert.deepEqual(R.toggleMistakeTag(s, '../x', '边界', T0), { ok: false, tags: [], note: '' });
  assert.equal(R.toggleMistakeTag(s, '2020a1', '不存在的错因', T0).ok, false);
  assert.equal(R.setMistakeNote(s, 'bad id', 'x', T0).ok, false);
  s._fail(true);
  assert.equal(R.toggleMistakeTag(s, '2020a1', '边界', T0).ok, false);
  assert.equal(R.setMistakeNote(s, '2020a1', 'x', T0).ok, false);
  assert.deepEqual(R.readMistakes(s), {});
});

test('损坏数据清洗：错因只保留合法题号/标签/备注；队列丢弃非法阶段/时间/来源', () => {
  const raw = {
    '2020a1': { tags: ['边界', '边界', 'bad', 3, '溢出'], note: ' n\n ', updatedAt: T0 },
    'bad id': { tags: ['边界'] },
    '2020a2': { tags: [] },
    '2020a3': 'x'
  };
  assert.deepEqual(R.sanitizeMistakes(raw), { '2020a1': { tags: ['边界', '溢出'], note: 'n', reflection: { approach: '', complexity: '', blocker: '', signal: '' }, updatedAt: T0 } });
  // 旧记录补空 reflection；反射字段非法值被清洗或丢弃
  assert.deepEqual(R.sanitizeMistakes({ '2020a1': { tags: ['边界'], note: 'old', updatedAt: T0 } }), { '2020a1': { tags: ['边界'], note: 'old', reflection: { approach: '', complexity: '', blocker: '', signal: '' }, updatedAt: T0 } });
  assert.deepEqual(R.sanitizeMistakes({ '2020a1': { tags: [], note: '', reflection: { approach: ' a\n b ', complexity: 2, blocker: 'x'.repeat(500), signal: 'sig', extra: 'bad' } } }), { '2020a1': { tags: [], note: '', reflection: { approach: 'a b', complexity: '', blocker: 'x'.repeat(400), signal: 'sig' }, updatedAt: 0 } });
  assert.deepEqual(R.sanitizeMistakes({ '2020a1': { tags: [], note: '', reflection: [] } }), {});
  const queue = {
    '2020a1': { stage: 2, due: T0 + DAY, addedAt: T0, lastAt: T0, source: 'fail' },
    '2020a2': { stage: 5, due: T0, addedAt: T0, lastAt: T0, source: 'fail' },
    '2020a3': { stage: -1, due: T0, addedAt: T0, lastAt: T0, source: 'fail' },
    '2020a4': { stage: 1, due: 'x', addedAt: T0, lastAt: T0, source: 'fail' },
    '2020a5': { stage: 1, due: T0, addedAt: T0, lastAt: T0, source: 'hack' },
    'bad id': { stage: 0, due: T0, addedAt: T0, lastAt: T0, source: 'manual' }
  };
  assert.deepEqual(Object.keys(R.sanitizeReviewQueue(queue)), ['2020a1']);
  assert.deepEqual(R.readMistakes(memoryStorage({ mistakeTags: '{broken' })), {});
  assert.deepEqual(R.readReviewQueue(memoryStorage({ reviewQueue: '[]' })), {});
});

test('提交失败：非 AC 判定自动入队（stage 0、明天到期），再次失败重置并保留 addedAt', () => {
  const s = memoryStorage();
  const r1 = R.applySubmit(s, '2020a1', 'WA', { mock: false, saved: true, recorded: true }, T0);
  assert.equal(r1.action, 'added');
  assert.equal(r1.item.stage, 0);
  assert.equal(r1.item.due, T0 + DAY);
  assert.equal(r1.item.source, 'fail');
  assert.equal(r1.item.addedAt, T0);
  const r2 = R.applySubmit(s, '2020a1', 'TLE', { mock: false, saved: true, recorded: true }, T0 + 2 * DAY);
  assert.equal(r2.action, 'reset');
  assert.equal(r2.item.due, T0 + 3 * DAY);
  assert.equal(r2.item.addedAt, T0);
  for (const v of ['WA', 'RE', 'CE', 'MLE', 'OLE', 'PE']) assert.equal(R.applySubmit(s, '2021-1', v, {}, T0).changed, true, v);
});

test('模考、未保存、记录失败、IE 与非 AC 的 AC 均不改变队列', () => {
  const s = memoryStorage();
  for (const meta of [{ mock: true }, { saved: false }, { recorded: false }, { mock: false, saved: true, recorded: true }]) {
    const verdict = meta.mock || meta.saved === false || meta.recorded === false ? 'WA' : 'IE';
    assert.equal(R.applySubmit(s, '2020a1', verdict, meta, T0).changed, false);
  }
  assert.equal(R.applySubmit(s, '2020a1', 'IE', {}, T0).action, 'ignored');
  assert.equal(R.applySubmit(s, '2020a1', 'AC', {}, T0).action, 'none');
  assert.deepEqual(R.readReviewQueue(s), {});
  // 手动加入的题遇到模考 AC 也不推进
  R.addReview(s, '2020a2', T0, 'manual');
  assert.equal(R.applySubmit(s, '2020a2', 'AC', { mock: true }, T0 + DAY).changed, false);
  assert.equal(R.readReviewQueue(s)['2020a2'].stage, 0);
});

test('有效 AC 推进间隔 1/3/7/15 天，连续第 5 次 AC 后毕业移出', () => {
  const s = memoryStorage();
  R.applySubmit(s, '2020a1', 'WA', {}, T0);
  let now = T0 + DAY;
  const expected = [1, 3, 7, 15];
  for (let i = 0; i < expected.length; i++) {
    const r = R.applySubmit(s, '2020a1', 'AC', {}, now);
    assert.equal(r.action, 'advanced');
    assert.equal(r.item.stage, i + 1);
    assert.equal(r.item.due, now + expected[i] * DAY);
    now = r.item.due;
  }
  const grad = R.applySubmit(s, '2020a1', 'AC', {}, now);
  assert.equal(grad.action, 'graduated');
  assert.equal(R.readReviewQueue(s)['2020a1'], undefined);
  assert.equal(s.getItem('reviewQueue'), null);
});

test('到期失败会重置到 stage 0；手动加入当日到期；移出/重复移出安全', () => {
  const s = memoryStorage();
  R.applySubmit(s, '2020a1', 'WA', {}, T0);
  let r = R.applySubmit(s, '2020a1', 'AC', {}, T0 + DAY);
  r = R.applySubmit(s, '2020a1', 'AC', {}, r.item.due);
  assert.equal(r.item.stage, 2);
  const bad = R.applySubmit(s, '2020a1', 'RE', {}, r.item.due + DAY);
  assert.equal(bad.action, 'reset');
  assert.equal(bad.item.stage, 0);
  assert.equal(bad.item.due, r.item.due + 2 * DAY);
  const added = R.addReview(s, '2020a2', T0, 'manual');
  assert.equal(added.ok, true);
  assert.equal(added.item.due, T0);
  assert.equal(R.removeReview(s, '2020a2'), true);
  assert.equal(R.removeReview(s, '2020a2'), true);
  assert.equal(R.readReviewQueue(s)['2020a2'], undefined);
});

test('到期/即将到期排序与筛选；dueLabel 与 dueDate 边界', () => {
  const q = {
    b: { stage: 0, due: T0 - DAY, addedAt: T0, lastAt: T0, source: 'fail' },
    a: { stage: 0, due: T0, addedAt: T0, lastAt: T0, source: 'fail' },
    c: { stage: 1, due: T0 + 2 * DAY, addedAt: T0, lastAt: T0, source: 'fail' },
    d: { stage: 0, due: T0 + 8 * DAY, addedAt: T0, lastAt: T0, source: 'fail' }
  };
  assert.deepEqual(R.dueItems(q, T0).map(x => x.id), ['b', 'a']);
  assert.deepEqual(R.upcomingItems(q, T0, 7).map(x => x.id), ['c']);
  assert.deepEqual(R.upcomingItems(q, T0, 8).map(x => x.id), ['c', 'd']);
  assert.equal(R.dueLabel(T0 - DAY, T0), '已到期');
  assert.equal(R.dueLabel(T0, T0), '今天到期');
  assert.equal(R.dueLabel(T0 + DAY, T0), '明天到期');
  assert.equal(R.dueLabel(T0 + 3 * DAY, T0), '3 天后到期');
  assert.equal(R.dueDate(new Date(2026, 11, 25, 9).getTime()), '12-25');
});

test('到期按本地自然日统一口径：今天晚些时候到期的，清晨也该算今天到期（与今日任务一致）', () => {
  const morning = new Date(2026, 11, 22, 7, 0, 0).getTime();
  const tonight = new Date(2026, 11, 22, 20, 0, 0).getTime();
  const q = { x: { stage: 0, due: tonight, addedAt: morning, lastAt: morning, source: 'fail' } };
  assert.deepEqual(R.dueItems(q, morning).map(x => x.id), ['x'], '今晚 20:00 到期的题，早上 7:00 就应列在「今天到期」');
  assert.deepEqual(R.upcomingItems(q, morning, 7), [], '已经算今天到期的，不应再重复出现在「接下来 7 天」');
  const tomorrow = { y: { stage: 1, due: new Date(2026, 11, 23, 9, 0, 0).getTime() } };
  assert.deepEqual(R.upcomingItems(tomorrow, morning, 7).map(x => x.id), ['y']);
  assert.deepEqual(R.dueItems(tomorrow, morning), []);
});

test('备份白名单：mistakeTags / reviewQueue 可导出导入，非法内容被拒绝，旧备份仍可导入', () => {
  for (const key of ['mistakeTags', 'reviewQueue']) assert.equal(backup.isBackupKey(key), true);
  const s = memoryStorage();
  const api = backup.createStudyBackup(() => s);
  const good = JSON.stringify({ app: 'ecnu-oj', version: 1, data: {
    mistakeTags: JSON.stringify({ '2020a1': { tags: ['边界'], note: '下标', updatedAt: T0 } }),
    reviewQueue: JSON.stringify({ '2020a1': { stage: 1, due: T0 + DAY, addedAt: T0, lastAt: T0, source: 'fail' } })
  } });
  assert.equal(api.importText(good, () => true), 2);
  const saved = api.collect().data;
  assert.equal(JSON.parse(saved.mistakeTags)['2020a1'].tags[0], '边界');
  assert.equal(JSON.parse(saved.reviewQueue)['2020a1'].stage, 1);
  const badMistake = tag => assert.throws(() => api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { mistakeTags: tag } }), () => true), /错因|复盘|非法题号|JSON 无效/);
  badMistake('{}x');
  badMistake(JSON.stringify({ '2020a1': { tags: ['不存在的标签'], note: '' } }));
  badMistake(JSON.stringify({ '2020a1': { tags: ['边界', '边界'], note: '' } }));
  badMistake(JSON.stringify({ '2020a1': { tags: ['边界'], note: 'x'.repeat(241) } }));
  badMistake(JSON.stringify({ 'bad id': { tags: ['边界'], note: '' } }));
  const badReview = tag => assert.throws(() => api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { reviewQueue: tag } }), () => true), /复习|JSON 无效/);
  badReview(JSON.stringify({ '2020a1': { stage: 5, due: T0, addedAt: T0, lastAt: T0, source: 'fail' } }));
  badReview(JSON.stringify({ '2020a1': { stage: 1, due: 'tomorrow', addedAt: T0, lastAt: T0, source: 'fail' } }));
  badReview(JSON.stringify({ '2020a1': { stage: 1, due: T0, addedAt: T0, lastAt: T0, source: 'hack' } }));
  // 旧备份（只有笔记）仍可导入
  const old = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { 'note-2020a1': 'old note' } });
  assert.equal(api.importText(old, () => true), 1);
  assert.equal(s.getItem('note-2020a1'), 'old note');
});

test('学习报告接入错因与周报：Markdown/JSON 均包含，取消代码仍不含代码', () => {
  const s = memoryStorage();
  const mistakes = { '2020a1': { tags: ['边界', '溢出'], note: '下标越界|注意 r=n' } };
  J.add(s, 'submit', { id: '2020a1', verdict: 'WA', passed: 2, total: 12 }, T0);
  const events = J.read(s);
  const data = {
    events, problems: [{ id: '2020a1', title: '骑车路线', set: '2020-套一', difficulty: 'medium', tags: ['前缀和'] }],
    status: { '2020a1': { total_attempts: 1, verdict: 'WA' } }, mistakes, includeCode: false, exportedAt: T0 + 1000, appVersion: '2.2.0',
    histories: { '2020a1': [{ verdict: 'WA', time: T0, code: 'SECRET_CODE()' }] }
  };
  const md = J.buildMarkdown(data);
  assert.match(md, /错因复盘/);
  assert.match(md, /错因 \/ 复盘/);
  assert.match(md, /边界、溢出/);
  assert.match(md, /下标越界\\\|注意 r=n/); // 表格管道转义
  assert.match(md, /最近 7 天/);
  assert.match(md, /错因自我标记/);
  assert.ok(!md.includes('SECRET_CODE'));
  assert.ok(!md.includes('undefined'));
  const jsonObj = J.buildJson(data);
  assert.equal(jsonObj.mistakeSummary.counts[0].tag, '边界');
  assert.equal(jsonObj.weekSummary.submits, 1);
  assert.equal(jsonObj.histories['2020a1'][0].code, undefined);
  const withCode = J.buildJson({ ...data, includeCode: true });
  assert.equal(withCode.histories['2020a1'][0].code, 'SECRET_CODE()');
});

test('周报统计：最近 7 天与之前 7 天分桶、AC/自测/题解/模板/打卡、连续天数（含今天无事件）', () => {
  const now = new Date(2026, 11, 21, 10, 0, 0).getTime();
  const evs = [
    { t: addDays(now, -8), k: 'submit', id: '2020a1', verdict: 'WA' }, // 前 7 天
    { t: addDays(now, -7), k: 'submit', id: '2020a1', verdict: 'AC' }, // 前 7 天最后一天
    { t: addDays(now, -2), k: 'submit', id: '2020a2', verdict: 'WA' },
    { t: addDays(now, -2), k: 'submit', id: '2020a2', verdict: 'AC' },
    { t: addDays(now, -1), k: 'run', id: '2020a2', status: 'ok' },
    { t: addDays(now, -1), k: 'ref', id: '2020a2' },
    { t: addDays(now, -1), k: 'template', id: '2020a2', name: '前缀和' },
    { t: addDays(now, -1), k: 'plan', plan: 'days56', code: 'D1', done: true },
    { t: addDays(now, -1), k: 'plan', plan: 'days56', code: 'D1', done: false },
    { t: addDays(now, 0), k: 'open', id: '2020a1' }
  ];
  const w = J.weekSummary(evs, now);
  assert.equal(w.activeDays, 3); // 今天、昨天、前天
  assert.equal(w.events, 8);
  assert.equal(w.submits, 2);
  assert.equal(w.ac, 1);
  assert.equal(w.acProblems, 1);
  assert.equal(w.runs, 1);
  assert.equal(w.refs, 1);
  assert.equal(w.templates, 1);
  assert.equal(w.planChecks, 1);
  assert.equal(w.prev.events, 2);
  assert.equal(w.prev.submits, 2);
  assert.equal(w.prev.ac, 1);
  assert.equal(w.days.length, 7);
  assert.equal(w.streak, 3);
  // 今天没有事件时，连续天数从昨天往回算
  const evNoToday = evs.filter(e => e.t < startOfDay(now));
  assert.equal(J.streakDays(evNoToday, now), 2);
  assert.equal(J.streakDays([], now), 0);
  assert.equal(J.streakDays([{ t: addDays(now, -2), k: 'open', id: '2020a1' }], now), 0); // 断签
  assert.equal(J.deltaText(7, 2), '增加 5');
  assert.equal(J.deltaText(2, 2), '持平');
});

test('AI 题解对比：周报计数、按题最近一次与备份白名单往返', () => {
  const now = new Date(2026, 11, 21, 10, 0, 0).getTime();
  const evs = [
    { t: addDays(now, -1), k: 'ai_compare', id: '2020a1', methodIndex: 1, methodTitle: '方法一：前缀和', submissionId: 's1' },
    { t: addDays(now, -8), k: 'ai_compare', id: '2020a2', methodIndex: 2, methodTitle: '方法二：贪心', submissionId: 's2' }
  ];
  const w = J.weekSummary(evs, now);
  assert.equal(w.aiCompares, 1);
  assert.equal(w.prev.aiCompares, 1);
  const agg = J.aggregate(evs);
  assert.equal(agg.aiCompares, 2);
  assert.equal(agg.perProblem.get('2020a1').lastAiCompare.methodTitle, '方法一：前缀和');
  const s = memoryStorage();
  const api = backup.createStudyBackup(() => s);
  assert.equal(api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { studyLog: JSON.stringify(evs) } }), () => true), 1);
  const saved = J.read(s);
  assert.equal(saved.length, 2);
  assert.equal(saved[0].k, 'ai_compare');
  assert.equal(saved[0].methodTitle, '方法一：前缀和');
  assert.throws(() => api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { studyLog: JSON.stringify([
    { t: now, k: 'ai_compare', id: '2020a1', methodIndex: 0 }
  ]) } }), () => true), /AI 对比事件无效|事件无效/);
});

test('总览渲染：今日任务卡片（优先级/空状态/连续天数/转义）', () => {
  const base = { problems: [], status: {}, plans: [], templates: [], planProgress: {}, activePlan: 'days56' };
  const empty = WB.renderHome({ ...base, streak: 4, today: { tasks: [], hiddenReviewCount: 0, estimatedTotal: 0 } });
  assert.match(empty, /id="wb-daily-tasks"/);
  assert.match(empty, /连续学习 4 天/);
  assert.match(empty, /今天没有到期任务/);
  const withTasks = WB.renderHome({ ...base, streak: 4, today: { hiddenReviewCount: 3, estimatedTotal: 42, tasks: [
    { id: 'review:2020a1', kind: 'review', title: '2020a1 · 骑车路线', reason: '已逾期 2 天', estimateMin: 12, action: { type: 'problem', id: '2020a1' } },
    { id: 'template:<img src=x>', kind: 'template', title: '模板默写：<img src=x>', reason: '今天到期 · 已连续正确 1 次', estimateMin: 5, action: { type: 'template', name: '<img src=x>' } },
    { id: 'weak:2020a2', kind: 'weak', title: '2020a2 · 下一个排列', reason: '薄弱考点：模拟（已过 1/4）', estimateMin: 15, action: { type: 'problem', id: '2020a2' } },
    { id: 'plan:days56:D1', kind: 'plan', title: '继续学习计划 · 8 周复习计划 D1', reason: '开营 · 已打卡 1/56', estimateMin: 10, action: { type: 'plan' } }
  ] } });
  assert.match(withTasks, /wb-task-item kind-review/);
  assert.match(withTasks, /wb-task-item kind-template/);
  assert.match(withTasks, /wb-task-item kind-weak/);
  assert.match(withTasks, /wb-task-item kind-plan/);
  assert.match(withTasks, /wbOpenDrillCard\(this\.dataset\.name\)/);
  assert.match(withTasks, /预计约 <b>42<\/b> 分钟/);
  assert.match(withTasks, /另有 3 道到期题目/);
  assert.match(withTasks, /&lt;img src=x&gt;/);
  assert.ok(!withTasks.includes('<img src=x>'));
  assert.ok(withTasks.includes("switchTab('plan')"));
});

test('模板默写 SM-2：四档评分、间隔/难度推进与「know」旧别名', () => {
  const s = memoryStorage();
  let r = R.rateTemplateDrill(s, '万能开头', 'good', T0);
  assert.equal(r.ok, true); assert.equal(r.item.streak, 1); assert.equal(r.item.attempts, 1); assert.equal(r.item.lastResult, 'good');
  assert.equal(r.item.interval, 1); assert.equal(r.item.ease, 2.5); assert.equal(r.item.reps, 1); assert.equal(r.item.lapses, 0); assert.equal(r.item.due, T0 + R.DAY);
  assert.equal(R.isTemplateMastered(r.item), false);
  r = R.rateTemplateDrill(s, '万能开头', 'good', T0 + 1); assert.equal(r.item.streak, 2); assert.equal(r.item.interval, 3); assert.equal(r.item.due, T0 + 1 + 3 * R.DAY);
  r = R.rateTemplateDrill(s, '万能开头', 'good', T0 + 2); assert.equal(r.item.streak, 3); assert.equal(r.item.interval, 7); assert.equal(R.isTemplateMastered(r.item), true);
  r = R.rateTemplateDrill(s, '万能开头', 'hard', T0 + 3);
  assert.equal(r.item.streak, 3); assert.equal(r.item.reps, 4); assert.equal(r.item.interval, 8); assert.equal(r.item.ease, 2.35); assert.equal(r.item.lapses, 0); assert.equal(r.item.due, T0 + 3 + 8 * R.DAY);
  r = R.rateTemplateDrill(s, '万能开头', 'easy', T0 + 4);
  assert.equal(r.item.streak, 4); assert.equal(r.item.reps, 5); assert.equal(r.item.interval, 39); assert.equal(r.item.ease, 2.5); assert.equal(r.item.due, T0 + 4 + 39 * R.DAY);
  r = R.rateTemplateDrill(s, '万能开头', 'again', T0 + 5);
  assert.equal(r.item.streak, 0); assert.equal(r.item.reps, 0); assert.equal(r.item.interval, 1); assert.equal(r.item.ease, 2.3); assert.equal(r.item.lapses, 1); assert.equal(r.item.attempts, 6); assert.equal(R.isTemplateMastered(r.item), false);
  r = R.rateTemplateDrill(s, '万能开头', 'know', T0 + 6);
  assert.equal(r.item.lastResult, 'good'); assert.equal(r.item.streak, 1); assert.equal(r.item.interval, 1); assert.equal(r.item.ease, 2.3);
  r = R.rateTemplateDrill(s, '前缀和', 'easy', T0);
  assert.equal(r.item.streak, 1); assert.equal(r.item.interval, 1); assert.equal(r.item.ease, 2.65); assert.equal(r.item.due, T0 + R.DAY);
  r = R.rateTemplateDrill(s, '前缀和', 'easy', T0 + 1); assert.equal(r.item.interval, 4); assert.equal(r.item.ease, 2.8);
  r = R.rateTemplateDrill(s, '前缀和', 'easy', T0 + 2); assert.equal(r.item.interval, 9); assert.equal(r.item.ease, 2.8);
  const tmpls = [{ name: '万能开头' }, { name: '前缀和' }, { name: '二分答案' }];
  assert.deepEqual(R.templateDrillSummary(R.readTemplateDrills(s), tmpls), { mastered: 1, tried: 2, total: 3 });
  // dueTemplateDrills：今天结束前到期的模板，按 due 升序
  const now = T0 + 100;
  const due = R.dueTemplateDrills({ a: { streak: 0, attempts: 1, lastAt: T0, lastResult: 'again', due: now + 5, interval: 1, ease: 2.5, reps: 0, lapses: 1 }, b: { streak: 0, attempts: 1, lastAt: T0, lastResult: 'good', due: now + 10 * R.DAY, interval: 3, ease: 2.5, reps: 1, lapses: 0 } }, [{ name: 'a' }, { name: 'b' }], now);
  assert.deepEqual(due.map(x => x.name), ['a']);
  assert.deepEqual(R.dueTemplateDrills({}, tmpls, now), []);
});

test('模板默写旧数据迁移、非法输入与存储失败兜底', () => {
  const s = memoryStorage();
  const migrated = R.sanitizeTemplateDrills({ '前缀和': { streak: 2, attempts: 3, lastAt: T0, lastResult: 'know' }, 'bad\u0001': { streak: 1, attempts: 1, lastAt: T0, lastResult: 'know' }, 'x': { streak: 9, attempts: 1, lastAt: T0, lastResult: 'know' } });
  assert.deepEqual(migrated, { '前缀和': { streak: 2, attempts: 3, lastAt: T0, lastResult: 'good', due: T0 + R.DAY, interval: 1, ease: 2.5, reps: 2, lapses: 0 } });
  assert.deepEqual(R.sanitizeTemplateDrills({ 'a': { streak: 1, attempts: 1, lastAt: T0, lastResult: 'good', due: T0, interval: 0, ease: 2.5, reps: 1, lapses: 0 } }), {});
  assert.deepEqual(R.sanitizeTemplateDrills({ 'a': { streak: 1, attempts: 1, lastAt: T0, lastResult: 'good', due: T0, interval: 1, ease: 3.5, reps: 1, lapses: 0 } }), {});
  let r = R.rateTemplateDrill(s, '万能开头', 'good', T0);
  assert.equal(r.ok, true);
  assert.equal(R.rateTemplateDrill(s, '', 'good', T0).ok, false);
  assert.equal(R.rateTemplateDrill(s, '万能开头', 'maybe', T0).ok, false);
  s._fail(true);
  assert.equal(R.rateTemplateDrill(s, '万能开头', 'good', T0 + 1).ok, false);
  assert.equal(R.readTemplateDrills(s)['万能开头'].streak, 1); // 写入失败时保留旧记录
  assert.equal(R.readTemplateDrills(s)['万能开头'].attempts, 1);
});

test('备份白名单：templateDrills 可导出导入；旧版 AI 配置/报告不再导出并兼容忽略', () => {
  assert.equal(backup.isBackupKey('templateDrills'), true);
  assert.equal(backup.isBackupKey('aiConfig'), false);
  assert.equal(backup.isBackupKey('aiReports'), false);
  const s = memoryStorage();
  const api = backup.createStudyBackup(() => s);
  const reports = [{ id: 'r-abc-1', createdAt: T0, model: 'deepseek-chat', providerHost: 'api.deepseek.com', content: '### 诊断\n先补边界。' }];
  const good = JSON.stringify({ app: 'ecnu-oj', version: 1, data: {
    templateDrills: JSON.stringify({ '万能开头': { streak: 2, attempts: 3, lastAt: T0, lastResult: 'know' } }),
    aiConfig: JSON.stringify({ baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', apiKey: 'sk-old-key' }),
    aiReports: JSON.stringify(reports)
  } });
  assert.equal(api.importText(good, () => true), 1);
  const saved = api.collect().data;
  assert.equal(JSON.parse(saved.templateDrills)['万能开头'].streak, 2);
  assert.equal('aiConfig' in saved, false);
  assert.equal('aiReports' in saved, false);
  assert.equal(s.getItem('aiConfig'), null);
  assert.equal(s.getItem('aiReports'), null);
  // 只有旧 AI 数据的备份没有可导入项；坏旧字段不阻塞其他数据导入
  const oldOnly = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { aiReports: JSON.stringify(reports) } });
  assert.throws(() => api.importText(oldOnly, () => true), /没有可导入的数据/);
  const mixed = JSON.stringify({ app: 'ecnu-oj', version: 1, data: {
    templateDrills: JSON.stringify({ '前缀和': { streak: 1, attempts: 1, lastAt: T0, lastResult: 'good' } }),
    aiReports: 'not-json-any-more'
  } });
  assert.equal(api.importText(mixed, () => true), 1);
  assert.equal(JSON.parse(api.collect().data.templateDrills)['前缀和'].streak, 1);
  const bad = (key, tag, re) => assert.throws(() => api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { [key]: tag } }), () => true), re);
  bad('templateDrills', JSON.stringify({ '万能开头': { streak: 6, attempts: 3, lastAt: T0, lastResult: 'know' } }), /默写/);
  bad('templateDrills', JSON.stringify({ '万能开头': { streak: 1, attempts: 3, lastAt: T0, lastResult: 'hack' } }), /默写/);
  bad('templateDrills', JSON.stringify({ '万能开头': { streak: 1, attempts: 3, lastAt: T0, lastResult: 'know' }, 'bad\u0001': { streak: 1, attempts: 1, lastAt: T0, lastResult: 'know' } }), /模板名/);
  bad('templateDrills', JSON.stringify({ '万能开头': { streak: 1, attempts: 3, lastAt: T0, lastResult: 'good', due: T0, interval: 0, ease: 2.5, reps: 1, lapses: 0 } }), /默写/);
  bad('templateDrills', JSON.stringify({ '万能开头': { streak: 1, attempts: 3, lastAt: T0, lastResult: 'good', due: T0, interval: 1, ease: 3.5, reps: 1, lapses: 0 } }), /默写/);
});

test('备份校验：四问复盘可导出导入，旧备份无 reflection 兼容，非法 reflection 被拒绝', () => {
  for (const key of ['templateDrills', 'mistakeTags']) assert.equal(backup.isBackupKey(key), true);
  for (const key of ['aiConfig', 'aiReports']) assert.equal(backup.isBackupKey(key), false);
  const s = memoryStorage();
  const api = backup.createStudyBackup(() => s);
  const old = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { mistakeTags: JSON.stringify({ '2020a1': { tags: ['边界'], note: '旧备注', updatedAt: T0 } }) } });
  assert.equal(api.importText(old, () => true), 1);
  const withReflection = JSON.stringify({ app: 'ecnu-oj', version: 1, data: { mistakeTags: JSON.stringify({ '2020a1': { tags: ['边界'], note: '新备注', reflection: { approach: '排序', complexity: 'O(n log n)', blocker: '卡在去重', signal: '看到重复先排序' }, updatedAt: T0 } }) } });
  assert.equal(api.importText(withReflection, () => true), 1);
  const saved = JSON.parse(api.collect().data.mistakeTags);
  assert.equal(saved['2020a1'].reflection.signal, '看到重复先排序');
  const bad = tag => assert.throws(() => api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { mistakeTags: tag } }), () => true), /复盘/);
  bad(JSON.stringify({ '2020a1': { tags: [], note: '', reflection: 'oops' } }));
  bad(JSON.stringify({ '2020a1': { tags: [], note: '', reflection: { approach: 3 } } }));
  bad(JSON.stringify({ '2020a1': { tags: [], note: '', reflection: { approach: 'x'.repeat(401) } } }));
  bad(JSON.stringify({ '2020a1': { tags: [], note: '', reflection: { approach: 'ok', extra: 'bad' } } }));
});
test('页面接线：脚本、错因选择器、复习队列、提交/存储事件与帮助文案', () => {
  for (const marker of ['js/review.js', 'id="reviewbox"', 'function wbMistakePickerHtml', 'function wbMistakeEditorHtml', 'function wbToggleMistakeTag',
    'function wbSaveMistakeNote', 'function wbReviewAfterSubmit', 'function wbToggleReviewForProblem', 'function wbRemoveReview', 'function renderReviewQueue', 'function wbTodayTasks', 'function wbOpenDrillCard',
    'wbReviewAfterSubmit(id, d, mock);', 'wbMistakePickerHtml(problemNavigation.problemId)', 'renderReviewQueue();', 'wbMistakeEditorHtml(p.id)',
    'wbMistakeControlsHtml', 'wbToggleMistakeTag(this.dataset.mtag, this.dataset.mistakeId)', 'wbSaveMistakeNote(this.value, this.dataset.mistakeId)',
    'OJReview.MISTAKE_KEY || k === OJReview.REVIEW_KEY', "mistakes: OJReview.readMistakes(wbSafeStorage('local'))", 'today: wbTodayTasks()', "const APP_VERSION = '6.26.2'", 'OJCoach.buildTodayTasks', 'wbOpenDrillCard', 'wbArchiveExport', 'wbArchiveImport']) {
    assert.ok(indexHtml.includes(marker), 'index.html 缺少：' + marker);
  }
  assert.ok(workbenchJs.includes('id="wb-daily-tasks"'));
  const journalJs = fs.readFileSync(path.join(oj, 'public', 'js', 'journal.js'), 'utf8');
  for (const marker of ['错因复盘', '错因 / 复盘', '最近 7 天', 'mistakeSummary', 'weekSummary']) assert.ok(journalJs.includes(marker), 'journal.js 缺少：' + marker);
  // 样式不再有非法 ? 属性
  const css = fs.readFileSync(path.join(oj, 'public', 'css', 'workbench.css'), 'utf8');
  assert.ok(!css.includes('?0:0'));
  assert.ok(css.includes('.mistake-picker') && css.includes('.wb-review-row') && css.includes('.wb-week-card'));
});

function addDays(ts, n) { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 10, 0, 0).getTime(); }
function startOfDay(ts) { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

console.log('\n' + (process.exitCode ? '错因与复习校验未通过' : '错因与复习校验全部通过 ✓ (' + passed + ' 项)'));
