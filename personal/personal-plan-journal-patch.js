
  function normalizePersonalPlan(raw) {
    if (!raw || typeof raw !== 'object' || !raw.currentDay || !raw.total || !Array.isArray(raw.categories)) return null;
    const safeInt = (value, max) => Number.isInteger(value) ? Math.max(0, Math.min(max, value)) : 0;
    const current = raw.currentDay;
    const total = { done: safeInt(current.done, 599), total: safeInt(raw.total.total, 599), pct: Number.isFinite(raw.total.pct) ? Math.max(0, Math.min(100, Number(raw.total.pct))) : 0 };
    total.done = safeInt(raw.total.done, total.total);
    const categories = raw.categories.map(item => {
      if (!item || typeof item !== 'object') return null;
      const all = safeInt(item.total, 120);
      const done = Math.min(all, safeInt(item.done, all));
      return { key: typeof item.key === 'string' ? item.key.slice(0, 40) : '', label: typeof item.label === 'string' ? item.label.slice(0, 80) : '', done, total: all, pct: all ? Math.round(done / all * 100) : 0 };
    }).filter(item => item && item.key && item.label);
    const notes = Array.isArray(raw.notes) ? raw.notes.filter(item => item && Number.isInteger(item.day) && item.day >= 1 && item.day <= 60 && typeof item.text === 'string' && item.text.trim()).slice(-8).map(item => ({ day: item.day, text: item.text.slice(0, 600) })) : [];
    const outputs = Array.isArray(raw.outputs) ? raw.outputs.filter(item => item && Number.isInteger(item.day) && item.day >= 1 && item.day <= 60).slice(-14).map(item => ({ day: item.day, englishMinutes: safeInt(item.englishMinutes, 240), englishScore: safeInt(item.englishScore, 5), interviewMinutes: safeInt(item.interviewMinutes, 240), interviewScore: safeInt(item.interviewScore, 5), gap: typeof item.gap === 'string' ? item.gap.slice(0, 600) : '' })) : [];
    const rawReview = raw.reviewSummary && typeof raw.reviewSummary === 'object' ? raw.reviewSummary : {};
    const reviewSummary = { due: safeInt(rawReview.due, 599), active: safeInt(rawReview.active, 599), completed: safeInt(rawReview.completed, 599), slotsDone: safeInt(rawReview.slotsDone, 2396), totalSlots: safeInt(rawReview.totalSlots, 2396) };
    const rawCatchUp = raw.catchUp && typeof raw.catchUp === 'object' ? raw.catchUp : null;
    const catchUp = rawCatchUp ? { dateKey: typeof rawCatchUp.dateKey === 'string' ? rawCatchUp.dateKey : '', capacityMin: safeInt(rawCatchUp.capacityMin, 720), spentMin: safeInt(rawCatchUp.spentMin, 720), remainingMin: safeInt(rawCatchUp.remainingMin, 720), overflowCount: safeInt(rawCatchUp.overflowCount, 599), queuedCount: safeInt(rawCatchUp.queuedCount, 599) } : null;
    return {
      version: 1, persisted: raw.persisted !== false, startDate: typeof raw.startDate === 'string' ? raw.startDate : '', selectedDay: safeInt(raw.selectedDay, 60),
      currentDay: { day: safeInt(current.day, 60), phase: typeof current.phase === 'string' ? current.phase.slice(0, 80) : '', theme: typeof current.theme === 'string' ? current.theme.slice(0, 120) : '', done: safeInt(current.done, 10), total: safeInt(current.total, 10), pct: Number.isFinite(current.pct) ? Math.max(0, Math.min(100, Number(current.pct))) : 0 },
      total, categories, notes, outputs, reviewSummary, catchUp, notesTruncated: !!raw.notesTruncated, examDate: typeof raw.examDate === 'string' ? raw.examDate : '', loadMode: ['minimum', 'standard', 'intensive'].includes(raw.loadMode) ? raw.loadMode : 'standard', dailyCapacityMin: safeInt(raw.dailyCapacityMin, 720), reviewDue: safeInt(raw.reviewDue, 599)
    };
  }
  function personalPlanLines(personal, compact) {
    const c = personal.currentDay, t = personal.total;
    const lines = ['## 个人 60 天复试计划', '', '- 当前 Day：**Day ' + c.day + '** · ' + c.phase + ' · ' + c.theme + '。', '- 今日任务：**' + c.done + ' / ' + c.total + '**（' + c.pct + '%）；总完成：**' + t.done + ' / ' + t.total + '**（' + t.pct + '%）。', '- 分类进度：' + personal.categories.map(item => item.label + ' ' + item.done + '/' + item.total + '（' + item.pct + '%）').join('；') + '。'];
    if (personal.examDate) lines.push('- 考试日期：**' + personal.examDate + '**。');
    if (personal.reviewDue) lines.push('- 个人计划到期复习：**' + personal.reviewDue + '** 项。');
    if (personal.reviewSummary.active || personal.reviewSummary.completed) lines.push('- 个人复习槽位：已完成 **' + personal.reviewSummary.slotsDone + ' / ' + personal.reviewSummary.totalSlots + '**，进行中 ' + personal.reviewSummary.active + ' 项，已完成 ' + personal.reviewSummary.completed + ' 项。');
    if (personal.catchUp && (personal.catchUp.queuedCount || personal.catchUp.overflowCount)) lines.push('- 今日补做容量：已安排 **' + personal.catchUp.spentMin + ' / ' + personal.catchUp.capacityMin + '** 分钟，剩余 ' + personal.catchUp.remainingMin + ' 分钟，溢出 ' + personal.catchUp.overflowCount + ' 项。');
    if (personal.notes.length) {
      lines.push('', '### 最近个人计划日复盘', '');
      for (const note of personal.notes.slice(compact ? -3 : -8)) lines.push('- Day ' + note.day + '：' + mdCell(note.text));
      if (personal.notesTruncated) lines.push('- 复盘内容已按导出上限截断。');
    }
    if (personal.outputs.length) {
      lines.push('', '### 面试与英语产物', '');
      for (const item of personal.outputs.slice(compact ? -3 : -8)) {
        const parts = ['Day ' + item.day, '英语 ' + item.englishMinutes + ' 分钟 / 完成度 ' + item.englishScore + '/5', '面试 ' + item.interviewMinutes + ' 分钟 / 完成度 ' + item.interviewScore + '/5'];
        if (item.gap) parts.push('缺口：' + mdCell(item.gap));
        lines.push('- ' + parts.join(' · '));
      }
    }
    if (!personal.persisted) lines.push('- 当前没有读取到个人计划持久化数据，以上为默认计划状态。');
    return lines;
  }
  function personalPlanCard(personal) {
    if (!personal) return '';
    const c = personal.currentDay, t = personal.total;
    return '<section class="wb-card wb-personal-report-card"><div class="wb-card-head"><h2>个人 60 天复试计划</h2><span class="np-pill">Day ' + c.day + '</span></div>' +
      '<p class="wb-muted">当前主题：' + esc(c.theme) + ' · ' + esc(c.phase) + '</p>' +
      '<div class="wb-report-personal-stats"><b>' + c.done + ' / ' + c.total + '<small>今日任务</small></b><b>' + t.done + ' / ' + t.total + '<small>总完成</small></b><b>' + t.pct + '%<small>完成率</small></b></div>' +
      '<div class="wb-muted">' + personal.categories.map(item => esc(item.label) + ' ' + item.done + '/' + item.total).join(' · ') + '</div></section>';
  }
