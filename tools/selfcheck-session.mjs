import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import safeRemove from '../safe-remove.js';

const project = path.resolve(import.meta.dirname, '..');
const prefix = 'ecnu-oj-selfcheck-';

function copyTree(from, to, skipTemporary, ancestors = []) {
  const resolved = fs.realpathSync(from);
  if (ancestors.includes(resolved)) throw new Error('复制目录时发现循环链接 ' + from);
  const parents = [...ancestors, resolved];
  fs.mkdirSync(to);
  for (const name of fs.readdirSync(from)) {
    if (skipTemporary && (name.endsWith('.tmp') || (!ancestors.length && name === '_pending-judges'))) continue;
    const source = path.join(from, name), dest = path.join(to, name);
    const stat = fs.statSync(source);
    if (stat.isDirectory()) {
      copyTree(source, dest, skipTemporary, parents);
    } else if (stat.isFile()) {
      fs.copyFileSync(source, dest);
      fs.utimesSync(dest, stat.atimeMs / 1000, stat.mtimeMs / 1000);
    }
  }
}

function copyProject(destination) {
  fs.mkdirSync(destination);
  for (const name of ['public', 'problems', 'src', 'tests', 'ref', 'ref-bin', 'submissions']) {
    const from = path.join(project, name), to = path.join(destination, name);
    if (name === 'submissions' && !fs.existsSync(from)) fs.mkdirSync(to);
    // 分别复制文件并保留时间戳，参考程序的新旧判定与原项目一致。
    else copyTree(from, to, name === 'submissions');
  }
  for (const name of ['server.js', 'safe-remove.js', 'problem-schema.js', 'ai-match.js', 'links.json', 'problem-catalog.json', 'scripts-manifest.json', 'package.json', 'start.bat', 'README.md']) {
    fs.copyFileSync(path.join(project, name), path.join(destination, name));
  }
  const tools = path.join(destination, 'tools');
  fs.mkdirSync(tools);
  for (const entry of fs.readdirSync(path.join(project, 'tools'), { withFileTypes:true })) {
    if (entry.isFile() && /\.(js|mjs|ps1)$/.test(entry.name)) {
      fs.copyFileSync(path.join(project, 'tools', entry.name), path.join(tools, entry.name));
    }
  }
  const casesDir = path.join(project, 'tools', 'template-cases');
  if (fs.existsSync(casesDir)) copyTree(casesDir, path.join(tools, 'template-cases'), false);
}

function stopChild(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    const result = spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'],
      { windowsHide:true, stdio:'ignore', timeout:5000 });
    if (result.status === 0) return;
  }
  child.kill();
}

function removeWorkspace(workspace, tempRoot) {
  if (!fs.existsSync(workspace)) return;
  const resolved = fs.realpathSync(workspace);
  if (resolved !== workspace || path.dirname(resolved) !== tempRoot || !path.basename(resolved).startsWith(prefix)) {
    throw new Error('无法确认隔离目录归属 ' + workspace);
  }
  safeRemove.removeTree(resolved);
}

function startJudge(copy, env) {
  const child = fork(path.join(copy, 'tools', 'selfcheck-session.mjs'), ['--judge'], {
    cwd:copy, env:{ ...env, OJ_PORT:'0' }, stdio:['ignore', 'pipe', 'pipe', 'ipc'], windowsHide:true
  });
  let output = '';
  const keepTail = chunk => { output = (output + chunk).slice(-4000); };
  child.stdout.on('data', keepTail);
  child.stderr.on('data', keepTail);
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('隔离判题服务启动超时 ' + output.trim())), 10000);
    function finish(error, port) {
      clearTimeout(timer);
      child.removeListener('message', onMessage);
      child.removeListener('close', onClose);
      if (error) reject(error); else resolve(port);
    }
    function onMessage(message) {
      if (message?.type === 'oj-ready' && Number.isInteger(message.port) && message.port > 0 && message.port <= 65535) {
        finish(null, message.port);
      }
    }
    function onClose(code) {
      finish(new Error('隔离判题服务启动失败 (' + code + ') ' + output.trim()));
    }
    child.on('message', onMessage);
    child.once('close', onClose);
    child.once('error', finish);
  });
  return { child, ready };
}

function track(children, child) {
  const done = new Promise(resolve => child.once('close', (code, signal) => resolve({code, signal})));
  children.push({child, done});
  return done;
}

export function runBrowserSuite() {
  return run(null, []);
}

async function run(pwsh, flags) {
  const onlyBrowser = !pwsh;
  const tempRoot = fs.realpathSync(os.tmpdir());
  const workspace = fs.mkdtempSync(path.join(tempRoot, prefix));
  const copy = path.join(workspace, 'project');
  const scratch = path.join(workspace, 'tmp');
  const children = [];
  let interrupted = 0;

  function interrupt(code) {
    interrupted = code;
    for (const {child} of children.slice().reverse()) stopChild(child);
  }
  const onInt = () => interrupt(130), onTerm = () => interrupt(143);
  process.once('SIGINT', onInt);
  process.once('SIGTERM', onTerm);
  let status = 1;
  try {
    console.log('自检副本 ' + copy);
    copyProject(copy);
    fs.mkdirSync(scratch);
    const env = {
      ...process.env,
      TEMP:scratch, TMP:scratch, TMPDIR:scratch,
      OJ_HOST:'127.0.0.1', OJ_NO_BROWSER:'1'
    };
    if (!onlyBrowser) delete env.VUI_EXPECT;
    const judge = startJudge(copy, env);
    track(children, judge.child);
    const port = await judge.ready;
    const base = 'http://127.0.0.1:' + port;
    console.log('自检地址 ' + base);
    let noGpp = null;
    if (!onlyBrowser && !flags.includes('-Quick')) {
      const noGppTemp = path.join(scratch, 'no-gpp');
      fs.mkdirSync(noGppTemp);
      // 直接用当前 Node 启动。空 PATH 的查找范围限定在隔离目录。
      // OJ_DISABLE_GXX_DISCOVERY：关掉「自动在 MSYS2/MinGW 常见目录里找 g++」的兜底，
      // 否则装了 MSYS2 的机器上即使 PATH 清空也会找到编译器，探针就测不到「缺编译器」的提示。
      const secondary = startJudge(copy, { ...env, PATH:noGppTemp, TEMP:noGppTemp, TMP:noGppTemp, TMPDIR:noGppTemp, OJ_DISABLE_GXX_DISCOVERY:'1' });
      track(children, secondary.child);
      noGpp = 'http://127.0.0.1:' + await secondary.ready;
      console.log('缺编译器探针地址 ' + noGpp);
    }
    if (interrupted) return interrupted;
    const context = path.join(workspace, 'run.json');
    fs.writeFileSync(context, JSON.stringify({ project:copy, scratch, base, judgePid:judge.child.pid, noGpp }));
    const args = onlyBrowser ? [path.join(copy, 'tools', 'verify-ui.mjs')] :
      ['-NoLogo', '-NoProfile', '-File', path.join(copy, 'tools', 'selfcheck.ps1'), '-ContextFile', context, ...flags];
    const suite = spawn(onlyBrowser ? process.execPath : pwsh, args, {
      cwd:copy,
      env:{ ...env, OJ_PORT:String(port), OJ_URL:base },
      stdio:['ignore', 'inherit', 'inherit'],
      windowsHide:true
    });
    suite.on('error', error => console.error('无法启动自检脚本 ' + error.message));
    const result = await track(children, suite);
    status = result.code ?? (result.signal ? 130 : 1);
  } catch (error) {
    if (!interrupted) console.error('自检失败 ' + error.message);
  } finally {
    process.removeListener('SIGINT', onInt);
    process.removeListener('SIGTERM', onTerm);
    const owned = children.slice().reverse();
    for (const {child} of owned) stopChild(child);
    await Promise.all(owned.map(({done}) => done));
    try {
      removeWorkspace(workspace, tempRoot);
      console.log('自检副本已清理');
    } catch (error) {
      console.error('隔离目录清理失败 ' + error.message);
      status = 1;
    }
  }
  return interrupted || status;
}

const [mode, ...args] = process.argv.slice(2);
const main = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (main && mode === '--judge' && process.connected) {
  process.once('disconnect', () => process.exit(0));
  await import('../server.js');
} else if (main) {
  const [pwsh, ...flags] = args;
  if (mode !== '--pwsh' || !pwsh || flags.some(flag => !['-Quick', '-WithUI', '-WithMutation'].includes(flag))) {
    console.error('请从 tools/selfcheck.ps1 或 tools/selfcheck.ps1 -Quick 启动自检');
    process.exitCode = 1;
  } else {
    process.exitCode = await run(pwsh, flags);
  }
}
