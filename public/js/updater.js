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
  function comparePrerelease(a, b) {
    const left = a.split('.'), right = b.split('.');
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      if (i >= left.length) return -1;
      if (i >= right.length) return 1;
      const l = left[i], r = right[i];
      if (l === r) continue;
      const lNum = /^\d+$/.test(l), rNum = /^\d+$/.test(r);
      if (lNum && rNum) {
        const ln = Number(l), rn = Number(r);
        if (ln !== rn) return ln > rn ? 1 : -1;
        return l.length > r.length ? 1 : -1;
      }
      if (lNum !== rNum) return lNum ? -1 : 1;
      return l > r ? 1 : -1;
    }
    return 0;
  }
  function compareVersions(a, b) {
    const pa = parseVersion(a), pb = parseVersion(b);
    if (!pa || !pb) return null;
    for (const k of ['major', 'minor', 'patch']) if (pa[k] !== pb[k]) return pa[k] > pb[k] ? 1 : -1;
    if (pa.pre === pb.pre) return 0;
    if (!pa.pre) return 1; // 正式版高于同号预发布版
    if (!pb.pre) return -1;
    return comparePrerelease(pa.pre, pb.pre);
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
    if (mode === 'selfupdate') {
      const st = d.updateState || {};
      const state = st.state || 'checking';
      const latest = esc(st.targetVersion || info.latestVersion || '');
      const releaseUrl = allowedUrl(info.releaseUrl) ? info.releaseUrl : '';
      const downloadUrl = allowedUrl(info.downloadUrl) ? info.downloadUrl : '';
      if (state === 'error') {
        return '<div class="update-toast-box self-updating"><div class="update-toast-icon warn" aria-hidden="true">!</div><div class="update-toast-main">' +
          '<div class="update-toast-title">版内更新未完成</div><div class="update-toast-note">' + esc(st.error || d.message || '更新失败，请重试或手动下载新版。') + '</div>' +
          '<div class="update-toast-actions">' +
          (info.selfUpdate ? '<button type="button" class="primary update-toast-primary" onclick="startSelfUpdate()">重试自动更新</button>' : '') +
          (downloadUrl ? '<a class="tchip update-toast-link" href="' + esc(downloadUrl) + '" target="_blank" rel="noopener noreferrer">手动下载新版</a>' : '') +
          (releaseUrl ? '<a class="tchip update-toast-link" href="' + esc(releaseUrl) + '" target="_blank" rel="noopener noreferrer">更新说明</a>' : '') +
          '<button type="button" class="tchip" onclick="hideUpdateToast()">关闭</button></div></div></div>';
      }
      const labels = { idle: '准备更新…', checking: '正在准备更新…', downloading: '正在下载新版 EXE…', verifying: '下载完成，正在校验 SHA256…', applying: '校验通过，正在备份并替换当前 EXE…', restarting: '正在重启并切换到新版本…', 'restart-requested': '已替换新版，等待重启…' };
      const notes = { checking: '正在向 GitHub 确认最新版本与校验信息…', downloading: '下载完成后会自动校验并替换当前 EXE，请保持页面打开。', verifying: '正在核对 SHA256 与文件格式。', applying: '即将自动重启；学习数据保存在本机，不会丢失。', restarting: '服务重启后页面会自动重新加载；若没有自动跳转，请稍等几秒后手动刷新。', 'restart-requested': '新版已准备好，请重新打开工作台。' };
      const received = Number(st.receivedBytes) || 0, total = Number(st.totalBytes) || 0;
      const percent = total > 0 ? Math.max(0, Math.min(100, Math.round(received / total * 100))) : null;
      const showBar = state === 'downloading' || state === 'verifying' || state === 'applying';
      const progressText = state === 'downloading' && total > 0 ? ' · ' + (received / 1048576).toFixed(1) + ' / ' + (total / 1048576).toFixed(1) + ' MB（' + percent + '%）' : (state === 'downloading' && percent !== null ? ' · ' + percent + '%' : '');
      const bar = showBar ? '<div class="update-progress" role="progressbar" aria-label="更新进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + (percent == null ? (state === 'verifying' || state === 'applying' ? 100 : 0) : percent) + '"><i style="width:' + (percent == null ? (state === 'verifying' || state === 'applying' ? 100 : 0) : percent) + '%"></i></div>' : '';
      return '<div class="update-toast-box self-updating"><div class="update-toast-icon" aria-hidden="true">↻</div><div class="update-toast-main">' +
        '<div class="update-toast-title">正在版内更新' + (latest ? ' <b>v' + latest + '</b>' : '') + '</div>' +
        '<div class="update-toast-note">' + esc((labels[state] || '正在处理更新…') + progressText) + '</div>' + bar +
        '<div class="update-toast-note">' + esc(notes[state] || '请稍候…') + '</div></div></div>';
    }
    // available
    const latest = esc(info.latestVersion || '');
    const releaseUrl = allowedUrl(info.releaseUrl) ? info.releaseUrl : '';
    const downloadUrl = allowedUrl(info.downloadUrl) ? info.downloadUrl : '';
    const primaryHref = downloadUrl || releaseUrl;
    const selfUpdate = !!info.selfUpdate;
    const meta = ['当前 v' + current];
    if (info.releaseName) meta.push(esc(info.releaseName));
    const date = fmtDate(info.publishedAt);
    if (date) meta.push(esc(date));
    if (selfUpdate) meta.push('支持版内直接更新（自动校验并重启）');
    return '<div class="update-toast-box"><div class="update-toast-icon" aria-hidden="true">↑</div><div class="update-toast-main">' +
      '<div class="update-toast-title">发现新版本 <b>v' + latest + '</b></div>' +
      '<div class="update-toast-note">' + meta.join(' · ') + '</div>' +
      '<div class="update-toast-actions">' +
      (selfUpdate ? '<button type="button" class="primary update-toast-primary" onclick="startSelfUpdate()">立即更新</button>' : '') +
      (selfUpdate && downloadUrl ? '<a class="tchip update-toast-link" href="' + esc(downloadUrl) + '" target="_blank" rel="noopener noreferrer">手动下载</a>' : '') +
      (!selfUpdate && primaryHref ? '<a class="primary update-toast-primary" href="' + esc(primaryHref) + '" target="_blank" rel="noopener noreferrer">' + (downloadUrl ? '下载新版' : '查看发布页') + '</a>' : '') +
      (releaseUrl ? '<a class="tchip update-toast-link" href="' + esc(releaseUrl) + '" target="_blank" rel="noopener noreferrer">' + (downloadUrl && !selfUpdate ? '更新说明' : (selfUpdate ? '更新说明' : '打开发布页')) + '</a>' : '') +
      '<button type="button" class="tchip" onclick="ignoreUpdateVersion()">忽略此版本</button>' +
      '<button type="button" class="update-toast-close" aria-label="关闭更新提示" onclick="hideUpdateToast()">×</button>' +
      '</div></div></div>';
  }
  const api = { PREFS_KEY, DEFAULT_PREFS, sanitizePrefs, readPrefs, writePrefs, parseVersion, compareVersions, isNewer, allowedUrl, fmtDate, renderToast };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJUpdate = api;
})();
