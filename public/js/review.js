/*
 * 错因标签与间隔复习队列（零依赖，可在 Node 中直接测试）
 * - mistakeTags: { [problemId]: { tags: string[], note: string, updatedAt: number } }
 * - reviewQueue: { [problemId]: { stage: 0..4, due, addedAt, lastAt, source: 'fail' | 'manual' } }
 * 间隔 1 / 3 / 7 / 15 天；连续第 5 次有效 AC 后自动移出队列。任何失败都会回到 stage 0，次日重试。
 */
(() => {
  'use strict';

  const MISTAKE_KEY = 'mistakeTags';
  const REVIEW_KEY = 'reviewQueue';
  const MISTAKE_TAGS = Object.freeze(['边界', '溢出', '复杂度', '审题', '输入输出', '多组数据', '语法/模板', '实现失误']);
  const MAX_NOTE = 240;
  const DAY = 24 * 60 * 60 * 1000;
  const REVIEW_INTERVALS = Object.freeze([1, 3, 7, 15]);
  const MAX_STAGE = REVIEW_INTERVALS.length;
  const SOURCES = ['fail', 'manual'];
  const TEMPLATE_DRILLS_KEY = 'templateDrills';
  const MAX_DRILL_STREAK = 5;
  const MASTERED_STREAK = 3;
  const DRILL_RESULTS = Object.freeze(['know', 'again']);

  function validId(id) { return typeof id === 'string' && /^[\w-]+$/.test(id); }
  function cleanNote(value) { return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE) : ''; }
  function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  function sanitizeMistakes(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    for (const [id, item] of Object.entries(raw)) {
      if (!validId(id) || !isPlainObject(item)) continue;
      const seen = new Set();
      if (Array.isArray(item.tags)) {
        for (const tag of item.tags) {
          if (typeof tag === 'string' && MISTAKE_TAGS.includes(tag)) seen.add(tag);
        }
      }
      const tags = MISTAKE_TAGS.filter(tag => seen.has(tag));
      const note = cleanNote(item.note);
      const updatedAt = Number.isFinite(item.updatedAt) ? item.updatedAt : 0;
      if (tags.length || note) out[id] = { tags, note, updatedAt };
    }
    return out;
  }

  function readMistakes(storage) {
    try {
      if (!storage) return {};
      const raw = storage.getItem(MISTAKE_KEY);
      if (!raw) return {};
      return sanitizeMistakes(JSON.parse(raw));
    } catch { return {}; }
  }

  function writeMistakes(storage, data) {
    try {
      if (!storage) return false;
      if (!Object.keys(data).length) storage.removeItem(MISTAKE_KEY);
      else storage.setItem(MISTAKE_KEY, JSON.stringify(data));
      return true;
    } catch { return false; }
  }

  function toggleMistakeTag(storage, id, tag, now = Date.now()) {
    if (!validId(id) || !MISTAKE_TAGS.includes(tag)) return { ok: false, tags: [], note: '' };
    const all = readMistakes(storage);
    const current = all[id] || { tags: [], note: '' };
    const set = new Set(current.tags || []);
    if (set.has(tag)) set.delete(tag); else set.add(tag);
    const tags = MISTAKE_TAGS.filter(t => set.has(t));
    const item = { tags, note: current.note || '', updatedAt: now };
    if (!tags.length && !item.note) delete all[id]; else all[id] = item;
    if (!writeMistakes(storage, all)) return { ok: false, tags: current.tags || [], note: current.note || '' };
    return { ok: true, tags: tags.slice(), note: item.note };
  }

  function setMistakeNote(storage, id, note, now = Date.now()) {
    if (!validId(id)) return { ok: false, tags: [], note: '' };
    const all = readMistakes(storage);
    const current = all[id] || { tags: [], note: '' };
    const clean = cleanNote(note);
    if (!current.tags.length && !clean) delete all[id];
    else all[id] = { tags: current.tags || [], note: clean, updatedAt: now };
    if (!writeMistakes(storage, all)) return { ok: false, tags: current.tags || [], note: current.note || '' };
    return { ok: true, tags: (all[id]?.tags || []).slice(), note: clean };
  }

  function sanitizeReviewQueue(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    for (const [id, item] of Object.entries(raw)) {
      if (!validId(id) || !isPlainObject(item)) continue;
      if (!Number.isInteger(item.stage) || item.stage < 0 || item.stage > MAX_STAGE) continue;
      if (!Number.isFinite(item.due) || !Number.isFinite(item.addedAt) || !Number.isFinite(item.lastAt)) continue;
      if (!SOURCES.includes(item.source)) continue;
      out[id] = { stage: item.stage, due: item.due, addedAt: item.addedAt, lastAt: item.lastAt, source: item.source };
    }
    return out;
  }

  function readReviewQueue(storage) {
    try {
      if (!storage) return {};
      const raw = storage.getItem(REVIEW_KEY);
      if (!raw) return {};
      return sanitizeReviewQueue(JSON.parse(raw));
    } catch { return {}; }
  }

  function writeReviewQueue(storage, data) {
    try {
      if (!storage) return false;
      if (!Object.keys(data).length) storage.removeItem(REVIEW_KEY);
      else storage.setItem(REVIEW_KEY, JSON.stringify(data));
      return true;
    } catch { return false; }
  }

  function addReview(storage, id, now = Date.now(), source = 'manual', due = now) {
    if (!validId(id)) return { ok: false, item: null };
    const queue = readReviewQueue(storage);
    const item = { stage: 0, due, addedAt: now, lastAt: now, source: SOURCES.includes(source) ? source : 'manual' };
    queue[id] = item;
    if (!writeReviewQueue(storage, queue)) return { ok: false, item: null };
    return { ok: true, item };
  }

  function removeReview(storage, id) {
    if (!validId(id)) return false;
    const queue = readReviewQueue(storage);
    if (!(id in queue)) return true;
    delete queue[id];
    return writeReviewQueue(storage, queue);
  }

  /*
   * 处理一次已记录的提交：
   * - 非模考（meta.mock 为假）、已保存、非 IE
   * - AC：只处理已在队列里的题；推进 stage，达到上限后移出
   * - 其他判定：入队或重置到 stage 0，次日到期
   * 返回 { changed, action: 'added' | 'reset' | 'advanced' | 'graduated' | 'none' | 'ignored' | 'storage', ... }
   */
  function applySubmit(storage, id, verdict, meta = {}, now = Date.now()) {
    if (!validId(id) || typeof verdict !== 'string') return { changed: false, action: 'ignored' };
    const m = meta || {};
    if (m.mock || m.saved === false) return { changed: false, action: 'ignored' };
    const recorded = m.recorded === undefined ? (verdict !== 'IE') : !!m.recorded;
    if (!recorded || verdict === 'IE') return { changed: false, action: 'ignored' };
    const queue = readReviewQueue(storage);
    if (verdict === 'AC') {
      const prev = queue[id];
      if (!prev) return { changed: false, action: 'none' };
      const newStage = prev.stage + 1;
      if (newStage > MAX_STAGE) {
        delete queue[id];
        if (!writeReviewQueue(storage, queue)) return { changed: false, action: 'storage' };
        return { changed: true, action: 'graduated', id, stage: newStage };
      }
      queue[id] = { ...prev, stage: newStage, due: now + REVIEW_INTERVALS[newStage - 1] * DAY, lastAt: now };
      if (!writeReviewQueue(storage, queue)) return { changed: false, action: 'storage' };
      return { changed: true, action: 'advanced', id, item: queue[id] };
    }
    const prev = queue[id];
    queue[id] = { stage: 0, due: now + DAY, addedAt: prev ? prev.addedAt : now, lastAt: now, source: prev ? prev.source : 'fail' };
    if (!writeReviewQueue(storage, queue)) return { changed: false, action: 'storage' };
    return { changed: true, action: prev ? 'reset' : 'added', id, item: queue[id] };
  }

  function byDueThenId(a, b) { return a.due - b.due || a.id.localeCompare(b.id); }

  function dueItems(queue, now = Date.now()) {
    return Object.entries(queue || {})
      .filter(([, item]) => item && Number.isFinite(item.due) && item.due <= now)
      .map(([id, item]) => ({ id, ...item }))
      .sort(byDueThenId);
  }

  function upcomingItems(queue, now = Date.now(), days = 7) {
    const until = now + days * DAY;
    return Object.entries(queue || {})
      .filter(([, item]) => item && Number.isFinite(item.due) && item.due > now && item.due <= until)
      .map(([id, item]) => ({ id, ...item }))
      .sort(byDueThenId);
  }

  function dayNumber(ts) {
    const d = new Date(ts);
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
  }
  function dueLabel(due, now = Date.now()) {
    const diff = dayNumber(due) - dayNumber(now);
    if (diff < 0) return '已到期';
    if (diff === 0) return '今天到期';
    if (diff === 1) return '明天到期';
    return diff + ' 天后到期';
  }
  function dueDate(due) {
    const d = new Date(due);
    return String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // ── 模板脱稿默写：自评记录（连续 3 次「默写正确」视为已掌握）──
  function validTemplateName(name) {
    return typeof name === 'string' && name.trim().length > 0 && name.length <= 80 && !/[\u0000-\u001f\u007f]/.test(name);
  }
  function sanitizeTemplateDrills(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    for (const [name, item] of Object.entries(raw)) {
      if (!validTemplateName(name) || !isPlainObject(item)) continue;
      if (!Number.isInteger(item.streak) || item.streak < 0 || item.streak > MAX_DRILL_STREAK) continue;
      if (!Number.isInteger(item.attempts) || item.attempts < 0 || item.attempts > 9999) continue;
      if (!Number.isFinite(item.lastAt)) continue;
      if (!DRILL_RESULTS.includes(item.lastResult)) continue;
      out[name] = { streak: item.streak, attempts: item.attempts, lastAt: item.lastAt, lastResult: item.lastResult };
    }
    return out;
  }
  function readTemplateDrills(storage) {
    try {
      if (!storage) return {};
      const raw = storage.getItem(TEMPLATE_DRILLS_KEY);
      if (!raw) return {};
      return sanitizeTemplateDrills(JSON.parse(raw));
    } catch { return {}; }
  }
  function writeTemplateDrills(storage, data) {
    try {
      if (!storage) return false;
      if (!Object.keys(data).length) storage.removeItem(TEMPLATE_DRILLS_KEY);
      else storage.setItem(TEMPLATE_DRILLS_KEY, JSON.stringify(data));
      return true;
    } catch { return false; }
  }
  function rateTemplateDrill(storage, name, result, now = Date.now()) {
    if (!validTemplateName(name) || !DRILL_RESULTS.includes(result)) return { ok: false, item: null };
    const all = readTemplateDrills(storage);
    const prev = all[name];
    const item = {
      streak: result === 'know' ? Math.min(MAX_DRILL_STREAK, (prev ? prev.streak : 0) + 1) : 0,
      attempts: Math.min(9999, (prev ? prev.attempts : 0) + 1),
      lastAt: now, lastResult: result
    };
    all[name] = item;
    if (!writeTemplateDrills(storage, all)) return { ok: false, item: null };
    return { ok: true, item };
  }
  function isTemplateMastered(item) { return !!(item && item.streak >= MASTERED_STREAK); }
  function templateDrillSummary(drills, templates) {
    const list = Array.isArray(templates) ? templates : [];
    const byName = drills || {};
    let mastered = 0, tried = 0;
    for (const t of list) {
      const item = byName[t && t.name];
      if (item && item.attempts > 0) tried++;
      if (isTemplateMastered(item)) mastered++;
    }
    return { mastered, tried, total: list.length };
  }

  const api = {
    MISTAKE_KEY, REVIEW_KEY, MISTAKE_TAGS, MAX_NOTE, DAY, REVIEW_INTERVALS, MAX_STAGE,
    validId, cleanNote, sanitizeMistakes, readMistakes, writeMistakes, toggleMistakeTag, setMistakeNote,
    sanitizeReviewQueue, readReviewQueue, writeReviewQueue, addReview, removeReview, applySubmit,
    dueItems, upcomingItems, dueLabel, dueDate,
    TEMPLATE_DRILLS_KEY, MAX_DRILL_STREAK, MASTERED_STREAK, DRILL_RESULTS,
    validTemplateName, sanitizeTemplateDrills, readTemplateDrills, writeTemplateDrills,
    rateTemplateDrill, isTemplateMastered, templateDrillSummary
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJReview = api;
})();
