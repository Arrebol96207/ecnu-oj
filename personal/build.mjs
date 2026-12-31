import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadPersonalPlan } from './extract-plan.mjs';

const { removeTree } = createRequire(import.meta.url)('../../oj/safe-remove.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const sourceHtml = path.join(here, '华师复试60天学习计划.html');
const stage = path.join(here, 'stage');
const outDir = path.join(here, 'out');
const STORAGE_KEY = 'ecnu-reexam-60-day-plan-v1';
const META_KEY = 'ecnu-personal-plan-meta-v1';

function ensureOwn(dir) {
  const resolved = path.resolve(dir);
  if (path.dirname(resolved) !== path.resolve(here)) throw new Error('拒绝操作构建目录以外的路径：' + resolved);
}
function rmOwn(dir) {
  ensureOwn(dir);
  if (fs.existsSync(dir)) removeTree(dir);
}
function copy(src, dst, filter) {
  if (filter && !filter(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const name of fs.readdirSync(src)) copy(path.join(src, name), path.join(dst, name), filter);
  } else if (stat.isFile()) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}
function replaceOnce(file, from, to) {
  const text = fs.readFileSync(file, 'utf8');
  const count = text.split(from).length - 1;
  if (count !== 1) throw new Error('补丁定位失败（' + count + ' 处）：' + path.basename(file) + ' :: ' + from.slice(0, 80));
  fs.writeFileSync(file, text.replace(from, to), 'utf8');
}

const plan = loadPersonalPlan(sourceHtml);
const data = plan.data;
const days = data.plans.map(planDay => {
  const total = data.CATEGORIES.reduce((sum, category) => sum +
    String(planDay.tasks[category.key] || '').split('||').map(s => s.trim()).filter(Boolean).length, 0);
  return { day: planDay.day, phase: planDay.phase, theme: planDay.theme, total };
});
if (days.length !== 60 || days.some((day, i) => day.day !== i + 1 || day.total === 0)) throw new Error('个人计划解析不完整：应为 60 天且每天有任务');
const totalTasks = days.reduce((sum, day) => sum + day.total, 0);
console.log('个人计划源文件校验：' + days.length + ' 天 / ' + totalTasks + ' 项任务 / ' + data.PHASES.length + ' 个阶段 / ' + Object.keys(data.materialData).length + ' 组资料区');

// 每次从干净的临时源码副本构建，仓库工作区与 .git 不做改动。
rmOwn(stage);
rmOwn(outDir);
fs.mkdirSync(stage, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
for (const dir of ['.github', 'docs', 'problems', 'public', 'ref', 'ref-bin', 'src', 'tests', 'tools']) {
  copy(path.join(repo, dir), path.join(stage, dir));
}
fs.mkdirSync(path.join(stage, 'submissions'), { recursive: true });
for (const file of ['.gitattributes', '.gitignore', 'package.json', 'server.js', 'safe-remove.js', 'problem-schema.js', 'ai-match.js', 'links.json', 'problem-catalog.json', 'scripts-manifest.json', 'README.md', 'LICENSE', 'start.bat', '启动工作台.bat', 'CONTRIBUTING.md']) {
  fs.copyFileSync(path.join(repo, file), path.join(stage, file));
}
copy(path.join(repo, 'desktop'), path.join(stage, 'desktop'), src => {
  const rel = path.relative(path.join(repo, 'desktop'), src).replaceAll('\\', '/');
  if (!rel) return true;
  if (/^(?:work|dist)(?:\/|$)/.test(rel) || /^\.build-staging-/.test(rel) || /^(?:work|dist)\.backup-/.test(rel)) return false;
  return true;
});

// 1) 个人计划原文完整内置；保留原始 HTML 的全部界面、数据、资料区与独立交互。
fs.copyFileSync(sourceHtml, path.join(stage, 'public', 'personal-plan.html'));
fs.writeFileSync(path.join(stage, 'public', 'data', 'personal-plan.json'), JSON.stringify({
  source: '华师复试60天学习计划.html', sourceSha256: plan.sha256,
  days: data.plans, phases: data.PHASES, categories: data.CATEGORIES,
  materials: data.materialData, banks: {
    english: data.englishBank, comprehensive: data.comprehensiveBank, subjects: data.subjectBank,
    dialogue: data.dialoguePrompts, professional: data.professionalDetailBank,
    englishStudy: data.englishStudyDetail, scope: data.scopeRows,
    dailyPractice: data.dailyPractice, dailyComprehensive: data.dailyComprehensive
  }
}, null, 2), 'utf8');

// 2) 计划页外壳：默认个人计划，旧版三条路线仍可切换；首页增加个人计划摘要卡。
let shell = fs.readFileSync(path.join(here, 'personal-plan-shell.js'), 'utf8');
shell = shell.replace('__PERSONAL_SUMMARY__', JSON.stringify(days));
fs.writeFileSync(path.join(stage, 'public', 'js', 'personal-plan.js'), shell, 'utf8');
let enhancements = fs.readFileSync(path.join(here, 'personal-plan-enhancements.js'), 'utf8');
enhancements = enhancements.replace('__PERSONAL_DATA__', JSON.stringify(data.plans));
fs.writeFileSync(path.join(stage, 'public', 'js', 'personal-plan-enhancements.js'), enhancements, 'utf8');
const css = fs.readFileSync(path.join(here, 'shell.css'), 'utf8');
fs.appendFileSync(path.join(stage, 'public', 'css', 'workbench.css'), css, 'utf8');

{
  const manifestPath = path.join(stage, 'scripts-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!Array.isArray(manifest)) throw new Error('scripts-manifest.json 无效');
  for (const extra of ['personal-plan.js', 'personal-plan-enhancements.js']) if (!manifest.includes(extra)) manifest.push(extra);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
}
replaceOnce(path.join(stage, 'server.js'), "    if (p === '/css/workbench.css') {",
  "    if (p === '/personal-plan') {\n      // 仅个人计划页允许同源 iframe 嵌入，其余接口仍保持 X-Frame-Options: DENY。\n      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Cross-Origin-Resource-Policy': 'same-origin' });\n      res.end(fs.readFileSync(path.join(ROOT, 'public', 'personal-plan.html'), 'utf8'));\n      return;\n    }\n    if (p === '/css/workbench.css') {");

const indexPath = path.join(stage, 'public', 'index.html');
let index = fs.readFileSync(indexPath, 'utf8');
replaceOnce(indexPath,
  "    const activePlan = plans.find(p => p.id === activeId) || plans[0] || null;",
  "    const activePlan = window.wbPlanMode === 'legacy' ? (plans.find(p => p.id === activeId) || plans[0] || null) : null;");
index = fs.readFileSync(indexPath, 'utf8');
const scriptEnd = index.lastIndexOf('</script>');
if (scriptEnd < 0) throw new Error('找不到内联脚本结束标签');
replaceOnce(indexPath,
  "    } else if (k === 'studyLog' || k === 'focusGoal') {",
  "    } else if (k === 'ecnu-reexam-60-day-plan-v1' || k === 'ecnu-personal-plan-meta-v1') {\n      if (problemNavigation.tab === 'home') wbRenderHome();\n      else if (problemNavigation.tab === 'journal') wbRenderJournal();\n      else if (problemNavigation.tab === 'plan' && typeof wbPersonalRefresh === 'function') wbPersonalRefresh();\n    } else if (k === 'studyLog' || k === 'focusGoal') {");
index = fs.readFileSync(indexPath, 'utf8');
const scriptEnd2 = index.lastIndexOf('</script>');
if (scriptEnd2 < 0) throw new Error('找不到注入脚本结束标签');
index = index.slice(0, scriptEnd2 + '</script>'.length) + '\n<script src="js/personal-plan.js"></script>\n<script src="js/personal-plan-enhancements.js"></script>' + index.slice(scriptEnd2 + '</script>'.length);
fs.writeFileSync(indexPath, index, 'utf8');

// 2.5) 学习报告读取个人计划的安全快照，不把原始任务状态或完整复盘直接交给报告。
const journalPath = path.join(stage, 'public', 'js', 'journal.js');
const journalPatch = fs.readFileSync(path.join(here, 'personal-plan-journal-patch.js'), 'utf8');
const journalText = fs.readFileSync(journalPath, 'utf8');
const journalMarker = '  function buildModel(data) {';
if (!journalText.includes(journalMarker)) throw new Error('找不到 journal buildModel 插入点');
fs.writeFileSync(journalPath, journalText.replace(journalMarker, journalPatch + '\n' + journalMarker), 'utf8');
replaceOnce(journalPath,
  "mistakes, mistakeSummary: mistakeInfo, week, heatmap,",
  "mistakes, mistakeSummary: mistakeInfo, week, heatmap, personalPlan: normalizePersonalPlan(data.personalPlan),");
replaceOnce(journalPath,
  "    lines.push('');\n\n    lines.push('## 二、能力地图摘要（本地计算，按掌握度升序）', '');",
  "    lines.push('');\n    if (model.personalPlan) lines.push(...personalPlanLines(model.personalPlan, compact), '');\n\n    lines.push('## 二、能力地图摘要（本地计算，按掌握度升序）', '');");
replaceOnce(journalPath,
  "activePlan: model.activePlan,",
  "activePlan: model.activePlan,\n       personalPlan: model.personalPlan,");
replaceOnce(journalPath,
  "    html += '<section class=\"wb-card wb-report-composer\" id=\"wb-report-card\"><div class=\"wb-card-head\"><h2>给 AI 的学习报告</h2>",
  "    if (model.personalPlan) html += personalPlanCard(model.personalPlan);\n    html += '<section class=\"wb-card wb-report-composer\" id=\"wb-report-card\"><div class=\"wb-card-head\"><h2>给 AI 的学习报告</h2>");
replaceOnce(journalPath,
  "    return planSummary.map(p => p.name + ' ' + p.done + '/' + p.total).join('；');",
  "    return planSummary.filter(p => p && p.id !== 'personal60').map(p => p.name + ' ' + p.done + '/' + p.total).join('；') || '暂无旧版路线数据';");

replaceOnce(indexPath,
  "  const ps = wbPlanSummary();\n  box.innerHTML = OJJournal.renderPage({",
  "  const ps = wbPlanSummary();\n  const personalPlan = window.OJPersonalPlan?.readReportSnapshot(Date.now()) || null;\n  box.innerHTML = OJJournal.renderPage({");
replaceOnce(indexPath,
  "    planSummary: ps.plans,\n    activePlan: ps.active,\n    mockHistory: typeof getMockHistory === 'function' ? getMockHistory() : [],",
  "    planSummary: ps.plans,\n    activePlan: ps.active,\n    personalPlan,\n    mockHistory: typeof getMockHistory === 'function' ? getMockHistory() : [],");
replaceOnce(indexPath,
  "  const ps = wbPlanSummary();\n  const mistakes = OJReview.readMistakes(wbSafeStorage('local'));",
  "  const ps = wbPlanSummary();\n  const personalPlan = window.OJPersonalPlan?.readReportSnapshot(Date.now()) || null;\n  const mistakes = OJReview.readMistakes(wbSafeStorage('local'));");
replaceOnce(indexPath,
  "    planSummary: ps.plans, activePlan: ps.active,\n    mockHistory: typeof getMockHistory === 'function' ? getMockHistory() : [],",
  "    planSummary: ps.plans, activePlan: ps.active, personalPlan,\n    mockHistory: typeof getMockHistory === 'function' ? getMockHistory() : [],");

// 3) 个人计划的勾选与复盘纳入「学习数据备份」与自动快照。
const backupPath = path.join(stage, 'public', 'js', 'study-backup.js');
replaceOnce(backupPath, "'acwingDoneAt', 'acwingGoal']", "'acwingDoneAt', 'acwingGoal', '" + STORAGE_KEY + "']");
replaceOnce(backupPath, "'acwingDoneAt', 'acwingGoal', '" + STORAGE_KEY + "']", "'acwingDoneAt', 'acwingGoal', '" + STORAGE_KEY + "', '" + META_KEY + "']");
replaceOnce(backupPath, "      case 'theme': return ['light', 'dark'].includes(value) ? null : '无效';",
  "      case '" + STORAGE_KEY + "': {\n" +
  "        if (value.length > 600000) return '的数据过大';\n" +
  "        let parsed;\n" +
  "        try { parsed = JSON.parse(value); } catch { return '的 JSON 无效'; }\n" +
  "        if (!isDataObject(parsed)) return '应为个人计划进度对象';\n" +
  "        if (typeof parsed.startDate !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(parsed.startDate)) return '的开始日期无效';\n" +
  "        if (!Number.isInteger(parsed.activeDay) || parsed.activeDay < 1 || parsed.activeDay > 60) return '的当前天数无效';\n" +
  "        if (!['day', 'all', 'unfinished'].includes(parsed.view)) return '的视图无效';\n" +
  "        if (typeof parsed.phase !== 'string' || parsed.phase.length > 80) return '的阶段无效';\n" +
  "        if (typeof parsed.query !== 'string' || parsed.query.length > 200) return '的搜索词无效';\n" +
  "        if (!isDataObject(parsed.done)) return '的打卡记录格式无效';\n" +
  "        for (const [id, done] of Object.entries(parsed.done)) {\n" +
  "          if (!/^d(?:[1-9]|[1-5]\\d|60)-(?:machine|acwing|interview|english|review)-\\d{1,2}$/.test(id) || typeof done !== 'boolean') return '的打卡条目无效';\n" +
  "        }\n" +
  "        if (!isDataObject(parsed.notes)) return '的复盘记录格式无效';\n" +
  "        for (const [day, note] of Object.entries(parsed.notes)) {\n" +
  "          if (!/^(?:[1-9]|[1-5]\\d|60)$/.test(day) || typeof note !== 'string' || note.length > 10000 || /[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f]/.test(note)) return '的复盘记录无效';\n" +
  "        }\n" +
  "        if (parsed.materialTab !== undefined && !['english', 'comprehensive', 'subjects', 'scope', 'dialogue'].includes(parsed.materialTab)) return '的资料页签无效';\n" +
   "        return null;\n" +
   "      }\n" +
   "      case '" + META_KEY + "': {\n" +
   "        if (value.length > 300000) return '的数据过大';\n" +
   "        let parsed;\n" +
   "        try { parsed = JSON.parse(value); } catch { return '的 JSON 无效'; }\n" +
    "        if (!isDataObject(parsed) || ![1, 2].includes(parsed.version)) return '应为个人计划增强数据';\n" +
    "        if (typeof parsed.examDate !== 'string' || (parsed.examDate && !/^\\d{4}-\\d{2}-\\d{2}$/.test(parsed.examDate))) return '的考试日期无效';\n" +
    "        if (!['minimum', 'standard', 'intensive'].includes(parsed.loadMode)) return '的负荷模式无效';\n" +
    "        if (parsed.dailyCapacityMin !== undefined && (!Number.isInteger(parsed.dailyCapacityMin) || parsed.dailyCapacityMin < 60 || parsed.dailyCapacityMin > 720)) return '的日容量无效';\n" +
    "        for (const [id, item] of Object.entries(parsed.review || {})) {\n" +
    "          if (!/^d(?:[1-9]|[1-5]\\d|60)-(?:machine|acwing|interview|english|review)-\\d{1,2}$/.test(id) || !isDataObject(item)) return '的复习条目无效';\n" +
    "          if (!Number.isFinite(item.updatedAt) || item.lapses !== undefined && (!Number.isInteger(item.lapses) || item.lapses < 0 || item.lapses > 999)) return '的复习字段无效';\n" +
    "          if (Array.isArray(item.slots)) {\n" +
    "            if (item.slots.length !== 4 || !Number.isInteger(item.stage) || item.stage < 0 || item.stage > 4 || !['active', 'completed'].includes(item.status) || typeof item.anchorDate !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(item.anchorDate)) return '的复习槽位元数据无效';\n" +
    "            for (let i = 0; i < item.slots.length; i++) { const slot = item.slots[i]; if (!isDataObject(slot) || slot.offsetDays !== [1, 2, 4, 7][i] || typeof slot.dueDate !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(slot.dueDate) || !['pending', 'done', 'skipped'].includes(slot.status) || (slot.result !== null && !['again', 'hard', 'good', 'easy'].includes(slot.result)) || (slot.doneAt !== null && (typeof slot.doneAt !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(slot.doneAt)))) return '的复习槽位无效'; }\n" +
    "          } else if (!['hard', 'fuzzy', 'mastered'].includes(item.level) || !Number.isInteger(item.stage) || item.stage < 0 || item.stage > 3 || typeof item.due !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(item.due)) return '的复习字段无效';\n" +
    "        }\n" +
   "        for (const [id, date] of Object.entries(parsed.doneAt || {})) {\n" +
   "          if (!/^d(?:[1-9]|[1-5]\\d|60)-(?:machine|acwing|interview|english|review)-\\d{1,2}$/.test(id) || typeof date !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) return '的完成日期无效';\n" +
   "        }\n" +
   "        for (const [day, item] of Object.entries(parsed.outputs || {})) {\n" +
   "          if (!/^(?:[1-9]|[1-5]\\d|60)$/.test(day) || !isDataObject(item)) return '的产物记录无效';\n" +
   "          for (const key of ['englishMinutes', 'interviewMinutes', 'englishScore', 'interviewScore']) if (key in item && (!Number.isFinite(item[key]) || item[key] < 0 || item[key] > (key.endsWith('Score') ? 5 : 240))) return '的产物数值无效';\n" +
    "          if (item.gap !== undefined && (typeof item.gap !== 'string' || item.gap.length > 600)) return '的产物备注无效';\n" +
    "        }\n" +
    "        if (parsed.catchUp !== undefined && parsed.catchUp !== null) {\n" +
    "          const c = parsed.catchUp; if (!isDataObject(c) || typeof c.dateKey !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(c.dateKey) || !Number.isFinite(c.generatedAt) || !Number.isInteger(c.capacityMin) || c.capacityMin < 60 || c.capacityMin > 720 || !Number.isInteger(c.spentMin) || c.spentMin < 0 || c.spentMin > 720 || !Number.isInteger(c.overflowCount) || c.overflowCount < 0 || c.overflowCount > 599 || (c.candidateCount !== undefined && (!Number.isInteger(c.candidateCount) || c.candidateCount < 0 || c.candidateCount > 599)) || !Array.isArray(c.items) || c.items.length > 599) return '的补做队列元数据无效';\n" +
    "          const ids = new Set(); for (const item of c.items) { if (!isDataObject(item) || !/^d(?:[1-9]|[1-5]\\d|60)-(?:machine|acwing|interview|english|review)-\\d{1,2}$/.test(item.taskId) || ids.has(item.taskId) || !Number.isInteger(item.originDay) || item.originDay < 1 || item.originDay > 60 || !['overdue-review', 'exam-risk', 'missed', 'today'].includes(item.reason) || !['enhanced', 'standard', 'minimum'].includes(item.desiredLevel) || !['enhanced', 'standard', 'minimum'].includes(item.level) || !Number.isInteger(item.estimateMin) || item.estimateMin < 5 || item.estimateMin > 720 || !['queued', 'started', 'deferred', 'done', 'skipped'].includes(item.status)) return '的补做条目无效'; ids.add(item.taskId); if (item.deferredUntil !== undefined && item.deferredUntil && (typeof item.deferredUntil !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(item.deferredUntil))) return '的补做延期日期无效'; if (item.startedAt !== undefined && item.startedAt !== '' && !Number.isFinite(item.startedAt)) return '的补做开始时间无效'; if (item.completedAt !== undefined && item.completedAt !== '' && (typeof item.completedAt !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(item.completedAt))) return '的补做完成日期无效'; }\n" +
    "        }\n" +
   "        return null;\n" +
   "      }\n" +
   "      case 'theme': return ['light', 'dark'].includes(value) ? null : '无效';");

// 4) 语法检查在构建前快速失败。
for (const rel of ['server.js', 'public/js/personal-plan.js', 'public/js/personal-plan-enhancements.js', 'public/js/study-backup.js', 'public/js/journal.js']) {
  const r = spawnSync(process.execPath, ['--check', path.join(stage, rel)], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('语法检查失败：' + rel);
}

fs.writeFileSync(path.join(here, 'build-info.json'), JSON.stringify({
  source: path.basename(sourceHtml), sourceSha256: plan.sha256, sourceBytes: Buffer.byteLength(plan.html, 'utf8'),
  days: days.length, tasks: totalTasks, phases: data.PHASES.length, materials: Object.keys(data.materialData).length,
  storageKey: STORAGE_KEY, metaKey: META_KEY, builtAt: new Date().toISOString()
}, null, 2), 'utf8');

const build = spawnSync(process.execPath, [path.join(stage, 'desktop', 'build.mjs')], { cwd: stage, stdio: 'inherit' });
if (build.status !== 0) throw new Error('EXE 构建失败：' + build.status);

const distDir = path.join(stage, 'desktop', 'dist');
const built = fs.readdirSync(distDir).find(name => name.endsWith('.exe'));
const builtSum = built + '.sha256';
if (!built || !fs.existsSync(path.join(distDir, builtSum))) throw new Error('没有找到构建产物或校验文件');
const finalHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(distDir, built))).digest('hex');
const sumText = fs.readFileSync(path.join(distDir, builtSum), 'utf8');
if (!sumText.toLowerCase().startsWith(finalHash)) throw new Error('构建产物与 SHA256 文件不一致');
for (const name of [built, builtSum]) {
  fs.copyFileSync(path.join(distDir, name), path.join(outDir, name));
}
console.log('个人计划 EXE 已构建：' + path.join(outDir, built));
console.log(built + ' · ' + fs.statSync(path.join(outDir, built)).size + ' bytes · sha256 ' + finalHash);
