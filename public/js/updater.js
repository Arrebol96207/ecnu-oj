/*
 * 更新提示：版本比较、偏好存储与提示条渲染（零依赖，可 Node 单测）
 * 网络检查由本机服务 /api/update 完成；本模块不做任何网络 IO。
 */
(() => {
  'use strict';
  const PREFS_KEY = 'updatePrefs';
  const DEFAULT_PREFS = Object.freeze({ auto: true, dismissedVersion: '' });
  const MAX_DISMISSED = 40;

  function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function sanitizePrefs(raw) {
    if (!isPlainObject(raw)) return { ...DEFAULT_PREFS };
    return {
      auto: typeof raw.auto === 'boolean' ? raw.auto : true,
      dismissedVersion: typeof raw.dismissedVersion === 'string' ? raw.dismissedVersion.trim().slice(0, MAX_DISMISSED) : ''
    };
  }
  function readPrefs(storage) {
    try {
      if (!storage) return { ...DEFAULT_PREFS };
      const raw = storage.getItem(PREFS_KEY);
      return raw ? sanitizePrefs(JSON.parse(raw)) : { ...DEFAULT_PREFS };
    } catch { return { ...DEFAULT_PREFS }; }
  }
  function writePrefs(storage, raw) {
    try {
      if (!storage) return false;
      const p = sanitizePrefs(raw);
      if (p.auto === true && !p.dismissedVersion) storage.removeItem(PREFS_KEY);
      else storage.setItem(PREFS_KEY, JSON.stringify(p));
      return true;
    } catch { return false; }
  }

  // 仅接受 x.y.z / vx.y.z，可选 -prerelease 与 +build；无效返回 null。
  function parseVersion(s) {
    const m = String(s == null ? '' : s).trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
    if (!m) return null;
    return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] || '' };
  }
  function compareVersions(a, b) {
    const pa = parseVersion(a), pb = parseVersion(b);
    if (!pa || !pb) return null;
    for (const k of ['major', 'minor', 'patch']) if (pa[k] !== pb[k]) return pa[k] > pb[k] ? 1 : -1;
    if (pa.pre === pb.pre) return 0;
    if (!pa.pre) return 1; // 正式版高于同号预发布版
    if (!pb.pre) return -1;
    return pa.pre > pb.pre ? 1 : -1;
  }
  function isNewer(latest, current) { return compareVersions(latest, current) === 1; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function allowedUrl(url) {
    return typeof url === 'string' && /^https:\/\/github\.com\/Arrebol96207\/ecnu-oj\/releases\/(?:tag|download)\//.test(url);
  }
  function fmtDate(value) {
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // 返回 #update-toast 的内部 HTML；所有动态字符串转义，链接只允许 github.com 的 releases 地址。
  function renderToast(data) {
    const d = data || {};
    const mode = d.mode || 'available';
    const info = d.info || {};
    const current = esc(d.currentVersion || '');
    if (mode === 'checking') {
      return '<div class="update-toast-box"><div class="update-toast-main"><div class="update-toast-title">正在检查更新…</div></div></div>';
    }
    if (mode === 'uptodate') {
      return '<div class="update-toast-box"><div class="update-toast-icon ok" aria-hidden="true">✓</div><div class="update-toast-main">' +
        '<div class="update-toast-title">已是最新版本 <b>v' + current + '</b></div>' +
        '<div class="update-toast-actions"><button type="button" class="tchip" onclick="hideUpdateToast()">知道了</button></div></div></div>';
    }
    if (mode === 'error') {
      return '<div class="update-toast-box"><div class="update-toast-icon warn" aria-hidden="true">!</div><div class="update-toast-main">' +
        '<div class="update-toast-title">检查更新失败</div><div class="update-toast-note">' + esc(d.message || '暂时无法连接 GitHub，稍后可以再试。') + '</div>' +
        '<div class="update-toast-actions"><button type="button" class="tchip" onclick="manualUpdateCheck()">重试</button><button type="button" class="tchip" onclick="hideUpdateToast()">关闭</button></div></div></div>';
    }
    // available
    const latest = esc(info.latestVersion || '');
    const releaseUrl = allowedUrl(info.releaseUrl) ? info.releaseUrl : '';
    const downloadUrl = allowedUrl(info.downloadUrl) ? info.downloadUrl : '';
    const primaryHref = downloadUrl || releaseUrl;
    const meta = ['当前 v' + current];
    if (info.releaseName) meta.push(esc(info.releaseName));
    const date = fmtDate(info.publishedAt);
    if (date) meta.push(esc(date));
    return '<div class="update-toast-box"><div class="update-toast-icon" aria-hidden="true">↑</div><div class="update-toast-main">' +
      '<div class="update-toast-title">发现新版本 <b>v' + latest + '</b></div>' +
      '<div class="update-toast-note">' + meta.join(' · ') + '</div>' +
      '<div class="update-toast-actions">' +
      (primaryHref ? '<a class="primary update-toast-primary" href="' + esc(primaryHref) + '" target="_blank" rel="noopener noreferrer">' + (downloadUrl ? '下载新版' : '查看发布页') + '</a>' : '') +
      (releaseUrl ? '<a class="tchip update-toast-link" href="' + esc(releaseUrl) + '" target="_blank" rel="noopener noreferrer">' + (downloadUrl ? '更新说明' : '打开发布页') + '</a>' : '') +
      '<button type="button" class="tchip" onclick="ignoreUpdateVersion()">忽略此版本</button>' +
      '<button type="button" class="update-toast-close" aria-label="关闭更新提示" onclick="hideUpdateToast()">×</button>' +
      '</div></div></div>';
  }

  const api = { PREFS_KEY, DEFAULT_PREFS, sanitizePrefs, readPrefs, writePrefs, parseVersion, compareVersions, isNewer, allowedUrl, fmtDate, renderToast };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJUpdate = api;
})();
