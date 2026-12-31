(() => {
  'use strict';

  const STATE_KEY = 'ecnu-reexam-60-day-plan-v1';
  const META_KEY = 'ecnu-personal-plan-meta-v1';
  const SCROLL_KEY = 'ecnu-personal-plan-scroll-v1';
  const PERSONAL_PLANS = __PERSONAL_DATA__;
  const CATEGORIES = [
    { key: 'machine', label: '机考', estimate: 120 },
    { key: 'acwing', label: 'AcWing / CF', estimate: 90 },
    { key: 'interview', label: '面试', estimate: 90 },
    { key: 'english', label: '英语', estimate: 60 },
    { key: 'review', label: '复盘', estimate: 30 }
  ];
  const REVIEW_INTERVALS = [1, 2, 4, 7];
  const REVIEW_RESULTS = { again: '再来一次', hard: '有点难', good: '记住了', easy: '很简单' };
  const TASK_ID_RE = /^d(?:[1-9]|[1-5]\d|60)-(?:machine|acwing|interview|english|review)-\d{1,2}$/;
  const CAPACITY_MIN = 60;
  const CAPACITY_MAX = 720;
  const DEFAULT_CAPACITY = 390;
  const CATCHUP_REASONS = new Set(['overdue-review', 'exam-risk', 'missed', 'today']);
  const CATCHUP_STATUSES = new Set(['queued', 'started', 'deferred', 'done', 'skipped']);
  const CATCHUP_WINDOW_DAYS = 7;
  const CATCHUP_BACKLOG_MIN = 8;
  const CATCHUP_BACKLOG_MAX = 24;
  const CATCHUP_MINUTES_PER_CANDIDATE = 30;
  const LOAD_LABELS = { minimum: '最低完成', standard: '标准完成', intensive: '强化完成' };
  const LOAD_HINTS = {
    minimum: '只保留每类第一项，先守住核心输出',
    standard: '完成当天完整任务，适合正常学习日',
    intensive: '完成完整任务，并优先处理到期复习'
  };
  const esc = value => typeof OJWorkbench !== 'undefined' && OJWorkbench.esc ? OJWorkbench.esc(value) : String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  function storage() {
    try { return typeof wbSafeStorage === 'function' ? wbSafeStorage('local') : localStorage; } catch { return null; }
  }
  function session() {
    try { return sessionStorage; } catch { return null; }
  }
  function localDateKey(date = new Date()) {
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  }
  function dateValue(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const value = new Date(key + 'T00:00:00');
    return Number.isFinite(value.getTime()) ? value : null;
  }
  function addDays(key, amount) {
    const value = dateValue(key) || new Date();
    value.setDate(value.getDate() + Number(amount || 0));
    return localDateKey(value);
  }
  function dayDistance(from, to) {
    const a = dateValue(from), b = dateValue(to);
    if (!a || !b) return 0;
    const utc = value => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
    return Math.round((utc(b) - utc(a)) / 86400000);
  }
  function readObject(key, fallback) {
    try {
      const s = storage();
      const value = s && JSON.parse(s.getItem(key) || 'null');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : fallback;
    } catch { return fallback; }
  }
  function readState() {
    const raw = readObject(STATE_KEY, {});
    return { startDate: /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate || '') ? raw.startDate : localDateKey(),
      activeDay: Number.isInteger(raw.activeDay) && raw.activeDay >= 1 && raw.activeDay <= 60 ? raw.activeDay : 1,
      view: ['day', 'all', 'unfinished'].includes(raw.view) ? raw.view : 'day',
      phase: typeof raw.phase === 'string' ? raw.phase : '全部阶段', query: typeof raw.query === 'string' ? raw.query : '',
      done: raw.done && typeof raw.done === 'object' && !Array.isArray(raw.done) ? raw.done : {},
      notes: raw.notes && typeof raw.notes === 'object' && !Array.isArray(raw.notes) ? raw.notes : {} };
  }
  function writeState(next) {
    try { const s = storage(); if (!s) return false; s.setItem(STATE_KEY, JSON.stringify(next)); return true; } catch { return false; }
  }
  function defaultMeta() { return { version: 2, examDate: '', loadMode: 'standard', dailyCapacityMin: DEFAULT_CAPACITY, review: {}, doneAt: {}, outputs: {}, catchUp: null }; }
  function readMeta() {
    const raw = readObject(META_KEY, {}), out = defaultMeta();
    if (raw.version === 1 || raw.version === 2) out.version = 2;
    if (typeof raw.examDate === 'string' && (/^\d{4}-\d{2}-\d{2}$/.test(raw.examDate) || raw.examDate === '')) out.examDate = raw.examDate;
    if (['minimum', 'standard', 'intensive'].includes(raw.loadMode)) out.loadMode = raw.loadMode;
    if (Number.isFinite(raw.dailyCapacityMin)) out.dailyCapacityMin = Math.max(CAPACITY_MIN, Math.min(CAPACITY_MAX, Math.round(raw.dailyCapacityMin)));
    for (const key of ['review', 'doneAt', 'outputs']) if (raw[key] && typeof raw[key] === 'object' && !Array.isArray(raw[key])) out[key] = raw[key];
    if (raw.catchUp && typeof raw.catchUp === 'object' && !Array.isArray(raw.catchUp)) out.catchUp = raw.catchUp;
    return out;
  }
  function writeMeta(meta) {
    try { const s = storage(); if (!s) return false; s.setItem(META_KEY, JSON.stringify(meta)); return true; } catch { return false; }
  }
  function refreshHomePreserveScroll() {
    if (document.body.dataset.tab !== 'home') return;
    const top = window.scrollY;
    window.wbRenderHome();
    window.requestAnimationFrame(() => window.scrollTo({ top, left: 0, behavior: 'instant' }));
  }
  function planFor(day) { return PERSONAL_PLANS.find(item => Number(item.day) === Number(day)) || PERSONAL_PLANS[0]; }
  function splitTasks(value) { return String(value || '').split('||').map(text => text.trim()).filter(Boolean); }
  function taskRowsForDay(day) {
    const plan = planFor(day), rows = [];
    for (const category of CATEGORIES) {
      splitTasks(plan?.tasks?.[category.key]).forEach((text, index) => rows.push({
        id: 'd' + plan.day + '-' + category.key + '-' + index, day: plan.day, category: category.key,
        label: category.label, text, index
      }));
    }
    return rows;
  }
  function allTaskRows() { return PERSONAL_PLANS.flatMap(plan => taskRowsForDay(plan.day)); }
  function currentDay(state = readState()) {
    const start = dateValue(state.startDate), today = new Date(localDateKey() + 'T00:00:00');
    const diff = start ? Math.floor((today - start) / 86400000) + 1 : 1;
    return Math.max(1, Math.min(60, Number.isFinite(diff) ? diff : 1));
  }
  function totalStats(state = readState()) {
    const rows = allTaskRows(), done = rows.filter(row => state.done[row.id] === true).length;
    return { done, total: rows.length, pct: rows.length ? Math.round(done / rows.length * 1000) / 10 : 0 };
  }
  function categoryStats(state = readState()) {
    const result = {};
    for (const category of CATEGORIES) {
      const rows = allTaskRows().filter(row => row.category === category.key);
      const done = rows.filter(row => state.done[row.id] === true).length;
      result[category.key] = { done, total: rows.length, pct: rows.length ? Math.round(done / rows.length * 100) : 0 };
    }
    return result;
  }
  function reviewDate(value) { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''; }
  function reviewResultLevel(result) { return result === 'again' ? 'hard' : result === 'hard' ? 'fuzzy' : result === 'good' || result === 'easy' ? 'mastered' : ''; }
  function createReviewItem(anchorDate = localDateKey()) {
    return {
      anchorDate, stage: 0, status: 'active', lapses: 0, updatedAt: Date.now(),
      slots: REVIEW_INTERVALS.map(offsetDays => ({ offsetDays, dueDate: addDays(anchorDate, offsetDays), status: 'pending', result: null, doneAt: null }))
    };
  }
  function normalizeReviewItem(id, raw) {
    if (!TASK_ID_RE.test(id) || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const fallbackAnchor = Number.isFinite(raw.updatedAt) ? localDateKey(new Date(raw.updatedAt)) : localDateKey();
    const anchorDate = reviewDate(raw.anchorDate) || fallbackAnchor;
    const legacyStage = Number.isInteger(raw.stage) ? Math.max(0, Math.min(3, raw.stage)) : 0;
    const slots = REVIEW_INTERVALS.map((offsetDays, index) => {
      const source = Array.isArray(raw.slots) && raw.slots[index] && typeof raw.slots[index] === 'object' ? raw.slots[index] : {};
      const legacyDone = !Array.isArray(raw.slots) && index < legacyStage;
      const status = source.status === 'done' || source.status === 'skipped' || legacyDone ? source.status === 'skipped' ? 'skipped' : 'done' : 'pending';
      const result = ['again', 'hard', 'good', 'easy'].includes(source.result) ? source.result : (legacyDone ? (raw.level === 'mastered' ? 'good' : raw.level === 'fuzzy' ? 'hard' : 'again') : null);
      const dueDate = reviewDate(source.dueDate) || (index === legacyStage && reviewDate(raw.due) ? raw.due : addDays(anchorDate, offsetDays));
      const doneAt = reviewDate(source.doneAt) || (legacyDone && Number.isFinite(raw.updatedAt) ? localDateKey(new Date(raw.updatedAt)) : null);
      return { offsetDays, dueDate, status, result, doneAt };
    });
    let stage = Array.isArray(raw.slots) && Number.isInteger(raw.stage) ? Math.max(0, Math.min(4, raw.stage)) : legacyStage;
    while (stage < 4 && slots[stage]?.status !== 'pending') stage++;
    const status = stage >= 4 || slots.every(slot => slot.status !== 'pending') ? 'completed' : 'active';
    return { anchorDate, stage: status === 'completed' ? 4 : stage, status, lapses: Number.isInteger(raw.lapses) && raw.lapses >= 0 ? Math.min(999, raw.lapses) : 0, updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(), slots };
  }
  function reviewCurrentSlot(item) { return item && item.stage >= 0 && item.stage < 4 ? item.slots[item.stage] : null; }
  function reviewDue(item, today = localDateKey()) {
    const slot = reviewCurrentSlot(item);
    return !!(item && item.status === 'active' && slot && reviewDate(slot.dueDate) && slot.dueDate <= today);
  }
  function dueReviews(meta = readMeta(), today = localDateKey()) {
    return Object.entries(meta.review || {}).map(([id, raw]) => [id, normalizeReviewItem(id, raw)]).filter(([, item]) => reviewDue(item, today));
  }
  function backlogRows(state = readState(), day = currentDay(state)) {
    return allTaskRows().filter(row => row.day < day && state.done[row.id] !== true);
  }
  function capacityFor(meta, mode) {
    const base = Number.isFinite(meta.dailyCapacityMin) ? Math.max(CAPACITY_MIN, Math.min(CAPACITY_MAX, Math.round(meta.dailyCapacityMin))) : DEFAULT_CAPACITY;
    return Math.max(CAPACITY_MIN, Math.min(CAPACITY_MAX, Math.round(base * (mode === 'minimum' ? 0.5 : mode === 'intensive' ? 1.5 : 1))));
  }
  function taskEstimate(row, level = 'standard') {
    const category = CATEGORIES.find(item => item.key === row.category), dayRows = taskRowsForDay(row.day).filter(item => item.category === row.category);
    const base = Math.max(10, Math.round((category?.estimate || 30) / Math.max(1, dayRows.length)));
    return Math.max(5, Math.round(base * ({ minimum: 0.5, standard: 1, enhanced: 1.35 }[level] || 1)));
  }
  function adaptivePriority(candidate) {
    // 今日任务必须先占位：补做项再重要，也不能把今天选中的任务挤出计划。
    return candidate.reason === 'today' ? 0 : candidate.reason === 'overdue-review' ? 1 : candidate.reason === 'exam-risk' ? 2 : candidate.reason === 'missed' ? 3 : 4;
  }
  function buildAdaptivePlan(snap) {
    const mode = snap.meta.loadMode, capacity = capacityFor(snap.meta, mode), today = localDateKey();
    const allRows = allTaskRows(), rowsById = new Map(allRows.map(row => [row.id, row]));
    const previousItems = snap.meta.catchUp?.dateKey === today && Array.isArray(snap.meta.catchUp.items)
      ? snap.meta.catchUp.items.filter(item => item && TASK_ID_RE.test(item.taskId) && rowsById.has(item.taskId))
      : [];
    const previous = new Map(previousItems.map(item => [item.taskId, item]));
    // 已延后/已跳过只影响今天：保留在 catchUp.items 里供当天恢复，但不占容量、不进今日任务行。
    const handled = previousItems.filter(item => (item.status === 'deferred' || item.status === 'skipped') && snap.state.done[item.taskId] !== true);
    const blocked = new Set(handled.map(item => item.taskId));
    const candidates = new Map();
    const add = (row, reason, desiredLevel, options = {}) => {
      if (!row || !TASK_ID_RE.test(row.id) || blocked.has(row.id)) return;
      const done = snap.state.done[row.id] === true;
      if (done && !options.allowDone) return;
      const old = candidates.get(row.id);
      const candidate = { row, reason, desiredLevel, done, priority: adaptivePriority({ reason }) };
      if (!old || candidate.priority < old.priority) candidates.set(row.id, candidate);
    };
    const core = mode === 'minimum' ? snap.todayRows.filter((row, index, rows) => rows.findIndex(item => item.category === row.category) === index) : snap.todayRows;
    const todayLevel = mode === 'minimum' ? 'minimum' : mode === 'intensive' ? 'enhanced' : 'standard';
    const todayEstimate = core.reduce((sum, row) => sum + taskEstimate(row, todayLevel), 0);
    const backlogLimit = Math.max(CATCHUP_BACKLOG_MIN, Math.min(CATCHUP_BACKLOG_MAX, Math.ceil(capacity / CATCHUP_MINUTES_PER_CANDIDATE)));
    const hasBacklogRoom = capacity - todayEstimate > 0;
    const eligibleBacklog = mode === 'intensive' && hasBacklogRoom ? snap.backlog.filter(row => row.day >= snap.day - CATCHUP_WINDOW_DAYS) : [];
    const consideredBacklog = mode === 'intensive' ? eligibleBacklog.slice(0, backlogLimit) : [];
    const historyBacklogCount = snap.backlog.length - consideredBacklog.length;
    // 今天的任务无论是否完成都留在执行台；完成项固定计入已安排容量，避免勾完任务后行消失或不断冒出新任务。
    for (const row of core) add(row, 'today', todayLevel, { allowDone: true });
    if (mode === 'intensive') {
      for (const [id] of dueReviews(snap.meta, today)) add(rowsById.get(id), 'overdue-review', 'enhanced');
      for (const row of consideredBacklog) add(row, snap.examRemaining !== null && snap.examRemaining <= 7 ? 'exam-risk' : 'missed', 'enhanced');
      // 当天已生成的补做项继续保留；已完成的也固定占容量，计划不会因为完成而重新膨胀。
      for (const prior of previousItems) {
        if (handled.some(item => item.taskId === prior.taskId)) continue;
        const row = rowsById.get(prior.taskId);
        if (!row) continue;
        add(row, prior.reason || 'missed', prior.desiredLevel || 'enhanced', { allowDone: true });
      }
    }
    const ordered = [...candidates.values()].sort((a, b) => a.priority - b.priority || a.row.day - b.row.day || a.row.id.localeCompare(b.row.id));
    const selected = [], overflow = [];
    let spentMin = 0;
    for (const candidate of ordered) {
      const prior = previous.get(candidate.row.id);
      const isDone = snap.state.done[candidate.row.id] === true;
      const pinned = !isDone && !!(prior && prior.restoredAt && !['deferred', 'skipped', 'done'].includes(prior.status));
      if (isDone || candidate.reason === 'today' || pinned) {
        const level = candidate.reason === 'today' ? candidate.desiredLevel : (['minimum', 'standard', 'enhanced'].includes(prior?.level) ? prior.level : candidate.desiredLevel);
        const estimateMin = taskEstimate(candidate.row, level);
        const priorStatus = prior && CATCHUP_STATUSES.has(prior.status) ? prior.status : 'queued';
        const status = isDone ? 'done' : (priorStatus === 'done' ? 'queued' : priorStatus);
        selected.push({ taskId: candidate.row.id, originDay: candidate.row.day, reason: candidate.reason, desiredLevel: candidate.desiredLevel, level, estimateMin, status, deferredUntil: pinned ? '' : (prior?.deferredUntil || ''), startedAt: prior?.startedAt || '', completedAt: isDone ? (prior?.completedAt || snap.meta.doneAt?.[candidate.row.id] || today) : '', restoredAt: prior?.restoredAt || '' });
        spentMin += estimateMin;
        continue;
      }
      const levels = candidate.desiredLevel === 'minimum' ? ['minimum'] : candidate.desiredLevel === 'enhanced' ? ['enhanced', 'standard', 'minimum'] : ['standard', 'minimum'];
      let picked = null;
      for (const level of levels) {
        const estimateMin = taskEstimate(candidate.row, level);
        if (spentMin + estimateMin <= capacity) { picked = { ...candidate, level, estimateMin }; break; }
      }
      if (!picked) { if (candidate.reason !== 'overdue-review') overflow.push(candidate); continue; }
      const priorStatus = prior && CATCHUP_STATUSES.has(prior.status) ? prior.status : 'queued';
      const status = priorStatus === 'done' ? 'queued' : priorStatus;
      selected.push({ taskId: picked.row.id, originDay: picked.row.day, reason: picked.reason, desiredLevel: picked.desiredLevel, level: picked.level, estimateMin: picked.estimateMin, status, deferredUntil: prior?.deferredUntil || '', startedAt: prior?.startedAt || '', completedAt: status === 'done' ? (prior?.completedAt || today) : '', restoredAt: prior?.restoredAt || '' });
      spentMin += picked.estimateMin;
    }
    const catchItems = selected.filter(item => item.reason !== 'today');
    const handledItems = handled.map(item => ({ ...item }));
    const catchUp = { dateKey: today, generatedAt: Date.now(), capacityMin: capacity, spentMin, items: [...catchItems, ...handledItems], overflowCount: overflow.length, candidateCount: ordered.length };
    return { rows: selected.map(item => ({ ...rowsById.get(item.taskId), adaptive: item })), selected, overflow, catchUp, capacity, spentMin, remainingMin: Math.max(0, capacity - spentMin), overCapacityMin: Math.max(0, spentMin - capacity), candidateCount: ordered.length, backlogLimit, historyBacklogCount };
  }
  function persistCatchUp(meta, adaptive) {
    const next = adaptive?.catchUp || null;
    const signature = value => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return JSON.stringify(value || null);
      const copy = { ...value };
      delete copy.generatedAt;
      return JSON.stringify(copy);
    };
    if (signature(meta.catchUp) === signature(next)) return;
    meta.catchUp = next;
    writeMeta(meta);
  }
  function updateCatchUpStatus(id, status, fields = {}) {
    const meta = readMeta(), today = localDateKey();
    if (!meta.catchUp || meta.catchUp.dateKey !== today || !Array.isArray(meta.catchUp.items)) return;
    const item = meta.catchUp.items.find(entry => entry.taskId === id);
    if (!item || !CATCHUP_STATUSES.has(status)) return;
    item.status = status;
    Object.assign(item, fields);
    meta.catchUp.generatedAt = Date.now();
    writeMeta(meta);
  }
  function personalSnapshot() {
    const state = readState(), meta = readMeta(), day = currentDay(state), plan = planFor(day), todayRows = taskRowsForDay(day), total = totalStats(state), cats = categoryStats(state);
    const todayDone = todayRows.filter(row => state.done[row.id] === true).length;
    let examRemaining = null, schedule = '未设置考试日期', scheduleDelta = null;
    if (meta.examDate) {
      examRemaining = Math.max(0, dayDistance(localDateKey(), meta.examDate));
      const remainingPlan = Math.max(0, 60 - day + 1), available = examRemaining + 1;
      scheduleDelta = available - remainingPlan;
      schedule = scheduleDelta < 0 ? '落后 ' + Math.abs(scheduleDelta) + ' 天' : scheduleDelta > 0 ? '提前 ' + scheduleDelta + ' 天' : '按计划';
    }
    const snapshot = { state, meta, day, plan, todayRows, todayDone, todayTotal: todayRows.length, total, cats,
      examDate: meta.examDate, examRemaining, schedule, scheduleDelta,
      backlog: backlogRows(state, day), dueReviewCount: dueReviews(meta).length,
      note: typeof state.notes?.[day] === 'string' ? state.notes[day] : '' };
    snapshot.adaptive = buildAdaptivePlan(snapshot);
    return snapshot;
  }
  function modeRows(snap) {
    return snap.adaptive?.rows || snap.todayRows.slice();
  }
  function estimateMinutes(rows) {
    const counts = new Map();
    for (const row of rows) counts.set(row.category, (counts.get(row.category) || 0) + 1);
    return [...counts.entries()].reduce((sum, [key, count]) => {
      const category = CATEGORIES.find(item => item.key === key);
      const total = category ? category.estimate : 30;
      const all = Math.max(1, taskRowsForDay(personalSnapshot().day).filter(row => row.category === key).length);
      return sum + Math.round(total * count / all);
    }, 0);
  }
  function readReportSnapshot(at = Date.now()) {
    const stateStore = storage();
    const hasState = !!(stateStore && stateStore.getItem(STATE_KEY));
    const state = readState(), meta = readMeta(), day = currentDay(state), plan = planFor(day);
    const known = new Set(allTaskRows().map(row => row.id));
    const validDone = Object.entries(state.done).filter(([id, done]) => done === true && known.has(id));
    const categories = CATEGORIES.map(category => {
      const rows = allTaskRows().filter(row => row.category === category.key);
      const done = rows.filter(row => state.done[row.id] === true).length;
      return { key: category.key, label: category.label, done, total: rows.length, pct: rows.length ? Math.round(done / rows.length * 100) : 0 };
    });
    const todayRows = taskRowsForDay(day), todayDone = todayRows.filter(row => state.done[row.id] === true).length;
    const notes = Object.entries(state.notes).filter(([key, value]) => /^(?:[1-9]|[1-5]\d|60)$/.test(key) && typeof value === 'string' && value.trim())
      .slice(-60).map(([key, value]) => ({ day: Number(key), text: value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 600) }));
    const outputs = Object.entries(meta.outputs || {}).filter(([key, value]) => /^(?:[1-9]|[1-5]\d|60)$/.test(key) && value && typeof value === 'object')
      .slice(-14).map(([key, value]) => ({ day: Number(key), englishMinutes: Number(value.englishMinutes) || 0, englishScore: Number(value.englishScore) || 0, interviewMinutes: Number(value.interviewMinutes) || 0, interviewScore: Number(value.interviewScore) || 0, gap: typeof value.gap === 'string' ? value.gap.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 600) : '' }));
    const reviewItems = Object.entries(meta.review || {}).map(([id, raw]) => normalizeReviewItem(id, raw)).filter(Boolean);
    const reviewSummary = { due: reviewItems.filter(item => reviewDue(item)).length, active: reviewItems.filter(item => item.status === 'active').length, completed: reviewItems.filter(item => item.status === 'completed').length, slotsDone: reviewItems.reduce((sum, item) => sum + item.slots.filter(slot => slot.status !== 'pending').length, 0), totalSlots: reviewItems.length * REVIEW_INTERVALS.length };
    const catchUp = meta.catchUp && typeof meta.catchUp === 'object' ? { dateKey: reviewDate(meta.catchUp.dateKey), capacityMin: Number(meta.catchUp.capacityMin) || 0, spentMin: Number(meta.catchUp.spentMin) || 0, remainingMin: Math.max(0, (Number(meta.catchUp.capacityMin) || 0) - (Number(meta.catchUp.spentMin) || 0)), overflowCount: Number(meta.catchUp.overflowCount) || 0, queuedCount: Array.isArray(meta.catchUp.items) ? meta.catchUp.items.filter(item => item && ['queued', 'started'].includes(item.status)).length : 0 } : null;
    const total = allTaskRows().length;
    return { version: 1, persisted: hasState, exportedAt: new Date(at).toISOString(), startDate: state.startDate,
      selectedDay: state.activeDay, currentDay: { day, phase: plan?.phase || '', theme: plan?.theme || '', done: todayDone, total: todayRows.length, pct: todayRows.length ? Math.round(todayDone / todayRows.length * 100) : 0 },
      total: { done: validDone.length, total, pct: total ? Math.round(validDone.length / total * 1000) / 10 : 0 }, categories, notes, outputs, reviewSummary, catchUp,
      examDate: meta.examDate || '', loadMode: meta.loadMode, dailyCapacityMin: meta.dailyCapacityMin, reviewDue: dueReviews(meta).length };
  }
  function logPersonalEvent(id, done, review) {
    try {
      if (typeof journalRecord === 'function') journalRecord('plan', { plan: 'personal60', code: id, done: !!done, ...(review ? { review } : {}) });
    } catch {}
  }
  function setTaskDone(id, done, options = {}) {
    if (typeof id !== 'string' || !/^d(?:[1-9]|[1-5]\d|60)-(?:machine|acwing|interview|english|review)-\d{1,2}$/.test(id)) return false;
    const state = readState(), meta = readMeta(), next = !!done;
    const stateChanged = state.done[id] !== next;
    state.done[id] = next;
    if (!meta.doneAt || typeof meta.doneAt !== 'object') meta.doneAt = {};
    if (next) meta.doneAt[id] = localDateKey(); else delete meta.doneAt[id];
    if (!options.skipState || stateChanged) writeState(state);
    writeMeta(meta);
    updateCatchUpStatus(id, next ? 'done' : 'queued', next ? { completedAt: localDateKey() } : { completedAt: '' });
    if (!options.skipLog) logPersonalEvent(id, next);
    if (options.syncFrame !== false) syncFrameTask(id, next);
    if (options.refresh !== false && document.body.dataset.tab === 'home') refreshHomePreserveScroll();
    return true;
  }
  function recordReview(id, result) {
    if (!TASK_ID_RE.test(id) || !Object.prototype.hasOwnProperty.call(REVIEW_RESULTS, result)) return false;
    const meta = readMeta(), today = localDateKey(), previous = normalizeReviewItem(id, meta.review[id]) || createReviewItem(today);
    if (previous.status === 'completed') Object.assign(previous, createReviewItem(today));
    const slot = reviewCurrentSlot(previous);
    if (!slot) return false;
    const currentStage = previous.stage;
    slot.result = result;
    slot.doneAt = result === 'again' ? null : today;
    if (result === 'again') {
      slot.status = 'pending';
      slot.dueDate = addDays(today, 1);
      previous.lapses = Math.min(999, previous.lapses + 1);
    } else {
      slot.status = 'done';
      if (previous.stage < REVIEW_INTERVALS.length - 1) {
        previous.stage++;
        const next = reviewCurrentSlot(previous);
        next.status = 'pending';
        next.result = null;
        next.doneAt = null;
        next.dueDate = addDays(previous.anchorDate, next.offsetDays);
        if (next.dueDate <= today) next.dueDate = addDays(today, 1);
      } else {
        previous.stage = REVIEW_INTERVALS.length;
        previous.status = 'completed';
      }
    }
    previous.updatedAt = Date.now();
    const currentLevel = reviewResultLevel(result);
    meta.review[id] = { ...previous, level: currentLevel || 'fuzzy', due: reviewCurrentSlot(previous)?.dueDate || '', stage: previous.stage };
    writeMeta(meta);
    logPersonalEvent(id, readState().done[id] === true, result);
    decorateCurrentFrame();
    if (document.body.dataset.tab === 'home') refreshHomePreserveScroll();
    return true;
  }
  function setReview(id, level) {
    const result = level === 'hard' ? 'again' : level === 'fuzzy' ? 'hard' : level === 'mastered' ? 'good' : level;
    return recordReview(id, result);
  }
  function saveOutput(day, field, value) {
    const meta = readMeta(), key = String(day);
    if (!meta.outputs[key] || typeof meta.outputs[key] !== 'object') meta.outputs[key] = {};
    if (/Minutes$/.test(field) || /Score$/.test(field)) {
      const n = Number(value); meta.outputs[key][field] = Number.isFinite(n) ? Math.max(0, Math.min(/Score$/.test(field) ? 5 : 240, Math.round(n))) : 0;
    } else meta.outputs[key][field] = String(value || '').slice(0, 600);
    meta.outputs[key].updatedAt = Date.now(); writeMeta(meta);
    window.setTimeout(() => { if (document.body.dataset.tab === 'home') renderPersonalDashboard(); }, 50);
  }
  function setLoadMode(mode) {
    if (!['minimum', 'standard', 'intensive'].includes(mode)) return;
    const meta = readMeta(); meta.loadMode = mode; writeMeta(meta);
    if (document.body.dataset.tab === 'home') refreshHomePreserveScroll(); else decorateCurrentFrame();
  }
  function setDailyCapacity(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return false;
    const meta = readMeta(); meta.dailyCapacityMin = Math.max(CAPACITY_MIN, Math.min(CAPACITY_MAX, Math.round(n))); writeMeta(meta);
    if (document.body.dataset.tab === 'home') refreshHomePreserveScroll(); else decorateCurrentFrame();
    return true;
  }
  function setExamDate(value) {
    const meta = readMeta(); meta.examDate = /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : ''; writeMeta(meta);
    if (document.body.dataset.tab === 'home') refreshHomePreserveScroll();
  }
  function syncFrameTask(id, done) {
    try {
      const frame = document.getElementById('wb-personal-plan-frame'), doc = frame?.contentDocument;
      const input = doc?.querySelector('input[data-task="' + (window.CSS?.escape ? CSS.escape(id) : id) + '"]');
      if (!input || input.checked === done) return;
      input.checked = done;
      const event = new Event('change', { bubbles: true }); event.__wbFromOuter = true; input.dispatchEvent(event);
    } catch {}
  }
  function focusStart(minutes = 25) {
    if (typeof wbFocusStart === 'function') wbFocusStart(minutes);
    else if (typeof wbOpenPersonalPlan === 'function') wbOpenPersonalPlan();
  }
  function openDay(day) {
    pendingOpenDay = Math.max(1, Math.min(60, Number(day) || 1));
    pendingOpenAttempts = 0;
    window.wbPlanMode = 'personal';
    if (problemNavigation.tab === 'plan') window.wbRenderPlan(); else switchTab('plan');
    window.setTimeout(() => clickPendingDay(), 60);
  }
  function clickPendingDay() {
    if (pendingOpenDay == null) return;
    const frame = document.getElementById('wb-personal-plan-frame'), doc = frame?.contentDocument;
    if (!doc) {
      if (++pendingOpenAttempts > 80) { pendingOpenDay = null; pendingOpenAttempts = 0; }
      else window.setTimeout(clickPendingDay, 120);
      return;
    }
    const button = doc.querySelector('[data-day="' + pendingOpenDay + '"]');
    if (button) { const day = pendingOpenDay; pendingOpenDay = null; pendingOpenAttempts = 0; button.click(); return; }
    if (++pendingOpenAttempts > 80) { pendingOpenDay = null; pendingOpenAttempts = 0; return; }
    window.setTimeout(clickPendingDay, 120);
  }
  let pendingOpenDay = null, pendingOpenAttempts = 0;
  function reviewLabel(item) {
    const normalized = item && item.slots ? item : null;
    if (!normalized) return '未安排复习 · 点击结果开始 1-2-4-7';
    if (normalized.status === 'completed') return '4/4 槽位已完成';
    const slot = reviewCurrentSlot(normalized);
    return '第 ' + (normalized.stage + 1) + '/4 槽 · ' + (slot?.dueDate || '待安排') + (reviewDue(normalized) ? ' · 今日到期' : '');
  }
  function reviewDots(item) {
    const normalized = item && item.slots ? item : null;
    return '<span class="pp-review-dots" aria-hidden="true">' + REVIEW_INTERVALS.map((offset, index) => '<i class="' + (normalized && normalized.slots[index]?.status !== 'pending' ? 'done' : (normalized && normalized.stage === index ? 'current' : '')) + '" title="' + offset + ' 天"></i>').join('') + '</span>';
  }
  function outputFor(meta, day) { return meta.outputs?.[String(day)] && typeof meta.outputs[String(day)] === 'object' ? meta.outputs[String(day)] : {}; }
  function catchUpReasonLabel(reason) { return reason === 'overdue-review' ? '到期复习' : reason === 'exam-risk' ? '考试风险' : reason === 'missed' ? '历史积压' : '今日计划'; }
  function catchUpLevelLabel(level) { return level === 'enhanced' ? '强化' : level === 'minimum' ? '最低' : '标准'; }
  function catchUpStatusLabel(status) { return status === 'started' ? '进行中' : status === 'deferred' ? '已延至明日' : status === 'done' ? '已完成' : status === 'skipped' ? '已跳过' : '待开始'; }
  function catchUpAction(id, action) {
    if (!TASK_ID_RE.test(id)) return false;
    if (action === 'done') setTaskDone(id, true, { refresh: false });
    else if (action === 'deferred') updateCatchUpStatus(id, 'deferred', { deferredUntil: addDays(localDateKey(), 1) });
    else if (action === 'started') updateCatchUpStatus(id, 'started', { startedAt: Date.now() });
    else if (action === 'skipped') updateCatchUpStatus(id, 'skipped', {});
    else if (action === 'restore' || action === 'queued') updateCatchUpStatus(id, 'queued', { deferredUntil: '', restoredAt: Date.now() });
    else return false;
    if (document.body.dataset.tab === 'home') refreshHomePreserveScroll();
    return true;
  }
  function outputForm(snap) {
    const value = outputFor(snap.meta, snap.day);
     return '<details class="pp-output"><summary>记录今日面试和英语产物</summary>' +
      '<div class="pp-output-grid"><label>英语分钟<input type="number" min="0" max="240" value="' + (Number(value.englishMinutes) || 0) + '" onchange="wbPersonalSaveOutput(' + snap.day + ',\'englishMinutes\',this.value)"></label>' +
      '<label>英语完成度<input type="number" min="0" max="5" value="' + (Number(value.englishScore) || 0) + '" onchange="wbPersonalSaveOutput(' + snap.day + ',\'englishScore\',this.value)"></label>' +
      '<label>面试分钟<input type="number" min="0" max="240" value="' + (Number(value.interviewMinutes) || 0) + '" onchange="wbPersonalSaveOutput(' + snap.day + ',\'interviewMinutes\',this.value)"></label>' +
      '<label>面试完成度<input type="number" min="0" max="5" value="' + (Number(value.interviewScore) || 0) + '" onchange="wbPersonalSaveOutput(' + snap.day + ',\'interviewScore\',this.value)"></label></div>' +
      '<label class="pp-output-wide">内容缺口或表达问题<textarea rows="2" maxlength="600" onchange="wbPersonalSaveOutput(' + snap.day + ',\'gap\',this.value)" placeholder="记录一个最该补的内容点和一个表达问题">' + esc(value.gap || '') + '</textarea></label></details>';
  }
  function renderReviewQueue(snap, rows) {
    const rowsById = new Map(allTaskRows().map(row => [row.id, row]));
    const rowIds = new Set(rows.map(row => row.id));
    const catchItems = snap.adaptive?.catchUp?.items || [];
    const handledIds = new Set(catchItems.filter(item => item.status === 'deferred' || item.status === 'skipped').map(item => item.taskId));
    const due = dueReviews(snap.meta).filter(([id]) => rowsById.has(id) && !rowIds.has(id) && !handledIds.has(id));
    if (!due.length) return '';
    due.sort((a, b) => (reviewCurrentSlot(a[1])?.dueDate || '').localeCompare(reviewCurrentSlot(b[1])?.dueDate || '') || a[0].localeCompare(b[0]));
    const shown = due.slice(0, 8);
    const items = shown.map(([id, item]) => {
      const row = rowsById.get(id);
      const buttons = Object.entries(REVIEW_RESULTS).map(([result, text]) =>
        '<button type="button" data-review-result="' + result + '" aria-label="' + esc(text) + '" onclick="wbPersonalRecordReview(\'' + id + '\',\'' + result + '\')">' + esc(text) + '</button>').join('');
      return '<div class="pp-review-queue-row"><div class="pp-review-queue-copy"><span class="pp-review-queue-meta">D' + row.day + ' · ' + esc(row.label) + '</span><b>' + esc(row.text) + '</b><small>' + reviewDots(item) + '<span>' + esc(reviewLabel(item)) + '</span></small></div>' +
        '<div class="pp-review-queue-actions" role="group" aria-label="记录 ' + esc(row.text) + ' 的复习结果">' + buttons + '</div></div>';
    }).join('');
    const rest = due.length > shown.length ? '<small class="wb-muted">还有 ' + (due.length - shown.length) + ' 项到期复习，可在计划页逐项处理。</small>' : '';
    return '<details class="pp-review-queue" open><summary>到期复习 <b>' + due.length + '</b> 项</summary>' + items + rest + '</details>';
  }
  function renderHandledCatchUp(items, rowsById) {
    if (!items.length) return '';
    return '<div class="pp-handled"><div class="pp-handled-head"><b>今日已延后 / 跳过 ' + items.length + ' 项</b><span>不占今日容量，可恢复</span></div>' +
      items.map(item => '<div class="pp-handled-row"><span>D' + item.originDay + ' · ' + esc(catchUpStatusLabel(item.status)) + '</span><b>' + esc(rowsById.get(item.taskId)?.text || item.taskId) + '</b>' +
        '<button type="button" onclick="wbPersonalCatchUpAction(\'' + item.taskId + '\',\'restore\')">恢复今日</button></div>').join('') + '</div>';
  }
  function renderExecutionCard(animate) {
    const anchor = document.getElementById('wb-personal-plan-card');
    if (!anchor) return;
    document.getElementById('wb-personal-today')?.remove();
    const snap = personalSnapshot(), adaptive = snap.adaptive, rows = modeRows(snap), estimates = adaptive.spentMin, allDone = snap.todayDone === snap.todayTotal;
    const rowsById = new Map(allTaskRows().map(row => [row.id, row]));
    persistCatchUp(snap.meta, adaptive);
    const modeButtons = Object.entries(LOAD_LABELS).map(([key, label]) => '<button type="button" class="pp-load-btn' + (snap.meta.loadMode === key ? ' on' : '') + '" aria-pressed="' + (snap.meta.loadMode === key) + '" onclick="wbPersonalSetLoadMode(\'' + key + '\')">' + label + '</button>').join('');
    const rowsHtml = rows.map(row => {
      const review = normalizeReviewItem(row.id, snap.meta.review[row.id]);
      const adaptiveInfo = row.adaptive ? catchUpReasonLabel(row.adaptive.reason) + ' · ' + catchUpLevelLabel(row.adaptive.level) + ' · ' + row.adaptive.estimateMin + ' 分钟' : '';
      return '<label class="pp-exec-row kind-' + esc(row.category) + (snap.state.done[row.id] === true ? ' done' : '') + '"><input type="checkbox" data-pp-home-task="' + esc(row.id) + '" aria-label="完成 ' + esc(row.label + '：' + row.text) + '" ' + (snap.state.done[row.id] === true ? 'checked' : '') + ' onchange="wbPersonalToggleTask(this.dataset.ppHomeTask,this.checked)"><span class="pp-exec-kind">' + esc(row.label) + '</span><span class="pp-exec-copy"><b>' + esc(row.text) + '</b><small>' + esc(adaptiveInfo) + (adaptiveInfo && review ? ' · ' : '') + (review ? reviewDots(review) + '<span class="pp-review-inline-label">' + esc(reviewLabel(review)) + '</span>' : '可安排 1-2-4-7 复习') + '</small></span></label>';
    }).join('');
    const catchItems = adaptive.catchUp.items || [];
    const activeCatch = catchItems.filter(item => item.status === 'queued' || item.status === 'started');
    const handledCatch = catchItems.filter(item => item.status === 'deferred' || item.status === 'skipped');
    const historyBacklogCount = adaptive.historyBacklogCount || 0;
    const backlogHtml = activeCatch.length || handledCatch.length || adaptive.overflow.length || historyBacklogCount
      ? '<details class="pp-backlog"><summary>补做队列 <b>' + activeCatch.length + '</b> 项 · 溢出 <b>' + adaptive.overflow.length + '</b> 项' + (handledCatch.length ? ' · 已延后/跳过 <b>' + handledCatch.length + '</b> 项' : '') + (historyBacklogCount ? ' · 历史积压 <b>' + historyBacklogCount + '</b> 项' : '') + '</summary>' +
        activeCatch.slice(0, 8).map(item => '<div class="pp-backlog-row"><button type="button" class="pp-backlog-open" onclick="wbPersonalOpenDay(' + item.originDay + ')"><span>D' + item.originDay + ' · ' + esc(catchUpReasonLabel(item.reason)) + ' · ' + esc(catchUpLevelLabel(item.level)) + ' · ' + item.estimateMin + ' 分钟</span><b>' + esc(rowsById.get(item.taskId)?.text || item.taskId) + '</b></button><div class="pp-backlog-actions"><span>' + esc(catchUpStatusLabel(item.status)) + '</span><button type="button" onclick="wbPersonalCatchUpAction(\'' + item.taskId + '\',\'started\')">开始</button><button type="button" onclick="wbPersonalCatchUpAction(\'' + item.taskId + '\',\'deferred\')">明日</button><button type="button" onclick="wbPersonalCatchUpAction(\'' + item.taskId + '\',\'done\')">完成</button><button type="button" onclick="wbPersonalCatchUpAction(\'' + item.taskId + '\',\'skipped\')">跳过</button></div></div>').join('') +
        (activeCatch.length > 8 ? '<small class="wb-muted">还有 ' + (activeCatch.length - 8) + ' 项待开始，可在计划页查看。</small>' : '') +
        renderHandledCatchUp(handledCatch, rowsById) +
        (adaptive.overflow.length ? '<small class="wb-muted">还有 ' + adaptive.overflow.length + ' 项未装入今日容量，明天会在补做评估中重新排序。</small>' : '') +
        (historyBacklogCount ? '<small class="wb-muted pp-history-note">另有 ' + historyBacklogCount + ' 项历史积压未纳入自动补做（更早、超出每日评估上限，或当前负荷模式未开启补做），可在计划页逐日处理。</small>' : '') + '</details>'
      : '<div class="pp-no-backlog">之前天数没有积压任务 ✓</div>';
    const reviewQueueHtml = renderReviewQueue(snap, rows);
    const overHtml = adaptive.overCapacityMin > 0 ? '<div class="pp-overcap" role="status">今日任务已超出容量 <b>' + adaptive.overCapacityMin + '</b> 分钟；补做项不会挤占今日任务，可切换最低完成或提高基础容量。</div>' : '';
    const stats = [
      ['日容量', adaptive.capacity, '分钟'],
      ['已安排', estimates, '分钟'],
      ['剩余', adaptive.remainingMin, '分钟'],
      ['补做溢出', adaptive.overflow.length, '项'],
      ['到期复习', snap.dueReviewCount, '项']
    ];
    const summaryHtml = '<div class="pp-exec-summary" role="group" aria-label="今日容量摘要">' + stats.map(([label, value, unit]) => '<div class="pp-exec-stat"><span class="pp-exec-stat-label">' + label + '</span><b>' + value + '</b><small>' + unit + '</small></div>').join('') + '</div>';
    const examHtml = '<div class="pp-exam-row"><label>考试日期<input type="date" value="' + esc(snap.examDate) + '" onchange="wbPersonalSetExamDate(this.value)"></label><span>' + (snap.examRemaining === null ? '设置日期后显示倒计时' : '剩余 ' + snap.examRemaining + ' 天 · ' + snap.schedule) + '</span></div>';
    const dayHint = snap.day === 60 ? (allDone ? '60 天计划已完成，可以进入轻量保持和考前收束。' : '今天是 Day 60，优先完成最后的收束任务。') : LOAD_HINTS[snap.meta.loadMode];
    const html = '<section class="wb-card pp-exec-card' + (animate ? ' pp-enter' : '') + '" id="wb-personal-today"><div class="wb-card-head"><div><h2>今日执行台</h2><p class="wb-muted">Day ' + snap.day + ' · ' + esc(snap.plan.theme) + '</p></div><span class="np-pill">完成 ' + snap.todayDone + ' / ' + snap.todayTotal + ' 项</span></div>' +
      '<div class="pp-load-row"><span>今日负荷</span><div class="pp-load-buttons">' + modeButtons + '</div><label class="pp-capacity">基础容量<input type="number" min="60" max="720" step="10" value="' + snap.meta.dailyCapacityMin + '" onchange="wbPersonalSetDailyCapacity(this.value)">分钟</label><span class="pp-load-hint">' + esc(dayHint) + '</span></div>' +
      summaryHtml + '<div class="pp-capacity-track" role="progressbar" aria-label="今日容量使用" aria-valuemin="0" aria-valuemax="' + adaptive.capacity + '" aria-valuenow="' + Math.min(estimates, adaptive.capacity) + '"><i style="width:' + Math.min(100, Math.round(estimates / Math.max(1, adaptive.capacity) * 100)) + '%"></i></div>' + overHtml +
      '<div class="pp-exec-list">' + rowsHtml + '</div>' + reviewQueueHtml + backlogHtml + outputForm(snap) + examHtml +
      '<div class="pp-exec-actions"><button type="button" class="primary" onclick="wbPersonalOpenDay(' + snap.day + ')">打开 Day ' + snap.day + '</button><button type="button" class="tchip" onclick="wbPersonalFocusStart(25)">开始 25 分钟专注</button><button type="button" class="tchip" onclick="wbPersonalFocusStart(' + Math.max(25, Math.min(60, estimates)) + ')">按今日负荷专注</button></div></section>';
    anchor.insertAdjacentHTML('afterend', html);
  }
  function renderPersonalDashboard(animate) {
    const anchor = document.getElementById('wb-personal-today');
    if (!anchor) return;
    document.getElementById('wb-personal-weekly')?.remove();
    const snap = personalSnapshot(), today = new Date(localDateKey() + 'T00:00:00'), keys = [];
    for (let i = 6; i >= 0; i--) keys.push(localDateKey(new Date(today.getTime() - i * 86400000)));
    const rowsById = new Map(allTaskRows().map(row => [row.id, row]));
    const weekEntries = Object.entries(snap.meta.doneAt || {}).filter(([id, date]) => rowsById.has(id) && keys.includes(date));
    const doneByDay = keys.map(key => weekEntries.filter(([, date]) => date === key).length);
    const weekCatDone = Object.fromEntries(CATEGORIES.map(category => [category.key, 0]));
    for (const [id] of weekEntries) {
      const row = rowsById.get(id);
      if (row && Object.prototype.hasOwnProperty.call(weekCatDone, row.category)) weekCatDone[row.category]++;
    }
    let focusMinutes = 0;
    try {
      const events = typeof OJJournal !== 'undefined' ? OJJournal.read(storage()) : [];
      focusMinutes = events.filter(ev => ev && ev.k === 'focus' && Number.isFinite(Number(ev.t)) && keys.includes(localDateKey(new Date(Number(ev.t))))).reduce((sum, ev) => sum + Math.max(0, Math.round(Number(ev.minutes) || 0)), 0);
    } catch {}
    const outputs = Object.values(snap.meta.outputs || {}).filter(item => item && Number.isFinite(Number(item.updatedAt)) && Date.now() - Number(item.updatedAt) <= 7 * 86400000).length;
    const activeDays = doneByDay.filter(value => value > 0).length;
    const cats = Object.entries(snap.cats).map(([key, stat]) => '<div class="pp-week-cat"><span>' + esc(CATEGORIES.find(item => item.key === key)?.label || key) + '</span><b>' + stat.done + ' / ' + stat.total + '</b><i><em style="width:' + stat.pct + '%"></em></i></div>').join('');
     const weekTotal = doneByDay.reduce((sum, value) => sum + value, 0);
     const maxBar = Math.max(1, ...doneByDay);
     const bars = doneByDay.map((value, index) => '<div class="pp-week-bar' + (value > 0 ? '' : ' zero') + '" title="' + keys[index] + ' · ' + value + ' 项"><i style="height:' + (value > 0 ? Math.max(4, Math.round(value / maxBar * 100)) : 0) + '%"></i><span>' + keys[index].slice(5) + '</span></div>').join('');
    const weakest = CATEGORIES.slice().sort((a, b) => (weekCatDone[a.key] || 0) - (weekCatDone[b.key] || 0) || snap.cats[a.key].pct - snap.cats[b.key].pct)[0];
    const weakestStat = weakest ? snap.cats[weakest.key] : null;
     const weekBars = '<div class="pp-week-bars' + (weekTotal === 0 ? ' is-empty' : '') + '">' + (weekTotal === 0 ? '<span class="pp-week-empty">完成任务后会显示每日推进</span>' : '') + bars + '</div>';
     const html = '<section class="wb-card pp-week-card' + (animate ? ' pp-enter' : '') + '" id="wb-personal-weekly"><div class="wb-card-head"><h2>个人计划周检视</h2><span class="np-pill">最近 7 天</span></div><div class="pp-week-facts"><div><b>' + weekTotal + '</b><span>完成任务</span></div><div><b>' + focusMinutes + '</b><span>专注分钟</span></div><div><b>' + outputs + '</b><span>产物记录</span></div><div><b>' + activeDays + '</b><span>活跃天数</span></div></div>' + weekBars + '<div class="pp-week-cats">' + cats + '</div><p class="wb-muted pp-week-note">近 7 天推进最少：' + esc(weakest?.label || '当前分类') + '（' + (weekCatDone[weakest?.key] || 0) + ' 项，累计 ' + (weakestStat?.done || 0) + '/' + (weakestStat?.total || 0) + '）。计划总完成 ' + snap.total.done + ' / ' + snap.total.total + '（' + snap.total.pct + '%）。</p></section>';
    anchor.insertAdjacentHTML('afterend', html);
  }
  let homeIntroPlayed = false;
  function renderHomeExtras() {
    const animate = !homeIntroPlayed;
    renderExecutionCard(animate);
    renderPersonalDashboard(animate);
    if (document.getElementById('wb-personal-today')) homeIntroPlayed = true;
  }

  function frameStyle(doc) {
    if (doc.getElementById('wb-pp-enhanced-style')) return;
    const style = doc.createElement('style'); style.id = 'wb-pp-enhanced-style';
     style.textContent = '.pp-enhanced-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 14px;padding:10px 12px;border:1px solid #b9d2f5;border-radius:12px;background:#f6faff;color:#24476b;font-size:12px}.pp-toolbar-title{font-weight:700;color:#173d6b}.pp-toolbar-meta{color:#49647f}.pp-enhanced-toolbar button{border:1px solid #a8c7f4;border-radius:8px;background:#fff;color:#164da4;padding:5px 9px;font:inherit;cursor:pointer}.pp-enhanced-toolbar button:hover{background:#eaf3ff}.pp-enhanced-toolbar button:focus-visible{outline:2px solid #2b74c8;outline-offset:2px}.pp-enhanced-toolbar .pp-toolbar-status{margin-left:auto;color:#49647f}.pp-review-actions{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:6px}.pp-review-state{color:#49647f;font-size:11px}.pp-review-dots{display:inline-flex;gap:3px;align-items:center}.pp-review-dots i{display:block;width:6px;height:6px;border-radius:50%;background:#d1dce8}.pp-review-dots i.current{background:#2b74c8;box-shadow:0 0 0 2px #d8e9fb}.pp-review-dots i.done{background:#4da778}.pp-review-actions button{padding:3px 6px;border:1px solid #cbd8e8;border-radius:6px;background:#fff;color:#24476b;font-size:10px;cursor:pointer}.pp-review-actions button:hover{border-color:#6c9fe7;background:#edf5ff}.pp-review-actions button:focus-visible{outline:2px solid #2b74c8;outline-offset:2px}.task.pp-review-hard{border-color:#f0b6a5;background:#fff9f7}.task.pp-review-fuzzy{border-color:#e7cf84;background:#fffdf5}.task.pp-review-mastered{border-color:#9ed4b2;background:#f7fff9}.pp-day60-banner{margin:0 0 14px;padding:10px 12px;border-radius:10px;background:#fff8e6;border:1px solid #ead18c;color:#6b4d00;font-size:13px}';
    style.textContent += `
      :root{--bg:#f5f7fb;--line:#e3e8f0;--muted:#6b7a90;--ink:#1d2b3a;--shadow:0 4px 14px rgba(16,42,67,.05);--radius:14px;--blue:#2563eb;--blue-soft:#eef4ff;--pp-ease-out:cubic-bezier(.22,1,.36,1);--pp-ease-spring:cubic-bezier(.34,1.56,.64,1)}
      body{font-size:15px;background:#f5f7fb}
      .shell{width:calc(100% - 24px);padding:16px 0 32px}
      .hero{padding:20px;border-radius:16px;gap:14px;box-shadow:0 10px 24px rgba(16,42,67,.12);grid-template-columns:minmax(0,1.5fr) minmax(260px,1fr)}
      .hero::after{display:none}
      .eyebrow{font-size:11px;margin-bottom:4px;letter-spacing:.12em;color:#b9e6ff}
      .hero h1{font-size:clamp(24px,3vw,34px);letter-spacing:-.03em}
      .hero-subtitle{font-size:13.5px;line-height:1.55;margin-top:8px;max-width:680px}
      .hero-actions{margin-top:14px;gap:8px}
      .hero .button{min-height:32px;padding:6px 11px;font-size:12px}
      .hero-side{gap:8px}
      .hero-stat{padding:10px 12px;border-radius:11px}
      .hero-stat strong{font-size:18px}
      .hero-stat span{font-size:11px;margin-top:4px}
       .toolbar{padding:7px 9px;margin:9px 0 12px;border-radius:10px;gap:6px;box-shadow:none;background:#fbfcfe}
       .toolbar-group{gap:5px}
       .toolbar-label{font-size:10.5px;font-weight:700}
      .button,.select,.search{min-height:32px;padding:5px 9px;border-radius:8px;font-size:12px}
      .button{font-weight:650;transition:background .2s var(--pp-ease-out),border-color .2s var(--pp-ease-out),color .2s var(--pp-ease-out),transform .18s var(--pp-ease-spring)}
      .button:hover{transform:none;box-shadow:none;border-color:#b7c7da}
      .button:active{transform:scale(.97)}
       .search{min-width:180px;flex:1 1 200px}
       .date-input{width:124px}
       .summary-grid{gap:10px;margin-bottom:12px}
      .metric{padding:12px 14px;border-radius:12px;box-shadow:none}
      .metric-label{font-size:11px}
      .metric-value{font-size:22px;margin-top:2px}
      .metric-note{font-size:11.5px;margin-top:2px}
      .metric-icon{width:30px;height:30px;border-radius:9px;font-size:13px}
      .metric .progress{margin-top:9px;height:6px}
      .progress>span{transition:width .45s var(--pp-ease-out)}
       .brief{gap:12px;align-items:start;grid-auto-rows:max-content}
       .brief-card{align-self:start;width:100%}
       .brief-card:first-child{padding-bottom:13px}
       .brief-card:last-child{padding-bottom:13px}
      .brief-card{padding:14px 16px}
      .panel-title{font-size:16px}
      .panel-subtitle{font-size:12px}
      .brief-list{gap:8px;margin-top:10px}
      .brief-item{padding:10px;border-radius:10px;background:#fbfdff}
      .brief-item b{font-size:12.5px}
      .brief-item span{font-size:11.5px}
      .resource-list{gap:6px;margin-top:10px}
      .resource-link{padding:8px 10px;border-radius:8px;font-size:12.5px}
      .resource-link small{font-size:11px}
       .layout{gap:14px}
       @media (min-width:781px){.layout{grid-template-columns:288px minmax(0,1fr)}}
        .sidebar{padding:12px;border-radius:12px;box-shadow:none}
        @media (min-width:781px){
          .sidebar{padding:4px 14px 0 0;border:0;border-right:1px solid #dfe6ef;border-radius:0;background:transparent}
          .sidebar-head{padding-right:1px}
          .phase-filter{background:transparent}
        }
      .sidebar-head{margin-bottom:10px}
      .sidebar-head h2{font-size:15px}
      .sidebar-head span{font-size:11px}
      .phase-filter{margin-bottom:10px;min-height:30px;font-size:11.5px}
      .day-list{gap:4px}
      .day-button{padding:7px 8px;border-radius:9px;grid-template-columns:38px 1fr auto;gap:8px}
      .day-number{font-size:11px}
      .day-theme{font-size:12px}
      .day-pct{font-size:11px}
      .day-mini-progress{height:3px}
      .day-card{padding:16px;margin-bottom:12px;border-radius:12px;box-shadow:none}
      .day-card-head{padding-bottom:12px;gap:12px}
      .day-card h2{font-size:clamp(20px,2.5vw,28px);margin-top:4px}
      .day-card-intro{font-size:12px;margin-top:4px}
      .day-head-progress{min-width:160px;padding:10px;border-radius:10px}
      .day-head-progress strong{font-size:15px}
      .category-grid{gap:10px;margin-top:12px}
      .category{padding:12px;border-radius:11px;border-top-width:3px}
      .category-head{margin-bottom:8px}
      .task-list{gap:5px}
      .task{padding:7px 8px;border-radius:8px;gap:8px;transition:background .2s var(--pp-ease-out),transform .18s var(--pp-ease-spring)}
      .task:hover{transform:translateY(-1px)}
      .task-text{font-size:12.5px;line-height:1.5}
      .task input{width:16px;height:16px}
      .notes{margin-top:10px;padding-top:10px}
      .notes label{font-size:11.5px}
       .materials{padding:0;margin-top:16px;border:0;border-radius:0;background:transparent;box-shadow:none}
       .materials-head{gap:12px;padding:0 2px 9px;border-bottom:1px solid #dfe6ef}
       .materials-head .phase-tag{background:#f8fafc}
       .material-tabs{gap:2px;margin-top:0;padding:5px 0 0;border-bottom:1px solid #dfe6ef}
       .material-tab{padding:7px 10px;border:0;border-bottom:2px solid transparent;border-radius:0;background:transparent;color:#60738a;font-size:12px;transition:background .2s var(--pp-ease-out),border-color .2s var(--pp-ease-out),color .2s var(--pp-ease-out)}
       .material-tab:hover{background:transparent;border-bottom-color:#b9d0f5;color:#164da4}
       .material-tab:focus-visible{outline:2px solid #6aa2f7;outline-offset:2px}
       .material-tab.active{background:transparent;border-bottom-color:#2563eb;color:#164da4}
       #materialsContent > .material-block:first-child{padding:8px 2px 10px;border:0;border-bottom:1px solid #edf1f5;border-radius:0;background:transparent}
       #materialsContent > .material-block:first-child h3{font-size:15px}
       #materialsContent > .material-block:first-child p{margin-top:4px;font-size:12px}
       #materialsContent > .material-block:not(:first-child){margin-top:14px;padding:12px 2px 0;border:0;border-top:1px solid #dfe6ef;border-radius:0;background:transparent}
       #materialsContent > .material-block:not(:first-child) h3{font-size:14px}
       #materialsContent > .material-block:not(:first-child) p{font-size:12px}
       #materialsContent > .material-block:not(:first-child) .source-list{gap:5px;margin-top:9px}
       #materialsContent > .material-block:not(:first-child) .source-list a{padding:8px 10px;border-radius:8px;background:#f8fafc}
       .material-layout{gap:12px;margin-top:12px}
       .material-layout > .material-block{padding:12px 0 0;border:0;border-top:1px solid #dfe6ef;border-radius:0;background:transparent}
       .material-layout > .material-block h3{font-size:15px}
       .material-layout > .material-block p{margin-top:5px;font-size:12px}
       .framework-list,.subject-list{gap:6px;margin-top:10px}
       .framework-item,.subject-item{padding:9px 10px;border:0;border-left:2px solid #e1e8f0;border-radius:8px;background:#f8fafc}
       .framework-item b,.subject-item b{font-size:13px}
       .framework-item span,.subject-item span{margin-top:3px;font-size:12px}
       .question-grid{gap:8px;margin-top:11px}
       .materials > .material-block{margin-top:14px!important;padding:12px 2px 0;border:0;border-top:1px solid #dfe6ef;border-radius:0;background:transparent}
       .materials > .material-block h3{font-size:14px}
       .materials > .material-block p{font-size:12px}
       .materials > .material-block .source-list{gap:5px;margin-top:9px}
       .materials > .material-block .source-list a{padding:8px 10px;border-radius:8px;background:#f8fafc}
       .question-card{padding:10px;border-radius:10px}
      .question-card b{font-size:12.5px}
      .question-card span{font-size:11.5px}
       .pp-enhanced-toolbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 8px;padding:7px 9px;border:1px solid #d8e2ee;border-left:3px solid #2563eb;border-radius:10px;background:#f7faff;color:#4d627a;font-size:11.5px;box-shadow:0 2px 8px rgba(16,42,67,.035)}
       .pp-toolbar-title{font-weight:700;color:#1d2b3a;margin-right:2px}
       .pp-toolbar-meta{color:#6b7c93}
      .pp-enhanced-toolbar button{min-height:28px;padding:4px 9px;border:1px solid #dbe4ee;border-radius:999px;background:#f8fafc;color:#2b4a6b;font:inherit;font-size:11px;cursor:pointer;transition:background .18s var(--pp-ease-out),border-color .18s var(--pp-ease-out),color .18s var(--pp-ease-out),transform .18s var(--pp-ease-spring)}
      .pp-enhanced-toolbar button:hover{background:#eef4ff;border-color:#b9d0f5;color:#1d4f9c}
      .pp-enhanced-toolbar button:active{transform:scale(.97)}
       .pp-toolbar-status{margin-left:auto;padding:3px 8px;border:1px solid #e1e8f0;border-radius:999px;background:#f8fafc;color:#6b7c93}
       .pp-plan-settings{position:relative;align-items:center;background:#f8fafc;border-color:#e1e7ef}
       .pp-plan-settings::before{content:'计划设置';padding-right:2px;color:#60738a;font-size:10.5px;font-weight:750;letter-spacing:.02em}
       .pp-plan-settings .toolbar-label{color:#7a8b9d}
       .pp-plan-settings .button,.pp-plan-settings .select,.pp-plan-settings .search{min-height:29px;padding:4px 8px;border-radius:7px;font-size:11.5px}
       .pp-plan-settings .search{background:#fff}
       .pp-plan-settings .button.danger{padding-inline:7px;font-weight:700}
      .pp-review-actions{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:5px}
      .pp-review-state{color:#6b7c93;font-size:10.5px}
      .pp-review-dots{gap:3px}
      .pp-review-dots i{width:5px;height:5px}
      .pp-review-actions button{padding:2px 6px;border:1px solid #d7e0ea;border-radius:999px;background:#fff;color:#36506b;font-size:10px;cursor:pointer;transition:background .18s var(--pp-ease-out),border-color .18s var(--pp-ease-out),color .18s var(--pp-ease-out),transform .18s var(--pp-ease-spring)}
      .pp-review-actions button:hover{border-color:#8fb5ef;background:#f2f7ff;color:#1d4f9c}
      .pp-review-actions button:active{transform:scale(.96)}
      .task.pp-review-hard{border-color:#f0b6a5;background:#fff9f7}
      .task.pp-review-fuzzy{border-color:#e7cf84;background:#fffdf5}
      .task.pp-review-mastered{border-color:#9ed4b2;background:#f7fff9}
      .pp-day60-banner{margin:0 0 12px;padding:9px 11px;border-radius:10px;background:#fff8e6;border:1px solid #ead18c;color:#6b4d00;font-size:12px}
      @media (max-width:620px){
        .pp-enhanced-toolbar{margin-bottom:6px;padding:8px 9px}
        .pp-toolbar-title{flex-basis:100%}
        .pp-toolbar-status{flex-basis:100%;margin-left:0;line-height:1.4}
        .pp-plan-settings::before{flex-basis:100%;padding-bottom:1px}
        .pp-plan-settings .search{flex:1 1 160px;min-width:140px}
        .hero{padding:16px;grid-template-columns:1fr}
        .hero-side{grid-template-columns:repeat(2,minmax(0,1fr))}
        .shell{width:calc(100% - 16px);padding:12px 0 24px}
      }
      @media (prefers-reduced-motion:reduce){
        .button,.task,.pp-enhanced-toolbar button,.pp-review-actions button,.progress>span{transition:none!important}
      }
    `;
    doc.head.appendChild(style);
  }
  function scheduleFrameDecorate(frame) {
    if (!frame || frame.__wbDecorateScheduled) return;
    frame.__wbDecorateScheduled = true;
    const run = () => { frame.__wbDecorateScheduled = false; decorateFrame(frame); };
    if (typeof window.queueMicrotask === 'function') window.queueMicrotask(run);
    else window.setTimeout(run, 0);
  }
  function installFrameRenderHook(frame, win, doc) {
    if (!win || win.__wbRenderHook) return;
    const original = win.render;
    if (typeof original === 'function') {
      try {
        win.render = function() {
          const result = original.apply(this, arguments);
          scheduleFrameDecorate(frame);
          return result;
        };
        win.__wbRenderHook = true;
        return;
      } catch {}
    }
    if (!win.MutationObserver || frame.__wbObserver) return;
    frame.__wbObserver = true;
    const observer = new win.MutationObserver(() => {
      const inputs = Array.from(doc.querySelectorAll('input[data-task]'));
      if (inputs.some(input => !input.closest('label.task')?.querySelector('.pp-review-actions'))) scheduleFrameDecorate(frame);
    });
    const target = doc.querySelector('#content') || doc.body;
    if (target) observer.observe(target, { childList: true, subtree: true });
  }
  function clearMetaProgress() {
    const meta = readMeta();
    meta.review = {};
    meta.doneAt = {};
    meta.catchUp = null;
    writeMeta(meta);
  }
  function decorateFrameUnsafe(frame) {
    const doc = frame?.contentDocument, win = frame?.contentWindow;
    if (!doc || !win) return;
    frameStyle(doc);
    installFrameRenderHook(frame, win, doc);
    const state = readState(), meta = readMeta(), day = currentDay(state), snap = personalSnapshot();
    let toolbar = doc.getElementById('wb-pp-enhanced-toolbar');
    const planToolbar = doc.querySelector('.toolbar');
    if (planToolbar) {
      planToolbar.classList.add('pp-plan-settings');
      planToolbar.setAttribute('aria-label', '计划设置');
    }
    const activeEl = doc.activeElement;
    const activeQuick = activeEl && toolbar && toolbar.contains(activeEl) ? (activeEl.dataset?.ppQuick || '') : '';
    const activeReviewTask = activeEl && activeEl.matches?.('button[data-review-result]') ? (activeEl.closest('.pp-review-actions')?.dataset.ppReview || '') : '';
    const activeReviewResult = activeEl && activeEl.matches?.('button[data-review-result]') ? (activeEl.dataset.reviewResult || '') : '';
    if (!toolbar) {
      const layout = doc.querySelector('.layout') || doc.querySelector('.shell')?.firstElementChild;
       toolbar = doc.createElement('div'); toolbar.id = 'wb-pp-enhanced-toolbar'; toolbar.className = 'pp-enhanced-toolbar'; toolbar.setAttribute('role', 'toolbar'); toolbar.setAttribute('aria-label', '个人计划执行增强');
      if (planToolbar?.parentNode) planToolbar.parentNode.insertBefore(toolbar, planToolbar);
      else if (layout?.parentNode) layout.parentNode.insertBefore(toolbar, layout);
      else doc.body.prepend(toolbar);
      toolbar.addEventListener('click', event => {
        const button = event.target.closest('[data-pp-quick]'); if (!button) return;
        if (button.dataset.ppQuick === 'today') doc.querySelector('[data-action="today"]')?.click();
        if (button.dataset.ppQuick === 'next') {
          const fresh = readState(), freshDay = currentDay(fresh);
          const next = allTaskRows().find(row => row.day >= freshDay && fresh.done[row.id] !== true);
          if (next) doc.querySelector('[data-day="' + next.day + '"]')?.click();
        }
      });
    }
    if (planToolbar?.parentNode && toolbar.nextElementSibling !== planToolbar) planToolbar.parentNode.insertBefore(toolbar, planToolbar);
       toolbar.innerHTML = '<span class="pp-toolbar-title">执行增强</span><button type="button" data-pp-quick="today" aria-label="回到今天">今天</button><button type="button" data-pp-quick="next" aria-label="跳到下个未完成任务">下个未完成</button><span class="pp-toolbar-meta">负荷：' + esc(LOAD_LABELS[meta.loadMode]) + '</span><span class="pp-toolbar-meta">到期复习：' + snap.dueReviewCount + ' 项</span><span class="pp-toolbar-status">' + (meta.examDate ? '考试 ' + esc(meta.examDate) + ' · ' + esc(snap.schedule) : '可在首页设置考试日期') + '</span>';
    if (activeQuick) { const button = toolbar.querySelector('[data-pp-quick="' + activeQuick + '"]'); if (button) { try { button.focus({ preventScroll: true }); } catch {} } }
    doc.querySelectorAll('input[data-task]').forEach(input => {
       const id = input.dataset.task, label = input.closest('label.task');
       if (!label) return;
       const review = normalizeReviewItem(id, meta.review[id]);
       const reviewLevel = reviewResultLevel(reviewCurrentSlot(review)?.result);
       label.classList.toggle('pp-review-hard', reviewLevel === 'hard');
       label.classList.toggle('pp-review-fuzzy', reviewLevel === 'fuzzy');
       label.classList.toggle('pp-review-mastered', reviewLevel === 'mastered');
       let actions = label.querySelector('.pp-review-actions');
       if (!actions) {
         actions = doc.createElement('div'); actions.className = 'pp-review-actions'; actions.dataset.ppReview = id;
         actions.addEventListener('click', event => {
           const button = event.target.closest('button[data-review-result]');
           if (!button) return;
           event.preventDefault(); event.stopPropagation();
           recordReview(id, button.dataset.reviewResult);
         });
         label.appendChild(actions);
       }
       const slotText = reviewLabel(review);
       actions.innerHTML = reviewDots(review) + '<span class="pp-review-state">' + esc(slotText) + '</span>' + Object.entries(REVIEW_RESULTS).map(([result, text]) => '<button type="button" data-review-result="' + result + '" aria-label="' + text + '" title="记录本次复习结果">' + text + '</button>').join('');
     });
    if (activeReviewTask && activeReviewResult) {
      const button = doc.querySelector('.pp-review-actions[data-pp-review="' + activeReviewTask + '"] button[data-review-result="' + activeReviewResult + '"]');
      if (button) { try { button.focus({ preventScroll: true }); } catch {} }
    }
    if (frame.__wbFocusTask) {
      const input = doc.querySelector('input[data-task="' + frame.__wbFocusTask + '"]');
      frame.__wbFocusTask = '';
      if (input) { try { input.focus({ preventScroll: true }); } catch {} }
    }
    const oldBanner = doc.getElementById('wb-pp-day60-banner'); if (oldBanner) oldBanner.remove();
    if (day === 60) {
      const banner = doc.createElement('div'); banner.id = 'wb-pp-day60-banner'; banner.className = 'pp-day60-banner';
      banner.textContent = snap.todayDone === snap.todayTotal ? '60 天计划已完成，接下来保持手感，专注最后复盘与作息。' : '今天是 Day 60，优先完成最后的收束任务，不再扩展新的大专题。';
      toolbar.insertAdjacentElement('afterend', banner);
    }
    if (frame.__wbPersonalBoundDoc !== doc) {
      frame.__wbPersonalBoundDoc = doc;
      frame.__wbPersonalBound = true;
      if (typeof win.confirm === 'function') {
        const nativeConfirm = win.confirm.bind(win);
        win.confirm = function(message) {
          const accepted = nativeConfirm(message);
          frame.__wbLastConfirm = accepted;
          return accepted;
        };
      }
      doc.addEventListener('click', event => {
        if (!event.target.closest?.('[data-action="reset"]')) return;
        if (frame.__wbLastConfirm === true) {
          frame.__wbLastConfirm = false;
          clearMetaProgress();
          scheduleFrameDecorate(frame);
        }
      });
      doc.addEventListener('change', event => {
        const target = event.target;
        if (target.matches('select[data-pp-review]')) { setReview(target.dataset.ppReview, target.value); return; }
        if (!target.matches('input[data-task]')) return;
         const id = target.dataset.task, checked = target.checked, y = win.scrollY;
         if (!event.__wbFromOuter) {
           frame.__wbFocusTask = id;
           window.setTimeout(() => setTaskDone(id, checked, { refresh: false, syncFrame: false, skipState: true }), 0);
         }
         window.setTimeout(() => { try { win.scrollTo({ top: y, left: 0, behavior: 'instant' }); decorateFrame(frame); } catch {} }, 0);
      }, true);
      win.addEventListener('scroll', () => { try { session()?.setItem(SCROLL_KEY, String(Math.round(win.scrollY))); } catch {} }, { passive: true });
    }
    if (pendingOpenDay != null) clickPendingDay();
    const saved = Number(session()?.getItem(SCROLL_KEY) || 0);
    if (saved > 0 && !frame.__wbRestoredScroll) { frame.__wbRestoredScroll = true; window.setTimeout(() => win.scrollTo({ top: saved, left: 0, behavior: 'instant' }), 30); }
  }
  function decorateFrame(frame) {
    try {
      return decorateFrameUnsafe(frame);
    } catch (error) {
      return false;
    }
  }
  function decorateCurrentFrame() {
    const frame = document.getElementById('wb-personal-plan-frame');
    if (!frame?.contentDocument || frame.contentDocument.readyState !== 'complete') return;
    if (!frame.contentDocument.querySelector('#dayList')) {
      frame.__wbDecorateAttempts = (frame.__wbDecorateAttempts || 0) + 1;
      if (frame.__wbDecorateAttempts <= 80) window.setTimeout(decorateCurrentFrame, 120);
      return;
    }
    frame.__wbDecorateAttempts = 0;
    decorateFrame(frame);
  }

  window.OJPersonalPlan = { readReportSnapshot, readState, readMeta, personalSnapshot, taskRowsForDay, currentDay, META_KEY, STATE_KEY };

  const legacyHome = window.wbRenderHome;
  window.wbRenderHome = function() { legacyHome.apply(this, arguments); try { renderHomeExtras(); } catch {} };
  const legacyPlan = window.wbRenderPlan;
  window.wbRenderPlan = function() {
    legacyPlan.apply(this, arguments);
    if (window.wbPlanMode === 'personal') {
      const frame = document.getElementById('wb-personal-plan-frame');
      if (frame && !frame.__wbEnhanceLoad) { frame.__wbEnhanceLoad = true; frame.addEventListener('load', () => { frame.__wbRestoredScroll = false; decorateCurrentFrame(); }); }
      [30, 120, 300, 700, 1200].forEach(delay => window.setTimeout(decorateCurrentFrame, delay));
    }
  };
  const legacyPlanSummary = window.wbPlanSummary;
  window.wbPlanSummary = function() {
    const base = legacyPlanSummary ? legacyPlanSummary.apply(this, arguments) : { plans: [], active: null };
    const snap = personalSnapshot(), cats = Object.entries(snap.cats).map(([key, item]) => (CATEGORIES.find(cat => cat.key === key)?.label || key) + ' ' + item.done + '/' + item.total).join('、');
    const note = snap.note.replace(/[\r\n]+/g, ' ').trim().slice(0, 180);
    const detail = 'Day ' + snap.day + ' · 今日完成 ' + snap.todayDone + '/' + snap.todayTotal + ' · 分类 ' + cats + (note ? ' · 今日复盘：' + note : ' · 今日复盘未填写');
    const personal = { id: 'personal60', name: '60 天个人复试计划', done: snap.total.done, total: snap.total.total, detail, day: snap.day, categoryStats: snap.cats };
    return { plans: [...(base.plans || []).filter(item => item.id !== 'personal60'), personal], active: 'personal60' };
  };

  window.wbPersonalToggleTask = (id, done) => setTaskDone(id, done, { refresh: true });
  window.wbPersonalSetReview = (id, level) => setReview(id, level);
  window.wbPersonalRecordReview = (id, result) => recordReview(id, result);
  window.wbPersonalCatchUpAction = (id, action) => catchUpAction(id, action);
  window.wbPersonalSaveOutput = (day, field, value) => saveOutput(day, field, value);
  window.wbPersonalSetLoadMode = mode => setLoadMode(mode);
  window.wbPersonalSetDailyCapacity = value => setDailyCapacity(value);
  window.wbPersonalSetExamDate = value => setExamDate(value);
  window.wbPersonalOpenDay = day => openDay(day);
  window.wbPersonalFocusStart = minutes => focusStart(minutes);
  window.wbPersonalReadMeta = () => readMeta();
  window.wbPersonalRefresh = () => { if (document.body.dataset.tab === 'home') window.wbRenderHome(); else decorateCurrentFrame(); };
})();
