// tools/problem-catalog.mjs — 生成 / 校验题库轻量目录（供服务端列表接口避免常驻完整测试数据）
// 用法：node tools/problem-catalog.mjs --write | --check
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import problemSchema from '../problem-schema.js';

const { problemShapeError } = problemSchema;
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const problemsDir = path.join(root, 'problems');
const target = path.join(root, 'problem-catalog.json');

function buildCatalog() {
  const files = fs.readdirSync(problemsDir).filter(name => name.endsWith('.json')).sort();
  const problems = [];
  for (const file of files) {
    const id = file.slice(0, -5);
    const full = path.join(problemsDir, file);
    const raw = fs.readFileSync(full);
    let data;
    try { data = JSON.parse(raw.toString('utf8')); }
    catch (error) { throw new Error('题目 ' + id + ' JSON 解析失败：' + error.message); }
    const shape = problemShapeError(data, id);
    if (shape) throw new Error('题目 ' + id + ' 结构无效：' + shape);
    problems.push({
      id,
      size: raw.length,
      sha256: crypto.createHash('sha256').update(raw).digest('hex'),
      meta: {
        title: data.title,
        set: data.set,
        tags: data.tags || [],
        difficulty: data.difficulty || 'medium',
        time_limit_ms: data.time_limit_ms,
        test_count: data.tests.length
      }
    });
  }
  return JSON.stringify({ version: 1, problems }, null, 1) + '\n';
}

const mode = process.argv.includes('--check') ? 'check' : 'write';
const next = buildCatalog();
if (mode === 'check') {
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (current !== next) {
    console.error('problem-catalog.json 已过期，请运行 node tools/problem-catalog.mjs --write');
    process.exit(1);
  }
  console.log('problem-catalog.json 与题库一致（' + JSON.parse(next).problems.length + ' 题）');
} else {
  fs.writeFileSync(target, next, 'utf8');
  console.log('problem-catalog.json 已生成（' + JSON.parse(next).problems.length + ' 题）');
}
