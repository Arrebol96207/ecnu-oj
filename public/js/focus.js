/*
 * 专注训练：番茄钟状态机、每日目标与今日专注统计（零依赖，可在 Node 中直接测试）
 * - 计时器仅保存在 sessionStorage（不进入备份）；记录以 studyLog 的 focus 事件落盘
 * - 每日目标保存在 localStorage['focusGoal']，随学习备份导入导出
 */
(() => {
  'use strict';

  const FOCUS_GOAL_KEY = 'focusGoal';
  const FOCUS_SESSION_KEY = 'oj-focus-timer';
  const DEFAULT_FOCUS_GOAL = 60;
  const FOCUS_GOALS = Object.freeze([30, 60, 90, 120]);
  const FOCUS_PRESETS = Object.freeze([15, 25, 45, 60]);
  const MIN_PRESET = 1;
  const MAX_PRESET = 240;
  const MAX_LOG_MINUTES = 240;

  function clamp(value, lo, hi) { return Math.max(lo, Math.min(hi, value)); }

  function validGoal(raw) {
    if (typeof raw !== 'number' && typeof raw !== 'string') return null;
    if (typeof raw === 'string' && !/^\d+$/.test(raw.trim())) return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 15 || n > 240) return null;
    return n;
  }

  function sanitizeGoal(raw) {
    const n = validGoal(raw);
    return n === null ? DEFAULT_FOCUS_GOAL : n;
  }

  function readGoal(storage) {
    try {
      if (!storage) return DEFAULT_FOCUS_GOAL;
      const raw = storage.getItem(FOCUS_GOAL_KEY);
      return raw == null ? DEFAULT_FOCUS_GOAL : sanitizeGoal(raw);
    } catch { return DEFAULT_FOCUS_GOAL; }
  }

  function writeGoal(storage, value) {
    const n = validGoal(value);
    if (n === null) return false;
    try {
      if (!storage) return false;
      storage.setItem(FOCUS_GOAL_KEY, String(n));
      return true;
    } catch { return false; }
  }

  function formatClock(ms) {
    const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    const mm = Math.floor(total / 60);
    const ss = total % 60;
    return String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
  }

  function validNow(now) {
    const n = Number(now);
    return Number.isFinite(n) ? n : Date.now();
  }

  function createTimer(minutes, now = Date.now()) {
    const n = Number(minutes);
    if (!Number.isInteger(n) || n < MIN_PRESET || n > MAX_PRESET) return null;
    const at = validNow(now);
    const totalMs = n * 60000;
    return {
      state: 'running', plannedMin: n, totalMs,
      endAt: at + totalMs, remainingMs: null, startedAt: at
    };
  }

  function sanitizeTimer(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const state = raw.state;
    if (state !== 'running' && state !== 'paused') return null;
    const plannedMin = Number(raw.plannedMin);
    if (!Number.isInteger(plannedMin) || plannedMin < MIN_PRESET || plannedMin > MAX_PRESET) return null;
    const totalMs = plannedMin * 60000;
    if (raw.totalMs !== totalMs) return null;
    const startedAt = Number(raw.startedAt);
    if (!Number.isFinite(startedAt)) return null;
    if (state === 'running') {
      if (typeof raw.endAt !== 'number' || !Number.isFinite(raw.endAt) || raw.remainingMs != null) return null;
      const endAt = raw.endAt;
      return { state, plannedMin, totalMs, endAt, remainingMs: null, startedAt };
    }
    if (raw.endAt != null) return null;
    if (typeof raw.remainingMs !== 'number' || !Number.isFinite(raw.remainingMs)) return null;
    const remainingMs = raw.remainingMs;
    if (remainingMs < 0 || remainingMs > totalMs) return null;
    return { state, plannedMin, totalMs, endAt: null, remainingMs, startedAt };
  }

  function remainingMs(timer, now = Date.now()) {
    const t = sanitizeTimer(timer);
    if (!t) return 0;
    const rem = t.state === 'running' ? t.endAt - validNow(now) : t.remainingMs;
    return clamp(rem, 0, t.totalMs);
  }

  function elapsedMs(timer, now = Date.now()) {
    const t = sanitizeTimer(timer);
    if (!t) return 0;
    return clamp(t.totalMs - remainingMs(t, now), 0, t.totalMs);
  }

  function pauseTimer(timer, now = Date.now()) {
    const t = sanitizeTimer(timer);
    if (!t) return null;
    if (t.state === 'paused') return t;
    return { ...t, state: 'paused', endAt: null, remainingMs: remainingMs(t, now) };
  }

  function resumeTimer(timer, now = Date.now()) {
    const t = sanitizeTimer(timer);
    if (!t) return null;
    if (t.state === 'running') return t;
    return { ...t, state: 'running', endAt: validNow(now) + t.remainingMs, remainingMs: null };
  }

  function finishTimer(timer, now = Date.now()) {
    const t = sanitizeTimer(timer);
    if (!t) return { ok: false };
    const remaining = remainingMs(t, now);
    const elapsed = clamp(t.totalMs - remaining, 0, t.totalMs);
    const minutes = clamp(Math.max(1, Math.round(elapsed / 60000)), 1, t.plannedMin);
    return {
      ok: true, elapsedMs: elapsed, minutes,
      plannedMin: t.plannedMin, completed: remaining === 0
    };
  }

  function readTimer(storage) {
    try {
      if (!storage) return null;
      const raw = storage.getItem(FOCUS_SESSION_KEY);
      if (!raw) return null;
      return sanitizeTimer(JSON.parse(raw));
    } catch { return null; }
  }

  function writeTimer(storage, timer) {
    const t = sanitizeTimer(timer);
    if (!t) return false;
    try {
      if (!storage) return false;
      storage.setItem(FOCUS_SESSION_KEY, JSON.stringify(t));
      return true;
    } catch { return false; }
  }

  function clearTimer(storage) {
    try {
      if (!storage) return false;
      storage.removeItem(FOCUS_SESSION_KEY);
      return true;
    } catch { return false; }
  }

  function dayKey(t) {
    const d = new Date(t);
    if (!Number.isFinite(d.getTime())) return '';
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function focusMinutesOf(ev, now) {
    if (!ev || typeof ev !== 'object' || ev.k !== 'focus') return null;
    if (!Number.isFinite(Number(ev.t)) || dayKey(Number(ev.t)) !== dayKey(now)) return null;
    const n = Number(ev.minutes);
    if (!Number.isFinite(n)) return null;
    return clamp(Math.round(n), 0, MAX_LOG_MINUTES);
  }

  function todayFocusMinutes(events, now = Date.now()) {
    const list = Array.isArray(events) ? events : [];
    let sum = 0;
    for (const ev of list) {
      const n = focusMinutesOf(ev, validNow(now));
      if (n !== null) sum += n;
    }
    return sum;
  }

  function todayFocusSessions(events, now = Date.now()) {
    const list = Array.isArray(events) ? events : [];
    let count = 0;
    for (const ev of list) if (focusMinutesOf(ev, validNow(now)) !== null) count++;
    return count;
  }

  const api = {
    FOCUS_GOAL_KEY, FOCUS_SESSION_KEY, DEFAULT_FOCUS_GOAL, FOCUS_GOALS, FOCUS_PRESETS,
    sanitizeGoal, readGoal, writeGoal, formatClock,
    createTimer, sanitizeTimer, remainingMs, elapsedMs, pauseTimer, resumeTimer, finishTimer,
    readTimer, writeTimer, clearTimer,
    todayFocusMinutes, todayFocusSessions
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJFocus = api;
})();
