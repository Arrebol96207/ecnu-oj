(() => {
  'use strict';

  const POLICY = { max: 20, preRestoreMax: 3, totalMax: 23, intervalMs: 5 * 60 * 1000, maxAgeMs: 30 * 60 * 1000, staleMs: 24 * 60 * 60 * 1000 };
  const FINGERPRINT_META_KEY = 'oj:snapshot-fingerprint-v1';
  const REASON_LABEL = {
    auto: '自动', startup: '启动', interval: '定时', 'after-submit': '提交后', visibility: '离开前',
    manual: '手动', 'pre-restore': '恢复前', import: '导入后'
  };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function stableStringify(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableStringify(value[key])).join(',') + '}';
  }

  function fingerprint(local, status) {
    const text = stableStringify({ local: local && local.data ? local.data : null, status: status || null });
    let hash = 2166136261 >>> 0;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return 'fp-' + hash.toString(16).padStart(8, '0') + '-' + text.length.toString(36);
  }

  function readFingerprintMeta(storage) {
    try {
      if (!storage) return null;
      const value = JSON.parse(storage.getItem(FINGERPRINT_META_KEY) || 'null');
      if (!value || value.version !== 1 || typeof value.id !== 'string' || !value.id ||
          typeof value.fingerprint !== 'string' || !value.fingerprint || typeof value.createdAt !== 'string' ||
          !Number.isFinite(Date.parse(value.createdAt))) return null;
      return { version: 1, id: value.id, fingerprint: value.fingerprint, createdAt: value.createdAt };
    } catch { return null; }
  }

  function writeFingerprintMeta(storage, meta) {
    try {
      if (!storage || !meta || typeof meta.id !== 'string' || !meta.id || typeof meta.fingerprint !== 'string' || !meta.fingerprint) return false;
      const createdAt = typeof meta.createdAt === 'string' ? meta.createdAt : new Date().toISOString();
      if (!Number.isFinite(Date.parse(createdAt))) return false;
      storage.setItem(FINGERPRINT_META_KEY, JSON.stringify({ version: 1, id: meta.id, fingerprint: meta.fingerprint, createdAt }));
      return true;
    } catch { return false; }
  }

  function shouldSnapshot(state) {
    const s = state || {};
    const reason = s.reason || 'interval';
    const now = Number.isFinite(s.now) ? s.now : Date.now();
    const intervalMs = Number.isFinite(s.intervalMs) ? s.intervalMs : POLICY.intervalMs;
    const maxAgeMs = Number.isFinite(s.maxAgeMs) ? s.maxAgeMs : POLICY.maxAgeMs;
    if (reason === 'manual' || reason === 'pre-restore') return { ok: true, why: 'explicit' };
    const lastAt = Number.isFinite(s.lastAt) ? s.lastAt : 0;
    if (!lastAt) return { ok: true, why: 'first' };
    const age = Math.max(0, now - lastAt);
    const changed = !!s.lastFingerprint && s.lastFingerprint !== s.fingerprint;
    if (changed && age >= intervalMs) return { ok: true, why: 'changed' };
    if (age >= maxAgeMs) return { ok: true, why: 'refresh' };
    return { ok: false, why: changed ? 'throttled' : 'unchanged' };
  }

  function formatAge(ms) {
    const value = Number.isFinite(ms) ? Math.max(0, ms) : 0;
    if (value < 60 * 1000) return '刚刚';
    const minutes = Math.floor(value / 60000);
    if (minutes < 60) return minutes + ' 分钟前';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + ' 小时前';
    return Math.floor(hours / 24) + ' 天前';
  }

  function formatBytes(n) {
    const value = Number.isFinite(n) ? Math.max(0, n) : 0;
    if (value < 1024) return Math.round(value) + ' B';
    if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB';
    return (value / 1024 / 1024).toFixed(1) + ' MB';
  }

  function formatLocal(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso || '');
    const pad = n => String(n).padStart(2, '0');
    const now = new Date();
    return (d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + '-') +
      pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function reasonLabel(reason) {
    return REASON_LABEL[reason] || String(reason || '自动');
  }

  function health(snapshots, now, maxAgeMs, staleMs) {
    const list = Array.isArray(snapshots) ? snapshots : [];
    const current = Number.isFinite(now) ? now : Date.now();
    const freshLimit = Number.isFinite(maxAgeMs) ? maxAgeMs : POLICY.maxAgeMs;
    const staleLimit = Number.isFinite(staleMs) ? staleMs : POLICY.staleMs;
    const latest = list[0] || null;
    if (!latest) return { level: 'none', label: '还没有快照', ageMs: null, latest: null };
    const at = Date.parse(latest.createdAt);
    if (!Number.isFinite(at)) return { level: 'warn', label: '最近快照时间异常', ageMs: null, latest };
    const ageMs = Math.max(0, current - at);
    if (ageMs > staleLimit) return { level: 'warn', label: '超过 24 小时未快照', ageMs, latest };
    if (ageMs > freshLimit) return { level: 'notice', label: '超过 30 分钟未自动快照 · ' + formatAge(ageMs), ageMs, latest };
    return { level: 'good', label: '备份正常 · ' + formatAge(ageMs), ageMs, latest };
  }

  function renderPanel(data) {
    const d = data || {};
    const snapshots = Array.isArray(d.snapshots) ? d.snapshots : [];
    const now = Number.isFinite(d.now) ? d.now : Date.now();
    const busy = !!d.busy;
    const max = Number.isFinite(d.max) ? d.max : POLICY.max;
    const preRestoreMax = Number.isFinite(d.preRestoreMax) ? d.preRestoreMax : POLICY.preRestoreMax;
    const totalMax = Number.isFinite(d.totalMax) ? d.totalMax : POLICY.totalMax;
    const h = health(snapshots, now, d.maxAgeMs, d.staleMs);
    const latest = h.latest;
    const status = d.status || '';
    const error = d.error || '';
    const fallback = latest
      ? '上次自动快照：' + formatLocal(latest.createdAt) + ' · ' + formatAge(h.ageMs) + ' · ' + latest.submissionFiles + ' 个提交文件 / ' + latest.localItems + ' 项学习数据'
      : '还没有自动快照，点击「立即创建快照」开始保护。';
    let html = '<section class="wb-snapshot-panel" id="wb-snapshot-panel" aria-labelledby="wb-snapshot-title">' +
      '<div class="wb-snapshot-head"><div><h3 id="wb-snapshot-title">自动快照 <span class="wb-snapshot-tag">本机数据目录</span></h3>' +
      '<p class="wb-snapshot-sub">有变化时每 5 分钟自动保存一份完整快照（学习数据 + 提交记录），当前显示全部 ' + snapshots.length + ' 份；常规快照最多保留 ' + max + ' 份，恢复前安全快照独立保留最近 ' + preRestoreMax + ' 份（合计最多 ' + totalMax + ' 份）。只保存在本机 snapshots/ 目录，不上传网络。</p></div>' +
      '<span class="wb-snapshot-health ' + h.level + '" id="wb-snapshot-health">' + esc(h.label) + '</span></div>' +
      '<div class="wb-snapshot-actions"><button type="button" class="primary" id="wb-snapshot-create" onclick="wbSnapshotCreate(\'manual\')"' + (busy ? ' disabled' : '') + '>' + (busy ? '正在处理…' : '立即创建快照') + '</button>' +
      '<button type="button" class="tchip" id="wb-snapshot-refresh" onclick="wbSnapshotRefresh()"' + (busy ? ' disabled' : '') + '>刷新列表</button>' +
     '<span class="wb-snapshot-status" id="wb-snapshot-status" role="' + (error ? 'alert' : 'status') + '" aria-live="' + (error ? 'assertive' : 'polite') + '">' + esc(error ? '自动快照失败：' + error : (status || fallback)) + '</span></div>';
    html += '<ol class="wb-snapshot-list" id="wb-snapshot-list">';
    if (!snapshots.length) html += '<li class="wb-snapshot-empty">还没有快照。创建后会出现在这里，可一键恢复。</li>';
    for (const s of snapshots.slice(0, totalMax)) {
      html += '<li class="wb-snapshot-item"><div class="wb-snapshot-main"><span class="wb-snapshot-reason r-' + esc(s.reason || 'auto') + '">' + esc(reasonLabel(s.reason)) + '</span>' +
        '<strong>' + esc(formatLocal(s.createdAt)) + '</strong><span class="wb-snapshot-age">' + esc(formatAge(now - Date.parse(s.createdAt))) + '</span>' +
        '<span class="wb-snapshot-meta">' + esc(formatBytes(s.bytes)) + ' · ' + Number(s.submissionFiles) + ' 个提交文件 · ' + Number(s.localItems) + ' 项学习数据</span></div>' +
        '<button type="button" class="tchip wb-snapshot-restore" data-snapshot-id="' + esc(s.id) + '" onclick="wbSnapshotRestore(this.dataset.snapshotId)"' + (busy ? ' disabled' : '') + '>恢复此快照</button></li>';
    }
    return html + '</ol></section>';
  }

  const api = { POLICY, FINGERPRINT_META_KEY, stableStringify, fingerprint, readFingerprintMeta, writeFingerprintMeta, shouldSnapshot, formatAge, formatBytes, formatLocal, reasonLabel, health, renderPanel, esc };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJSnapshotClient = api;
})();
