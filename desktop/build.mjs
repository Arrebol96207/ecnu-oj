// 构建单文件 Windows 便携 EXE：内嵌运行时资源的 Node SEA 引擎 + 原生 C# GUI 启动器。
// 用法：在 desktop 目录执行 `npm install` 后运行 `npm run build`（或 node build.mjs）。
// 依赖：Node 20+（本机实测 Node 24）、postject（devDependency）、.NET Framework 4 的 csc.exe。
// 构建前先检查依赖，并在 staging 目录完成全部步骤。失败时保留上一次可用的 dist/work。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import safeRemove from '../safe-remove.js';

const { removeTree } = safeRemove;
const desktop = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(desktop, '..');
const targetWork = path.join(desktop, 'work');
const targetDist = path.join(desktop, 'dist');
const DIST_RETENTION = 3;
const ARTIFACT_NAME = /^.+?\d+\.\d+\.\d+(?:-(?:personal|portable))?\.exe(?:\.sha256)?$/;
const buildToken = `${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
const stageRoot = path.join(desktop, `.build-staging-${buildToken}`);
const work = path.join(stageRoot, 'work');
const dist = path.join(stageRoot, 'dist');
const runtime = path.join(work, 'runtime');

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const desktopPkg = JSON.parse(fs.readFileSync(path.join(desktop, 'package.json'), 'utf8'));
const version = pkg.version;
if (desktopPkg.version !== version) throw new Error(`desktop/package.json (${desktopPkg.version}) 与根 package.json (${version}) 版本不一致`);
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('版本号需为 x.y.z：' + version);
if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('构建需要 Node.js 20 或更高版本：' + process.versions.node);
const SEA_FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

function isFile(file) {
  try { return fs.statSync(file).isFile(); } catch { return false; }
}
function isDirectory(dir) {
  try { return fs.statSync(dir).isDirectory(); } catch { return false; }
}

// 预检放在任何旧产物操作之前，缺依赖时直接退出且不影响上一次构建。
const postjectCli = path.join(desktop, 'node_modules', 'postject', 'dist', 'cli.js');
const icon = path.join(desktop, 'build', 'icon.ico');
const cscCandidates = [
  process.env.CSC_PATH,
  'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
  'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe',
].filter(Boolean);
const csc = cscCandidates.find(isFile);
const missing = [];
for (const dir of ['public', 'problems']) if (!isDirectory(path.join(root, dir))) missing.push('目录 ' + path.join(root, dir));
for (const file of ['server.js', 'problem-schema.js', 'ai-match.js', 'links.json', 'problem-catalog.json', 'scripts-manifest.json', 'package.json', 'README.md', 'LICENSE']) {
  if (!isFile(path.join(root, file))) missing.push('文件 ' + path.join(root, file));
}
for (const file of ['sea-entry.cjs', 'launcher.cs']) if (!isFile(path.join(desktop, file))) missing.push('文件 ' + path.join(desktop, file));
if (!isFile(postjectCli)) missing.push('postject CLI ' + postjectCli + '（请先在 desktop 目录安装构建依赖）');
if (!isFile(icon)) missing.push('启动器图标 ' + icon);
if (!csc) missing.push('csc.exe（可通过 CSC_PATH 指定）');
if (missing.length) throw new Error('构建预检失败：\n  · ' + missing.join('\n  · '));

fs.mkdirSync(runtime, { recursive: true });
fs.mkdirSync(dist, { recursive: true });

function run(command, args, opts = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...opts });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(command)} 退出码 ${result.status}`);
}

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

function cleanupOldStaging() {
  for (const entry of fs.readdirSync(desktop, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('.build-staging-') || path.join(desktop, entry.name) === stageRoot) continue;
    try {
      const ageMs = Date.now() - fs.statSync(path.join(desktop, entry.name)).mtimeMs;
      if (ageMs > 24 * 60 * 60 * 1000) removeTree(path.join(desktop, entry.name));
    } catch (error) {
      console.warn('旧构建暂存目录未能清理：' + entry.name + ' · ' + error.message);
    }
  }
}

function carryRetainedArtifacts() {
  if (!isDirectory(targetDist)) return;
  for (const entry of fs.readdirSync(targetDist, { withFileTypes: true })) {
    if (!entry.isFile() || !ARTIFACT_NAME.test(entry.name)) continue;
    const source = path.join(targetDist, entry.name);
    const dest = path.join(dist, entry.name);
    if (fs.existsSync(dest)) continue;
    const stat = fs.statSync(source);
    fs.copyFileSync(source, dest);
    fs.utimesSync(dest, stat.atime, stat.mtime);
  }
}

function pruneDistArtifacts(dir) {
  if (!isDirectory(dir)) return;
  const groups = new Map();
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const match = entry.name.match(ARTIFACT_NAME);
    if (!entry.isFile() || !match || !match[0].endsWith('.exe')) continue;
    const edition = match[0].includes('-portable') ? 'portable' : match[0].includes('-personal') ? 'personal' : 'plain';
    const key = edition;
    const list = groups.get(key) || [];
    list.push({ name: match[0], mtimeMs: fs.statSync(path.join(dir, entry.name)).mtimeMs });
    groups.set(key, list);
  }
  const keep = new Set();
  for (const entries of groups.values()) {
    entries.sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name, undefined, { numeric: true }));
    for (const entry of entries.slice(0, DIST_RETENTION)) {
      keep.add(entry.name);
      keep.add(entry.name + '.sha256');
    }
  }
  let keptExe = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !ARTIFACT_NAME.test(entry.name)) continue;
    if (keep.has(entry.name)) {
      if (entry.name.endsWith('.exe')) keptExe++;
      continue;
    }
    fs.unlinkSync(path.join(dir, entry.name));
  }
  if (keptExe) console.log('      保留最近构建产物 ' + keptExe + ' 份（按个人版 / 便携版 / 无后缀分组，各含 .sha256）。');
}

function commitStaging() {
  const backupWork = targetWork + `.backup-${buildToken}`;
  const backupDist = targetDist + `.backup-${buildToken}`;
  let oldWork = false, oldDist = false, newWork = false, newDist = false;
  try {
    if (fs.existsSync(targetWork)) { fs.renameSync(targetWork, backupWork); oldWork = true; }
    if (fs.existsSync(targetDist)) { fs.renameSync(targetDist, backupDist); oldDist = true; }
    fs.renameSync(work, targetWork); newWork = true;
    fs.renameSync(dist, targetDist); newDist = true;
  } catch (error) {
    const rollbackErrors = [];
    try { if (newDist && fs.existsSync(targetDist)) removeTree(targetDist); } catch (e) { rollbackErrors.push(e.message); }
    try { if (newWork && fs.existsSync(targetWork)) removeTree(targetWork); } catch (e) { rollbackErrors.push(e.message); }
    try { if (oldDist && fs.existsSync(backupDist)) fs.renameSync(backupDist, targetDist); } catch (e) { rollbackErrors.push(e.message); }
    try { if (oldWork && fs.existsSync(backupWork)) fs.renameSync(backupWork, targetWork); } catch (e) { rollbackErrors.push(e.message); }
    const suffix = rollbackErrors.length ? `（回滚也失败，备份可能保留在 ${backupWork} / ${backupDist}）` : '';
    throw new Error(`替换构建产物失败：${error.message}${suffix}`);
  }
}

function cleanupCommittedBuild(backupWork, backupDist) {
  const failures = [];
  for (const [label, target] of [['staging', stageRoot], ['旧 work 备份', backupWork], ['旧 dist 备份', backupDist]]) {
    if (!fs.existsSync(target)) continue;
    try { removeTree(target); } catch (error) { failures.push(label + '：' + error.message); }
  }
  const leftovers = [stageRoot, backupWork, backupDist].filter(target => fs.existsSync(target));
  if (leftovers.length) {
    throw new Error('新产物已安装，但构建目录未完全清理：' + leftovers.join('；') +
      (failures.length ? '（' + failures.join('；') + '）' : ''));
  }
}

let committed = false;
let backupWork = targetWork + `.backup-${buildToken}`;
let backupDist = targetDist + `.backup-${buildToken}`;
try {
  cleanupOldStaging();
  // 1) 复制运行时文件（只带运行所需内容）
  copyTree(path.join(root, 'public'), path.join(runtime, 'public'));
  copyTree(path.join(root, 'problems'), path.join(runtime, 'problems'));
  for (const file of ['server.js', 'safe-remove.js', 'problem-schema.js', 'ai-match.js', 'links.json', 'problem-catalog.json', 'scripts-manifest.json', 'package.json', 'README.md', 'LICENSE']) {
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
  for (const file of ['server.js', 'safe-remove.js', 'problem-schema.js', 'ai-match.js', 'links.json', 'problem-catalog.json', 'scripts-manifest.json', 'package.json', 'README.md', 'LICENSE']) files.push(file);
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
  copyFile(path.join(desktop, 'sea-entry.cjs'), path.join(work, 'sea-entry.cjs'));

  // 3) 生成 SEA blob 并注入 node.exe
  const seaConfig = {
    main: 'sea-entry.cjs',
    output: 'sea-prep.blob',
    disableExperimentalSEAWarning: true,
    useSnapshot: false,
    useCodeCache: false,
    assets,
  };
  fs.writeFileSync(path.join(work, 'sea-config.json'), JSON.stringify(seaConfig, null, 2));
  const nodeExe = process.execPath;
  console.log('[1/5] 生成 Node SEA blob（资源 ' + files.length + ' 个文件）…');
  run(nodeExe, ['--experimental-sea-config', 'sea-config.json'], { cwd: work });
  const engineExe = path.join(work, `ecnu-oj-server-${version}.exe`);
  fs.copyFileSync(nodeExe, engineExe);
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
  const outputName = `ecnu-oj-${version}-portable.exe`;
  const stagedExe = path.join(dist, outputName);
  run(csc, ['/nologo', '/target:winexe', '/optimize+', '/platform:x64', '/codepage:65001', '/r:System.dll', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll',
    '/win32icon:' + icon, '/resource:' + gzPath + ',ecnu-oj.engine.gz', '/out:' + stagedExe, launcherCs], { cwd: desktop });

  // 6) 结果与校验和
  const size = fs.statSync(stagedExe).size;
  if (size <= 0) throw new Error('启动器编译成功但输出文件为空');
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(stagedExe)).digest('hex');
  fs.writeFileSync(stagedExe + '.sha256', sha256 + '  ' + outputName + '\n');

  // 只有全部步骤、校验和与历史产物合并完成后才替换旧产物。
  carryRetainedArtifacts();
  pruneDistArtifacts(dist);
  commitStaging();
  committed = true;
  cleanupCommittedBuild(backupWork, backupDist);
  const finalExe = path.join(targetDist, outputName);
  console.log('[5/5] 完成：' + finalExe);
  console.log(`      ${(size / 1048576).toFixed(1)} MB · sha256 ${sha256}`);
} finally {
  // staging 目录不作为下一次构建的输入，也不覆盖旧的可用产物。
  if (!committed && fs.existsSync(stageRoot)) {
    try { removeTree(stageRoot); }
    catch (error) { console.warn('staging 清理失败：' + stageRoot + ' · ' + error.message); }
  }
}
