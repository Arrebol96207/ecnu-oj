/*
 * 今日任务生成器（纯函数，零依赖，可 Node 单测）
 * 从复习队列、模板默写记录、薄弱考点、学习计划下一步生成"今天先做什么"的优先级列表。
 * 不读写 localStorage、不发起网络请求；由页面把数据传进来。
 */
(() => {
  'use strict';
  const DAY = 24 * 60 * 60 * 1000;
  const MAX_REVIEW_TASKS = 4;
  const MAX_TEMPLATE_TASKS = 2;
  const MAX_WEAK_TASKS = 2;
  const ESTIMATE_MIN = Object.freeze({ review: 12, template: 5, weak: 15, plan: 10 });

  function startOfLocalDay(ts) {
    const d = new Date(ts);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  function endOfLocalDay(ts) {
    const d = new Date(ts);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - 1;
  }
  function dateKey(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function isAc(st) { return !!(st && (st.ever_ac || st.verdict === 'AC')); }
  function topicStats(problems, status) {
    const map = new Map();
    for (const p of problems) {
      for (const tag of (p.tags || [])) {
        if (!map.has(tag)) map.set(tag, { tag, ac: 0, total: 0 });
        const x = map.get(tag); x.total++;
        if (isAc(status[p.id])) x.ac++;
      }
    }
    return [...map.values()].sort((a, b) => (a.ac / a.total) - (b.ac / b.total) || b.total - a.total || a.tag.localeCompare(b.tag, 'zh-CN'));
  }

  function buildTodayTasks(input = {}) {
    const now = Number.isFinite(input.now) ? input.now : Date.now();
    const problems = Array.isArray(input.problems) ? input.problems : [];
    const status = input.status || {};
    const reviewQueue = input.reviewQueue && typeof input.reviewQueue === 'object' ? input.reviewQueue : {};
    const templateDrills = input.templateDrills && typeof input.templateDrills === 'object' ? input.templateDrills : {};
    const templates = Array.isArray(input.templates) ? input.templates : [];
    const nextPlan = input.nextPlan && typeof input.nextPlan === 'object' ? input.nextPlan : null;
    const pById = new Map(problems.map(p => [p.id, p]));
    const todayStart = startOfLocalDay(now);
    const limit = endOfLocalDay(now);
    const tasks = [];

    // 1) 复习队列到期 / 逾期（逾期在前，再按到期时间）
    const dueReviews = Object.entries(reviewQueue)
      .filter(([id, item]) => pById.has(id) && item && Number.isFinite(item.due) && item.due <= limit)
      .map(([id, item]) => ({ id, due: item.due, stage: item.stage }))
      .sort((a, b) => {
        const ao = a.due < todayStart ? 0 : 1, bo = b.due < todayStart ? 0 : 1;
        return ao - bo || a.due - b.due || a.id.localeCompare(b.id);
      });
    const reviewIds = new Set(dueReviews.map(x => x.id));
    for (const item of dueReviews.slice(0, MAX_REVIEW_TASKS)) {
      const p = pById.get(item.id);
      const overdueDays = Math.max(0, Math.round((todayStart - startOfLocalDay(item.due)) / DAY));
      tasks.push({
        id: 'review:' + item.id, kind: 'review', priority: 100,
        title: p.id + ' · ' + p.title,
        reason: overdueDays > 0 ? '已逾期 ' + overdueDays + ' 天' : '今天到期',
        estimateMin: ESTIMATE_MIN.review,
        action: { type: 'problem', id: p.id }
      });
    }

    // 2) 模板回忆到期
    const dueTemplates = templates
      .filter(t => t && typeof t.name === 'string' && templateDrills[t.name] && Number.isFinite(templateDrills[t.name].due) && templateDrills[t.name].due <= limit)
      .map(t => ({ name: t.name, due: templateDrills[t.name].due, streak: Number(templateDrills[t.name].streak) || 0 }))
      .sort((a, b) => a.due - b.due || a.name.localeCompare(b.name, 'zh-CN'));
    for (const t of dueTemplates.slice(0, MAX_TEMPLATE_TASKS)) {
      tasks.push({
        id: 'template:' + t.name, kind: 'template', priority: 90,
        title: '模板默写：' + t.name,
        reason: (t.due < todayStart ? '已到期' : '今天到期') + ' · 已连续正确 ' + t.streak + ' 次',
        estimateMin: ESTIMATE_MIN.template,
        action: { type: 'template', name: t.name }
      });
    }

    // 3) 薄弱考点：从掌握率最低且有可练题目的考点里选未通过、未入队、未在今日复习中的题
    const weakPicked = [];
    for (const topic of topicStats(problems, status)) {
      const candidates = problems.filter(p =>
        !isAc(status[p.id]) && Array.isArray(p.tags) && p.tags.includes(topic.tag) &&
        !reviewIds.has(p.id) && !(p.id in reviewQueue) &&
        !weakPicked.some(x => x.id === p.id)
      );
      if (!candidates.length) continue;
      // 优先没做过的题；再按题号稳定排序。
      // total_attempts 才是服务端的累计提交次数（attempts 只是保留下来的历史条数，最多 50）。
      const attemptsOf = id => Number(status[id]?.total_attempts ?? status[id]?.attempts ?? 0) || 0;
      candidates.sort((a, b) => attemptsOf(a.id) - attemptsOf(b.id) || a.id.localeCompare(b.id));
      for (const p of candidates) {
        if (weakPicked.length >= MAX_WEAK_TASKS) break;
        weakPicked.push({ id: p.id, tag: topic.tag, ac: topic.ac, total: topic.total });
        tasks.push({
          id: 'weak:' + p.id, kind: 'weak', priority: 80,
          title: p.id + ' · ' + p.title,
          reason: '薄弱考点：' + topic.tag + '（该考点已过 ' + topic.ac + '/' + topic.total + '）',
          estimateMin: ESTIMATE_MIN.weak,
          action: { type: 'problem', id: p.id }
        });
      }
      if (weakPicked.length >= MAX_WEAK_TASKS) break;
    }

    // 4) 当前学习计划的下一项：优先列出该单元还没刷的 AcWing 配套题（最多 2 道）
    let acwPicked = 0;
    if (nextPlan && typeof nextPlan.code === 'string' && nextPlan.code && Array.isArray(nextPlan.acw)) {
      const planName = typeof nextPlan.planName === 'string' && nextPlan.planName ? nextPlan.planName : '当前路线';
      for (const item of nextPlan.acw) {
        if (acwPicked >= 2) break;
        if (!item || !Number.isInteger(Number(item.id)) || Number(item.id) <= 0) continue;
        acwPicked++;
        tasks.push({
          id: 'plan-acw:' + Number(item.id), kind: 'acw', priority: 75,
          title: 'AcWing ' + Number(item.id) + (item.title ? ' · ' + String(item.title) : ''),
          reason: planName + ' ' + nextPlan.code + ' 配套题',
          estimateMin: 20,
          action: { type: 'acw', id: Number(item.id) }
        });
      }
    }
    if (nextPlan && typeof nextPlan.code === 'string' && nextPlan.code) {
      const planName = typeof nextPlan.planName === 'string' && nextPlan.planName ? nextPlan.planName : '当前路线';
      const done = Number.isFinite(nextPlan.done) ? nextPlan.done : 0;
      const total = Number.isFinite(nextPlan.total) ? nextPlan.total : 0;
      const focus = typeof nextPlan.focus === 'string' && nextPlan.focus.trim() ? nextPlan.focus.trim() : '';
      tasks.push({
        id: 'plan:' + (nextPlan.planId || '') + ':' + nextPlan.code, kind: 'plan', priority: 70,
        title: '继续学习计划 · ' + planName + ' ' + nextPlan.code,
        reason: (focus ? focus + ' · ' : '') + '已打卡 ' + done + '/' + total,
        estimateMin: ESTIMATE_MIN.plan,
        planId: nextPlan.planId || '', planCode: nextPlan.code,
        action: { type: 'plan' }
      });
    }

    tasks.sort((a, b) => b.priority - a.priority);
    const counts = {
      review: Math.min(dueReviews.length, MAX_REVIEW_TASKS), template: Math.min(dueTemplates.length, MAX_TEMPLATE_TASKS),
      weak: weakPicked.length, plan: nextPlan && typeof nextPlan.code === 'string' && nextPlan.code ? 1 : 0
    };
    if (acwPicked > 0) counts.acw = acwPicked;
    return {
      generatedAt: now, dateKey: dateKey(now), tasks,
      hiddenReviewCount: Math.max(0, dueReviews.length - MAX_REVIEW_TASKS),
      estimatedTotal: tasks.reduce((sum, t) => sum + t.estimateMin, 0),
      counts
    };
  }

  const api = { buildTodayTasks, startOfLocalDay, endOfLocalDay, dateKey, ESTIMATE_MIN, MAX_REVIEW_TASKS, MAX_TEMPLATE_TASKS, MAX_WEAK_TASKS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJCoach = api;
})();
