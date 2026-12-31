#!/usr/bin/env node
// 验证每道题的所有完整解法：编译 ref 主解与 ref/multi 替代解，逐一跑完全部测试。
// 用法: node tools/verify-solutions.mjs
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawnSync } from 'child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-solutions-'));
const cleanTmp = () => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} };
process.on('exit', cleanTmp);
process.on('SIGINT', () => { cleanTmp(); process.exit(130); });
process.on('SIGTERM', () => { cleanTmp(); process.exit(143); });

const lf = s => String(s).replace(/\r\n/g, '\n');
const norm = s => lf(s).split('\n').map(line => line.replace(/[ \t]+$/, '')).join('\n').replace(/\n+$/, '');
function methodSources(id) {
  const md = fs.readFileSync(path.join(ROOT, 'src', id + '.statement.md'), 'utf8');
  const head = md.match(/^##\s*参考实现\s*$/m);
  if (!head) return [];
  const rest = md.slice(head.index + head[0].length);
  const next = rest.search(/^##\s/m);
  const section = next >= 0 ? rest.slice(0, next) : rest;
  return [...section.matchAll(/^###\s+(.+?)\s*\n+```cpp\r?\n([\s\S]*?)```/gm)].map(m => ({
    title: m[1].trim(),
    code: lf(m[2]).replace(/\s+$/, '') + '\n'
  }));
}

const ids = fs.readdirSync(path.join(ROOT, 'problems')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();
let totalMethods = 0, totalRuns = 0, failures = 0;
for (const id of ids) {
  const methods = methodSources(id);
  const dir = path.join(ROOT, 'tests', id);
  const inputs = fs.readdirSync(dir).filter(f => f.endsWith('.in')).sort((a, b) => parseInt(a) - parseInt(b));
  let okMethods = 0;
  for (let m = 0; m < methods.length; m++) {
    totalMethods++;
    const source = path.join(TMP, id + '-' + (m + 1) + '.cpp');
    const exe = path.join(TMP, id + '-' + (m + 1) + (process.platform === 'win32' ? '.exe' : ''));
    fs.writeFileSync(source, methods[m].code, 'utf8');
    const cc = spawnSync('g++', ['-std=c++17', '-O2', '-w', source, '-o', exe], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
    if (cc.status !== 0) {
      failures++;
      console.log('  ✗ ' + id + ' 方法' + (m + 1) + ' 编译失败: ' + (cc.stderr || '').split('\n').slice(0, 3).join(' | '));
      continue;
    }
    let pass = 0;
    for (const file of inputs) {
      totalRuns++;
      const input = fs.readFileSync(path.join(dir, file), 'utf8');
      const expected = fs.readFileSync(path.join(dir, file.replace(/\.in$/, '.out')), 'utf8');
      const r = spawnSync(exe, [], { input, encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 64 * 1024 * 1024 });
      if (r.status === 0 && norm(r.stdout) === norm(expected)) pass++;
      else {
        failures++;
        console.log('  ✗ ' + id + ' 方法' + (m + 1) + ' 测试 ' + file + ' 失败: status=' + r.status + (r.error ? ' ' + r.error.message : ''));
        break;
      }
    }
    if (pass === inputs.length) {
      okMethods++;
      console.log('  ✓ ' + id + ' 方法' + (m + 1) + '（' + methods[m].title + '） ' + pass + '/' + inputs.length);
    }
  }
  if (okMethods !== methods.length || methods.length < 2) {
    if (methods.length < 2) console.log('  ✗ ' + id + ' 只有 ' + methods.length + ' 份完整代码');
    failures++;
  }
}
console.log('\n多解运行验证：' + totalMethods + ' 份代码，' + totalRuns + ' 次运行，失败 ' + failures + ' 项');
process.exit(failures ? 1 : 0);
