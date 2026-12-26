// 发布前核对标签与所有运行时版本来源；由 release.yml 在 tag push 时调用。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = String(process.argv[2] || process.env.RELEASE_TAG || '').trim();
if (!/^v\d+\.\d+\.\d+$/.test(tag)) {
  console.error('发布标签无效，需要 vX.Y.Z 格式：' + (tag || '(空)'));
  process.exit(1);
}
const version = tag.slice(1);
const read = rel => fs.readFileSync(path.join(repo, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));
const desktop = JSON.parse(read('desktop/package.json'));
const lock = JSON.parse(read('desktop/package-lock.json'));
const html = read('public/index.html');
const appVersion = (html.match(/const APP_VERSION = '([^']+)'/) || [])[1];
const checks = [
  ['package.json version', pkg.version],
  ['desktop/package.json version', desktop.version],
  ['desktop/package-lock.json version', lock.version],
  ['desktop/package-lock.json root package version', lock.packages?.['']?.version],
  ['public/index.html APP_VERSION', appVersion]
];
const mismatches = checks.filter(([, actual]) => actual !== version);
if (mismatches.length) {
  console.error('标签 ' + tag + ' 与以下版本来源不一致：');
  for (const [name, actual] of mismatches) console.error('  · ' + name + ' = ' + (actual ?? '(缺失)') + '，应为 ' + version);
  process.exit(1);
}
console.log('发布版本一致：' + tag + '（package / desktop / lock / 页面）');
