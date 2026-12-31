# 个人版（60 天复试计划）构建

此目录保存个人版桌面端所需的全部源文件，随仓库一起版本化，可从干净克隆重建：

- `华师复试60天学习计划.html`：原始个人计划页面（构建时作为同源 iframe 原样内嵌，并校验 SHA256）
- `build.mjs`：在 `personal/stage/` 组装源码副本，生成个人计划外壳与增强脚本，再调用 `desktop/build.mjs` 生成单文件 EXE
- `personal-plan-shell.js` / `personal-plan-enhancements.js` / `personal-plan-journal-patch.js` / `shell.css`：个人计划外壳、执行台、复习槽位、补做队列与报告补丁
- `verify-personal.mjs`：构建后对个人版 EXE 做真实浏览器验证
- `verify-installed.mjs`：验证已安装版（本机 `%LOCALAPPDATA%` 下的工作台）并核对启动器哈希
- `extract-plan.mjs`：解析并校验原始计划 HTML

## 构建

```powershell
# 首次构建前安装桌面打包依赖 postject
npm ci --prefix desktop --no-audit --no-fund
node personal/build.mjs
node personal/verify-personal.mjs
```

产物在 `personal/out/`（构建目录 `personal/stage/` 可在成功后清理，均已被 `.gitignore` 忽略）。

## 与通用版的关系

- 通用便携 EXE 由 `node desktop/build.mjs` 直接构建，不包含个人计划页面。
- 个人版构建只修改 `personal/stage/` 中的副本，不改写仓库源码；`scripts-manifest.json` 在暂存副本中追加 `personal-plan.js` 与 `personal-plan-enhancements.js`。
- 个人版预发布仍使用 `prerelease=true`，不会改变通用版的 `/releases/latest` 自动更新通道。
