(async caseFixture => {
  const checks = [];
  const uncaught = [];
  // headless Chrome 里 confirm()/alert() 会永久阻塞：页面等你点确定，而没人能点。
  // 涉及 confirm 的路径（回填覆盖、放弃模考、清空标记…）必须先桩掉，否则整个套件挂死。
  const dialogs = [];
  window.confirm = function(msg){ dialogs.push('confirm:' + String(msg).slice(0, 30)); return true; };
  window.alert = function(msg){ dialogs.push('alert:' + String(msg).slice(0, 30)); };
  window.addEventListener('error', e => uncaught.push('error: ' + (e.message || '')));
  window.addEventListener('unhandledrejection', e => uncaught.push('rejection: ' + ((e.reason && e.reason.message) || e.reason)));
  async function waitUntil(done, limit = 5000){
    const until = performance.now() + limit;
    while (!done()) {
      if (performance.now() >= until) return false;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    return true;
  }
  // 按钮和事件处理器发起的异步刷新，等对应容器换成这次渲染的内容。
  async function waitForRender(action, ...boxes){
    const previous = boxes.map(box => box.firstChild);
    await action();
    return waitUntil(() => boxes.every((box, i) => box.firstChild !== previous[i]));
  }
  const listBox = document.getElementById('setlist');
  const historyBox = document.getElementById('histbox');
  const sbox = document.getElementById('statsbox');
  const linksBox = document.getElementById('linksbox');
  const ck = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: detail === undefined ? '' : String(detail) });
  const rows = () => document.querySelectorAll('#setlist tr.prow').length;
  const NL = String.fromCharCode(10);
  const savedEditText = key => editStore.read(key).current.text;
  const setStorage = (key, value) => value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value);
  function setEditFixture(key, value){
    for (const name of OJEditVersions.storageKeys(localStorage)){
      if (OJEditVersions.versionBase(name) === key) localStorage.removeItem(name);
    }
    setStorage(key, value);
  }

  // ① 列表渲染
  switchTab('oj');
  ck('列表渲染', rows() === 35 && document.querySelectorAll('#setlist tr.setrow').length === 7,
     rows() + ' 行 / ' + document.querySelectorAll('#setlist tr.setrow').length + ' 组');
  const head = Array.from(document.querySelectorAll('#setlist thead th')).map(t => t.textContent).join('|');
  ck('表头列', head === '状态|题号|题目|难度|标签|提交', head);

  // ② 难度筛选
  const dc = {};
  for (const d of ['all', 'easy', 'medium', 'hard']) { setDiffFilter(d); dc[d] = rows(); }
  ck('难度筛选', dc.all === 35 && dc.easy === 16 && dc.medium === 16 && dc.hard === 3, JSON.stringify(dc));
  setDiffFilter('all');

  // ③ 状态筛选 / 搜索
  const passedIds = PROBS.filter(p => STATUS[p.id]?.ever_ac || STATUS[p.id]?.verdict === 'AC').map(p => p.id).sort();
  setStatusFilter('ac');
  const acRows = [...listBox.querySelectorAll('.prow')].map(row => row.dataset.id).sort();
  setStatusFilter('all');
  ck('状态筛选', JSON.stringify(acRows) === JSON.stringify(passedIds), '已过 ' + acRows.length + ' 行，服务端 ' + passedIds.length + ' 题');
  const sb = document.getElementById('searchbox'); sb.value = '骑车'; sb.dispatchEvent(new Event('input'));
  const sRows = rows(); sb.value = ''; sb.dispatchEvent(new Event('input'));
  ck('搜索', sRows === 1, '「骑车」→ ' + sRows + ' 行');

  // ④ 点行进题 + 左栏页签
  await waitForRender(() => listBox.querySelector('tr.prow').click(), historyBox);
  ck('点行进题', !document.getElementById('solvepage').classList.contains('hidden') && (document.getElementById('bartitle').textContent || '').indexOf('·') > 0,
     (document.getElementById('bartitle').textContent || '').slice(0, 24));
  const lt = {};
  for (const t of ['ref', 'note', 'hist', 'stmt']) { switchLeftTab(t); lt[t] = !document.getElementById('ltab-' + t).classList.contains('hidden'); }
  ck('左栏四页签', lt.ref && lt.note && lt.hist && lt.stmt, JSON.stringify(lt));

  // ⑤ 笔记：写入 → 换题为空 → 换回恢复 → 角标
  const ID1 = problemNavigation.problemId;
  switchLeftTab('note');
  const pn = document.getElementById('pnote');
  setEditFixture('note-' + ID1, null);
  pn.value = 'verify-ui 写入的笔记';
  pn.dispatchEvent(new Event('input'));
  await waitUntil(() => savedEditText('note-' + ID1) === pn.value);
  const savedOk = savedEditText('note-' + ID1) === 'verify-ui 写入的笔记';
  const badge1 = document.getElementById('ltab-note-btn').textContent.indexOf('✓') >= 0;
  backToList();
  const other = Array.from(document.querySelectorAll('#setlist tr.prow')).find(r => r.children[1].textContent.trim() !== ID1);
  await waitForRender(() => other.click(), historyBox);
  const otherEmpty = document.getElementById('pnote').value === '';
  backToList();
  await openProblem(ID1);
  const restored = document.getElementById('pnote').value === 'verify-ui 写入的笔记';
  ck('笔记', savedOk && badge1 && otherEmpty && restored, '存' + savedOk + ' 角标' + badge1 + ' 隔离' + otherEmpty + ' 恢复' + restored);
  setEditFixture('note-' + ID1, null); updateNoteTabBadge('');

  // ⑥ 补弱项来自最弱考点。全部通过的题库也验证空候选和临时未做两种状态。
  const firstStatus = STATUS[ID1];
  const allSolved = PROBS.every(problem => statusOf(problem.id) === 'ac');
  let completeHint = true;
  if (allSolved){
    backToList();
    const previous = dialogs.length;
    await pickWeakest();
    completeHint = dialogs.length > previous && /全部通过/.test(dialogs.at(-1)) && !problemNavigation.problemId;
    delete STATUS[ID1];
  }
  const stat = {};
  for (const p of PROBS) for (const t of (p.tags || [])) { const s = stat[t] = stat[t] || { tag: t, ac: 0, total: 0 }; s.total++; if (statusOf(p.id) === 'ac') s.ac++; }
  const pending = Object.values(stat).filter(s => s.ac < s.total).sort((a, b) => (a.ac / a.total) - (b.ac / b.total) || (b.total - a.total));
  backToList(); await pickWeakest();
  const picked = PROBS.find(p => p.id === problemNavigation.problemId);
  const fromWeakest = picked && (picked.tags || []).indexOf(pending[0].tag) >= 0;
  const barHint = (document.getElementById('bartitle').textContent || '').indexOf('补弱项') >= 0;
  if (allSolved) STATUS[ID1] = firstStatus;
  ck('补弱项', completeHint && fromWeakest && barHint, '最弱=' + pending[0].tag + ' 命中=' + fromWeakest + ' 提示=' + barHint);

  // ⑦ 统计页考点跳转
  await waitForRender(() => switchTab('stats'), sbox);
  const chips = Array.from(document.querySelectorAll('#statsbox .tstat'));
  const target = chips.find(c => /0\//.test(c.textContent)) || chips[0];
  const wantTag = target ? target.dataset.tag : null;
  if (target) target.click();
  const chipOn = Array.from(document.querySelectorAll('#tagchips .tchip.on')).map(b => b.dataset.tag);
  const allMatch = Array.from(document.querySelectorAll('#setlist tr.prow')).every(r => r.children[4].textContent.indexOf(wantTag) >= 0);
  ck('统计考点跳转', problemNavigation.tab === 'oj' && chipOn.indexOf(wantTag) >= 0 && allMatch && rows() > 0,
     wantTag + ' → ' + rows() + ' 行');
  tagFilter.clear(); renderSidebar(); syncTagChips();

  // ⑧ 计划勾选
  await waitForRender(() => switchTab('links'), linksBox);
  const before = linksBox.querySelector('.lprog')?.textContent.trim();
  const tick = linksBox.querySelector('.ltick');
  tick?.click();
  const after = linksBox.querySelector('.lprog')?.textContent.trim();
  ck('计划勾选', !!tick && !!after && before !== after && !!linksBox.querySelector('.lwrap.done'), before + ' → ' + after);
  if (before !== after) tick?.click();

  // ⑨ 防连点（桩掉 fetch 数 POST 次数）
  // 注意：不能靠 btn.click() 来测——disabled 的按钮根本不会触发 click，那样测的是
  // 「浏览器禁用按钮」而不是我们的守卫。键盘 Alt+S / Ctrl+Enter 是直接调 submitCode()，
  // 必须用同样方式连按，才真的压到 if (btn.disabled) return。
  switchTab('oj'); await openProblem('2020a1');
  const realFetch = window.fetch;
  let posts = 0;
  let finishSubmit;
  const pendingSubmit = new Promise(resolve => { finishSubmit = resolve; });
  window.fetch = function (u, o) {
    if (o && o.method === 'POST' && String(u).indexOf('/api/submit/') === 0) {
      posts++;
      return pendingSubmit.then(() => Response.json({ verdict: 'AC', cases: [], ok: true }));
    }
    return realFetch.apply(this, arguments);
  };
  await waitForRender(async () => {
    const attempts = Array.from({ length: 5 }, () => submitCode());
    finishSubmit();
    await Promise.all(attempts);
  }, listBox, historyBox);
  ck('防连点', posts === 1, '直连 submitCode 5 次 → ' + posts + ' 次请求');
  window.fetch = realFetch;

  // ⑩ 草稿：写代码 → 换题 → 切回，草稿要恢复（lsGet('draft-') 一旦失效这里就会红）
  backToList(); await openProblem('2020b1');
  const codeTa = document.getElementById('code');
  setEditFixture('draft-2020b1', null);
  codeTa.value = '// verify-ui 草稿标记'; codeTa.dispatchEvent(new Event('input'));
  backToList(); await openProblem('2020b2');
  backToList(); await openProblem('2020b1');
  const draftBack = (document.getElementById('code').value || '').indexOf('verify-ui 草稿标记') >= 0;
  ck('草稿恢复', draftBack, draftBack ? 'ok' : '切回后草稿丢了');
  setEditFixture('draft-2020b1', null);

  // ⑪ 断线横幅
  window.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
  await waitForRender(() => switchTab('stats'), sbox);
  const bar = document.getElementById('netbar');
  ck('断线横幅', !!bar && !!bar.querySelector('button'), bar ? bar.innerText.replace(/\n/g, ' ').slice(0, 30) : '(无)');
  window.fetch = realFetch;
  try { await apiGet('/api/problems'); } catch {}

  ck('恢复后收横幅', !document.getElementById('netbar'), '');

  // ⑫ 回填：点提交记录里的「回填」应把那次存档代码装回编辑器（会弹 confirm，已全局桩掉）
  await openProblem('2020a1');
  switchLeftTab('hist');
  const hbox = document.getElementById('histbox');
  const fixedSource = 'int main(){return 709;}';
  const storedHistory = HIST;
  HIST = [{submission_id:'verify-restore-entry',has_code:true,time:Date.now(),verdict:'WA'},...HIST];
  renderProblemHistory('2020a1');
  window.fetch = (url,init) => url === '/api/history/2020a1?submission_id=verify-restore-entry'
    ? Promise.resolve(Response.json({...HIST[0],code:fixedSource})) : realFetch(url,init);
  const hLinks = Array.prototype.slice.call(hbox.querySelectorAll('a,button')).filter(e => /回填/.test(e.textContent));
  let bfOk = false, bfDetail = '没有可回填的记录';
  if (hLinks.length) {
    const codeTa2 = document.getElementById('code');
    codeTa2.value = '// verify-ui 脏内容'; codeTa2.dispatchEvent(new Event('input'));
    hLinks[0].click();
    await waitUntil(() => /已回填/.test(document.getElementById('submitprog').textContent));
    const replaced = codeTa2.value === fixedSource;
    // 提示改到「提交按钮旁边的状态位」了：#submitprog 而非判题面板。
    // 因为从「看错误」面板里点回填时，判题面板正是用户正在读的错误信息，不能被冲掉。
    const noted = (document.getElementById('submitprog').textContent || '').indexOf('已回填') >= 0;
    const notClobbered = (document.getElementById('verdictbox').innerText || '').indexOf('已回填') < 0;
    bfOk = replaced && noted && notClobbered;
    bfDetail = '链接' + hLinks.length + ' 替换' + replaced + ' 提示在状态位' + noted + ' 未冲掉判题面板' + notClobbered;
  }
  window.fetch = realFetch;
  HIST = storedHistory;
  renderProblemHistory('2020a1');
  ck('回填历史代码', bfOk, bfDetail);
  // ⑫ 继续上次：打开过题目后，列表页顶部应出现可点的「继续上次」，换题会更新
  localStorage.removeItem('lastProblem');
  backToList(); renderResumeBar();
  const noneBefore = (document.getElementById('resumebar').innerText || '').trim() === '';
  await openProblem('2025-6');
  const savedLast = localStorage.getItem('lastProblem') === '2025-6';
  backToList();
  const rbox = document.getElementById('resumebar');
  const rbtn = rbox.querySelector('button');
  const shown = !!(rbtn && rbtn.textContent.indexOf('2025-6') >= 0);
  let resumed = false;
  if (rbtn) {
    const rendered = await waitForRender(() => rbtn.click(), historyBox);
    resumed = rendered && problemNavigation.problemId === '2025-6';
  }
  ck('继续上次', noneBefore && savedLast && shown && resumed,
     '未做题时不显示' + noneBefore + ' 记录' + savedLast + ' 显示' + shown + ' 点击恢复' + resumed);
  localStorage.removeItem('lastProblem');
  // ⑫ 异常输出不撑破布局：程序可能打一整行几十万字符（WA 时差异框要能自己滚/折行）。
  //   构造一个「单行 900 字符」的 got，走真实渲染路径，检查不产生横向溢出。
  const longLine = new Array(901).join('A');
  renderVerdict({ verdict: 'WA', cases: [{ name: 'longline', status: 'WA', time_ms: 1, sample: false,
                  input: '1', expected: '1', got: longLine }], compile_ms: 1, run_ms: 1 });

  const vbLong = document.getElementById('verdictbox');
  const longPres = Array.from(vbLong.querySelectorAll('pre'));
  const preScrollable = longPres.length > 0 && longPres.every(p => {
    const cs = getComputedStyle(p);
    return cs.overflowX === 'auto' || cs.overflowX === 'scroll' || cs.whiteSpace.indexOf('pre-wrap') >= 0;
  });
  const noPageOverflow = document.documentElement.scrollWidth <= window.innerWidth + 2;
  ck('异常输出不撑破布局', preScrollable && noPageOverflow,
     '差异框可滚/折行' + preScrollable + ' 页面无横向溢出' + noPageOverflow);
  // ⑫ 记录没存下要看得见：服务端写失败时响应带 saved=false，前端必须顶在判题面板最上面提醒。
  //   用桩返回 saved:false，再对照一次 saved:true（不能无脑总提示）。
  const savedFetch6 = window.fetch;
  const stubSubmit = (savedVal) => {
    window.fetch = function (u) {
      if (String(u).indexOf('/api/submit/') === 0) {
        return Promise.resolve(new Response(JSON.stringify({ verdict: 'AC', saved: savedVal,
          cases: [{ name: 'p1', status: 'AC', time_ms: 1, sample: false }] }),
          { status: 200, headers: { 'content-type': 'application/json' } }));
      }
      return savedFetch6.apply(this, arguments);
    };
  };
  switchTab('oj'); await openProblem('2020a1');
  stubSubmit(false);
  await waitForRender(submitCode, listBox);
  const vbSave = document.getElementById('verdictbox');
  const saveWarn = /没能存进记录/.test(vbSave.innerText);
  const warnAtTop = vbSave.innerText.trim().indexOf('没能存进记录') < vbSave.innerText.indexOf('AC');
  stubSubmit(true);
  await waitForRender(submitCode, listBox, historyBox);
  const noWarnWhenSaved = !/没能存进记录/.test(vbSave.innerText);
  window.fetch = savedFetch6;
  ck('记录没存下要提示', saveWarn && warnAtTop && noWarnWhenSaved,
     '写失败有提示' + saveWarn + ' 排在结果前' + warnAtTop + ' 写成功不误报' + noWarnWhenSaved);
  // ⑫ 跨标签同步：另一个标签页开考/结束，本页要立刻上锁（否则 B 页能把题解一直开着，
  //   等于绕过考场纪律）。用合成的 storage 事件模拟另一个标签页的写入。
  // 必须先切回题库页：renderMockBanner 只在 problemNavigation.tab==='oj' 时渲染（上一条检查把标签页留在了「链接」页）
  switchTab('oj');
  await openProblem('2020a1');
  switchLeftTab('ref');
  const xtRd = document.getElementById('refdetails');
  if (xtRd) await waitForRender(() => { xtRd.open = true; }, xtRd);
  const xtMockVal = JSON.stringify({ set: '2020-套一', start: Date.now(), durMs: 3600000 });
  localStorage.setItem('mock', xtMockVal);
  await waitForRender(() => window.dispatchEvent(new StorageEvent('storage', { key: 'mock', newValue: xtMockVal })), listBox);
  const xtLocked = document.getElementById('ltab-ref-btn').classList.contains('locked');
  const xtCollapsed = !document.getElementById('refdetails') || !document.getElementById('refdetails').open;
  const xtTab = !document.getElementById('ltab-ref').classList.contains('hidden');   // 应切回题目描述
  const xtBanner = !!document.querySelector('.mockbanner');
  localStorage.removeItem('mock');
  await waitForRender(() => window.dispatchEvent(new StorageEvent('storage', { key: 'mock', newValue: null })), listBox, document.getElementById('refbox'));
  const xtUnlocked = !document.getElementById('ltab-ref-btn').classList.contains('locked');
  const xtBadge = document.getElementById('mockBadge').style.display === 'none';
  switchLeftTab('stmt');
  ck('跨标签同步', xtLocked && xtCollapsed && !xtTab && xtBanner && xtUnlocked && xtBadge,
     '开考后上锁' + xtLocked + ' 收起题解' + xtCollapsed + ' 切回题面' + !xtTab + ' 横幅' + xtBanner
     + ' 结束后解锁' + xtUnlocked + ' 徽标隐藏' + xtBadge);
  // ⑫ 提交记录损坏要看得见：不能静默当成「这题没提交过」。用桩造一个坏 id。
  const savedBrokenSubs = BROKEN_SUBS.slice();
  renderBrokenNotice([], ['zzprobe']);
  const bnEl = document.getElementById('brokennote');
  const bnShown = /提交记录文件损坏/.test(bnEl.innerText) && /zzprobe/.test(bnEl.innerText);
  // 该题的历史页签也要提示（历史为空时最容易被误读成「没提交过」）
  const hbProbe = histBoxHtml([], 'zzprobe');
  const histWarn = /提交记录文件损坏/.test(hbProbe.replace(/<[^>]*>/g, ''));
  // 正常题目不该出现这个提示
  const normalNoWarn = histBoxHtml([]).indexOf('提交记录文件损坏') < 0;
  BROKEN_SUBS = savedBrokenSubs; renderBrokenNotice([], savedBrokenSubs);
  ck('坏提交记录可见', bnShown && histWarn && normalNoWarn,
     '提示' + bnShown + ' 历史页提示' + histWarn + ' 正常题不误报' + normalNoWarn);
  // ⑫ 配色与主题一致：光有 data-theme 属性不代表 CSS 变量真的生效（深色下最容易翻车）。
  //   所以既比对属性，也量实际渲染色：深色页面的背景必须真的暗。
  const wantTheme = (location.search.match(/[?&]theme=(dark|light)/) || [])[1] || 'light';
  const gotTheme = document.documentElement.getAttribute('data-theme') || 'light';
  const lum = (function(sel){
    const el = document.querySelector(sel) || document.body;
    const m = getComputedStyle(el).backgroundColor.match(/\d+/g);
    if (!m) return null;
    return 0.2126 * (+m[0]) + 0.7152 * (+m[1]) + 0.0722 * (+m[2]);
  })('body');
  const themeAttrOk = gotTheme === wantTheme;
  const brightnessOk = lum == null ? false : (wantTheme === 'dark' ? lum < 128 : lum >= 128);
  ck('配色与主题一致', themeAttrOk && brightnessOk,
     '期望' + wantTheme + ' 实际' + gotTheme + ' 背景亮度' + (lum == null ? '?' : Math.round(lum)) + '（' + (wantTheme === 'dark' ? '需<128' : '需>=128') + '）');
  // ⑫ 计划页页脚：外链与本地真题两条线并列，且真题数字必须与题库真实数据一致；
  //   两个入口分别跳到「未过」「未做」的筛选视图
  switchTab('links');
  const lb2 = document.getElementById('linksbox');
  const lfoot = Array.from(lb2.children).find(e => /计划总进度/.test(e.innerText || ''));
  const lExpectAc = PROBS.filter(p => STATUS[p.id] && STATUS[p.id].ever_ac).length;
  const lExpectTodo = PROBS.filter(p => statusOf(p.id) === 'no').length;
  const footOk = !!lfoot && /外链/.test(lfoot.innerText) && /本地真题/.test(lfoot.innerText)
             && lfoot.innerText.indexOf(lExpectAc + ' / ' + PROBS.length) >= 0;
  const aTried = lfoot ? Array.from(lfoot.querySelectorAll('a')).find(a => /未过/.test(a.textContent)) : null;
  const aTodo = lfoot ? Array.from(lfoot.querySelectorAll('a')).find(a => /还没做/.test(a.textContent)) : null;
  let triedJump = false, todoJump = false;
  if (aTried) { aTried.click();
    triedJump = problemNavigation.tab === 'oj' && (document.querySelector('#statfilter .tchip.on') || {}).textContent === '未过'
              && document.querySelectorAll('#setlist tr.prow').length === PROBS.filter(p => statusOf(p.id) === 'at').length; }   // 「未过」筛的是 statusOf==='at'，不是「非 AC」
  if (aTodo) { switchTab('links');
    const lf2 = Array.from(document.getElementById('linksbox').children).find(e => /计划总进度/.test(e.innerText || ''));
    const at = Array.from(lf2.querySelectorAll('a')).find(a => /还没做/.test(a.textContent));
    if (at) { at.click();
      todoJump = problemNavigation.tab === 'oj' && (document.querySelector('#statfilter .tchip.on') || {}).textContent === '未做'
               && document.querySelectorAll('#setlist tr.prow').length === lExpectTodo; } }
  // 复原筛选，别留给后面的检查（检查共享同一个页面）
  setStatusFilter('all'); tagFilter.clear(); syncTagChips(); renderSidebar();
  ck('计划总进度两条线', footOk && triedJump && todoJump,
     '页脚含双线且数字正确' + footOk + ' 未过跳转' + triedJump + ' 未做跳转' + todoJump);
  // ⑫ 计划页接上本地真题：每周下面要有「本地真题：考点 a/b」并能一键跳题库按这些考点筛选
  switchTab('links');
  const lbox = document.getElementById('linksbox');
  const lpLines = Array.from(lbox.querySelectorAll('.localprog'));
  const lpOk = lpLines.length === 6 && lpLines.every(e => /本地真题：/.test(e.innerText) && /\d+\/\d+/.test(e.innerText) && e.querySelector('a'));
  // 数值必须与题库真实数据一致：抽一条「模拟」，用 PROBS+STATUS 独立算一遍比对
  const expectSimAc = PROBS.filter(p => (p.tags || []).indexOf('模拟') >= 0 && STATUS[p.id] && STATUS[p.id].ever_ac).length;
  const expectSimTotal = PROBS.filter(p => (p.tags || []).indexOf('模拟') >= 0).length;
  const simOk = lpLines.some(e => e.innerText.indexOf('模拟 ' + expectSimAc + '/' + expectSimTotal) >= 0);
  const lpLink = lbox.querySelector('.localprog a');
  if (lpLink) lpLink.click();
  const lpChips = Array.from(document.querySelectorAll('#tagchips .tchip.on')).length;
  const lpRows = document.querySelectorAll('#setlist tr.prow').length;
  const lpJump = problemNavigation.tab === 'oj' && lpChips === 3 && lpRows > 0;
  // 检查之间共享同一个页面，改过什么必须自己复原——这条点了「去练这些题」会留下 3 个考点筛选，
  // 不清掉的话后面「读屏可见状态」里 tagBefore==='false' 的断言会假失败（踩过一次）。
  tagFilter.clear(); syncTagChips(); renderSidebar();
  ck('计划页接真题', lpOk && simOk && lpJump,
     '6 条进度' + lpOk + ' 数值与题库一致' + simOk + ' 跳转并筛 3 个考点' + lpJump);
  // ⑫ 模考成绩单也能直达「当时错在哪」：用桩写入成绩单 + 桩 fetch，验证入口与定位
  const savedSum = localStorage.getItem('mockSummary'), savedMock2 = localStorage.getItem('mock');
  const savedHist4 = HIST, savedFetch4 = window.fetch;
  const failStamp = 1791693537636;
  localStorage.removeItem('mock');
  localStorage.setItem('mockSummary', JSON.stringify({ set: 'probe-set', start: failStamp - 60000, end: failStamp + 1000, acCount: 0, total: 1,
    rows: [{ id: '2020a1', title: '2020a1 骑车路线', ac: false, attempts: 1, acAt: null, failAt: failStamp, hasFail: true }] }));
  switchTab('mock');
  const mbEl = document.getElementById('mockbox');
  const msLink = Array.from(mbEl.querySelectorAll('a')).find(a => /看当时的错误/.test(a.textContent));
  const msHasLink = !!msLink;
  window.fetch = function (u) {
    if (String(u).indexOf('/api/history/') === 0) {
      return Promise.resolve(new Response(JSON.stringify({ submission_id:'mock-legacy', verdict:'WA', time:failStamp, code: 'x',
        fail: { name: 'mock-case', status: 'WA', input: 'min', expected: 'mexp', got: 'mgot' } }),
        { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    return savedFetch4.apply(this, arguments);
  };
  // 直接测「按时间戳定位并渲染」这一步：openMockFail 里的 openProblem 会重新拉真实历史，
  // 把桩记录冲掉（第一版就栽在这）。定位逻辑拆成了 showMockFailAt，单独测它。
  await openProblem('2020a1');
  HIST = [{ submission_id:'mock-legacy', verdict:'WA', time:failStamp, has_fail:true }];
  showMockFailAt(failStamp); await waitUntil(() => /mexp/.test(document.getElementById('verdictbox').textContent), 4000);
  const msShown = /mexp/.test(document.getElementById('verdictbox').innerText);
  // 时间戳对不上时必须给「已被挤出存档」的说明，而不是错位显示别的记录
  showMockFailAt(123456789);
  const msGone = /已不在存档/.test(document.getElementById('verdictbox').innerText);
  window.fetch = savedFetch4; HIST = savedHist4;
  if (savedSum === null) localStorage.removeItem('mockSummary'); else localStorage.setItem('mockSummary', savedSum);
  if (savedMock2 !== null) localStorage.setItem('mock', savedMock2);
  ck('模考成绩单直达错误', msHasLink && msShown && msGone, '入口' + msHasLink + ' 详情' + msShown + ' 记录过期有说明' + msGone);
  // ⑫ 错题本点进去直接看到「上次错在哪」：左栏留题面、右栏出失败详情（用桩，不依赖真实错题数据）
  const savedHist3 = HIST, savedFetch3 = window.fetch;
  window.fetch = function (u) {
    if (String(u).indexOf('/api/history/') === 0) {
      return Promise.resolve(new Response(JSON.stringify({ submission_id:'wrong-row', verdict:'WA', time:Date.now(), code: 'x',
        fail: { name: 'wb-case', status: 'WA', input: 'win', expected: 'wexp', got: 'wgot' } }),
        { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    return savedFetch3.apply(this, arguments);
  };
  await openProblem('2020a1');
  HIST = [{ submission_id:'wrong-row', verdict: 'WA', time: Date.now(), has_code: false, has_fail: true }];
  await showHistFail('wrong-row');
  let wrongOk = /wexp/.test(document.getElementById('verdictbox').innerText);
  // 行内 onclick 必须指向 openWrong（否则从错题本进去只会开题、看不到错误）
  const wbSrc = document.documentElement.innerHTML;
  wrongOk = wrongOk && wbSrc.indexOf('openWrong') >= 0;
  window.fetch = savedFetch3; HIST = savedHist3;
  ck('错题本直达错误', wrongOk, '入口 openWrong' + (wbSrc.indexOf('openWrong') >= 0) + ' 详情渲染' + /wexp/.test(document.getElementById('verdictbox').innerText));
  // ⑫ 失败详情（WA/TLE/RE）能回看：同时覆盖两处——
  //   (a) renderVerdict 里那段失败用例渲染被抽成 caseDetailHtml 后仍然正常
  //   (b) 提交记录里的「看详情」能按需取回并渲染
  renderVerdict({ verdict: 'WA', cases: [{ name: 'probe-case', status: 'WA', time_ms: 5, sample: false,
                  input: 'probe-in', expected: 'probe-exp', got: 'probe-got' }], compile_ms: 1, run_ms: 5 });

  const vbWa = document.getElementById('verdictbox');
  const verdictOk = /probe-exp/.test(vbWa.innerText) && /probe-got/.test(vbWa.innerText) && /probe-case/.test(vbWa.innerText);
  const savedHist2 = HIST, realFetch2 = window.fetch;
  window.fetch = function (u) {
    if (String(u).indexOf('/api/history/') === 0) {
      return Promise.resolve(new Response(JSON.stringify({ submission_id:'wa-row', verdict:'WA', time:Date.now(), code: '',
        fail: { name: 'probe-hist-case', status: 'WA', input: 'hin', expected: 'hexp', got: 'hgot' } }),
        { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    return realFetch2.apply(this, arguments);
  };
  HIST = [{ submission_id:'wa-row', verdict: 'WA', time: Date.now(), has_code: false, has_fail: true }];
  await showHistFail('wa-row');
  const histOk = /hexp/.test(vbWa.innerText) && /hgot/.test(vbWa.innerText) && /probe-hist-case/.test(vbWa.innerText);
  window.fetch = realFetch2; HIST = savedHist2;
  ck('失败详情可回看', verdictOk && histOk, '判题面板渲染' + verdictOk + ' 历史回看' + histOk);
  // ⑫ 破坏性操作必须二次确认，且文案要说清后果。
  //   实测踩过：「清除成绩」和「清除全部成绩」做的是同一件事（都删 mockSummary + mockHistory），
  //   但前者没有确认、文案听着像只清最近一次——点一下丢掉全部模考历史（3 场全没），
  //   而历史趋势正是「第 7 周连做 7 套看进步曲线」要用的数据。
  const reviewStart = Date.now() - 3600000;
  const mockHist = [
    { set: '2020-套一', start: reviewStart, end: reviewStart+10000, acCount: 0, total: 1,
      rows: [{ id:'2020a1', title:'首场模考题', ac:false, attempts:51, acAt:null, failAt:reviewStart+5000, hasFail:false, failArchived:true }] },
    { set: '2021', start: reviewStart+20000, end: reviewStart+40000, acCount: 1, total: 1,
      rows: [{ id:'2021-1', title:'第二场模考题', ac:true, attempts:1, acAt:5000, failAt:null, hasFail:false }] }
  ];
  const savedMH = localStorage.getItem('mockHistory'), savedMS = localStorage.getItem('mockSummary');
  localStorage.setItem('mockHistory', JSON.stringify(mockHist));
  localStorage.setItem('mockSummary', JSON.stringify(mockHist[1]));
  switchTab('mock');
  const mbox = document.getElementById('mockbox');
  const reviewSelect = () => mbox.querySelector('#mockreview');
  const reviewTitle = () => mbox.querySelector('#mockreviewtitle')?.textContent || '';
  const latestReview = reviewSelect()?.options.length === 2 && reviewTitle().includes('2021') && mbox.textContent.includes('第二场模考题');
  const pickReview = value => {
    const picker = reviewSelect();
    if (!picker) return;
    picker.value = value;
    picker.dispatchEvent(new Event('change', { bubbles:true }));
  };
  pickReview('0');
  const earlierReview = reviewTitle().includes('2020-套一') && mbox.textContent.includes('首场模考题') &&
    mbox.textContent.includes('51') && mbox.textContent.includes('提交详情已超出存档范围') &&
    !mbox.querySelector('a[data-problem]') && document.activeElement === reviewSelect();
  pickReview('1');
  ck('历场模考均可复盘', latestReview && earlierReview && reviewTitle().includes('2021'),
     '默认最近场次' + latestReview + ' 切到旧场并保留分数' + earlierReview + ' 可切回' + reviewTitle().includes('2021'));
  const clrBtns = Array.from(mbox.querySelectorAll('button')).filter(b => /清除/.test(b.textContent));
  const mclrLabelOk = clrBtns.length > 0 && clrBtns.every(b => /清除全部/.test(b.textContent));   // 不能有模糊的「清除成绩」
  let mclrAskedMsg = '';
  const realConfirmX = window.confirm;
  window.confirm = (m) => { mclrAskedMsg = String(m); return false; };
  if (clrBtns[0]) clrBtns[0].click();

  window.confirm = realConfirmX;
  const mclrConfirmOk = /全部/.test(mclrAskedMsg) && /趋势|历史/.test(mclrAskedMsg);   // 说清后果
  const mclrKeptOnCancel = JSON.parse(localStorage.getItem('mockHistory') || '[]').length === mockHist.length;
  // 恢复测试用的数据（别留下假历史）
  if (savedMH === null) localStorage.removeItem('mockHistory'); else localStorage.setItem('mockHistory', savedMH);
  if (savedMS === null) localStorage.removeItem('mockSummary'); else localStorage.setItem('mockSummary', savedMS);
  switchTab('oj');
  ck('破坏性操作有确认', mclrLabelOk && mclrConfirmOk && mclrKeptOnCancel,
     '文案都说「全部」' + mclrLabelOk + ' 弹窗说清后果' + mclrConfirmOk + ' 取消后数据保留' + mclrKeptOnCancel);
  // ⑫ 列表控件的承诺：三种排序都真的按它说的排（「按状态（未做在前）」「按我的提交次数」
  //   「按难度」），以及「填入样例输入」真的把样例填进自测框。这些以前零覆盖。
  switchTab('oj');
  const rankS2 = { no: 0, at: 1, ac: 2 };
  const idOfRow = r => r.children[1].textContent.trim();
  setListSort('status');
  let rs = Array.from(document.querySelectorAll('#setlist tr.prow')).map(r => rankS2[statusOf(idOfRow(r))]);
  const statusSorted = rs.length > 1 && rs.every((v, i) => i === 0 || rs[i-1] <= v);
  setListSort('tries');
  rs = Array.from(document.querySelectorAll('#setlist tr.prow')).map(r => triesOf(idOfRow(r)));
  const triesSorted = rs.length > 1 && rs.every((v, i) => i === 0 || rs[i-1] >= v);
  setListSort('difficulty');
  const rankD2 = { easy: 0, medium: 1, hard: 2 };
  const diffOf = id => { const p = PROBS.find(x => x.id === id); return rankD2[(p && p.difficulty) || 'medium']; };
  rs = Array.from(document.querySelectorAll('#setlist tr.prow')).map(r => diffOf(idOfRow(r)));
  const diffSorted = rs.length > 1 && rs.every((v, i) => i === 0 || rs[i-1] <= v);
  setListSort('set');   // 复原（检查共享同一个页面）
  // 「填入样例输入」：先把框写脏，再点，应该变回样例
  await openProblem('2020a1');
  const cin2 = document.getElementById('customin');
  cin2.value = '弄脏一下';
  const fillBtn = Array.from(document.querySelectorAll('button')).find(b => /填入样例输入/.test(b.textContent));
  if (fillBtn) fillBtn.click();
  const fillOk = !!fillBtn && cin2.value.indexOf('弄脏一下') < 0 && cin2.value.trim().length > 0;
  switchTab('oj');
  ck('列表排序与样例填充', statusSorted && triesSorted && diffSorted && fillOk,
     '按状态' + statusSorted + ' 按提交次数' + triesSorted + ' 按难度' + diffSorted + ' 填入样例' + fillOk);
  // ⑫ 错题本的「粘滞」语义：收录的是「提交过但从未通过」，不是「最近一次未通过」。
  //   这个区别很实际：AC 之后再交一次失败的实验代码，不应该又变成「错题」。
  //   标签措辞也必须与之一致（曾经写「最近一次提交未通过的题」——与实际规则不符）。
  const savedProbsW = PROBS.slice();
  const savedStatusW = Object.assign({}, STATUS);
  PROBS.push({ id: 'zzwrongprobe', title: '探针题', set: 'probe', tags: [], difficulty: 'easy' });
  STATUS['zzwrongprobe'] = { verdict: 'WA', attempts: 2, total_attempts: 2, ever_ac: true };
  switchTab('wrong');
  const wbox1 = document.getElementById('wrongbox');
  const stickyOut = !/zzwrongprobe/.test(wbox1.innerText);           // 曾经通过 -> 不进错题本
  const labelOk = !/最近一次/.test(wbox1.innerText);                  // 措辞不能声称「最近一次」
  STATUS['zzwrongprobe'] = { verdict: 'WA', attempts: 1, total_attempts: 1, ever_ac: false };
  renderWrong();
  const unpassedIn = /zzwrongprobe/.test(document.getElementById('wrongbox').innerText);   // 从未通过 -> 应进来
  PROBS.length = 0; PROBS.push.apply(PROBS, savedProbsW);
  for (const k of Object.keys(STATUS)) delete STATUS[k];
  Object.assign(STATUS, savedStatusW);
  switchTab('oj');
  ck('错题本粘滞语义', stickyOut && labelOk && unpassedIn,
     '曾通过不进' + stickyOut + ' 措辞不提「最近一次」' + labelOk + ' 未通过会进' + unpassedIn);
  // ⑫ 提交记录里能回看编译错误：用伪造 HIST 直接验证渲染，以及「回填不冲掉错误面板」
  //   （真实数据里未必有 CE 记录，所以这里构造一条，不依赖用户数据）
  await openProblem('2020a1');
  const savedHist = HIST;
  HIST = [{ submission_id:'ce-row', verdict: 'CE', time: Date.now(), has_code: true, code: 'int main(){ return 0; }',
            ce: 'probe: MissingType was not declared',
            ce_items: [{ line: 3, col: 1, level: 'error', msg: 'probe-msg', user: true }] }];
  const beforeCeFetch = window.fetch;
  window.fetch = (url, init) => String(url).endsWith('submission_id=ce-row')
    ? Promise.resolve(Response.json({ submission_id:'ce-row', verdict:'CE', code:'int main(){ return 0; }' }))
    : beforeCeFetch(url, init);
  showHistCe('ce-row');
  const vbCe = document.getElementById('verdictbox');
  const ceShown = /probe-msg/.test(vbCe.innerText) && /MissingType/.test(vbCe.innerText);
  const hadJump = !!vbCe.querySelector('[data-compile-line="3"]');
  const backBtn = Array.from(vbCe.querySelectorAll('button')).find(b => /回填/.test(b.textContent));
  if (backBtn) { backBtn.click(); await waitUntil(() => /已回填/.test(document.getElementById('submitprog').textContent), 4000); }
  window.fetch = beforeCeFetch;
  const ceKept = /probe-msg/.test(vbCe.innerText);
  const ceCodeRestored = document.getElementById('code').value === 'int main(){ return 0; }';
  const progMsg = (document.getElementById('submitprog') || {}).textContent || '';
  ck('CE 可回看', ceShown && hadJump && !!backBtn && ceKept && ceCodeRestored && /已回填/.test(progMsg),
     '显示错误' + ceShown + ' 行号可跳转' + hadJump + ' 有回填按钮' + !!backBtn + ' 回填不冲掉错误' + ceKept + ' 源码' + ceCodeRestored + ' 提示' + /已回填/.test(progMsg));
  HIST = savedHist;
  // ⑫ 提交次数三处一致：面板标题、页签角标、列表那列都用历史总数，
  //   不能用被服务端截到 50 条的数组长度（超过 50 次后三处会显示不同数字）
  switchTab('oj'); await openProblem('2020a1');
  const savedStatus = STATUS['2020a1'];
  const fake50 = Array.from({ length: 50 }, function(){ return { verdict: 'AC', time: Date.now(), max_ms: 10, has_code: false }; });
  STATUS['2020a1'] = {...savedStatus,total_attempts:66};
  const capTitle = histBoxHtml(fake50).replace(/<[^>]*>/g, '').split(String.fromCharCode(10))[0];
  const capOk = /66/.test(capTitle) && /50/.test(capTitle);
  const badgeVal = totalAttemptsOf('2020a1', 0);
  if (savedStatus) STATUS['2020a1'] = savedStatus;
  else delete STATUS['2020a1'];
  ck('提交次数一致', capOk && badgeVal === 66, '截断说明' + capOk + ' 取总数' + (badgeVal === 66));
  // ⑫ 样例可复制：左栏题面里的每个样例框右上角要有「复制」，点了能拿到那段文本
  switchTab('oj'); await openProblem('2020a1');
  const scSample = document.querySelector('#psamples .sample');
  const scBtns = Array.from(document.querySelectorAll('#psamples .copybtn'));
  const labFlex = scSample ? getComputedStyle(scSample.querySelector('.lab')).justifyContent : '';
  const fbBtn = scBtns[0];
  const fbOrig = fbBtn?.textContent || '';
  let copyOk = false;
  if (fbBtn && navigator.clipboard) {
    const target = scSample.querySelector('pre');
    const clipboard = navigator.clipboard;
    const original = Object.getOwnPropertyDescriptor(clipboard, 'writeText');
    let copied = '', allowed = false, selected = false;
    try {
      // 实际按键可能让 Chrome 授权剪贴板，明确验证成功与被拒两条路径。
      clipboard.writeText = async text => { copied = text; };
      fbBtn.click();
      allowed = await waitUntil(() => copied === target.innerText && fbBtn.textContent !== fbOrig);
      window.getSelection().removeAllRanges();
      clipboard.writeText = async () => { throw new DOMException('clipboard denied', 'NotAllowedError'); };
      fbBtn.click();
      selected = await waitUntil(() => String(window.getSelection()).includes(target.innerText.slice(0, 8)));
    } finally {
      if (original) Object.defineProperty(clipboard, 'writeText', original);
      else delete clipboard.writeText;
    }
    copyOk = labFlex === 'space-between' && allowed && selected;
  }
  ck('样例可复制', scBtns.length === 2 && copyOk,
     '按钮' + scBtns.length + ' 两端对齐' + (labFlex === 'space-between') + ' 点击可选中/复制' + copyOk);
  // ⑫ 复制的**反馈要看得见**：点「复制」后按钮自己要变（已复制 ✓）。
  //   原来提示写进 #linkstatus —— 而它在链接页的页脚里（题目页里 rect 全 0、offsetHeight 0），
  //   且它总是存在，所以 copyText 里 `#linkstatus || #pnotestatus` 的回退永远不触发；
  //   实测点完复制页面上**毫无反应**（截图确认过）。
  // 检查最后一次复制后的按钮反馈与复位。
  const fbText = fbBtn ? fbBtn.textContent : '';
  const fbChanged = fbText !== fbOrig && /已复制|失败|选中/.test(fbText);
  const fbVisible = !!fbBtn && fbBtn.offsetHeight > 0 && (fbBtn.innerText || '').length > 0;
  const fbClass = !!fbBtn && /copyok|copybad/.test(fbBtn.className);
  const fbRestored = fbChanged && await waitUntil(() => fbBtn.textContent === fbOrig, 2400);
  ck('复制反馈看得见', fbChanged && fbVisible && fbClass && fbRestored,
     '按钮变了' + fbChanged + '（' + fbOrig + '→' + fbText + '）可见' + fbVisible + ' 带状态类' + fbClass + ' 会恢复' + fbRestored);
  // 模拟浏览器写满，走切题和版本保存的正常入口。
  const draftId = '2020a1';
  await openProblem(draftId);
  const realSet = localStorage.setItem;
  const codeEl = document.getElementById('code');
  const warnEl = document.getElementById('draftwarn');
  const savedBeforeFailure = savedEditText('draft-' + draftId);
  const unsavedCode = '// quota-probe 保留改动';
  let warnShown = false, warnSaysFull = false, otherClean = false, restoredPending = false;
  try {
    localStorage.setItem = function(key, text){
      if (key.startsWith('edit-version:draft-')){
        throw new DOMException('quota', 'QuotaExceededError');
      }
      return realSet.call(this, key, text);
    };
    codeEl.value = unsavedCode;
    codeEl.dispatchEvent(new Event('input'));
    warnShown = !warnEl.classList.contains('hidden');
    warnSaysFull = /存储已满/.test(warnEl.textContent);
    await openProblem('2020a2');
    otherClean = warnEl.classList.contains('hidden') && codeEl.value !== unsavedCode;
    await openProblem(draftId);
    restoredPending = codeEl.value === unsavedCode && !warnEl.classList.contains('hidden') &&
      savedEditText('draft-' + draftId) === savedBeforeFailure;
  } finally {
    localStorage.setItem = realSet;
  }
  warnEl.querySelector('button')?.click();
  const warnCleared = warnEl.classList.contains('hidden');
  const retrySaved = savedEditText('draft-' + draftId) === unsavedCode;
  ck('存储写满可见', warnShown && warnSaysFull && warnCleared,
     '出现提示' + warnShown + ' 说明是「满」' + warnSaysFull + ' 恢复后消失' + warnCleared);
  ck('存储写满切题后可恢复和重试草稿', otherClean && restoredPending && retrySaved,
     '其他题无提示' + otherClean + ' 切回保留新稿' + restoredPending + ' 手动重试写入' + retrySaved);
  // ⑫ 学习数据备份：只导出白名单、导入时同样只认白名单（笔记/草稿/计划是用户唯一不可再生的东西）
  const statsLoaded = await waitForRender(() => switchTab('stats'), sbox);
  const bkCard = statsLoaded && /学习数据备份/.test(sbox.innerText || '');
  setEditFixture('note-2020a1', 'suite-note');
  lsSet('not-whitelisted', 'should-not-export');
  const pk = studyBackup.collect();
  const whitelistOk = pk.app === 'ecnu-oj' && pk.data['note-2020a1'] === 'suite-note' && !('not-whitelisted' in pk.data);
  let downloadBlob, downloadName;
  const objectUrl = URL.createObjectURL, anchorClick = HTMLAnchorElement.prototype.click;
  try {
    URL.createObjectURL = function(blob){
      downloadBlob = blob;
      return objectUrl.call(URL, blob);
    };
    HTMLAnchorElement.prototype.click = function(){ downloadName = this.download; };
    sbox.querySelector('button[onclick="exportData()"]')?.click();
  } finally {
    URL.createObjectURL = objectUrl;
    HTMLAnchorElement.prototype.click = anchorClick;
  }
  let exported;
  try { exported = downloadBlob && JSON.parse(await downloadBlob.text()); } catch {}
  const nameOk = /^oj-backup-\d{4}-\d{2}-\d{2}\.json$/.test(downloadName || '');
  const contentOk = downloadBlob?.type === 'application/json' && exported?.app === 'ecnu-oj' &&
    exported.version === 1 && exported.data?.['note-2020a1'] === 'suite-note' && !('not-whitelisted' in exported.data);
  ck('实际备份文件可下载与读取', nameOk && contentOk, '文件名' + nameOk + ' JSON 和白名单' + contentOk);
  setEditFixture('note-2020a1', null);
  // 这里**不调用 importData**：导入成功会 location.reload()，而一旦白名单真的坏了、
  // 恶意载荷就会被接受并触发刷新，把 CDP 求值上下文干掉——套件虽仍失败，但报的是
  // 「上下文丢失」而不是「白名单错了」。所以只断言确定性的部分：白名单判定函数 + 导出内容。
  const wlFn = OJStudyBackup.isBackupKey('note-2020a1') === true && OJStudyBackup.isBackupKey('linkDone') === true
            && OJStudyBackup.isBackupKey('lastProblem') === true && OJStudyBackup.isBackupKey('evil-key') === false;
  const importSideOk = !!document.querySelector('#statsbox input[type=file]');   // 导入入口在
  ck('学习数据备份', bkCard && whitelistOk && wlFn && importSideOk,
     '卡片' + bkCard + ' 导出白名单' + whitelistOk + ' 白名单函数' + wlFn + ' 导入入口' + importSideOk);
  // ⑫ RE 的提示要**分得清**：栈溢出（0xC00000FD）与非法访问（0xC0000005）给出不同建议。
  //   考前最常见的是深递归（DFS 一条 1e5 层的链）撞 1MB 默认栈——只罗列「数组越界、除零、空指针、
  //   递归过深…」对学生没用，要直接说「把递归改成显式栈 / 大数组挪到全局」。
  //   这里只验渲染逻辑：把两种退出码喂给 caseDetailHtml，看措辞是否真的分岔。
  const reStack = caseDetailHtml({ name: 'c1', status: 'RE', exit_code: 3221225725 }, { open: true });
  const reAccess = caseDetailHtml({ name: 'c2', status: 'RE', exit_code: 3221225477 }, { open: true });
  const reOther = caseDetailHtml({ name: 'c3', status: 'RE', exit_code: 3 }, { open: true });
  // 判据用「是否用了专属说明」而不是「是否出现某个词」——通用文案本身也提到"递归过深导致栈溢出"，
  // 用 !/栈溢出/ 会误判（我第一版就这么错的）。专属说明的特征是带 0xC00000FD / 0xC0000005。
  const reOk2 = /0xC00000FD/.test(reStack) && /递归/.test(reStack)
             && /0xC0000005/.test(reAccess) && !/0xC00000FD/.test(reAccess)
             && /常见原因/.test(reOther) && !/0xC0/.test(reOther);
  ck('RE 提示分得清', reOk2, '栈溢出专属提示' + /栈溢出/.test(reStack) + ' 访问冲突专属' + /C0000005/.test(reAccess) + ' 其它码给通用原因' + /常见原因/.test(reOther));
  // ⑫ 编辑器工具栏那几个按钮真的起作用吗（字号 / 模板插入 / 下载代码）。
  //   这几个入口以前从没被套件碰过——只有「函数存在」没人验过「点了有反应」。
  switchTab('oj');
  await openProblem('2020a1');
  const tb = document.getElementById('code');
  const fsBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'A+');
  const fs0 = fsBtn ? getComputedStyle(tb).fontSize : '';
  if (fsBtn) { fsBtn.click(); fsBtn.click(); }

  const fs2 = fsBtn ? getComputedStyle(tb).fontSize : '';
  const fontSizeOk = parseFloat(fs2) > parseFloat(fs0);
  // 模板插入
  const tpBtn = document.getElementById('tplbtn');
  if (tpBtn) tpBtn.click();

  const tpList = Array.from(document.querySelectorAll('#tplpanel button.tplbtn'));
  const valBefore = tb.value;
  tpList.find(button => button.textContent.startsWith('前缀和'))?.click();

  const etTplOk = tpList.length >= 10 && tb.value.length > valBefore.length;
  if (tpBtn) tpBtn.click();   // 收起
  // 下载代码
  let dlBlob = null, dlName = '';
  const origCreate = URL.createObjectURL;
  const origAClick = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = function (b) { dlBlob = b; return origCreate.apply(URL, arguments); };
  HTMLAnchorElement.prototype.click = function () { dlName = this.download || ''; };
  const dlBtn = Array.from(document.querySelectorAll('button')).find(b => /下载代码/.test(b.textContent));
  if (dlBtn) dlBtn.click();

  URL.createObjectURL = origCreate;
  HTMLAnchorElement.prototype.click = origAClick;
  const dlOk = !!dlBlob && dlName === '2020a1.cpp';
  ck('编辑器工具栏可用', fontSizeOk && etTplOk && dlOk,
     '字号' + fs0 + '→' + fs2 + ' 模板插入' + etTplOk + '（' + tpList.length + ' 个模板）下载文件名' + dlName);
  // ⑫ 自测运行的结果必须**看得见**：结果区在折叠的 <details id="runcard"> 里，
  //   跑之前不展开的话，点「▶ 运行」/按 Ctrl+Shift+Enter / Alt+R 都只会「看起来毫无反应」
  //   ——结果确实生成了，但全被折叠藏住（实测三条路径都这样）。
  switchTab('oj');
  await openProblem('2020a1');
  const rcEl = document.getElementById('runcard');
  const coEl = document.getElementById('customout');
  const taK = document.getElementById('code');
  taK.value = '#include <bits/stdc++.h>\nint main(){ std::cout << "ui-check"; return 0; }';
  taK.dispatchEvent(new Event('input'));
  document.getElementById('customin').value = '';
  rcEl.open = false;
  const wasClosed = rcEl.open === false;
  document.getElementById('runbtn').click();
  await waitUntil(() => !document.getElementById('runbtn').disabled, 65000);
  const runOpened = rcEl.open === true;
  const runShown = (coEl.textContent || '').indexOf('ui-check') >= 0;
  // 快捷键路径也要能展开
  coEl.innerHTML = ''; rcEl.open = false;
  taK.focus();
  taK.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  await waitUntil(() => !document.getElementById('runbtn').disabled, 65000);
  const kbOpened = rcEl.open === true;
  const kbShown = (coEl.textContent || '').indexOf('ui-check') >= 0;
  ck('自测结果看得见', wasClosed && runOpened && runShown && kbOpened && kbShown,
     '跑前是折叠的' + wasClosed + ' 点运行后展开' + runOpened + ' 结果可见' + runShown + ' 快捷键也展开' + kbOpened + ' 可见' + kbShown);
  // ⑫ 模考成绩**累计**：计划第 7 周要连做 7 套看进步曲线，成绩必须累计、开新场不能清掉旧的。
  //   以前只查源码里有没有 getMockHistory / pushMockSummary / 模考趋势 这几个字符串（弱代理）。
  //   这里真做两场：第一场结束 → 历史 1 条；**第二场开始后仍是 1 条**（没被清）；第二场结束 → 2 条。
  const mhSaved = localStorage.getItem('mockHistory');
  const mhSavedSum = localStorage.getItem('mockSummary');
  localStorage.removeItem('mock'); localStorage.removeItem('mockHistory'); localStorage.removeItem('mockSummary');
  switchTab('mock');
  mockSel = '2020-套一';
  await waitForRender(startMock, listBox);
  await waitForRender(endMock, listBox);
  const mh1 = JSON.parse(localStorage.getItem('mockHistory') || '[]');
  switchTab('mock');
  mockSel = '2021';
  await waitForRender(startMock, listBox);
  const mhDuring = JSON.parse(localStorage.getItem('mockHistory') || '[]').length;   // 开新场不该清旧的
  await waitForRender(endMock, listBox);
  const mh2 = JSON.parse(localStorage.getItem('mockHistory') || '[]');
  switchTab('mock');
  const trendTxt = ((document.getElementById('mockbox').innerText || '').match(/模考趋势（共 \d+ 场）/) || [''])[0];
  const accOk = mh1.length === 1 && mhDuring === 1 && mh2.length === 2 && trendTxt.indexOf('2 场') > 0;
  localStorage.removeItem('mock'); localStorage.removeItem('mockHistory'); localStorage.removeItem('mockSummary');
  if (mhSaved !== null) localStorage.setItem('mockHistory', mhSaved);
  if (mhSavedSum !== null) localStorage.setItem('mockSummary', mhSavedSum);
  switchTab('oj');
  ck('模考成绩会累计', accOk, '第一场后' + mh1.length + ' 开第二场时仍有' + mhDuring + ' 第二场后' + mh2.length + ' 趋势“' + trendTxt + '”');
  // 结算失败后保留原截止时间，重试同一场只保存一次。
  const mockFetch = window.fetch;
  const retryStart = Date.now() - 3000;
  lsSet('mock', JSON.stringify({set:'2020-套一', start:retryStart, durMs:60000}));
  switchTab('mock');
  const requestedEnds = [];
  window.fetch = (url, init) => {
    if (String(url) !== '/api/mock/summary') return mockFetch(url, init);
    const body = JSON.parse(init.body);
    requestedEnds.push(body.end);
    if (requestedEnds.length === 1) return Promise.resolve(Response.json({error:'读取记录失败'}, {status:503}));
    return Promise.resolve(Response.json({set:body.set, start:body.start, end:body.end, rows:[], acCount:0, total:0}));
  };
  await endMock();
  const pendingEnd = getMock()?.end;
  const kept = pendingEnd === requestedEnds[0] && /本场模考已保留/.test(document.getElementById('mockbox').textContent);
  await waitForRender(endMock, listBox);
  const retried = !getMock() && requestedEnds[1] === pendingEnd && getMockHistory().filter(s => s.start === retryStart).length === 1;

  const incomingMock = {set:'2021', start:Date.now(), durMs:60000};
  const replacedStart = retryStart - 10000;
  lsSet('mock', JSON.stringify({set:'2020-套一', start:replacedStart, durMs:60000}));
  window.fetch = (url, init) => {
    if (String(url) !== '/api/mock/summary') return mockFetch(url, init);
    const body = JSON.parse(init.body);
    lsSet('mock', JSON.stringify(incomingMock));
    return Promise.resolve(Response.json({set:body.set, start:body.start, end:body.end, rows:[], acCount:0, total:0}));
  };
  await endMock();
  const newerKept = getMock()?.start === incomingMock.start && !getMockHistory().some(s => s.start === replacedStart);
  window.fetch = mockFetch;
  ck('模考结算失败可重试', kept && retried && newerKept,
     '场次保留'+kept+' 原时间结算'+retried+' 保留新场次'+newerKept);

  const expiredStart = Date.now() - 5000;
  lsSet('mock', JSON.stringify({set:'2020-套一', start:expiredStart, durMs:1000}));
  await openProblem('2020a1');
  let expiredRequests = 0;
  window.fetch = (url, init) => {
    if (String(url).startsWith('/api/submit/')) {
      expiredRequests++;
      return Promise.resolve(Response.json({verdict:'IE', cases:[]}));
    }
    return mockFetch(url, init);
  };
  await submitCode();
  const expiredBlocked = !expiredRequests && /停止接收提交/.test(document.getElementById('submitprog').textContent);
  window.fetch = mockFetch;
  lsDel('mock');
  ck('模考到点停止接收提交', expiredBlocked, '到点后保持草稿，未发送判题请求');
  // 从正常开考入口进入，检查被过滤的历史续做、随机、补弱和收藏链接。
  await openProblem('2025-6');
  switchTab('mock');
  const practiceSet = '2020-套一';
  const pickSet = document.querySelector('#mockbox button[data-set="' + practiceSet + '"]');
  const selection = Math.random;
  let resumeHidden = false, randomScoped = false, weakScoped = false, bookmarkBlocked = false;
  let practiceRestored = false, outsideProblemClosed = false;
  const inPracticeSet = () => problemNavigation.ready &&
    PROBS.some(p => p.id === problemNavigation.problemId && p.set === practiceSet);
  try {
    pickSet.click();
    await waitForRender(() => document.querySelector('#mockbox button[onclick="startMock()"]').click(), listBox);
    switchTab('oj');
    const listScoped = listBox.querySelectorAll('tr.prow').length === PROBS.filter(p => p.set === practiceSet).length;
    resumeHidden = listScoped && !document.querySelector('#resumebar button');
    Math.random = () => 0.999;
    document.querySelector('button[onclick="randomUnsolved()"]').click();
    randomScoped = await waitUntil(inPracticeSet);
    backToList();
    document.querySelector('button[onclick="pickWeakest()"]').click();
    weakScoped = await waitUntil(inPracticeSet);
    location.hash = '#2025-6';
    bookmarkBlocked = await waitUntil(() =>
      /本场模考只开放/.test(document.getElementById('problemstate').textContent) &&
      document.getElementById('submitbtn').disabled && !problemNavigation.ready);
    switchTab('mock');
    await waitForRender(() => document.querySelector('#mockbox button[onclick="abortMock()"]').click(), listBox);
    practiceRestored = Boolean(await openProblem('2025-6')) && problemNavigation.problemId === '2025-6';
    const nextMock = JSON.stringify({set:practiceSet, start:Date.now(), durMs:60000});
    lsSet('mock', nextMock);
    window.dispatchEvent(new StorageEvent('storage', {key:'mock', newValue:nextMock}));
    outsideProblemClosed = !problemNavigation.problemId && document.getElementById('solvepage').classList.contains('hidden');
  } finally {
    Math.random = selection;
    if (getMock()) {
      lsDel('mock');
      renderMockBanner();
      await loadList();
    }
  }
  ck('模考选题和收藏链接限定本套', resumeHidden && randomScoped && weakScoped && bookmarkBlocked && practiceRestored && outsideProblemClosed,
     '限制续做' + resumeHidden + ' 随机' + randomScoped + ' 补弱' + weakScoped + ' 收藏' + bookmarkBlocked +
     ' 退出恢复' + practiceRestored + ' 跨页退出卷外题' + outsideProblemClosed);

  // ⑫ 模考锁题解：**真的锁住**吗（以前只查源码里 refreshRefLock 的调用处数量，那只证明「接线在」）。
  //   完整走一遍：展开题解 → 开模考 → 题解页签变灰带🔒、details 从 DOM 移除、点了也不切走 → 结束模考后恢复。
  localStorage.removeItem('mock');
  switchTab('oj');
  await openProblem('2020a1');
  switchLeftTab('ref');
  const lockBefore = !!document.getElementById('refdetails');
  const refBtn0 = document.getElementById('ltab-ref-btn');
  // 只要求「开考前没锁」——切到题解页签后类名是 'ltab on'，精确相等会误判（我第一版就这么栽的）
  const beforeUnlocked = !!refBtn0 && !refBtn0.classList.contains('locked');
  mockSel = '2020-套一';
  switchTab('mock');
  await waitForRender(startMock, listBox);
  switchTab('oj');
  await openProblem('2020a1');
  const refBtn1 = document.getElementById('ltab-ref-btn');
  const lockedCls = !!refBtn1 && refBtn1.classList.contains('locked');
  const lockedBadge = !!refBtn1 && refBtn1.innerHTML.indexOf('🔒') >= 0;
  const lockedGrey = !!refBtn1 && getComputedStyle(refBtn1).opacity !== '1';
  const detailsGone = !document.getElementById('refdetails');
  const boxSaysLocked = /模考进行中|题解已锁定/.test((document.getElementById('refbox') || {}).innerText || '');
  const lockedRovingOk = refBtn1?.tabIndex === -1 && document.querySelector('#ltabs .ltab.on')?.tabIndex === 0;
  const skipRefOk = (() => {
    const stmtBtn = document.getElementById('ltab-stmt-btn');
    if (!stmtBtn) return false;
    switchLeftTab('stmt');
    stmtBtn.focus();
    stmtBtn.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true, cancelable: true}));
    const ok = currentLeftTab() === 'note' && document.activeElement === document.getElementById('ltab-note-btn');
    switchLeftTab('stmt');
    return ok;
  })();
  if (refBtn1) refBtn1.click();

  const clickBlocked = currentLeftTab() !== 'ref';
  const selectedTabs = () => Array.from(document.querySelectorAll('#ltabs [aria-selected="true"]')).map(tab => tab.dataset.ltab).join(',');
  const lockedAriaOk = selectedTabs() === 'stmt' && !document.getElementById('ltab-stmt').classList.contains('hidden') &&
    refBtn1?.getAttribute('aria-disabled') === 'true' && refBtn1.getAttribute('aria-selected') === 'false' && lockedRovingOk && skipRefOk;
  // 结束模考 → 恢复
  switchTab('mock');
  await waitForRender(endMock, listBox);
  switchTab('oj');
  await openProblem('2020a1');
  switchLeftTab('ref');
  const lockRestored = !!document.getElementById('refdetails');
  const refBtn2 = document.getElementById('ltab-ref-btn');
  const unlockedCls = !!refBtn2 && !refBtn2.classList.contains('locked');
  const unlockedAriaOk = selectedTabs() === 'ref' && !document.getElementById('ltab-ref').classList.contains('hidden') &&
    refBtn2?.getAttribute('aria-disabled') === 'false' && refBtn2?.tabIndex === 0;
  ck('锁定题解的读屏状态', lockedAriaOk && unlockedAriaOk,
     '锁定时选中题面' + lockedAriaOk + ' 跳过锁定页签' + skipRefOk + ' 解锁后选中题解' + unlockedAriaOk);
  localStorage.removeItem('mock'); localStorage.removeItem('mockHistory'); localStorage.removeItem('mockSummary');
  switchLeftTab('stmt');
  ck('模考锁题解真的生效', lockBefore && beforeUnlocked && lockedCls && lockedBadge && lockedGrey && detailsGone && boxSaysLocked && clickBlocked && lockRestored && unlockedCls,
     '考前可展开' + lockBefore + ' 考前未锁' + beforeUnlocked + ' 模考中变灰' + lockedCls + ' 带🔒' + lockedBadge + ' 透明度降' + lockedGrey + ' details移除' + detailsGone + ' 提示锁定' + boxSaysLocked + ' 点不动' + clickBlocked + ' 结束后恢复' + lockRestored + ' 解锁' + unlockedCls);
  // ⑫ 备份**往返**：导出 → 清掉 → 导入 → 数据真的回来了。
  //   上面那条只验白名单，不验往返；而「换浏览器/清缓存后导入」是用户唯一的自救路径，
  //   真坏了（比如写到别的键、或 lsSet 失败）白名单检查照样绿。
  //   难点：importData 成功后会 location.reload()（Chrome 里 reload 是 Unforgeable，替换不掉），
  //   它会掐掉 CDP 求值上下文。但那次 reload 是用 setTimeout(fn, 900) 调度的——临时挡住 900ms 的定时器即可，
  //   读完再恢复。实测：挡住 1 次、数据完整回来、页面照常存活。
  const rtKeys = ['note-2020a1', 'draft-2021-2', 'mockHistory', 'mockSummary'];
  const [roundtripLink, otherLink] = Array.from(linksBox.querySelectorAll('.lwrap a')).slice(0, 2).map(a => a.getAttribute('href'));
  const savedPlan = studyBackup.collect()?.data?.linkDone || '{}';
  await clearLinkDone();
  toggleLinkDone(roundtripLink);
  const rtSaved = {}; rtKeys.forEach(k => rtSaved[k] = localStorage.getItem(k));
  const legacySummary = { ...mockHist[1], rows: [{ ...mockHist[1].rows[0], failAt:mockHist[1].start + 1000, hasFail:true }] };
  lsDel('mockHistory');
  lsSet('mockSummary', JSON.stringify(legacySummary));
  setEditFixture('note-2020a1', 'roundtrip-note');
  setEditFixture('draft-2021-2', '// roundtrip-draft');
  const rtPayload = studyBackup.collect();
  rtKeys.forEach(k => localStorage.removeItem(k));
  lsSet('mockHistory', JSON.stringify([mockHist[0]]));  // 目标浏览器已有另一场成绩
  await clearLinkDone();
  toggleLinkDone(otherLink);   // 导入时应覆盖目标浏览器已有的计划进度
  const rtCleared = localStorage.getItem('note-2020a1') === null;
  const realST = window.setTimeout;
  window.setTimeout = function (fn, ms) {
    if (ms === 900 && typeof fn === 'function') return 0;
    return realST.apply(window, arguments);
  };
  const rtInp = document.querySelector('#statsbox input[type=file]');
  async function importFixture(payload){
    if (!rtInp) return '';
    const status = document.getElementById('backupstatus');
    status.textContent = '';
    const data = new DataTransfer();
    data.items.add(new File([JSON.stringify(payload)], 'b.json', { type:'application/json' }));
    rtInp.files = data.files;
    await waitForRender(() => rtInp.dispatchEvent(new Event('change', { bubbles:true })), status);
    return status.textContent;
  }
  try {
    await importFixture(rtPayload);
    const rtNote = localStorage.getItem('note-2020a1');
    const rtDraft = localStorage.getItem('draft-2021-2');
    const restoredPlan = JSON.parse(studyBackup.collect()?.data?.linkDone || '{}');
    const rtPlanOk = !!restoredPlan[roundtripLink] && !restoredPlan[otherLink];
    const restoredHistory = getMockHistory();
    const restoredLegacy = restoredHistory.length === 2 &&
      restoredHistory.some(s => s.start === legacySummary.start && s.rows[0].failAt === legacySummary.rows[0].failAt) &&
      restoredHistory.some(s => s.start === mockHist[0].start) && !localStorage.getItem('mockSummary');
    const rtOk2 = rtCleared && rtNote === 'roundtrip-note' && rtDraft === '// roundtrip-draft' && rtPlanOk && restoredLegacy;
    ck('备份能真的恢复', rtOk2, '清空后读到空' + rtCleared + ' 笔记草稿恢复' + (rtNote === 'roundtrip-note' && rtDraft === '// roundtrip-draft') +
       ' 计划恢复' + rtPlanOk + ' 旧版成绩迁移' + restoredLegacy);

    const previousScores = localStorage.getItem('mockHistory');
    const changedNote = {'note-2020a1':'不应写入'};
    const backupHeader = {app:'ecnu-oj', version:1};
    const beforeDialogs = dialogs.length;
    const versionError = await importFixture({...backupHeader, version:2, data:changedNote});
    const shapeError = await importFixture({...backupHeader, data:{
      ...changedNote, mockHistory:JSON.stringify([{...mockHist[0], rows:undefined}])
    }});
    const typeError = await importFixture({...backupHeader, data:{...changedNote, linkDone:'[]'}});
    const originalDataKept = localStorage.getItem('note-2020a1') === rtNote && localStorage.getItem('mockHistory') === previousScores &&
      studyBackup.collect()?.data?.linkDone === JSON.stringify(restoredPlan);
    ck('校验完成前不覆盖学习数据', /版本/.test(versionError) && /mockHistory.*rows/.test(shapeError) &&
       /linkDone/.test(typeError) && dialogs.length === beforeDialogs && originalDataKept,
       '版本报错' + /版本/.test(versionError) + ' 明细报错' + /mockHistory.*rows/.test(shapeError) +
       ' 勾选格式报错' + /linkDone/.test(typeError) + ' 已有数据保留' + originalDataKept);

    const themeSaved = localStorage.getItem('theme');
    const nextTheme = themeSaved === 'dark' ? 'light' : 'dark';
    const storage = window.localStorage;
    const realSetItem = storage.setItem;
    let quotaError;
    try {
      storage.setItem = function(key, value){
        if (key === 'theme') throw new DOMException('storage full', 'QuotaExceededError');
        return realSetItem.call(storage, key, value);
      };
      quotaError = await importFixture({...backupHeader, data:{
        ...changedNote, linkDone:JSON.stringify({[otherLink]:true}), theme:nextTheme
      }});
    } finally { storage.setItem = realSetItem; }
    const quotaRecovered = localStorage.getItem('note-2020a1') === rtNote && localStorage.getItem('theme') === themeSaved &&
      studyBackup.collect()?.data?.linkDone === JSON.stringify(restoredPlan);
    ck('备份写入失败可回退', /已撤回/.test(quotaError) && quotaRecovered, '显示撤回状态' + /已撤回/.test(quotaError) + ' 笔记和计划保留' + quotaRecovered);
  } finally {
    window.setTimeout = realST;
    studyBackup.replaceLinkDone(savedPlan);
    await loadLinks();
    rtKeys.forEach(k => { const v = rtSaved[k]; if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); });
  }
  setEditFixture('note-2020a1', null); localStorage.removeItem('not-whitelisted');
  // ⑫ 读屏可见的状态：判定结果是 live region；筛选/页签/模板库要暴露当前状态
  // （这些在视觉上都有 .on 类，但读屏完全看不到 class，必须靠 aria）
  switchTab('oj');
  const vbEl = document.getElementById('verdictbox');
  const verdictLive = vbEl.getAttribute('role') === 'status' && vbEl.getAttribute('aria-live') === 'polite';
  const chipOf = (box, attr, v) => document.querySelector('#' + box + ' .tchip[' + attr + '="' + v + '"]');
  setStatusFilter('ac');
  const pressedOk = chipOf('statfilter', 'data-f', 'ac').getAttribute('aria-pressed') === 'true'
                 && chipOf('statfilter', 'data-f', 'all').getAttribute('aria-pressed') === 'false';
  setStatusFilter('all');
  setDiffFilter('hard');
  const diffOk = chipOf('diffilter', 'data-d', 'hard').getAttribute('aria-pressed') === 'true';
  setDiffFilter('all');
  const tagChip = document.querySelector('#tagchips .tchip');
  const tagBefore = tagChip.getAttribute('aria-pressed');
  tagChip.click();
  const tagAfter = document.querySelector('#tagchips .tchip').getAttribute('aria-pressed');
  const tagOk = tagBefore === 'false' && tagAfter === 'true';
  tagFilter.clear(); syncTagChips(); renderSidebar();
  await openProblem('2020a1');
  switchLeftTab('note');
  const tabAria = Array.prototype.slice.call(document.querySelectorAll('#ltabs .ltab')).map(b => b.dataset.ltab + ':' + b.getAttribute('aria-selected')).join(',');
  const tabOk = tabAria.indexOf('note:true') >= 0 && tabAria.indexOf('stmt:false') >= 0
             && document.getElementById('ltabs').getAttribute('role') === 'tablist'
             && document.getElementById('ltab-note').getAttribute('role') === 'tabpanel';
  const tabButtons = Array.from(document.querySelectorAll('#ltabs .ltab'));
  const rovingOk = tabButtons.every(b => b.tabIndex === (b.classList.contains('on') ? 0 : -1));
  const tabKey = (el, key) => el.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
  const noteTab = document.getElementById('ltab-note-btn'), histTab = document.getElementById('ltab-hist-btn'), stmtTab = document.getElementById('ltab-stmt-btn');
  noteTab.focus();
  tabKey(noteTab, 'ArrowRight');
  const rightOk = currentLeftTab() === 'hist' && document.activeElement === histTab;
  tabKey(histTab, 'ArrowLeft');
  const leftOk = currentLeftTab() === 'note' && document.activeElement === noteTab;
  tabKey(noteTab, 'Home');
  const homeOk = currentLeftTab() === 'stmt' && document.activeElement === stmtTab;
  tabKey(stmtTab, 'End');
  const endOk = currentLeftTab() === 'hist' && document.activeElement === histTab;
  switchLeftTab('note');
  const rovingKeysOk = rovingOk && rightOk && leftOk && homeOk && endOk;
  const tplBtn = document.getElementById('tplbtn');
  const tplBefore = tplBtn.getAttribute('aria-expanded');
  toggleTemplates();
  await waitUntil(() => tplBtn.getAttribute('aria-expanded') === 'true');
  const tplOpenAria = tplBtn.getAttribute('aria-expanded');
  toggleTemplates();
  await waitUntil(() => tplBtn.getAttribute('aria-expanded') === 'false');
  const tplOk = tplBefore === 'false' && tplOpenAria === 'true' && tplBtn.getAttribute('aria-expanded') === 'false';
  ck('读屏可见状态', verdictLive && pressedOk && diffOk && tagOk && tabOk && rovingKeysOk && tplOk,
     '判定live' + verdictLive + ' 状态' + pressedOk + ' 难度' + diffOk + ' 考点' + tagOk + ' 页签' + tabOk + ' 键盘页签' + rovingKeysOk + ' 模板' + tplOk);
  // ⑫ 说明面板的焦点管理：打开后焦点要进面板、Tab 不能跑到背后、关闭后焦点还给原处
  // （只做「能打开」「Esc 能关」是不够的：键盘/读屏用户会完全不知道该看哪里）
  // 必须 backToList：若当前有打开的题，switchTab('oj') 会停在解题页，列表元素不可聚焦
  backToList();
  const opener = document.getElementById('searchbox');
  opener.focus();
  const openerOk = document.activeElement === opener;
  toggleHelp();
  const hm = document.getElementById('helpmodal');
  const roleOk = hm && hm.getAttribute('role') === 'dialog' && hm.getAttribute('aria-modal') === 'true';
  const focusIn = hm && hm.contains(document.activeElement);
  let trapOk = false;
  if (hm) {
    const hb = hm.querySelectorAll('button');
    const lastB = hb[hb.length - 1];
    lastB.focus();
    lastB.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    trapOk = hm.contains(document.activeElement);
  }
  toggleHelp(false);
  const returned = document.activeElement === opener;
  ck('说明面板焦点', !!openerOk && !!roleOk && !!focusIn && trapOk && returned,
     '打开' + openerOk + ' 语义' + roleOk + ' 移入' + focusIn + ' 陷阱' + trapOk + ' 归还' + returned);
  // ⑫ 列表键盘可达：整张表只占 1 个 Tab 位，行内 ↑/↓ 移动、Enter 打开
  // 回到列表后，获取当前表格里的行供焦点和键盘操作。
  backToList();
  const rowAt = i => listBox.querySelectorAll('tr.prow')[i];
  const tabbable = Array.prototype.slice.call(document.querySelectorAll('#setlist tr.prow')).filter(r => r.tabIndex >= 0).length;
  // 先确认此刻在列表页（否则后面的 Enter 断言会被「本来就在解题页」蒙混过去）
  const onList = document.getElementById('solvepage').classList.contains('hidden');
  rowAt(0).focus();
  const focused0 = document.activeElement === rowAt(0);
  rowAt(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  const movedDown = document.activeElement === rowAt(1);
  const stillOne = Array.prototype.slice.call(document.querySelectorAll('#setlist tr.prow')).filter(r => r.tabIndex >= 0).length === 1;
  const beforeEnter = document.getElementById('solvepage').classList.contains('hidden');
  const enterRendered = await waitForRender(() => {
    rowAt(1).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  }, historyBox);
  const listOpened = beforeEnter && enterRendered && !document.getElementById('solvepage').classList.contains('hidden');
  ck('列表键盘可达', onList && tabbable === 1 && focused0 && movedDown && stillOne && listOpened,
     ' tab位' + tabbable + ' doc焦点' + document.hasFocus() + ' 聚焦' + focused0 + ' ↓' + movedDown + ' 唯一' + stillOne + ' Enter' + listOpened);
  // ⑫ 时长文案：150 分钟必须显示成「2 小时 30 分」，不能是「2.5 小时 30 分」
  // （模考是限时的，时长读错会影响交卷判断——这是真的踩过的 bug）
  switchTab('mock');
  const durSel = document.getElementById('mockdur');
  const opts = durSel ? Array.from(durSel.options).map(o => o.textContent) : [];
  const durBad = opts.filter(t => /\d+\.\d+\s*小时/.test(t));
  const durExpect = ['2 小时', '2 小时 30 分', '3 小时', '3 小时 30 分'];
  const durOk = opts.length === 4 && durExpect.every(t => opts.indexOf(t) >= 0) && durBad.length === 0;
  ck('时长文案', durOk, durOk ? opts.join(' / ') : '异常：' + opts.join(' / '));
  // ⑫ 布局：横扫所有视图，找「内容超出容器又滚不动」的元素（静默裁切，肉眼很难发现）
  const clipped = [];
  const scrollable = (el, axis) => {
    let p = el;
    while (p && p !== document.documentElement) {
      const v = axis === 'x' ? getComputedStyle(p).overflowX : getComputedStyle(p).overflowY;
      if (v === 'auto' || v === 'scroll') return true;
      p = p.parentElement;
    }
    return false;
  };
  const scanClip = label => {
    document.querySelectorAll('body *').forEach(el => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      if (el.clientWidth === 0 || el.clientHeight === 0) return;
      const ox = el.scrollWidth - el.clientWidth, oy = el.scrollHeight - el.clientHeight;
      if (ox > 2 && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll' && !scrollable(el, 'x')) clipped.push(label + ' X:' + el.tagName + '.' + String(el.className).slice(0, 14) + '+' + ox);
      if (oy > 2 && cs.overflowY !== 'auto' && cs.overflowY !== 'scroll' && !scrollable(el, 'y')) clipped.push(label + ' Y:' + el.tagName + '.' + String(el.className).slice(0, 14) + '+' + oy);
    });
  };
  await document.fonts.ready;
  switchTab('oj'); scanClip('列表');
  setDiffFilter('hard'); scanClip('列表筛选'); setDiffFilter('all');
  await openProblem('2025-3'); scanClip('题面');
  switchLeftTab('ref');
  const rd = document.getElementById('refdetails');
  if (rd) await waitForRender(() => { rd.open = true; }, rd);
  scanClip('题解');
  switchLeftTab('note'); scanClip('笔记');
  switchLeftTab('hist'); scanClip('记录');
  switchLeftTab('stmt');
  document.getElementById('runcard').open = true; scanClip('自测');
  document.getElementById('runcard').open = false;
  toggleTemplates(); scanClip('模板'); toggleTemplates();
  for (const t of ['wrong', 'mock', 'stats', 'links']) {
    if (t === 'stats') await waitForRender(() => switchTab(t), sbox);
    else switchTab(t);
    scanClip(t);
  }
  toggleHelp(); scanClip('帮助'); toggleHelp(false);
  ck('布局无裁切', clipped.length === 0, clipped.length ? clipped.slice(0, 3).join(' | ') : '11 个视图均无静默裁切');
  // 模拟服务器响应乱序，并通过正常按钮和快捷键检查题目与操作的绑定。
  const byId = id => document.getElementById(id);
  const editValue = (id, value) => {
    const field = byId(id);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const deferred = () => {
    let resolve, reject;
    const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
    return { promise, resolve, reject };
  };
  const raceFetch = window.fetch;

  switchTab('oj');
  const draftA = savedEditText('draft-2020a1'), draftB = savedEditText('draft-2020a2');
  const codeA = 'int main(){ return 11; }', codeB = 'int main(){ return 22; }';
  setEditFixture('draft-2020a1', codeA);
  setEditFixture('draft-2020a2', codeB);
  await openProblem('2020a1');
  const holdOpen = deferred(), attempted = [];
  window.fetch = (url, init) => {
    if (url === '/api/problem/2020a2') return holdOpen.promise;
    if (/^\/api\/(?:submit|run)\//.test(url)) {
      attempted.push({ url, code: JSON.parse(init.body).code });
      return Promise.resolve(Response.json({ verdict: 'AC', cases: [], ok: true, saved: true, output: '' }));
    }
    if (String(url).includes('submission_id=state-probe')) {
      attempted.push({ url });
      return Promise.resolve(Response.json({ submission_id: 'state-probe', code: 'int main(){}', verdict: 'AC' }));
    }
    return raceFetch(url, init);
  };
  let during = 0, blockedControls = false, reopened = false, rightSubmit = false;
  try {
    const opening = openProblem('2020a2');
    blockedControls = byId('submitbtn').disabled && byId('runbtn').disabled && byId('pview').getClientRects().length === 0;
    byId('submitbtn').click();
    byId('runbtn').click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 's', altKey: true, bubbles: true, cancelable: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', altKey: true, bubbles: true, cancelable: true }));
    await restoreCode('state-probe');
    during = attempted.length;
    holdOpen.resolve(await raceFetch('/api/problem/2020a2'));
    await opening;
    reopened = byId('pview').getClientRects().length > 0 && byId('code').value === codeB &&
      !byId('submitbtn').disabled && !byId('runbtn').disabled;
    await waitForRender(submitCode, listBox, historyBox);
    rightSubmit = attempted.at(-1)?.url === '/api/submit/2020a2' && attempted.at(-1)?.code === codeB;
  } finally {
    window.fetch = raceFetch;
    setEditFixture('draft-2020a1', draftA);
    setEditFixture('draft-2020a2', draftB);
  }
  ck('慢切题锁定题目操作', blockedControls && during === 0 && reopened && rightSubmit,
     '控件锁定' + blockedControls + ' 加载中请求' + during + ' 新草稿就绪' + reopened + ' 提交到正确题目' + rightSubmit);

  await openProblem('2020a1');
  const lateOpen = deferred(), lateError = deferred();
  window.fetch = (url, init) => url === '/api/problem/2020a2' ? lateOpen.promise :
    url === '/api/problem/2020a3' ? lateError.promise : raceFetch(url, init);
  let ignoredOpen = false, ignoredError = false;
  try {
    const abandoned = openProblem('2020a2');
    document.getElementById('problem-back').click();
    const afterLeave = byId('ptitle').textContent;
    lateOpen.resolve(await raceFetch('/api/problem/2020a2'));
    await abandoned;
    ignoredOpen = byId('solvepage').classList.contains('hidden') && byId('ptitle').textContent === afterLeave;
    const obsolete = openProblem('2020a3');
    await openProblem('2020a1');
    lateError.reject(new TypeError('late response'));
    await obsolete;
    ignoredError = !byId('netbar') && byId('ptitle').textContent.startsWith('2020a1');
  } finally {
    window.fetch = raceFetch;
    await loadList();
  }
  backToList();
  await openProblem('2020a1');
  const pendingRoute = deferred();
  let holdRoute = true;
  const showing = id => location.hash === '#' + id && byId('ptitle').textContent.startsWith(id) && !byId('submitbtn').disabled;
  window.fetch = (url, init) => {
    if (url === '/api/problem/2020a2' && holdRoute) {
      holdRoute = false;
      return pendingRoute.promise;
    }
    return raceFetch(url, init);
  };
  let browserNavigation = false;
  try {
    const opening = openProblem('2020a2');
    history.back();
    const backReady = await waitUntil(() => showing('2020a1'));
    pendingRoute.resolve(await raceFetch('/api/problem/2020a2'));
    await opening;
    const stillOnA = showing('2020a1');
    history.forward();
    browserNavigation = backReady && stillOnA && await waitUntil(() => showing('2020a2'));
  } finally {
    window.fetch = raceFetch;
  }
  ck('离开后丢弃旧开题响应', ignoredOpen && ignoredError && browserNavigation,
     '返回后忽略旧内容' + ignoredOpen + ' 切题后忽略旧报错' + ignoredError + ' 浏览器前进后退' + browserNavigation);

  await openProblem('2020a1');
  const oldSubmit = deferred(), oldRun = deferred();
  window.fetch = (url, init) => url === '/api/submit/2020a1' ? oldSubmit.promise :
    url === '/api/run/2020a1' ? oldRun.promise : raceFetch(url, init);
  let isolatedResults = false;
  try {
    const submitting = submitCode(), running = runCustom();
    backToList();
    await openProblem('2020a1');
    const verdictBefore = byId('verdictbox').textContent, runBefore = byId('customout').textContent;
    oldSubmit.resolve(Response.json({ verdict: 'AC', cases: [], saved: true }));
    oldRun.resolve(Response.json({ ok: true, out: '旧自测结果', exit_code: 0, ms:1, cached:true }));
    await Promise.all([submitting, running]);
    isolatedResults = byId('verdictbox').textContent === verdictBefore && byId('customout').textContent === runBefore &&
      !byId('runbtn').disabled && !byId('submitbtn').disabled;
  } finally {
    window.fetch = raceFetch;
    await loadList();
  }
  ck('切回同题隔离旧判题和自测', isolatedResults, '重开后旧结果未覆盖编辑区' + isolatedResults);

  async function historyRefreshScenario(holdDetail){
    const id = '2020a1';
    await openProblem(id);
    const oldDetail = await apiGet('/api/problem/' + id);
    const oldStatus = await apiGet('/api/problems');
    const nextTotal = (oldStatus.status[id]?.total_attempts ?? oldDetail.history.length) + 1;
    const record = {submission_id:'refresh-probe', verdict:'AC', time:Date.now(), has_code:true};
    const added = [record, ...oldDetail.history].slice(0, 50);
    const finished = deferred(), opened = deferred();
    let saved = false, reopening = false, historyRequests = 0, posts = 0;
    window.fetch = (url, init) => {
      if (url === '/api/submit/' + id){ posts++; return finished.promise; }
      if (url === '/api/problem/' + id && reopening && holdDetail) return opened.promise;
      if (url === '/api/history/' + id + '?brief=1' && saved) {
        historyRequests++;
        return Promise.resolve(Response.json(added));
      }
      if (url === '/api/problems' && saved) {
        return Promise.resolve(Response.json({...oldStatus, status:{
          ...oldStatus.status, [id]:{...oldStatus.status[id], total_attempts:nextTotal}
        }}));
      }
      return raceFetch(url, init);
    };
    try {
      const submission = submitCode();
      backToList();
      reopening = true;
      const opening = openProblem(id);
      if (!holdDetail) await opening;
      saved = true;
      finished.resolve(Response.json({verdict:'AC', saved:true, recorded:true, cases:[]}));
      await submission;
      const totalUpdated = await waitUntil(() => triesOf(id) === nextTotal);
      const readyGuard = !holdDetail || historyRequests === 0;
      opened.resolve(Response.json(oldDetail));
      await opening;
      const fresh = await waitUntil(() => !!historyBox.querySelector('[data-submission-id="refresh-probe"]'));
      return posts === 1 && totalUpdated && readyGuard && fresh && historyRequests === 1 &&
        byId('ltab-hist-btn').textContent === '提交记录' + nextTotal && !byId('verdictbox').textContent;
    } finally {
      window.fetch = raceFetch;
      await loadList();
      await openProblem(id);
    }
  }
  const refreshedReady = await historyRefreshScenario(false), refreshedLoading = await historyRefreshScenario(true);
  ck('判题结束刷新重开的原题记录', refreshedReady && refreshedLoading,
     '原题已打开' + refreshedReady + ' 原题加载中' + refreshedLoading);

  // 判题生命周期必须独立于题目页面。让提交在切到统计或错题本以后才返回。
  const overviewProblem = '2020a3';
  const catalog = await apiGet('/api/problems');
  const statsBeforeSubmit = await apiGet('/api/stats');
  const baseStatus = {...catalog.status};
  delete baseStatus[overviewProblem];
  async function checkOverviewAfterSubmit(tab){
    let committed = false;
    const reply = deferred();
    const beforeCount = statsBeforeSubmit.total_subs;
    const box = tab === 'stats' ? sbox : byId('wrongbox');
    window.fetch = (url, init) => {
      if (url === '/api/submit/' + overviewProblem) return reply.promise;
      if (url === '/api/problems') {
        const status = {...baseStatus};
        if (committed) status[overviewProblem] = {verdict:'WA', attempts:1, total_attempts:1};
        return Promise.resolve(Response.json({...catalog, status}));
      }
      if (url === '/api/stats') return Promise.resolve(Response.json({
        ...statsBeforeSubmit, total_subs:beforeCount + Number(committed)
      }));
      return raceFetch(url, init);
    };
    const showSubmission = () => [...box.querySelectorAll('.wrow b')].some(el => el.textContent.startsWith(overviewProblem + ' ·'));
    try {
      await loadList();
      await openProblem(overviewProblem);
      const submission = submitCode();
      const loaded = await waitForRender(() => switchTab(tab), box);
      const countText = () => sbox.querySelector('#stats-submissions')?.textContent;
      const initial = tab === 'stats' ? countText() === String(beforeCount) : !showSubmission();
      const backup = sbox.querySelector('input[type=file]');
      committed = true;
      reply.resolve(Response.json({verdict:'WA', recorded:true, saved:true, cases:[]}));
      await submission;
      const refreshed = await waitUntil(tab === 'stats' ? () => countText() === String(beforeCount + 1) : showSubmission, 2500);
      return loaded && initial && refreshed && (tab !== 'stats' || (backup && backup.isConnected));
    } finally {
      reply.resolve(Response.json({verdict:'IE', recorded:false, cases:[]}));
      window.fetch = raceFetch;
      await loadList();
    }
  }
  const overviewUpdated = await checkOverviewAfterSubmit('stats');
  const mistakesUpdated = await checkOverviewAfterSubmit('wrong');
  ck('判题入档后已打开的统计与错题本更新', overviewUpdated && mistakesUpdated,
     '更新统计并保留备份控件' + overviewUpdated + ' 更新错题本' + mistakesUpdated);

  const listSnapshot = await apiGet('/api/problems');
  const oldList = deferred(), newList = deferred();
  let listCalls = 0, newestTotal = 0, totalAfterOld = 0;
  const listReply = n => Response.json({ ...listSnapshot, status: {
    ...listSnapshot.status, '2020a1': { ...listSnapshot.status['2020a1'], total_attempts: n }
  } });
  window.fetch = (url, init) => url === '/api/problems' ? (++listCalls === 1 ? oldList : newList).promise : raceFetch(url, init);
  try {
    const first = loadList(), second = loadList();
    newList.resolve(listReply(72)); await second;
    newestTotal = triesOf('2020a1');
    oldList.resolve(listReply(71)); await first;
    totalAfterOld = triesOf('2020a1');
  } finally {
    window.fetch = raceFetch;
    await loadList();
  }
  ck('题库忽略交错的旧响应', newestTotal === 72 && totalAfterOld === 72, newestTotal + ' → ' + totalAfterOld);

  const retryRequest = deferred();
  let problemReads = 0, errorShown = false, retryLocked = false, retryOpened = false;
  window.fetch = (url, init) => {
    if (url !== '/api/problem/2020a2') return raceFetch(url, init);
    if (++problemReads === 1) return Promise.resolve(Response.json({ error:'本次加载失败' }, { status:503 }));
    return retryRequest.promise;
  };
  try {
    await openProblem('2020a2');
    const state = byId('problemstate');
    const retry = state.querySelector('button');
    errorShown = !!retry && state.textContent.includes('本次加载失败') && byId('submitbtn').disabled;
    retry?.click();
    retryLocked = problemReads === 2 && byId('submitbtn').disabled && byId('runbtn').disabled &&
      state.textContent.includes('正在加载') && byId('pview').classList.contains('hidden');
    retryRequest.resolve(await raceFetch('/api/problem/2020a2'));
    retryOpened = await waitUntil(() => showing('2020a2') && state.classList.contains('hidden'));
  } finally {
    window.fetch = raceFetch;
  }
  ck('题目加载失败可在原题重试', errorShown && retryLocked && retryOpened,
     '错误和重试入口' + errorShown + ' 重试期间锁定' + retryLocked + ' 原题恢复' + retryOpened);

  const noteA = savedEditText('note-2020a1'), noteB = savedEditText('note-2020a2');
  await openProblem('2020a1'); byId('ltab-note-btn').click();
  editValue('pnote', '快速返回之前');
  document.getElementById('problem-back').click();
  const savedOnReturn = savedEditText('note-2020a1') === '快速返回之前';
  await openProblem('2020a1');
  const backNote = byId('pnote').value === '快速返回之前';
  byId('ltab-note-btn').click();
  editValue('pnote', '直接换题之前');
  await openProblem('2020a2'); byId('ltab-note-btn').click();
  editValue('pnote', '第二题的笔记');
  await openProblem('2020a1');
  const switchedNote = byId('pnote').value === '直接换题之前';
  await openProblem('2020a2');
  const separateNote = byId('pnote').value === '第二题的笔记';
  byId('ltab-note-btn').click();
  editValue('pnote', '页面退出时的最后一稿');
  window.dispatchEvent(new Event('pagehide'));
  const savedOnPageHide = savedEditText('note-2020a2') === '页面退出时的最后一稿';
  await openProblem('2020a2');
  const restoredAfterPageHide = byId('pnote').value === '页面退出时的最后一稿';
  ck('离页事件触发笔记保存', savedOnPageHide && restoredAfterPageHide,
     '立即写入' + savedOnPageHide + ' 重开恢复' + restoredAfterPageHide);
  setEditFixture('note-2020a1', noteA); setEditFixture('note-2020a2', noteB);
  ck('返回或切题前保存笔记', savedOnReturn && backNote && switchedNote && separateNote,
     '立即保存' + savedOnReturn + ' 返回恢复' + backNote + ' 切题恢复' + switchedNote + ' 每题独立' + separateNote);

  // 两个页面从同一底稿各自保存，两个版本都能载入，也可以随备份带走。
  const conflictNote = 'note-2020a1', conflictDraft = 'draft-2020a1';
  const previousNote = savedEditText(conflictNote), previousDraft = savedEditText(conflictDraft);
  setEditFixture(conflictNote, '旧笔记'); setEditFixture(conflictDraft, '// 旧草稿');
  await openProblem('2020a1');
  byId('ltab-note-btn').click();
  const editingPeer = window.open(location.pathname + '#2020a1', 'verify-ui-conflict');
  let separateValues = false, savedCopies = false, recoveredCopies = false, exportedCopies = false;
  try {
    if (editingPeer && await waitUntil(() => editingPeer.document.getElementById('pnote')?.value === '旧笔记')){
      const peerDoc = editingPeer.document;
      peerDoc.getElementById('ltab-note-btn').click();
      editValue('pnote', '甲页笔记'); editValue('code', '// 甲页草稿');
      const editPeer = (id, value) => {
        const field = peerDoc.getElementById(id);
        field.value = value;
        field.dispatchEvent(new editingPeer.Event('input', { bubbles:true }));
      };
      editPeer('pnote', '乙页笔记'); editPeer('code', '// 乙页草稿');
      const texts = key => editStore.read(key).versions.map(version => version.text).sort();
      savedCopies = await waitUntil(() => texts(conflictNote).join('|') === ['甲页笔记','乙页笔记'].sort().join('|') &&
        texts(conflictDraft).join('|') === ['// 甲页草稿','// 乙页草稿'].sort().join('|'));
      separateValues = byId('pnote').value === '甲页笔记' && byId('code').value === '// 甲页草稿' &&
        peerDoc.getElementById('pnote').value === '乙页笔记' && peerDoc.getElementById('code').value === '// 乙页草稿';
      const peerSeesBoth = await waitUntil(() => ['noteversions','draftversions'].every(id =>
        peerDoc.getElementById(id).textContent.includes('2 个保存版本')));
      backToList();
      await openProblem('2020a1');
      byId('ltab-note-btn').click();
      const beforeNote = byId('pnote').value, beforeDraft = byId('code').value;
      for (const id of ['noteversions','draftversions']){
        const details = byId(id);
        details.querySelector('summary').click();
        details.querySelector('button')?.click();
      }
      const recoveredNotes = new Set([beforeNote, byId('pnote').value]);
      const recoveredDrafts = new Set([beforeDraft, byId('history-code-text').value]);
      closeHistoryCode();
      recoveredCopies = peerSeesBoth && recoveredNotes.has('甲页笔记') && recoveredNotes.has('乙页笔记') &&
        recoveredDrafts.has('// 甲页草稿') && recoveredDrafts.has('// 乙页草稿');
      const backupKeys = Object.keys(studyBackup.collect()?.data || {});
      exportedCopies = [conflictNote, conflictDraft].every(key =>
        backupKeys.filter(name => OJEditVersions.versionBase(name) === key).length === 2);
    }
  } finally {
    editingPeer?.close();
    window.focus();
    backToList();
    setEditFixture(conflictNote, previousNote); setEditFixture(conflictDraft, previousDraft);
  }
  ck('同题双标签页保留笔记和草稿', separateValues && savedCopies && recoveredCopies && exportedCopies,
     '各页保留编辑' + separateValues + ' 两份都存' + savedCopies + ' 重开可切换' + recoveredCopies + ' 备份保留' + exportedCopies);

  // 两个真实同源标签页共享存储。连续点击两条链接，第二次点击时旧页可能还未收到事件。
  switchTab('links');
  clearLinkDone();
  await loadLinks();
  const linkRows = doc => Array.from(doc.querySelectorAll('#linksbox .lwrap'));
  const urls = doc => linkRows(doc).map(row => row.querySelector('a').getAttribute('href'));
  const marked = (doc, url) => linkRows(doc).some(row => row.querySelector('a').getAttribute('href') === url && row.classList.contains('done'));
  const [urlA, urlB, oldUrl] = urls(document);
  localStorage.setItem('linkDone', JSON.stringify({ [oldUrl]: true }));
  await loadLinks();
  const oldMark = marked(document, oldUrl);
  const secondTab = window.open(location.pathname + '#links', 'verify-ui-plan');
  let bothMarks = false, undoKept = false, exportOk = false, clearOk = false;
  try {
    if (secondTab && new Set([urlA, urlB, oldUrl]).size === 3 &&
        await waitUntil(() => linkRows(secondTab.document).length >= 3)) {
      linkRows(secondTab.document)[0].querySelector('button').click();
      linkRows(document)[1].querySelector('button').click();
      bothMarks = await waitUntil(() => [document, secondTab.document].every(doc => [urlA, urlB, oldUrl].every(url => marked(doc, url))), 2500);
      if (bothMarks) {
        linkRows(secondTab.document)[2].querySelector('button').click();
        undoKept = await waitUntil(() => [document, secondTab.document].every(doc => !marked(doc, oldUrl) && marked(doc, urlA) && marked(doc, urlB)), 2500);
        const exportedMarks = JSON.parse(studyBackup.collect()?.data?.linkDone || '{}');
        exportOk = !exportedMarks[oldUrl] && !!exportedMarks[urlA] && !!exportedMarks[urlB];
        clearLinkDone();
        clearOk = await waitUntil(() => [document, secondTab.document].every(doc => linkRows(doc).every(row => !row.classList.contains('done'))), 2500);
      }
    }
  } finally {
    if (secondTab) secondTab.close();
    window.focus();
    clearLinkDone();
    await loadLinks();
  }
  ck('两标签页各自勾选不互相覆盖', oldMark && bothMarks && undoKept && exportOk && clearOk,
     '旧进度' + oldMark + ' 同时保留' + bothMarks + ' 单项取消' + undoKept + ' 导出' + exportOk + ' 清空同步' + clearOk);

  const template = linksBox.querySelector('details'), tickStable = linksBox.querySelector('.ltick');
  const beforeTotal = byId('link-total')?.textContent;
  let linkFetches = 0, checked = false, unchecked = false, keptFocus = false, keptTemplate = false;
  window.fetch = (url, init) => {
    if (url === '/api/links') linkFetches++;
    return raceFetch(url, init);
  };
  try {
    template?.querySelector('summary')?.click();
    tickStable?.focus();
    tickStable?.click();
    checked = tickStable?.getAttribute('aria-pressed') === 'true' && byId('link-total')?.textContent !== beforeTotal;
    keptFocus = document.activeElement === tickStable;
    tickStable?.click();
    unchecked = tickStable?.getAttribute('aria-pressed') === 'false' && byId('link-total')?.textContent === beforeTotal;
    keptFocus = keptFocus && document.activeElement === tickStable;
    keptTemplate = template?.isConnected && template.open && linksBox.querySelector('details') === template;
  } finally { window.fetch = raceFetch; }
  ck('勾选保留焦点和模板展开状态', checked && unchecked && keptFocus && keptTemplate && linkFetches === 0,
     '可勾选' + checked + ' 可取消' + unchecked + ' 焦点' + keptFocus + ' 展开' + keptTemplate + ' 重取链接 ' + linkFetches + ' 次');

  // 两个真实标签页分别模拟判题和阅读。判题响应只在自检页面内生成，避免单独跑 UI 时写入练习记录。
  const wrongId = '2020a3';
  const wrongFetch = window.fetch;
  const wrongCatalog = await apiGet('/api/problems');
  const wrongStatus = {...wrongCatalog.status};
  delete wrongStatus[wrongId];
  let peerVerdict, wrongReads = 0;
  let rowOnEntry = false, rowGoneOnFocus = false, wrongSyncError = '';
  let wrongFocusable = false, wrongFocusKept = false, wrongButtonOpens = false, focusReturnsToNav = false;
  const wrongHasRow = () => [...document.querySelectorAll('#wrongbox .wrow b')]
    .some(row => row.textContent.startsWith(wrongId + ' ·'));
  switchTab('stats');
  const wrongPeer = window.open(location.pathname + '#' + wrongId, 'verify-ui-wrong-refresh');
  let peerStatsUpdated = false, sameBackupControls = false;
  try {
    if (!wrongPeer || !await waitUntil(() => wrongPeer.document.getElementById('submitbtn')?.disabled === false &&
      wrongPeer.document.getElementById('bartitle').textContent.startsWith(wrongId + ' ·'), 9000)) {
      throw new Error('提交标签页没有就绪');
    }
    const peerFetch = wrongPeer.fetch;
    const statsFixture = await apiGet('/api/stats');
    let submitting = 'WA', peerAttempts = 0;
    wrongPeer.fetch = (url, init) => {
      if (url !== '/api/submit/' + wrongId) return peerFetch(url, init);
      peerVerdict = {
        verdict:submitting, attempts:++peerAttempts, total_attempts:peerAttempts, ever_ac:submitting === 'AC'
      };
      return Promise.resolve(Response.json({verdict:submitting, recorded:true, saved:true, cases:[]}));
    };
    window.fetch = (url, init) => {
      if (url === '/api/stats') return Promise.resolve(Response.json({
        ...statsFixture, total_subs:statsFixture.total_subs + peerAttempts
      }));
      if (url !== '/api/problems') return wrongFetch(url, init);
      wrongReads++;
      const status = {...wrongStatus};
      if (peerVerdict) status[wrongId] = peerVerdict;
      return Promise.resolve(Response.json({...wrongCatalog,status}));
    };
    wrongPeer.document.getElementById('code').value = 'int main(){return 0;}';
    await wrongPeer.submitCode();
    const beforeEntry = wrongReads;
    document.getElementById('tab-wrong').click();
    rowOnEntry = await waitUntil(() => wrongReads > beforeEntry && wrongHasRow());

    const wrongCard = () => document.querySelector('#wrongbox [data-problem-id="' + wrongId + '"]');
    const card = wrongCard();
    card?.focus();
    wrongFocusable = card?.tagName==='BUTTON' && card.tabIndex===0 && document.activeElement===card;
    await loadList();
    wrongFocusKept = document.activeElement===wrongCard() && !!wrongCard();
    wrongCard()?.click();
    wrongButtonOpens = await waitUntil(() => problemNavigation.ready && problemNavigation.problemId===wrongId);
    switchTab('wrong');
    await loadList();
    wrongCard()?.focus();

    submitting = 'AC';
    await wrongPeer.submitCode();
    const beforeFocus = wrongReads;
    window.dispatchEvent(new Event('focus'));
    rowGoneOnFocus = await waitUntil(() => wrongReads > beforeFocus && !wrongHasRow());
    focusReturnsToNav = document.activeElement===byId('tab-wrong');

    await waitForRender(() => switchTab('stats'), sbox);
    const shownCount = () => byId('stats-submissions')?.textContent;
    const before = statsFixture.total_subs + peerAttempts;
    const fileInput = sbox.querySelector('input[type=file]');
    const importButton = byId('backup-import');
    importButton?.focus();
    const initial = shownCount() === String(before);
    await wrongPeer.submitCode();
    window.dispatchEvent(new Event('focus'));
    peerStatsUpdated = initial && await waitUntil(() => shownCount() === String(before + 1));
    sameBackupControls = !!fileInput && fileInput === sbox.querySelector('input[type=file]') &&
      !!importButton && importButton === byId('backup-import') && document.activeElement === importButton;
  } catch (error) { wrongSyncError = error.message; }
  finally {
    window.fetch = wrongFetch;
    wrongPeer?.close();
    window.focus();
    await loadList();
  }
  ck('跨标签页提交后错题本重新读取', rowOnEntry && rowGoneOnFocus,
     '进入时出现新错题' + rowOnEntry + ' 回焦后移除已过题' + rowGoneOnFocus + ' ' + wrongSyncError);

  ck('错题按钮聚焦、刷新与打开', wrongFocusable && wrongFocusKept && wrongButtonOpens && focusReturnsToNav,
     '可聚焦' + wrongFocusable + ' 原条目焦点' + wrongFocusKept + ' 可打开' + wrongButtonOpens + ' 移除后导航焦点' + focusReturnsToNav);

  ck('跨标签页提交后切回统计刷新', peerStatsUpdated && sameBackupControls,
     '累计计数更新' + peerStatsUpdated + ' 文件控件与焦点保留' + sameBackupControls + ' ' + wrongSyncError);

  // 新场次固定题号，失败和无效成绩单都留下同一场次供重试。
  const rosterStorage = Object.fromEntries(['mock','mockHistory','mockSummary'].map(key => [key,lsGet(key)]));
  const rosterFetch = window.fetch;
  const rosterSet = '2020-套一';
  const frozenCatalog = await apiGet('/api/problems');
  const addition = {...frozenCatalog.problems.find(p=>p.set===rosterSet),id:'zz-frozen-new'};
  const rosterCalls = [];
  let blockedBeforeStart = false, offeredFullCount = false;
  let openRoster = false, frozenList = false, badStayed = false, shortStayed = false, repairedRoster = false, rosterError = '';
  try {
    lsDel('mock');
    switchTab('mock');
    const setButton = '#mockbox button[data-set="' + rosterSet + '"]';
    const startButton = '#mockbox button[onclick="startMock()"]';
    const ids = frozenCatalog.problems.filter(problem=>problem.set===rosterSet).map(problem=>problem.id);
    window.fetch = (url, init) => {
      if (url==='/api/problems') return Promise.resolve(Response.json({
        ...frozenCatalog, problems:frozenCatalog.problems.filter(problem=>problem.id !== ids[1])
      }));
      if (url==='/api/mock/start') return Promise.resolve(Response.json({error:ids[1]+' 缺少测试数据'}, {status:409}));
      return rosterFetch(url, init);
    };
    await loadList();
    renderMock();
    offeredFullCount = document.querySelector(setButton)?.querySelector('small')?.textContent.trim() === ids.length + ' 题';
    document.querySelector(setButton).click();
    document.querySelector(startButton).click();
    blockedBeforeStart = await waitUntil(() => !getMock() && byId('mockbox').querySelector('[role="alert"]')?.textContent.includes(ids[1]));
    window.fetch = rosterFetch;
    document.querySelector(startButton).click();
    await waitUntil(() => !!getMock());
    const initial = getMock();
    openRoster = ids.length > 1 && !!initial?.sessionId && JSON.stringify(initial.problemIds)===JSON.stringify(ids);
    window.fetch = (url, init) => {
      if (url==='/api/problems') return Promise.resolve(Response.json({...frozenCatalog,problems:[...frozenCatalog.problems,addition]}));
      if (url!=='/api/mock/summary') return rosterFetch(url, init);
      const body = JSON.parse(init.body);
      rosterCalls.push(body);
      if (rosterCalls.length===1) return Promise.resolve(Response.json({error:ids[1]+' 的题目文件有问题'}, {status:409}));
      const chosen = rosterCalls.length===2 ? ids.slice(0,1) : ids;
      const rows = chosen.map(id=>({id,title:id,attempts:0,ac:false}));
      return Promise.resolve(Response.json({
        sessionId:body.sessionId,set:body.set,start:body.start,end:body.end,rows,total:rows.length,acCount:0
      }));
    };
    await loadList();
    frozenList = PROBS.some(p=>p.id===addition.id) && sessionProblems().map(p=>p.id).join(',')===ids.join(',');
    await endMock();
    const cutoff = getMock()?.end;
    badStayed = cutoff===rosterCalls[0]?.end && document.getElementById('mockbox').textContent.includes(ids[1]);
    await endMock();
    shortStayed = !!getMock() && getMock().end===cutoff && /成绩单与开考题目/.test(document.getElementById('mockbox').textContent);
    await endMock();
    repairedRoster = !getMock() && rosterCalls.length===3 && rosterCalls.every(call=>
      call.sessionId===initial.sessionId && call.end===cutoff && JSON.stringify(call.problemIds)===JSON.stringify(ids)) &&
      getMockHistory().some(entry=>entry.sessionId===initial.sessionId && entry.total===ids.length);
  } catch (error) { rosterError = error.message; }
  finally {
    window.fetch = rosterFetch;
    for (const [key,value] of Object.entries(rosterStorage)) setStorage(key, value);
    switchTab('oj');
    await loadList();
  }
  ck('坏题阻止开考并显示题号', offeredFullCount && blockedBeforeStart && openRoster,
     '仍显示整套题数' + offeredFullCount + ' 阻止开考并指出坏题' + blockedBeforeStart +
     ' 修复后用完整题单' + openRoster + ' ' + rosterError);
  ck('模考固定清单且坏题保留场次', openRoster && frozenList && badStayed && shortStayed && repairedRoster,
     '开考冻结' + openRoster + ' 新增题排除' + frozenList + ' 坏题可重试' + badStayed +
     ' 拒绝缩水成绩' + shortStayed + ' 原时间复原' + repairedRoster + ' ' + rosterError);

  const receiptId = '2020a1';
  const receiptFetch = window.fetch;
  const pausedReceipt = deferred();
  let inStatsReceipt = false, reopenedReceipt = false, dismissedReceipt = false, receiptError = '';
  try {
    await openProblem(receiptId);
    window.fetch = (url,init) => url==='/api/submit/'+receiptId ? pausedReceipt.promise : receiptFetch(url,init);
    const posting = submitCode();
    switchTab('stats');
    pausedReceipt.resolve(Response.json({verdict:'AC',saved:false,recorded:false,cases:[]}));
    await posting;
    const receipt = byId('submitreceipt'), text = byId('submitreceipttext');
    const showsFailure = () => !receipt.classList.contains('hidden') && [receiptId,'AC','未保存'].every(value=>text.textContent.includes(value));
    inStatsReceipt = showsFailure() && !byId('view-stats').classList.contains('hidden');
    await openProblem(receiptId);
    reopenedReceipt = showsFailure() && !byId('verdictbox').textContent;
    receipt.querySelector('button').click();
    dismissedReceipt = receipt.classList.contains('hidden');
  } catch (error) { receiptError = error.message; }
  finally { window.fetch = receiptFetch; dismissSubmitReceipt(); }
  ck('离开原题后保留保存失败回执', inStatsReceipt && reopenedReceipt && dismissedReceipt,
     '统计页显示' + inStatsReceipt + ' 重开原题仍可见' + reopenedReceipt + ' 可关闭' + dismissedReceipt + ' ' + receiptError);

  const practiceAndMockPosts = [];
  const recoverCalls = [];
  const recoveryStorage = Object.fromEntries(['mock','mockHistory','mockSummary'].map(key => [key,lsGet(key)]));
  let scopedPosts = false, pendingReceipt = false, waitingScore = false, recoveredScore = false, mockRecoveryError = '';
  try {
    lsDel('mock');
    window.fetch = (url, init) => {
      if (url !== '/api/submit/' + receiptId) return receiptFetch(url, init);
      const body = JSON.parse(init.body);
      practiceAndMockPosts.push(body);
      return Promise.resolve(Response.json(body.sessionId
        ? {verdict:'AC',saved:false,recorded:false,mockPending:true,cases:[]}
        : {verdict:'IE',saved:true,recorded:false,cases:[]}));
    };
    await openProblem(receiptId);
    await submitCode();
    switchTab('mock');
    mockSel = '2020-套一';
    await startMock();
    const session = getMock();
    await openProblem(receiptId);
    await submitCode();
    scopedPosts = !!session?.sessionId && practiceAndMockPosts.length===2 &&
      practiceAndMockPosts[0].sessionId===undefined && practiceAndMockPosts[1].sessionId===session.sessionId;
    pendingReceipt = /AC.*尚未入档.*重试结算/.test(byId('verdictbox').textContent);
    switchTab('mock');
    pendingReceipt &&= byId('submitreceipttext').textContent.includes(receiptId) &&
      /本场已保留这次提交/.test(byId('submitreceipttext').textContent);
    const cutoff = session.start;
    const submitProbe = window.fetch;
    window.fetch = (url, init) => {
      if (url !== '/api/mock/summary') return submitProbe(url, init);
      const body = JSON.parse(init.body);
      recoverCalls.push(body);
      if (recoverCalls.length===1) return Promise.resolve(Response.json({
        error:receiptId+' 的提交尚未入档，请恢复提交记录的写入后重试结算。', sessionId:session.sessionId, end:cutoff
      }, {status:409}));
      const rows = session.problemIds.map(id=>({id,title:id,ac:id===receiptId,attempts:id===receiptId?1:0}));
      return Promise.resolve(Response.json({
        sessionId:session.sessionId,set:session.set,start:session.start,end:cutoff,rows,total:rows.length,acCount:1
      }));
    };
    await endMock();
    waitingScore = getMock()?.end===cutoff && getMock()?.sessionId===session.sessionId &&
      byId('mockbox').querySelector('[role="alert"]')?.textContent.includes(receiptId) &&
      !getMockHistory().some(sum=>sum.sessionId===session.sessionId);
    await endMock();
    recoveredScore = !getMock() && recoverCalls[1]?.end===cutoff &&
      getMockHistory().some(sum=>sum.sessionId===session.sessionId && sum.acCount===1) &&
      byId('submitreceipt').classList.contains('hidden');
  } catch (error) { mockRecoveryError = error.message; }
  finally {
    window.fetch = receiptFetch;
    for (const [key,value] of Object.entries(recoveryStorage)) setStorage(key,value);
    dismissSubmitReceipt();
    switchTab('oj');
    await loadList();
  }
  ck('模考提交关联与待补记反馈', scopedPosts && pendingReceipt && waitingScore && recoveredScore,
     '仅模考携带场次' + scopedPosts + ' 判题回执' + pendingReceipt + ' 保留原截止' + waitingScore +
     ' 成绩恢复' + recoveredScore + ' ' + mockRecoveryError);

  let oversizedMessage = false, malformedMessage = false, submitOverviewReads = 0;
  try {
    await openProblem(receiptId);
    let missingVerdict = false;
    window.fetch = (url,init) => {
      if (url==='/api/submit/'+receiptId){
        return Promise.resolve(missingVerdict ? Response.json({ok:false}) :
          Response.json({error:'请求体过大，请精简代码'}, {status:413}));
      }
      if (url==='/api/problems') submitOverviewReads++;
      return receiptFetch(url,init);
    };
    await submitCode();
    oversizedMessage = /请求体过大，请精简代码/.test(byId('submitprog').textContent) && !byId('verdictbox').textContent;
    missingVerdict = true;
    await submitCode();
    malformedMessage = /没有返回有效的判题结果/.test(byId('submitprog').textContent) && !byId('verdictbox').textContent;
  } finally { window.fetch = receiptFetch; dismissSubmitReceipt(); }
  ck('提交请求错误直接显示原因', oversizedMessage && malformedMessage && submitOverviewReads===0,
     '413 显示原因' + oversizedMessage + ' 拒绝无效判题结果' + malformedMessage + ' 误刷新 ' + submitOverviewReads + ' 次');

  // 在真实浏览器配额下测试导入，让文件选择和自动刷新走正常入口。
  const restoreStorage = snapshot => {
    for (const key of OJEditVersions.storageKeys(localStorage)){
      if (!snapshot.has(key)) localStorage.removeItem(key);
    }
    for (const [key, value] of snapshot) localStorage.setItem(key, value);
    applyTheme(snapshot.get('theme') || 'light');
  };
  const snapshotStorage = () => new Map(OJEditVersions.storageKeys(localStorage).map(key => [key, localStorage.getItem(key)]));
  const backupStorageBefore = snapshotStorage();
  const editId = '2020a4';
  const quotaPeer = window.open(location.pathname + '#' + editId, 'verify-ui-backup-pending');
  const quotaPad = 'verify-ui-backup-quota-pad';
  const freshDraft = '// 待保存草稿\n//' + 'a'.repeat(65 * 1024);
  const freshNote = '待保存笔记\n' + 'b'.repeat(65 * 1024);
  let bothPending = false, exportNotice = false, themeImported = false, samePage = false, bothRecovered = false, bothSaved = false, pendingError = '';
  try {
    if (!quotaPeer || !await waitUntil(() => quotaPeer.document.getElementById('submitbtn')?.disabled === false &&
      quotaPeer.document.getElementById('bartitle').textContent.startsWith(editId + ' ·'), 9000)) {
      throw new Error('编辑标签页没有就绪');
    }
    const doc = quotaPeer.document;
    const field = name => doc.getElementById(name);
    const enter = (name, value) => {
      field(name).value = value;
      field(name).dispatchEvent(new quotaPeer.Event('input', {bubbles:true}));
    };
    enter('code', '// 已保存草稿');
    field('ltab-note-btn').click();
    enter('pnote', '已保存笔记');
    if (!await waitUntil(() => /已保存/.test(field('pnotestatus').textContent))) throw new Error('旧笔记没有保存');
    const used = [...snapshotStorage()].reduce((size, [key,value]) => size + key.length + value.length, 0);
    localStorage.setItem(quotaPad, 'x'.repeat(5 * 1024 * 1024 - used - 48 * 1024));
    enter('code', freshDraft);
    enter('pnote', freshNote);
    bothPending = await waitUntil(() =>
      /浏览器存储已满/.test(field('draftwarn').textContent) && /保存失败/.test(field('pnotestatus').textContent)) &&
      field('code').value === freshDraft && field('pnote').value === freshNote;

    const previousTheme = doc.documentElement.getAttribute('data-theme');
    const importedTheme = previousTheme === 'dark' ? 'light' : 'dark';
    field('tab-stats').click();
    if (!await waitUntil(() => doc.querySelector('#statsbox input[type=file]'))) throw new Error('备份入口没有加载');
    const clickAnchor = quotaPeer.HTMLAnchorElement.prototype.click;
    try {
      quotaPeer.HTMLAnchorElement.prototype.click = () => {};
      doc.querySelector('button[onclick="exportData()"]').click();
    } finally { quotaPeer.HTMLAnchorElement.prototype.click = clickAnchor; }
    exportNotice = /2 份待保存/.test(field('backupstatus').textContent);

    quotaPeer.confirm = () => true;
    const transfer = new quotaPeer.DataTransfer();
    transfer.items.add(new quotaPeer.File([
      JSON.stringify({app:'ecnu-oj',version:1,data:{theme:importedTheme}})
    ], 'test-theme.json', {type:'application/json'}));
    const picker = doc.querySelector('#statsbox input[type=file]');
    picker.files = transfer.files;
    picker.dispatchEvent(new quotaPeer.Event('change'));
    themeImported = await waitUntil(() => quotaPeer.document.documentElement.getAttribute('data-theme') === importedTheme);
    await new Promise(resolve => setTimeout(resolve, 1000));
    samePage = quotaPeer.document === doc && /本页保留 2 份/.test(field('backupstatus').textContent);
    if (samePage && await quotaPeer.openProblem(editId)){
      field('ltab-note-btn').click();
      bothRecovered = field('pnote').value === freshNote && field('code').value === freshDraft;
      localStorage.removeItem(quotaPad);
      field('draftwarn').querySelector('button').click();
      quotaPeer.backToList();
      bothSaved = savedEditText('note-' + editId) === freshNote && savedEditText('draft-' + editId) === freshDraft;
    }
  } catch (error) { pendingError = error.message; }
  finally {
    quotaPeer?.close();
    window.focus();
    restoreStorage(backupStorageBefore);
  }
  ck('导入设置保留待保存的笔记和草稿', bothPending && exportNotice && themeImported && samePage && bothRecovered && bothSaved,
     '真实配额' + bothPending + ' 导出提示' + exportNotice + ' 主题生效' + themeImported + ' 本页保留' + samePage +
     ' 切回恢复' + bothRecovered + ' 释放空间后保存' + bothSaved + ' ' + pendingError);

  let quotaReached = false, savedShorterNote = false, reopenedShorterNote = false, shrinkError = '';
  try {
    const noteKey = 'note-' + editId;
    setEditFixture(noteKey, null);
    if (!await openProblem(editId)) throw new Error('测试题未打开');
    byId('ltab-note-btn').click();
    const long = 'a'.repeat(512 * 1024);
    const shorter = long.slice(0, 256 * 1024);
    // 直接等本次自动保存发出的状态。大段文字布局繁忙时，短间隔轮询可能先于保存回调超时。
    editValue('pnote', long);
    const noteStatus = byId('pnotestatus');
    await new Promise((resolve,reject) => {
      const observer = new MutationObserver(() => {
        if (!/已保存|保存失败/.test(noteStatus.textContent)) return;
        clearTimeout(timer);
        observer.disconnect();
        resolve();
      });
      const timer = setTimeout(() => {
        observer.disconnect();
        reject(new Error('未收到自动保存结果，当前提示为' + noteStatus.textContent));
      }, 5000);
      observer.observe(noteStatus,{childList:true});
    });
    if (savedEditText(noteKey) !== long || noteStore.read(editId).pending){
      throw new Error('原笔记未完整入库，当前提示为' + noteStatus.textContent);
    }
    const used = [...snapshotStorage()].reduce((size, [key,value]) => size + key.length + value.length, 0);
    localStorage.setItem(quotaPad, 'x'.repeat(5 * 1024 * 1024 - used - 48 * 1024));
    try { localStorage.setItem(quotaPad + '-copy', shorter); }
    catch (error) { quotaReached = error.name === 'QuotaExceededError'; }
    finally { localStorage.removeItem(quotaPad + '-copy'); }

    editValue('pnote', shorter);
    backToList(); // 同页切题前即时保存，随后等待配额回退完成。
    savedShorterNote = await waitUntil(() => savedEditText(noteKey) === shorter && !noteStore.read(editId).pending);
    if (await openProblem(editId)){
      byId('ltab-note-btn').click();
      reopenedShorterNote = byId('pnote').value === shorter && /已保存/.test(byId('pnotestatus').textContent);
    }
  } catch (error) { shrinkError = error.message; }
  finally {
    localStorage.removeItem(quotaPad);
    await noteStore.flush(editId);
    backToList();
    restoreStorage(backupStorageBefore);
  }
  ck('浏览器配额接近上限仍可删短笔记', quotaReached && savedShorterNote && reopenedShorterNote,
     '额外副本确实放不下' + quotaReached + ' 删短已落盘' + savedShorterNote + ' 重开可见' + reopenedShorterNote + ' ' + shrinkError);

  let largeSaved = 0, largeExported = false, largeRecovered = false, deduplicated = false, largeError = '';
  try {
    localStorage.clear();
    const drafts = PROBS.slice(0, 8).map(p =>
      ['draft-' + p.id, 'int main(){}\n/* ' + p.id + ' ' + 'a'.repeat(384 * 1024) + ' */']);
    for (const [key, text] of drafts){
      editStore.open(key);
      if (editStore.save(key, text).ok) largeSaved++;
    }
    const file = studyBackup.exportFile();
    largeExported = file.text.length > 6 * 1024 * 1024;
    localStorage.clear();
    studyBackup.importText(file.text, () => true);
    largeRecovered = drafts.length === 8 && drafts.every(([key, text]) => savedEditText(key) === text);
    deduplicated = drafts.every(([key]) => localStorage.getItem(key) === null);
  } catch (error) { largeError = error.message; }
  finally { restoreStorage(backupStorageBefore); }
  ck('大备份在空白存储可恢复', largeSaved === 8 && largeExported && largeRecovered && deduplicated,
     '保存 ' + largeSaved + ' 份 导出含兼容副本' + largeExported + ' 全量回导' + largeRecovered + ' 去重' + deduplicated + ' ' + largeError);

  // 开考使用整张试卷，两个标签页各自保留练习条件。
  {
    const storage = snapshotStorage();
    const search = byId('searchbox'), order = byId('listsort');
    const savedFilters = {query:search.value, difficulty:diffFilter, status:statusFilter, tags:[...tagFilter], sort:listSort};
    const ids = doc => [...doc.querySelectorAll('#setlist tr.prow')].map(row => row.dataset.id).join(',');
    const confirmBefore = window.confirm;
    let peer, fullPaper = false, peerPaper = false, restoredFilters = false, peerRestored = false, error = '';
    try {
      window.confirm = () => true;
      lsDel('mock');
      switchTab('oj');
      backToList();
      const practice = PROBS.find(p => p.id === '2020a1');
      const status = {ac:'ac', at:'tried', no:'todo'}[statusOf(practice.id)];
      const tag = practice.tags[0];
      tagFilter.clear();
      toggleTag(tag);
      search.value = practice.id;
      setDiffFilter(practice.difficulty);
      setStatusFilter(status);
      order.value = 'difficulty';
      order.dispatchEvent(new Event('change'));
      if (ids(document) !== practice.id) throw new Error('练习筛选未生效');

      peer = window.open(location.pathname + location.search + '#oj', 'verify-ui-paper-filters');
      if (!peer || !await waitUntil(() => ids(peer.document))) throw new Error('另一标签页未就绪');
      const peerSearch = peer.document.getElementById('searchbox');
      peerSearch.value = '2020b1';
      peerSearch.dispatchEvent(new peer.Event('input'));
      if (ids(peer.document) !== '2020b1') throw new Error('另一标签页的练习筛选未生效');

      byId('tab-mock').click();
      document.querySelector('#mockbox [data-set="2023"]').click();
      document.querySelector('#mockbox [onclick="startMock()"]').click();
      const expected = '2023-1,2023-2,2023-3';
      fullPaper = await waitUntil(() => !!getMock() && problemNavigation.tab === 'oj' &&
        ids(document) === expected && search.getClientRects().length === 0);
      peerPaper = await waitUntil(() => ids(peer.document) === expected && !peerSearch.getClientRects().length);
      jumpToTags(['试卷里没有这个考点']);
      const paperStillVisible = ids(document) === expected;
      byId('tab-mock').click();
      await endMock();
      byId('tab-oj').click();
      restoredFilters = paperStillVisible && !getMock() && ids(document) === practice.id &&
        search.value === practice.id && search.getClientRects().length > 0 && order.value === 'difficulty' &&
        byId('diffilter').querySelector('.on')?.dataset.d === practice.difficulty &&
        byId('statfilter').querySelector('.on')?.dataset.f === status && tagFilter.size === 1 && tagFilter.has(tag);
      peerRestored = await waitUntil(() => ids(peer.document) === '2020b1' && peerSearch.getClientRects().length > 0);
    } catch (e) { error = e.message; }
    finally {
      peer?.close();
      window.confirm = confirmBefore;
      restoreStorage(storage);
      search.value = savedFilters.query;
      order.value = savedFilters.sort;
      tagFilter.clear();
      for (const tag of savedFilters.tags) tagFilter.add(tag);
      syncTagChips();
      setDiffFilter(savedFilters.difficulty);
      setStatusFilter(savedFilters.status);
      setListSort(savedFilters.sort);
      syncMockState();
    }
    ck('模考试卷与练习筛选独立', fullPaper && peerPaper && restoredFilters && peerRestored,
       '开考打开整套' + fullPaper + ' 跨页同步' + peerPaper + ' 交卷恢复四种筛选和排序' + restoredFilters +
       ' 另一页恢复自身条件' + peerRestored + ' ' + error);
  }

  {
    const originalFetch = window.fetch;
    let reply = deferred(), sentCode = '';
    let matchedSnapshot = false, updatedHint = false, showsPending = false, showsResult = false, cleanOtherProblem = false, error = '';
    try {
      await openProblem('2020a1');
      window.fetch = (url, options) => {
        if (url !== '/api/submit/2020a1') return originalFetch(url, options);
        sentCode = JSON.parse(options.body).code;
        return reply.promise;
      };
      const submitted = 'int main(){return 0;}';
      const edited = 'int main(){return 1;}';
      const saved = {verdict:'AC', saved:true, recorded:true, cases:[]};
      editValue('code', submitted);
      const first = submitCode();
      editValue('code', edited);
      reply.resolve(Response.json(saved));
      await first;
      const sourceNote = byId('submitted-code-note');
      matchedSnapshot = sentCode === submitted && byId('code').value === edited &&
        byId('verdictbox').querySelector('.vtag')?.textContent === 'AC' &&
        sourceNote?.classList.contains('changed') && /提交时的代码/.test(sourceNote.textContent);
      editValue('code', submitted);
      const returnedToSubmitted = sourceNote && !sourceNote.classList.contains('changed');
      editValue('code', edited);
      updatedHint = returnedToSubmitted && sourceNote.classList.contains('changed');

      reply = deferred();
      const second = submitCode();
      await openProblem('2020a2');
      const receipt = byId('submitreceipt'), text = byId('submitreceipttext');
      showsPending = byId('submitbtn').disabled && !receipt.classList.contains('hidden') &&
        /2020a1.*正在判题/.test(text.textContent);
      reply.resolve(Response.json(saved));
      await second;
      cleanOtherProblem = !byId('verdictbox').textContent && !byId('submitbtn').disabled;
      showsResult = !receipt.classList.contains('hidden') && /2020a1.*AC.*提交时的代码/.test(text.textContent);
      byId('tab-stats').click();
      showsResult &&= !receipt.classList.contains('hidden') && /2020a1.*AC/.test(text.textContent);
    } catch (e) { error = e.message; }
    finally {
      reply.resolve(Response.json({verdict:'IE', cases:[]}));
      window.fetch = originalFetch;
      dismissSubmitReceipt();
    }
    ck('判题对应提交稿且切题仍有回执', matchedSnapshot && updatedHint && showsPending && showsResult && cleanOtherProblem,
       '匹配原稿' + matchedSnapshot + ' 编辑后实时提示' + updatedHint + ' 跨题等待' + showsPending +
       ' 跨页完成' + showsResult + ' 新题结果区和按钮正常' + cleanOtherProblem + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const custom = '专门构造的输入\n12345';
    let filled = false, undone = false, reopened = false, error = '';
    try {
      await openProblem('2020a1');
      editValue('customin', custom);
      byId('runcard').open = false;
      byId('runfill').click();
      filled = byId('runcard').open && byId('customin').value === CURSAMPLES[0].input &&
        document.activeElement === byId('customin') && byId('runinputundo').getClientRects().length > 0 &&
        savedEditText('runin-2020a1') === custom;
      byId('runfill').click();
      byId('runinputundo').querySelector('button').click();
      undone = byId('customin').value === custom && byId('runinputundo').classList.contains('hidden');
      byId('runfill').click();
      await openProblem('2020a2');
      await openProblem('2020a1');
      reopened = byId('customin').value === custom;
    } catch (e) { error = e.message; }
    finally { restoreStorage(before); }
    ck('填样例展开自测且可恢复原输入', filled && undone && reopened,
       '展开并聚焦' + filled + ' 连续填入仍能撤回' + undone + ' 重开保留自定义输入' + reopened + ' ' + error);
  }

  {
    const originalFetch = window.fetch;
    let abnormal = false, timedOut = false, normal = false, error = '';
    try {
      await openProblem('2020a1');
      byId('runfill').click();
      const output = CURSAMPLES[0].output;
      const code = '#include <cstdio>\nint main(){std::fputs(' + JSON.stringify(output) +
        ', stdout); std::fputs("probe stderr", stderr); return 7;}';
      editValue('code', code);
      await runCustom();
      const box = byId('customout');
      abnormal = box.querySelector('.runhd.bad')?.textContent.includes('退出码 7') &&
        !box.querySelector('.runhd.ok') && box.textContent.includes('probe stderr') &&
        box.querySelector('pre')?.textContent.trim() === output.trim();
      window.fetch = (url, options) => url === '/api/run/2020a1' ? Promise.resolve(Response.json({
        ok:true, out:output, ms:1000, exit_code:null, signal:'SIGKILL', tle:true, limit_ms:1000, compile_ms:10
      })) : originalFetch(url, options);
      await runCustom();
      timedOut = !!box.querySelector('.runhd.warn') && !box.querySelector('.runhd.ok') && !/退出码 null/.test(box.textContent);
      window.fetch = originalFetch;
      editValue('code', code.replace('return 7', 'return 0'));
      await runCustom();
      normal = /运行完成/.test(box.textContent) && /与本样例期望输出一致/.test(box.textContent);
      const outCopy = box.querySelector('[data-run-copy="out"]');
      const errCopy = box.querySelector('[data-run-copy="err"]');
      let copiedOut = '', copiedErr = '';
      const oldClipboard = navigator.clipboard;
      try {
        Object.defineProperty(navigator, 'clipboard', { configurable:true, value:{ writeText: async text => {
          if (text === output) copiedOut = text;
          else if (text === 'probe stderr') copiedErr = text;
        } } });
        outCopy?.click();
        errCopy?.click();
        await waitUntil(() => outCopy?.classList.contains('copyok') && errCopy?.classList.contains('copyok'), 2000);
      } finally {
        try { Object.defineProperty(navigator, 'clipboard', { configurable:true, value: oldClipboard }); } catch {}
      }
      const copyOk = !!outCopy && !!errCopy && copiedOut === output && copiedErr === 'probe stderr';
      normal = normal && copyOk;
    } catch (e) { error = e.message; }
    finally { window.fetch = originalFetch; }
    ck('自测异常与超时优先于样例对比', abnormal && timedOut && normal,
       '真实非零退出仍有输出' + abnormal + ' 超时无绿色提示' + timedOut + ' 正常样例一致且输出可复制' + normal + ' ' + error);
  }

  {
    const originalClick = HTMLAnchorElement.prototype.click;
    const previousMock = lsGet('mock');
    let downloaded = null, filename = '', preview = false, sameInput = false, onlyPractice = false, legacy = false, error = '';
    try {
      HTMLAnchorElement.prototype.click = function(){
        if (!this.download.endsWith('-input.txt')) return originalClick.call(this);
        filename = this.download;
        downloaded = fetch(this.href).then(response => response.text());
      };
      // 判题和存档由接口回归验证。浏览器只读原题的测试输入，方便单独运行时保护已有历史。
      await openProblem(caseFixture.id);
      renderVerdict({verdict:'WA',cases:[{
        name:caseFixture.name, status:'WA', time_ms:12, input:caseFixture.preview, input_truncated:true,
        expected:'1', got:'0', case_index:caseFixture.index, input_sha256:caseFixture.hash
      }]});
      const btn = byId('verdictbox').querySelector('button.case-input-download');
      if (!btn) throw new Error('缺少完整输入按钮');
      const data = btn.parentElement.previousElementSibling;
      preview = data.textContent.length === 900 && data.previousElementSibling.textContent.includes('已截断') &&
        !byId('verdictbox').textContent.includes('完整输入 /');
      btn.closest('.wadetail').open = true;
      btn.closest('details').open = true;
      btn.click();
      if (!await waitUntil(() => downloaded !== null)) throw new Error(btn.nextElementSibling.textContent || '未开始下载');
      const input = await downloaded;
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      const hash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
      sameInput = filename === caseFixture.id + '-test-' + (caseFixture.index + 1) + '-input.txt' &&
        input.length === caseFixture.length && hash === caseFixture.hash;
      lsSet('mock', JSON.stringify({set:'2020-套一',start:Date.now(),durMs:60000}));
      syncMockState();
      const firstDownload = downloaded;
      btn.click();
      onlyPractice = btn.getClientRects().length === 0 && downloaded === firstDownload;
      const old = document.createElement('div');
      old.innerHTML = caseDetailHtml({name:'旧用例',status:'WA',input:'x'.repeat(600),expected:'1',got:'0'}, {archived:true});
      legacy = /旧版预览，可能截断/.test(old.textContent) && !old.querySelector('.case-input-download');
    } catch (e) { error = e.message; }
    finally {
      HTMLAnchorElement.prototype.click = originalClick;
      setStorage('mock', previousMock);
      syncMockState();
    }
    ck('失败详情区分预览并下载原测试输入', preview && sameInput && onlyPractice && legacy,
       '截断标注' + preview + ' 完整文件' + sameInput + ' 模考期间隐藏' + onlyPractice + ' 旧记录可读' + legacy + ' ' + error);
  }

  {
    const order = byId('listsort');
    const previousSort = order.value;
    let next = false, prev = false, error = '';
    try {
      await openProblem('2020b1');
      backToList();
      order.value = 'difficulty';
      order.dispatchEvent(new Event('change'));
      const visible = [...listBox.querySelectorAll('tr.prow')].map(row => row.dataset.id);
      const following = visible[visible.indexOf('2020b1') + 1];
      if (following !== '2020b3') throw new Error('未得到预期的列表顺序');
      listBox.querySelector('.prow[data-id="2020b1"]').click();
      await waitUntil(() => problemNavigation.ready);
      document.querySelector('button[onclick="navProblem(1)"]').click();
      next = await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === following);
      document.querySelector('button[onclick="navProblem(-1)"]').click();
      prev = await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === '2020b1');
    } catch (e) { error = e.message; }
    finally {
      order.value = previousSort;
      order.dispatchEvent(new Event('change'));
    }
    ck('上下题跟随题库当前排序', next && prev, '按难度下一题 2020b3 ' + next + ' 上一题回到 2020b1 ' + prev + ' ' + error);
  }

  {
    const confirmBefore = window.confirm;
    let prompt = '', exactPreview = false, canceled = false, error = '';
    try {
      byId('tab-stats').click();
      if (!await waitUntil(() => byId('backup-file'))) throw new Error('备份入口未加载');
      window.confirm = message => { prompt = message; return false; };
      const transfer = new DataTransfer();
      transfer.items.add(new File([JSON.stringify({app:'ecnu-oj',version:1,data:{
        'note-preview-new-a':'新笔记', 'draft-preview-new-b':'新草稿'
      }})], 'preview.json', {type:'application/json'}));
      const input = byId('backup-file');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
      exactPreview = await waitUntil(() => /新增 2 项、覆盖 0 项/.test(prompt));
      canceled = lsGet('note-preview-new-a') === null && lsGet('draft-preview-new-b') === null;
    } catch (e) { error = e.message; }
    finally { window.confirm = confirmBefore; }
    ck('备份确认按实际新增和覆盖提示', exactPreview && canceled, '两个新项目' + exactPreview + ' 取消后无改动' + canceled + ' ' + error);
  }

  // 模考打开独立编辑器，进行中的题单只显示本场进度。
  {
    const before = snapshotStorage();
    const originalFetch = window.fetch;
    let peer, draftOk = false, progressOk = false, templateOk = false, historyOk = false, errors = '';
    try {
      lsDel('mock');
      syncMockState();
      const practiceDraft = '// 原练习草稿';
      const examDraft = '// 本场模考草稿';
      setEditFixture('draft-2020a1', practiceDraft);
      peer = window.open(location.pathname + location.search + '#2020a1', 'verify-ui-mock-editors');
      const peerElement = id => peer.document.getElementById(id);
      if (!peer || !await waitUntil(() => peerElement('code')?.value === practiceDraft && !peerElement('submitbtn')?.disabled)) {
        throw new Error('练习标签页未就绪');
      }
      peerElement('tplbtn').click();
      const beforeLock = peerElement('tplbtn').getAttribute('aria-expanded') === 'true';
      await openProblem('2020b1');
      byId('tab-mock').click();
      mockSel = '2020-套一';
      await startMock();
      const session = getMock();
      if (!session?.sessionId) throw new Error('没有开考');
      const papers = byId('setlist');
      const attemptCell = () => papers.querySelector('.prow[data-id="2020a1"] td:last-child')?.textContent.trim();
      const openingProgress = await waitUntil(() =>
        /本场已过 0 \/ 5/.test(papers.textContent) && attemptCell() === '0 次');
      const isolatedInPeer = await waitUntil(() => peerElement('code').value === '' &&
        peerElement('tplbtn').disabled && peerElement('starterbtn').disabled);
      const autoClosed = peerElement('tplbtn').getAttribute('aria-expanded') === 'false' &&
        !peerElement('tplpanel').textContent && peerElement('ltab-ref-btn').getAttribute('aria-disabled') === 'true';
      await openProblem('2020a1');
      byId('ltab-hist-btn').click();
      const scopeButton = scope => historyBox.querySelector('[data-history-scope="' + scope + '"]');
      const onlySession = /本场提交（共 0 次）.*本场还没有提交过/s.test(historyBox.textContent);
      scopeButton('all')?.click();
      const priorHistory = /全部提交/.test(historyBox.textContent) &&
        (HIST.length ? /来源/.test(historyBox.textContent) : /还没有提交过/.test(historyBox.textContent));
      scopeButton('session')?.click();
      const blankMain = byId('code').value === '';
      editValue('code', examDraft);
      const inExamKey = draftKeyFor('2020a1', session);
      const inExamSaved = savedEditText(inExamKey) === examDraft && savedEditText('draft-2020a1') === practiceDraft;
      byId('tplbtn').click();
      document.dispatchEvent(new KeyboardEvent('keydown', {key:'t', altKey:true, bubbles:true}));
      byId('starterbtn').click();
      const guarded = byId('tplbtn').disabled && byId('code').value === examDraft && !byId('tplpanel').textContent;
      byId('tab-links').click();
      const hiddenCheat = await waitUntil(() => {
        const template = document.querySelector('#linksbox .cskill');
        return template && !template.getClientRects().length;
      });

      let attempts = 0;
      const makeReply = (url, init, fallback) => {
        if (url === '/api/submit/2020a1') {
          attempts++;
          return Promise.resolve(Response.json({verdict:attempts === 1 ? 'WA' : 'AC', recorded:true, saved:true, cases:[]}));
        }
        if (attempts && url === '/api/history/2020a1?brief=1'){
          const record = (submission_id, sessionId, verdict) => ({submission_id, sessionId, verdict,time:session.start,has_code:true});
          const rows = [record('practice-probe', undefined, 'AC'), record('other-probe', crypto.randomUUID(), 'AC'),
            record('exam-first', session.sessionId, 'WA')];
          if (attempts > 1) rows.push(record('exam-second', session.sessionId, 'AC'));
          return Promise.resolve(Response.json(rows));
        }
        if (attempts && String(url).startsWith('/api/mock/progress?')){
          const ac = attempts === 2;
          const rows = session.problemIds.map(id => ({id,title:id,ac:ac && id === '2020a1',attempts:id === '2020a1' ? attempts : 0}));
          return Promise.resolve(Response.json({...session,end:session.start,rows,total:rows.length,acCount:ac ? 1 : 0}));
        }
        return fallback(url, init);
      };
      const peerFetch = peer.fetch.bind(peer);
      peer.fetch = (url, init) => makeReply(url, init, peerFetch);
      window.fetch = (url, init) => makeReply(url, init, originalFetch);
      await openProblem('2020a1');
      const reopenedExam = byId('code').value === examDraft;
      peer.backToList();
      await submitCode();
      const failed = await waitUntil(() => attemptCell() === '1 次' &&
        /本场未过/.test(papers.querySelector('.prow[data-id="2020a1"]')?.ariaLabel));
      const acrossTabs = await waitUntil(() => peer.document.querySelector('#setlist .prow[data-id="2020a1"] td:last-child')?.textContent === '1 次');
      await submitCode();
      const passed = await waitUntil(() => attemptCell() === '2 次' && /本场已过 1 \/ 5/.test(papers.textContent));
      const currentHistory = await waitUntil(() => historyBox.querySelector('[data-submission-id="exam-second"]') &&
        historyBox.querySelectorAll('tr').length === 3 && /本场提交（共 2 次）/.test(historyBox.textContent));
      scopeButton('all')?.click();
      const allSources = ['本场','其他模考','练习或旧记录'].every(source =>
        [...historyBox.querySelectorAll('td:nth-child(2)')].some(cell => cell.textContent === source));
      historyOk = onlySession && priorHistory && currentHistory && allSources;
      window.fetch = originalFetch;
      byId('tab-mock').click();
      await endMock();
      byId('tab-oj').click();
      const continuePractice = lsGet('lastProblem') === '2020b1' &&
        byId('resumebar').querySelector('button')?.textContent.startsWith('2020b1');
      await openProblem('2020a1');
      const downloads = byId('mock-drafts');
      const lazy = !downloads.classList.contains('hidden') && !downloads.querySelector('button');
      downloads.querySelector('summary').click();
      const originalRecovered = lazy && byId('code').value === practiceDraft && savedEditText(inExamKey) === examDraft &&
        await waitUntil(() => downloads.querySelector('button')?.textContent.includes('下载'));
      downloads.open = false;
      byId('tplbtn').click();
      const unlocked = !byId('starterbtn').disabled && byId('tplbtn').getAttribute('aria-expanded') === 'true';
      byId('tplbtn').click();
      draftOk = isolatedInPeer && blankMain && inExamSaved && reopenedExam && continuePractice && originalRecovered;
      progressOk = openingProgress && failed && acrossTabs && passed;
      templateOk = beforeLock && autoClosed && guarded && hiddenCheat && unlocked;
      errors = [blankMain, inExamSaved, reopenedExam, continuePractice, originalRecovered, openingProgress,
        failed, acrossTabs, passed, beforeLock, autoClosed, guarded, hiddenCheat, unlocked,
        onlySession, priorHistory, currentHistory, allSources].join(',');
    } catch (e) { errors = e.message; }
    finally {
      peer?.close();
      window.focus();
      window.fetch = originalFetch;
      restoreStorage(before);
      syncMockState();
      backToList();
    }
    ck('模考草稿与练习草稿和续做位置独立', draftOk, errors);
    ck('试卷按本场展示提交次数和通过情况', progressOk, errors);
    ck('模考锁定模板和万能开头并隐藏速查', templateOk, errors);
    ck('模考提交记录默认只看本场，可切换全部历史', historyOk, errors);
  }

  {
    const before = snapshotStorage();
    const key = 'runin-2020a3';
    const input = '1 2 3 4\n'.repeat(512);
    const previous = '9\n8\n';
    const padding = 'verify-runin-quota';
    let pending = false, restored = false, downloaded = false, retry = false, errors = '';
    try {
      setEditFixture(key, previous);
      await openProblem('2020a3');
      byId('runcard').open = true;
      const used = [...snapshotStorage()].reduce((n,[k,v]) => n + k.length + v.length,0);
      lsSet(padding, 'a'.repeat(5*1024*1024 - used - padding.length - 1024));
      editValue('customin', input);
      pending = /自测输入尚未保存.*浏览器存储已满/.test(byId('runinputstatus').textContent) && savedEditText(key) === previous;
      await openProblem('2020a2');
      const otherClean = byId('runinputwarn').classList.contains('hidden');
      await openProblem('2020a3');
      restored = otherClean && byId('runcard').open && byId('customin').value === input;
      const click = HTMLAnchorElement.prototype.click;
      let capture;
      try {
        HTMLAnchorElement.prototype.click = function(){ capture = fetch(this.href).then(response => response.text()); };
        byId('runinputwarn').querySelector('button[onclick="downloadPendingInput()"]').click();
        downloaded = (await capture) === input;
      } finally { HTMLAnchorElement.prototype.click = click; }
      lsDel(padding);
      byId('runinputwarn').querySelector('button[onclick="retryRunInput()"]').click();
      retry = savedEditText(key) === input && byId('runinputwarn').classList.contains('hidden');
    } catch (e) { errors = e.message; }
    finally {
      lsDel(padding);
      if (pendingRunInputs.has(key) && problemNavigation.problemId === '2020a3') retryRunInput();
      restoreStorage(before);
    }
    ck('未能保存的自测输入可切题恢复下载和重试', pending && restored && downloaded && retry,
      '存储满' + pending + ' 切回恢复' + restored + ' 下载内容' + downloaded + ' 释放空间后保存' + retry + ' ' + errors);
  }

  {
    const sourceFetch = window.fetch, runReply = deferred();
    let actualRun, changed = false, replay = false, errors = '';
    try {
      await openProblem('2020a1');
      byId('runfill').click();
      const source = 'int main(){return 0;}';
      const input = byId('customin').value;
      editValue('code', source);
      window.fetch = (url, init) => {
        if (url !== '/api/run/2020a1') return sourceFetch(url, init);
        actualRun = JSON.parse(init.body);
        return runReply.promise;
      };
      const running = runCustom();
      editValue('code', 'int main(){return 1;}');
      editValue('customin', '编辑后的自测输入');
      const whileRunning = /已变更.*重新运行/.test(byId('run-source').textContent);
      runReply.resolve(Response.json({ok:true,out:CURSAMPLES[0].output,exit_code:0,ms:1,cached:true}));
      await running;
      changed = whileRunning && actualRun?.code === source && actualRun?.input === input &&
        byId('customout').classList.contains('stale') && /运行时的内容.*重新运行/.test(byId('run-source').textContent);
      editValue('code', source);
      editValue('customin', input);
      replay = !byId('customout').classList.contains('stale') && /本次自测使用/.test(byId('run-source').textContent);
    } catch (e) { errors = e.message; }
    finally {
      runReply.resolve(Response.json({error:'结束检查'}));
      window.fetch = sourceFetch;
    }
    ck('自测结果标明运行稿和输入变更', changed && replay, '发的是原始代码与输入' + changed + ' 恢复原稿后提示更新' + replay + ' ' + errors);
  }

  {
    const prior = snapshotStorage();
    const localFetch = window.fetch;
    const current = '// 回填前保留的草稿';
    const submitted = 'int main(){return 0;}';
    let preview = false, copied = false, checkpoint = false, recovered = false, errors = '';
    try {
      await openProblem('2020a1');
      editValue('code', current);
      window.fetch = (url, init) => url === '/api/history/2020a1?submission_id=probe-readonly'
        ? Promise.resolve(Response.json({submission_id:'probe-readonly', code:submitted, verdict:'WA'})) : localFetch(url, init);
      historyBox.innerHTML = histBoxHtml([{submission_id:'probe-readonly', has_code:true, verdict:'WA',time:Date.now()}]);
      byId('ltab-hist-btn').click();
      const view = historyBox.querySelector('button[onclick^="viewHistoryCode("]');
      view?.click();
      const dialog = byId('history-code'), field = byId('history-code-text');
      preview = await waitUntil(() => dialog.open && field.readOnly && field.value === submitted && byId('code').value === current);
      const clipboard = navigator.clipboard, descriptor = Object.getOwnPropertyDescriptor(clipboard, 'writeText');
      try {
        let sent = '';
        clipboard.writeText = async text => { sent = text; };
        byId('history-code-copy').click();
        copied = await waitUntil(() => sent === submitted && /已复制/.test(byId('history-code-status').textContent));
      } finally {
        if (descriptor) Object.defineProperty(clipboard, 'writeText', descriptor);
        else delete clipboard.writeText;
      }
      dialog.querySelector('form button').click();
      historyBox.querySelector('a[onclick^="restoreCode("]')?.click();
      checkpoint = await waitUntil(() => byId('code').value === submitted && /原草稿也保留/.test(byId('submitprog').textContent));
      await openProblem('2020a2');
      await openProblem('2020a1');
      const stored = editStore.read('draft-2020a1').versions.find(version => version.text === current);
      const versions = byId('draftversions');
      versions.open = true;
      const restore = stored && versions.querySelector('[data-version="' + stored.id + '"]');
      restore?.click();
      recovered = !versions.classList.contains('hidden') && dialog.open && field.readOnly &&
        field.value === current && byId('code').value === submitted;
    } catch (e) { errors = e.message; }
    finally {
      closeHistoryCode();
      window.fetch = localFetch;
      restoreStorage(prior);
    }
    ck('历史代码可只读查看和复制，回填前草稿可找回', preview && copied && checkpoint && recovered,
       '预览' + preview + ' 复制' + copied + ' 回填保留原稿' + checkpoint + ' 重开载入' + recovered + ' ' + errors);
  }

  {
    const before = snapshotStorage();
    const dialogsBefore = dialogs.length;
    let enabled = false, timedOut = false, settlement = false, noDialogs = false, errors = '';
    try {
      lsDel('mock');
      const session = await apiJson('/api/mock/start', {method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({set:'2023',durMs:5000})});
      lsSet('mock', JSON.stringify({...session,scopedDrafts:true}));
      syncMockState();
      await openProblem('2023-1');
      const code = byId('code');
      code.focus();
      enabled = !byId('submitbtn').disabled && byId('mock-settle').classList.contains('hidden');
      timedOut = await waitUntil(() => byId('submitbtn').disabled && /时间到，待结算/.test(byId('solvecount').textContent) &&
        /时间到，待结算/.test(byId('mockBadge').textContent) && /时间到，待结算/.test(byId('mock-active-title')?.textContent) &&
        !byId('mock-settle').classList.contains('hidden'), 9000);
      timedOut &&= document.activeElement === code;
      byId('mock-settle').click();
      settlement = await waitUntil(() => !getMock() && problemNavigation.tab === 'mock' &&
        getMockHistory().some(s=>s.sessionId===session.sessionId && s.end===session.start+session.durMs));
      noDialogs = dialogs.length === dialogsBefore;
    } catch (e) { errors = e.message; }
    finally {
      restoreStorage(before);
      syncMockState();
    }
    ck('模考自然到点停止提交并可直接结算', enabled && timedOut && settlement && noDialogs,
      '开考可交' + enabled + ' 到点保持焦点且状态统一' + timedOut + ' 原截止结算' + settlement + ' 无弹窗' + noDialogs + ' ' + errors);
  }

  {
    const before = snapshotStorage();
    const search = byId('searchbox');
    const previousSearch = search.value;
    const previousDiff = diffFilter;
    let linksOk = false, correctPractice = false, restored = false, errors = '';
    let peer, reloadOk = false, traversalOk = false, exitOk = false, firstBoundary = false, lastBoundary = false;
    try {
      lsDel('mock');
      lsDel('mockSummary');
      const time = Date.now();
      lsSet('mockHistory', JSON.stringify([{set:'2020-套一',start:time-60000,end:time,acCount:1,total:3,rows:[
        {id:'2020a1',title:'骑车路线',attempts:1,ac:true},
        {id:'2020a2',title:'街灯',attempts:1,ac:false},
        {title:'2020a3 差分计数',attempts:0,ac:false}
      ]}]));
      search.value = '2020b1';
      setDiffFilter('hard');
      byId('tab-mock').click();
      const all = [...byId('mockbox').querySelectorAll('.mock-review-question')];
      const link = all.find(a => a.hash === '#2020a3');
      if (!link) throw new Error('缺少未提交题的入口');
      link.click();
      linksOk = all.length === 3 && await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === '2020a3');
      byId('tab-mock').click();
      byId('mock-review-practice').click();
      const ids = [...listBox.querySelectorAll('.prow')].map(row => row.dataset.id).join(',');
      const statuses = [...listBox.querySelectorAll('.prow')].map(row => row.getAttribute('aria-label'));
      correctPractice = ids === '2020a2,2020a3' && statuses[0].endsWith('本场未过') && statuses[1].endsWith('本场未提交') &&
        /本场未完成 2 道/.test(byId('reviewbar').textContent) && !search.getClientRects().length;
      byId('reviewbar').querySelector('button').click();
      restored = search.value === '2020b1' && diffFilter === 'hard' && search.getClientRects().length > 0;

      peer = window.open(location.pathname + location.search + '#mock', 'verify-ui-review-reload');
      const peerElement = id => peer.document.getElementById(id);
      const peerRowIds = () => [...peer.document.querySelectorAll('#setlist tr.prow')].map(row => row.dataset.id).join(',');
      const opened = id => peer.location.hash === '#' + id &&
        peerElement('ptitle')?.textContent.startsWith(id + ' · ') && !peerElement('submitbtn')?.disabled;
      if (!peer || !await waitUntil(() => peerElement('mock-review-practice'))) throw new Error('复盘页未就绪');
      const regularIds = peerRowIds();
      peerElement('mock-review-practice').click();
      peer.document.querySelector('#setlist tr[data-id="2020a2"]').click();
      if (!await waitUntil(() => opened('2020a2'))) throw new Error('复盘题未打开');
      const oldDoc = peer.document;
      peer.location.reload();
      if (!await waitUntil(() => peer.document !== oldDoc && opened('2020a2'))) throw new Error('刷新后题目未打开');
      const nav = dir => peer.document.querySelector('.solvebar [onclick="navProblem(' + dir + ')"]').click();
      firstBoundary = peerElement('problem-prev').disabled && !peerElement('problem-next').disabled &&
        peerElement('solve-review-scope').getClientRects().length > 0 &&
        /复盘.*本场未完成 2 道/.test(peerElement('solve-review-scope').textContent);
      nav(-1);
      reloadOk = peer.location.hash === '#2020a2' && peerRowIds() === '2020a2,2020a3' &&
        peer.document.body.classList.contains('review-active');
      nav(1);
      const next = await waitUntil(() => opened('2020a3'));
      lastBoundary = next && peerElement('problem-next').disabled && !peerElement('problem-prev').disabled;
      peer.history.back();
      const back = await waitUntil(() => opened('2020a2')) && peerRowIds() === '2020a2,2020a3';
      peer.history.forward();
      traversalOk = next && back && await waitUntil(() => opened('2020a3')) && peerRowIds() === '2020a2,2020a3';
      peerElement('problem-back').click();
      const scopedList = peerRowIds() === '2020a2,2020a3' &&
        /本场未完成 2 道/.test(peerElement('reviewbar').textContent);
      peerElement('reviewbar').querySelector('button')?.click();
      exitOk = scopedList && peerRowIds() === regularIds && !peerElement('reviewbar').textContent &&
        peerElement('solve-review-scope').classList.contains('hidden');
    } catch (e) { errors = e.message; }
    finally {
      peer?.close();
      window.focus();
      search.value = previousSearch;
      reviewPractice = null;
      setDiffFilter(previousDiff);
      restoreStorage(before);
      syncMockState();
    }
    ck('成绩单可逐题回看并练习本场未完成题', linksOk && correctPractice && restored,
      '各题都有入口' + linksOk + ' 包含未提交与未过' + correctPractice + ' 退出恢复练习条件' + restored + ' ' + errors);
    ck('复盘刷新及前进后退保留本场未完成范围', reloadOk && traversalOk && exitOk,
      '刷新限制上一题' + reloadOk + ' 前进后退保留范围' + traversalOk + ' 退出恢复练习条件' + exitOk + ' ' + errors);
    ck('复盘首尾禁用对应翻题按钮，答题页标明范围', firstBoundary && lastBoundary && exitOk,
      '首题不能上一题且范围可见' + firstBoundary + ' 末题不能下一题' + lastBoundary + ' 离开隐藏范围' + exitOk + ' ' + errors);
  }

  {
    const search = byId('searchbox');
    const previous = {search:search.value, diff:diffFilter, status:statusFilter, tags:[...tagFilter]};
    let correct = false, errors = '';
    try {
      search.value = '2020a1';
      setDiffFilter('hard');
      setStatusFilter('ac');
      tagFilter.clear();
      toggleTag('排序');
      byId('tab-stats').click();
      const selector = '#statsbox button[data-tag="最小生成树"]';
      if (!await waitUntil(() => document.querySelector(selector))) throw new Error('统计页没有考点入口');
      document.querySelector(selector).click();
      const ids = [...listBox.querySelectorAll('.prow')].map(row=>row.dataset.id).join(',');
      correct = ids === '2025-3,2025-7' && !search.value && statusFilter === 'all' && diffFilter === 'all' &&
        tagFilter.size === 1 && tagFilter.has('最小生成树');
    } catch (e) { errors = e.message; }
    finally {
      search.value = previous.search;
      tagFilter.clear();
      for (const tag of previous.tags) tagFilter.add(tag);
      syncTagChips();
      setDiffFilter(previous.diff);
      setStatusFilter(previous.status);
    }
    ck('从统计跳转只按选中考点筛选', correct, '从叠加搜索和状态恢复两道对应题' + correct + ' ' + errors);
  }

  {
    const before = snapshotStorage();
    const id = '2020a4';
    const key = 'draft-' + id;
    const setItem = localStorage.setItem;
    let peer, pending = false, peerSaved = false, both = false, errors = '';
    try {
      setEditFixture(key, '// 同一份底稿');
      await openProblem(id);
      peer = window.open(location.pathname + location.search + '#' + id, 'verify-ui-pending-draft-conflict');
      const peerField = () => peer.document.getElementById('code');
      if (!peer || !await waitUntil(() => peerField()?.value === '// 同一份底稿' &&
          !peer.document.getElementById('submitbtn')?.disabled)) throw new Error('另一标签页未就绪');
      localStorage.setItem = function(name,value){
        if (name.startsWith('edit-version:' + key + ':')) throw new DOMException('quota', 'QuotaExceededError');
        return setItem.call(this, name, value);
      };
      const localDraft = '// 写满时保留的草稿', otherDraft = '// 另一页已存好的草稿';
      editValue('code', localDraft);
      pending = /浏览器存储已满/.test(byId('draftstatus').textContent);
      await openProblem('2020a2');
      localStorage.setItem = setItem;
      peerField().value = otherDraft;
      peerField().dispatchEvent(new peer.Event('input', {bubbles:true}));
      peerSaved = savedEditText(key) === otherDraft;
      await openProblem(id);
      const versions = editStore.read(key).versions.map(version => version.text);
      both = byId('code').value === localDraft && versions.includes(localDraft) && versions.includes(otherDraft);
    } catch (e) { errors = e.message; }
    finally {
      localStorage.setItem = setItem;
      peer?.close();
      window.focus();
      restoreStorage(before);
    }
    ck('切回待保存草稿时保留另一标签页的版本', pending && peerSaved && both,
       '本页先遇配额限制' + pending + ' 另一页成功保存' + peerSaved + ' 重开后两稿都在' + both + ' ' + errors);
  }

  {
    const before = snapshotStorage();
    const helper = 'int twice(int n){return 2*n;}\n// int main(){ 此处只是注释';
    let kept = false, ordered = false, saved = false, error = '';
    try {
      await openProblem('2020a2');
      editValue('code', helper);
      if (byId('tplbtn').getAttribute('aria-expanded') === 'false') byId('tplbtn').click();
      const template = [...byId('tplpanel').querySelectorAll('.tplbtn')].find(btn => btn.textContent.startsWith('并查集'));
      template.click();
      const edited = byId('code').value;
      const declaration = edited.indexOf('struct DSU'), body = edited.lastIndexOf('int main(){');
      kept = edited.startsWith(helper + '\n\n');
      ordered = declaration >= helper.length && body > declaration && edited.indexOf('DSU dsu(n)', body) > body;
      saved = savedEditText('draft-2020a2') === edited;
      editValue('code', helper);
      byId('code').select();
      const starter = byId('tplpanel').querySelector('.tplbtn');
      starter.click();
      kept &&= byId('code').value.startsWith(helper + '\n\n#include');
      editValue('code', helper);
      byId('code').select();
      byId('starterbtn').click();
      kept &&= byId('code').value.startsWith(helper + '\n\n#include');
    } catch (e) { error = e.message; }
    finally {
      if (byId('tplbtn').getAttribute('aria-expanded') === 'true') byId('tplbtn').click();
      restoreStorage(before);
    }
    ck('模板插入保留已有草稿并按作用域放置', kept && ordered && saved,
       '保留原代码' + kept + ' 声明与 main 正确排列' + ordered + ' 保存完整内容' + saved + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const key = 'runin-2020a1';
    const original = '5\n1 2 9 11 21\n', trial = '样例上再补一个边界\n0\n';
    const setItem = localStorage.setItem;
    let unchanged = false, survived = false, denied = false, reverted = false, accepted = false, sameInputKept = false, error = '';
    try {
      await openProblem('2020a1');
      if (!byId('runinputundo').classList.contains('hidden')) undoSampleInput();
      editValue('customin', original);
      byId('runfill').click();
      editValue('customin', trial);
      unchanged = savedEditText(key) === original && !byId('runinputundo').classList.contains('hidden');
      await openProblem('2020a2');
      await openProblem('2020a1');
      survived = byId('customin').value === trial && savedEditText(key) === original;
      localStorage.setItem = function(name,value){
        if (name === key || OJEditVersions.versionBase(name) === key) throw new DOMException('quota','QuotaExceededError');
        return setItem.call(this,name,value);
      };
      const saveButton = byId('runinputundo').querySelector('[onclick="saveSampleInput()"]');
      saveButton.click();
      denied = await waitUntil(() => /浏览器存储已满/.test(byId('runinputtrial-status').textContent)) &&
        byId('customin').value === trial && savedEditText(key) === original;
      localStorage.setItem = setItem;
      byId('runinputundo').querySelector('[onclick="undoSampleInput()"]').click();
      reverted = byId('customin').value === original && byId('runinputundo').classList.contains('hidden') && savedEditText(key) === original;
      byId('runfill').click();
      editValue('customin', trial);
      saveButton.click();
      await openProblem('2020a2');
      await openProblem('2020a1');
      accepted = byId('customin').value === trial && savedEditText(key) === trial && byId('runinputundo').classList.contains('hidden');
      const sample = CURSAMPLES[0].input.replace(/\r\n?/g, '\n');
      editValue('customin', sample);
      byId('runfill').click();
      editValue('customin', trial);
      const savedSample = savedEditText(key) === sample;
      undoSampleInput();
      sameInputKept = savedSample && byId('customin').value === sample;
    } catch (e) { error = e.message; }
    finally {
      localStorage.setItem = setItem;
      if (problemNavigation.problemId === '2020a1' && !byId('runinputundo').classList.contains('hidden')) undoSampleInput();
      else removeSampleTrial(key);
      restoreStorage(before);
    }
    ck('修改临时样例保留原输入直到明确保存', unchanged && survived && denied && reverted && accepted && sameInputKept,
       '原值未覆盖' + unchanged + ' 切题保留临时修改' + survived + ' 配额失败保留两份' + denied +
       ' 可恢复原输入' + reverted + ' 明确保存后恢复新输入' + accepted + ' 原输入与样例相同时也可恢复' + sameInputKept + ' ' + error);
  }

  {
    const before = snapshotStorage(), setItem = localStorage.setItem;
    const question = '2020a2', practiceKey = draftKeyFor(question, null);
    const original = '// 原练习草稿', saved = '// 本场已存草稿', alternate = '// 本场另一个版本', pending = '// 本场待存草稿';
    let preview = false, previousSession = false, denied = false, copied = false, error = '', archiveKey;
    try {
      lsDel('mock');
      lsDel('mockSummary');
      const time = Date.now();
      const score = {sessionId:crypto.randomUUID(), set:'2020-套一', start:time-60000, end:time,
        total:1, acCount:0, rows:[{id:question,title:'街灯',attempts:0,ac:false}]};
      const legacyScore = {...score, start:time-10000};
      delete legacyScore.sessionId;
      setEditFixture(practiceKey, original);
      archiveKey = draftKeyFor(question, score);
      const legacyKey = draftKeyFor(question, legacyScore);
      lsSet(legacyKey, '// 另一个旧场次的草稿');
      const version = (key, id, text, savedAt) => lsSet(OJEditVersions.versionKey(key,id),JSON.stringify({text,savedAt,replaces:[]}));
      version(archiveKey, 'verify-exam-first', saved, time-2);
      version(archiveKey, 'verify-exam-second', alternate, time-1);
      pendingDrafts.set(archiveKey, {text:pending,savedAt:time,message:'存储已满'});
      lsSet('mockHistory', JSON.stringify([score, legacyScore]));
      byId('tab-mock').click();
      const choose = index => {
        byId('mockreview').value = index;
        byId('mockreview').dispatchEvent(new Event('change', {bubbles:true}));
      };
      const view = () => byId('mockbox').querySelector('[data-mock-draft="' + question + '"]').click();
      const dialog = byId('history-code'), field = byId('history-code-text');
      choose('1');
      view();
      previousSession = dialog.open && field.value === '// 另一个旧场次的草稿';
      dialog.querySelector('form button').click();
      choose('0');
      view();
      const options = byId('history-code-version');
      const pendingFirst = options.options[0].textContent.includes('待保存') && field.value === pending;
      options.value = '2';
      options.dispatchEvent(new Event('change', {bubbles:true}));
      preview = dialog.open && field.readOnly && options.length === 3 && pendingFirst &&
        field.value === saved && savedEditText(practiceKey) === original;
      localStorage.setItem = function(key, value){
        if (key.startsWith('edit-version:' + practiceKey + ':')) throw new DOMException('quota', 'QuotaExceededError');
        return setItem.call(this,key,value);
      };
      byId('history-code-action').click();
      denied = dialog.open && /另存失败.*浏览器存储已满/.test(byId('history-code-status').textContent) &&
        field.value === saved && savedEditText(practiceKey) === original;
      localStorage.setItem = setItem;
      byId('history-code-action').click();
      copied = await waitUntil(() => !dialog.open && problemNavigation.ready && problemNavigation.problemId === question &&
        byId('code').value === saved && /已另存/.test(byId('draft-version-status').textContent));
      const practice = editStore.read(practiceKey);
      copied &&= practice.current.text === saved && practice.versions.some(version => version.text === original) &&
        [saved, alternate, pending].every(text => mockDraftVersions(archiveKey).some(version => version.text === text));
    } catch (e) { error = e.message; }
    finally {
      localStorage.setItem = setItem;
      closeHistoryCode();
      pendingDrafts.delete(archiveKey);
      restoreStorage(before);
      syncMockState();
    }
    ck('成绩单按场次查看草稿并另存练习副本', preview && previousSession && denied && copied,
      '旧场次及选中场次独立' + previousSession + ' 多版本与待保存稿可读' + preview +
      ' 另存失败保留原稿' + denied + ' 成功后两边原稿仍在' + copied + ' ' + error);
  }

  {
    const before = snapshotStorage(), sourceFetch = window.fetch, delayed = deferred();
    const marker = 'result retained after switching questions';
    let running, attempts = 0, waiting = false, completed = false, scoped = false, replay = false, error = '';
    try {
      const id = '2020a1';
      await openProblem(id);
      editValue('code', '#include <cstdio>\nint main(){std::puts("' + marker + '");}');
      window.fetch = async (url, init) => {
        if (url !== '/api/run/' + id) return sourceFetch(url, init);
        attempts++;
        const response = await sourceFetch(url, init);
        await delayed.promise;
        return response;
      };
      running = runCustom();
      await openProblem('2020a2');
      byId('runbtn').click();
      waiting = /2020a1.*正在运行/.test(byId('runreceipttext').textContent) &&
        byId('runbtn').disabled && byId('runbtn').title.includes(id) && attempts === 1 &&
        !byId('customout').textContent;
      byId('tab-stats').click();
      delayed.resolve();
      await running;
      const button = byId('runreceipt-view');
      completed = button.getClientRects().length > 0 && /2020a1.*已完成/.test(byId('runreceipttext').textContent) &&
        !byId('customout').textContent;
      lsSet('mock', JSON.stringify({set:'2020-套一',start:Date.now(),durMs:120000,scopedDrafts:true}));
      syncMockState();
      scoped = !button.getClientRects().length;
      lsDel('mock');
      syncMockState();
      button.click();
      replay = await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === id &&
        byId('runcard').open && byId('customout').textContent.includes(marker));
      replay &&= !byId('runbtn').disabled && /本次自测使用/.test(byId('run-source').textContent);
    } catch (e) { error = e.message; }
    finally {
      delayed.resolve();
      await running;
      window.fetch = sourceFetch;
      restoreStorage(before);
      syncMockState();
    }
    ck('跨题自测可看到等待、完成和原题结果', waiting && completed && scoped && replay,
      '跨题等待' + waiting + ' 跨页完成' + completed + ' 本场与练习隔离' + scoped + ' 回原题查看' + replay + ' ' + error);
  }

  {
    const before = snapshotStorage(), setItem = localStorage.setItem;
    const id = '2020a3', key = draftKeyFor(id, null);
    const older = '// 要设为当前的原草稿', newer = '// 更新的另一版草稿';
    let preview = false, blocked = false, keepsBoth = false, reopened = false, error = '';
    try {
      setEditFixture(key, older);
      editStore.open(key);
      editStore.save(key, newer, {keepPrevious:true});
      await openProblem(id);
      const previous = editStore.read(key).versions.find(version => version.text === older);
      const details = byId('draftversions');
      details.open = true;
      details.querySelector('[data-version="' + previous.id + '"]').click();
      preview = byId('history-code').open && byId('history-code-text').value === older &&
        byId('code').value === newer && savedEditText(key) === newer;
      closeHistoryCode();
      localStorage.setItem = function(name, value){
        if (name.startsWith('edit-version:' + key + ':')) throw new DOMException('quota', 'QuotaExceededError');
        return setItem.call(this,name,value);
      };
      const promote = () => details.querySelector('[data-current-draft="' + previous.id + '"]').click();
      promote();
      blocked = /设置失败.*浏览器存储已满/.test(byId('draft-version-status').textContent) &&
        byId('code').value === newer && savedEditText(key) === newer;
      localStorage.setItem = setItem;
      promote();
      keepsBoth = /已设为当前草稿/.test(byId('draft-version-status').textContent) &&
        editStore.read(key).versions.map(version => version.text).join('|') === [older,newer].join('|');
      await openProblem('2020a2');
      await openProblem(id);
      reopened = byId('code').value === older && !!details.querySelector('[data-current-draft]');
    } catch (e) { error = e.message; }
    finally {
      localStorage.setItem = setItem;
      restoreStorage(before);
    }
    ck('草稿版本可设为当前并在重开后续写', preview && blocked && keepsBoth && reopened,
      '载入预览' + preview + ' 写失败保留两版' + blocked + ' 持久切换且保留其他版本' + keepsBoth + ' 重开恢复' + reopened + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const code = [
      '#include <cstdio>',
      '#include <string>',
      'int main(){',
      '  int n=0,m=0;',
      '  if (std::scanf("%d%d",&n,&m)!=2) return 1;',
      "  const std::string out(n,'x'), err(m,'y');",
      '  std::fwrite(out.data(),1,out.size(),stdout);',
      '  std::fwrite(err.data(),1,err.size(),stderr);',
      '}'
    ].join('\n');
    let long = false, exact = false, short = false, noMatch = false, error = '';
    try {
      const id = '2020a3';
      await openProblem(id);
      editValue('code', code);
      editValue('customin', '1100000 23000\n');
      await runCustom();
      const labels = [...byId('customout').querySelectorAll('.lab')];
      long = runSnapshot?.result.exit_code === 0 && runSnapshot.result.out_truncated && runSnapshot.result.err_truncated &&
        labels.length === 2 && labels.every(label => label.textContent.includes('已截断')) &&
        labels[0].nextElementSibling.textContent.length === 1000000 && labels[1].nextElementSibling.textContent.length === 20000;
      const run = input => apiJson('/api/run/' + id, {
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,input})
      });
      const atLimit = await run('1000000 20000\n');
      exact = atLimit.exit_code === 0 && atLimit.out.length === 1000000 && atLimit.err.length === 20000 &&
        atLimit.out_truncated === false && atLimit.err_truncated === false;
      const full = await run('4 3\n');
      short = full.exit_code === 0 && full.out === 'xxxx' && full.err === 'yyy' &&
        full.out_truncated === false && full.err_truncated === false;
      const input = 'test sample', samples = [{input,output:full.out}];
      noMatch = /与本样例期望输出一致/.test(runResultHtml(full,input,samples)) &&
        !/与本样例期望/.test(runResultHtml({...full,out_truncated:true},input,samples));
    } catch (e) { error = e.message; }
    finally {
      runReceipts.delete(openedEditor?.inputKey);
      resetRunOutput();
      restoreStorage(before);
    }
    ck('自测明确标注截断且不比较不完整样例', long && exact && short && noMatch,
      '真实长输出和错误流截断' + long + ' 恰好达到上限不标截断' + exact +
      ' 短输出完整' + short + ' 不用截断输出比较样例' + noMatch + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const id = '2020a4', key = draftKeyFor(id, null);
    const previous = '// 预览中展示的原版\nint main(){return 0;}';
    const current = '// 当前练习稿\nint main(){return 1;}';
    const branch = previous + '\n// 在新副本里继续写';
    const setItem = localStorage.setItem;
    let readOnly = false, blocked = false, preserved = false, error = '';
    try {
      setEditFixture(key, previous);
      editStore.open(key);
      editStore.save(key, current, {keepPrevious:true});
      await openProblem(id);
      const version = editStore.read(key).versions.find(entry => entry.text === previous);
      const details = byId('draftversions');
      details.open = true;
      details.querySelector('[data-version="' + version.id + '"]').click();
      const dialog = byId('history-code'), field = byId('history-code-text');
      const action = byId('history-code-action');
      readOnly = dialog.open && field.readOnly && field.value === previous && action.textContent === '从此版本继续编辑' &&
        byId('code').value === current && savedEditText(key) === current;
      localStorage.setItem = function(name, value){
        if (name.startsWith('edit-version:' + key + ':')) throw new DOMException('quota', 'QuotaExceededError');
        return setItem.call(this, name, value);
      };
      action.click();
      blocked = dialog.open && /浏览器存储已满/.test(byId('history-code-status').textContent) &&
        byId('code').value === current && editStore.read(key).versions.some(entry => entry.id === version.id);
      localStorage.setItem = setItem;
      action.click();
      if (dialog.open || byId('code').value !== previous) throw new Error('未创建可编辑的草稿副本');
      editValue('code', branch);
      await openProblem('2020a3');
      await openProblem(id);
      const data = editStore.read(key);
      preserved = byId('code').value === branch && data.current.text === branch &&
        data.versions.some(entry => entry.id === version.id && entry.text === previous) &&
        data.versions.some(entry => entry.text === current);
    } catch (e) { error = e.message; }
    finally {
      localStorage.setItem = setItem;
      closeHistoryCode();
      restoreStorage(before);
    }
    ck('草稿只读预览和另建副本保留旧版本', readOnly && blocked && preserved,
      '预览不进入编辑区' + readOnly + ' 写入失败保留预览和当前稿' + blocked + ' 编辑副本后仍保留两份原稿' + preserved + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const id = '2020a4', key = 'runin-' + id;
    const original = '8\n9\n', modified = '追加的临时边界\n12\n';
    let peer, repeated = false, reopened = false, discarded = false, warning = false, error = '';
    try {
      setEditFixture(key, original);
      peer = window.open(location.pathname + location.search + '#' + id, 'verify-sample-trial-reload');
      const field = name => peer.document.getElementById(name);
      const ready = () => field('ptitle')?.textContent.startsWith(id + ' · ') && !field('submitbtn')?.disabled;
      if (!peer || !await waitUntil(ready)) throw new Error('同源页面未能打开自测题目');
      field('runfill').click();
      field('customin').value = modified;
      field('customin').dispatchEvent(new peer.Event('input', {bubbles:true}));
      field('runfill').click();
      repeated = field('customin').value === modified && savedEditText(key) === original;
      const old = peer.document;
      peer.location.reload();
      reopened = await waitUntil(() => peer.document !== old && ready()) &&
        field('customin').value === modified && field('runcard').open && savedEditText(key) === original;
      field('runinputundo').querySelector('[onclick="undoSampleInput()"]').click();
      discarded = field('customin').value === original &&
        peer.sessionStorage.getItem(SAMPLE_TRIAL_PREFIX + key) === null && savedEditText(key) === original;
      const setItem = peer.sessionStorage.setItem;
      peer.sessionStorage.setItem = function(name,value){
        if (name.startsWith(SAMPLE_TRIAL_PREFIX)) throw new DOMException('quota','QuotaExceededError');
        return setItem.call(this,name,value);
      };
      try {
        field('runfill').click();
        field('customin').value = modified;
        field('customin').dispatchEvent(new peer.Event('input', {bubbles:true}));
        field('runfill').click();
        warning = /暂存失败/.test(field('runinputtrial-status').textContent) &&
          !field('sample-trial-download').classList.contains('hidden') && field('customin').value === modified;
      } finally {
        peer.sessionStorage.setItem = setItem;
        field('runinputundo').querySelector('[onclick="undoSampleInput()"]').click();
      }
    } catch (e) { error = e.message; }
    finally {
      peer?.close();
      window.focus();
      restoreStorage(before);
    }
    ck('重复填样例和刷新保留临时输入', repeated && reopened && discarded && warning,
      '重复填入保留修改' + repeated + ' 刷新恢复两份' + reopened + ' 主动恢复清理暂存' + discarded + ' 配额失败仍可下载' + warning + ' ' + error);
  }

  {
    const before = snapshotStorage(), sourceFetch = window.fetch;
    const id = '2020a1', endpoint = '/api/problem/' + id;
    let peer, fromTitle = false, fromButton = false, all = false, afterRefresh = false, archiveOrder = false, keptResume = false, error = '';
    try {
      lsDel('mock');
      lsDel('mockSummary');
      const now = Date.now(), oldId = crypto.randomUUID(), latestId = crypto.randomUUID();
      const first = {sessionId:oldId,set:'2020-套一',start:now-120000,end:now-60000,total:2,acCount:1,
        rows:[{id,title:'骑车路线',ac:true,attempts:2}, {id:'2020a2',title:'街灯',ac:false,attempts:0}]};
      const latest = {...first,sessionId:latestId,start:now-30000,end:now,total:1,
        rows:[{id,title:'骑车路线',ac:true,attempts:1}]};
      lsSet('mockHistory',JSON.stringify([first,latest]));
      const problem = await apiGet(endpoint);
      const record = (submission_id, sessionId, time) => ({submission_id,sessionId,time,has_code:true,verdict:'AC'});
      const rows = [record('verify-review-latest',latestId,latest.start),
        record('verify-review-practice',undefined,first.start+1000), record('verify-review-first',oldId,first.start)];
      window.fetch = (url, init) => {
        if (url === endpoint) return Promise.resolve(Response.json({...problem,history:rows}));
        if (url === '/api/history/' + id + '?submission_id=verify-review-first'){
          return Promise.resolve(Response.json({...rows.at(-1),code:'// 本场只读代码\nint main(){return 0;}'}));
        }
        return sourceFetch(url,init);
      };

      await openProblem('2020b1');
      byId('tab-mock').click();
      const picker = byId('mockreview');
      picker.value = '0';
      picker.dispatchEvent(new Event('change',{bubbles:true}));
      byId('mockbox').querySelector('[data-review-problem="' + id + '"]').click();
      const open = () => problemNavigation.ready && problemNavigation.problemId === id;
      if (!await waitUntil(open)) throw new Error('成绩单题目未打开');
      byId('ltab-hist-btn').click();
      const has = key => !!historyBox.querySelector('[data-submission-id="verify-review-' + key + '"]');
      fromTitle = /本场提交（共 2 次/.test(historyBox.textContent) && has('first') && !has('latest') && !has('practice');
      historyBox.querySelector('button[data-submission-id="verify-review-first"]').click();
      const readOnlyArchive = await waitUntil(() => byId('history-code').open && byId('history-code-text').readOnly &&
        byId('history-code-text').value.includes('本场只读代码'));
      closeHistoryCode();
      historyBox.querySelector('[data-history-scope="all"]').click();
      all = ['本场','其他模考','练习或旧记录'].every(label =>
        [...historyBox.querySelectorAll('td:nth-child(2)')].some(cell => cell.textContent === label)) &&
        has('first') && has('latest') && has('practice');
      byId('tab-mock').click();
      byId('mockbox').querySelector('[data-review-history="' + id + '"]').click();
      fromButton = await waitUntil(open) && !byId('ltab-hist').classList.contains('hidden') &&
        has('first') && !has('latest');
      const firstBoundary = byId('problem-prev').disabled && !byId('problem-next').disabled &&
        /本场题目 2 道/.test(byId('solve-review-scope').textContent);
      byId('problem-next').click();
      const nextInScore = await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === '2020a2') &&
        /本场提交（共 0 次）/.test(historyBox.textContent) && !byId('ltab-hist').classList.contains('hidden') &&
        byId('problem-next').disabled && !byId('problem-prev').disabled;
      byId('problem-back').click();
      const returned = problemNavigation.tab === 'mock' && byId('mockreview').value === '0';
      archiveOrder = firstBoundary && nextInScore && returned;
      byId('tab-oj').click();
      keptResume = readOnlyArchive && lsGet('lastProblem') === '2020b1' &&
        byId('resumebar').querySelector('button')?.textContent.startsWith('2020b1');
      await openProblem(id);
      keptResume &&= lsGet('lastProblem') === id;
      fromButton &&= /提交记录/.test(historyBox.textContent) && has('latest') &&
        !historyBox.querySelector('[data-history-scope]');

      peer = window.open(location.pathname + location.search + '#mock', 'verify-score-selection-reload');
      const element = id => peer.document.getElementById(id);
      const attempts = () => element('mockbox').querySelector('.mock-review-question')?.closest('tr').cells[2].textContent;
      if (!peer || !await waitUntil(() => element('mockreview') && attempts() === '1')) throw new Error('另一标签页成绩单未就绪');
      element('mockreview').value = '0';
      element('mockreview').dispatchEvent(new peer.Event('change',{bubbles:true}));
      const selected = element('mockreview').value === '0' && attempts() === '2';
      const oldDoc = peer.document;
      peer.location.reload();
      if (!await waitUntil(() => peer.document !== oldDoc && element('mockreview'))) throw new Error('成绩单刷新后未就绪');
      afterRefresh = selected && element('mockreview').value === '0' && attempts() === '2';
    } catch (e) { error = e.message; }
    finally {
      window.fetch = sourceFetch;
      peer?.close();
      window.focus();
      backToList();
      mockReview = null;
      restoreStorage(before);
      syncMockState();
    }
    ck('成绩单题目与查看本场提交按场次定位', fromTitle && fromButton && all,
      '题名入口显示本场' + fromTitle + ' 直达本场记录，普通练习恢复全部' + fromButton +
      ' 全部历史标注来源' + all + ' ' + error);
    ck('刷新成绩单保留已选旧场', afterRefresh, '原本两场含不同提交次数，刷新仍显示选中旧场' + afterRefresh + ' ' + error);
    ck('成绩单入口按本场翻题并返回本场', archiveOrder, '首尾边界、下一题仍为本场提交、返回原成绩单' + archiveOrder + ' ' + error);
    ck('只读复盘保留日常续做位置', keptResume, '查看存档与本场翻题保留原位置，主动进入练习时继续记录' + keptResume + ' ' + error);
  }

  {
    const before = snapshotStorage(), originalFetch = window.fetch, release = deferred();
    let running, pending = false, exact = false, other = false, practice = false, error = '';
    try {
      lsDel('mock');
      const session = await apiJson('/api/mock/start', {method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({set:'2020-套一',durMs:120000})});
      lsSet('mock',JSON.stringify({...session,scopedDrafts:true}));
      syncMockState();
      const id = '2020a2', marker = 'self-run kept after settlement';
      await openProblem(id);
      editValue('code', '#include <cstdio>\nint main(){std::puts("' + marker + '");}');
      window.fetch = async (url, init) => {
        const response = await originalFetch(url,init);
        if (url === '/api/run/' + id) await release.promise;
        return response;
      };
      running = runCustom();
      byId('tab-mock').click();
      pending = /2020a2.*模考自测正在运行/.test(byId('runreceipttext').textContent);
      await endMock();
      if (getMock()) throw new Error('模考未结算');
      const score = getMockHistory().find(summary => sameMockScore(summary,session));
      if (!score) throw new Error('没有生成成绩单');
      pending &&= /2020a2.*模考自测正在运行/.test(byId('runreceipttext').textContent);
      release.resolve();
      await running;
      const receipt = () => byId('review-run-actions')?.querySelector('[data-question="' + id + '"]');
      receipt()?.click();
      const dialog = byId('review-run-dialog');
      exact = dialog.open && /2020a2.*本场自测/.test(byId('review-run-title').textContent) &&
        byId('review-run-output').textContent.includes(marker) &&
        score.rows.find(row => row.id === id).attempts === 0;
      dialog.querySelector('form button').click();
      const unrelated = {...score,sessionId:crypto.randomUUID()};
      saveMockHistory([score,unrelated]);
      selectMockReview(1);
      other = !receipt() && byId('review-run-actions').classList.contains('hidden');
      selectMockReview(0);
      other &&= !!receipt();
      await openProblem(id);
      practice = !byId('customout').textContent && !dialog.open && byId('runreceipt-view').classList.contains('hidden');
    } catch (e) { error = e.message; }
    finally {
      release.resolve();
      await running;
      window.fetch = originalFetch;
      closeReviewRun();
      restoreStorage(before);
      mockReview = null;
      renderMock();
    }
    ck('交卷后返回的自测结果可在本场成绩单回看', pending && exact && other && practice,
      '等待期间允许结算' + pending + ' 本场查看真实输出' + exact + ' 不串到其他场次' + other +
      ' 练习编辑区独立' + practice + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const code = 'signed int main(){ return 0; }\n';
    let toolbar = false, library = false, runs = false, error = '';
    try {
      await openProblem('2020a2');
      editValue('code',code);
      byId('starterbtn').click();
      toolbar = byId('code').value === code && /已有 main\(\)/.test(byId('template-status').textContent);
      if (byId('tplbtn').getAttribute('aria-expanded') === 'false') byId('tplbtn').click();
      [...byId('tplpanel').querySelectorAll('.tplbtn')].find(button => button.textContent.startsWith('万能开头')).click();
      library = byId('code').value === code && /已有 main\(\)/.test(byId('template-status').textContent) &&
        savedEditText('draft-2020a2') === code;
      await runCustom();
      runs = runSnapshot?.result.exit_code === 0 && /运行完成/.test(byId('customout').textContent);
    } catch (e) { error = e.message; }
    finally {
      if (byId('tplbtn').getAttribute('aria-expanded') === 'true') byId('tplbtn').click();
      restoreStorage(before);
    }
    ck('已有 main 时两处万能开头都保留可运行代码', toolbar && library && runs,
      '工具栏给提示' + toolbar + ' 模板库给提示' + library + ' 真实自测成功' + runs + ' ' + error);
  }

  {
    const before = snapshotStorage();
    let peer, kept = false, navigation = false, error = '';
    try {
      peer = window.open(location.pathname + location.search + '#oj', 'verify-practice-filter-reload');
      const element = id => peer.document.getElementById(id);
      const rows = () => [...element('setlist').querySelectorAll('.prow')].map(row => row.dataset.id).join(',');
      if (!peer || !await waitUntil(() => element('setlist')?.querySelector('.ptable, .empty'))) throw new Error('题库未就绪');
      for (const chip of element('tagchips').querySelectorAll('[data-tag][aria-pressed="true"]')) chip.click();
      element('searchbox').value = '2020a';
      element('searchbox').dispatchEvent(new peer.Event('input',{bubbles:true}));
      element('diffilter').querySelector('[data-d="medium"]').click();
      element('statfilter').querySelector('[data-f="all"]').click();
      element('tagchips').querySelector('[data-tag="模拟"]').click();
      element('listsort').value = 'difficulty';
      element('listsort').dispatchEvent(new peer.Event('change',{bubbles:true}));
      const expected = rows();
      const id = '2020a1';
      element('setlist').querySelector('[data-id="' + id + '"]').click();
      const onProblem = problem => element('ptitle')?.textContent.startsWith(problem + ' · ') && !element('submitbtn')?.disabled;
      if (!await waitUntil(() => onProblem(id))) throw new Error('练习题未打开');
      const old = peer.document;
      peer.location.reload();
      if (!await waitUntil(() => peer.document !== old && onProblem(id))) throw new Error('刷新后练习题未打开');
      navigation = expected === '2020a1,2020a2' && element('problem-prev').disabled && !element('problem-next').disabled;
      element('problem-next').click();
      navigation &&= await waitUntil(() => onProblem('2020a2')) && element('problem-next').disabled;
      element('problem-back').click();
      kept = rows() === expected && expected === '2020a1,2020a2' &&
        element('searchbox').value === '2020a' && element('listsort').value === 'difficulty' &&
        element('diffilter').querySelector('[data-d="medium"]').getAttribute('aria-pressed') === 'true' &&
        element('tagchips').querySelector('[data-tag="模拟"]').getAttribute('aria-pressed') === 'true';
    } catch (e) { error = e.message; }
    finally {
      peer?.close();
      window.focus();
      restoreStorage(before);
    }
    ck('练习刷新保留搜索、难度、考点和排序', kept && navigation,
      '返回仍为原来的两题和排序' + kept + ' 刷新后上下题沿用原顺序' + navigation + ' ' + error);
  }

  {
    const before = snapshotStorage(), fetchWithoutProbe = window.fetch;
    const padding = 'verify-mock-score-quota';
    let peer, serverScore, requests = 0, visible = false, downloaded = false, survived = false, retried = false, error = '';
    try {
      lsDel('mock');
      const session = await apiJson('/api/mock/start', {method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({set:'2020-套一',durMs:120000})});
      lsSet('mock',JSON.stringify({...session,scopedDrafts:true}));
      syncMockState();
      byId('tab-mock').click();
      let low = 0, high = 6 * 1024 * 1024;
      while (high - low > 1){
        const length = (low + high) >>> 1;
        if (lsSet(padding,'a'.repeat(length))) low = length;
        else high = length;
      }
      if (!lsSet(padding,'a'.repeat(low - 64))) throw new Error('无法设置浏览器配额边界');
      window.fetch = async (url, init) => {
        const response = await fetchWithoutProbe(url,init);
        if (url === '/api/mock/summary'){
          requests++;
          serverScore = await response.clone().json();
        }
        return response;
      };
      await endMock();
      const cutoff = getMock()?.end;
      const pane = byId('mock-pending-score');
      visible = serverScore?.total === 5 && getMock()?.sessionId === session.sessionId &&
        pane?.querySelectorAll('tr').length === 6 && pane.textContent.includes('0 / 5') &&
        byId('mock-end-button').textContent === '重试保存成绩' && /浏览器未能保存/.test(byId('mockbox').textContent);

      const makeUrl = URL.createObjectURL, anchorClick = HTMLAnchorElement.prototype.click;
      let file, filename;
      try {
        URL.createObjectURL = function(blob){ file = blob; return makeUrl.call(this,blob); };
        HTMLAnchorElement.prototype.click = function(){ filename = this.download; };
        byId('mock-pending-download')?.click();
      } finally {
        URL.createObjectURL = makeUrl;
        HTMLAnchorElement.prototype.click = anchorClick;
      }
      downloaded = filename === 'mock-score-' + session.sessionId + '.json' &&
        JSON.stringify(JSON.parse(await file.text())) === JSON.stringify(serverScore);

      peer = window.open(location.pathname + location.search + '#mock', 'verify-pending-score-reload');
      const display = () => peer.document.getElementById('mock-pending-score')?.textContent.includes('0 / 5');
      if (!peer || !await waitUntil(display)) throw new Error('待保存成绩未恢复');
      const old = peer.document;
      peer.location.reload();
      survived = await waitUntil(() => peer.document !== old && display()) &&
        peer.document.getElementById('mock-pending-download')?.getClientRects().length > 0;
      peer.close();
      peer = null;
      lsDel(padding);
      await endMock();
      const matches = getMockHistory().filter(sum => sum.sessionId === session.sessionId);
      retried = !getMock() && requests === 1 && matches.length === 1 && matches[0].end === cutoff &&
        !sessionStorage.getItem(PENDING_MOCK_SCORE_KEY) && byId('mockreviewtitle')?.getClientRects().length > 0;
    } catch (e) { error = e.message; }
    finally {
      peer?.close();
      window.focus();
      window.fetch = fetchWithoutProbe;
      lsDel(padding);
      setPendingMockScore(null);
      restoreStorage(before);
      mockReview = null;
      syncMockState();
    }
    ck('存储快满仍展示并下载成绩，释放空间后可保存', visible && downloaded && survived && retried,
      '真实配额失败仍展示' + visible + ' 下载完整成绩' + downloaded + ' 刷新保留待保存成绩' + survived +
      ' 同一截止时间保存且不重算' + retried + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const id = '2020a2', bad = 'int main(){\n    return verify_missing_compile_line;\n}\n';
    const changed = '// 新稿第一行\n// 新稿第二行\n// 新稿第三行\n' + bad;
    let direct = false, self = false, submission = false, history = false, feedbackOk = false, locateOk = false, compileDetailOk = false,
      squiggleVisible = false, squiggleCleared = false, error = '';
    try {
      await openProblem(id);
      editValue('code',bad);
      await runCustom();
      squiggleVisible = await waitUntil(() => {
        const box = byId('code-squiggles');
        return !box.classList.contains('hidden') &&
          [...box.querySelectorAll('.code-squiggle')].some(item => item.textContent.includes('verify_missing_compile_line'));
      });
      const detailText = byId('editor-run-detail').textContent;
      const locateButton = byId('editor-run-locate');
      const firstErrorLine = byId('code').value.indexOf('    return');
      feedbackOk = /处错误/.test(detailText) && /首个第 \d+ 行/.test(detailText) && !locateButton.classList.contains('hidden');
      locateButton.click();
      locateOk = !byId('code-error-line').classList.contains('hidden') && byId('code').selectionStart === firstErrorLine;
      const compileButton = byId('customout').querySelector('[data-compile-line="2"]');
      compileDetailOk = !!compileButton && compileButton.textContent.includes('列') && Number(compileButton.dataset.compileCol) > 0;
      const clickLine = container => byId(container).querySelector('[data-compile-line="2"]').click();
      const oldLine = byId('code').value.indexOf('    return');
      clickLine('customout');
      direct = !byId('history-code').open && byId('code').selectionStart === oldLine;
      editValue('code',changed);
      squiggleCleared = await waitUntil(() => {
        const box = byId('code-squiggles');
        return box.classList.contains('hidden') || !box.textContent;
      });
      const verified = label => {
        const field = byId('history-code-text');
        return byId('history-code').open && field.readOnly && field.value === bad &&
          field.value.slice(field.selectionStart,field.selectionEnd) === '    return verify_missing_compile_line;' &&
          byId('code').value === changed && byId('history-code-title').textContent.includes(label);
      };
      clickLine('customout');
      self = verified('自测时的代码') && byId('run-source').textContent.includes('已变更');
      closeHistoryCode();

      editValue('code',bad);
      await submitCode();
      const hasRecord = () => HIST.find(rec => rec.ce?.includes('verify_missing_compile_line'));
      if (!await waitUntil(() => !!hasRecord())) throw new Error('未找到本次真实编译错误提交');
      const record = hasRecord();
      editValue('code',changed);
      clickLine('verdictbox');
      submission = verified('提交时的代码') && byId('submitted-code-note').textContent.includes('已修改');
      closeHistoryCode();

      byId('ltab-hist-btn').click();
      historyBox.querySelector('.hist-detail[data-submission-id="' + record.submission_id + '"]').click();
      clickLine('verdictbox');
      history = await waitUntil(() => verified('存档的提交代码'));
    } catch (e) { error = e.message; }
    finally {
      closeHistoryCode();
      clearCodeErrorLine();
      restoreStorage(before);
    }
    ck('编译错误用对应代码定位且不改新稿', direct && self && submission && history && feedbackOk && locateOk && compileDetailOk && squiggleVisible && squiggleCleared,
      '代码一致定位编辑器' + direct + ' 已修改的自测打开快照' + self + ' 已修改的提交打开快照' + submission +
      ' 真实历史记录定位存档' + history + ' 错误摘要与首错定位' + (feedbackOk && locateOk) + ' 行列显示' + compileDetailOk +
      ' 错误波浪线' + squiggleVisible + ' 改稿后清除' + squiggleCleared + ' ' + error);
  }

  {
    const before = snapshotStorage();
    let peer, previous = false, forward = false, next = false, error = '';
    try {
      peer = window.open(location.pathname + location.search + '#oj', 'verify-practice-back-filters');
      const element = id => peer.document.getElementById(id);
      const emit = (target,type) => target.dispatchEvent(new peer.Event(type,{bubbles:true}));
      const row = id => element('setlist')?.querySelector('[data-id="' + id + '"]');
      const opened = id => peer.location.hash === '#'+id &&
        element('ptitle')?.textContent.startsWith(id+' · ') && !element('submitbtn')?.disabled;
      if (!peer || !await waitUntil(() => row('2020a1'))) throw new Error('题库未就绪');
      const filter = (search, difficulty, sort) => {
        element('searchbox').value = search;
        emit(element('searchbox'),'input');
        element('diffilter').querySelector('[data-d="'+difficulty+'"]').click();
        element('listsort').value = sort;
        emit(element('listsort'),'change');
      };
      filter('2020a','medium','difficulty');
      element('tagchips').querySelector('[data-tag="模拟"]').click();
      row('2020a1').click();
      if (!await waitUntil(() => opened('2020a1'))) throw new Error('原题未打开');
      element('problem-back').click();
      element('tagchips').querySelector('[data-tag="模拟"]').click();
      filter('2020b','all','set');
      row('2020b1').click();
      if (!await waitUntil(() => opened('2020b1'))) throw new Error('新筛选题未打开');
      const goBack = async () => {
        peer.history.back();
        if (!await waitUntil(() => peer.location.hash === '' && !element('listpage').classList.contains('hidden'))) return false;
        peer.history.back();
        return waitUntil(() => opened('2020a1'));
      };
      previous = await goBack() &&
        element('searchbox').value === '2020a' && element('listsort').value === 'difficulty' &&
        element('diffilter').querySelector('[data-d="medium"]').getAttribute('aria-pressed') === 'true' &&
        element('tagchips').querySelector('[data-tag="模拟"]').getAttribute('aria-pressed') === 'true' &&
        element('problem-prev').disabled;

      peer.history.forward();
      if (!await waitUntil(() => peer.location.hash === '' && !element('listpage').classList.contains('hidden'))) throw new Error('前进未恢复列表');
      peer.history.forward();
      forward = await waitUntil(() => opened('2020b1')) &&
        element('searchbox').value === '2020b' && element('listsort').value === 'set' &&
        element('tagchips').querySelector('[data-tag="模拟"]').getAttribute('aria-pressed') === 'false';
      if (!await goBack()) throw new Error('再次后退未回到原题');
      element('problem-next').click();
      next = await waitUntil(() => opened('2020a2'));
    } catch (e) { error = e.message; }
    finally {
      peer?.close();
      window.focus();
      restoreStorage(before);
    }
    ck('浏览器前进后退恢复该次筛选并按原范围翻题', previous && forward && next,
      '后退恢复搜索难度排序考点' + previous + ' 前进恢复另一套条件' + forward + ' 无需刷新翻到原范围下一题' + next + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const original = [
      '#include <bits/stdc++.h>',
      'using namespace std;',
      'using ll = long long;',
      'int helper(){',
      '    int n=2; vector<ll> a={0,1,2};',
      '    return 1;',
      '}',
      'int main(){',
      '    int n=2; vector<ll> a={0,3,4};',
      '    return 0;',
      '}'
    ].join('\n');
    let choice = false, locate = false, inMain = false, atCaret = false, error = '';
    try {
      await openProblem('2020a1');
      editValue('code',original);
      const editor = byId('code'), dialog = byId('template-placement');
      if (!tplOpen) byId('tplbtn').click();
      const insert = [...byId('tplpanel').querySelectorAll('.tplbtn')].find(button => button.textContent.startsWith('前缀和'));
      const placeInHelper = () => editor.setSelectionRange(original.indexOf('    return 1;'),original.indexOf('    return 1;'));
      placeInHelper();
      insert.click();
      choice = dialog.open && editor.value === original && /main\(\) 之外.*前缀和/.test(byId('template-placement-note').textContent);
      dialog.querySelector('form button').click();
      choice &&= !dialog.open && editor.value === original;
      placeInHelper();
      insert.click();
      byId('template-place-main').click();
      locate = !dialog.open && editor.value === original && document.activeElement === editor &&
        editor.selectionStart === original.indexOf('int main(){') + 'int main(){'.length;
      const target = original.indexOf('    return 0;');
      editor.setSelectionRange(target,target);
      insert.click();
      const generated = editor.value;
      await runCustom();
      inMain = !dialog.open && generated.indexOf('pre(n') > generated.indexOf('int main()') &&
        generated.indexOf('pre(n') < generated.indexOf('    return 0;') && runSnapshot?.result.exit_code === 0;
      editValue('code',original);
      placeInHelper();
      insert.click();
      byId('template-place-caret').click();
      const copied = editor.value;
      await runCustom();
      atCaret = !dialog.open && copied.indexOf('pre(n') > copied.indexOf('int helper()') &&
        copied.indexOf('pre(n') < copied.indexOf('int main()') && /光标处/.test(byId('template-status').textContent) &&
        runSnapshot?.result.exit_code === 0;
    } catch (e) { error = e.message; }
    finally {
      closeTemplatePlacement();
      if (tplOpen) byId('tplbtn').click();
      restoreStorage(before);
    }
    ck('模板在其他代码块先询问位置，两条插入路径可编译', choice && locate && inMain && atCaret,
      '先询问且取消保留代码' + choice + ' 跳到 main 选位置' + locate +
      ' main 内插入可自测' + inMain + ' 确认在光标处插入可自测' + atCaret + ' ' + error);
  }

  {
    const before = snapshotStorage(), originalFetch = window.fetch;
    const padding = 'verify-full-mock-cutoff';
    let peer, sent = 0, recorded = false, frozen = false, recovered = false, error = '';
    try {
      lsDel('mock');
      const session = await apiJson('/api/mock/start', {method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({set:'2020-套一',durMs:120000})});
      lsSet('mock', JSON.stringify({...session, scopedDrafts:true}));
      byId('tab-mock').click();
      let low = 0, high = 6 * 1024 * 1024;
      while (high - low > 1){
        const size = (low + high) >>> 1;
        if (lsSet(padding, 'x'.repeat(size))) low = size;
        else high = size;
      }
      if (lsSet('verify-quota-extra', '1')) throw new Error('测试没有达到实际配额边界');
      window.fetch = (url, init) => {
        if (url === '/api/mock/summary') sent++;
        return originalFetch(url, init);
      };
      await endMock();
      const cutoff = getMock()?.end;
      const progress = await apiGet('/api/mock/progress?sessionId=' + session.sessionId);
      recorded = sent === 1 && JSON.parse(lsGet('mock')).end === undefined &&
        progress.closed === true && progress.end === cutoff && byId('mock-pending-download')?.getClientRects().length > 0;
      await openProblem(session.problemIds[0]);
      frozen = byId('submitbtn').disabled && /成绩待保存/.test(byId('solvecount').textContent);
      byId('tab-mock').click();
      peer = window.open(location.pathname + location.search + '#oj', 'verify-full-mock-reload');
      const peerReady = () => peer.getMock?.()?.end === cutoff &&
        peer.document.getElementById('mockbanner-action')?.getClientRects().length;
      if (!peer || !await waitUntil(peerReady)) throw new Error('另一个页面未读取截止时间');
      peer.sessionStorage.removeItem(MOCK_CUTOFF_KEY);
      peer.sessionStorage.removeItem(PENDING_MOCK_SCORE_KEY);
      const oldDocument = peer.document;
      peer.location.reload();
      const serverBacked = await waitUntil(() => peer.document !== oldDocument && peerReady());
      lsDel(padding);
      await endMock();
      recovered = serverBacked && !getMock() && sent === 1 &&
        getMockHistory().some(score => score.sessionId === session.sessionId && score.end === cutoff);
    } catch (e) { error = e.message; }
    finally {
      peer?.close();
      window.focus();
      window.fetch = originalFetch;
      lsDel(padding);
      setLocalMockCutoff(null);
      setPendingMockScore(null);
      restoreStorage(before);
      mockReview = null;
      syncMockState();
    }
    ck('存储完全写满仍交卷并固定服务端截止', recorded && frozen && recovered,
      '真实满配额仍发请求' + recorded + ' 停止答题' + frozen + ' 其他页面恢复截止并只重试保存' + recovered + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const question = '2020a1', practice = '// 该题原练习稿', exam = '// 另一页面中的模考稿';
    let peer, kept = false, blocked = false, resumed = false, error = '';
    try {
      lsDel('mock');
      setEditFixture(draftKeyFor(question, null), practice);
      peer = window.open(location.pathname + location.search + '#' + question, 'verify-exam-closed-peer');
      const element = name => peer.document.getElementById(name);
      if (!peer || !await waitUntil(() => element('code')?.value === practice && !element('submitbtn').disabled)){
        throw new Error('另一页练习稿未就绪');
      }
      const session = await apiJson('/api/mock/start', {method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({set:'2020-套一',durMs:120000})});
      lsSet('mock', JSON.stringify({...session, scopedDrafts:true}));
      if (!await waitUntil(() => element('code').value === '' && element('tplbtn').disabled)) throw new Error('另一页未进入模考');
      element('code').value = exam;
      element('code').dispatchEvent(new peer.Event('input',{bubbles:true}));
      let posts = 0, payload;
      const peerFetch = peer.fetch.bind(peer);
      peer.fetch = (url, init) => {
        if (url !== '/api/submit/' + question) return peerFetch(url, init);
        posts++;
        payload = JSON.parse(init.body);
        return Promise.resolve(Response.json({verdict:'AC', saved:true, recorded:false,cases:[]}));
      };
      byId('tab-mock').click();
      await endMock();
      kept = await waitUntil(() => element('closed-mock-editor').getClientRects().length > 0) &&
        element('code').value === exam && element('code').readOnly &&
        element('closed-mock-score').getClientRects().length > 0;
      element('code').dispatchEvent(new peer.KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));
      await peer.submitCode();
      blocked = posts === 0 && element('submitbtn').disabled && element('runbtn').disabled;
      element('closed-mock-practice').click();
      resumed = await waitUntil(() => element('code').value === practice && !element('submitbtn').disabled) &&
        !element('code').readOnly && element('closed-mock-editor').classList.contains('hidden');
      await peer.submitCode();
      resumed &&= posts === 1 && payload.code === practice && payload.sessionId === undefined &&
        savedEditText(draftKeyFor(question, session)) === exam;
    } catch (e) { error = e.message; }
    finally {
      peer?.close();
      window.focus();
      restoreStorage(before);
      mockReview = null;
      syncMockState();
    }
    ck('另一标签页交卷后保留答题稿直到明确切回练习', kept && blocked && resumed,
      '本场稿与通知' + kept + ' 按钮和快捷键不误交' + blocked + ' 确认后的练习提交' + resumed + ' ' + error);
  }

  {
    const before = snapshotStorage(), question = '2020a4', key = 'runin-2020a4';
    const original = '共同自测底稿', local = '本页边界输入', other = '另一页普通输入';
    let peer, initial = false, preserved = false, restored = false, error = '';
    try {
      setEditFixture(key, original);
      await openProblem(question);
      byId('runcard').open = true;
      peer = window.open(location.pathname + location.search + '#' + question, 'verify-shared-run-input');
      const input = () => peer.document.getElementById('customin');
      initial = await waitUntil(() => input()?.value === original) && byId('customin').value === original;
      if (!initial) throw new Error('旧版自测输入未恢复');
      editValue('customin', local);
      input().value = other;
      input().dispatchEvent(new peer.Event('input',{bubbles:true}));
      const contents = editStore.read(key).versions.map(version => version.text);
      preserved = contents.includes(local) && contents.includes(other) && byId('customin').value === local;
      await openProblem('2020a5');
      await openProblem(question);
      byId('runcard').open = true;
      const picker = byId('runinversions');
      picker.open = true;
      const current = byId('customin').value;
      const wanted = current === local ? other : local;
      const alternative = editStore.read(key).versions.find(version => version.text === wanted);
      picker.querySelector('[data-version="' + alternative?.id + '"]')?.click();
      restored = byId('customin').value === wanted && document.activeElement === byId('customin') &&
        editStore.read(key).versions.length === 2;
    } catch (e) { error = e.message; }
    finally {
      peer?.close();
      window.focus();
      restoreStorage(before);
    }
    ck('同题跨标签页各自保存和载入自测输入', initial && preserved && restored,
      '读取旧输入' + initial + ' 两份并存' + preserved + ' 切题后可选版本' + restored + ' ' + error);
  }

  {
    const before = snapshotStorage(), originalFetch = window.fetch;
    const question = '2020a2';
    let explicit = false, submitted = false, historyRestored = false, reviewProgress = false, error = '';
    try {
      lsDel('mock');
      const now = Date.now(), sessionId = crypto.randomUUID();
      const rows = ['2020a1',question,'2020a3'].map((id, i) => ({id,title:id,ac:i===0,attempts:i===0 ? 1 : 0}));
      const score = {sessionId,set:'2020-套一',start:now-120000,end:now-60000,rows,total:3,acCount:1};
      lsSet('mockHistory',JSON.stringify([score]));
      const problem = await apiGet('/api/problem/' + question);
      const list = await apiGet('/api/problems');
      const record = {submission_id:'verify-study-after-review',verdict:'AC',time:now,has_code:true};
      let historyRows = [], submittedPayload = null;
      window.fetch = (url, init) => {
        if (url === '/api/submit/' + question){
          submittedPayload = JSON.parse(init.body);
          historyRows = [record];
          const status = list.status[question] ?? {attempts:0,total_attempts:0};
          list.status[question] = {...status,verdict:'AC',ever_ac:true,last_practice_ac:now,
            attempts:status.attempts + 1,total_attempts:status.total_attempts + 1};
          return Promise.resolve(Response.json({verdict:'AC',saved:true,recorded:true,cases:[]}));
        }
        if (url === '/api/problem/' + question) return Promise.resolve(Response.json({...problem,history:historyRows}));
        if (url === '/api/history/' + question + '?brief=1') return Promise.resolve(Response.json(historyRows));
        if (url === '/api/problems') return Promise.resolve(Response.json(list));
        return originalFetch(url, init);
      };

      await openProblem('2020b1');
      await openScoreProblem(score, question, true);
      const read = /本场提交（共 0 次）/.test(historyBox.textContent) && lsGet('lastProblem') === '2020b1';
      byId('review-start-practice').click();
      explicit = read && !currentArchive() && !history.state?.archive && lsGet('lastProblem') === question &&
        !historyBox.querySelector('[data-history-scope]') && document.activeElement === byId('code');

      await openProblem('2020b1');
      await openScoreProblem(score, question, true);
      editValue('code','int main(){return 0;}');
      await submitCode();
      const hasRecord = () => historyBox.querySelector('[data-submission-id="verify-study-after-review"]');
      submitted = await waitUntil(hasRecord) && submittedPayload?.sessionId === undefined && !currentArchive() &&
        lsGet('lastProblem') === question && /提交记录/.test(historyBox.textContent);
      history.back();
      historyRestored = await waitUntil(() => currentArchive()?.score.sessionId === sessionId) &&
        /本场提交（共 0 次）/.test(historyBox.textContent) && !hasRecord();

      // 早于交卷的 AC 和其他模考的结果都不计为补做进展。
      list.status['2020a3'] = {verdict:'AC',ever_ac:true,last_practice_ac:score.end-1};
      byId('tab-mock').click();
      byId('mock-review-practice').click();
      await loadList();
      const marked = id => listBox.querySelector('[data-id="' + id + '"] .pttl')?.textContent.includes('补做已通过');
      const attempts = listBox.querySelector('[data-id="' + question + '"] td:last-child')?.textContent;
      reviewProgress = /本场未完成 2 道.*补做已通过 1 \/ 2/.test(byId('reviewbar').textContent) &&
        marked(question) && !marked('2020a3') && attempts === '0 次' &&
        getMockHistory()[0].acCount === 1;
    } catch (e) { error = e.message; }
    finally {
      window.fetch = originalFetch;
      reviewPractice = null;
      mockReview = null;
      backToList();
      restoreStorage(before);
      await loadList();
    }
    ck('成绩单可明确切换练习，练习提交更新历史和续做', explicit && submitted && historyRestored,
      '开始练习入口' + explicit + ' 练习提交可见' + submitted + ' 浏览器后退恢复本场' + historyRestored + ' ' + error);
    ck('补做进度独立于原成绩和原提交次数', reviewProgress, '只计交卷后的练习 AC，原场成绩保持' + reviewProgress + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const target = '2025-4', fixtureIds = ['2020a2','2025-3',target,'2025-5'];
    const previousStatus = new Map(fixtureIds.map(id => [id,STATUS[id]]));
    let next = false, previous = false, error = '';
    try {
      backToList();
      byId('tab-oj').click();
      byId('searchbox').value = '';
      setDiffFilter('all');
      tagFilter.clear();
      for (const id of fixtureIds) delete STATUS[id];
      setListSort('set');
      setStatusFilter('todo');
      const ids = [...listBox.querySelectorAll('.prow')].map(row => row.dataset.id);
      const position = ids.indexOf(target);
      if (position <= 1 || position >= ids.length - 1) throw new Error('测试题未处于筛选列表中间');
      listBox.querySelector('[data-id="' + target + '"]').click();
      if (!await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === target)) throw new Error('未打开筛选中的题');
      STATUS[target] = {verdict:'AC',ever_ac:true,total_attempts:1};
      renderSidebar();
      if (listBox.querySelector('[data-id="' + target + '"]')) throw new Error('已做题仍在未做筛选');
      byId('problem-next').click();
      next = await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === ids[position + 1]);
      history.back();
      if (!await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === target)) throw new Error('未返回做过的原题');
      byId('problem-prev').click();
      previous = await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === ids[position - 1]);
    } catch (e) { error = e.message; }
    finally {
      for (const [id,status] of previousStatus){
        if (status) STATUS[id] = status;
        else delete STATUS[id];
      }
      setStatusFilter('all');
      backToList();
      restoreStorage(before);
    }
    ck('做完筛选中的题后沿原位置向前和向后翻题', next && previous,
      '移出未做筛选还能找下一题' + next + ' 后退后可找上一题' + previous + ' ' + error);
  }

  {
    const before = snapshotStorage(), question = '2020a2';
    const faulty = 'int main(){\n    return verify_archived_missing;\n}\n';
    const changed = '// 已改成另一份答卷\nint main(){return 0;}\n';
    const input = '9 7 5\n';
    let located = false, unchanged = false, error = '';
    try {
      lsDel('mock');
      const session = await apiJson('/api/mock/start', {method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({set:'2020-套一',durMs:120000})});
      lsSet('mock', JSON.stringify({...session,scopedDrafts:true}));
      await openProblem(question);
      editValue('code', faulty);
      editValue('customin', input);
      await runCustom();
      if (!runSnapshot?.result.ce) throw new Error('未得到真实编译错误');
      editValue('code', changed);
      byId('tab-mock').click();
      await endMock();
      byId('review-run-actions').querySelector('[data-question="' + question + '"]').click();
      const dialog = byId('review-run-dialog'), field = byId('review-run-code');
      const line = dialog.querySelector('[data-compile-line="2"]');
      line?.click();
      located = dialog.open && byId('review-run-source').open && field.readOnly && field.value === faulty &&
        document.activeElement === field && field.value.slice(field.selectionStart,field.selectionEnd).includes('verify_archived_missing') &&
        byId('review-run-input').readOnly && byId('review-run-input').value === input;
      unchanged = savedEditText(draftKeyFor(question, session)) === changed;
    } catch (e) { error = e.message; }
    finally {
      closeReviewRun();
      restoreStorage(before);
      mockReview = null;
      syncMockState();
    }
    ck('成绩单自测行号定位到当次只读代码并保留输入', located && unchanged,
      '定位真实编译错误与对应输入' + located + ' 最新模考稿保持' + unchanged + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const code = '#include <bits/stdc++.h>\nusing namespace std;\nusing ll=long long;\nint main(){\n' +
      '    int n=2; vector<ll> a={1,2};\n    const char* s="normal label";\n' +
      '    const char* r=R"tag(raw text)tag";\n    return n - 2;\n}\n';
    let refused = false, safe = false, error = '';
    try {
      await openProblem('2020a1');
      editValue('code', code);
      if (!tplOpen) byId('tplbtn').click();
      const editor = byId('code');
      const template = [...byId('tplpanel').querySelectorAll('.tplbtn')].find(button => button.textContent.startsWith('前缀和'));
      refused = ['normal label','raw text','n - 2'].every(text => {
        const where = code.indexOf(text) + 2;
        editor.setSelectionRange(where, where);
        template.click();
        return editor.value === code && document.activeElement === editor && /两条语句之间/.test(byId('template-status').textContent);
      });
      const boundary = code.indexOf('    return');
      editor.setSelectionRange(boundary,boundary);
      template.click();
      await runCustom();
      safe = editor.value.includes('pre(n') && runSnapshot?.result.exit_code === 0;
    } catch (e) { error = e.message; }
    finally {
      if (tplOpen) byId('tplbtn').click();
      restoreStorage(before);
    }
    ck('模板跳过字符串和语句中段，安全位置仍可编译', refused && safe,
      '普通字符串、原始字符串、表达式都保留原稿' + refused + ' 移到语句边界后实测编译' + safe + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const target = '2025-5';
    let command = false, browserBack = false, error = '';
    try {
      backToList();
      byId('searchbox').value = '';
      setDiffFilter('all');
      tagFilter.clear();
      setStatusFilter('all');
      const row = () => listBox.querySelector('[data-id="' + target + '"]');
      const withinView = () => {
        const bounds = row().getBoundingClientRect();
        return bounds.top >= 0 && bounds.bottom <= innerHeight;
      };
      row().scrollIntoView({block:'center'});
      row().focus({preventScroll:true});
      const initial = window.scrollY;
      if (initial <= 0 || !withinView()) throw new Error('未滚动到靠下题目');
      row().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
      const opened = () => problemNavigation.ready && problemNavigation.problemId === target;
      if (!await waitUntil(opened)) throw new Error('键盘未打开该题');
      byId('problem-back').click();
      const restored = () => window.scrollY > 0 && document.activeElement === row() && withinView();
      command = restored();
      row().click();
      if (!await waitUntil(opened)) throw new Error('未重新打开原题');
      history.back();
      browserBack = await waitUntil(() => !problemNavigation.problemId && restored());
    } catch (e) { error = e.message; }
    finally {
      backToList();
      restoreStorage(before);
      window.scrollTo(0,0);
    }
    ck('返回题库按钮和浏览器后退都恢复原行与滚动', command && browserBack,
      '原题回到视口并获焦' + command + ' 后退恢复原行' + browserBack + ' ' + error);
  }

  {
    const before = snapshotStorage();
    let visible = false, filter = false, scope = false, focused = false, error = '';
    const candidateStatus = STATUS['2020a3'];
    try {
      switchTab('oj');
      backToList();
      resetProblemFilters();
      const rows = () => [...listBox.querySelectorAll('tr.prow')];
      const first = rows()[0], count = rows().length;
      const list = byId('listpage');
      visible = count === 35 && list.scrollWidth <= list.clientWidth + 1 &&
        rows().every(row => {
          const state = row.querySelector('.dot');
          const rect = state.getBoundingClientRect();
          return state.textContent.length > 0 && rect.width > 0 && rect.right <= innerWidth &&
            row.querySelector('.tries').getBoundingClientRect().right <= innerWidth;
        });
      const search = byId('searchbox');
      editValue('searchbox','  ２０２０Ａ    骑车 ');
      filter = rows().length === 1 && rows()[0] === first && /共 1 题/.test(byId('result-count').textContent);
      search.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
      focused = document.activeElement === first;
      search.focus();
      search.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      focused &&= await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === '2020a1');
      byId('code').focus();
      byId('code').dispatchEvent(new KeyboardEvent('keydown',{key:'/',altKey:true,bubbles:true,cancelable:true}));
      focused &&= document.activeElement === search && !problemNavigation.problemId && search.getClientRects().length;
      delete STATUS['2020a3'];
      editValue('searchbox','2020a3');
      filter &&= rows().length === 1 && rows()[0].dataset.id === '2020a3';
      await pickWeakest();
      const weak = problemNavigation.problemId === '2020a3';
      backToList();
      randomUnsolved();
      scope = weak && await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === '2020a3');
      backToList();
      byId('filter-reset').click();
      filter &&= rows().length === count && !search.value && byId('filter-reset').disabled;
    } catch (e) { error = e.message; }
    finally {
      if (candidateStatus) STATUS['2020a3'] = candidateStatus;
      resetProblemFilters();
      renderSidebar();
      restoreStorage(before);
    }
    ck('题库状态和提交次数在窄屏直接可读', visible, '每行状态有文字、首尾列位于视口内' + visible + ' ' + error);
    ck('组合搜索复用原行，键盘可进题和返回搜索', filter && focused,
      '关键词与重置' + filter + ' 方向键、Enter、Alt+/' + !!focused + ' ' + error);
    ck('随机与补弱沿用题库已选范围', scope, '只匹配一题时两个入口都打开它' + scope + ' ' + error);
  }

  {
    const before = snapshotStorage();
    let peer, restored = false, statJump = false, error = '';
    try {
      peer = window.open(location.pathname + location.search + '#oj', 'verify-paper-filter');
      const node = id => peer.document.getElementById(id);
      const ids = () => [...node('setlist').querySelectorAll('tr.prow')].map(row => row.dataset.id).join(',');
      const ready = () => node('setfilter')?.options.length > 1;
      if (!peer || !await waitUntil(ready)) throw new Error('题库没有套卷选项');
      node('setfilter').value = '2023';
      node('setfilter').dispatchEvent(new peer.Event('change'));
      const old = peer.document, expected = '2023-1,2023-2,2023-3';
      const initial = ids() === expected;
      peer.location.reload();
      restored = initial && await waitUntil(() => peer.document !== old && ready() && ids() === expected) &&
        node('setfilter').value === '2023';
      node('tab-stats').click();
      const target = () => node('statsbox').querySelector('.paper-progress[data-paper="2024"]');
      if (!await waitUntil(target)) throw new Error('统计页缺少套卷入口');
      const percentages = [...node('statsbox').querySelectorAll('.paper-progress .percent')];
      const readable = percentages.length === 7 && percentages.every(field => field.getClientRects().length &&
        field.scrollHeight <= field.clientHeight + 2 && field.scrollWidth <= field.clientWidth + 2);
      target().click();
      statJump = readable && node('setfilter').value === '2024' && ids() === '2024-1,2024-2,2024-3';
    } catch (e) { error = e.message; }
    finally { peer?.close(); window.focus(); restoreStorage(before); }
    ck('套卷筛选刷新保留，统计页可直接进入对应套卷', restored && statJump,
      '刷新恢复' + restored + ' 通过率完整并可跳转' + statJump + ' ' + error);
  }

  {
    const before = snapshotStorage();
    let small = false, line = false, original = false, error = '';
    try {
      await openProblem('2020b1');
      const editor = byId('code'), numbers = byId('gutter');
      const text = Array.from({length:5000},(_,i)=>'int variable' + i + ';').join('\n');
      editValue('code',text);
      await waitUntil(() => numbers.querySelector('div > div') && numbers.clientHeight &&
        numbers.firstElementChild.childElementCount > 20);
      editor.scrollTop = 0;
      editor.dispatchEvent(new Event('scroll', {bubbles:true}));
      await waitUntil(() => (numbers.querySelector('.active')?.textContent || '') === '1');
      const nodes = numbers.firstElementChild.childElementCount;
      small = nodes > 0 && nodes < 160;
      const originalFirst = numbers.firstElementChild.firstElementChild;
      editor.focus();
      editor.scrollTop = 0;
      editor.dispatchEvent(new Event('scroll', {bubbles:true}));
      editor.setSelectionRange(3,3);
      editor.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowRight',bubbles:true}));
      small &&= originalFirst === numbers.firstElementChild.firstElementChild;
      editor.dispatchEvent(new KeyboardEvent('keydown',{key:'g',ctrlKey:true,bubbles:true,cancelable:true}));
      const input = byId('line-number');
      const dialog = byId('line-dialog');
      input.value = '5001';
      const refused = dialog.open && !input.checkValidity();
      input.value = '4999';
      byId('line-form').requestSubmit();
      line = refused && !dialog.open && document.activeElement === editor &&
        editor.selectionStart === text.indexOf('int variable4998;') &&
        await waitUntil(() => numbers.querySelector('.active')?.textContent === '4999') &&
        /第 4999 行 第 1 列/.test(byId('editorstatus').textContent);
      fontStep(1);
      const rect = numbers.querySelector('.active')?.getBoundingClientRect();
      const bounds = editor.getBoundingClientRect();
      original = editor.value === text && rect?.top >= bounds.top - 1 && rect?.bottom < bounds.bottom + 1;
      fontStep(-1);
    } catch (e) { error = e.message; }
    finally { closeLineDialog(); restoreStorage(before); restoreCodeSize(); }
    ck('五千行代码按视口绘制行号，跳行和字号对齐', small && line && original,
      '节点数受限且移动复用' + small + ' 跳行与越界校验' + line + ' 调整字号后仍对齐' + original + ' ' + error);
  }

  {
    const before = snapshotStorage();
    let highlightOk = false, alignOk = false, bracketOk = false, scrollOk = false, largeOk = false, fontOk = false, error = '';
    try {
      await openProblem('2020b1');
      const ed = byId('code'), ov = byId('code-highlight');
      const src = '#include <bits/stdc++.h>\nint main(){\n    // note\n    string s = "hi";\n    return 42;\n}\n';
      editValue('code', src);
      ed.focus(); ed.setSelectionRange(src.indexOf('int main'), src.indexOf('int main'));
      syncEditor();
      await waitUntil(() => ov.querySelector('.hc-k') && ov.querySelector('.hc-s') && ov.querySelector('.hc-n'));
      highlightOk = ed.classList.contains('code-highlight-on') && ov.querySelector('.hc-k')?.textContent.includes('int') &&
        ov.querySelector('.hc-s')?.textContent.includes('"hi"') && ov.querySelector('.hc-n')?.textContent === '42' &&
        !ov.innerHTML.includes('<img');
      const cs = getComputedStyle(ed), er = ed.getBoundingClientRect(), or = ov.getBoundingClientRect();
      alignOk = Math.abs(or.left - (er.left + parseFloat(cs.paddingLeft) - ed.scrollLeft)) < 1.5 &&
        Math.abs(or.top - (er.top + parseFloat(cs.paddingTop) - ed.scrollTop)) < 1.5;
      const brace = src.indexOf('{');
      ed.focus(); ed.setSelectionRange(brace + 1, brace + 1); syncEditor();
      await waitUntil(() => ov.querySelectorAll('.hc-match').length === 2);
      bracketOk = [...ov.querySelectorAll('.hc-match')].map(e => e.textContent).join('') === '{}';
      const big = Array.from({length:300}, (_, i) => 'int v' + i + ' = ' + i + ';').join('\n');
      editValue('code', big); ed.focus(); ed.setSelectionRange(big.length, big.length); syncEditor();
      ed.scrollTop = ed.scrollHeight; ed.dispatchEvent(new Event('scroll', {bubbles:true}));
      await waitUntil(() => ov.textContent.includes('v299'));
      const cs2 = getComputedStyle(ed), r2 = ed.getBoundingClientRect(), o2 = ov.getBoundingClientRect();
      const lh2 = parseFloat(cs2.lineHeight) || 23, firstVisible = Math.floor(ed.scrollTop / lh2) + 1;
      scrollOk = ed.scrollTop > 0 && ov.textContent.includes('v299') && !ov.textContent.includes('int v0 =') &&
        Math.abs(o2.top - (r2.top + parseFloat(cs2.paddingTop) + (firstVisible - 1) * lh2 - ed.scrollTop)) < 2;
      const huge = Array.from({length:5000}, (_, i) => 'int variable' + i + ';').join('\n');
      editValue('code', huge); ed.scrollTop = 0; ed.dispatchEvent(new Event('scroll', {bubbles:true}));
      ed.focus(); ed.setSelectionRange(0,0); syncEditor();
      await waitUntil(() => ov.textContent.includes('variable0'));
      const renderedLines = (ov.textContent.match(/\n/g) || []).length + 1;
      largeOk = renderedLines > 0 && renderedLines < 80 && ov.querySelectorAll('span').length < 600 && !ov.textContent.includes('variable4999');
      editValue('code', src); ed.focus(); ed.setSelectionRange(0,0); syncEditor();
      await waitUntil(() => ov.querySelector('.hc-p'));
      fontStep(1);
      fontOk = await waitUntil(() => { const c = getComputedStyle(ed), r = ed.getBoundingClientRect(), o = ov.getBoundingClientRect(); return Math.abs(o.top - (r.top + parseFloat(c.paddingTop))) < 1.5 && Math.abs(o.left - (r.left + parseFloat(c.paddingLeft))) < 1.5; });
      fontStep(-1);
    } catch (e) { error = e.message; }
    finally { closeCodeComplete(); restoreStorage(before); restoreCodeSize(); backToList(); }
    ck('编辑器语法高亮、括号配对与大文件滚动对齐', highlightOk && alignOk && bracketOk && scrollOk && largeOk && fontOk,
      '着色' + highlightOk + ' 对齐' + alignOk + ' 括号' + bracketOk + ' 滚动' + scrollOk + ' 大文件有界' + largeOk + ' 字号' + fontOk + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const originalFetch = window.fetch;
    const pending = deferred(), question = '2020a1';
    let requests = 0, retry = false, archived = false, changed = false, stale = false, error = '';
    const sample = {name:'复测探针',status:'WA',time_ms:1,input:'1',got:'1',expected:'2',
      input_sha256:'a'.repeat(64),expected_sha256:'b'.repeat(64),case_index:4};
    const result = {verdict:'AC',recorded:false,case_index:4,cases:[{name:sample.name,status:'AC',time_ms:1}]};
    try {
      await openProblem(question);
      const current = 'int main(){return 0;}';
      editValue('code',current);
      editValue('customin','自己的输入内容');
      const initialHistory = historyBox.textContent;
      renderVerdict({verdict:'WA',cases:[sample]},null,'// 提交时的代码');
      let received;
      window.fetch = (url,init) => {
        if (url === '/api/retest/' + question) {
          received = JSON.parse(init.body);
          requests++;
          return requests === 1 ? Promise.resolve(Response.json(result)) : pending.promise;
        }
        if (url === '/api/history/' + question + '?submission_id=failed-archived'){
          return Promise.resolve(Response.json({submission_id:'failed-archived',verdict:'WA',time:Date.now(),fail:sample}));
        }
        return originalFetch(url,init);
      };
      const button = () => byId('verdictbox').querySelector('.case-retry button');
      const status = () => byId('verdictbox').querySelector('.retry-result');
      button().click();
      button().click();
      retry = await waitUntil(() => status()?.textContent.includes('本组通过')) && requests === 1 &&
        received.index === 4 && received.code === current && received.hash === sample.input_sha256 &&
        received.expectedHash === sample.expected_sha256 && historyBox.textContent === initialHistory &&
        byId('customin').value === '自己的输入内容' && byId('verdictbox').querySelector('.vtag').textContent === 'WA';
      editValue('code',current + '\n// 已修改');
      changed = status().classList.contains('changed');
      await showHistFail('failed-archived');
      archived = !!button() && button().dataset.index === '4';
      const running = retryCase(button());
      await openProblem('2020a2');
      pending.resolve(Response.json(result));
      await running;
      stale = !byId('verdictbox').textContent && requests === 2;
    } catch (e) { error = e.message; }
    finally {
      pending.resolve(Response.json(result));
      window.fetch = originalFetch;
      restoreStorage(before);
    }
    ck('单组复测保留原判定、自测输入和历史，代码变化可见', retry && changed,
      '请求参数与防连点' + retry + ' 过期反馈' + changed + ' ' + error);
    ck('存档用例可复测，切题忽略旧响应', archived && stale, '存档入口' + archived + ' 切题隔离' + stale + ' ' + error);
  }

  {
    const before = snapshotStorage();
    let scoped = false, locked = false, reviewed = false, error = '';
    try {
      const session = await apiJson('/api/mock/start', {method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({set:'2023',durMs:120000})});
      lsSet('mock',JSON.stringify({...session,scopedDrafts:true}));
      syncMockState();
      await openProblem('2023-1');
      byId('code').dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true,cancelable:true}));
      const sheet = byId('question-jump');
      const ids = () => [...byId('jump-list').querySelectorAll('button')].map(b=>b.dataset.id);
      scoped = sheet.open && JSON.stringify(ids()) === JSON.stringify(session.problemIds) &&
        byId('jump-title').textContent.includes('答题卡');
      editValue('jump-search','2020a1');
      scoped &&= ids().length === 0;
      byId('jump-search').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
      scoped &&= !sheet.open;
      byId('problem-jump').click();
      editValue('jump-search','2023-2');
      byId('jump-search').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      const chosen = await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === '2023-2') && !sheet.open;
      const sample = {name:'不开放复测',status:'WA',time_ms:1,input:'1',got:'1',expected:'2',
        input_sha256:'a'.repeat(64),expected_sha256:'b'.repeat(64),case_index:3};
      renderVerdict({verdict:'WA',cases:[sample]});
      const retry = byId('verdictbox').querySelector('.case-retry button');
      locked = chosen && retry && !retry.getClientRects().length && byId('tplbtn').disabled;
      byId('tab-mock').click();
      await endMock();
      byId('mockbox').querySelector('[data-review-problem="2023-1"]').click();
      if (!await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === '2023-1')) throw new Error('成绩单未能打开');
      byId('problem-jump').click();
      const roster = JSON.stringify(ids()) === JSON.stringify(session.problemIds);
      byId('jump-list').querySelector('[data-id="2023-3"]').click();
      reviewed = roster && await waitUntil(() => problemNavigation.ready && problemNavigation.problemId === '2023-3') &&
        byId('problem-next').disabled && /本场成绩单/.test(byId('problem-back').textContent);
    } catch (e) { error = e.message; }
    finally {
      byId('question-jump').close();
      restoreStorage(before);
      mockReview = null;
      syncMockState();
      backToList();
    }
    ck('快速跳题遵守模考与复盘范围', scoped && locked && reviewed,
      '仅本场题' + scoped + ' 模考锁定复测和模板' + locked + ' 保留原成绩单' + reviewed + ' ' + error);
  }

  {
    const before = snapshotStorage();
    let ok = false, error = '';
    try {
      switchTab('home');
      byId('jump-open').click();
      const sheet = byId('question-jump');
      const commands = () => [...byId('jump-list').querySelectorAll('button')].map(b => b.dataset.command).filter(Boolean);
      editValue('jump-search','>');
      const all = commands();
      const allShown = sheet.open && all.length === 14 && all.includes('cmd-plan') && all.includes('cmd-theme') && byId('jump-title').textContent === '命令面板';
      editValue('jump-search','>计划');
      const filtered = commands();
      const onlyPlan = filtered.length === 1 && filtered[0] === 'cmd-plan';
      byId('jump-search').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      const navigated = await waitUntil(() => problemNavigation.tab === 'plan') && !sheet.open;
      byId('jump-open').click();
      editValue('jump-search','>帮助');
      const onlyHelp = commands().length === 1 && commands()[0] === 'cmd-help';
      byId('jump-search').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      const helpOpened = await waitUntil(() => helpOpen) && !sheet.open;
      if (helpOpen) toggleHelp(false);
      document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'P',ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true}));
      const directCommand = await waitUntil(() => sheet.open) && byId('jump-title').textContent === '命令面板' && byId('jump-search').value === '>';
      if (sheet.open) sheet.close();
      ok = allShown && onlyPlan && navigated && onlyHelp && helpOpened && directCommand;
      error = 'all=' + all.length + ' plan=' + onlyPlan + ' nav=' + navigated + ' help=' + helpOpened + ' direct=' + directCommand;
    } catch (e) { error = e.message; }
    finally {
      if (byId('question-jump').open) byId('question-jump').close();
      if (helpOpen) toggleHelp(false);
      switchTab('home');
      restoreStorage(before);
    }
    ck('命令面板 > 跳转与操作', ok, error);
  }

  {
    const before = snapshotStorage();
    const id = '2020b4';
    let lazy = false, retained = false, error = '';
    try {
      for (let i=1;i<=32;i++){
        const key = 'draft-mock-legacy-' + i + '_' + id;
        lsSet(OJEditVersions.versionKey(key,'slot'), JSON.stringify({text:'草稿 ' + i,savedAt:i,replaces:[]}));
      }
      await openProblem(id);
      const box = byId('mock-drafts');
      lazy = !box.classList.contains('hidden') && !box.open && !box.querySelector('button');
      box.querySelector('summary').click();
      const buttons = () => [...box.querySelectorAll('button')].filter(b=>b.textContent.startsWith('下载'));
      if (!await waitUntil(() => buttons().length === 20)) throw new Error('首批模考稿不完整');
      box.querySelector('button:last-child').click();
      retained = buttons().length === 32;
      await openProblem('2020b5');
      retained &&= box.classList.contains('hidden') && buttons().length === 0;
    } catch (e) { error = e.message; }
    finally { restoreStorage(before); }
    ck('历史模考稿按需加载，展开可查看全部版本', lazy && retained, '切题无需创建全部按钮' + lazy + ' 分批保留多场' + retained + ' ' + error);
  }

  {
    const before = snapshotStorage();
    let matches = false, layout = false, error = '';
    try {
      await openProblem('2020a3');
      const samples = [{input:'x\r\n',output:'中🙂 123\n'}];
      const same = sampleMatch('x\n','中🙂 123  \r\n\n',samples);
      const diff = sampleMatch('x\n','中🙂\t123',samples);
      matches = same.includes('与本样例期望输出一致') && diff.includes('第 1 行，第 3 列') &&
        diff.includes('<mark>空格</mark>') && diff.includes('<mark>Tab</mark>');
      const controls = document.querySelector('.mobile-anchors');
      if (matchMedia('(max-width:900px)').matches){
        const anchor = view => controls.querySelector('[onclick*="' + view + '"]');
        anchor('editor').click();
        const codeFocused = document.activeElement === byId('code');
        anchor('run').click();
        const inputFocused = byId('runcard').open && document.activeElement === byId('customin');
        renderVerdict({verdict:'CE',ce:'模拟错误',cases:[]});
        const enabled = await waitUntil(() => !byId('go-verdict').disabled);
        byId('go-verdict').click();
        const atResult = document.activeElement === byId('verdictbox');
        anchor('statement').click();
        layout = codeFocused && inputFocused && enabled && atResult && currentLeftTab() === 'stmt';
      } else layout = !controls.getClientRects().length;
    } catch (e) { error = e.message; }
    finally { backToList(); restoreStorage(before); }
    ck('自测差异标明行列和空白字符，窄屏可直达代码与结果', matches && layout,
      '样例匹配与空白差异' + matches + ' 窄屏定位' + layout + ' ' + error);
  }

  {
    const before = snapshotStorage();
    const id = '2020b4';
    const original = Array.from({length:600}, (_,i) => '// 行 ' + (i + 1)).join('\n');
    let peer, restored = false, reopened = false, changed = false, error = '';
    try {
      peer = window.open(location.pathname + location.search + '#' + id, 'verify-position-on-return');
      const node = name => peer.document.getElementById(name);
      const ready = () => node('ptitle')?.textContent.startsWith(id + ' · ') && !node('submitbtn')?.disabled;
      if (!peer || !await waitUntil(ready)) throw new Error('题目未打开');
      const write = text => {
        node('code').value = text;
        node('code').dispatchEvent(new peer.Event('input',{bubbles:true}));
      };
      write(original);
      const offset = original.indexOf('// 行 450');
      node('code').setSelectionRange(offset,offset+5);
      node('code').scrollTop = 421 * parseFloat(peer.getComputedStyle(node('code')).lineHeight);
      const top = node('code').scrollTop;
      const atPosition = () => node('code').value === original && node('code').selectionStart === offset &&
        node('code').selectionEnd === offset+5 && Math.abs(node('code').scrollTop-top) < 2;
      await peer.openProblem('2020b5');
      await peer.openProblem(id);
      restored = top > 0 && atPosition();
      const priorDocument = peer.document;
      peer.location.reload();
      reopened = await waitUntil(() => peer.document !== priorDocument && ready() && atPosition());
      await peer.openProblem('2020b5');
      const key = 'draft-' + id;
      editStore.open(key);
      if (!editStore.save(key, '// 另一个页面改短了代码').ok) throw new Error('无法更新底稿');
      await peer.openProblem(id);
      changed = node('code').value === '// 另一个页面改短了代码' && node('code').scrollTop === 0 &&
        node('code').selectionStart === node('code').selectionEnd;
    } catch (e) { error = e.message; }
    finally { peer?.close(); window.focus(); restoreStorage(before); }
    ck('继续同一版草稿恢复选区和滚动，新稿不会套用旧位置', restored && reopened && changed,
      '切题' + restored + ' 刷新' + reopened + ' 其他页面更新后失效' + changed + ' ' + error);
  }

  {
    const before = snapshotStorage(), nativeFetch = window.fetch;
    const id = '2020a3', endpoint = '/api/history/' + id + '?brief=1';
    let peer, visible = false, same = false, error = '';
    try {
      const catalog = await apiGet('/api/problems');
      const original = await apiGet(endpoint);
      let changed = false;
      const next = (catalog.status[id]?.total_attempts || 0) + 1;
      const entry = {submission_id:'peer-practice-entry',time:Date.now(),verdict:'AC',has_code:true};
      window.fetch = (url,init) => {
        if (changed && url === '/api/problems') return Promise.resolve(Response.json({...catalog, status:{
          ...catalog.status,[id]:{attempts:next, total_attempts:next,verdict:'AC',ever_ac:true}
        }}));
        if (changed && url === endpoint) return Promise.resolve(Response.json([entry,...original]));
        return nativeFetch(url,init);
      };
      await openProblem(id);
      const current = '// 本页仍在编辑的内容';
      editValue('code',current);
      byId('ltab-hist-btn').click();
      peer = window.open(location.pathname + location.search + '#' + id, 'verify-practice-history-refresh');
      const input = () => peer.document.getElementById('code');
      if (!peer || !await waitUntil(() => input()?.value === current && !peer.document.getElementById('submitbtn').disabled)) {
        throw new Error('另一标签页未加载题目');
      }
      const submitFetch = peer.fetch.bind(peer);
      peer.fetch = (url,init) => {
        if (url !== '/api/submit/' + id) return submitFetch(url,init);
        changed = true;
        return Promise.resolve(Response.json({verdict:'AC',recorded:true,saved:true,cases:[]}));
      };
      await peer.submitCode();
      visible = await waitUntil(() => historyBox.querySelector('[data-submission-id="peer-practice-entry"]') &&
        listBox.querySelector('[data-id="' + id + '"] td:last-child')?.textContent === next + ' 次');
      same = byId('code').value === current && currentLeftTab() === 'hist';
    } catch (e) { error = e.message; }
    finally {
      peer?.close();
      window.focus();
      window.fetch = nativeFetch;
      backToList();
      restoreStorage(before);
      await loadList();
    }
    ck('另一页练习提交后自动更新原题历史和题库', visible && same,
      '计数和记录同步' + visible + ' 保留本页编辑与页签' + same + ' ' + error);
  }

  {
    const before = snapshotStorage();
    let ok = false, detail = '', error = '';
    try {
      switchTab('journal');
      await waitUntil(() => document.getElementById('wb-snapshot-panel'));
      await waitUntil(() => typeof wbSnapshotLoaded !== 'undefined' && wbSnapshotLoaded);
      const initialCount = wbSnapshots.length;
      byId('wb-snapshot-create').click();
      const created = await waitUntil(() => !wbSnapshotCreating && !wbSnapshotBusy &&
        document.querySelectorAll('.wb-snapshot-item').length > initialCount && /已创建快照/.test(byId('wb-snapshot-status').textContent), 10000);
      const list = await fetch('/api/snapshots').then(r => r.json());
      const serverCount = list.snapshots.length;
      window.__snapConfirm = window.confirm; window.confirm = () => false;
      byId('wb-snapshot-panel').querySelector('.wb-snapshot-restore')?.click();
      const canceled = await waitUntil(() => /已取消恢复/.test(byId('wb-snapshot-status').textContent));
      window.confirm = window.__snapConfirm;
      const healthText = byId('wb-snapshot-health')?.textContent || '';
      ok = created && canceled && serverCount >= initialCount + 1 && /备份正常|超过 24 小时/.test(healthText);
      detail = '创建' + created + ' 取消恢复' + canceled + ' 服务端数量' + serverCount + ' 健康度' + healthText;
    } catch (e) { error = e.message; }
    finally {
      try { if (window.__snapConfirm) window.confirm = window.__snapConfirm; } catch {}
      switchTab('home');
      restoreStorage(before);
    }
    ck('自动快照面板：创建、健康度与取消恢复', ok, detail + ' ' + error);
  }

  // ⑫ localStorage 不可用仍能打开题目（放最后：它会永久破坏本页的 localStorage）
  try {
    Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('denied'); } });
  } catch {}
  switchTab('oj');
  let opened = false, openErr = '';
  try { await openProblem('2020a2'); opened = !document.getElementById('solvepage').classList.contains('hidden'); }
  catch (e) { openErr = e.message; }
  ck('存储不可用仍可做题', opened, openErr || 'ok');
  const initialStats = deferred();
  const originalStatsFetch = window.fetch;
  let statsUnavailable = false, requests = 0;
  try {
    const data = await apiGet('/api/stats');
    window.fetch = (url, init) => url !== '/api/stats' ? originalStatsFetch(url, init)
      : ++requests === 1 ? initialStats.promise : Promise.resolve(Response.json(data));
    switchTab('stats');
    // 最后的回焦刷新必须完成尚未生效的备份区渲染。
    await renderStats({refresh:true});
    const visible = () => sbox.querySelector('.scard') && /存储不可用/.test(sbox.textContent);
    statsUnavailable = requests >= 2 && await waitUntil(visible);
    initialStats.resolve(Response.json(data));
  } finally {
    initialStats.resolve(Response.json({}));
    window.fetch = originalStatsFetch;
  }
  ck('存储不可用时统计可见', statsUnavailable, '回焦刷新先返回，仍显示统计和当前备份提示');

  // ⑬ 存储被禁用时，总览 / 错题本 / 学习报告 / 学习计划都要渲染出可读内容，而不是白屏或 blocked 报错。
  let pagesOk = false, pageDetail = '';
  try {
    const results = [];
    for (const [tab, sel] of [['home', '#homebox'], ['wrong', '#wrongbox'], ['journal', '#journalbox'], ['plan', '#planbox']]) {
      switchTab(tab);
      await waitUntil(() => {
        const box = document.querySelector(sel);
        return !!box && box.textContent.trim().length > 20 && !/blocked|denied|SecurityError/.test(box.textContent);
      }, 4000);
      const box = document.querySelector(sel);
      results.push(tab + ':' + (box ? box.textContent.trim().length : 0));
    }
    pagesOk = results.every(r => Number(r.split(':')[1]) > 20);
    pageDetail = results.join(' ');
  } catch (e) { pageDetail = 'ERR ' + e.message; }
  ck('存储不可用各页仍可读', pagesOk, pageDetail);

  // ⑭ 存储被禁用时提交判题仍要显示判题结果，并说明本机记录没有写入。
  let verdictShown = false, verdictDetail = '';
  try {
    switchTab('oj');
    await openProblem('2020a2');
    document.getElementById('code').value = '#include <cstdio>\nint main(){int n,m;scanf("%d %d",&n,&m);printf("%d\\n",n+m);return 0;}\n';
    await submitCode();
    await waitUntil(() => /判题|WA|AC|TLE|CE|RE/.test(document.getElementById('verdictbox').textContent), 90000);
    const text = document.getElementById('verdictbox').textContent;
    verdictShown = /判题|WA|AC|TLE|CE|RE/.test(text) && !/提交失败/.test(text);
    verdictDetail = text.slice(0, 60).replace(/\s+/g, ' ');
  } catch (e) { verdictDetail = 'ERR ' + e.message; }
  ck('存储不可用仍显示判题结果', verdictShown, verdictDetail);

  // ⑮ 题面 Markdown 渲染器要把正文里的原始 HTML 当文本，不能执行/变成标签。
  let mdSafe = false, mdDetail = '';
  try {
    const xss = md('<img src=x onerror=alert(1)>');
    const bold = md('**粗体**');
    const fenced = md('```\n#include <cstdio>\n```');
    mdSafe = !xss.includes('<img') && xss.includes('&lt;img') && bold.includes('<strong>粗体</strong>') && fenced.includes('&lt;cstdio&gt;');
    mdDetail = xss.slice(0, 50);
  } catch (e) { mdDetail = 'ERR ' + e.message; }
  ck('题面 Markdown 转义', mdSafe, mdDetail);

  // ⑯ 窄屏顶栏：双行网格（品牌 + 工具 / 可横滑标签），不能换行溢出把页面标题裁掉；当前页在「更多」时要滚进可视区。
  let headerOk = true, headerDetail = '宽屏跳过';
  if (window.matchMedia('(max-width:620px)').matches) {
    switchTab('plan');
    const header = document.querySelector('header');
    const nav = header.querySelector('nav.tabs');
    const brand = header.querySelector('.brand');
    const foot = header.querySelector('.rail-foot');
    const more = document.getElementById('nav-more-toggle');
    const hr = header.getBoundingClientRect(), nr = nav.getBoundingClientRect();
    const br = brand.getBoundingClientRect(), fr = foot.getBoundingClientRect(), mr = more.getBoundingClientRect();
    const inBounds = r => r.left >= hr.left - 1 && r.right <= hr.right + 1 && r.top >= hr.top - 1 && r.bottom <= hr.bottom + 1;
    headerOk = hr.height <= 130 && inBounds(br) && inBounds(fr) && nr.bottom <= hr.bottom + 1 &&
      nr.width >= hr.width - 30 && mr.left >= nr.left - 1 && mr.right <= nr.right + 1;
    headerDetail = '高' + Math.round(hr.height) + ' 导航宽' + Math.round(nr.width) +
      (nav.scrollWidth > nav.clientWidth + 2 ? ' 可横滑' : ' 全部可见') +
      ' 更多可见' + (mr.left >= nr.left - 1 && mr.right <= nr.right + 1);
  }
  ck('窄屏顶栏不溢出', headerOk, headerDetail);

  // ⑰ 窄屏导航不仅不能溢出，还必须能从可见的“更多”菜单到达全部 11 个页面。
  let navReachOk = true, navReachDetail = '宽屏跳过';
  if (window.matchMedia('(max-width:620px)').matches) {
    const allTabs = ['home', 'oj', 'acwing', 'skills', 'wrong', 'journal', 'plan', 'templates', 'mock', 'stats', 'links'];
    const primaryTabs = ['home', 'oj', 'acwing', 'skills', 'wrong', 'journal'];
    const navMore = document.getElementById('nav-more');
    const summary = document.getElementById('nav-more-toggle');
    const failures = [];
    try {
      switchTab('home');
      await waitUntil(() => document.body.dataset.tab === 'home');
      for (const tab of allTabs) {
        navMore.open = true;
        await waitUntil(() => navMore.open);
        const target = primaryTabs.includes(tab)
          ? navMore.querySelector('.nav-more-menu [data-mobile-tab="' + tab + '"]')
          : document.getElementById('tab-' + tab);
        if (!target || !target.getClientRects().length) { failures.push(tab + ':菜单不可见'); navMore.open = false; continue; }
        target.click();
        const switched = await waitUntil(() => document.body.dataset.tab === tab &&
          !document.getElementById('view-' + tab).classList.contains('hidden') &&
          (target.classList.contains('on') || target.getAttribute('aria-current') === 'page'));
        if (!switched) failures.push(tab + ':切换失败');
        await new Promise(resolve => setTimeout(resolve, 30));
      }
      navMore.open = true;
      summary.focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true }));
      if (navMore.open || document.activeElement !== summary) failures.push('Esc未关闭或焦点未归还');
      navReachOk = failures.length === 0;
      navReachDetail = failures.length ? failures.join('、') : allTabs.length + ' 个入口可达，Esc 正常';
    } catch (e) { navReachOk = false; navReachDetail = 'ERR ' + e.message; }
    finally { navMore.open = false; switchTab('home'); }
  }
  ck('窄屏全部导航入口可达', navReachOk, navReachDetail);

  return JSON.stringify({ checks, uncaught });
})
