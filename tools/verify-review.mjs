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
const AI = require(path.join(oj, 'public', 'js', 'ai-coach.js'));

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
  assert.deepEqual(R.sanitizeMistakes(raw), { '2020a1': { tags: ['边界', '溢出'], note: 'n', updatedAt: T0 } });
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

test('AI 分析包接入错因与周报：Markdown/JSON 均包含，取消代码仍不含代码', () => {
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

test('总览渲染：今日复习卡片（到期列表/空状态/连续天数/转义）与旧调用兼容', () => {
  const base = { problems: [], status: {}, plans: [], templates: [], planProgress: {}, activePlan: 'days56' };
  const old = WB.renderHome(base);
  assert.ok(!old.includes('id="wb-review"'));
  const withDue = WB.renderHome({ ...base, streak: 4, review: { due: [{ id: '2020a1', title: '骑车路线' }, { id: '2020a2', title: '<img src=x>' }], dueCount: 2, upcomingCount: 1, total: 3 } });
  assert.match(withDue, /id="wb-review"/);
  assert.match(withDue, /连续学习 4 天/);
  assert.match(withDue, /今天有 <b>2<\/b> 道到期的题/);
  assert.match(withDue, /&lt;img src=x&gt;/);
  assert.ok(!withDue.includes('<img src=x>'));
  const empty = WB.renderHome({ ...base, review: { due: [], dueCount: 0, upcomingCount: 2, total: 2 } });
  assert.match(empty, /今天没有到期的复习/);
  assert.match(empty, /接下来 7 天还有 2 道待复习/);
});

test('模板默写记录：连续「默写正确」累积，连续 3 次掌握，「再练一次」清零；非法输入与存储失败兜底', () => {
  const s = memoryStorage();
  let r = R.rateTemplateDrill(s, '万能开头', 'know', T0);
  assert.equal(r.ok, true); assert.equal(r.item.streak, 1); assert.equal(r.item.attempts, 1); assert.equal(r.item.lastResult, 'know');
  assert.equal(R.isTemplateMastered(r.item), false);
  r = R.rateTemplateDrill(s, '万能开头', 'know', T0 + 1); assert.equal(r.item.streak, 2);
  r = R.rateTemplateDrill(s, '万能开头', 'know', T0 + 2); assert.equal(r.item.streak, 3); assert.equal(R.isTemplateMastered(r.item), true);
  for (let i = 0; i < 5; i++) r = R.rateTemplateDrill(s, '万能开头', 'know', T0 + 3 + i);
  assert.equal(r.item.streak, R.MAX_DRILL_STREAK);
  assert.equal(r.item.attempts, 8);
  r = R.rateTemplateDrill(s, '万能开头', 'again', T0 + 20);
  assert.equal(r.item.streak, 0); assert.equal(r.item.attempts, 9); assert.equal(r.item.lastResult, 'again'); assert.equal(R.isTemplateMastered(r.item), false);
  const tmpls = [{ name: '万能开头' }, { name: '前缀和' }, { name: '二分答案' }];
  R.rateTemplateDrill(s, '前缀和', 'know', T0);
  assert.deepEqual(R.templateDrillSummary(R.readTemplateDrills(s), tmpls), { mastered: 0, tried: 2, total: 3 });
  // 非法名称/结果/存储失败
  assert.equal(R.rateTemplateDrill(s, '', 'know', T0).ok, false);
  assert.equal(R.rateTemplateDrill(s, '万能开头', 'maybe', T0).ok, false);
  s._fail(true);
  assert.equal(R.rateTemplateDrill(s, '万能开头', 'know', T0).ok, false);
  assert.equal(R.readTemplateDrills(s)['万能开头'].streak, 0); // 写入失败时保留旧记录
  assert.equal(R.readTemplateDrills(s)['万能开头'].attempts, 9);
  // 清洗非法条目
  assert.deepEqual(R.sanitizeTemplateDrills({ '前缀和': { streak: 2, attempts: 3, lastAt: T0, lastResult: 'know' }, 'bad\u0001': { streak: 1, attempts: 1, lastAt: T0, lastResult: 'know' }, 'x': { streak: 9, attempts: 1, lastAt: T0, lastResult: 'know' } }), { '前缀和': { streak: 2, attempts: 3, lastAt: T0, lastResult: 'know' } });
});

test('备份白名单：templateDrills / aiConfig / aiReports 可导出导入，非法值被拒绝', () => {
  for (const key of ['templateDrills', 'aiConfig', 'aiReports']) assert.equal(backup.isBackupKey(key), true);
  const s = memoryStorage();
  const api = backup.createStudyBackup(() => s);
  const reports = [{ id: 'r-abc-1', createdAt: T0, model: 'deepseek-chat', providerHost: 'api.deepseek.com', content: '### 诊断\n先补边界。' }];
  const good = JSON.stringify({ app: 'ecnu-oj', version: 1, data: {
    templateDrills: JSON.stringify({ '万能开头': { streak: 2, attempts: 3, lastAt: T0, lastResult: 'know' } }),
    aiConfig: JSON.stringify({ baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' }),
    aiReports: JSON.stringify(reports)
  } });
  assert.equal(api.importText(good, () => true), 3);
  const saved = api.collect().data;
  assert.equal(JSON.parse(saved.templateDrills)['万能开头'].streak, 2);
  assert.equal(JSON.parse(saved.aiConfig).baseUrl, 'https://api.deepseek.com');
  assert.equal(JSON.parse(saved.aiReports)[0].content, '### 诊断\n先补边界。');
  const bad = (key, tag, re) => assert.throws(() => api.importText(JSON.stringify({ app: 'ecnu-oj', version: 1, data: { [key]: tag } }), () => true), re);
  bad('templateDrills', JSON.stringify({ '万能开头': { streak: 6, attempts: 3, lastAt: T0, lastResult: 'know' } }), /默写/);
  bad('templateDrills', JSON.stringify({ '万能开头': { streak: 1, attempts: 3, lastAt: T0, lastResult: 'hack' } }), /默写/);
  bad('templateDrills', JSON.stringify({ '万能开头': { streak: 1, attempts: 3, lastAt: T0, lastResult: 'know' }, 'bad\u0001': { streak: 1, attempts: 1, lastAt: T0, lastResult: 'know' } }), /模板名/);
  bad('aiConfig', JSON.stringify({ baseUrl: 'https://api.deepseek.com', model: 'm', apiKey: 'sk-should-not-be-saved' }), /API Key|密钥/);
  bad('aiConfig', JSON.stringify({ baseUrl: 'x'.repeat(301), model: 'm' }), /接口地址/);
  bad('aiReports', JSON.stringify(Array.from({ length: 11 }, (_, i) => ({ ...reports[0], id: 'r-extra-' + i, content: 'ok' }))), /10 条|上限/);
  bad('aiReports', JSON.stringify([{ ...reports[0], id: 'BAD ID' }]), /编号/);
  bad('aiReports', JSON.stringify([{ ...reports[0], content: 'x'.repeat(30001) }]), /诊断内容/);
  bad('aiReports', JSON.stringify([reports[0], reports[0]]), /编号/);
  bad('aiReports', '{}', /档案/);
  // AI 模块只导出 config 两个字段，不含 key
  assert.equal(JSON.parse(saved.aiConfig).apiKey, undefined);
});

test('页面接线：脚本、错因选择器、复习队列、提交/存储事件与帮助文案', () => {
  for (const marker of ['js/review.js', 'id="reviewbox"', 'function wbMistakePickerHtml', 'function wbMistakeEditorHtml', 'function wbToggleMistakeTag',
    'function wbSaveMistakeNote', 'function wbReviewAfterSubmit', 'function wbToggleReviewForProblem', 'function wbRemoveReview', 'function renderReviewQueue', 'function wbReviewHomeData',
    'wbReviewAfterSubmit(id, d, mock);', 'wbMistakePickerHtml(problemNavigation.problemId)', 'renderReviewQueue();', 'wbMistakeEditorHtml(p.id)',
    'wbMistakeControlsHtml', 'wbToggleMistakeTag(this.dataset.mtag, this.dataset.mistakeId)', 'wbSaveMistakeNote(this.value, this.dataset.mistakeId)',
    'OJReview.MISTAKE_KEY || k === OJReview.REVIEW_KEY', 'mistakes: OJReview.readMistakes(window.localStorage)', 'review: wbReviewHomeData()', "const APP_VERSION = '2.3.0'"]) {
    assert.ok(indexHtml.includes(marker), 'index.html 缺少：' + marker);
  }
  assert.ok(workbenchJs.includes('id="wb-review"'));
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
