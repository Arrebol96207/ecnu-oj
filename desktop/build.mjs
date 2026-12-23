// 构建单文件 Windows 便携 EXE：内嵌运行时资源的 Node SEA 引擎 + 原生 C# GUI 启动器。
// 用法：在 desktop 目录执行 `npm install` 后运行 `npm run build`（或 node build.mjs）。
// 依赖：Node 20+（本机实测 Node 24）、postject（devDependency）、.NET Framework 4 的 csc.exe。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const desktop = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(desktop, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const desktopPkg = JSON.parse(fs.readFileSync(path.join(desktop, 'package.json'), 'utf8'));
const version = pkg.version;
if (desktopPkg.version !== version) throw new Error(`desktop/package.json (${desktopPkg.version}) 与根 package.json (${version}) 版本不一致`);
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('版本号需为 x.y.z：' + version);
const SEA_FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

const work = path.join(desktop, 'work');
const dist = path.join(desktop, 'dist');
const runtime = path.join(work, 'runtime');
fs.rmSync(work, { recursive: true, force: true });
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(runtime, { recursive: true });
fs.mkdirSync(dist, { recursive: true });

function run(command, args, opts = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...opts });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(command)} 退出码 ${result.status}`);
}

// 1) 复制运行时文件（只带运行所需内容）
function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const src = path.join(from, entry.name), dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(src, dst);
    else if (entry.isFile()) copyFile(src, dst);
  }
}
copyTree(path.join(root, 'public'), path.join(runtime, 'public'));
copyTree(path.join(root, 'problems'), path.join(runtime, 'problems'));
for (const file of ['server.js', 'problem-schema.js', 'links.json', 'package.json', 'README.md', 'LICENSE']) {
  copyFile(path.join(root, file), path.join(runtime, file));
}

// 2) 生成资源清单；每个文件一个短 key（a0、a1…），避免资源名带特殊字符
const files = [];
function walk(dir, rel) {
  const abs = path.join(dir, rel);
  for (const entry of fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const childRel = rel ? rel + '/' + entry.name : entry.name;
    if (entry.isDirectory()) walk(dir, childRel); else files.push(childRel);
  }
}
for (const dir of ['public', 'problems']) walk(runtime, dir);
for (const file of ['server.js', 'problem-schema.js', 'links.json', 'package.json', 'README.md', 'LICENSE']) files.push(file);
const assets = {};
const manifestFiles = [];
let index = 0;
for (const rel of files) {
  const key = 'a' + (index++);
  assets[key] = 'runtime/' + rel;
  manifestFiles.push({ key, path: rel });
}
const manifest = { version, files: manifestFiles };
fs.writeFileSync(path.join(work, 'manifest.json'), JSON.stringify(manifest));
assets['manifest.json'] = 'manifest.json';
fs.copyFileSync(path.join(desktop, 'sea-entry.cjs'), path.join(work, 'sea-entry.cjs'));

// 3) 生成 SEA blob 并注入 node.exe
const seaConfig = {
  main: 'sea-entry.cjs',
  output: 'sea-prep.blob',
  disableExperimentalSEAWarning: true,
  useSnapshot: false,
  useCodeCache: false,
  assets
};
fs.writeFileSync(path.join(work, 'sea-config.json'), JSON.stringify(seaConfig, null, 2));
const nodeExe = process.execPath;
console.log('[1/5] 生成 Node SEA blob（资源 ' + files.length + ' 个文件）…');
run(nodeExe, ['--experimental-sea-config', 'sea-config.json'], { cwd: work });
const engineExe = path.join(work, `ecnu-oj-server-${version}.exe`);
fs.copyFileSync(nodeExe, engineExe);
const postjectCli = path.join(desktop, 'node_modules', 'postject', 'dist', 'cli.js');
if (!fs.existsSync(postjectCli)) throw new Error('缺少 postject，请先在 desktop 目录运行 npm install');
console.log('[2/5] 注入 SEA blob…');
run(nodeExe, [postjectCli, engineExe, 'NODE_SEA_BLOB', path.join(work, 'sea-prep.blob'), '--sentinel-fuse', SEA_FUSE], { cwd: desktop });

// 4) 压缩引擎，准备嵌入启动器
console.log('[3/5] gzip 压缩引擎（可能需几十秒）…');
const gzPath = path.join(work, 'engine.gz');
const gz = zlib.gzipSync(fs.readFileSync(engineExe), { level: 9 });
fs.writeFileSync(gzPath, gz);
console.log(`      引擎 ${(fs.statSync(engineExe).size / 1048576).toFixed(1)} MB → 压缩后 ${(gz.length / 1048576).toFixed(1)} MB`);

// 5) 生成并编译 C# 启动器
console.log('[4/5] 编译原生启动器…');
let launcherSource = fs.readFileSync(path.join(desktop, 'launcher.cs'), 'utf8');
if (!launcherSource.includes('@@VERSION@@')) throw new Error('launcher.cs 缺少 @@VERSION@@ 占位符');
launcherSource = launcherSource.split('@@VERSION@@').join(version);
if (launcherSource.includes('@@VERSION@@')) throw new Error('版本占位符替换失败');
const launcherCs = path.join(work, 'launcher.gen.cs');
fs.writeFileSync(launcherCs, launcherSource, 'utf8');
const cscCandidates = [process.env.CSC_PATH, 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe'].filter(Boolean);
const csc = cscCandidates.find(p => fs.existsSync(p));
if (!csc) throw new Error('找不到 csc.exe（.NET Framework 4 C# 编译器）；可通过 CSC_PATH 指定');
const icon = path.join(desktop, 'build', 'icon.ico');
const outExe = path.join(dist, `ecnu-oj-${version}-portable.exe`);
run(csc, ['/nologo', '/target:winexe', '/optimize+', '/platform:x64', '/codepage:65001', '/r:System.dll', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll',
  '/win32icon:' + icon, '/resource:' + gzPath + ',ecnu-oj.engine.gz', '/out:' + outExe, launcherCs], { cwd: desktop });

// 6) 结果与校验和
const size = fs.statSync(outExe).size;
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(outExe)).digest('hex');
fs.writeFileSync(outExe + '.sha256', sha256 + '  ' + path.basename(outExe) + '\n');
console.log('[5/5] 完成：' + outExe);
console.log(`      ${(size / 1048576).toFixed(1)} MB · sha256 ${sha256}`);
