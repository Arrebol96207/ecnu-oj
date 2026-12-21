// start.bat 的本机实例检查，两次使用同一身份规则。
// 0 匹配，1 尚未监听，2 端口上的服务不匹配，3 配置或检查失败。
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

async function probe(url, projectId) {
  try {
    const response = await fetch(url, { redirect:'manual', signal:AbortSignal.timeout(2000) });
    if (!response.ok) {
      await response.body?.cancel();
      return 2;
    }
    const identity = await response.json();
    return identity?.app === 'ecnu-oj' && identity.project_id === projectId &&
      Number.isSafeInteger(identity.pid) && identity.pid > 0 ? 0 : 2;
  } catch (error) {
    return error.cause?.code === 'ECONNREFUSED' ? 1 : 2;
  }
}

async function main() {
  const configured = process.env.OJ_PORT || '8207';
  const port = Number(configured);
  if (!/^\d+$/.test(configured) || port < 1 || port > 65535) return 3;
  const root = fs.realpathSync(path.join(__dirname, '..'));
  const projectId = createHash('sha256').update(root).digest('hex');
  const url = 'http://127.0.0.1:' + port + '/api/instance';
  const wait = process.argv[2] === '--wait';
  const deadline = performance.now() + 20000;
  do {
    const status = await probe(url, projectId);
    if (status !== 1 || !wait) return status;
    await delay(250);
  } while (performance.now() < deadline);
  return 1;
}
main().then(status => { process.exitCode = status; }, () => { process.exitCode = 3; });
