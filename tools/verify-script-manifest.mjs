// tools/verify-script-manifest.mjs — 页面脚本清单与服务端白名单 / 页面加载顺序保持一致
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'scripts-manifest.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) console.log('  ✓ ' + name + (detail ? ' — ' + detail : ''));
  else { failed++; console.error('  ✗ ' + name + (detail ? ' — ' + detail : '')); }
}
check('清单为不重复的 .js 文件名数组', Array.isArray(manifest) && manifest.length > 0 && manifest.every(n => typeof n === 'string' && /^[\w.-]+\.js$/.test(n)) && new Set(manifest).size === manifest.length);
const missing = manifest.filter(n => !fs.existsSync(path.join(root, 'public', 'js', n)));
check('清单中的脚本文件全部存在', missing.length === 0, missing.join(', '));
const pageScripts = [...html.matchAll(/<script src="js\/([^"]+)"><\/script>/g)].map(m => m[1]);
check('index.html 脚本标签顺序与清单完全一致', JSON.stringify(pageScripts) === JSON.stringify(manifest), '页面 ' + pageScripts.length + ' / 清单 ' + manifest.length);
check('server.js 从清单生成白名单', server.includes("path.join(ROOT, 'scripts-manifest.json')") && server.includes('pageScripts.map'));
console.log(failed ? '\n脚本清单校验未通过（' + failed + ' 项）' : '\n脚本清单校验全部通过 ✓');
process.exitCode = failed ? 1 : 0;
