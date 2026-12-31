import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const studyBackup = require(path.join(here, 'stage/public/js/study-backup.js'));
const KEY = 'ecnu-reexam-60-day-plan-v1';
const META_KEY = 'ecnu-personal-plan-meta-v1';
function memory(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    get length() { return data.size; },
    key: index => [...data.keys()][index] ?? null,
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
    keys: () => [...data.keys()]
  };
}
const now = () => new Date('2026-12-26T12:00:00Z');
const state = JSON.stringify({
  startDate: '2026-12-26', activeDay: 1, view: 'day', phase: '全部阶段', query: 'LCA',
  done: { 'd1-machine-0': true }, notes: { '1': '个人计划复盘' }, materialTab: 'dialogue'
});
const meta = JSON.stringify({ version: 2, examDate: '2027-02-01', loadMode: 'standard', dailyCapacityMin: 390, review: { 'd1-machine-0': { anchorDate: '2026-12-26', stage: 1, status: 'active', lapses: 1, updatedAt: 1798350000000, level: 'fuzzy', due: '2026-12-28', slots: [{ offsetDays: 1, dueDate: '2026-12-27', status: 'done', result: 'good', doneAt: '2026-12-27' }, { offsetDays: 2, dueDate: '2026-12-28', status: 'pending', result: null, doneAt: null }, { offsetDays: 4, dueDate: '2026-12-30', status: 'pending', result: null, doneAt: null }, { offsetDays: 7, dueDate: '2027-01-02', status: 'pending', result: null, doneAt: null }] } }, doneAt: { 'd1-machine-0': '2026-12-26' }, outputs: { '1': { englishMinutes: 20, englishScore: 3, interviewMinutes: 15, interviewScore: 4, gap: '表达问题' } }, catchUp: { dateKey: '2026-12-26', generatedAt: 1798350000000, capacityMin: 390, spentMin: 40, overflowCount: 1, candidateCount: 3, items: [{ taskId: 'd1-machine-0', originDay: 1, reason: 'missed', desiredLevel: 'enhanced', level: 'standard', estimateMin: 40, status: 'queued', deferredUntil: '', startedAt: '', completedAt: '' }] } });
const source = memory({ [KEY]: state, [META_KEY]: meta });
const exported = studyBackup.createStudyBackup(() => source, now).exportFile();
assert.ok(exported && exported.text.includes(KEY), '导出的学习备份应包含个人计划键');
const target = memory();
const imported = studyBackup.createStudyBackup(() => target, now)
  .importText(exported.text, () => true, action => action(), { replace: true });
assert.ok(imported > 0);
assert.equal(target.getItem(KEY), state, '个人计划勾选、复盘和当前视图应完整回导');
assert.equal(target.getItem(META_KEY), meta, '个人计划增强设置、复习和产物应完整回导');

const badPayload = JSON.parse(exported.text);
const badState = JSON.parse(badPayload.data[KEY]);
badState.done['d1-machine-0'] = 'yes';
badPayload.data[KEY] = JSON.stringify(badState);
const untouched = memory();
assert.throws(
  () => studyBackup.createStudyBackup(() => untouched, now).importText(JSON.stringify(badPayload), () => true, action => action()),
  /打卡条目无效/
);
assert.equal(untouched.getItem(KEY), null, '非法个人计划状态不应写入');

const badNotes = JSON.parse(exported.text);
const badNoteState = JSON.parse(badNotes.data[KEY]);
badNoteState.notes['1'] = 123;
badNotes.data[KEY] = JSON.stringify(badNoteState);
assert.throws(
  () => studyBackup.createStudyBackup(() => untouched, now).importText(JSON.stringify(badNotes), () => true, action => action()),
  /复盘记录无效/
);
const badMeta = JSON.parse(exported.text);
const badMetaState = JSON.parse(badMeta.data[META_KEY]);
badMetaState.review['d1-machine-0'].slots[0].result = 'invalid';
badMeta.data[META_KEY] = JSON.stringify(badMetaState);
assert.throws(
  () => studyBackup.createStudyBackup(() => untouched, now).importText(JSON.stringify(badMeta), () => true, action => action()),
  /复习槽位无效/
);
assert.equal(untouched.getItem(META_KEY), null, '非法个人增强状态不应写入');
const badCapacity = JSON.parse(exported.text);
const badCapacityState = JSON.parse(badCapacity.data[META_KEY]);
badCapacityState.dailyCapacityMin = -1;
badCapacity.data[META_KEY] = JSON.stringify(badCapacityState);
assert.throws(
  () => studyBackup.createStudyBackup(() => untouched, now).importText(JSON.stringify(badCapacity), () => true, action => action()),
  /日容量无效/
);
const legacyPayload = JSON.parse(exported.text);
legacyPayload.data[META_KEY] = JSON.stringify({ version: 1, examDate: '', loadMode: 'standard', review: { 'd1-machine-0': { level: 'fuzzy', stage: 0, due: '2026-12-28', updatedAt: 1798350000000 } }, doneAt: {}, outputs: {} });
const legacyTarget = memory();
assert.ok(studyBackup.createStudyBackup(() => legacyTarget, now).importText(JSON.stringify(legacyPayload), () => true, action => action()) > 0, '旧版个人增强备份应可导入');
console.log('个人计划备份往返验证通过：v2 槽位与补做状态可导入，非法容量、打卡、复盘和槽位被拒绝。');
