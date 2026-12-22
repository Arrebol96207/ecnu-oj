/*
 * 完整学习档案：浏览器学习数据（studyBackup.collect()）+ 判题服务 submissions 的单一 JSON 外壳。
 * 纯函数 / HTML 渲染，零依赖，可在 Node 中单测；实际下载/导入由 index.html 的 wbArchive* 负责。
 */
(() => {
  'use strict';
  const APP = 'ecnu-oj';
  const KIND = 'learning-archive';
  const SERVER_KIND = 'ecnu-oj-submissions';
  const ARCHIVE_VERSION = 1;

  function escHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  function buildArchive(input = {}) {
    const local = input.local, server = input.server;
    if (!isPlainObject(local) || local.app !== APP || local.version !== 1 || !isPlainObject(local.data)) {
      throw new Error('浏览器学习数据不是有效的学习备份格式。');
    }
    if (!isPlainObject(server) || server.kind !== SERVER_KIND || server.version !== 1 || !Array.isArray(server.files)) {
      throw new Error('提交记录档案格式无效。');
    }
    const files = server.files.map(item => {
      if (!isPlainObject(item) || typeof item.path !== 'string' || typeof item.content !== 'string') throw new Error('提交记录档案包含无效文件条目。');
      return { path: item.path, content: item.content };
    });
    return {
      app: APP, kind: KIND, archiveVersion: ARCHIVE_VERSION,
      exportedAt: input.exportedAt || new Date().toISOString(),
      appVersion: input.appVersion || server.appVersion || '',
      local,
      server: { kind: SERVER_KIND, version: 1, files }
    };
  }

  function parseArchive(text) {
    if (typeof text !== 'string' || !text.trim()) return { ok: false, error: '档案文件是空的。' };
    let obj;
    try { obj = JSON.parse(text); } catch { return { ok: false, error: '档案不是有效的 JSON 文件。' }; }
    if (!isPlainObject(obj) || obj.app !== APP || obj.kind !== KIND) return { ok: false, error: '这不是华师机考工作台的完整学习档案。' };
    if (obj.archiveVersion !== ARCHIVE_VERSION) return { ok: false, error: '档案版本不受支持（需要 archiveVersion=' + ARCHIVE_VERSION + '）。' };
    if (!isPlainObject(obj.local) || obj.local.app !== APP || obj.local.version !== 1 || !isPlainObject(obj.local.data)) {
      return { ok: false, error: '档案里的学习数据格式无效。' };
    }
    if (!isPlainObject(obj.server) || obj.server.kind !== SERVER_KIND || obj.server.version !== 1 || !Array.isArray(obj.server.files)) {
      return { ok: false, error: '档案里的提交记录格式无效。' };
    }
    const files = [];
    for (const item of obj.server.files) {
      if (!isPlainObject(item) || typeof item.path !== 'string' || typeof item.content !== 'string') return { ok: false, error: '档案里的提交记录条目格式无效。' };
      files.push({ path: item.path, content: item.content });
    }
    return {
      ok: true,
      archive: {
        app: APP, kind: KIND, archiveVersion: ARCHIVE_VERSION,
        exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
        appVersion: typeof obj.appVersion === 'string' ? obj.appVersion : '',
        local: obj.local, server: { kind: SERVER_KIND, version: 1, files }
      }
    };
  }

  function renderCard(data = {}) {
    const status = escHtml(data.status || '还没有导出或导入完整档案。');
    const disabled = data.busy ? ' disabled' : '';
    return '<section class="wb-card wb-archive-card" id="wb-archive"><div class="wb-card-head"><h2>完整学习档案</h2><span class="np-pill">含提交记录</span></div>' +
      '<p class="wb-muted">把浏览器里的学习数据（笔记、草稿、计划打卡、错因、复习队列、日志、模板默写记录等）与本机 <code>submissions/</code> 里的提交记录（包含代码）打成一个 JSON 文件，用于换电脑 / 重装迁移。不包含任何 API Key、密钥或已停用的旧版 AI 记录。</p>' +
      '<div class="wb-archive-actions"><button type="button" class="primary" onclick="wbArchiveExport()"' + disabled + '>导出完整档案 (.json)</button>' +
      '<button type="button" class="tchip" onclick="wbArchiveImport()"' + disabled + '>导入完整档案</button></div>' +
      '<div class="wb-archive-status wb-muted" id="archive-status" role="status" aria-live="polite">' + status + '</div>' +
      '<div class="wb-muted" style="margin-top:6px">导入会覆盖当前学习数据与 submissions；覆盖前当前 submissions 会自动备份到数据目录的 <code>archive-backups/</code>。原有的「统计 → 学习数据备份」仍然只备份浏览器学习数据。</div></section>';
  }

  const api = { APP, KIND, SERVER_KIND, ARCHIVE_VERSION, buildArchive, parseArchive, renderCard, escHtml };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJArchive = api;
})();
