// audit-problems.mjs — 题目数据全局结构审计（纯 JS，不 spawn）
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import problemSchema from '../problem-schema.js';
const { problemShapeError } = problemSchema;
const here = path.dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/(\w:)/, '$1'));
const oj = path.resolve(here, '..');
const dir = path.join(oj, 'problems');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
const srcDir = path.join(oj, 'src');
const testsDir = path.join(oj, 'tests');
const SETS = ['2020-套一', '2020-套二', '2021', '2022', '2023', '2024', '2025'];
const need = ['## 题目描述', '## 输入描述', '## 输出描述', '## 样例', '## 数据范围', '## 来源', '## 参考实现'];
const lf = s => String(s).replace(/\r\n/g, '\n');
// 与判题一致：行尾空白与文末空行不影响比较
const normOut = s => lf(s).split('\n').map(l => l.replace(/[ \t]+$/, '')).join('\n').replace(/\n+$/, '');
let problems = 0, tests = 0;
const issues = [];
const stats = [];
const notes = [];
for (const f of files) {
  const id = f.slice(0, -5);
  let p;
  try { p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); }
  catch (e) { issues.push(`${id}: JSON 解析失败 ${e.message}`); continue; }
  problems++;
  const shapeError = problemShapeError(p, id);
  if (shapeError) { issues.push(`${id}: ${shapeError}`); continue; }
  const bad = [];
  if (!SETS.includes(p.set)) bad.push(`set 异常(${p.set})`);
  if (!p.tags?.length) bad.push('tags 为空');
  if (!['easy', 'medium', 'hard'].includes(p.difficulty)) bad.push(`difficulty 异常(${p.difficulty})`);
  if (!(p.time_limit_ms >= 500 && p.time_limit_ms <= 10000)) bad.push(`时限异常(${p.time_limit_ms})`);
  const md = p.statement_md || '';
  for (const h of need) if (!md.includes(h)) bad.push(`题面缺小节 ${h}`);
  if (md.split('\n').some(l => l.trim().startsWith('|'))) bad.push('题面含表格语法');
  // 前端渲染器会跳过「## 样例」小节（页面下方已有样例框），依赖这一节的固定结构：
  // 必须正好两段代码块（输入/输出），且其后可选的解释文字里不能再出现代码块
  {
    const si = md.search(/^##\s*样例\s*$/m);
    if (si >= 0) {
      const after = md.slice(si);
      const rel = after.slice(1).search(/^##\s/m);
      const section = rel >= 0 ? after.slice(0, rel + 1) : after;
      const fences = [...section.matchAll(/```[^\n]*\n([\s\S]*?)```/g)];
      const lastClose = section.lastIndexOf('```');
      const note = section.slice(lastClose + 3).trim();
      if (fences.length !== 2) bad.push(`「## 样例」小节代码块数=${fences.length}（渲染器要求正好 2 段：输入、输出）`);
      if (note.includes('```')) bad.push('「## 样例」解释文字里还有代码块（渲染器会把它当成样例的一部分）');
      const shape = section.replace(/```[^\n]*\n[\s\S]*?```/g, '<<B>>').replace(/\s+/g, ' ').trim();
      if (!/^## 样例 输入[：:] <<B>> 输出[：:] <<B>>/.test(shape)) bad.push('「## 样例」小节结构异常：' + shape.slice(0, 60));
    }
  }

  // 题面源文件应与 JSON 里的 statement_md 完全一致（否则说明改完 src 忘了重新装配）
  const srcFile = path.join(srcDir, id + '.statement.md');
  if (!fs.existsSync(srcFile)) bad.push('缺 src/' + id + '.statement.md');
  else if (lf(fs.readFileSync(srcFile, 'utf8')).trimEnd() !== lf(md).trimEnd()) bad.push('src/' + id + '.statement.md 与 statement_md 不一致（改完 md 需重新装配 JSON）');

  // 题面「样例」小节里的两段代码块必须与 tests[0] 逐字一致（题面和数据不能各说各话）
  const si = md.indexOf('## 样例');
  if (si < 0) bad.push('题面缺「## 样例」小节');
  else {
    const blocks = [...md.slice(si).matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map(m => m[1]);
    if (blocks.length < 2) bad.push('题面「样例」小节不足两段代码块（应有输入、输出各一段）');
    else {
      if (normOut(blocks[0]) !== normOut(p.tests[0].input)) bad.push('题面样例输入与 tests[0].input 不一致');
      if (normOut(blocks[1]) !== normOut(p.tests[0].output)) bad.push('题面样例输出与 tests[0].output 不一致');
    }
  }
  if (/\.\.\.\[TRUNC\]/.test(JSON.stringify(p.tests))) bad.push('存在截断的输出');
  if (p.tests.length < 12) bad.push(`tests 数=${p.tests.length}（应 ≥12）`);
  else {
    if (p.tests[0].sample !== true) bad.push('tests[0] 非样例');
    if (p.tests[0].name !== 'sample-1') bad.push(`tests[0].name=${p.tests[0].name}`);
    const names = new Set(), hashes = new Map();
    let maxIn = 0;
    p.tests.forEach((t, i) => {
      tests++;
      if (names.has(t.name)) bad.push(`测试名重复 ${t.name}`);
      names.add(t.name);
      if (i > 0 && t.sample) bad.push(`tests[${i}] 误标 sample`);
      const testDir = path.join(testsDir, id);
      for (const [ext, value] of [['in', t.input], ['out', t.output]]) {
        const rawFile = path.join(testDir, (i + 1) + '.' + ext);
        if (!fs.existsSync(rawFile) || lf(fs.readFileSync(rawFile, 'utf8')) !== value) {
          bad.push('tests/' + id + '/' + (i + 1) + '.' + ext + ' 与题库不同步');
        }
      }
      if (t.input.includes('\r')) bad.push(`tests[${i}] 输入含 CR`);
      if (t.output.includes('\r')) bad.push(`tests[${i}] 输出含 CR`);
      if (i > 0 && !t.output.endsWith('\n')) notes.push(`tests[${i}] 输出无末尾换行（参考程序如此，判题容错，非缺陷）`);
      maxIn = Math.max(maxIn, t.input.length);
      const h = crypto.createHash('md5').update(t.input + '\u0000' + t.output).digest('hex');
      if (hashes.has(h)) bad.push(`tests[${i}] 与 tests[${hashes.get(h)}] 完全重复`);
      else hashes.set(h, i);
    });
    stats.push({ id, set: p.set, maxIn, md: md.length });
  }
  if (bad.length) issues.push(`${id}: ${bad.join('；')}`);
}
console.log(`审计：${problems} 题 / ${tests} 测试（src 与题面同步、样例一致均已校验）`);
if (issues.length) { console.log('\n发现问题：'); issues.forEach(i => console.log('  ✗ ' + i)); }
else console.log('✓ 结构审计全部通过（无缺陷）');
if (notes.length) { console.log(`\n提示 ${notes.length} 条（非缺陷）：`); console.log('  · ' + [...new Set(notes.map(n => n.replace(/tests\[\d+\] /, '')))].join('\n  · ')); }
const bySet = {};
for (const s of stats) { (bySet[s.set] = bySet[s.set] || []).push(s); }
console.log('\n各套卷最大输入体积（KB，抽样最大者）：');
for (const [set, arr] of Object.entries(bySet)) {
  arr.sort((a, b) => b.maxIn - a.maxIn);
  console.log(`  ${set}: ${(arr[0].maxIn / 1024).toFixed(1)} KB (${arr[0].id})`);
}
process.exit(issues.length ? 1 : 0);
