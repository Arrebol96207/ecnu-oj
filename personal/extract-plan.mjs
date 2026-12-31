import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export function loadPersonalPlan(sourceHtml) {
  const html = fs.readFileSync(sourceHtml, 'utf8');
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('个人计划 HTML 中没有找到内联脚本');
  const script = m[1];
  const end = script.indexOf('const STORAGE_KEY');
  if (end < 0) throw new Error('个人计划脚本缺少 STORAGE_KEY');
  const prefix = script.slice(0, end);
  const esc = `const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));\n`;
  const ctx = vm.createContext({});
  vm.runInContext(esc + prefix +
    ';this.__data={CATEGORIES,PHASES,englishBank,comprehensiveBank,subjectBank,dialoguePrompts,professionalDetailBank,englishStudyDetail,scopeRows,materialData,dailyPractice,dailyComprehensive,planRows,plans};', ctx);
  const data = ctx.__data;
  return {
    sha256: crypto.createHash('sha256').update(html, 'utf8').digest('hex'),
    html,
    data: JSON.parse(JSON.stringify(data))
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const source = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '华师复试60天学习计划.html'));
  const { sha256, html, data } = loadPersonalPlan(source);
  const tasks = data.plans.flatMap(plan => data.CATEGORIES.flatMap(category => {
    const text = plan.tasks[category.key];
    const items = String(text || '').split('||').map(s => s.trim()).filter(Boolean);
    return items.map((item, index) => ({ id: `${plan.day}-${category.key}-${index}`, plan: plan.day, category: category.key, text: item }));
  }));
  console.log(JSON.stringify({
    sha256, bytes: Buffer.byteLength(html, 'utf8'),
    days: data.plans.length,
    phases: data.PHASES,
    categories: data.CATEGORIES.map(c => c.key),
    tasks: tasks.length,
    tasksByCategory: Object.fromEntries(data.CATEGORIES.map(c => [c.key, tasks.filter(t => t.category === c.key).length])),
    tasksByDay: [...new Set(data.plans.map(p => p.day))].length,
    emptyTasks: tasks.filter(t => !t.text).length,
    materials: Object.fromEntries(Object.entries(data.materialData).map(([k, v]) => [k, { title: v.title, htmlBytes: Buffer.byteLength(v.html, 'utf8'), copyButtons: (v.html.match(/data-copy=/g) || []).length }])),
    banks: {
      english: data.englishBank.length, comprehensive: data.comprehensiveBank.length,
      subjects: data.subjectBank.length, dialogue: data.dialoguePrompts.length,
      professional: data.professionalDetailBank.length, englishStudy: data.englishStudyDetail.length,
      scope: data.scopeRows.length, dailyPractice: data.dailyPractice.length, dailyComprehensive: data.dailyComprehensive.length
    }
  }, null, 2));
}
