// tools/verify-stress-generators.mjs — 对拍内置生成器约束审计（需要 g++）
// 对 35 道题按 seed × round 生成输入，校验题面输入格式与数据范围，并用参考实现实际运行。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const require = createRequire(import.meta.url);
const stress = require(path.join(root, 'public/js/stress-test.js'));
const { validateInput } = require(path.join(root, 'public/js/stress-validate.js'));
const { parseReferenceMethods } = require(path.join(root, 'ai-match.js'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oj-gen-audit-'));
const env = { ...process.env };
if (process.platform === 'win32' && fs.existsSync('C:\\msys64\\mingw64\\bin')) env.PATH = 'C:\\msys64\\mingw64\\bin;' + (env.PATH || '');
const ids = fs.readdirSync(path.join(root, 'problems')).filter(x => x.endsWith('.json')).map(x => x.slice(0, -5)).sort();
const seeds = [1, 2, 3, 7];
const rounds = [1, 2, 3, 4];

function compile(name, code) {
  const src = path.join(tmp, name + '.cpp'), exe = src.replace(/\.cpp$/, '.exe');
  fs.writeFileSync(src, code);
  const r = spawnSync('g++.exe', ['-std=c++17', '-O2', '-w', src, '-o', exe], { encoding: 'utf8', windowsHide: true, timeout: 90000, env });
  return { exe, error: r.status === 0 ? '' : (r.stderr || r.error?.message || 'compile failed').split('\n').slice(0, 3).join(' | ') };
}
function run(exe, input, timeout = 8000) {
  const r = spawnSync(exe, [], { input, encoding: 'utf8', windowsHide: true, timeout, env });
  return { status: r.status, signal: r.signal, out: r.stdout || '', err: r.stderr || '' };
}

let failures = 0, checked = 0, maxChars = 0;
for (const id of ids) {
  const problem = JSON.parse(fs.readFileSync(path.join(root, 'problems', id + '.json'), 'utf8'));
  const refs = parseReferenceMethods(problem.statement_md);
  if (!refs.length) { console.log('✗ 无参考实现', id); failures++; continue; }
  const gen = compile('gen-' + id, stress.generatorTemplate(id));
  if (gen.error) { console.log('✗ 生成器编译失败', id, gen.error); failures++; continue; }
  const ref = compile('ref-' + id, refs[0].code);
  if (ref.error) { console.log('✗ 参考编译失败', id, ref.error); failures++; continue; }
  const outputs = new Set();
  let localFailures = 0;
  for (const seed of seeds) for (const round of rounds) {
    const g = run(gen.exe, seed + '\n' + round + '\n', 12000);
    checked++;
    if (g.status !== 0 || g.signal || !g.out.trim()) {
      console.log('✗ 生成失败', id, 'seed', seed, 'round', round, g.status, g.signal, (g.err || '').slice(0, 120)); failures++; localFailures++; continue;
    }
    maxChars = Math.max(maxChars, g.out.length);
    const err = validateInput(id, g.out);
    if (err) { console.log('✗ 约束不符', id, 'seed', seed, 'round', round, '::', err, ':: input=', JSON.stringify(g.out.slice(0, 160))); failures++; localFailures++; continue; }
    outputs.add(g.out);
    const r = run(ref.exe, g.out, Math.max(5000, problem.time_limit_ms || 1000));
    if (r.status !== 0 || r.signal) {
      console.log('✗ 参考运行失败', id, 'seed', seed, 'round', round, r.status, r.signal, (r.err || '').slice(0, 120)); failures++; localFailures++;
    }
  }
  if (outputs.size < 2) { console.log('✗ 不同 seed/round 未产生不同输入', id); failures++; localFailures++; }
  console.log((localFailures ? '✗ ' : '✓ ') + id + '  ' + (seeds.length * rounds.length) + ' 个输入');
}
// 2020b3 额外覆盖更多 seed，确认回文数约束
{
  const gen = compile('gen-2020b3-extra', stress.generatorTemplate('2020b3'));
  if (!gen.error) {
    for (let seed = 1; seed <= 80; seed++) for (const round of [1, 2, 3, 4]) {
      const g = run(gen.exe, seed + '\n' + round + '\n', 12000); checked++;
      const err = validateInput('2020b3', g.out);
      if (g.status !== 0 || err) { console.log('✗ 2020b3 额外校验失败 seed=' + seed + ' round=' + round + ' ' + (err || g.status)); failures++; }
    }
  }
}
try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
console.log('\n生成器约束审计：' + checked + ' 个输入，失败 ' + failures + ' 项，最大单输入 ' + maxChars + ' 字符');
process.exitCode = failures ? 1 : 0;
