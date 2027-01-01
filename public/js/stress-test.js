(() => {
  'use strict';

  // ── 纯函数内核（可 Node 单测）────────────────────────────────────────────
  function hashString(text) {
    let h = 2166136261;
    const s = String(text == null ? '' : text);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function parseSeed(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return 1;
    if (/^\d+$/.test(raw)) {
      const n = Number(raw);
      if (Number.isSafeInteger(n) && n >= 0) return n >>> 0;
    }
    return hashString(raw) || 1;
  }

  // mulberry32：同一 seed 得到同一序列，跨浏览器/机器一致。
  function mulberry32(seed) {
    let a = Number(seed) >>> 0;
    return function next() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randInt(rng, min, max) {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    if (hi < lo) return lo;
    return lo + Math.floor(rng() * (hi - lo + 1));
  }

  function parseReferenceMethods(markdown) {
    const text = String(markdown == null ? '' : markdown).replace(/\r\n/g, '\n');
    const head = text.match(/^##\s*参考实现\s*$/m);
    if (!head) return [];
    const rest = text.slice(head.index + head[0].length);
    const next = rest.search(/^##\s/m);
    const section = next >= 0 ? rest.slice(0, next) : rest;
    const methods = [];
    const re = /^###\s+(.+?)\s*\n+```cpp\r?\n([\s\S]*?)```/gm;
    let m;
    while ((m = re.exec(section))) {
      methods.push({ index: methods.length + 1, title: m[1].trim(), code: m[2].replace(/\s+$/, '') });
    }
    return methods;
  }

  function clampSettings(input) {
    const src = input || {};
    const num = value => (value === '' || value == null || !Number.isFinite(Number(value))) ? NaN : Number(value);
    const rounds = Math.min(500, Math.max(1, Number.isFinite(num(src.rounds)) ? Math.floor(num(src.rounds)) : 10));
    const maxInput = Math.min(MAX_STRESS_INPUT, Math.max(1000, Number.isFinite(num(src.maxInput)) ? Math.floor(num(src.maxInput)) : 200000));
    return { seed: parseSeed(src.seed), rounds, maxInput };
  }

  function normalizeGeneratedOutput(text) {
    const raw = String(text == null ? '' : text).replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    return raw ? raw + '\n' : '';
  }

  function caseName(seed, round, limit) {
    const max = Number.isInteger(limit) && limit > 0 ? limit : 40;
    return ('对拍反例 seed=' + String(seed) + ' #' + String(round)).slice(0, max);
  }

  function compareOutputs(actual, expected) {
    const output = typeof globalThis !== 'undefined' && globalThis.OJOutput;
    if (output && typeof output.outputMismatch === 'function') {
      return output.outputMismatch(String(actual == null ? '' : actual), String(expected == null ? '' : expected));
    }
    // 无 OJOutput 时（Node 单测）使用相同规则：去行尾空白、容忍文末空行。
    const lines = text => {
      const arr = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n').map(line => line.replace(/[ \t]+$/, ''));
      while (arr.length && arr[arr.length - 1] === '') arr.pop();
      return arr;
    };
    const left = lines(actual), right = lines(expected);
    const count = Math.max(left.length, right.length);
    for (let i = 0; i < count; i++) {
      const a = left[i] ?? '', b = right[i] ?? '';
      if (a === b) continue;
      let at = 0, column = 1;
      while (at < a.length && at < b.length && a.codePointAt(at) === b.codePointAt(at)) {
        at += a.codePointAt(at) > 0xffff ? 2 : 1;
        column++;
      }
      return { line: i + 1, column, start: Math.max(1, column - 32), expected: b.slice(at, at + 80), got: a.slice(at, at + 80) };
    }
    return null;
  }

  // ── 内置生成器（独立模块，便于维护与约束校验）──────────────────────────
  const genApi = (typeof module === 'object' && module.exports)
    ? require('./stress-generators.js')
    : globalThis.OJStressGenerators;
  const GENERATORS = genApi.GENERATORS;
  const generatorTemplate = genApi.generatorTemplate;

  const MAX_STRESS_INPUT = 262144;
  const api = { hashString, parseSeed, mulberry32, randInt, parseReferenceMethods, clampSettings,
    normalizeGeneratedOutput, caseName, compareOutputs, generatorTemplate, GENERATORS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJStress = api;

  // ── 浏览器 UI 控制器（仅在浏览器中执行）──────────────────────────────────
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const DRAFT_KEY = 'stressDrafts';
  const MAX_DRAFT_CHARS = 900000;
  const state = {
    running: false, paused: false, cancel: false, problemId: '', round: 0, seed: 1, rounds: 0,
    completed: 0, locked: false, refs: [], refsLoadedFor: '', drafts: new Map(), draftsLoaded: false,
    outputs: null, sourceCode: '', sourceRef: '', sourceGen: '', activeAbort: null, draftWarning: '',
    shrinking: false, shrinkAbort: null, draftTimer: null
  };

  const $ = id => document.getElementById(id);
  const escText = value => String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const setStatus = text => { const el = $('stress-status'); if (el) el.textContent = text || ''; };
  const setResult = html => { const el = $('stress-result'); if (el) el.innerHTML = html || ''; };
  const problemId = () => (typeof wbCaseProblemId === 'function' ? wbCaseProblemId() : '');
  const storage = () => (typeof wbCaseStorage === 'function' ? wbCaseStorage() : null);
  const validateInput = (id, text) => {
    const v = globalThis.OJStressValidate;
    return v && typeof v.validateInput === 'function' ? v.validateInput(id, text) : '';
  };

  function readStoredDrafts() {
    const map = new Map();
    try {
      const st = storage(); const raw = st && st.getItem(DRAFT_KEY);
      if (!raw) return map;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return map;
      for (const [id, d] of Object.entries(data)) {
        if (!d || typeof d !== 'object' || !/^[\w-]{1,80}$/.test(id)) continue;
        map.set(id, {
          generator: typeof d.generator === 'string' ? d.generator.slice(0, 300000) : '',
          reference: typeof d.reference === 'string' ? d.reference.slice(0, 300000) : '',
          seed: typeof d.seed === 'string' ? d.seed.slice(0, 80) : '1',
          rounds: typeof d.rounds === 'string' ? d.rounds.slice(0, 20) : '10',
          maxInput: typeof d.maxInput === 'string' ? d.maxInput.slice(0, 20) : '200000'
        });
      }
    } catch {}
    return map;
  }

  function ensureDraftsLoaded() {
    if (state.draftsLoaded) return;
    state.drafts = readStoredDrafts();
    state.draftsLoaded = true;
  }

  function writeStoredDrafts() {
    const st = storage(); if (!st) return { ok: false, error: '本机存储不可用' };
    try {
      const obj = {};
      for (const [id, d] of state.drafts) obj[id] = d;
      const raw = JSON.stringify(obj);
      if (raw.length > MAX_DRAFT_CHARS) return { ok: false, error: '草稿超过 ' + Math.round(MAX_DRAFT_CHARS / 10000) + ' 万字符上限' };
      st.setItem(DRAFT_KEY, raw);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: '本机存储已满或被禁用' };
    }
  }

  function saveDraft() {
    if (!state.problemId || state.locked) return;
    ensureDraftsLoaded();
    state.drafts.set(state.problemId, {
      generator: $('stress-generator')?.value || '',
      reference: $('stress-ref-code')?.value || '',
      seed: $('stress-seed')?.value || '1',
      rounds: $('stress-rounds')?.value || '10',
      maxInput: $('stress-max-input')?.value || '200000'
    });
    const saved = writeStoredDrafts();
    if (saved.ok) {
      if (state.draftWarning && $('stress-status')?.textContent === state.draftWarning) setStatus('');
      state.draftWarning = '';
    } else {
      state.draftWarning = '草稿未保存：' + saved.error + '。请清理其他题草稿或缩短参考代码。';
      setStatus(state.draftWarning);
    }
  }

  function scheduleDraftSave() {
    if (state.draftTimer) clearTimeout(state.draftTimer);
    state.draftTimer = setTimeout(() => { state.draftTimer = null; saveDraft(); }, 350);
  }

  function loadDraft(id) {
    ensureDraftsLoaded();
    const draft = state.drafts.get(id);
    if ($('stress-generator')) $('stress-generator').value = draft ? draft.generator : generatorTemplate(id);
    if ($('stress-ref-code')) $('stress-ref-code').value = draft ? draft.reference : '';
    if ($('stress-seed')) $('stress-seed').value = draft ? draft.seed : '1';
    if ($('stress-rounds')) $('stress-rounds').value = draft ? draft.rounds : '10';
    if ($('stress-max-input')) {
      const raw = draft ? Number(draft.maxInput) : 200000;
      const maxInput = Number.isFinite(raw) ? Math.min(MAX_STRESS_INPUT, Math.max(1000, Math.floor(raw))) : 200000;
      $('stress-max-input').value = String(maxInput);
    }
  }

  function fillMethods(methods, keepSelection) {
    const select = $('stress-ref-method');
    if (!select) return;
    state.refs = methods;
    const previous = keepSelection ? select.value : '-1';
    select.innerHTML = '<option value="-1">（手动粘贴参考代码）</option>' + methods.map(m =>
      '<option value="' + (m.index - 1) + '">方法 ' + m.index + ' · ' + escText(m.title) + '</option>').join('');
    const currentCode = ($('stress-ref-code') && $('stress-ref-code').value || '').trim();
    const matched = methods.findIndex(m => m.code.trim() === currentCode);
    if (matched >= 0) select.value = String(matched);
    else if (currentCode) select.value = '-1';
    else if (methods.some(m => String(m.index - 1) === previous)) select.value = previous;
    else select.value = methods.length ? '0' : '-1';
  }

  async function loadReference(silent) {
    const id = problemId();
    if (!id) return;
    if (isLocked()) {
      if (!silent) setStatus('模考进行中或已结束，题解参考实现已锁定。');
      fillMethods([], false);
      return;
    }
    try {
      const data = await apiJson('/api/ref/' + id, {}, () => problemId() === id);
      if (problemId() !== id || isLocked()) return;
      const methods = parseReferenceMethods(data && data.ref_md || '');
      state.refsLoadedFor = id;
      fillMethods(methods, true);
      if (methods.length && $('stress-ref-code') && !$('stress-ref-code').value.trim()) {
        $('stress-ref-code').value = methods[0].code;
        if ($('stress-ref-method')) $('stress-ref-method').value = '0';
        scheduleDraftSave();
      }
      if (!silent) setStatus(methods.length ? '已载入本题 ' + methods.length + ' 份参考实现。' : '本题没有参考实现，请手动粘贴参考代码。');
    } catch (e) {
      if (problemId() === id) state.refsLoadedFor = '';
      if (!silent) setStatus('参考实现加载失败：' + (e && e.message || e));
    }
  }

  function isLocked() {
    return (typeof getMock === 'function' && !!getMock()) ||
      (typeof endedMockEditor === 'function' && !!endedMockEditor());
  }

  function abortActive() {
    try { if (state.activeAbort) state.activeAbort.abort(); } catch {}
  }

  function syncProblem(id) {
    if (!id) return;
    if (id !== state.problemId) {
      if (!state.locked) saveDraft();
      if (state.running) { state.cancel = true; abortActive(); }
      if (state.shrinking) { try { state.shrinkAbort?.abort(); } catch {} }
      state.problemId = id;
      state.refsLoadedFor = '';
      state.outputs = null;
      loadDraft(id);
      setResult('');
      setStatus(state.draftWarning || '');
    }
    if (isLocked()) {
      state.refs = [];
      state.refsLoadedFor = '';
      if ($('stress-ref-code')) $('stress-ref-code').value = '';
      fillMethods([], false);
    } else if (!state.refsLoadedFor && !state.running) {
      state.refsLoadedFor = id;
      loadReference(true);
    }
    syncState();
  }

  function syncState() {
    const locked = isLocked();
    if (locked && !state.locked) {
      // 进入模考：先保存用户输入，再把参考代码从界面收起，结束后恢复。
      saveDraft();
      state.locked = true;
      if (state.running) { state.cancel = true; abortActive(); }
      if (state.shrinking) { try { state.shrinkAbort?.abort(); } catch {} }
      if ($('stress-ref-code')) $('stress-ref-code').value = '';
      state.outputs = null;
      setResult('');
      state.refs = [];
      state.refsLoadedFor = '';
      fillMethods([], false);
    } else if (!locked && state.locked) {
      state.locked = false;
      if (state.problemId) {
        loadDraft(state.problemId);
        state.refsLoadedFor = state.problemId;
        loadReference(true);
      }
    }
    const start = $('stress-start'), pause = $('stress-pause'), stop = $('stress-stop');
    if (start) start.disabled = state.running || state.shrinking || locked;
    if (pause) { pause.disabled = !state.running; pause.textContent = state.paused ? '继续' : '暂停'; }
    if (stop) stop.disabled = !(state.running || state.shrinking);
    if (locked && !state.running) setStatus(typeof getMock === 'function' && getMock()
      ? '模考进行中，题解已锁定，对拍暂不可用。' : '本场模考已结束，切回练习后才能继续对拍。');
  }

  function waitWhilePaused() {
    if (!state.paused) return Promise.resolve();
    setStatus('已暂停（已完成 ' + state.completed + ' / ' + state.rounds + ' 轮）');
    return new Promise(resolve => {
      const check = () => {
        if (state.cancel || !state.paused) { resolve(); return; }
        setTimeout(check, 120);
      };
      check();
    });
  }

  function compileFailureHtml(title, result) {
    return '<div class="stress-fail"><b>' + escText(title) + '</b><pre>' + escText(result.ce || result.error || '') + '</pre></div>';
  }

  function renderCounterexample() {
    const out = state.outputs;
    if (!out) { setResult(''); return; }
    const diff = out.mismatch ? '<div class="stress-cmp"><b>首处差异：第 ' + out.mismatch.line + ' 行，第 ' + out.mismatch.column + ' 列</b><p>期望片段：<code>' + escText(out.mismatch.expected) + '</code></p><p>实际片段：<code>' + escText(out.mismatch.got) + '</code></p></div>' : '';
    const abnormal = out.abnormalText ? '<div class="stress-cmp"><b>我的代码运行异常</b><p>' + escText(out.abnormalText) + '</p></div>' : '';
    const shrunk = out.shrunkFrom ? '<div class="stress-note">已缩小反例：' + out.shrunkFrom + ' → ' + out.input.length + ' 字符。</div>' : '';
    const previewText = (value, limit = 12000) => {
      const text = String(value == null ? '' : value);
      if (text.length <= limit) return text;
      return text.slice(0, limit) + '\n…（已截断显示，共 ' + text.length + ' 字符；保存到用例本会保留完整内容）';
    };
    const shrinkLabel = state.shrinking ? '正在缩小…' : '尝试缩小输入';
    setResult('<div class="stress-fail"><b>找到反例 · 第 ' + out.round + ' 轮 · seed=' + escText(out.seed) + '</b>' + diff + abnormal + shrunk +
      '<div class="stress-col"><b>测试输入</b><pre>' + escText(previewText(out.input)) + '</pre></div>' +
      '<div class="stress-col"><b>参考输出</b><pre>' + escText(previewText(out.expected || '（无输出）')) + '</pre></div>' +
      '<div class="stress-col"><b>我的输出</b><pre>' + escText(previewText(out.actual || '（无输出）')) + '</pre></div>' +
      '<div class="stress-actions"><button type="button" class="tchip" onclick="wbStressSaveCase()">保存到用例本</button>' +
      '<button type="button" class="tchip" id="stress-shrink-btn" onclick="wbStressShrink()"' + (state.shrinking ? ' disabled' : '') + '>' + shrinkLabel + '</button>' +
      '<span id="stress-shrink-status" class="stress-status" role="status"></span></div></div>');
  }

  function showCounterexample(round, seed, input, refOut, myOut, mismatch, myResult) {
    state.outputs = {
      problemId: state.problemId, round, seed, input, expected: refOut || '', actual: myOut || '',
      refCode: state.sourceRef, myCode: state.sourceCode, mismatch: mismatch || null,
      abnormalText: myResult && (myResult.exit_code !== 0 || myResult.tle || myResult.signal)
        ? (myResult.error || (myResult.tle ? '超出时限' : '退出码 ' + myResult.exit_code)) : '',
      shrunkFrom: 0
    };
    renderCounterexample();
  }

  function runOne(id, code, input, signal) {
    const options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, input }) };
    if (signal) options.signal = signal;
    return apiJson('/api/run/' + id, options);
  }

  async function withController(fn) {
    const ctrl = new AbortController();
    state.activeAbort = ctrl;
    try { return await fn(ctrl.signal); }
    finally { if (state.activeAbort === ctrl) state.activeAbort = null; }
  }

  async function start() {
    if (state.running || state.shrinking) return;
    const id = problemId();
    if (!id) return;
    const myCode = $('code')?.value || '';
    const genCode = $('stress-generator')?.value || '';
    const refCode = $('stress-ref-code')?.value || '';
    if (!myCode.trim()) { setStatus('编辑器是空的，先写“我的代码”。'); return; }
    if (!genCode.trim()) { setStatus('请填写生成器，或点击“插入生成器模板”。'); return; }
    if (!refCode.trim()) { setStatus('请填写参考代码，或点击“重新载入本题参考代码”。'); return; }
    if (typeof getMock === 'function' && getMock()) { setStatus('模考进行中，不能运行对拍。'); return; }
    if (typeof endedMockEditor === 'function' && endedMockEditor()) { setStatus('本场模考已结束，不能运行对拍。'); return; }
    const settings = clampSettings({ seed: $('stress-seed')?.value, rounds: $('stress-rounds')?.value, maxInput: $('stress-max-input')?.value });
    state.running = true; state.paused = false; state.cancel = false; state.round = 0;
    state.completed = 0;
    state.seed = settings.seed; state.rounds = settings.rounds;
    state.sourceCode = myCode; state.sourceRef = refCode; state.sourceGen = genCode;
    state.outputs = null;
    setResult(''); setStatus('准备对拍…'); syncState();
    let finished = false, completed = 0;
    try {
      for (let round = 1; round <= settings.rounds; round++) {
        if (state.cancel) break;
        await waitWhilePaused();
        if (state.cancel) break;
        try {
          state.round = round;
          const roundSeed = (settings.seed + Math.imul(round - 1, 2654435761)) >>> 0;
          setStatus('第 ' + round + ' / ' + settings.rounds + ' 轮 · 生成数据…');
          const genResult = await withController(signal => runOne(id, genCode, String(roundSeed) + '\n' + String(round) + '\n', signal));
          if (state.cancel) break;
          if (state.paused) { round--; continue; }
          if (genResult.ce) { setResult(compileFailureHtml('生成器编译失败', genResult)); finished = true; break; }
          if (genResult.error || genResult.tle || genResult.exit_code !== 0) {
            setStatus('生成器运行失败：' + (genResult.error || (genResult.tle ? '超时' : '退出码 ' + genResult.exit_code)));
            finished = true; break;
          }
          const input = normalizeGeneratedOutput(genResult.out || '');
          if (!input) { setStatus('生成器没有输出测试输入，已停止。'); finished = true; break; }
          if (genResult.out_truncated) { setStatus('生成器输出超过判题引擎的捕获上限，已被截断；请缩小生成器规模。'); finished = true; break; }
          if (input.length > settings.maxInput) { setStatus('生成器输出 ' + input.length + ' 字符，超过上限 ' + settings.maxInput + '，已停止。'); finished = true; break; }
          setStatus('第 ' + round + ' / ' + settings.rounds + ' 轮 · 并行运行参考代码与我的代码…');
          const [refResult, myResult] = await withController(signal => Promise.all([
            runOne(id, refCode, input, signal), runOne(id, myCode, input, signal)
          ]));
          if (state.cancel) break;
          if (state.paused) { round--; continue; }
          if (refResult.ce) { setResult(compileFailureHtml('参考代码编译失败', refResult)); finished = true; break; }
          if (refResult.error || refResult.tle || refResult.exit_code !== 0) {
            setStatus('参考代码运行失败：' + (refResult.error || (refResult.tle ? '超时' : '退出码 ' + refResult.exit_code)));
            finished = true; break;
          }
          if (refResult.out_truncated) {
            setStatus('第 ' + round + ' 轮：参考代码输出超过判题引擎的捕获上限，无法可靠比较；请缩小生成器规模。');
            finished = true; break;
          }
          if (myResult.ce) { setResult(compileFailureHtml('我的代码编译失败', myResult)); finished = true; break; }
          if (myResult.out_truncated) {
            setStatus('第 ' + round + ' 轮：输出超过判题引擎的捕获上限，无法可靠比较；请缩小生成器规模。');
            finished = true; break;
          }
          if (myResult.error || myResult.tle || myResult.exit_code !== 0) {
            setStatus('第 ' + round + ' 轮：我的代码异常退出，找到反例。');
            showCounterexample(round, roundSeed, input, refResult.out || '', myResult.out || '', null, myResult);
            finished = true; break;
          }
          const mismatch = compareOutputs(myResult.out || '', refResult.out || '');
          if (mismatch) {
            setStatus('第 ' + round + ' 轮发现输出不一致，已找到反例！');
            showCounterexample(round, roundSeed, input, refResult.out || '', myResult.out || '', mismatch, myResult);
            finished = true; break;
          }
          completed = round;
          state.completed = round;
        } catch (e) {
          if (e && e.name === 'AbortError') {
            if (state.cancel) break;
            if (state.paused) { round--; continue; }
            continue;
          }
          throw e;
        }
      }
      if (problemId() === id) {
        if (!finished && state.cancel) setStatus('已停止（共完成 ' + completed + ' / ' + settings.rounds + ' 轮）。');
        else if (!finished) setStatus('完成 ' + settings.rounds + ' 轮，未发现差异。');
      }
    } catch (e) {
      setStatus('对拍中断：' + (e && e.message || e));
    } finally {
      state.running = false; state.paused = false; state.activeAbort = null;
      syncState();
    }
  }

  function togglePause() {
    if (!state.running) return;
    state.paused = !state.paused;
    if (state.paused) abortActive();
    syncState();
    setStatus(state.paused ? '正在暂停（当前请求已中断，已完成 ' + state.completed + ' / ' + state.rounds + ' 轮）' : '继续运行…');
  }

  function stop() {
    if (state.shrinking) {
      try { state.shrinkAbort?.abort(); } catch {}
      return;
    }
    if (!state.running) return;
    state.cancel = true; state.paused = false; abortActive();
    syncState();
    setStatus('正在停止…');
  }

  // ── 反例缩小：只在输入仍满足题面约束、且反例仍可复现时接受候选 ──
  function candidateValues(v) {
    const out = [];
    // 先尝试大幅缩小（通常能一次少好几位），失败后再退回小幅缩小。
    for (const div of [1000000000, 1000000, 10000, 1000, 100, 10]) {
      const q = Math.trunc(v / div);
      if (q !== 0 && q !== v) out.push(q);
    }
    out.push(0, 1);
    if (v !== 0) out.push(v < 0 ? -1 : Math.trunc(v / 2));
    if (v > 1) out.push(v - 1);
    if (v < -1) out.push(v + 1);
    return [...new Set(out)].filter(x => x !== v && Number.isSafeInteger(x));
  }

  function numericWeight(text) {
    let sum = 0;
    for (const m of String(text).matchAll(/-?\d+/g)) {
      const raw = m[0];
      if (raw.length > 15) continue;
      const v = Math.abs(Number(raw));
      if (Number.isFinite(v)) sum += v;
    }
    return sum;
  }

  async function shrinkCounterexample() {
    if (state.shrinking || state.running || !state.outputs) return;
    const out = state.outputs;
    if (out.problemId !== state.problemId) return;
    const id = out.problemId;
    const refCode = out.refCode || '', myCode = out.myCode || '';
    if (!refCode.trim() || !myCode.trim()) { setStatus('缺少本次反例的代码快照，无法缩小。'); return; }
    if (!globalThis.OJStressValidate || !globalThis.OJStressValidate.validators || !globalThis.OJStressValidate.validators[id]) {
      setStatus('当前题目没有输入约束校验器，暂不支持自动缩小。'); return;
    }
    const originalLen = out.input.length;
    const wantAbnormal = !!out.abnormalText;
    const maxLen = (typeof OJTestCases !== 'undefined' && OJTestCases.MAX_CASE_INPUT) || 262144;
    const abort = new AbortController();
    state.shrinking = true; state.shrinkAbort = abort;
    let candidates = 0;
    const maxCandidates = 120;
    const maxMs = 30000;
    const startedAt = Date.now();
    let current = { input: out.input, expected: out.expected, actual: out.actual, mismatch: out.mismatch, abnormalText: out.abnormalText };
    const shrinkStatus = text => { const el = $('stress-shrink-status'); if (el) el.textContent = text || ''; };
    const refreshButton = () => {
      const btn = $('stress-shrink-btn');
      if (btn) { btn.disabled = state.shrinking; btn.textContent = state.shrinking ? '正在缩小…' : '尝试缩小输入'; }
    };
    refreshButton(); syncState();
    setStatus('正在尝试缩小反例（最多 ' + maxCandidates + ' 个候选输入）…');

    const check = async input => {
      if (candidates >= maxCandidates || Date.now() - startedAt > maxMs || abort.signal.aborted) return null;
      if (!input || input.length > current.input.length || input.length > maxLen) return null;
      if (input.length === current.input.length && numericWeight(input) >= numericWeight(current.input)) return null;
      if (validateInput(id, input)) return null;
      candidates++;
      try {
        const [refRes, myRes] = await Promise.all([
          runOne(id, refCode, input, abort.signal), runOne(id, myCode, input, abort.signal)
        ]);
        if (abort.signal.aborted) return null;
        if (!refRes || refRes.ce || refRes.error || refRes.tle || refRes.exit_code !== 0 || refRes.out_truncated) return null;
        if (!myRes || myRes.ce) return null;
        const myAbnormal = !!(myRes.error || myRes.tle || myRes.exit_code !== 0 || myRes.signal);
        if (wantAbnormal) {
          if (!myAbnormal || myRes.out_truncated) return null;
          return { input, expected: refRes.out || '', actual: myRes.out || '', mismatch: null,
            abnormalText: myRes.error || (myRes.tle ? '超出时限' : '退出码 ' + myRes.exit_code) };
        }
        if (myAbnormal || myRes.out_truncated) return null;
        const mismatch = compareOutputs(myRes.out || '', refRes.out || '');
        if (!mismatch) return null;
        return { input, expected: refRes.out || '', actual: myRes.out || '', mismatch, abnormalText: '' };
      } catch (e) {
        return null;
      }
    };

    try {
      // 1) 按行块删除（适用于多组数据、矩阵/网格等按行结构）
      const lines = current.input.replace(/\r\n?/g, '\n').split('\n');
      if (lines.length && lines[lines.length - 1] === '') lines.pop();
      if (lines.length > 1) {
        let chunk = Math.max(1, Math.floor(lines.length / 2));
        while (chunk >= 1 && !abort.signal.aborted && candidates < maxCandidates && Date.now() - startedAt < maxMs) {
          let i = 0;
          while (i < lines.length && !abort.signal.aborted && candidates < maxCandidates && Date.now() - startedAt < maxMs) {
            const next = lines.slice(0, i).concat(lines.slice(i + chunk));
            if (next.length) {
              const res = await check(next.join('\n') + '\n');
              if (res) { current = res; lines.splice(i, chunk); shrinkStatus('已缩小到 ' + current.input.length + ' 字符'); continue; }
            }
            i += chunk;
          }
          chunk = Math.floor(chunk / 2);
        }
      }
      // 1.5) 结构化缩小（例如网格题删首/尾行或列并同步 n/m 与坐标）。
      const structural = globalThis.OJStressValidate && globalThis.OJStressValidate.structuralCandidates;
      if (typeof structural === 'function' && !abort.signal.aborted && candidates < maxCandidates && Date.now() - startedAt < maxMs) {
        let changed = true;
        while (changed && !abort.signal.aborted && candidates < maxCandidates && Date.now() - startedAt < maxMs) {
          changed = false;
          for (const cand of structural(id, current.input)) {
            const res = await check(cand);
            if (res) { current = res; changed = true; shrinkStatus('已缩小到 ' + current.input.length + ' 字符'); break; }
            if (candidates >= maxCandidates || abort.signal.aborted || Date.now() - startedAt > maxMs) break;
          }
        }
      }
      // 2) 缩小数值（保持行结构，逐个替换整数 token）
      if (!abort.signal.aborted && candidates < maxCandidates && Date.now() - startedAt < maxMs) {
        // 2.0) 整行数值缩放：数组/矩阵行同时缩小所有整数，往往一次就能缩短大量字符。
        const scaleLines = current.input.replace(/\r\n?/g, '\n').split('\n');
        for (let li = scaleLines.length - 1; li >= 0 && !abort.signal.aborted && candidates < maxCandidates && Date.now() - startedAt < maxMs; li--) {
          let lineChanged = true;
          while (lineChanged && !abort.signal.aborted && candidates < maxCandidates && Date.now() - startedAt < maxMs) {
            lineChanged = false;
            const line = scaleLines[li];
            const matches = [...line.matchAll(/-?\d+/g)];
            if (!matches.length) break;
            for (const factor of [1000, 100, 10]) {
              let nextLine = line; let any = false;
              for (let k = matches.length - 1; k >= 0; k--) {
                const m = matches[k];
                if (m[0].length > 12) continue;
                const v = Number(m[0]);
                if (!Number.isSafeInteger(v) || v === 0) continue;
                const nv = v > 0 ? Math.max(1, Math.trunc(v / factor)) : Math.trunc(v / factor);
                if (nv === v) continue;
                nextLine = nextLine.slice(0, m.index) + String(nv) + nextLine.slice(m.index + m[0].length);
                any = true;
              }
              if (!any || nextLine === line) continue;
              const nextLines = scaleLines.slice(); nextLines[li] = nextLine;
              const res = await check(nextLines.join('\n'));
              if (res) {
                current = res; scaleLines[li] = nextLine; lineChanged = true;
                shrinkStatus('已缩小到 ' + current.input.length + ' 字符');
                break;
              }
              if (candidates >= maxCandidates || abort.signal.aborted || Date.now() - startedAt > maxMs) break;
            }
          }
        }
        // 从后往前逐 token 缩小：同一 token 连续缩到不能再缩再前进，避免反复重试尾部最小 token。
        // 数组/矩阵值通常位于后面的行，先缩小它们往往能保留更多可缩空间。
        const curLines = current.input.replace(/\r\n?/g, '\n').split('\n');
        for (let li = curLines.length - 1; li >= 0 && !abort.signal.aborted && candidates < maxCandidates && Date.now() - startedAt < maxMs; li--) {
          let tokenCount = [...curLines[li].matchAll(/-?\d+/g)].length;
          for (let mi = tokenCount - 1; mi >= 0 && !abort.signal.aborted && candidates < maxCandidates && Date.now() - startedAt < maxMs; mi--) {
            let tokenImproved = true;
            while (tokenImproved && !abort.signal.aborted && candidates < maxCandidates && Date.now() - startedAt < maxMs) {
              tokenImproved = false;
              const line = curLines[li];
              const matches = [...line.matchAll(/-?\d+/g)];
              const m = matches[mi];
              if (!m) break;
              const raw = m[0];
              if (raw.length > 12) break;
              const v = Number(raw);
              if (!Number.isSafeInteger(v)) break;
              for (const nv of candidateValues(v)) {
                const nextLine = line.slice(0, m.index) + String(nv) + line.slice(m.index + raw.length);
                const nextLines = curLines.slice(); nextLines[li] = nextLine;
                const res = await check(nextLines.join('\n'));
                if (res) {
                  current = res; curLines[li] = nextLine; tokenImproved = true;
                  shrinkStatus('已缩小到 ' + current.input.length + ' 字符');
                  break;
                }
                if (candidates >= maxCandidates || abort.signal.aborted || Date.now() - startedAt > maxMs) break;
              }
            }
          }
        }
      }
    } finally {
      state.shrinking = false; state.shrinkAbort = null;
    }
    if (abort.signal.aborted) {
      refreshButton(); syncState();
      if (!isLocked()) setStatus('已停止缩小反例。');
      return;
    }
    if (current.input.length < originalLen) {
      out.input = current.input; out.expected = current.expected; out.actual = current.actual;
      out.mismatch = current.mismatch; out.abnormalText = current.abnormalText;
      out.shrunkFrom = out.shrunkFrom || originalLen;
      renderCounterexample();
      refreshButton(); syncState();
      const note = '已缩小反例：' + originalLen + ' → ' + current.input.length + ' 字符（共尝试 ' + candidates + ' 个候选输入）。';
      setStatus(note);
      const el = $('stress-shrink-status'); if (el) el.textContent = note;
    } else {
      refreshButton(); syncState();
      const note = candidates ? '未能进一步缩小（已尝试 ' + candidates + ' 个候选输入，当前输入可能已是最小）。' : '没有找到可缩小且仍满足题目约束的候选输入。';
      setStatus(note);
      const el = $('stress-shrink-status'); if (el) el.textContent = note;
    }
  }

  function saveCase() {
    const id = problemId(); const out = state.outputs;
    if (!id || !out) return;
    let name = caseName(out.seed, out.round, (typeof OJTestCases !== 'undefined' && OJTestCases.MAX_CASE_NAME) || 40);
    const existing = typeof OJTestCases !== 'undefined' ? OJTestCases.casesForProblem(storage(), id) : [];
    const maxName = (typeof OJTestCases !== 'undefined' && OJTestCases.MAX_CASE_NAME) || 40;
    let suffix = 2; const base = name;
    while (existing.some(item => item.name === name) && suffix < 100) {
      const tag = ' (' + suffix++ + ')';
      name = base.slice(0, Math.max(1, maxName - tag.length)) + tag;
    }
    const result = OJTestCases.addCase(storage(), id, { name, input: out.input, expected: out.expected }, Date.now());
    if (!result.ok) { setStatus('保存失败：' + (result.error || '存储不可用')); return; }
    const cin = $('customin');
    if (cin) { cin.value = out.input; cin.dispatchEvent(new Event('input', { bubbles: true })); }
    setStatus('已保存到用例本「' + name + '」。');
    if (typeof wbRenderCasebook === 'function') wbRenderCasebook();
  }

  function setup() {
    if (setup.done) return;
    setup.done = true;
    ensureDraftsLoaded();
    $('stress-start')?.addEventListener('click', start);
    $('stress-stop')?.addEventListener('click', stop);
    $('stress-pause')?.addEventListener('click', togglePause);
    $('stress-gen-template')?.addEventListener('click', () => {
      const id = problemId(); const gen = $('stress-generator');
      if (!gen || !id) return;
      gen.value = generatorTemplate(id);
      saveDraft();
      setStatus('已插入生成器模板。');
    });
    $('stress-load-ref')?.addEventListener('click', () => loadReference(false));
    $('stress-ref-method')?.addEventListener('change', event => {
      const index = Number(event.target.value);
      const item = state.refs[index];
      if (item && $('stress-ref-code')) { $('stress-ref-code').value = item.code; saveDraft(); setStatus('已选择参考方法 ' + item.index + '。'); }
      else setStatus('已选择手动粘贴参考代码。');
    });
    for (const field of ['stress-generator', 'stress-ref-code', 'stress-seed', 'stress-rounds', 'stress-max-input']) {
      $(field)?.addEventListener('input', scheduleDraftSave);
      $(field)?.addEventListener('change', scheduleDraftSave);
    }
    $('stresscard')?.addEventListener('toggle', () => {
      if (!$('stresscard').open) return;
      if (typeof getMock === 'function' && getMock()) { syncProblem(problemId()); return; }
      if (!state.refsLoadedFor) loadReference(true);
    });
    syncState();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
  window.wbStressStart = start;
  window.wbStressSaveCase = saveCase;
  window.wbStressSyncProblem = syncProblem;
  window.wbStressLoadReference = loadReference;
  window.wbStressSyncState = syncState;
  window.wbStressShrink = shrinkCounterexample;
})();
