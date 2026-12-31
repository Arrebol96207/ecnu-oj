(() => {
  'use strict';

  const STORAGE_KEY = 'ecnu-reexam-60-day-plan-v1';
  const PLAN_SUMMARY = __PERSONAL_SUMMARY__;
  const TOTAL_TASKS = PLAN_SUMMARY.reduce((sum, day) => sum + day.total, 0);
  let mode = 'personal';
  let savedScroll = 0;
  let pendingToday = false;
  window.wbPlanMode = mode;

  const esc = value => OJWorkbench.esc(value);

  function localDateKey(date = new Date()) {
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  }

  function readPersonalState() {
    try {
      const storage = wbSafeStorage('local');
      if (!storage) return null;
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const value = JSON.parse(raw);
      return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    } catch { return null; }
  }

  function personalSnapshot() {
    const saved = readPersonalState() || {};
    const startDate = typeof saved.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.startDate) ? saved.startDate : localDateKey();
    let day = 1;
    try {
      const start = new Date(startDate + 'T00:00:00');
      const today = new Date(localDateKey() + 'T00:00:00');
      const diff = Math.floor((today - start) / 86400000) + 1;
      if (Number.isFinite(diff)) day = Math.max(1, Math.min(PLAN_SUMMARY.length, diff));
    } catch {}
    const current = PLAN_SUMMARY.find(item => item.day === day) || PLAN_SUMMARY[0];
    const doneEntries = saved.done && typeof saved.done === 'object' && !Array.isArray(saved.done)
      ? Object.entries(saved.done).filter(([key, value]) => value === true && /^d\d{1,2}-(?:machine|acwing|interview|english|review)-\d{1,2}$/.test(key))
      : [];
    const todayPrefix = 'd' + day + '-';
    const todayDone = doneEntries.filter(([key]) => key.startsWith(todayPrefix)).length;
    const todayTotal = current?.total || 0;
    const done = doneEntries.length;
    const total = TOTAL_TASKS;
    return {
      day, theme: current?.theme || '', phase: current?.phase || '', startDate,
      done: Math.min(done, total), total, pct: total ? Math.round(Math.min(done, total) / total * 1000) / 10 : 0,
      todayDone: Math.min(todayDone, todayTotal), todayTotal, todayPct: todayTotal ? Math.round(Math.min(todayDone, todayTotal) / todayTotal * 100) : 0
    };
  }

  function modeBarHtml() {
    const personal = mode === 'personal';
    return '<div class="pp-modebar" role="group" aria-label="学习计划视图">' +
      '<button type="button" class="pp-mode-btn' + (personal ? ' on' : '') + '" aria-pressed="' + personal + '" onclick="wbSetPlanMode(\'personal\')">我的 60 天复试计划</button>' +
      '<button type="button" class="pp-mode-btn' + (!personal ? ' on' : '') + '" aria-pressed="' + !personal + '" onclick="wbSetPlanMode(\'legacy\')">旧版机考复习路线（8 周 / 56 天 / 28 天）</button>' +
      (personal ? '<span class="pp-mode-note">个人计划进度随「学习数据备份」和自动快照保存</span>' : '') +
      '</div>';
  }

  function renderPersonalPlan(box) {
    delete box.dataset.loading;
    box.innerHTML = modeBarHtml() +
      '<div class="pp-frame-wrap"><iframe id="wb-personal-plan-frame" class="pp-frame" src="/personal-plan" title="我的 60 天复试学习计划" loading="eager"></iframe></div>' +
      '<p class="wb-muted pp-frame-hint">计划区内部滚动；底部可进入英语口语、综合考察、专业清单、学习范围和面试口令资料区。</p>';
    bindPersonalFrame(box.querySelector('#wb-personal-plan-frame'));
  }

  function bindPersonalFrame(frame) {
    if (!frame) return;
    frame.addEventListener('load', () => {
      try {
        const win = frame.contentWindow;
        const doc = win.document;
        if (pendingToday) {
          pendingToday = false;
          const todayButton = doc.querySelector('[data-action="today"]');
          if (todayButton) todayButton.click();
        } else if (savedScroll > 0) {
          win.scrollTo({ top: savedScroll, left: 0, behavior: 'instant' });
        }
        win.addEventListener('scroll', () => { savedScroll = win.scrollY; }, { passive: true });
      } catch {}
    });
  }

  function renderHomeCard() {
    const box = document.getElementById('homebox');
    if (!box) return;
    const anchor = box.querySelector('#wb-home-focus') || box.querySelector('#wb-home-head');
    if (!anchor || !PLAN_SUMMARY.length) return;
    const snap = personalSnapshot();
    const old = document.getElementById('wb-personal-plan-card');
    if (old) old.remove();
    const html = '<section class="wb-card pp-home-card" id="wb-personal-plan-card">' +
      '<div class="pp-home-head"><div><span class="pp-home-eyebrow">我的个人计划 · 60 天</span>' +
      '<h2>Day ' + snap.day + ' · ' + esc(snap.theme) + '</h2></div>' +
      '<span class="np-pill">' + esc(snap.phase) + '</span></div>' +
      '<div class="pp-home-meta">今日任务 <b>' + snap.todayDone + '</b> / ' + snap.todayTotal + ' 项 · 总完成 <b>' + snap.done + '</b> / ' + snap.total + ' 项（' + snap.pct + '%）· 开始日期 ' + esc(snap.startDate) + '</div>' +
      '<div class="wb-bar pp-home-bar" title="今日任务完成度 ' + snap.todayPct + '%"><i style="width:' + snap.todayPct + '%"></i></div>' +
      '<div class="pp-home-actions"><button type="button" class="pp-home-primary" onclick="wbOpenPersonalPlan()">打开今日计划 →</button>' +
      '<span class="wb-muted">机考主训练 · AcWing / CF · 面试 · 英语 · 复盘，并附完整口语、综合、专业资料区</span></div></section>';
    anchor.insertAdjacentHTML('afterend', html);
  }

  function markLegacyHomeRoute() {
    const card = document.querySelector('#wb-routes');
    if (!card) return;
    const title = card.querySelector('.wb-card-head h2');
    if (title) title.textContent = '原机考复习路线（旧版）';
    const button = card.querySelector('.wb-card-head .wb-btn-arrow');
    if (button) {
      button.textContent = '查看旧版路线 →';
      button.removeAttribute('data-tab');
      button.setAttribute('onclick', 'wbOpenPlanLegacy()');
    }
  }

  window.wbSetPlanMode = function(next) {
    mode = next === 'legacy' ? 'legacy' : 'personal';
    window.wbPlanMode = mode;
    if (problemNavigation.tab === 'plan') wbRenderPlan();
    else switchTab('plan');
    requestAnimationFrame(() => {
      const active = document.querySelector('#planbox .pp-mode-btn.on');
      if (active) { try { active.focus({ preventScroll: true }); } catch {} }
    });
  };

  window.wbOpenPersonalPlan = function() {
    mode = 'personal';
    window.wbPlanMode = mode;
    savedScroll = 0;
    pendingToday = true;
    if (problemNavigation.tab === 'plan') wbRenderPlan();
    else switchTab('plan');
  };

  window.wbOpenPlanLegacy = function() {
    mode = 'legacy';
    window.wbPlanMode = mode;
    if (problemNavigation.tab === 'plan') wbRenderPlan();
    else switchTab('plan');
  };

  const legacyRenderPlan = window.wbRenderPlan;
  window.wbRenderPlan = function() {
    const box = document.getElementById('planbox');
    if (!box || problemNavigation.tab !== 'plan') return;
    if (mode === 'personal') {
      renderPersonalPlan(box);
      return;
    }
    legacyRenderPlan.apply(this, arguments);
    const current = document.getElementById('planbox');
    if (current && !current.querySelector(':scope > .pp-modebar')) {
      current.insertAdjacentHTML('afterbegin', modeBarHtml());
    }
  };

  const legacyRenderHome = window.wbRenderHome;
  window.wbRenderHome = function() {
    legacyRenderHome.apply(this, arguments);
    try { renderHomeCard(); markLegacyHomeRoute(); } catch {}
  };

  const legacySelectPlan = window.wbSelectPlan;
  window.wbSelectPlan = function() {
    mode = 'legacy';
    window.wbPlanMode = mode;
    return legacySelectPlan.apply(this, arguments);
  };

  const legacyOpenPlanDay = window.wbOpenPlanDay;
  window.wbOpenPlanDay = function() {
    mode = 'legacy';
    window.wbPlanMode = mode;
    return legacyOpenPlanDay.apply(this, arguments);
  };

})();
