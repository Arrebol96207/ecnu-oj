(() => {
  'use strict';

  const tabs = Object.freeze(['home', 'plan', 'oj', 'templates', 'skills', 'acwing', 'wrong', 'mock', 'journal', 'stats', 'links']);
  // 工作台首页使用独立地址 #home；空 hash 仍然表示「题库列表」，保持原有收藏与历史行为不变。
  const HOME_TAB = 'home';

  function neighboringProblemId(problems, id, direction, previousOrder = []) {
    const index = problems.findIndex(problem => problem.id === id);
    const anchor = index < 0 ? previousOrder.indexOf(id) : -1;
    if (anchor >= 0) {
      const remaining = new Set(problems.map(problem => problem.id));
      const candidates = direction < 0 ? previousOrder.slice(0, anchor).reverse() : previousOrder.slice(anchor + 1);
      return candidates.find(candidate => remaining.has(candidate)) ?? null;
    }
    const next = index < 0 ? 0 : Math.min(problems.length - 1, Math.max(0, index + direction));
    const target = problems[next]?.id;
    return target && target !== id ? target : null;
  }

  function searchableText(problem) {
    return [problem.id, problem.title, problem.set, ...(problem.tags || [])].join(' ').normalize('NFKC').toLowerCase();
  }

  // 题库加载后只把题号、题名、套卷和考点归一化一次；筛选与快速跳题共用同一份对象索引。
  function buildSearchIndex(problems) {
    const index = new WeakMap();
    for (const problem of Array.isArray(problems) ? problems : []) {
      if (problem && typeof problem === 'object') index.set(problem, searchableText(problem));
    }
    return index;
  }

  function searchProblems(problems, query, index) {
    const terms = query.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return problems;
    return problems.filter(problem => {
      const keywords = index instanceof WeakMap && index.has(problem)
        ? index.get(problem)
        : searchableText(problem);
      return terms.every(word => keywords.includes(word));
    });
  }

  // 保留独立的打开会话，重新打开同一题也会使旧请求失效。
  function createProblemNavigation({ loadProblem, flushNote, renderProblem, renderState, renderTab, readHash, writeHash }) {
    let current = null;
    let tab = 'oj';
    let restoringHash = false;

    function capture() {
      const opened = current;
      return () => opened !== null && opened === current && tab === 'oj';
    }

    function leaveProblem() {
      if (!current) return;
      flushNote(current.id);
      current = null;
      renderState({ status: 'idle' });
    }

    function syncHash() {
      if (restoringHash) return;
      const want = tab === 'oj' ? (current ? '#' + current.id : '') : '#' + tab;
      if (want !== readHash()) writeHash(want);
    }

    function switchTab(next) {
      if (next !== 'oj') leaveProblem();
      tab = next;
      renderTab(tab);
      syncHash();
    }

    async function openProblem(id) {
      if (current) flushNote(current.id);
      current = { id, ready: false };
      const isCurrent = capture();
      renderState({ status: 'loading', id });
      switchTab('oj');

      let data;
      try { data = await loadProblem(id, isCurrent); }
      catch (error) {
        if (isCurrent()) {
          const retry = () => { if (isCurrent()) return openProblem(id); };
          renderState({ status: 'error', id, error, retry });
        }
        return;
      }
      if (!isCurrent()) return;
      renderProblem(data, id, isCurrent);
      if (!isCurrent()) return;
      current.ready = true;
      renderState({ status: 'ready', id });
      return true;
    }

    function applyHash() {
      if (restoringHash) return;
      const hash = readHash().replace(/^#/, '');
      restoringHash = true;
      try {
        if (!hash || hash === 'oj') {
          leaveProblem();
          switchTab('oj');
        } else if (tabs.includes(hash)) {
          switchTab(hash);
        } else if (tab !== 'oj' || current?.id !== hash) {
          return openProblem(hash);
        }
      } finally { restoringHash = false; }
    }

    return {
      get problemId() { return current?.id ?? null; },
      get tab() { return tab; },
      get ready() { return tab === 'oj' && current?.ready === true; },
      capture, openProblem, leaveProblem, switchTab, syncHash, applyHash
    };
  }

  const api = { tabs, neighboringProblemId, buildSearchIndex, searchProblems, createProblemNavigation };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJProblemNavigation = api;
})();
