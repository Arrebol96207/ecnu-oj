/*
 * 学习路线 × AcWing 配套映射（纯数据 + 纯函数，零网络请求）
 * 三条路线（8 周 / 56 天 / 28 天）的每个单元配置：
 *   acw      —— AcWing 基础课 / 提高课配套题号（勾选状态与 acwingDone 完全共用）
 *   oj       —— 本站 35 道华师真题 ID（直接在本站打开判题）
 *   templates—— 模板速查里的模板名（跳转默写模式）
 *   mockSets —— 模考套卷名（直达模考中心并预选该套卷）
 * 本文件不读写 localStorage；进度由调用方把 acwingDone / status / drills / mockHistory 传进来。
 */
(() => {
  'use strict';

  const MOCK_SETS = Object.freeze(['2020-套一', '2020-套二', '2021', '2022', '2023', '2024', '2025']);

  const templateData = typeof module === 'object' && module.exports
    ? require('./template-data.js')
    : (globalThis.OJ_TEMPLATES || []);
  const ALL_TEMPLATES = Object.freeze(templateData.map(t => t.name));

  // 周复盘 / 总默写日常用的模板组
  const T_CORE = ['万能开头', '前缀和', '滑动窗口', '二分答案', '单调栈', '完全背包'];

  // [title, acw[], oj[], templates[], mockSets[]]
  const RAW = {
    review8: {
      W1: ['C++ 与 STL 打底', [785, 786, 787, 789, 791, 795, 801, 828, 829, 840], ['2020a4', '2022-3', '2020b3', '2020a5'], ['万能开头', '结构体排序'], []],
      W2: ['模拟、枚举与前缀和', [795, 796, 797, 798, 802, 840, 841, 842], ['2020b3', '2023-2', '2020a3', '2022-1', '2020b2', '2025-4'], ['前缀和'], []],
      W3: ['双指针、滑动窗口与贪心', [799, 800, 2816, 154, 905, 908, 148, 104], ['2020a1', '2021-3', '2021-5', '2022-3', '2025-2', '2020a5', '2020b1'], ['滑动窗口', '结构体排序'], []],
      W4: ['数据结构、搜索与数论', [828, 830, 3302, 836, 837, 844, 847, 866, 868, 872], ['2024-1', '2025-8', '2025-7', '2023-1', '2024-2'], ['单调栈', 'BFS 网格', '并查集 DSU', '素数筛 + gcd'], []],
      W5: ['DP 与二分答案', [789, 790, 102, 113, 2, 3, 898, 895, 896], ['2020b4', '2023-1', '2022-2', '2022-4', '2024-3'], ['二分答案', '完全背包'], []],
      W6: ['图论进阶（软工重点）', [846, 847, 849, 858, 859, 1172, 1171, 352, 1135], ['2025-3', '2025-7'], ['Kruskal 最小生成树', 'LCA 倍增'], []],
      W7: ['七套真题全真模考', [], [], [], MOCK_SETS],
      W8: ['错题二刷与考前调节', [789, 795], ['2024-1', '2022-4', '2024-3', '2025-3'], T_CORE, []]
    },
    days56: {
      D1: ['万能开头与排序入门', [785, 786, 788], ['2020a4'], ['万能开头'], []],
      D2: ['字符串处理基础', [831, 835], ['2020b3'], ['万能开头'], []],
      D3: ['vector 与自定义排序', [787, 803], ['2020a1'], ['结构体排序'], []],
      D4: ['哈希计数思想', [840, 841], ['2020a5'], ['结构体排序'], []],
      D5: ['结构体排序与比较器', [786, 803], ['2023-3', '2022-3'], ['结构体排序'], []],
      D6: ['进制转换与工程坑', [791, 801], ['2022-5', '2020b1'], ['位运算技巧'], []],
      D7: ['第 1 周复盘与周测', [788, 840], ['2020a2'], ['万能开头', '结构体排序'], []],
      D8: ['模拟题方法论', [842, 828], ['2023-2', '2025-4'], ['万能开头'], []],
      D9: ['一维前缀和', [795, 796, 802], ['2022-2'], ['前缀和'], []],
      D10: ['差分与字符前缀和', [797, 798], ['2020b2'], ['前缀和'], []],
      D11: ['哈希桶计数', [840, 841, 802], ['2020a3', '2022-1'], ['前缀和'], []],
      D12: ['多规则模拟', [803, 905], ['2025-1', '2023-2'], ['结构体排序'], []],
      D13: ['位运算专题', [801, 90], ['2020b5', '2022-6', '2025-6'], ['位运算技巧'], []],
      D14: ['第 2 周复盘', [795, 797], ['2020b2'], ['前缀和', '位运算技巧'], []],
      D15: ['双指针对撞', [800, 799], ['2020a1'], ['滑动窗口'], []],
      D16: ['滑动窗口（最长型）', [799, 154], ['2021-3'], ['滑动窗口'], []],
      D17: ['滑动窗口（最短型）', [2816, 154], ['2021-5'], ['滑动窗口'], []],
      D18: ['排序类贪心', [905, 908], ['2025-2'], ['结构体排序'], []],
      D19: ['区间贪心', [906, 907], ['2020a5', '2020b1'], ['结构体排序'], []],
      D20: ['贪心综合与枚举', [148, 913], ['2021-1', '2021-2'], ['结构体排序'], []],
      D21: ['第 3 周复盘', [104, 125], ['2021-6'], ['滑动窗口'], []],
      D22: ['栈与队列', [828, 829, 3302], [], [], []],
      D23: ['单调栈', [830, 154], ['2024-1'], ['单调栈'], []],
      D24: ['BFS 搜索', [844, 847], ['2025-8'], ['BFS 网格'], []],
      D25: ['并查集', [836, 837, 240], [], ['并查集 DSU'], []],
      D26: ['最小生成树 Kruskal', [858, 859], ['2025-7'], ['Kruskal 最小生成树'], []],
      D27: ['质数筛、GCD 与容斥', [866, 868, 872], ['2023-1', '2024-2'], ['素数筛 + gcd'], []],
      D28: ['第 4 周复盘', [830, 844, 859], [], ['单调栈', 'BFS 网格', '并查集 DSU'], []],
      D29: ['二分查找边界', [789, 790], [], ['二分答案'], []],
      D30: ['二分答案入门', [102, 113], ['2024-3'], ['二分答案'], []],
      D31: ['按值二分与计数', [102, 790], ['2022-4'], ['二分答案'], []],
      D32: ['01 背包与完全背包', [2, 3], [], ['完全背包'], []],
      D33: ['多重与分组背包', [4, 5, 9], ['2020b4'], ['完全背包'], []],
      D34: ['线性 DP 入门', [898, 895], ['2022-2', '2021-6'], ['完全背包'], []],
      D35: ['第 5 周复盘与 2023 套测', [896, 897], [], ['二分答案', '完全背包'], ['2023']],
      D36: ['树的存储与遍历', [846, 847, 848], [], ['BFS 网格'], []],
      D37: ['最近公共祖先 LCA', [1172, 1171], [], [], []],
      D38: ['LCA 倍增法', [352, 1171], [], ['LCA 倍增'], []],
      D39: ['倍增维护路径信息', [1172, 352], ['2025-3'], ['LCA 倍增'], []],
      D40: ['生成树与 LCA 综合', [859, 858], ['2025-3'], ['LCA 倍增', 'Kruskal 最小生成树'], []],
      D41: ['位运算与图论结合', [143, 90], ['2025-7', '2025-5'], ['位运算技巧'], []],
      D42: ['最短路补充与周复盘', [849, 850, 851], [], ['LCA 倍增'], []],
      D43: ['模考：2020 套一', [], [], ['万能开头'], ['2020-套一']],
      D44: ['模考：2020 套二', [], [], [], ['2020-套二']],
      D45: ['模考：2021', [], [], [], ['2021']],
      D46: ['模考：2022', [], [], [], ['2022']],
      D47: ['模考：2023', [], [], [], ['2023']],
      D48: ['模考：2024', [], [], [], ['2024']],
      D49: ['模考：2025', [], [], [], ['2025']],
      D50: ['错题重做：2020 两套', [], ['2020a1', '2020a2', '2020a3', '2020a4', '2020a5'], ['前缀和'], []],
      D51: ['错题重做：2021–2022', [], ['2021-1', '2021-3', '2021-5', '2021-6', '2022-2'], ['滑动窗口'], []],
      D52: ['错题重做：2023–2024', [], ['2023-1', '2023-2', '2023-3', '2024-1', '2024-2'], ['并查集 DSU', '单调栈'], []],
      D53: ['弱项集中突破', [102, 113], ['2022-4', '2024-3'], ['二分答案'], []],
      D54: ['全部模板总默写', [], [], ALL_TEMPLATES, []],
      D55: ['考前轻量保温', [], [], ['万能开头'], []],
      D56: ['考前调整与留白', [], [], [], []]
    },
    restart28: {
      D1: ['冷启动摸底：2023', [], [], ['万能开头'], ['2023']],
      D2: ['冷启动摸底：2020 套一', [], [], ['万能开头'], ['2020-套一']],
      D3: ['冷启动摸底：2020 套二', [785, 795], [], ['万能开头'], ['2020-套二']],
      D4: ['模拟与工程三件套重启', [803, 828], ['2025-1', '2025-4'], ['万能开头'], []],
      D5: ['前缀和与差分重启', [795, 796, 797, 798], ['2020b2', '2022-2'], ['前缀和'], []],
      D6: ['双指针与滑窗重启', [799, 800, 2816, 154], ['2020a1', '2021-3', '2021-5'], ['滑动窗口'], []],
      D7: ['排序比较器与贪心重启', [905, 908, 148], ['2023-3', '2022-3', '2025-2'], ['结构体排序'], []],
      D8: ['二分答案重启', [789, 790, 102], ['2024-3', '2022-4'], ['二分答案'], []],
      D9: ['背包 DP 重启', [2, 3, 4, 423], ['2020b4', '2021-1'], ['完全背包'], []],
      D10: ['阶段一检测：2021', [795], [], ['前缀和'], ['2021']],
      D11: ['大值域哈希桶', [840, 841, 797], ['2020a3', '2022-1'], ['前缀和'], []],
      D12: ['单调栈重启', [828, 830, 154], ['2024-1'], ['单调栈'], []],
      D13: ['位运算与进制专题', [801, 143, 90], ['2020b5', '2022-6', '2025-6', '2025-5'], ['位运算技巧'], []],
      D14: ['数论与容斥重启', [866, 868, 872, 885], ['2024-2', '2023-1'], ['素数筛 + gcd'], []],
      D15: ['限时模考：2022', [], [], ['结构体排序'], ['2022']],
      D16: ['搜索与建图重启', [846, 847, 844, 845], ['2025-8'], ['BFS 网格'], []],
      D17: ['并查集 / Kruskal 与 2024 摸底', [836, 837, 858, 859], ['2025-7'], ['并查集 DSU', 'Kruskal 最小生成树'], ['2024']],
      D18: ['LCA 倍增与路径边权', [1172, 1171, 352], ['2025-3'], ['LCA 倍增'], []],
      D19: ['图论改写与 2025 套测', [859, 1171], [], ['LCA 倍增'], ['2025']],
      D20: ['2025 复盘与图论强化', [1129, 1172], ['2025-3', '2025-7'], ['LCA 倍增'], []],
      D21: ['限时模考：2021', [], [], ['结构体排序'], ['2021']],
      D22: ['限时模考：2022 与补漏', [795], ['2020a1', '2020b2'], ['前缀和'], ['2022']],
      D23: ['限时模考：2024 + 2023', [], [], [], ['2024', '2023']],
      D24: ['弱项考点定点突破', [102, 113, 795, 830], ['2022-4', '2024-3'], ['二分答案'], []],
      D25: ['全部错题独立重做', [], ['2025-3', '2024-1', '2022-4'], ALL_TEMPLATES, []],
      D26: ['图论错题二刷', [352, 859], ['2025-3', '2025-7'], ['完全背包', 'LCA 倍增'], []],
      D27: ['面试整理与模板保温', [], [], ['万能开头', '前缀和', '滑动窗口', '结构体排序'], []],
      D28: ['考前轻量与留白', [795, 789], [], ['万能开头'], []]
    }
  };

  const ROUTE_DATA = {};
  for (const [planId, units] of Object.entries(RAW)) {
    ROUTE_DATA[planId] = {};
    for (const [code, row] of Object.entries(units)) {
      ROUTE_DATA[planId][code] = Object.freeze({
        title: String(row[0] || ''),
        acw: Object.freeze((row[1] || []).slice()),
        oj: Object.freeze((row[2] || []).slice()),
        templates: Object.freeze((row[3] || []).slice()),
        mockSets: Object.freeze((row[4] || []).slice())
      });
    }
  }

  function bank() {
    if (typeof module === 'object' && module.exports) return require('./acwing-bank.js');
    return globalThis.OJAcwingBank || null;
  }

  function masteredStreak() {
    const r = globalThis.OJReview;
    return r && Number.isFinite(r.MASTERED_STREAK) ? r.MASTERED_STREAK : 3;
  }

  function specFor(planId, code) {
    const plan = ROUTE_DATA[planId];
    return (plan && plan[code]) || null;
  }

  function focusOf(planId, code, fallback) {
    const s = specFor(planId, code);
    return s && s.title ? s.title : (fallback || code || '');
  }

  function acwUrl(id) {
    const b = bank();
    if (!b) return '';
    const cid = b.contentIdFor(Number(id));
    return cid ? 'https://www.acwing.com/problem/content/' + cid + '/' : '';
  }

  function isAc(st) {
    return !!(st && (st.ever_ac || st.verdict === 'AC'));
  }

  function toSet(v) {
    if (v instanceof Set) return v;
    if (Array.isArray(v)) return new Set(v.map(Number).filter(Number.isInteger));
    return new Set();
  }

  function hasMock(mockHistory, set) {
    if (!Array.isArray(mockHistory)) return 0;
    return mockHistory.filter(m => m && m.set === set).length;
  }

  // 把某个路线单元的配套内容展开成带完成状态的条目，供渲染与统计共用。
  function itemsFor(planId, code, state = {}) {
    const s = specFor(planId, code);
    if (!s) return { acw: [], oj: [], templates: [], mocks: [] };
    const b = bank();
    const acwDone = toSet(state.acwDone);
    const status = state.status || {};
    const drills = state.drills || {};
    const acw = s.acw.map(id => {
      const p = b ? b.problemById(id) : null;
      return {
        id, title: p ? p.title : String(id), meta: p ? p.tier + ' · ' + p.sectionName : '',
        url: acwUrl(id), done: acwDone.has(id)
      };
    });
    const oj = s.oj.map(id => {
      const st = status[id];
      return { id, title: (state.titles && state.titles[id]) || '', done: isAc(st), verdict: (st && st.verdict) || '' };
    });
    const templates = s.templates.map(name => {
      const d = drills[name];
      const streak = d && Number(d.streak) || 0;
      return { name, mastered: streak >= masteredStreak(), streak };
    });
    const mocks = s.mockSets.map(set => {
      const count = hasMock(state.mockHistory, set);
      return { set, count, done: count > 0 };
    });
    return { acw, oj, templates, mocks };
  }

  function progressFor(planId, code, state = {}) {
    const it = itemsFor(planId, code, state);
    const total = it.acw.length + it.oj.length + it.templates.length + it.mocks.length;
    const done = it.acw.filter(x => x.done).length + it.oj.filter(x => x.done).length +
      it.templates.filter(x => x.mastered).length + it.mocks.filter(x => x.done).length;
    return { done, total };
  }

  function nextUnfinishedAcw(planId, code, acwDoneSet, limit = 2) {
    const s = specFor(planId, code);
    if (!s) return [];
    const done = toSet(acwDoneSet);
    const b = bank();
    const out = [];
    for (const id of s.acw) {
      if (done.has(id)) continue;
      const p = b ? b.problemById(id) : null;
      out.push({ id, title: p ? p.title : String(id) });
      if (out.length >= limit) break;
    }
    return out;
  }

  function planAcwSummary(planId, acwDoneSet) {
    const plan = ROUTE_DATA[planId] || {};
    const done = toSet(acwDoneSet);
    const all = new Set();
    for (const s of Object.values(plan)) for (const id of s.acw) all.add(id);
    let doneCount = 0;
    for (const id of all) if (done.has(id)) doneCount++;
    return { total: all.size, done: doneCount };
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // 渲染单个路线单元（天 / 周）的可操作配套区：AcWing 题 + 华师真题 + 模板 + 套卷模考。
  function renderDayRoute(planId, code, state = {}) {
    const s = specFor(planId, code);
    if (!s) return '';
    const it = itemsFor(planId, code, state);
    const p = progressFor(planId, code, state);
    const parts = [];
    if (it.acw.length) {
      const acwDone = it.acw.filter(x => x.done).length;
      const rows = it.acw.map(x => {
        const link = x.url
          ? '<a class="wb-racw-link" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">' + esc(x.title) + ' <span class="wb-acw-ext" aria-hidden="true">↗</span></a>'
          : '<span class="wb-racw-link">' + esc(x.title) + '</span>';
        return '<div class="wb-racw-row' + (x.done ? ' is-done' : '') + '" data-racw-row="' + x.id + '">' +
          '<button type="button" class="wb-acw-check" aria-pressed="' + x.done + '" aria-label="' + (x.done ? '取消已完成' : '标记已完成') + ' AcWing ' + x.id + ' ' + esc(x.title) + '" ' +
          'data-acw-id="' + x.id + '" data-plan="' + esc(planId) + '" data-code="' + esc(code) + '" onclick="wbPlanToggleAcw(this.dataset.acwId,this.dataset.plan,this.dataset.code)">' + (x.done ? '✓' : '') + '</button>' +
          '<span class="wb-racw-id">' + x.id + '</span>' + link +
          (x.meta ? '<span class="wb-racw-meta">' + esc(x.meta) + '</span>' : '') + '</div>';
      }).join('');
      parts.push('<div class="wb-racw-sec"><div class="wb-racw-head"><b>AcWing 配套题</b><span>' + acwDone + ' / ' + it.acw.length + ' 已标记 · 与刷题页和每日目标同步</span></div>' +
        '<div class="wb-racw-list">' + rows + '</div></div>');
    }
    if (it.oj.length) {
      const chips = it.oj.map(x => '<button type="button" class="wb-oj-chip' + (x.done ? ' is-done' : '') + '" data-id="' + esc(x.id) + '" onclick="wbOpenProblem(this.dataset.id)" title="在本站打开 ' + esc(x.id) + ' 并判题">' +
        '<b>' + esc(x.id) + '</b>' + (x.title ? '<span>' + esc(x.title) + '</span>' : '') +
        (x.verdict ? '<i class="st ' + esc(x.verdict) + '">' + esc(x.done ? 'AC' : x.verdict) + '</i>' : '') + '</button>').join('');
      parts.push('<div class="wb-racw-sec"><div class="wb-racw-head"><b>华师真题</b><span>在本站限时判题，通过状态自动同步</span></div><div class="wb-racw-chips">' + chips + '</div></div>');
    }
    if (it.templates.length) {
      const chips = it.templates.map(t => '<button type="button" class="wb-tpl-mini' + (t.mastered ? ' is-done' : '') + '" data-name="' + esc(t.name) + '" onclick="wbOpenDrillCard(this.dataset.name)" title="去模板默写：' + esc(t.name) + '">' +
        (t.mastered ? '✓ ' : '') + esc(t.name) + '</button>').join('');
      parts.push('<div class="wb-racw-sec"><div class="wb-racw-head"><b>模板默写</b><span>点卡片去默写自评</span></div><div class="wb-racw-chips">' + chips + '</div></div>');
    }
    if (it.mocks.length) {
      const chips = it.mocks.map(m => '<button type="button" class="wb-mock-chip' + (m.done ? ' is-done' : '') + '" data-set="' + esc(m.set) + '" onclick="wbPlanOpenMock(this.dataset.set)">' +
        (m.done ? '✓ ' : '') + esc(m.set) + (m.count ? '（已测 ' + m.count + ' 次）' : '') + '</button>').join('');
      parts.push('<div class="wb-racw-sec"><div class="wb-racw-head"><b>套卷模考</b><span>直达模考中心并预选套卷</span></div><div class="wb-racw-chips">' + chips + '</div></div>');
    }
    if (!parts.length) {
      parts.push('<div class="wb-muted" style="font-size:12px;margin-bottom:6px">这一天以休息与复盘为主，按下方原版文字安排即可。</div>');
    }
    const summaryLine = p.total
      ? '<div class="wb-racw-total"><span>本单元配套完成 <b>' + p.done + ' / ' + p.total + '</b>（自动统计）</span><button type="button" class="wb-btn-arrow" data-plan="' + esc(planId) + '" data-code="' + esc(code) + '" onclick="wbTogglePlanItem(this.dataset.plan,this.dataset.code)">切换本单元打卡 →</button></div>'
      : '';
    return '<div class="wb-racw" data-racw="' + esc(planId) + ':' + esc(code) + '">' + summaryLine + parts.join('') + '</div>';
  }

  const api = {
    ROUTE_DATA, MOCK_SETS, ALL_TEMPLATES,
    specFor, focusOf, acwUrl, itemsFor, progressFor, nextUnfinishedAcw, planAcwSummary, renderDayRoute
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJRouteAcw = api;
})();
