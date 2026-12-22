/*
 * AcWing 学习资源（零依赖、纯静态外链）
 * - 只生成 https://www.acwing.com 的普通外链，由浏览器沿用用户自己的登录态
 * - 不读取/保存 Cookie、不请求 AcWing 接口、不自动登录、不抓取题面或视频
 */
(() => {
  'use strict';

  const ACWING_ORIGIN = 'https://www.acwing.com';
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
    const n = positiveId(problemId);
    return n ? ACWING_ORIGIN + '/problem/content/' + n + '/' : '';
  }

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
      '<div class="wb-acw-quick">' + QUICK_LINKS.map(link => extLink(link.name, link.url, 'wb-acw-link')).join('') + '</div>' +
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

  function renderNodeResources(nodeId) {
    if (typeof nodeId !== 'string' || !Object.prototype.hasOwnProperty.call(NODE_COURSE, nodeId)) return '';
    const links = nodeCourseLink(nodeId) + nodeProblemLinks(nodeId);
    if (!links) return '';
    return '<div class="wb-skill-line wb-acw-node" data-acwing-node="' + escHtml(nodeId) + '"><span class="wb-skill-line-label">AcWing 加练</span><div class="wb-acw-links">' + links + '</div></div>';
  }

  function renderProblemResources(nodeIds) {
    const list = Array.isArray(nodeIds) ? nodeIds : [];
    const seen = new Set();
    const courses = [];
    const problems = [];
    for (const nodeId of list) {
      if (!Object.prototype.hasOwnProperty.call(NODE_COURSE, nodeId)) continue;
      if (!courses.some(ref => ref.courseId === NODE_COURSE[nodeId].courseId && ref.chapter === NODE_COURSE[nodeId].chapter)) {
        courses.push(NODE_COURSE[nodeId]);
      }
      for (const item of (NODE_PROBLEMS[nodeId] || [])) {
        if (seen.has(item.id) || problems.length >= 6) continue;
        seen.add(item.id);
        problems.push(item);
      }
    }
    if (!courses.length) return '';
    const courseLinks = courses.slice(0, 2).map(ref => extLink(ref.course + ' · ' + ref.chapter + '（打卡）', punchUrl(ref.courseId), 'wb-acw-link is-course')).join('');
    const problemLinks = problems.slice(0, 4).map(item => {
      const url = problemUrl(item.id);
      return '<a class="wb-acw-link is-problem" href="' + escHtml(url) + '"' + linkAttrs(url) + '>AcWing ' + item.id + ' · ' + escHtml(item.title) + ' ↗</a>';
    }).join('');
    return '<div class="wb-acw-problem" data-acwing-problem="1"><span class="wb-acw-inline-label">AcWing 加练</span><div class="wb-acw-links">' + courseLinks + problemLinks + '</div></div>';
  }

  const api = {
    ACWING_ORIGIN, COURSES, NODE_COURSE, NODE_PROBLEMS, QUICK_LINKS,
    escHtml, courseUrl, punchUrl, problemUrl, safeUrl,
    renderCourses, renderNodeResources, renderProblemResources
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJAcwing = api;
})();
