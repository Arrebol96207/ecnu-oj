/*
 * 自定义用例本（零依赖，可 Node 单测）
 * localStorage.customCases: { [problemId]: [{ id, name, input, expected, createdAt, updatedAt }] }
 * 输入只用于本地 /api/run 自测，不提交、不计入提交记录；随学习备份与完整档案导出/导入。
 */
(() => {
  'use strict';
  const CUSTOM_CASES_KEY = 'customCases';
  const MAX_CASES_PER_PROBLEM = 20;
  const MAX_CASE_NAME = 40;
  const MAX_CASE_INPUT = 262144;
  const MAX_CASE_EXPECTED = 65536;
  const MAX_TOTAL_CHARS = 1500000;
  const MAX_PROBLEMS = 80;

  function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function validProblemId(id) { return typeof id === 'string' && id.length > 0 && id.length <= 80 && /^[\w-]+$/.test(id); }
  function validCaseId(id) { return typeof id === 'string' && id.length <= 80 && /^c-[a-z0-9-]+$/.test(id); }
  function cleanName(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_CASE_NAME);
  }

  function sanitizeCases(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    let problemCount = 0, total = 2;
    let full = false;
    for (const [pid, list] of Object.entries(raw)) {
      if (full) break;
      if (!validProblemId(pid) || !Array.isArray(list)) continue;
      if (problemCount >= MAX_PROBLEMS) break;
      const arr = [];
      const seenIds = new Set(), seenNames = new Set();
      for (const item of list) {
        if (!isPlainObject(item)) continue;
        if (!validCaseId(item.id) || seenIds.has(item.id)) continue;
        const name = cleanName(item.name);
        if (!name || seenNames.has(name)) continue;
        if (typeof item.input !== 'string' || item.input.length > MAX_CASE_INPUT) continue;
        if (typeof item.expected !== 'string' || item.expected.length > MAX_CASE_EXPECTED) continue;
        if (!Number.isFinite(item.createdAt) || !Number.isFinite(item.updatedAt)) continue;
        const clean = { id: item.id, name, input: item.input, expected: item.expected, createdAt: item.createdAt, updatedAt: item.updatedAt };
        const size = JSON.stringify(clean).length + 6;
        if (total + size > MAX_TOTAL_CHARS) { full = true; break; }
        total += size;
        arr.push(clean); seenIds.add(item.id); seenNames.add(name);
        if (arr.length >= MAX_CASES_PER_PROBLEM) break;
      }
      if (arr.length) { out[pid] = arr; problemCount++; }
    }
    return out;
  }

  function readCases(storage) {
    try {
      if (!storage) return {};
      const raw = storage.getItem(CUSTOM_CASES_KEY);
      return raw ? sanitizeCases(JSON.parse(raw)) : {};
    } catch { return {}; }
  }
  function writeCases(storage, data) {
    try {
      if (!storage) return false;
      const clean = sanitizeCases(data);
      if (!Object.keys(clean).length) storage.removeItem(CUSTOM_CASES_KEY);
      else storage.setItem(CUSTOM_CASES_KEY, JSON.stringify(clean));
      return true;
    } catch { return false; }
  }
  function casesForProblem(storage, problemId) {
    if (!validProblemId(problemId)) return [];
    const list = readCases(storage)[problemId];
    return Array.isArray(list) ? list.map(x => ({ ...x })) : [];
  }

  function addCase(storage, problemId, fields, now = Date.now(), rand = Math.random) {
    if (!validProblemId(problemId)) return { ok: false, error: '题号无效，无法保存用例。' };
    if (!isPlainObject(fields)) return { ok: false, error: '用例内容无效。' };
    if (typeof fields.name === 'string' && fields.name.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().length > MAX_CASE_NAME) return { ok: false, error: '用例名称最多 ' + MAX_CASE_NAME + ' 个字符。' };
    const name = cleanName(fields.name);
    if (!name) return { ok: false, error: '请填写用例名称（最多 ' + MAX_CASE_NAME + ' 个字符）。' };
    if (typeof fields.input !== 'string') return { ok: false, error: '用例输入必须是文本。' };
    if (fields.input.length > MAX_CASE_INPUT) return { ok: false, error: '用例输入超过 ' + MAX_CASE_INPUT + ' 字符上限，请精简或直接运行。' };
    let expected = fields.expected;
    if (expected == null) expected = '';
    if (typeof expected !== 'string') return { ok: false, error: '期望输出必须是文本（可留空）。' };
    if (expected.length > MAX_CASE_EXPECTED) return { ok: false, error: '期望输出超过 ' + MAX_CASE_EXPECTED + ' 字符上限，请精简。' };
    const all = readCases(storage);
    const list = all[problemId] || [];
    // 超过 MAX_PROBLEMS 后 sanitizeCases 会直接丢掉多出来的题，writeCases 却仍返回成功。
    // 先在这里拦住，别让用户看到「已保存」而刷新后用例消失。
    if (!all[problemId] && Object.keys(all).length >= MAX_PROBLEMS) {
      return { ok: false, error: '用例本最多保存 ' + MAX_PROBLEMS + ' 道题的用例，请先删除其他题的用例。' };
    }
    if (list.length >= MAX_CASES_PER_PROBLEM) return { ok: false, error: '每题最多保存 ' + MAX_CASES_PER_PROBLEM + ' 个用例，请先删除不用的用例。' };
    if (list.some(x => x.name === name)) return { ok: false, error: '本题已有同名用例「' + name + '」，请换一个名字。' };
    const used = new Set(Object.values(all).flat().map(x => x.id));
    let id = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      const suffix = Math.floor((typeof rand === 'function' ? rand() : Math.random()) * 46655).toString(36).padStart(3, '0');
      id = 'c-' + Number(now).toString(36) + '-' + suffix;
      if (!used.has(id)) break;
      id = '';
    }
    if (!id) id = 'c-' + Number(now).toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    const item = { id, name, input: fields.input, expected, createdAt: now, updatedAt: now };
    const next = { ...all, [problemId]: [...list, item] };
    if (JSON.stringify(next).length > MAX_TOTAL_CHARS) return { ok: false, error: '用例本总大小超过 1.5 MB 上限，请删除一些旧用例后再保存。' };
    if (!writeCases(storage, next)) return { ok: false, error: '浏览器存储不可用或已满，无法保存用例。' };
    return { ok: true, item };
  }

  function removeCase(storage, problemId, caseId) {
    if (!validProblemId(problemId) || !validCaseId(caseId)) return { ok: false, removed: false };
    const all = readCases(storage);
    const list = all[problemId] || [];
    const next = list.filter(x => x.id !== caseId);
    if (next.length === list.length) return { ok: true, removed: false };
    if (next.length) all[problemId] = next; else delete all[problemId];
    if (!writeCases(storage, all)) return { ok: false, removed: false };
    return { ok: true, removed: true };
  }

  const api = {
    CUSTOM_CASES_KEY, MAX_CASES_PER_PROBLEM, MAX_CASE_NAME, MAX_CASE_INPUT, MAX_CASE_EXPECTED, MAX_TOTAL_CHARS, MAX_PROBLEMS,
    validProblemId, validCaseId, cleanName, sanitizeCases, readCases, writeCases, casesForProblem, addCase, removeCase
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJTestCases = api;
})();
