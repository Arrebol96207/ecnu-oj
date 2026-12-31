(() => {
  'use strict';

  const edits = typeof module === 'object' && module.exports ? require('./edit-versions.js') : globalThis.OJEditVersions;
  const BACKUP_VERSION = 1;
  const BACKUP_PREFIXES = ['note-', 'draft-', 'runin-', 'mock-last-'];
  const BACKUP_KEYS = new Set(['linkDone', 'mockHistory', 'mockSummary', 'mock', 'codeSize', 'splitRatio', 'theme', 'leftTab', 'lastProblem', 'planProgress', 'activePlan', 'studyLog', 'mistakeTags', 'reviewQueue', 'templateDrills', 'customCases', 'stressDrafts', 'focusGoal', 'acwingDone', 'acwingDoneAt', 'acwingGoal']);
  const PLAN_IDS = ['review8', 'days56', 'restart28'];
  const LOG_KINDS = new Set(['open', 'code', 'run', 'submit', 'ref', 'template', 'plan', 'focus', 'ai_compare', 'mock_start', 'mock_end', 'mock_abort']);
  const AI_COMPARE_FIELDS = new Set(['t', 'k', 'id', 'methodIndex', 'methodTitle', 'submissionId']);
  const SECRET_FIELDS = new Set(['apikey', 'api_key', 'api-key', 'key', 'secret', 'token', 'accesstoken', 'access_token', 'access-token', 'authorization']);
  const MISTAKE_TAGS = new Set(['边界', '溢出', '复杂度', '审题', '输入输出', '多组数据', '语法/模板', '实现失误']);
  const REVIEW_SOURCES = new Set(['fail', 'manual']);
  const LINK_MARK_PREFIX = 'linkDone:';
  const backupItemKey = key => edits.versionBase(key) ?? key;
  const backupItemCount = data => new Set(Object.keys(data).map(backupItemKey)).size;

  function isBackupKey(key) {
    return typeof key === 'string' && (BACKUP_KEYS.has(key) || BACKUP_PREFIXES.some(prefix => key.startsWith(prefix)) ||
      edits.versionBase(key) !== null);
  }

  function isBackupStorageKey(key) {
    return key === 'linkDone' || (typeof key === 'string' && key.startsWith(LINK_MARK_PREFIX)) || isBackupKey(key);
  }

  function isDataObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function isMockTime(value) {
    return Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
  }

  const isMockSessionId = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

  function aiCompareEventError(ev, index) {
    const prefix = '的第 ' + index + ' 条 AI 对比事件无效';
    for (const key of Object.keys(ev)) if (!AI_COMPARE_FIELDS.has(key)) return prefix + '（含不应保存的字段）';
    if (typeof ev.id !== 'string' || !/^[\w-]{1,80}$/.test(ev.id)) return prefix + '（题号）';
    if (!Number.isSafeInteger(ev.methodIndex) || ev.methodIndex < 1) return prefix + '（方法编号）';
    if (ev.methodTitle !== undefined && (typeof ev.methodTitle !== 'string' || ev.methodTitle.length > 200 || /[\u0000-\u001f\u007f]/.test(ev.methodTitle))) return prefix + '（方法标题无效或过长）';
    if (ev.submissionId !== undefined && (typeof ev.submissionId !== 'string' || ev.submissionId.length > 200 || !/^[\w-]*$/.test(ev.submissionId))) return prefix + '（提交编号）';
    return null;
  }

  function hasSecretField(ev) {
    return Object.keys(ev).some(key => SECRET_FIELDS.has(String(key).toLowerCase()));
  }

  function isMockSession(mock) {
    return isDataObject(mock) && typeof mock.set === 'string' && !!mock.set.trim() &&
      isMockTime(mock.start) && Number.isSafeInteger(mock.durMs) && mock.durMs > 0 &&
      isMockTime(mock.start + mock.durMs) &&
      (mock.scopedDrafts === undefined || typeof mock.scopedDrafts === 'boolean') &&
      (mock.sessionId === undefined || (isMockSessionId(mock.sessionId) && mock.problemIds !== undefined)) &&
      (mock.problemIds === undefined || (Array.isArray(mock.problemIds) && mock.problemIds.length > 0 &&
        mock.problemIds.every(id => typeof id === 'string' && /^[\w-]+$/.test(id)) &&
        new Set(mock.problemIds).size === mock.problemIds.length)) &&
      (mock.end == null || (isMockTime(mock.end) && mock.end >= mock.start && mock.end <= mock.start + mock.durMs));
  }

  function mockSummaryError(sum) {
    if (!isDataObject(sum) || typeof sum.set !== 'string' || !sum.set.trim() ||
        !isMockTime(sum.start) || !isMockTime(sum.end) || sum.end < sum.start) return '的场次或时间无效';
    if (sum.sessionId !== undefined && !isMockSessionId(sum.sessionId)) return '的场次编号无效';
    if (!Array.isArray(sum.rows)) return '缺少 rows（每题明细）';
    for (let i = 0; i < sum.rows.length; i++) {
      const row = sum.rows[i];
      if (!isDataObject(row) || typeof row.title !== 'string' || typeof row.ac !== 'boolean' ||
          !Number.isSafeInteger(row.attempts) || row.attempts < (row.ac ? 1 : 0) ||
          (row.id != null && (typeof row.id !== 'string' || !/^[\w-]+$/.test(row.id))) ||
          (row.acAt != null && (!isMockTime(row.acAt) || row.acAt > sum.end - sum.start)) ||
          (row.failAt != null && (!isMockTime(row.failAt) || row.failAt < sum.start || row.failAt > sum.end)) ||
          (row.fail_submission_id != null && (typeof row.fail_submission_id !== 'string' || !/^[\w-]+$/.test(row.fail_submission_id))) ||
          (row.hasFail != null && typeof row.hasFail !== 'boolean') ||
          (row.failArchived != null && typeof row.failArchived !== 'boolean')) {
        return '的第 ' + (i + 1) + ' 题明细无效';
      }
    }
    if (sum.total !== sum.rows.length || sum.acCount !== sum.rows.filter(row => row.ac).length) {
      return '的汇总与每题明细不一致';
    }
    return null;
  }

  function parseLinkDone(raw) {
    try {
      const marks = JSON.parse(raw);
      return isDataObject(marks) ? marks : null;
    } catch { return null; }
  }

  function linkMarkKeys(storage, keys = edits.storageKeys(storage)) {
    return keys.filter(key => key.startsWith(LINK_MARK_PREFIX));
  }

  function collectLinkMarks(storage, keys) {
    const marks = Object.create(null);
    try {
      const legacy = parseLinkDone(storage.getItem('linkDone'));
      for (const [url, done] of Object.entries(legacy || {})) if (done) marks[url] = true;
    } catch {}
    try {
      for (const key of linkMarkKeys(storage, keys)) {
        const url = key.slice(LINK_MARK_PREFIX.length);
        const value = storage.getItem(key);
        if (value === '1') marks[url] = true;
        else if (value === '0') delete marks[url];
      }
    } catch {}
    return marks;
  }

  function fieldError(key, value) {
    if (typeof value !== 'string') return '应为文本';
    if (edits.versionBase(key)) return edits.parseVersion(key, value) ? null : '的保存版本无效';
    if (key.startsWith('mock-last-')) return /^[\w-]+$/.test(value) ? null : '的题号无效';
    switch (key) {
      case 'theme': return ['light', 'dark'].includes(value) ? null : '无效';
      case 'leftTab': return ['stmt', 'ref', 'note', 'hist'].includes(value) ? null : '无效';
      case 'lastProblem': return /^[\w-]+$/.test(value) ? null : '无效';
      case 'activePlan': return PLAN_IDS.includes(value) ? null : '无效';
      case 'planProgress': {
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的 JSON 无效'; }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '应为按计划保存的打卡记录';
        for (const [pid, marks] of Object.entries(parsed)) {
          if (!PLAN_IDS.includes(pid)) return '含未知计划编号';
          if (!marks || typeof marks !== 'object' || Array.isArray(marks)) return '的打卡记录格式无效';
          for (const [code, done] of Object.entries(marks)) {
            if (!/^(?:D\d{1,3}|W\d{1,2})$/.test(code) || typeof done !== 'boolean') return '的打卡条目无效';
          }
        }
        return null;
      }
      case 'studyLog': {
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的 JSON 无效'; }
        if (!Array.isArray(parsed)) return '应为学习日志列表';
        if (parsed.length > 10000) return '的条数过多';
        for (let i = 0; i < parsed.length; i++) {
          const ev = parsed[i];
          if (!ev || typeof ev !== 'object' || Array.isArray(ev) || !Number.isFinite(ev.t) || typeof ev.k !== 'string' || !LOG_KINDS.has(ev.k)) return '的第 ' + (i + 1) + ' 条事件无效';
          if (ev.k === 'ai_compare') {
            const error = aiCompareEventError(ev, i + 1);
            if (error) return error;
          } else if (hasSecretField(ev)) return '的第 ' + (i + 1) + ' 条事件无效（含不应保存的字段）';
        }
        return null;
      }
      case 'mistakeTags': {
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的 JSON 无效'; }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '应为按题保存的错因标签数据';
        for (const [id, item] of Object.entries(parsed)) {
          if (!/^[\w-]+$/.test(id)) return '含非法题号';
          if (!item || typeof item !== 'object' || Array.isArray(item)) return '的错因数据格式无效';
          if (!Array.isArray(item.tags) || item.tags.some(tag => typeof tag !== 'string' || !MISTAKE_TAGS.has(tag)) || new Set(item.tags).size !== item.tags.length) return '的错因标签无效';
          if (typeof item.note !== 'string' || item.note.length > 240) return '的错因复盘备注无效或过长';
          if (item.updatedAt != null && !Number.isFinite(item.updatedAt)) return '的更新时间无效';
          if (item.reflection !== undefined) {
            if (!item.reflection || typeof item.reflection !== 'object' || Array.isArray(item.reflection)) return '的四问复盘格式无效';
            const allowed = ['approach', 'complexity', 'blocker', 'signal'];
            for (const key of Object.keys(item.reflection)) {
              if (!allowed.includes(key)) return '的四问复盘含未知字段';
              if (typeof item.reflection[key] !== 'string' || item.reflection[key].length > 400) return '的四问复盘内容无效或过长';
            }
          }
        }
        return null;
      }
      case 'customCases': {
        if (value.length > 1500000) return '的自定义用例总体积超过上限';
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的自定义用例 JSON 无效'; }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '的自定义用例应为按题保存的对象';
        let problems = 0, total = 2;
        for (const [pid, list] of Object.entries(parsed)) {
          if (!/^[\w-]{1,80}$/.test(pid)) return '的自定义用例含非法题号';
          if (!Array.isArray(list)) return '的自定义用例列表格式无效';
          if (++problems > 80) return '的自定义用例题数超过上限';
          if (list.length > 20) return '的自定义用例每题最多保存 20 条';
          const ids = new Set(), names = new Set();
          for (const item of list) {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return '的自定义用例条目格式无效';
            if (typeof item.id !== 'string' || !/^c-[a-z0-9-]+$/.test(item.id) || item.id.length > 80 || ids.has(item.id)) return '的自定义用例编号无效或重复';
            if (typeof item.name !== 'string' || !item.name.trim() || item.name.length > 40 || /[\u0000-\u001f\u007f]/.test(item.name) || names.has(item.name.trim())) return '的自定义用例名称无效或重复';
            if (typeof item.input !== 'string' || item.input.length > 262144) return '的自定义用例输入无效或过长';
            if (typeof item.expected !== 'string' || item.expected.length > 65536) return '的自定义用例期望输出无效或过长';
            if (!Number.isFinite(item.createdAt) || !Number.isFinite(item.updatedAt)) return '的自定义用例时间无效';
            ids.add(item.id); names.add(item.name.trim());
            total += JSON.stringify(item).length + 6;
          }
        }
        if (total > 1500000) return '的自定义用例总体积超过上限';
        return null;
      }
      case 'stressDrafts': {
        if (value.length > 900000) return '的对拍草稿总体积超过上限';
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的对拍草稿 JSON 无效'; }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '的对拍草稿应为按题保存的对象';
        let count = 0, total = 2;
        for (const [pid, draft] of Object.entries(parsed)) {
          if (!/^[\w-]{1,80}$/.test(pid)) return '的对拍草稿含非法题号';
          if (++count > 80) return '的对拍草稿题数超过上限';
          if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return '的对拍草稿条目格式无效';
          for (const [key, limit] of [['generator', 300000], ['reference', 300000], ['seed', 80], ['rounds', 20], ['maxInput', 20]]) {
            if (typeof draft[key] !== 'string' || draft[key].length > limit) return '的对拍草稿字段无效或过长';
          }
          total += JSON.stringify(draft).length + 8;
        }
        if (total > 900000) return '的对拍草稿总体积超过上限';
        return null;
      }
      case 'reviewQueue': {
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的 JSON 无效'; }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '应为按题保存的复习队列';
        for (const [id, item] of Object.entries(parsed)) {
          if (!/^[\w-]+$/.test(id)) return '含非法题号';
          if (!item || typeof item !== 'object' || Array.isArray(item)) return '的复习条目无效';
          if (!Number.isInteger(item.stage) || item.stage < 0 || item.stage > 4) return '的复习阶段无效';
          if (!Number.isFinite(item.due) || !Number.isFinite(item.addedAt) || !Number.isFinite(item.lastAt)) return '的复习时间无效';
          if (!REVIEW_SOURCES.has(item.source)) return '的复习来源无效';
        }
        return null;
      }
      case 'templateDrills': {
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的 JSON 无效'; }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '应为按模板保存的默写记录';
        for (const [name, item] of Object.entries(parsed)) {
          if (typeof name !== 'string' || !name.trim() || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) return '含非法模板名';
          if (!item || typeof item !== 'object' || Array.isArray(item)) return '的默写记录格式无效';
          if (!Number.isInteger(item.streak) || item.streak < 0 || item.streak > 5) return '的默写连续次数无效';
          if (!Number.isInteger(item.attempts) || item.attempts < 0 || item.attempts > 9999) return '的默写次数无效';
          if (!Number.isFinite(item.lastAt)) return '的默写时间无效';
          if (!['know', 'again', 'hard', 'good', 'easy'].includes(item.lastResult)) return '的默写结果无效';
          const hasSchedule = ['due', 'interval', 'ease', 'reps', 'lapses'].some(key => key in item);
          if (hasSchedule) {
            if (!Number.isFinite(item.due)) return '的默写到期时间无效';
            if (!Number.isInteger(item.interval) || item.interval < 1 || item.interval > 90) return '的默写间隔无效';
            if (typeof item.ease !== 'number' || !Number.isFinite(item.ease) || item.ease < 1.3 || item.ease > 2.8) return '的默写难度系数无效';
            if (!Number.isInteger(item.reps) || item.reps < 0 || item.reps > 9999) return '的默写连续成功次数无效';
            if (!Number.isInteger(item.lapses) || item.lapses < 0 || item.lapses > 9999) return '的默写遗忘次数无效';
          }
        }
        return null;
      }
      case 'aiConfig': {
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的 JSON 无效'; }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '应为 AI 接口配置';
        if ('apiKey' in parsed) return '不能包含 API Key（密钥不应写入备份）';
        for (const key of Object.keys(parsed)) if (key !== 'baseUrl' && key !== 'model') return '含未知配置项';
        if (parsed.baseUrl != null && (typeof parsed.baseUrl !== 'string' || parsed.baseUrl.length > 300)) return '的接口地址无效';
        if (parsed.model != null && (typeof parsed.model !== 'string' || parsed.model.length > 120)) return '的模型名无效';
        return null;
      }
      case 'aiReports': {
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的 JSON 无效'; }
        if (!Array.isArray(parsed)) return '应为 AI 诊断档案列表';
        if (parsed.length > 10) return '的条数超过 10 条上限';
        const seenIds = new Set();
        for (const item of parsed) {
          if (!item || typeof item !== 'object' || Array.isArray(item)) return '的诊断记录格式无效';
          if (typeof item.id !== 'string' || !/^[a-z0-9-]{4,60}$/.test(item.id) || seenIds.has(item.id)) return '的诊断记录编号无效';
          seenIds.add(item.id);
          if (!Number.isFinite(item.createdAt)) return '的诊断时间无效';
          if (typeof item.content !== 'string' || !item.content.trim() || item.content.length > 30000) return '的诊断内容无效或过长';
          if (typeof item.model !== 'string' || item.model.length > 120) return '的模型名无效';
          if (typeof item.providerHost !== 'string' || item.providerHost.length > 120) return '的服务主机无效';
        }
        return null;
      }
      case 'codeSize': return /^\d+$/.test(value) && Number(value) >= 11 && Number(value) <= 22 ? null : '超出字号范围';
      case 'splitRatio': return Number(value) >= 0.2 && Number(value) <= 0.6 ? null : '超出分栏比例范围';
      case 'focusGoal': return /^(?:1[5-9]|[2-9]\d|1\d\d|2[0-3]\d|240)$/.test(String(value)) ? null : '的每日专注目标无效（应为 15–240 分钟的整数）';
      case 'acwingDone': {
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的 AcWing 本地刷题标记 JSON 无效'; }
        if (!Array.isArray(parsed)) return '的 AcWing 本地刷题标记应为题号数组';
        if (parsed.length > 1000) return '的 AcWing 本地刷题标记过多';
        const seen = new Set();
        for (const item of parsed) {
          if (!Number.isInteger(item) || item <= 0 || item > 9999999) return '的 AcWing 本地刷题标记含非法题号';
          if (seen.has(item)) return '的 AcWing 本地刷题标记含重复题号';
          seen.add(item);
        }
        return null;
      }
      case 'acwingDoneAt': {
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的 AcWing 每日完成时间 JSON 无效'; }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '的 AcWing 每日完成时间应为题号到时间戳的对象';
        const entries = Object.entries(parsed);
        if (entries.length > 2000) return '的 AcWing 每日完成时间记录过多';
        for (const [key, stamp] of entries) {
          const id = Number(key);
          if (!Number.isInteger(id) || id <= 0 || id > 9999999) return '的 AcWing 每日完成时间含非法题号';
          if (!Number.isFinite(stamp) || stamp <= 0 || stamp > 9999999999999) return '的 AcWing 每日完成时间含非法时间戳';
        }
        return null;
      }
      case 'acwingGoal': return /^(?:5|8|10|15)$/.test(String(value)) ? null : '的 AcWing 每日目标无效（应为 5 / 8 / 10 / 15 题）';
      case 'linkDone': {
        const marks = parseLinkDone(value);
        return marks && Object.values(marks).every(done => typeof done === 'boolean') ? null : '应为按链接保存的勾选状态';
      }
      case 'mock':
      case 'mockSummary':
      case 'mockHistory': {
        let parsed;
        try { parsed = JSON.parse(value); } catch { return '的 JSON 无效'; }
        if (key === 'mock') return isMockSession(parsed) ? null : '的场次或时间无效';
        if (key === 'mockSummary') return mockSummaryError(parsed);
        if (!Array.isArray(parsed)) return '应为成绩列表';
        for (let i = 0; i < parsed.length; i++) {
          const error = mockSummaryError(parsed[i]);
          if (error) return '第 ' + (i + 1) + ' 场' + error;
        }
        return null;
      }
      default: return null;
    }
  }

  function parseBackup(text) {
    let payload;
    try { payload = JSON.parse(text); } catch { throw new Error('这个文件不是有效的 JSON'); }
    if (!isDataObject(payload) || payload.app !== 'ecnu-oj' || !isDataObject(payload.data)) {
      throw new Error('这不是本 OJ 导出的备份文件');
    }
    if (payload.version !== BACKUP_VERSION) throw new Error('不支持此备份版本（当前支持版本 ' + BACKUP_VERSION + '）');
    const entries = Object.entries(payload.data).filter(([key]) => isBackupKey(key));
    if (!entries.length) throw new Error('备份里没有可导入的数据');
    for (const [key, value] of entries) {
      const error = fieldError(key, value);
      if (error) throw new Error('备份项「' + key + '」' + error);
    }
    return entries;
  }

  function backupItemContent(storage, key, keys, groups) {
    const value = storage.getItem(key);
    if (edits.isEditKey(key)) {
      const {versions} = edits.readEdit(storage, key, groups.get(key) || []);
      if (versions.length) {
        const contents = versions.map(version => version.text);
        if (value !== null && !edits.parseVersion(key, value) && !contents.includes(value)) contents.push(value);
        return contents;
      }
    } else if (key === 'linkDone') {
      if (value === null && !linkMarkKeys(storage, keys).length) return null;
      return Object.keys(collectLinkMarks(storage, keys)).sort();
    }
    return value === null ? null : [value];
  }

  function previewBackup(storage, keys, changes, restoring) {
    const after = new Map(changes);
    const nextKeys = [...new Set([...keys, ...restoring.keys()])].filter(key => after.get(key) !== null);
    const next = { getItem: key => after.has(key) ? after.get(key) : storage.getItem(key) };
    const preview = { added:0, replaced:0, unchanged:0 };
    const currentGroups = edits.groupVersionKeys(keys);
    const incomingGroups = edits.groupVersionKeys(nextKeys);
    for (const key of new Set([...restoring.keys()].map(backupItemKey))) {
      const local = backupItemContent(storage, key, keys, currentGroups);
      const incoming = backupItemContent(next, key, nextKeys, incomingGroups);
      if (local === null) preview.added++;
      else if (local.length === incoming?.length && local.every((text, i) => text === incoming[i])) preview.unchanged++;
      else preview.replaced++;
    }
    return preview;
  }

  function applyBackup(storage, entries, confirmImport, options = {}) {
    const replace = !!(options && options.replace);
    const restoring = new Map(entries);
    const manifest = new Set(entries.map(([key]) => key));
    const versionsByBase = edits.groupVersionKeys(restoring.keys());
    const baseKeys = new Set([...restoring.keys()].filter(edits.isEditKey));
    for (const base of versionsByBase.keys()) baseKeys.add(base);
    // 版本 1 导出含供旧版读取的文本副本。已有同文保存版本时只还原一次。
    const redundant = new Set();
    const backup = { getItem: key => restoring.get(key) ?? null };
    for (const [base, keys] of versionsByBase) {
      if (!restoring.has(base)) continue;
      const { versions } = edits.readEdit(backup, base, keys);
      if (versions.some(version => version.text === restoring.get(base))) {
        redundant.add(base);
        restoring.delete(base);
      }
    }
    const keys = edits.storageKeys(storage);
    const keepForReplace = key => {
      if (key.startsWith(LINK_MARK_PREFIX)) return false;
      if (key === 'linkDone') return manifest.has('linkDone');
      // 完整恢复必须严格回到导出时的键集合。旧版本键即使属于同一个
      // note/draft/runin 基础项，也不能因为 base 相同而继续残留。
      return manifest.has(key);
    };
    const clear = keys.filter(key => replace
      ? isBackupStorageKey(key) && !keepForReplace(key)
      : !restoring.has(key) &&
        (redundant.has(key) || (restoring.has('linkDone') && key.startsWith(LINK_MARK_PREFIX)) ||
          baseKeys.has(edits.versionBase(key)) ||
          (baseKeys.has(key) && edits.parseVersion(key, storage.getItem(key)))));
    const changes = clear.map(key => [key, null]).concat(Array.from(restoring));
    const preview = previewBackup(storage, keys, changes, restoring);
    const total = preview.added + preview.replaced + preview.unchanged;
    const before = new Map(changes.map(([key]) => [key, storage.getItem(key)]));
    if (!confirmImport(preview)) return 0;
    const written = [];
    const write = (key, value) => value === null ? storage.removeItem(key) : storage.setItem(key, value);
    try {
      for (const [key, value] of changes) {
        if (before.get(key) === value) continue;
        write(key, value);
        written.push([key, value]);
      }
    } catch (error) {
      let restored = true;
      for (const [key, value] of written.reverse()) {
        try {
          // 写入后若另一标签页已更新同一项，保留它的更新。
          if (storage.getItem(key) === value) write(key, before.get(key));
        } catch { restored = false; }
      }
      throw new Error('浏览器无法保存备份。' + (restored ? '已撤回本次写入。' : '有已写入的项目未能撤回。'), { cause: error });
    }
    return total;
  }

  function createStudyBackup(getStorage, now = () => new Date()) {
    function collect() {
      try {
        const storage = getStorage();
        const data = {};
        let hasLinkMarks = false;
        const keys = edits.storageKeys(storage);
        const versioned = edits.groupVersionKeys(keys);
        for (const key of keys) {
          const base = edits.versionBase(key);
          if (key === 'linkDone' || key.startsWith(LINK_MARK_PREFIX)) {
            hasLinkMarks = true;
          } else if (!base && isBackupKey(key)) {
            const value = storage.getItem(key);
            if (edits.isEditKey(key) && edits.parseVersion(key, value)) {
              if (!versioned.has(key)) versioned.set(key, []);
            } else if (value != null) data[key] = value;
          }
        }
        for (const [base, names] of versioned) {
          const {current, versions} = edits.readEdit(storage, base, names);
          if (!versions.length) continue;
          data[base] = current.text;  // 旧版可以读取这一份，新版还能恢复其他版本。
          for (const version of versions) {
            const {id, text, savedAt, replaces} = version;
            data[edits.versionKey(base, id)] = JSON.stringify({text, savedAt, replaces});
          }
        }
        if (hasLinkMarks) data.linkDone = JSON.stringify(collectLinkMarks(storage,keys));
        return { app: 'ecnu-oj', version: BACKUP_VERSION, exportedAt: now().toISOString(), data };
      } catch { return null; }
    }

    function exportFile() {
      const payload = collect();
      if (!payload) return null;
      return {
        filename: 'oj-backup-' + payload.exportedAt.slice(0, 10) + '.json',
        text: JSON.stringify(payload, null, 2),
        count: backupItemCount(payload.data)
      };
    }

    function importText(text, confirmImport, lockEdits = action => action(), options = {}) {
      // 兼容旧调用方，同时允许第三个参数直接传入 {replace:true}。
      if (lockEdits && typeof lockEdits === 'object') {
        options = lockEdits;
        lockEdits = action => action();
      }
      const entries = parseBackup(text);
      return lockEdits(() => applyBackup(getStorage(), entries, confirmImport, options));
    }

    function readLinkDone() {
      try { return collectLinkMarks(getStorage()); } catch { return Object.create(null); }
    }

    function replaceLinkDone(raw) {
      const marks = parseLinkDone(raw);
      if (!marks) return false;
      try {
        const storage = getStorage();
        const keys = linkMarkKeys(storage);
        storage.setItem('linkDone', JSON.stringify(marks));
        let saved = true;
        for (const key of keys) {
          try { storage.removeItem(key); } catch { saved = false; }
        }
        return saved;
      } catch { return false; }
    }

    return { collect, exportFile, importText, readLinkDone, replaceLinkDone };
  }

  const api = { LINK_MARK_PREFIX, isBackupKey, isBackupStorageKey, backupItemCount, isMockSession, mockSummaryError, createStudyBackup };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJStudyBackup = api;
})();
