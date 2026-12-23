/*
 * AcWing 学习资源（零依赖、纯静态外链）
 * - 只生成 https://www.acwing.com 的普通外链，由浏览器沿用用户自己的登录态
 * - 不读取/保存 Cookie、不请求 AcWing 接口、不自动登录、不抓取题面或视频
 */
(() => {
  'use strict';

  const ACWING_ORIGIN = 'https://www.acwing.com';
  const BANK = typeof module === 'object' && module.exports ? require('./acwing-bank.js') : globalThis.OJAcwingBank;
  if (!BANK) throw new Error('AcWing 题单数据未加载');
  const DONE_KEY = 'acwingDone';
  const DONE_AT_KEY = 'acwingDoneAt';
  const GOAL_KEY = 'acwingGoal';
  const DAILY_GOALS = Object.freeze([5, 8, 10, 15]);
  const DEFAULT_GOAL = 5;
  const LINK_ATTRS = ' target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"';

  function escHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function positiveId(value) {
    const n = Number(value);
    return Number.isInteger(n) && n > 0 && n <= 9999999 ? n : 0;
  }

  function courseUrl(courseId) {
    const n = positiveId(courseId);
    return n ? ACWING_ORIGIN + '/activity/content/introduction/' + n + '/' : '';
  }

  function punchUrl(courseId) {
    const n = positiveId(courseId);
    return n ? ACWING_ORIGIN + '/activity/content/punch_the_clock/' + n + '/' : '';
  }

  function problemUrl(problemId) {
    const n = BANK.contentIdFor(problemId);
    return n ? ACWING_ORIGIN + '/problem/content/' + n + '/' : '';
  }

  function contentIdFor(problemId) { return BANK.contentIdFor(problemId); }
  function bankProblem(problemId) { return BANK.problemById(problemId); }

  function safeUrl(raw) {
    if (typeof raw !== 'string' || !raw || raw.length > 300) return false;
    try {
      const url = new URL(raw);
      return url.protocol === 'https:' && url.origin === ACWING_ORIGIN &&
        url.username === '' && url.password === '' && url.port === '';
    } catch { return false; }
  }

  function linkAttrs(url) {
    return safeUrl(url) ? LINK_ATTRS : ' rel="noopener noreferrer"';
  }

  const COURSES = Object.freeze([
    { id: 11, name: '算法基础课', kind: '核心算法', desc: '系统讲解基础算法、数据结构、搜索图论、数学、DP 与贪心，配打卡题与模板。', group: 'core' },
    { id: 16, name: '算法提高课', kind: '核心算法', desc: 'DP 模型、搜索、图论、高级数据结构与数学进阶，适合基础课之后继续。', group: 'core' },
    { id: 32, name: '算法进阶课', kind: '核心算法', desc: '高阶图论、数据结构与动态规划等进阶专题。', group: 'core' },
    { id: 19, name: '蓝桥杯辅导课', kind: '竞赛辅导', desc: '蓝桥杯省赛历年典型题与知识点串讲。', group: 'core' },
    { id: 21, name: '语法基础课（C++）', kind: '语法基础', desc: 'C++ 语法与考试常用语法技巧，适合打基础。', group: 'more' },
    { id: 2230, name: 'Java 语法基础课', kind: '语法基础', desc: 'Java 语法速通与 138 道语法练习。', group: 'more' },
    { id: 3425, name: 'Python 基础课', kind: '语法基础', desc: 'Python 语法、数据结构与算法入门。', group: 'more' },
    { id: 31, name: 'LeetCode 究极班', kind: '面试 / 刷题', desc: '系统刷 LeetCode 高频非会员算法题。', group: 'more' },
    { id: 23, name: '算法笔试面试辅导课', kind: '面试 / 刷题', desc: '春招、秋招与暑期实习算法笔试面试辅导。', group: 'more' },
    { id: 39, name: 'CCF-CSP 认证辅导课', kind: '认证备考', desc: 'CCF-CSP 认证考点与真题训练。', group: 'more' },
    { id: 3343, name: '考研上机题打卡活动', kind: '打卡活动', desc: '考研上机题合集；适合碎片时间保持手感。', group: 'more', introOnly: true }
  ]);

  // 节点 → AcWing 课程/打卡页 + 基础课/提高课常见加练题（只存题号与标题，不存题面）
  const NODE_COURSE = Object.freeze({
    simulation: { courseId: 11, course: '算法基础课', chapter: '第一讲 基础算法' },
    'sorting-greedy': { courseId: 11, course: '算法基础课', chapter: '第六讲 贪心 / 第一讲 基础算法' },
    strings: { courseId: 11, course: '算法基础课', chapter: '第一讲 基础算法 / 第二讲 数据结构' },
    bitwise: { courseId: 11, course: '算法基础课', chapter: '第一讲 基础算法' },
    'two-pointers': { courseId: 11, course: '算法基础课', chapter: '第一讲 基础算法' },
    'prefix-hash': { courseId: 11, course: '算法基础课', chapter: '第一讲 基础算法 / 第二讲 数据结构' },
    'binary-search': { courseId: 11, course: '算法基础课', chapter: '第一讲 基础算法' },
    dp: { courseId: 11, course: '算法基础课', chapter: '第五讲 动态规划' },
    'monotonic-stack': { courseId: 11, course: '算法基础课', chapter: '第二讲 数据结构' },
    'number-counting': { courseId: 11, course: '算法基础课', chapter: '第四讲 数学知识' },
    graph: { courseId: 11, course: '算法基础课', chapter: '第三讲 搜索与图论' },
    search: { courseId: 11, course: '算法基础课', chapter: '第三讲 搜索与图论' }
  });

  const NODE_PROBLEMS = Object.freeze({
    simulation: [
      { id: 92, title: '递归实现指数型枚举' }, { id: 93, title: '递归实现组合型枚举' },
      { id: 94, title: '递归实现排列型枚举' }, { id: 95, title: '费解的开关' }
    ],
    'sorting-greedy': [
      { id: 785, title: '快速排序' }, { id: 787, title: '归并排序' },
      { id: 905, title: '区间选点' }, { id: 148, title: '合并果子' }, { id: 913, title: '排队打水' }
    ],
    strings: [{ id: 831, title: 'KMP 字符串' }, { id: 835, title: 'Trie 字符串统计' }, { id: 841, title: '字符串哈希' }],
    bitwise: [
      { id: 801, title: '二进制中 1 的个数' }, { id: 89, title: 'a^b' },
      { id: 90, title: '64 位整数乘法' }, { id: 998, title: '起床困难综合症' }
    ],
    'two-pointers': [
      { id: 799, title: '最长连续不重复子序列' }, { id: 800, title: '数组元素的目标和' },
      { id: 2816, title: '判断子序列' }, { id: 154, title: '滑动窗口' }
    ],
    'prefix-hash': [
      { id: 795, title: '前缀和' }, { id: 796, title: '子矩阵的和' }, { id: 797, title: '差分' },
      { id: 798, title: '差分矩阵' }, { id: 840, title: '模拟散列表' }, { id: 841, title: '字符串哈希' }
    ],
    'binary-search': [
      { id: 789, title: '数的范围' }, { id: 790, title: '数的三次方根' }, { id: 1227, title: '分巧克力' }
    ],
    dp: [
      { id: 2, title: '01 背包问题' }, { id: 3, title: '完全背包问题' },
      { id: 898, title: '数字三角形' }, { id: 895, title: '最长上升子序列' }, { id: 900, title: '整数划分' }
    ],
    'monotonic-stack': [{ id: 830, title: '单调栈' }, { id: 154, title: '滑动窗口' }],
    'number-counting': [
      { id: 866, title: '试除法判定质数' }, { id: 868, title: '筛质数' },
      { id: 890, title: '能被整除的数' }, { id: 891, title: 'Nim 游戏' }
    ],
    graph: [
      { id: 836, title: '合并集合' }, { id: 837, title: '连通块中点的数量' },
      { id: 858, title: 'Prim 算法求最小生成树' }, { id: 859, title: 'Kruskal 算法求最小生成树' },
      { id: 1172, title: '祖孙询问' }
    ],
    search: [
      { id: 842, title: '排列数字' }, { id: 843, title: 'n-皇后问题' },
      { id: 844, title: '走迷宫' }, { id: 845, title: '八数码' }
    ]
  });

  const QUICK_LINKS = Object.freeze([
    { name: '全部 AcWing 课程', url: ACWING_ORIGIN + '/activity/1/course/' },
    { name: 'AcWing 题库', url: ACWING_ORIGIN + '/problem/' }
  ]);

  function extLink(label, url, cls) {
    if (!safeUrl(url)) return '';
    return '<a class="' + escHtml(cls || 'wb-acw-link') + '" href="' + escHtml(url) + '"' + linkAttrs(url) + '>' + escHtml(label) + ' ↗</a>';
  }

  function courseCard(course, compact) {
    const intro = courseUrl(course.id);
    const punch = course.introOnly ? '' : punchUrl(course.id);
    return '<article class="wb-acw-course' + (compact ? ' is-compact' : '') + '" data-course-id="' + course.id + '">' +
      '<div class="wb-acw-course-head"><h3>' + escHtml(course.name) + '</h3><span class="wb-acw-pill">' + escHtml(course.kind) + '</span></div>' +
      '<p class="wb-acw-course-desc">' + escHtml(course.desc) + '</p>' +
      '<div class="wb-acw-course-actions">' + extLink('课程详情', intro, 'wb-acw-link is-primary') + (punch ? extLink('去打卡', punch, 'wb-acw-link') : '') + '</div>' +
      '</article>';
  }

  function renderCourses() {
    const core = COURSES.filter(course => course.group === 'core').map(course => courseCard(course, false)).join('');
    const more = COURSES.filter(course => course.group === 'more').map(course => courseCard(course, true)).join('');
    return '<section class="wb-card wb-acw-courses" id="wb-acwing-courses" aria-label="AcWing 课程入口">' +
      '<div class="wb-card-head"><h2>AcWing 课程与加练</h2><span class="wb-acw-badge">外链 · 不读取账号</span></div>' +
      '<p class="wb-muted wb-acw-note">点击后在本机浏览器打开 AcWing，沿用你已有的登录态；本应用不读取账号、Cookie、排名或做题进度，也不抓取题面或视频。</p>' +
      '<div class="wb-acw-course-grid">' + core + '</div>' +
      '<details class="wb-acw-more"><summary>更多 AcWing 课程 / 打卡活动（语法、面试、认证等）</summary><div class="wb-acw-more-grid">' + more + '</div></details>' +
      '<div class="wb-acw-quick">' + QUICK_LINKS.map(link => extLink(link.name, link.url, 'wb-acw-link')).join('') +
      '<button type="button" class="wb-acw-link is-primary" onclick="switchTab(\'acwing\')">进入刷题路线（' + BANK.PROBLEMS.length + ' 题）→</button></div>' +
      '</section>';
  }

  function nodeCourseLink(nodeId) {
    const ref = NODE_COURSE[nodeId];
    if (!ref) return '';
    const url = punchUrl(ref.courseId);
    return extLink(ref.course + ' · ' + ref.chapter + '（打卡）', url, 'wb-acw-link is-course');
  }

  function nodeProblemLinks(nodeId) {
    const list = Array.isArray(NODE_PROBLEMS[nodeId]) ? NODE_PROBLEMS[nodeId] : [];
    return list.map(item => {
      const url = problemUrl(item.id);
      if (!safeUrl(url)) return '';
      return '<a class="wb-acw-link is-problem" href="' + escHtml(url) + '"' + linkAttrs(url) + '>AcWing ' + item.id + ' · ' + escHtml(item.title) + ' ↗</a>';
    }).join('');
  }

  function renderNodeResources(nodeId, doneSet) {
    if (typeof nodeId !== 'string' || !Object.prototype.hasOwnProperty.call(NODE_COURSE, nodeId)) return '';
    const done = doneSet instanceof Set ? doneSet : readDone(doneSet);
    const bankProblems = BANK.nodeProblems(nodeId, done);
    const total = bankProblems.length;
    const completed = bankProblems.filter(item => item.done).length;
    const links = nodeCourseLink(nodeId) + nodeProblemLinks(nodeId) +
      (total ? '<span class="wb-acw-node-progress">本考点 AcWing 已完成 ' + completed + ' / ' + total + ' 道</span>' : '') +
      '<button type="button" class="wb-acw-link is-bank" data-node="' + escHtml(nodeId) + '" onclick="wbOpenAcwNode(this.dataset.node)">刷题台 · 本考点 ' + total + ' 道 →</button>';
    if (!links) return '';
    return '<div class="wb-skill-line wb-acw-node" data-acwing-node="' + escHtml(nodeId) + '"><span class="wb-skill-line-label">AcWing 加练</span><div class="wb-acw-links">' + links + '</div></div>';
  }

  function renderProblemResources(nodeIds, doneSet) {
    const done = doneSet instanceof Set ? doneSet : readDone(doneSet);
    const list = Array.isArray(nodeIds) ? nodeIds : [];
    const seen = new Set();
    const courses = [];
    const problems = [];
    for (const nodeId of list) {
      if (!Object.prototype.hasOwnProperty.call(NODE_COURSE, nodeId)) continue;
      if (!courses.some(ref => ref.courseId === NODE_COURSE[nodeId].courseId && ref.chapter === NODE_COURSE[nodeId].chapter)) courses.push(NODE_COURSE[nodeId]);
      for (const item of (NODE_PROBLEMS[nodeId] || [])) {
        if (seen.has(item.id) || problems.length >= 6) continue;
        seen.add(item.id);
        const known = BANK.problemById(item.id);
        problems.push(known ? { ...known, done: done.has(known.id) } : { id: item.id, title: item.title, done: false });
      }
      for (const item of BANK.nodeProblems(nodeId, done)) {
        if (seen.has(item.id) || problems.length >= 6) continue;
        seen.add(item.id);
        problems.push(item);
      }
    }
    if (!courses.length) return '';
    const courseLinks = courses.slice(0, 2).map(ref => extLink(ref.course + ' · ' + ref.chapter + '（打卡）', punchUrl(ref.courseId), 'wb-acw-link is-course')).join('');
    const problemLinks = problems.slice(0, 4).map(item => {
      const url = problemUrl(item.id);
      return '<a class="wb-acw-link is-problem' + (item.done ? ' is-done' : '') + '" href="' + escHtml(url) + '"' + linkAttrs(url) + '>AcWing ' + item.id + ' · ' + escHtml(item.title) + (item.done ? ' ✓' : '') + ' ↗</a>';
    }).join('');
    return '<div class="wb-acw-problem" data-acwing-problem="1"><span class="wb-acw-inline-label">AcWing 加练</span><div class="wb-acw-links">' + courseLinks + problemLinks +
      '<button type="button" class="wb-acw-link" onclick="switchTab(\'acwing\')">刷题路线 →</button></div></div>';
  }

  // ── 基础课 / 提高课完整刷题路线 ───────────────────────────────
  function parseDone(raw) {
    try {
      const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!Array.isArray(arr)) return new Set();
      const out = new Set();
      for (const value of arr) {
        const id = Number(value);
        if (Number.isInteger(id) && BANK.problemById(id)) out.add(id);
      }
      return out;
    } catch { return new Set(); }
  }

  function readDone(storage) {
    try {
      if (!storage) return new Set();
      return parseDone(storage.getItem(DONE_KEY));
    } catch { return new Set(); }
  }

  function writeDone(storage, done) {
    try {
      if (!storage) return false;
      const ids = [...done].filter(id => BANK.problemById(id)).sort((a, b) => a - b);
      storage.setItem(DONE_KEY, JSON.stringify(ids));
      return true;
    } catch { return false; }
  }

  function toggleDone(done, problemId) {
    const id = Number(problemId);
    const next = done instanceof Set ? new Set(done) : new Set();
    if (!BANK.problemById(id)) return { ok: false, done: next, isDone: false };
    if (next.has(id)) next.delete(id); else next.add(id);
    return { ok: true, done: next, isDone: next.has(id) };
  }

  // ── 每日刷题目标与连续天数（本机时间戳；旧版仅有 acwingDone 时今日从 0 开始）──
  function localDayIndex(ts) {
    const d = new Date(ts);
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  }

  function parseDoneAt(raw) {
    try {
      const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
      const out = {};
      let count = 0;
      for (const [key, value] of Object.entries(obj)) {
        if (count >= 2000) break;
        const id = Number(key), t = Number(value);
        if (!Number.isInteger(id) || !BANK.problemById(id) || !Number.isFinite(t) || t <= 0) continue;
        out[id] = Math.round(t);
        count++;
      }
      return out;
    } catch { return {}; }
  }

  function readDoneAt(storage) {
    try { return storage ? parseDoneAt(storage.getItem(DONE_AT_KEY)) : {}; } catch { return {}; }
  }

  function writeDoneAt(storage, doneAt) {
    try {
      if (!storage) return false;
      storage.setItem(DONE_AT_KEY, JSON.stringify(parseDoneAt(doneAt)));
      return true;
    } catch { return false; }
  }

  function markDoneAt(doneAt, problemId, isDone, now = Date.now()) {
    const next = { ...(doneAt && typeof doneAt === 'object' && !Array.isArray(doneAt) ? doneAt : {}) };
    const id = Number(problemId);
    if (!BANK.problemById(id)) return next;
    if (isDone) next[id] = Number.isFinite(Number(now)) ? Math.round(Number(now)) : Date.now();
    else delete next[id];
    return next;
  }

  function sanitizeGoal(value, fallback = DEFAULT_GOAL) {
    const n = Number(value);
    return DAILY_GOALS.includes(n) ? n : fallback;
  }

  function readGoal(storage) {
    try { return storage ? sanitizeGoal(storage.getItem(GOAL_KEY)) : DEFAULT_GOAL; } catch { return DEFAULT_GOAL; }
  }

  function writeGoal(storage, value) {
    try {
      const n = Number(value);
      if (!storage || !DAILY_GOALS.includes(n)) return false;
      storage.setItem(GOAL_KEY, String(n));
      return true;
    } catch { return false; }
  }

  function dailyStats(doneAt, goal, now = Date.now(), doneSet = null) {
    const map = parseDoneAt(doneAt);
    const active = doneSet instanceof Set ? doneSet : Array.isArray(doneSet) ? new Set(doneSet.map(Number)) : null;
    const todayIndex = localDayIndex(now);
    const days = new Set();
    let today = 0;
    for (const [key, value] of Object.entries(map)) {
      if (active && !active.has(Number(key))) continue;
      const t = Number(value);
      if (!Number.isFinite(t) || t <= 0) continue;
      const idx = localDayIndex(t);
      days.add(idx);
      if (idx === todayIndex) today++;
    }
    const safeGoal = sanitizeGoal(goal);
    let streak = 0;
    let cursor = days.has(todayIndex) ? todayIndex : (days.has(todayIndex - 1) ? todayIndex - 1 : null);
    while (cursor !== null && days.has(cursor)) { streak++; cursor--; }
    return { today, goal: safeGoal, pct: Math.min(100, Math.round(today / safeGoal * 100)), streak, activeDays: days.size };
  }

  function courseSummary(course, done) {
    return BANK.courseSummary(course, done instanceof Set ? done : new Set());
  }

  function nextProblem(course, done) {
    const list = BANK.courseProblems(course, done instanceof Set ? done : new Set());
    return list.find(item => !item.done) || null;
  }

  function nodeSummary(nodeId, done) {
    const list = BANK.nodeProblems(nodeId, done instanceof Set ? done : new Set());
    return {
      total: list.length,
      done: list.filter(item => item.done).length,
      next: list.find(item => !item.done) || null,
      problems: list
    };
  }

  function planRow(problem, done, showMeta) {
    const isDone = done.has(problem.id);
    const url = problemUrl(problem.id);
    return '<div class="wb-acw-plan-row' + (isDone ? ' is-done' : '') + '" data-acw-row="' + problem.id + '">' +
      '<button type="button" class="wb-acw-check" data-acw-id="' + problem.id + '" aria-pressed="' + isDone + '" aria-label="' + (isDone ? '取消已完成' : '标记已完成') + ' AcWing ' + problem.id + ' ' + escHtml(problem.title) + '" onclick="wbAcwToggleDone(this.dataset.acwId)">' + (isDone ? '✓' : '') + '</button>' +
      '<span class="wb-acw-plan-id">' + problem.id + '</span>' +
      '<a class="wb-acw-plan-link" href="' + escHtml(url) + '"' + linkAttrs(url) + '>' + escHtml(problem.title) + ' <span class="wb-acw-ext" aria-hidden="true">↗</span></a>' +
      (showMeta ? '<span class="wb-acw-plan-meta">' + escHtml(problem.tier + ' · ' + problem.chapterName) + '</span>' : '') +
      '</div>';
  }

  function courseTabsHtml(course, done) {
    return '<div class="wb-acw-plan-tabs" role="tablist" aria-label="AcWing 课程">' + BANK.COURSE_ORDER.map(key => {
      const meta = BANK.COURSE_META[key];
      const stats = courseSummary(key, done);
      const active = key === course;
      return '<button type="button" class="wb-acw-plan-tab' + (active ? ' is-active' : '') + '" role="tab" aria-selected="' + active + '" data-course="' + key + '" onclick="wbAcwSwitchCourse(this.dataset.course)">' +
        '<span>' + escHtml(meta.name) + '</span><b>' + stats.done + ' / ' + stats.total + '</b></button>';
    }).join('') + '</div>';
  }

  function summaryHtml(course, done, node, nodeLabel) {
    let total, completed, next, label;
    if (node) {
      const s = nodeSummary(node, done);
      total = s.total; completed = s.done; next = s.next;
      label = '考点加练 · ' + (nodeLabel || node);
    } else {
      const s = courseSummary(course, done);
      total = s.total; completed = s.done; next = nextProblem(course, done);
      label = BANK.COURSE_META[course].name + ' · 按课程章节顺序';
    }
    const pct = total ? Math.round(completed / total * 100) : 0;
    const nextHtml = next
      ? '<a class="primary wb-acw-next" href="' + escHtml(problemUrl(next.id)) + '"' + linkAttrs(problemUrl(next.id)) + '>继续下一题：AcWing ' + next.id + ' · ' + escHtml(next.title) + ' ↗</a>'
      : '<span class="wb-acw-all-done">这一范围已经全部标记完成 🎉</span>';
    return '<div class="wb-acw-plan-summary" id="wb-acw-plan-summary">' +
      '<div class="wb-acw-plan-summary-top"><div><div class="wb-acw-plan-summary-kicker">' + escHtml(label) + '</div>' +
      '<div class="wb-acw-plan-numbers"><b>' + completed + '</b><span>/ ' + total + ' 题已标记</span></div></div>' +
      '<div class="wb-acw-plan-summary-actions">' + nextHtml + '</div></div>' +
      '<div class="wb-acw-plan-progress" role="progressbar" aria-label="' + escHtml(label) + ' 完成进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>' +
      '<div class="wb-acw-plan-note">“标记已刷”只保存在本机浏览器，并随学习备份导出/导入；不代表 AcWing 官方提交记录。</div></div>';
  }

  function problemMatches(problem, done, query, status) {
    const isDone = done.has(problem.id);
    if (status === 'todo' && isDone) return false;
    if (status === 'done' && !isDone) return false;
    const q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    return String(problem.id).includes(q) || problem.title.toLowerCase().includes(q);
  }

  function filterBarHtml(opts) {
    const query = opts.query || '';
    const status = opts.status || 'all';
    const statuses = [['all', '全部'], ['todo', '只看未刷'], ['done', '只看已刷']];
    return '<div class="wb-acw-filterbar" id="wb-acw-filterbar">' +
      '<form class="wb-acw-search" role="search" onsubmit="wbAcwSearchSubmit(event)">' +
      '<label for="wb-acw-search" class="sr-only">搜索 AcWing 题号或标题</label>' +
      '<input id="wb-acw-search" type="search" value="' + escHtml(query) + '" placeholder="搜索题号或标题" autocomplete="off">' +
      '<button type="submit" class="tchip">搜索</button>' +
      (query || status !== 'all' ? '<button type="button" class="tchip" onclick="wbAcwClearFilters()">清除</button>' : '') +
      '</form>' +
      '<div class="wb-acw-status-chips" role="group" aria-label="按完成状态筛选">' +
      statuses.map(([key, label]) => '<button type="button" class="wb-acw-status-chip' + (status === key ? ' is-active' : '') + '" data-status="' + key + '" aria-pressed="' + (status === key) + '" onclick="wbAcwSetStatus(this.dataset.status)">' + label + '</button>').join('') +
      '</div><span class="wb-acw-filter-count">当前显示 <b>' + opts.count + '</b> 道</span></div>';
  }

  function chapterHtml(chapter, done, openSet, filter) {
    const all = [];
    for (const section of chapter.sections) for (const id of section.ids) { const p = BANK.problemById(id); if (p) all.push(p); }
    const doneCount = all.filter(p => done.has(p.id)).length;
    const pct = all.length ? Math.round(doneCount / all.length * 100) : 0;
    const sections = chapter.sections.map(section => {
      const problems = section.ids.map(id => BANK.problemById(id)).filter(Boolean).filter(p => problemMatches(p, done, filter.query, filter.status));
      if (!problems.length) return '';
      const n = problems.filter(p => done.has(p.id)).length;
      return '<div class="wb-acw-section"><div class="wb-acw-section-head"><h4>' + escHtml(section.name) + '</h4><span>' + n + ' / ' + problems.length + '</span></div>' +
        '<div class="wb-acw-plan-rows">' + problems.map(p => planRow(p, done, false)).join('') + '</div></div>';
    }).join('');
    if (!sections) return '';
    const open = filter.active || openSet.has(chapter.id) || (!openSet.size && chapter.id === BANK.CHAPTERS[BANK.COURSE_ORDER[0]][0].id) || (!openSet.size && chapter.id === BANK.CHAPTERS[BANK.COURSE_ORDER[1]][0].id);
    return '<details class="wb-acw-chapter" data-chapter="' + escHtml(chapter.id) + '"' + (open ? ' open' : '') + ' ontoggle="wbAcwChapterToggle(this)"><summary>' +
      '<span class="wb-acw-chapter-name">' + escHtml(chapter.name) + '</span>' +
      '<span class="wb-acw-chapter-count">' + doneCount + ' / ' + all.length + '</span>' +
      '<span class="wb-acw-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span>' +
      '</summary><div class="wb-acw-chapter-body">' + sections + '</div></details>';
  }

  function nodeRowsHtml(node, done, filter) {
    const list = BANK.nodeProblems(node, done).filter(p => problemMatches(p, done, filter.query, filter.status));
    if (!list.length) return '<div class="wb-acw-plan-empty">' + (filter.active ? '没有符合当前搜索 / 状态的题目。' : '这个考点暂时没有已核对的 AcWing 基础课/提高课题目。') + '</div>';
    return '<div class="wb-acw-plan-rows wb-acw-node-rows">' + list.map(p => planRow(p, done, true)).join('') + '</div>';
  }

  function dailyGoalHtml(stats) {
    const s = stats && typeof stats === 'object' ? stats : { today: 0, goal: DEFAULT_GOAL, streak: 0, pct: 0 };
    const today = Math.max(0, Math.round(Number(s.today) || 0));
    const goal = sanitizeGoal(s.goal);
    const pct = Math.min(100, Math.round(today / goal * 100));
    const streak = Math.max(0, Math.round(Number(s.streak) || 0));
    const done = today >= goal;
    const options = DAILY_GOALS.map(n => '<option value="' + n + '"' + (n === goal ? ' selected' : '') + '>' + n + ' 题</option>').join('');
    return '<section class="wb-acw-daily" id="wb-acw-daily" aria-label="今日刷题目标"><div class="wb-acw-daily-copy">' +
      '<span class="wb-acw-daily-kicker">今日刷题</span><div class="wb-acw-daily-count"><b>' + today + '</b><span>/ ' + goal + ' 题</span></div>' +
      '<span class="wb-acw-daily-note">' + (done ? '今日目标已完成 ✓' : '再刷 ' + (goal - today) + ' 题达成今日目标') + ' · 连续刷题 ' + streak + ' 天</span></div>' +
      '<div class="wb-acw-daily-side"><div class="wb-acw-daily-bar' + (done ? ' is-done' : '') + '" role="progressbar" aria-label="今日刷题目标进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>' +
      '<label class="wb-acw-daily-goal" for="wb-acw-goal">每日目标<select id="wb-acw-goal" aria-label="每日刷题目标" onchange="wbAcwSetGoal(this.value)">' + options + '</select></label></div></section>';
  }

  function renderPlanPage(options = {}) {
    const done = options.done instanceof Set ? options.done : new Set();
    const course = options.course === 'improve' ? 'improve' : 'basic';
    const node = typeof options.node === 'string' ? options.node : '';
    const nodeLabel = options.nodeLabel || '';
    const open = options.open instanceof Set ? options.open : new Set();
    const query = String(options.query || '').slice(0, 80);
    const status = ['all', 'todo', 'done'].includes(options.status) ? options.status : 'all';
    const filter = { query, status, active: status !== 'all' || !!query.trim() };
    const daily = dailyGoalHtml(options.daily || dailyStats({}, DEFAULT_GOAL, Date.now()));
    const allDone = BANK.PROBLEMS.filter(p => done.has(p.id)).length;
    const quick = '<details class="wb-acw-links"><summary class="tchip">课程链接</summary><div class="wb-acw-links-menu">' +
      extLink('基础课详情', courseUrl(BANK.COURSE_META.basic.courseId), 'wb-acw-link') +
      extLink('基础课打卡', punchUrl(BANK.COURSE_META.basic.courseId), 'wb-acw-link') +
      extLink('提高课详情', courseUrl(BANK.COURSE_META.improve.courseId), 'wb-acw-link') +
      extLink('提高课打卡', punchUrl(BANK.COURSE_META.improve.courseId), 'wb-acw-link') +
      extLink('AcWing 题库', ACWING_ORIGIN + '/problem/', 'wb-acw-link') + '</div></details>';
    const head = '<section class="wb-acw-head wb-acw-plan-head" id="wb-acw-head"><div class="wb-acw-plan-head-row"><div><span class="eyebrow">AcWing 刷题</span><h1>基础课 + 提高课</h1>' +
      '<p class="wb-muted">共 <b>' + BANK.PROBLEMS.length + '</b> 道课内题，按官方章节排列；点击题号直达题面。本地勾选只保存在本机。</p></div>' +
      '<div class="wb-acw-plan-total"><b>' + allDone + '</b><span>/ ' + BANK.PROBLEMS.length + '</span><small>本地已标记</small></div></div>' +
      '<div class="wb-acw-head-tools">' + quick + '</div></section>';
    const message = options.message ? '<div class="wb-acw-plan-message" role="status">' + escHtml(options.message) + '</div>' : '';
    if (node) {
      const s = nodeSummary(node, done);
      const matches = BANK.nodeProblems(node, done).filter(p => problemMatches(p, done, query, status)).length;
      return '<div class="wb-acw-plan-page">' + head + daily + '<section class="wb-card wb-acw-node-plan-head"><div class="wb-acw-node-plan-title"><h2>' + escHtml(nodeLabel || '考点加练') + '</h2>' +
        '<span class="wb-acw-plan-tabcount">' + s.done + ' / ' + s.total + ' 题已标记</span></div>' +
        '<p class="wb-muted">按“基础课 → 提高课”的课程顺序排列；回到完整题单可继续按章刷题。</p>' +
        '<button type="button" class="tchip" onclick="wbAcwClearNode()">← 返回完整题单</button></section>' +
        '<section class="wb-card wb-acw-node-plan">' + filterBarHtml({ query, status, count: matches }) + nodeRowsHtml(node, done, filter) + '</section>' + message +
        summaryHtml(course, done, node, nodeLabel) + '</div>';
    }
    const chapters = BANK.CHAPTERS[course].map(chapter => chapterHtml(chapter, done, open, filter)).join('');
    const totalMatches = BANK.courseProblems(course, done).filter(p => problemMatches(p, done, query, status)).length;
    return '<div class="wb-acw-plan-page">' + head + daily + courseTabsHtml(course, done) + filterBarHtml({ query, status, count: totalMatches }) + summaryHtml(course, done, '', '') + message +
      '<div class="wb-acw-plan-chapters" id="wb-acw-plan-chapters">' + (chapters || '<div class="wb-card wb-acw-plan-empty">没有符合当前搜索 / 状态的题目。<button type="button" class="tchip" onclick="wbAcwClearFilters()">清除筛选</button></div>') + '</div></div>';
  }

  const api = {
    ACWING_ORIGIN, COURSES, NODE_COURSE, NODE_PROBLEMS, QUICK_LINKS,
    COURSE_META: BANK.COURSE_META, COURSE_ORDER: BANK.COURSE_ORDER, CHAPTERS: BANK.CHAPTERS,
    escHtml, courseUrl, punchUrl, problemUrl, contentIdFor, safeUrl,
    parseDone, readDone, writeDone, toggleDone,
    DONE_AT_KEY, GOAL_KEY, DAILY_GOALS, DEFAULT_GOAL,
    parseDoneAt, readDoneAt, writeDoneAt, markDoneAt, sanitizeGoal, readGoal, writeGoal, dailyStats,
    courseSummary, nextProblem, nodeSummary,
    courseTabsHtml, summaryHtml, dailyGoalHtml, renderPlanPage,
    renderCourses, renderNodeResources, renderProblemResources
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJAcwing = api;
})();
