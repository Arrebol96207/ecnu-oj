/*
 * 能力地图：算法技能树与掌握度估算（零依赖，可在 Node 中直接测试）
 * - 4 个领域 / 12 个能力节点，按真题考点标签自动归题
 * - 掌握度 = 通过覆盖 60% + 独立通过 20% + 复习保持 20%（启发式估算）
 * - 所有数据来自本机题库与 localStorage，不请求网络
 */
(() => {
  'use strict';

  const SKILL_DOMAINS = Object.freeze([
    { id: 'basics', name: '基础与实现', description: '把题意稳定地翻译成代码：模拟、枚举、排序与贪心，以及字符串和位运算。' },
    { id: 'core', name: '常用算法', description: '机考最常考的算法工具：双指针、前缀和、二分答案与动态规划。' },
    { id: 'data-math', name: '数据结构与数理', description: '用合适的数据结构与数学工具，把复杂计数和性质题化简。' },
    { id: 'graph-search', name: '图论与搜索', description: '图上遍历、生成树、最短路径与搜索框架，先建图再选算法。' }
  ]);

  const SKILL_NODES = Object.freeze([
    {
      id: 'simulation', domain: 'basics', name: '模拟与枚举',
      summary: '先不急着优化：按题意直接做，注意边界和多组数据。',
      tags: ['模拟', '枚举', '二维枚举'], templates: []
    },
    {
      id: 'sorting-greedy', domain: 'basics', name: '排序与贪心',
      summary: '多关键字排序、交换论证与优先队列；每一步都选“当前最好”。',
      tags: ['排序', '贪心'], templates: ['结构体排序']
    },
    {
      id: 'strings', domain: 'basics', name: '字符串处理',
      summary: '字符模拟、前后缀统计与字符串比较；先把下标和空串想清楚。',
      tags: ['字符串'], templates: ['万能开头']
    },
    {
      id: 'bitwise', domain: 'basics', name: '位运算',
      summary: '按位看待数字：与/或/异或、移位、lowbit 与二进制枚举。',
      tags: ['位运算'], templates: ['位运算技巧']
    },
    {
      id: 'two-pointers', domain: 'core', name: '双指针与滑动窗口',
      summary: '左右指针共同维护区间，窗口内只留合法元素，通常 O(n)。',
      tags: ['双指针', '滑动窗口'], templates: ['滑动窗口']
    },
    {
      id: 'prefix-hash', domain: 'core', name: '前缀和与哈希',
      summary: '把区间和/出现次数预处理成 O(1)；哈希表用空间换时间。',
      tags: ['前缀和', '哈希'], templates: ['前缀和']
    },
    {
      id: 'binary-search', domain: 'core', name: '二分答案',
      summary: '答案具有单调性时，把“是否可行”写成 check，再二分答案。',
      tags: ['二分答案', '二分'], templates: ['二分答案']
    },
    {
      id: 'dp', domain: 'core', name: '动态规划',
      summary: '定义状态和转移，按背包/线性/区间等模型把大问题拆小。',
      tags: ['动态规划', '完全背包'], templates: ['完全背包']
    },
    {
      id: 'monotonic-stack', domain: 'data-math', name: '栈与单调栈',
      summary: '维护“最近的更大/更小元素”，每个元素最多进出一次。',
      tags: ['单调栈'], templates: ['单调栈']
    },
    {
      id: 'number-counting', domain: 'data-math', name: '数论与计数',
      summary: '整除、质数、gcd 与容斥/组合计数；注意取模与数据范围。',
      tags: ['数学', '数论', '容斥原理'], templates: ['素数筛 + gcd']
    },
    {
      id: 'graph', domain: 'graph-search', name: '图论与生成树',
      summary: '建图后用并查集、Kruskal 最小生成树与 LCA/倍增回答路径问题。',
      tags: ['图论', '最小生成树', 'LCA', '倍增'], templates: ['并查集 DSU', 'Kruskal 最小生成树', 'LCA 倍增']
    },
    {
      id: 'search', domain: 'graph-search', name: '递归、搜索与 BFS',
      summary: '把选择写成递归，或把状态放进队列；先确定状态与访问标记。',
      tags: ['递归', '搜索', 'BFS'], templates: ['BFS 网格']
    }
  ]);

  const LEVEL_LABELS = Object.freeze(['未起步', '入门', '理解', '可复现', '熟练']);
  const MAX_STAGE = 4;

  function escHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  function tagsOf(problem) {
    return problem && Array.isArray(problem.tags)
      ? problem.tags.filter(tag => typeof tag === 'string' && tag.trim()).map(tag => tag.trim())
      : [];
  }

  function isAc(status) {
    return !!(status && (status.ever_ac || status.verdict === 'AC'));
  }

  function attemptsOf(status) {
    if (!status || typeof status !== 'object') return 0;
    const raw = status.total_attempts != null ? status.total_attempts : status.attempts;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function compareId(a, b) {
    return String(a).localeCompare(String(b));
  }

  function levelOf(mastery) {
    if (!mastery) return 0;
    if (mastery < 40) return 1;
    if (mastery < 60) return 2;
    if (mastery < 80) return 3;
    return 4;
  }

  function nodeById(id) {
    return SKILL_NODES.find(node => node.id === id) || null;
  }

  function nodeIdsForTags(tags) {
    const list = Array.isArray(tags) ? tags : [];
    return SKILL_NODES.filter(node => node.tags.some(tag => list.includes(tag))).map(node => node.id);
  }

  function buildSkillMap(options = {}) {
    const problems = Array.isArray(options.problems) ? options.problems.filter(p => p && p.id != null) : [];
    const status = options.status && typeof options.status === 'object' && !Array.isArray(options.status) ? options.status : {};
    const queue = options.reviewQueue && typeof options.reviewQueue === 'object' && !Array.isArray(options.reviewQueue) ? options.reviewQueue : {};
    const refSet = new Set(Array.isArray(options.refBeforeAcIds) ? options.refBeforeAcIds.filter(id => typeof id === 'string') : []);
    const templateSet = Array.isArray(options.templates)
      ? new Set(options.templates.map(t => typeof t === 'string' ? t : t && t.name).filter(name => typeof name === 'string' && name))
      : null;

    const nodes = SKILL_NODES.map(def => {
      const matches = problems.filter(problem => {
        const tags = tagsOf(problem);
        return def.tags.some(tag => tags.includes(tag));
      });
      const items = matches.map(problem => {
        const id = String(problem.id);
        const st = status[problem.id] != null ? status[problem.id] : status[id];
        const q = queue[problem.id] != null ? queue[problem.id] : queue[id];
        const inReview = !!(q && typeof q === 'object');
        let stage = null;
        if (inReview) {
          const rawStage = Number(q.stage);
          stage = clamp(Number.isFinite(rawStage) ? Math.round(rawStage) : 0, 0, MAX_STAGE);
        }
        return {
          id,
          title: typeof problem.title === 'string' && problem.title.trim() ? problem.title.trim() : id,
          tags: tagsOf(problem),
          difficulty: typeof problem.difficulty === 'string' ? problem.difficulty : '',
          solved: isAc(st),
          attempted: attemptsOf(st) > 0 || isAc(st),
          refBeforeAc: refSet.has(id),
          inReview,
          stage
        };
      }).sort((a, b) => compareId(a.id, b.id));
      const total = items.length;
      const solvedItems = items.filter(item => item.solved);
      const solvedCount = solvedItems.length;
      const attemptedCount = items.filter(item => item.attempted).length;
      const untriedCount = items.filter(item => !item.solved && !item.attempted).length;
      const coverage = total ? solvedCount / total : 0;
      const refSolvedCount = solvedItems.filter(item => item.refBeforeAc).length;
      const independence = solvedCount ? (solvedCount - refSolvedCount) / solvedCount : 0;
      const retention = solvedCount
        ? solvedItems.reduce((sum, item) => sum + (item.inReview && item.stage != null ? item.stage / MAX_STAGE : 1), 0) / solvedCount
        : 0;
      const mastery = solvedCount
        ? clamp(Math.round(100 * (0.6 * coverage + 0.2 * independence + 0.2 * retention)), 0, 100)
        : 0;
      const next = items
        .filter(item => !item.solved)
        .sort((a, b) => Number(a.attempted) - Number(b.attempted) || compareId(a.id, b.id))[0] || null;
      const templates = def.templates.filter(name => templateSet === null || templateSet.has(name));
      return {
        id: def.id, domain: def.domain, name: def.name, summary: def.summary,
        tags: def.tags.slice(), templates, items,
        total, solvedCount, attemptedCount, untriedCount,
        coverage, independence, retention, mastery,
        level: levelOf(mastery),
        levelLabel: LEVEL_LABELS[levelOf(mastery)],
        refBeforeAcCount: refSolvedCount,
        nextProblem: next ? next.id : null
      };
    });

    const domains = SKILL_DOMAINS.map(domain => {
      const dnodes = nodes.filter(node => node.domain === domain.id);
      const total = dnodes.reduce((sum, node) => sum + node.total, 0);
      const solvedCount = dnodes.reduce((sum, node) => sum + node.solvedCount, 0);
      const mastery = total
        ? clamp(Math.round(dnodes.reduce((sum, node) => sum + node.mastery * node.total, 0) / total), 0, 100)
        : 0;
      return { ...domain, nodes: dnodes, total, solvedCount, mastery };
    });

    const totalWeight = nodes.reduce((sum, node) => sum + node.total, 0);
    const mastery = totalWeight
      ? clamp(Math.round(nodes.reduce((sum, node) => sum + node.mastery * node.total, 0) / totalWeight), 0, 100)
      : 0;
    const sorted = nodes.filter(node => node.total > 0).slice().sort((a, b) =>
      a.mastery - b.mastery || b.total - a.total || compareId(a.id, b.id));
    const weakestNodes = sorted.slice(0, 3);
    const recommendedNode = sorted.find(node => node.solvedCount < node.total) || sorted[0] || null;
    return {
      generatedAt: Number.isFinite(options.now) ? options.now : Date.now(),
      nodes, domains,
      overall: {
        mastery, total: totalWeight,
        solvedCount: nodes.reduce((sum, node) => sum + node.solvedCount, 0),
        attemptedCount: nodes.reduce((sum, node) => sum + node.attemptedCount, 0),
        weakestNodes, recommendedNode
      }
    };
  }

  function pct(value) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(clamp(n, 0, 1) * 100) + '%' : '0%';
  }

  function renderNode(node, ctx) {
    const acw = ctx.acwing;
    const templateHtml = node.templates.length
      ? '<div class="wb-skill-line"><span class="wb-skill-line-label">模板</span><div class="wb-skill-chips">' +
        node.templates.map(name => '<button type="button" class="wb-skill-chip" data-template="' + escHtml(name) +
          '" onclick="wbOpenDrillCard(this.dataset.template)" title="去模板库查看「' + escHtml(name) + '」">' + escHtml(name) + '</button>').join('') +
        '</div></div>'
      : '';
    const acwHtml = acw ? acw.renderNodeResources(node.id, ctx.acwDone) : '';
    const rows = node.items.length
      ? node.items.map(item => {
          let state = 'pending';
          let stateLabel = '未通过';
          if (item.solved) { state = 'solved'; stateLabel = '已通过'; }
          else if (item.inReview) { state = 'review'; stateLabel = '复习中'; }
          else if (item.attempted) { state = 'tried'; stateLabel = '待补'; }
          return '<button type="button" class="wb-skill-problem is-' + state + '" data-id="' + escHtml(item.id) +
            '" onclick="wbOpenProblem(this.dataset.id)" title="打开 ' + escHtml(item.id + ' · ' + item.title) + '">' +
            '<span class="wb-skill-problem-id">' + escHtml(item.id) + '</span>' +
            '<span class="wb-skill-problem-title">' + escHtml(item.title) + '</span>' +
            '<span class="wb-skill-problem-state">' + stateLabel + '</span></button>';
        }).join('')
      : '<div class="wb-empty-line">这个节点暂时没有匹配到真题。</div>';
    const nextHtml = node.nextProblem
      ? '<button type="button" class="tchip wb-skill-next" data-id="' + escHtml(node.nextProblem) + '" onclick="wbOpenProblem(this.dataset.id)">下一题：' + escHtml(node.nextProblem) + '</button>'
      : '<span class="wb-skill-done">全部通过 🎉</span>';
    return '<article class="wb-skill-node' + (node.level >= 4 ? ' is-strong' : '') + '" data-node="' + escHtml(node.id) + '" data-domain="' + escHtml(node.domain) + '">' +
      '<div class="wb-skill-node-head"><div><h3>' + escHtml(node.name) + '</h3><span class="wb-skill-level lv-' + node.level + '">' + escHtml(node.levelLabel) + '</span></div>' +
      '<div class="wb-skill-node-score"><b>' + node.mastery + '</b><span>/ 100</span></div></div>' +
      '<p class="wb-skill-node-summary">' + escHtml(node.summary) + '</p>' +
      '<div class="wb-skill-meter" role="progressbar" aria-label="' + escHtml(node.name + ' 掌握度') + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + node.mastery + '"><i style="width:' + node.mastery + '%"></i></div>' +
      '<div class="wb-skill-meta"><span>已通过 <b>' + node.solvedCount + ' / ' + node.total + '</b></span><span>已练 <b>' + node.attemptedCount + '</b></span>' +
      '<span>覆盖 ' + pct(node.coverage) + ' · 独立 ' + pct(node.independence) + ' · 保持 ' + pct(node.retention) + '</span></div>' +
      '<div class="wb-skill-actions"><button type="button" class="primary wb-skill-train" data-node="' + escHtml(node.id) + '" onclick="trainSkillNode(this.dataset.node)">专项练习</button>' + nextHtml + '</div>' +
      templateHtml + acwHtml +
      '<details class="wb-skill-problems" open><summary>节点题目（' + node.total + '）</summary><div class="wb-skill-problem-list">' + rows + '</div></details>' +
      '</article>';
  }

  function renderPage(map, options = {}) {
    const data = map && Array.isArray(map.nodes) && Array.isArray(map.domains) ? map : buildSkillMap({});
    const overall = data.overall || { mastery: 0, total: 0, solvedCount: 0, weakestNodes: [], recommendedNode: null };
    const acwing = options.acwing || globalThis.OJAcwing || null;
    const acwDone = options.acwDone instanceof Set ? options.acwDone : new Set();
    const weakNodes = (overall.weakestNodes || []).filter(node => node && node.total > 0 && node.solvedCount < node.total);
    const focusNode = overall.recommendedNode && overall.recommendedNode.solvedCount < overall.recommendedNode.total ? overall.recommendedNode : null;
    const coursesHtml = acwing ? acwing.renderCourses() : '';
    const overview =
      '<section class="wb-card wb-skill-hero" id="wb-skill-overview">' +
      '<div class="wb-skill-hero-head"><div><div class="hero-kicker">能力地图</div><h1>把 35 道真题，练成一张能力地图</h1>' +
      '<p class="wb-muted">按真题考点自动归入 4 个领域、12 个能力节点；掌握度 = 通过覆盖 60% + 独立通过 20% + 复习保持 20%。这是基于本机做题日志的启发式估算，不是官方分数。</p></div>' +
      '<div class="wb-skill-overall"><b id="wb-skill-mastery">' + overall.mastery + '</b><span>/ 100</span><small>整体掌握度</small></div></div>' +
      '<div class="wb-skill-overall-meter" role="progressbar" aria-label="整体掌握度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + overall.mastery + '"><i style="width:' + overall.mastery + '%"></i></div>' +
      '<div class="wb-skill-overview-foot"><span>已通过覆盖 ' + overall.solvedCount + ' 题次 · 4 领域 / ' + data.nodes.length + ' 节点</span>' +
      (focusNode
        ? '<span class="wb-skill-focus">最该补：<b>' + escHtml(focusNode.name) + '</b>（' + focusNode.mastery + ' 分）<button type="button" class="primary" data-node="' + escHtml(focusNode.id) + '" onclick="trainSkillNode(this.dataset.node)">去专项练习 →</button></span>'
        : '<span class="wb-skill-focus">全部节点都已通过 🎉 可以自由加练保持手感</span>') +
      '</div></section>';
    const weakHtml = weakNodes.length
      ? '<section class="wb-card wb-skill-weak" id="wb-skill-weak"><div class="wb-card-head"><h2>优先补强</h2><span class="wb-muted">按掌握度从低到高</span></div><div class="wb-skill-weak-list">' +
        weakNodes.map(node => '<div class="wb-skill-weak-item" data-node="' + escHtml(node.id) + '"><div><b>' + escHtml(node.name) + '</b><small>已通过 ' + node.solvedCount + ' / ' + node.total + ' · ' + escHtml(node.levelLabel) + '</small></div>' +
          '<span class="wb-skill-weak-score">' + node.mastery + '</span><button type="button" class="tchip" data-node="' + escHtml(node.id) + '" onclick="trainSkillNode(this.dataset.node)">练这个节点</button></div>').join('') +
        '</div></section>'
      : '';
    const domainsHtml = data.domains.map(domain => {
      const nodes = domain.nodes || [];
      return '<section class="wb-skill-domain" data-domain="' + escHtml(domain.id) + '">' +
        '<div class="wb-skill-domain-head"><div><h2>' + escHtml(domain.name) + '</h2><p class="wb-muted">' + escHtml(domain.description || '') + '</p></div>' +
        '<div class="wb-skill-domain-score"><b>' + domain.mastery + '</b><span>/ 100</span><small>领域掌握度</small></div></div>' +
        '<div class="wb-skill-grid">' + nodes.map(node => renderNode(node, { acwing, acwDone })).join('') + '</div></section>';
    }).join('');
    return '<div class="wb-skills-page" id="wb-skills-page">' + overview + coursesHtml + weakHtml + domainsHtml + '</div>';
  }

  const api = {
    SKILL_DOMAINS, SKILL_NODES, LEVEL_LABELS, MAX_STAGE,
    escHtml, levelOf, nodeById, nodeIdsForTags, buildSkillMap, renderPage
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJSkills = api;
})();
