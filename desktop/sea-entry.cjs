'use strict';
/*
 * 华师机考工作台 — 单文件 Windows 便携 EXE 内嵌引擎（Node SEA）
 * 启动器会把本引擎解压到 %LOCALAPPDATA%\ecnu-oj-workbench\bin 并以隐藏方式运行。
 * 本脚本：
 *  1. 把内嵌的 public / problems / server.js 等资源释放到 runtime/<version>
 *  2. 用固定回环端口（默认 8207，冲突时自动换一个并记住）启动本地判题服务
 *  3. 打开 Edge / Chrome 独立应用窗口（没有则退回默认浏览器）
 *  4. 若该端口已有本项目服务，则只打开窗口并退出（复用已有服务，不重复启动）
 * 数据目录：%LOCALAPPDATA%\ecnu-oj-workbench\data（submissions / port.txt / engine.log）
 * 测试钩子（普通用户无需设置）：OJ_EXE_DATA_DIR 指定数据根目录、OJ_EXE_PORT 指定首选端口、OJ_EXE_NO_BROWSER=1 不打开浏览器。
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const sea = require('node:sea');

const APP_NAME = 'ecnu-oj-workbench';
const PREFERRED_PORT = 8207;
const rootDir = process.env.OJ_EXE_DATA_DIR
  ? path.resolve(process.env.OJ_EXE_DATA_DIR)
  : path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), APP_NAME);
const dataDir = path.join(rootDir, 'data');
const portFile = path.join(dataDir, 'port.txt');
const logFile = path.join(dataDir, 'engine.log');

function log(message) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.appendFileSync(logFile, '[' + new Date().toISOString() + '] ' + message + '\n');
  } catch {}
}
function fail(message, code = 1) {
  log('ERROR ' + message);
  try { process.stderr.write(String(message) + '\n'); } catch {}
  process.exit(code);
}
process.on('uncaughtException', error => fail('uncaughtException: ' + (error && error.stack ? error.stack : error)));
process.on('unhandledRejection', error => fail('unhandledRejection: ' + (error && error.stack ? error.stack : error)));

function readManifest() {
  try {
    return JSON.parse(Buffer.from(sea.getAsset('manifest.json')).toString('utf8'));
  } catch (error) {
    throw new Error('内置资源清单损坏：' + error.message);
  }
}

function removeTree(target) {
  let stat;
  try {
    stat = fs.lstatSync(target);
  } catch (error) {
    if (error && error.code === 'ENOENT') return;
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    fs.unlinkSync(target);
    return;
  }
  for (const name of fs.readdirSync(target)) removeTree(path.join(target, name));
  fs.rmdirSync(target);
}

function extractRuntime(manifest) {
  const runtimeDir = path.join(rootDir, 'runtime', manifest.version);
  const ready = path.join(runtimeDir, '.ready');
  if (fs.existsSync(ready) && fs.existsSync(path.join(runtimeDir, 'server.js'))) return runtimeDir;
  fs.mkdirSync(path.dirname(runtimeDir), { recursive: true });
  const tmp = runtimeDir + '.extract-' + process.pid;
  removeTree(tmp);
  fs.mkdirSync(tmp, { recursive: true });
  for (const file of manifest.files) {
    const dest = path.join(tmp, ...file.path.split('/'));
    if (!dest.startsWith(tmp + path.sep)) throw new Error('内置资源路径非法：' + file.path);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, Buffer.from(sea.getAsset(file.key)));
  }
  fs.writeFileSync(path.join(tmp, '.ready'), manifest.version);
  removeTree(runtimeDir);
  fs.renameSync(tmp, runtimeDir);
  log('runtime extracted: ' + runtimeDir);
  return runtimeDir;
}

async function probeInstance(port) {
  try {
    const res = await fetch('http://127.0.0.1:' + port + '/api/instance', { signal: AbortSignal.timeout(900) });
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.app === 'ecnu-oj' ? data : null;
  } catch { return null; }
}
async function probeApp(port) { return !!(await probeInstance(port)); }
function portAvailable(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => { server.close(() => resolve(true)); });
  });
}
function readSavedPort() {
  try {
    const n = parseInt(fs.readFileSync(portFile, 'utf8').trim(), 10);
    return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : 0;
  } catch { return 0; }
}

function openBrowser(url) {
  if (process.env.OJ_EXE_NO_BROWSER === '1') return;
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe')
  ];
  const browser = candidates.find(p => { try { return fs.existsSync(p); } catch { return false; } });
  try {
    if (browser) {
      const child = spawn(browser, ['--app=' + url, '--window-size=1440,960'], { detached: true, stdio: 'ignore', windowsHide: false });
      child.unref();
      log('browser app window opened: ' + browser);
    } else {
      const child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'start', '', '"' + url + '"'], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
      log('default browser opened');
    }
  } catch (error) { log('openBrowser failed: ' + error.message); }
}

async function main() {
  fs.mkdirSync(dataDir, { recursive: true });
  const manifest = readManifest();
  const isSelfUpdateRestart = process.env.OJ_EXE_UPDATE_RESTART === '1';
  const preferred = Number(process.env.OJ_EXE_PORT) || readSavedPort() || PREFERRED_PORT;
  const existing = await probeInstance(preferred);
  if (existing) {
    // 版内更新重启：旧版本服务稍后会退出，新版引擎必须等同一个端口释放后接管，而不是复用旧服务。
    if (process.env.OJ_EXE_UPDATE_RESTART === '1' && existing.version && existing.version !== manifest.version) {
      log('self-update restart: waiting for old v' + existing.version + ' on port ' + preferred + ' to exit');
      const waitDeadline = Date.now() + 25000;
      let tookOver = false;
      while (Date.now() < waitDeadline) {
        await new Promise(resolve => setTimeout(resolve, 250));
        const cur = await probeInstance(preferred);
        if (!cur) break;
        if (cur.version === manifest.version) {
          log('self-update restart: new version already running');
          if (!isSelfUpdateRestart) openBrowser('http://127.0.0.1:' + preferred + '/#home');
          tookOver = true;
          break;
        }
      }
      if (tookOver) process.exit(0);
      if (await probeInstance(preferred)) fail('旧版本服务仍在运行，无法完成版内更新；请关闭旧工作台后重新打开。');
    } else if (existing.version && existing.version !== manifest.version) {
      // 手动覆盖安装后旧进程可能还在：不能静默把旧版本页面当成新版启动。
      log('existing app version mismatch v' + existing.version + ' != v' + manifest.version + '; waiting for old server to exit');
      const deadline = Date.now() + 12000;
      let still = true;
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 300));
        const cur = await probeInstance(preferred);
        if (!cur) { still = false; break; }
        if (cur.version === manifest.version) {
          log('new version already running after waiting');
          if (!isSelfUpdateRestart) openBrowser('http://127.0.0.1:' + preferred + '/#home');
          process.exit(0);
        }
      }
      if (still) fail('检测到旧版本工作台 v' + existing.version + ' 仍在运行（端口 ' + preferred + '）。请关闭旧工作台窗口后重新打开本次版本。');
    } else {
      log('existing ecnu-oj app on port ' + preferred + ' v' + (existing.version || '?') + ', opening browser only');
      if (!isSelfUpdateRestart) openBrowser('http://127.0.0.1:' + preferred + '/#home');
      process.exit(0);
    }
  }
  let port = preferred;
  if (!(await portAvailable(port))) {
    let found = 0;
    for (let p = preferred + 1; p <= preferred + 50; p++) {
      if (await portAvailable(p)) { found = p; break; }
    }
    if (!found && preferred !== PREFERRED_PORT && await portAvailable(PREFERRED_PORT)) found = PREFERRED_PORT;
    if (!found) fail('找不到可用的本地端口（从 ' + preferred + ' 起）。请关闭占用端口的程序后重试。');
    port = found;
    try { fs.writeFileSync(portFile, String(port)); } catch {}
    log('port ' + preferred + ' busy, using ' + port);
  } else if (!fs.existsSync(portFile)) {
    try { fs.writeFileSync(portFile, String(port)); } catch {}
  }
  const runtimeDir = extractRuntime(manifest);
  // 判题临时目录与编译预编译头放在应用数据目录内：避免系统临时目录受限/被清理，
  // 也让便携 EXE 的运行时文件更集中（普通浏览器/node 启动方式仍使用系统临时目录）。
  const tempDir = path.join(dataDir, 'tmp');
  fs.mkdirSync(tempDir, { recursive: true });
  process.env.TEMP = tempDir;
  process.env.TMP = tempDir;
  process.env.TMPDIR = tempDir;
  process.env.OJ_HOST = '127.0.0.1';
  process.env.OJ_PORT = String(port);
  process.env.OJ_NO_BROWSER = '1';
  process.env.OJ_DATA_DIR = dataDir;
  log('starting server v' + manifest.version + ' port=' + port + ' runtime=' + runtimeDir);
  await import(pathToFileURL(path.join(runtimeDir, 'server.js')).href);
  const deadline = Date.now() + 20000;
  let ready = false;
  while (Date.now() < deadline) {
    if (await probeApp(port)) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 120));
  }
  if (!ready) fail('本地判题服务未能在 20 秒内就绪，请查看日志：' + logFile);
  log('server ready');
  // 版内更新重启时旧页面已经在轮询新版本并会自动刷新；再开浏览器窗口会重复多开一个窗口。
  if (!isSelfUpdateRestart) openBrowser('http://127.0.0.1:' + port + '/#home');
  else log('self-update restart: server ready; existing page will reload automatically');
}

main().catch(error => fail(error && error.stack ? error.stack : String(error)));
