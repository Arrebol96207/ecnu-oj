/*
 * 学习工作台数据与视图（零依赖，可在 Node 中直接测试）
 * 负责：把 Word 转换来的学习计划拆成「阶段 → 每日任务」、读写打卡进度、
 * 生成总览 / 学习计划 / 模板库三页的 HTML。界面交互在 index.html 里接线。
 */
(() => {
  'use strict';

  const PLAN_IDS = Object.freeze(['review8', 'days56', 'restart28']);
  const PROGRESS_KEY = 'planProgress';
  const ACTIVE_KEY = 'activePlan';
  const CODE_RE = /^(?:D\d{1,3}|W\d{1,2})$/;
  const DEFAULT_PLAN = 'days56';

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function shortFieldLabel(label) {
    return String(label || '').replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '').trim() || '内容';
  }

  // 把一份计划拆成「阶段（含每日/每周任务）」与「参考资料（规则、表格、清单）」。
  function parsePlan(plan) {
    const sections = [];
    const intro = [];
    let current = null;
    for (const b of (plan.blocks || [])) {
      if (b.type === 'h2') {
        current = { title: b.text, days: [], blocks: [] };
        sections.push(current);
        continue;
      }
      if (b.type === 'table') {
        const rows = b.rows || [];
        const head = rows[0] || [];
        if (current && head[0] === '天') {
          for (const r of rows.slice(1)) {
            if (!/^D\d+$/.test(r[0] || '')) continue;
            current.days.push({
              code: r[0], label: r[0],
              fields: head.slice(1).map((h, i) => ({ label: shortFieldLabel(h), text: r[i + 1] || '' }))
            });
          }
          continue;
        }
        if (current && head[0] === '周次') {
          for (const r of rows.slice(1)) {
            const m = /^第\s*(\d+)\s*周/.exec(r[0] || '');
            if (!m) continue;
            current.days.push({
              code: 'W' + m[1], label: '第 ' + m[1] + ' 周',
              fields: head.slice(1).map((h, i) => ({ label: shortFieldLabel(h), text: r[i + 1] || '' }))
            });
          }
          continue;
        }
      }
      (current ? current.blocks : intro).push(b);
    }
    const stages = sections.filter(s => s.days.length).map(s => ({ title: s.title, days: s.days }));
    const refs = sections.filter(s => s.blocks.length).map(s => ({ title: s.title, blocks: s.blocks }));
    return { stages, refs, intro };
  }

  function daysOf(plan) {
    return parsePlan(plan).stages.flatMap(s => s.days);
  }

  function totalOf(plan) {
    if (Number.isFinite(plan.totalItems) && plan.totalItems > 0) return plan.totalItems;
    return daysOf(plan).length;
  }

  // ── 打卡进度：保存在 localStorage 的 planProgress（随学习备份导出/导入）──
  function sanitizeProgress(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const pid of PLAN_IDS) {
      const v = raw[pid];
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const clean = {};
      for (const [code, done] of Object.entries(v)) {
        if (done === true && CODE_RE.test(code)) clean[code] = true;
      }
      out[pid] = clean;
    }
    return out;
  }

  function readPlanProgress(storage) {
    try {
      if (!storage) return {};
      const raw = storage.getItem(PROGRESS_KEY);
      if (!raw) return {};
      return sanitizeProgress(JSON.parse(raw));
    } catch { return {}; }
  }

  function togglePlanItem(storage, planId, code) {
    if (!PLAN_IDS.includes(planId) || !CODE_RE.test(String(code))) return { ok: false, done: false };
    try {
      const progress = readPlanProgress(storage);
      const bucket = progress[planId] || (progress[planId] = {});
      const done = !bucket[code];
      if (done) bucket[code] = true; else delete bucket[code];
      storage.setItem(PROGRESS_KEY, JSON.stringify(progress));
      return { ok: true, done };
    } catch { return { ok: false, done: false }; }
  }

  function clearPlanProgress(storage, planId) {
    if (!PLAN_IDS.includes(planId)) return false;
    try {
      const progress = readPlanProgress(storage);
      delete progress[planId];
      storage.setItem(PROGRESS_KEY, JSON.stringify(progress));
      return true;
    } catch { return false; }
  }

  function doneCount(progress, plan) {
    const bucket = progress && progress[plan.id];
    if (!bucket) return 0;
    const codes = new Set(daysOf(plan).map(d => d.code));
    return Object.keys(bucket).filter(code => bucket[code] && codes.has(code)).length;
  }

  function activePlanId(storage, plans) {
    try {
      const id = storage && storage.getItem(ACTIVE_KEY);
      if (id && PLAN_IDS.includes(id) && (!plans || plans.some(p => p.id === id))) return id;
    } catch {}
    return DEFAULT_PLAN;
  }

  function setActivePlan(storage, id) {
    if (!PLAN_IDS.includes(id)) return false;
    try { storage.setItem(ACTIVE_KEY, id); return true; } catch { return false; }
  }

  function findNextDay(plan, progress) {
    const bucket = (progress && progress[plan.id]) || {};
    for (const stage of parsePlan(plan).stages) {
      for (const day of stage.days) if (!bucket[day.code]) return { day, stage };
    }
    return null;
  }

  // ── 总览页 ──
  function isAc(status) {
    return !!(status && (status.ever_ac || status.verdict === 'AC'));
  }

  function attemptsOf(status) {
    return status ? Number(status.total_attempts ?? status.attempts ?? 0) || 0 : 0;
  }

  function weakTags(problems, status, limit = 3) {
    const map = new Map();
    for (const p of problems) {
      for (const t of (p.tags || [])) {
        if (!map.has(t)) map.set(t, { tag: t, ac: 0, total: 0 });
        const item = map.get(t);
        item.total++;
        if (isAc(status[p.id])) item.ac++;
      }
    }
    return [...map.values()].filter(x => x.ac < x.total)
      .sort((a, b) => (a.ac / a.total) - (b.ac / b.total) || b.total - a.total || a.tag.localeCompare(b.tag, 'zh-CN'))
      .slice(0, limit);
  }

  function fmtTime(t) {
    if (!t) return '';
    try { return new Date(t).toLocaleString('zh-CN', { hour12: false }); } catch { return ''; }
  }

  function ringHtml(pct) {
    const r = 54, c = 2 * Math.PI * r;
    const dash = Math.max(0, Math.min(100, pct)) / 100 * c;
    return '<div class="wb-ring"><svg viewBox="0 0 132 132" aria-hidden="true">' +
      '<circle class="ring-track" cx="66" cy="66" r="' + r + '" fill="none" stroke-width="9"></circle>' +
      '<circle class="ring-fill" cx="66" cy="66" r="' + r + '" fill="none" stroke-width="9" stroke-dasharray="' + dash.toFixed(2) + ' ' + c.toFixed(2) + '" transform="rotate(-90 66 66)"></circle>' +
      '</svg><div class="wb-ring-center"><b>' + pct + '%</b><span>完成率</span></div></div>';
  }

  function renderFocusCard(focus) {
    const f = focus && typeof focus === 'object' ? focus : {};
    const rawGoal = Number(f.goal);
    const goal = Number.isFinite(rawGoal) && rawGoal >= 15 && rawGoal <= 240 ? Math.round(rawGoal) : 60;
    const todayMin = Math.max(0, Math.round(Number(f.todayMin) || 0));
    const sessions = Math.max(0, Math.round(Number(f.todaySessions) || 0));
    const todayPct = Math.min(100, Math.round(todayMin / goal * 100));
    const state = f.state === 'running' || f.state === 'paused' ? f.state : 'idle';
    const goals = [30, 60, 90, 120];
    if (!goals.includes(goal)) { goals.push(goal); goals.sort((a, b) => a - b); }
    const goalOptions = goals.map(n => '<option value="' + n + '"' + (n === goal ? ' selected' : '') + '>' + n + ' 分钟</option>').join('');
    let body = '';
    if (state === 'idle') {
      body = '<div class="wb-focus-idle"><p class="wb-focus-hint">选一个时长，把注意力放在一道题或一节课上；结束时记入学习日志。</p>' +
        '<div class="wb-focus-presets" role="group" aria-label="选择专注时长">' +
        [15, 25, 45, 60].map(n => '<button type="button" class="tchip wb-focus-preset" data-min="' + n + '" onclick="wbFocusStart(this.dataset.min)">' + n + ' 分钟</button>').join('') +
        '</div></div>';
    } else {
      const output = workbenchFocusClock(f.remainingMs);
      const plannedMin = Math.max(1, Math.round(Number(f.plannedMin) || 25));
      const elapsed = Math.max(0, Math.min(plannedMin * 60000, Number(f.elapsedMs) || 0));
      const timerPct = Math.min(100, Math.round(elapsed / (plannedMin * 60000) * 100));
      body = '<div class="wb-focus-active" data-state="' + state + '">' +
        '<div class="wb-focus-status"><span class="wb-focus-badge ' + state + '">' + (state === 'running' ? '专注中' : '已暂停') + '</span><span class="wb-muted">计划 ' + plannedMin + ' 分钟</span></div>' +
        '<div class="wb-focus-clock" id="wb-focus-clock" role="timer" aria-live="off">' + esc(output) + '</div>' +
        '<div class="wb-focus-progress" id="wb-focus-progress" role="progressbar" aria-label="专注进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + timerPct + '"><i style="width:' + timerPct + '%"></i></div>' +
        '<div class="wb-focus-actions"><button type="button" class="tchip" onclick="wbFocusToggle()">' + (state === 'running' ? '暂停' : '继续') + '</button>' +
        '<button type="button" class="primary" onclick="wbFocusFinish()">结束并记录</button></div></div>';
    }
    return '<section class="wb-card wb-focus-card" id="wb-focus-card" aria-label="专注训练"><div class="wb-card-head"><h2>专注训练</h2>' +
      '<span class="np-pill wb-focus-today">今日专注 ' + todayMin + ' / ' + goal + ' 分钟</span></div>' +
      '<div class="wb-focus-goal-row"><label for="wb-focus-goal">每日目标</label><select id="wb-focus-goal" aria-label="每日专注目标" onchange="wbFocusSetGoal(this.value)">' + goalOptions + '</select>' +
      '<span class="wb-muted">已记录 ' + sessions + ' 次专注</span></div>' +
      '<div class="wb-focus-today-bar" role="progressbar" aria-label="今日专注目标进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + todayPct + '"><i style="width:' + todayPct + '%"></i></div>' +
      body +
      '<div class="wb-focus-msg" id="wb-focus-msg" role="status" aria-live="polite">' + esc(f.message || '') + '</div>' +
      '<div class="wb-muted wb-focus-note">只记录时长，不记录你学了什么；目标随学习备份保存，计时器仅在本标签页会话保留。</div></section>';
  }

  function workbenchFocusClock(ms) {
    const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
  }

  function renderAcwCard(acw) {
    if (!acw || !acw.basic || !acw.improve) return '';
    const total = Number(acw.total) || (Number(acw.basic.total) + Number(acw.improve.total));
    const done = Number(acw.done) || (Number(acw.basic.done) + Number(acw.improve.done));
    const pct = total ? Math.round(done / total * 100) : 0;
    const rows = [
      ['基础课', acw.basic.done, acw.basic.total],
      ['提高课', acw.improve.done, acw.improve.total]
    ].map(([name, d, t]) => {
      const n = Number(d) || 0; const all = Number(t) || 0;
      const p = all ? Math.round(n / all * 100) : 0;
      return '<div class="wb-acw-home-row"><span>' + name + '</span><b>' + n + ' / ' + all + '</b><span class="wb-bar"><i style="width:' + p + '%"></i></span></div>';
    }).join('');
    const next = acw.next;
    const nextHtml = next
      ? '<a class="primary wb-acw-home-next" href="' + esc(next.url) + '" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">继续：AcWing ' + next.id + ' · ' + esc(next.title) + ' ↗</a>'
      : '<span class="wb-acw-all-done">' + total + ' 道全部标记完成 🎉</span>';
    return '<section class="wb-card wb-acw-home-card" id="wb-acw-home-card"><div class="wb-card-head"><h2>AcWing 刷题</h2>' +
      '<button type="button" class="wb-btn-arrow" onclick="wbOpenTab(this.dataset.tab)" data-tab="acwing">刷题路线 →</button></div>' +
      '<div class="wb-acw-home-head"><span>课内刷题 <b>' + done + ' / ' + total + '</b></span><span class="wb-acw-home-pct">' + pct + '%</span></div>' +
      '<div class="wb-acw-home-bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="wb-acw-home-rows">' + rows + '</div>' +
      '<div class="wb-acw-home-nextrow">' + nextHtml + '</div>' +
      '<div class="wb-muted wb-acw-home-note">基础课 + 提高课按章节直接刷；标记只保存在本机，不读取 AcWing 账号或提交记录。</div></section>';
  }

  function renderHome(data) {
    const problems = data.problems || [];
    const status = data.status || {};
    const total = problems.length;
    const ac = problems.filter(p => isAc(status[p.id])).length;
    const pct = total ? Math.round(ac / total * 100) : 0;
    const subs = problems.reduce((sum, p) => sum + attemptsOf(status[p.id]), 0);
    const plans = data.plans || [];
    const progress = data.planProgress || {};
    const activeId = data.activePlan || DEFAULT_PLAN;
    const active = plans.find(p => p.id === activeId) || plans.find(p => p.id === DEFAULT_PLAN) || plans[0] || null;
    const mock = data.mock || null;
    const history = Array.isArray(data.mockHistory) ? data.mockHistory : [];
    const last = data.lastProblem && problems.find(p => p.id === data.lastProblem);
    const compiler = data.compilerReady;

    // 顶部主视觉
    let heroTitle, heroSub, primaryLabel, primaryAct;
    if (mock) {
      heroTitle = '模考进行中，先把眼前的题做好';
      heroSub = '当前场次：' + esc(mock.set) + '。题解与模板库已锁定，交卷或放弃后恢复。';
      primaryLabel = '返回模考'; primaryAct = 'wbOpenTab(this.dataset.tab)';
    } else if (last) {
      heroTitle = '接着上次的进度，把这道题拿下';
      heroSub = '本地判题、草稿与提交记录都在本机。每道题先独立写，卡住 15 分钟再看题解，看完合上重写。';
      primaryLabel = '继续上次练习'; primaryAct = 'wbOpenProblem(this.dataset.id)';
    } else {
      heroTitle = '真题、计划、模板，一个工作台就够';
      heroSub = '2020–2025 年 7 套、35 道华师机考真题，本地判题；三条学习路线与 13 个考点模板都在这里。';
      primaryLabel = '开始第一题'; primaryAct = 'wbOpenProblem(this.dataset.id)';
    }
    const heroTarget = mock ? 'mock' : (last ? last.id : (problems[0] ? problems[0].id : ''));
    let hero = '<section class="wb-hero" aria-label="学习概况">' +
      '<div class="wb-hero-copy"><div class="hero-kicker">ECNU 机考备考工作台</div>' +
      '<h1>' + heroTitle + '</h1><p class="hero-sub">' + heroSub + '</p>' +
      '<div class="wb-hero-actions">' +
      '<button type="button" class="primary" data-tab="mock" data-id="' + esc(heroTarget) + '" onclick="' + primaryAct + '">' + primaryLabel + '</button>' +
      (mock ? '' : '<button type="button" class="ghost" onclick="randomUnsolved()">随机一道未过的题</button>') +
      '<button type="button" class="ghost" onclick="wbOpenTab(this.dataset.tab)" data-tab="plan">查看学习计划</button>' +
      '</div>' +
      '<div class="wb-hero-stats"><span>本地判题 <b>C++17</b></span><span>真题 <b>' + total + '</b> 道</span><span>考点模板 <b>' + ((data.templates || []).length || 13) + '</b> 个</span>' +
      '<span>' + (compiler === false ? '未检测到 <b>g++</b>，判题前请先安装编译器' : '编译器 <b>g++</b> 就绪') + '</span></div></div>' +
      '<div class="wb-hero-ring">' + ringHtml(pct) +
      '<div class="wb-ring-side"><div class="rs"><b>' + ac + ' / ' + total + '</b><span>已通过真题</span></div>' +
      '<div class="rs"><b>' + subs + '</b><span>累计提交</span></div></div></div></section>';

    // 继续学习
    let cont;
    if (mock) {
      cont = '<section class="wb-card wb-continue" id="wb-continue"><div class="continue-copy">' +
        '<div class="continue-kicker">模考进行中</div><div class="continue-title">' + esc(mock.set) + '</div>' +
        '<div class="continue-note">剩余时间 <b id="wb-mock-cd">--:--</b> · 交卷后可在成绩单里逐题复盘。</div></div>' +
        '<div class="continue-actions"><button type="button" class="primary" onclick="wbOpenTab(this.dataset.tab)" data-tab="mock">查看模考与成绩</button>' +
        '<button type="button" class="tchip" onclick="wbOpenTab(this.dataset.tab)" data-tab="oj">查看当前试卷</button></div></section>';
    } else if (last) {
      const st = status[last.id];
      const lines = [];
      if (st && st.verdict) lines.push('上次判定 ' + st.verdict);
      else lines.push('还没提交过');
      if (st && st.last_time) lines.push(fmtTime(st.last_time));
      if (data.draftLines > 0) lines.push('草稿 ' + data.draftLines + ' 行');
      cont = '<section class="wb-card wb-continue" id="wb-continue"><div class="continue-copy">' +
        '<div class="continue-kicker">继续上次练习</div><div class="continue-title">' + esc(last.id) + ' · ' + esc(last.title) + '</div>' +
        '<div class="continue-note">' + esc(lines.join(' · ')) + ' · ' + esc(last.set) + '</div></div>' +
        '<div class="continue-actions"><button type="button" class="primary" data-id="' + esc(last.id) + '" onclick="wbOpenProblem(this.dataset.id)">继续做题</button>' +
        '<button type="button" class="tchip" onclick="wbOpenTab(this.dataset.tab)" data-tab="oj">打开题库</button></div></section>';
    } else {
      cont = '<section class="wb-card wb-continue" id="wb-continue"><div class="continue-copy">' +
        '<div class="continue-kicker">开始练习</div><div class="continue-title">还没有开始做题</div>' +
        '<div class="continue-note">建议从 2020 套一开始，或者随机挑一道没过的题热身。</div></div>' +
        '<div class="continue-actions"><button type="button" class="primary" data-id="' + esc(problems[0] ? problems[0].id : '') + '" onclick="wbOpenProblem(this.dataset.id)">打开第一题</button>' +
        '<button type="button" class="tchip" onclick="wbOpenTab(this.dataset.tab)" data-tab="oj">查看全部题库</button></div></section>';
    }

    // 三条学习路线
    const routes = plans.map(plan => {
      const done = doneCount(progress, plan);
      const t = totalOf(plan);
      const p = t ? Math.round(done / t * 100) : 0;
      return '<button type="button" class="wb-route' + (plan.id === activeId ? ' on' : '') + '" data-plan="' + esc(plan.id) + '" onclick="wbSelectPlan(this.dataset.plan)" aria-pressed="' + (plan.id === activeId) + '">' +
        '<span class="route-main"><span class="route-name">' + esc(plan.name) + '<span class="route-pill">' + t + (plan.id === 'review8' ? ' 周' : ' 天') + '</span></span>' +
        '<span class="route-desc">' + esc(plan.audience) + '</span></span>' +
        '<span class="route-progress"><b>' + done + ' / ' + t + '</b><span class="wb-bar' + (t && done >= t ? ' ok' : '') + '"><i style="width:' + p + '%"></i></span></span></button>';
    }).join('');
    const routeCard = '<section class="wb-card" id="wb-routes"><div class="wb-card-head"><h2>三条学习路线</h2>' +
      '<button type="button" class="wb-btn-arrow" onclick="wbOpenTab(this.dataset.tab)" data-tab="plan">完整计划 →</button></div>' +
      '<div class="wb-route-list">' + routes + '</div>' +
      '<div class="wb-muted" style="margin-top:10px">进度只保存在本机浏览器；换设备前到「统计 → 学习数据备份」导出。</div></section>';
    const acwCard = renderAcwCard(data.acw);

    // 模板快捷入口
    const tplChips = (data.templates || []).map((t, i) =>
      '<button type="button" class="wb-tpl-chip" data-index="' + i + '" onclick="wbOpenTemplate(this.dataset.index)" title="查看 ' + esc(t.name) + ' 模板">' + esc(t.name) + '</button>').join('');
    const tplCard = '<section class="wb-card" id="wb-tpl-quick"><div class="wb-card-head"><h2>13 个考点模板</h2>' +
      '<button type="button" class="wb-btn-arrow" onclick="wbOpenTab(this.dataset.tab)" data-tab="templates">进入模板库 →</button></div>' +
      '<div class="wb-tpl-chips">' + tplChips + '</div>' +
      '<div class="wb-muted" style="margin-top:10px">点一个模板可查看代码、复制，或去编辑器里直接插入。</div></section>';

    // 今日路线
    let today;
    if (!active) {
      today = '<section class="wb-card" id="wb-today"><div class="wb-card-head"><h2>今日路线</h2></div><div class="wb-empty-line">学习计划数据暂不可用。</div></section>';
    } else {
      const totalItems = totalOf(active);
      const done = doneCount(progress, active);
      const next = findNextDay(active, progress);
      const p = totalItems ? Math.round(done / totalItems * 100) : 0;
      if (next) {
        const focus = next.day.fields[0] ? next.day.fields[0].text : next.day.label;
        today = '<section class="wb-card" id="wb-today"><div class="wb-card-head"><h2>今日路线</h2>' +
          '<span class="np-pill">' + esc(active.name) + '</span></div>' +
          '<div class="wb-next-plan"><div class="np-top"><span class="np-code">' + esc(next.day.label) + '</span>' +
          '<span class="wb-muted">' + esc(next.stage.title) + '</span></div>' +
          '<div class="np-text">' + esc(focus) + '</div>' +
          '<div class="np-progress"><span>已完成 ' + done + ' / ' + totalItems + '</span><span class="wb-bar"><i style="width:' + p + '%"></i></span></div>' +
          '<div><button type="button" class="wb-btn-arrow" onclick="wbOpenTab(this.dataset.tab)" data-tab="plan">去计划页打卡这一项 →</button></div></div></section>';
      } else {
        today = '<section class="wb-card" id="wb-today"><div class="wb-card-head"><h2>今日路线</h2>' +
          '<span class="np-pill">' + esc(active.name) + '</span></div>' +
          '<div class="np-done" style="font-size:14px;font-weight:650">这条路线已全部打卡完成 ✓</div>' +
          '<div class="wb-muted" style="margin-top:6px">可以回到题库随机抽题保持手感，或换一条路线继续。</div>' +
          '<div style="margin-top:10px"><button type="button" class="wb-btn-arrow" onclick="wbOpenTab(this.dataset.tab)" data-tab="plan">查看完整计划 →</button></div></section>';
      }
    }

    // 最该补的考点
    const weak = weakTags(problems, status, 3);
    const weakHtml = weak.length ? weak.map(w => {
      const wp = Math.round(w.ac / w.total * 100);
      return '<button type="button" class="wb-weak" data-tag="' + esc(w.tag) + '" onclick="jumpToTag(this.dataset.tag)" title="去题库只看这个考点">' +
        '<span class="weak-name">' + esc(w.tag) + '</span><span class="weak-count">' + w.ac + ' / ' + w.total + '</span>' +
        '<span class="wb-bar"><i style="width:' + wp + '%"></i></span></button>';
    }).join('') : '<div class="wb-empty-line">' + (total ? '全部考点都已通过，保持手感就好。' : '题库加载后显示考点掌握度。') + '</div>';
    const weakCard = '<section class="wb-card" id="wb-weak"><div class="wb-card-head"><h2>最该补的考点</h2>' +
      '<button type="button" class="wb-btn-arrow" onclick="wbOpenTab(this.dataset.tab)" data-tab="skills">能力地图 →</button>' +
      '<button type="button" class="wb-btn-arrow" onclick="wbOpenTab(this.dataset.tab)" data-tab="stats">完整统计 →</button></div>' +
      '<div class="wb-weak-list">' + weakHtml + '</div></section>';

    // 错题
    const wrong = problems.filter(p => { const s = status[p.id]; return s && attemptsOf(s) > 0 && !isAc(s); }).slice(0, 3);
    const wrongHtml = wrong.length ? wrong.map(p => {
      const s = status[p.id];
      return '<button type="button" class="wb-wrong" data-id="' + esc(p.id) + '" onclick="wbOpenProblem(this.dataset.id)">' +
        '<span class="wrong-id">' + esc(p.id) + '</span><span class="wrong-title">' + esc(p.title) + '</span>' +
        '<span class="wrong-verdict">' + esc(s.verdict || '未过') + '</span></button>';
    }).join('') : '<div class="wb-empty-line">' + (total ? '暂无错题 —— 提交过的题都通过了，或者还没开始。' : '题库加载后显示。') + '</div>';
    const wrongCard = '<section class="wb-card" id="wb-wrong"><div class="wb-card-head"><h2>错题本</h2>' +
      '<button type="button" class="wb-btn-arrow" onclick="wbOpenTab(this.dataset.tab)" data-tab="wrong">全部错题 →</button></div>' +
      '<div class="wb-wrong-list">' + wrongHtml + '</div></section>';

    // 最近模考
    let mockHtml;
    if (mock) {
      mockHtml = '<div class="wb-mock-recent"><div class="mr-main"><div class="mr-title">' + esc(mock.set) + ' · 进行中</div>' +
        '<div class="mr-note">开始于 ' + esc(fmtTime(mock.start)) + '</div></div>' +
        '<button type="button" class="tchip" onclick="wbOpenTab(this.dataset.tab)" data-tab="mock">进入模考</button></div>';
    } else if (history.length) {
      const latest = history[history.length - 1];
      const rate = latest.total ? Math.round(latest.acCount / latest.total * 100) : 0;
      mockHtml = '<div class="wb-mock-recent"><div class="mr-main"><div class="mr-title">' + esc(latest.set) + '</div>' +
        '<div class="mr-note">' + esc(fmtTime(latest.end || latest.start)) + ' · 共 ' + history.length + ' 场记录</div></div>' +
        '<div class="mr-score" title="限时内通过 / 总题数">' + latest.acCount + ' / ' + latest.total + ' <span style="font-size:12px;font-weight:600;color:var(--sub)">' + rate + '%</span></div></div>' +
        '<div style="margin-top:8px"><button type="button" class="wb-btn-arrow" onclick="wbOpenTab(this.dataset.tab)" data-tab="mock">查看成绩单与趋势 →</button></div>';
    } else {
      mockHtml = '<div class="wb-empty-line">还没有模考记录。准备好后，用一整套真题限时检验自己。</div>' +
        '<div style="margin-top:6px"><button type="button" class="wb-btn-arrow" onclick="wbOpenTab(this.dataset.tab)" data-tab="mock">去安排一场模考 →</button></div>';
    }
    const mockCard = '<section class="wb-card" id="wb-mock-recent"><div class="wb-card-head"><h2>最近模考</h2>' +
      '<button type="button" class="wb-btn-arrow" onclick="wbOpenTab(this.dataset.tab)" data-tab="mock">模考中心 →</button></div>' + mockHtml + '</section>';

    // 今日任务：复习队列 + 到期模板 + 薄弱考点 + 下一步计划（由 OJCoach 纯函数生成）
    let dailyCard = '';
    const todayPlan = data.today || { tasks: [], hiddenReviewCount: 0, estimatedTotal: 0 };
    const tasks = Array.isArray(todayPlan.tasks) ? todayPlan.tasks : [];
    const streak = Number(data.streak) || 0;
    const kindMeta = { review: ['复习', 'review'], template: ['模板', 'template'], weak: ['薄弱', 'weak'], plan: ['计划', 'plan'] };
    const taskRows = tasks.map(item => {
      const meta = kindMeta[item.kind] || ['任务', 'other'];
      let attrs = '', click = '';
      if (item.action && item.action.type === 'problem') { attrs = ' data-id="' + esc(item.action.id) + '"'; click = 'wbOpenProblem(this.dataset.id)'; }
      else if (item.action && item.action.type === 'template') { attrs = ' data-name="' + esc(item.action.name) + '"'; click = 'wbOpenDrillCard(this.dataset.name)'; }
      else { click = "switchTab('plan')"; }
      return '<button type="button" class="wb-task-item kind-' + meta[1] + '"' + attrs + ' onclick="' + click + '" title="' + esc(item.title + ' · ' + item.reason) + '">' +
        '<span class="wb-task-kind">' + meta[0] + '</span>' +
        '<span class="wb-task-copy"><b>' + esc(item.title) + '</b><small>' + esc(item.reason) + '</small></span>' +
        '<span class="wb-task-min">' + (Number(item.estimateMin) || 0) + ' 分钟</span></button>';
    }).join('');
    const hiddenReview = Number(todayPlan.hiddenReviewCount) > 0
      ? '<div class="wb-muted" style="margin-top:8px">另有 ' + Number(todayPlan.hiddenReviewCount) + ' 道到期题目，<button type="button" class="wb-linkbtn" onclick="switchTab(\'wrong\')">去错题本查看 →</button></div>'
      : '';
    const taskSummary = tasks.length
      ? '<div class="wb-task-summary">按优先级生成 · 共 <b>' + tasks.length + '</b> 项 · 预计约 <b>' + Number(todayPlan.estimatedTotal) + '</b> 分钟</div>' +
        '<div class="wb-task-list">' + taskRows + '</div>' + hiddenReview
      : '<div class="wb-empty-line">今天没有到期任务 🎉 可以自由练习，或去错题本安排复习。</div>';
    dailyCard = '<section class="wb-card wb-daily-card" id="wb-daily-tasks"><div class="wb-card-head"><h2>今日任务</h2>' +
      (streak > 0 ? '<span class="np-pill">连续学习 ' + streak + ' 天</span>' : '<span class="np-pill">每日行动</span>') + '</div>' +
      taskSummary +
      '<div class="wb-muted" style="margin-top:8px">到期复习 → 到期模板 → 薄弱考点 → 计划下一步；按当下数据动态生成。</div>' +
      '<div style="margin-top:8px"><button type="button" class="wb-btn-arrow" onclick="switchTab(\'wrong\')">查看全部复习队列 →</button></div></section>';

    const focusCard = renderFocusCard(data.focus);
    return hero +
      '<div class="wb-home-grid wb-home-primary" id="wb-home-primary"><div class="wb-home-col">' + cont + focusCard + acwCard + '</div>' +
      '<div class="wb-home-col">' + dailyCard + '</div></div>' +
      '<details class="wb-home-more" id="wb-home-more"><summary><span class="wb-home-more-title">学习路线、模板与积累</span>' +
      '<span class="wb-home-more-sub">三条路线 · 13 个模板 · 今日路线 · 薄弱考点 · 错题 · 模考</span></summary>' +
      '<div class="wb-home-grid wb-home-more-grid"><div class="wb-home-col">' + routeCard + tplCard + today + '</div>' +
      '<div class="wb-home-col">' + weakCard + wrongCard + mockCard + '</div></div></details>';
  }

  // ── 学习计划页 ──
  function renderBlocks(blocks) {
    let html = '';
    let list = [];
    const flush = () => {
      if (list.length) { html += '<ul>' + list.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>'; list = []; }
    };
    for (const b of blocks) {
      if (b.type === 'li') { list.push(b.text); continue; }
      flush();
      if (b.type === 'table') {
        const rows = b.rows || [];
        html += '<div class="wb-table-scroll"><table class="wb-plan-table"><thead><tr>' +
          (rows[0] || []).map(c => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' +
          rows.slice(1).map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') +
          '</tbody></table></div>';
      } else if (b.type === 'p') {
        html += '<p>' + esc(b.text) + '</p>';
      } else if (b.type === 'h3') {
        html += '<h4>' + esc(b.text) + '</h4>';
      } else if (b.text) {
        html += '<p>' + esc(b.text) + '</p>';
      }
    }
    flush();
    return html;
  }

  function renderPlanBody(plan, progress, openSet) {
    const parsed = parsePlan(plan);
    const bucket = (progress && progress[plan.id]) || {};
    const open = openSet && typeof openSet.has === 'function' ? openSet : new Set();
    const days = parsed.stages.flatMap(s => s.days);
    let html = '';
    if (!parsed.stages.length) {
      html += '<div class="wb-plan-empty">这份计划暂时没有可打卡的任务。</div>';
    }
    for (const stage of parsed.stages) {
      const stageDone = stage.days.filter(d => bucket[d.code]).length;
      html += '<section class="wb-stage"><div class="wb-stage-head"><h3>' + esc(stage.title) + '</h3>' +
        '<span class="stage-count">已完成 ' + stageDone + ' / ' + stage.days.length + '</span></div><div class="wb-day-list">';
      for (const day of stage.days) {
        const done = !!bucket[day.code];
        const isWeek = day.code.startsWith('W');
        const focus = day.fields[0] ? day.fields[0].text : day.label;
        const body = day.fields.map(f => '<div class="wb-day-field"><div class="field-label">' + esc(f.label) + '</div>' +
          '<div class="field-text">' + esc(f.text) + '</div></div>').join('');
        html += '<details class="wb-day' + (done ? ' done' : '') + '" data-code="' + esc(day.code) + '"' + (open.has(day.code) ? ' open' : '') + '>' +
          '<summary><span class="day-code">' + esc(day.label) + '</span><span class="day-focus">' + esc(focus) + '</span>' +
          '<button type="button" class="plan-check" role="checkbox" aria-checked="' + done + '" aria-label="' + esc((done ? '取消打卡 ' : '标记完成 ') + day.label) + '" ' +
          'data-plan="' + esc(plan.id) + '" data-code="' + esc(day.code) + '" onclick="event.preventDefault();event.stopPropagation();wbTogglePlanItem(this.dataset.plan,this.dataset.code)">' + (done ? '✓' : '') + '</button></summary>' +
          '<div class="wb-day-body"><div class="wb-day-grid' + (isWeek ? ' week-grid' : '') + '">' + body + '</div></div></details>';
      }
      html += '</div></section>';
    }
    for (const ref of parsed.refs) {
      html += '<details class="wb-ref"><summary>' + esc(ref.title) + '<span class="ref-count">展开查看</span></summary>' +
        '<div class="wb-ref-body">' + renderBlocks(ref.blocks) + '</div></details>';
    }
    return { html, total: days.length };
  }

  function renderPlanSwitch(plans, progress, activeId) {
    return plans.map(plan => {
      const done = doneCount(progress, plan);
      const t = totalOf(plan);
      const p = t ? Math.round(done / t * 100) : 0;
      return '<button type="button" class="wb-plan-option' + (plan.id === activeId ? ' on' : '') + '" data-plan="' + esc(plan.id) + '" onclick="wbSelectPlan(this.dataset.plan)" aria-pressed="' + (plan.id === activeId) + '">' +
        '<span class="po-name">' + esc(plan.name) + '</span>' +
        '<span class="po-desc">' + esc(plan.audience) + '</span>' +
        '<span class="po-foot"><span class="wb-bar' + (t && done >= t ? ' ok' : '') + '"><i style="width:' + p + '%"></i></span><span class="po-count">' + done + ' / ' + t + '</span></span></button>';
    }).join('');
  }

  // ── 模板库页 ──
  function templateBody(t) {
    return (t.pre ? t.pre + '\n\n' : '') + t.code;
  }

  function renderTemplateLibrary(templates, manual, opts = {}) {
    const locked = !!opts.locked;
    const cards = templates.map((t, i) => {
      const idx = String(i + 1).padStart(2, '0');
      return '<details class="wb-tpl-card" data-index="' + i + '"><summary><span class="tpl-index">' + idx + '</span>' +
        '<span class="tpl-name">' + esc(t.name) + '</span><span class="tpl-hint">' + esc(t.hint || '') + '</span></summary>' +
        '<div class="wb-tpl-body"><pre tabindex="0" aria-label="' + esc(t.name) + ' 模板代码">' + esc(templateBody(t)) + '</pre>' +
        '<div class="wb-tpl-actions"><button type="button" class="tchip" data-index="' + i + '" onclick="wbCopyTemplate(this)">复制代码</button>' +
        '<button type="button" class="tchip" data-index="' + i + '" onclick="wbInsertTemplate(this)"' + (locked ? ' disabled title="模考期间模板已锁定"' : '') + '>去编辑器里插入 →</button></div></div></details>';
    }).join('');
    const cardsHtml = locked
      ? '<div class="wb-state" style="margin-bottom:14px"><b>模考进行中，模板已锁定</b>参考模板与速查在交卷或放弃模考后恢复。<br><button type="button" class="primary" onclick="wbOpenTab(this.dataset.tab)" data-tab="mock">查看模考</button></div>'
      : '<div class="wb-tpl-grid">' + cards + '</div>';
    const manualHtml = (manual && manual.cards || []).map(card =>
      '<section class="wb-card"><h2>' + esc(card.name) + '</h2><ul class="wb-checklist">' +
      card.items.map(it => '<li>' + esc(it) + '</li>').join('') + '</ul></section>').join('');
    return '<div class="wb-tpl-layout"><div>' + cardsHtml + '</div><aside class="wb-tpl-aside">' + manualHtml +
      '<section class="wb-card"><h2>使用建议</h2><ul class="wb-checklist">' +
      '<li>先自己默写，卡住了再展开对照；看懂后合上重写一遍。</li>' +
      '<li>做题时也可以在编辑器的「模板库」里一键插入，片段会按作用域放进 <code>main()</code> 或文件顶部。</li>' +
      '<li>模考进行中模板与速查会锁定，交卷或放弃后恢复。</li></ul></section></aside></div>';
  }

  // 模板脱稿默写：不展示答案，凭记忆写完后展开对照，自评「默写正确 / 再练一次」。
  function drillStateText(item, now = Date.now()) {
    if (!item || !item.attempts) return '还没练过';
    let text;
    if (item.streak >= 3) text = '已掌握 · 连续正确 ' + item.streak + ' 次';
    else if (item.streak > 0) text = '连续正确 ' + item.streak + ' 次（连续 3 次算掌握）';
    else if (item.lastResult === 'hard') text = '还需巩固（有点难）';
    else text = '再练一次（连续正确已清零）';
    if (Number.isFinite(item.due)) {
      try {
        const d = new Date(item.due);
        text += ' · 下次 ' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      } catch {}
    }
    return text;
  }
  function renderDrillLibrary(templates, drills) {
    const list = Array.isArray(templates) ? templates : [];
    const map = drills || {};
    let mastered = 0, tried = 0;
    for (const t of list) {
      const it = map[t.name];
      if (it && it.attempts > 0) tried++;
      if (it && it.streak >= 3) mastered++;
    }
    const cards = list.map((t, i) => {
      const idx = String(i + 1).padStart(2, '0');
      const it = map[t.name];
      const streak = it ? it.streak : 0;
      const isMastered = streak >= 3;
      return '<article class="wb-drill-card' + (isMastered ? ' mastered' : '') + '" data-drill-name="' + esc(t.name) + '">' +
        '<div class="wb-drill-head"><div class="wb-drill-title-wrap"><span class="tpl-index">' + idx + '</span><b class="wb-drill-title">' + esc(t.name) + '</b><span class="wb-drill-hint">' + esc(t.hint || '') + '</span></div>' +
        '<span class="wb-drill-badge' + (isMastered ? ' ok' : '') + '">' + (isMastered ? '已掌握' : '连续 ' + streak + ' / 3') + '</span></div>' +
        '<textarea class="wb-drill-input" rows="3" spellcheck="false" placeholder="先在这里（或纸上）凭记忆默写，再点下方按钮对照答案；不会自动判分。" aria-label="默写 ' + esc(t.name) + '"></textarea>' +
        '<div class="wb-drill-actions"><button type="button" class="tchip" data-drill-name="' + esc(t.name) + '" onclick="wbDrillReveal(this)" aria-expanded="false">对照答案</button></div>' +
        '<div class="wb-drill-answer" hidden><div class="wb-drill-answer-label">参考模板（对照后请诚实自评）</div><pre tabindex="0" aria-label="' + esc(t.name) + ' 参考答案">' + esc(templateBody(t)) + '</pre>' +
        '<div class="wb-drill-rate"><span class="wb-muted">这次记得怎么样？</span>' +
        [['again', '没记住'], ['hard', '有点难'], ['good', '记住了'], ['easy', '很简单']].map(([value, label]) =>
          '<button type="button" class="tchip wb-rate-' + value + '" data-drill-name="' + esc(t.name) + '" data-drill-result="' + value + '" onclick="wbDrillRate(this.dataset.drillName, this.dataset.drillResult)">' + label + '</button>'
        ).join('') + '</div></div>' +
        '<div class="wb-drill-state wb-muted">' + esc(drillStateText(it)) + (it && it.attempts ? ' · 已练 ' + it.attempts + ' 次' : '') + '</div></article>';
    }).join('');
    return '<div class="wb-drill-summary"><div><b>默写模式</b><span class="wb-muted">先遮住答案自己写，再展开对照，诚实四档自评（间隔重复）。连续 3 次「记住了 / 很简单」记为已掌握。</span></div><span class="np-pill" id="wb-drill-progress">已掌握 ' + mastered + ' / ' + list.length + ' · 练过 ' + tried + '</span></div>' +
      (list.length ? '<div class="wb-drill-grid">' + cards + '</div>' : '<div class="wb-empty-line">模板加载后开始默写。</div>');
  }

  const api = {
    PLAN_IDS, PROGRESS_KEY, ACTIVE_KEY, DEFAULT_PLAN,
    parsePlan, daysOf, totalOf, sanitizeProgress, readPlanProgress, togglePlanItem, clearPlanProgress,
    doneCount, activePlanId, setActivePlan, findNextDay, weakTags, renderFocusCard, renderHome,
    renderPlanBody, renderPlanSwitch, renderTemplateLibrary, renderDrillLibrary, drillStateText, templateBody, esc
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJWorkbench = api;
})();
