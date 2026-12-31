#!/usr/bin/env node
// tools/verify-all.mjs — 顺序执行不需要 Chrome 的 Node 验证，供本地与 CI 使用。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const excluded = new Set(['verify:all', 'verify:ui', 'verify:ai-ui', 'verify:stress-ui', 'verify:release']);
const names = Object.keys(pkg.scripts || {}).filter(name => name.startsWith('verify:') && !excluded.has(name));
const extraScripts = ['verify:solutions', 'verify:data', 'verify:template-library', 'verify:ai', 'verify:history', 'verify:settlement-compiler'];
for (const name of extraScripts) if (!names.includes(name)) names.push(name);

const failed = [];
let count = 0;
for (const name of names) {
  const command = (pkg.scripts && pkg.scripts[name]) || ({ 'verify:solutions': 'node tools/verify-solutions.mjs' }[name]);
  if (!command) throw new Error('缺少验证脚本：' + name);
  count++;
  console.log('\n▶ ' + name + ' — ' + command);
  const result = command.includes(' --test ')
    ? spawnSync(process.execPath, command.replace(/^node\s+/, '').split(/\s+/), { cwd: root, stdio: 'inherit', windowsHide: true })
    : spawnSync(command, { cwd: root, stdio: 'inherit', shell: true, windowsHide: true });
  if (result.error) {
    failed.push(name + '（' + result.error.message + '）');
  } else if (result.status !== 0) {
    failed.push(name + '（退出码 ' + result.status + '）');
  }
}

console.log('\n' + (failed.length ? 'Node 验证未通过：' : 'Node 验证全部通过 ✓ ') + (failed.length ? failed.join('、') : count + ' 套'));
if (failed.length) process.exitCode = 1;
