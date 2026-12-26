# 参与与本地开发

感谢愿意改进华师机考工作台！项目坚持**本地优先、零运行时 npm 依赖**：学习数据留在用户电脑，页面和所有学习模块都用原生 HTML / CSS / JavaScript 实现。

## 环境

- Windows 10/11（本项目主要面向 Windows；源码启动也可在装有 Node 的系统上运行）
- Node.js 20+（本机与 CI 使用 Node 24；`desktop/build.mjs` 的 Node SEA 资源注入需要 Node 24）
- 判题 / 完整自检需要 g++（MSYS2 的 MinGW-w64 UCRT64 或 MINGW64，或设置 `OJ_GXX`）；仅改 UI / 学习逻辑可跳过判题
- 真实 UI 回归需要本机 Chrome（Playwright 使用已有 Chrome，无需额外下载浏览器）
- 构建便携 EXE 需要 Windows 自带的 .NET Framework 4 `csc.exe`

## 本地运行

```powershell
cd oj
node server.js            # http://127.0.0.1:8207/
# 或者双击 start.bat / 启动工作台.bat
```

## 提交前建议跑

```powershell
cd oj
node tools/verify-workbench.mjs
node tools/verify-journal.mjs
node tools/verify-review.mjs
node tools/verify-report.mjs
node tools/verify-update.mjs
node tools/verify-coach.mjs
node tools/verify-archive.mjs
node tools/verify-testcases.mjs
node tools/verify-selfupdate.mjs
node tools/verify-focus.mjs
node tools/verify-skills.mjs
node tools/verify-acwing.mjs
node --test --test-reporter=spec tools/verify-browser-modules.mjs
```

完整校验：

```powershell
# PowerShell 7
pwsh -NoProfile -File tools/selfcheck.ps1 -Quick   # 模块、数据、判题冒烟等（不需要 Chrome）
pwsh -NoProfile -File tools/selfcheck.ps1           # 全量（含独立实现交叉验证）
node tools/verify-ui.mjs                            # 154 项真实 Chrome 回归（需要 Chrome 与 g++）
```

说明：

- 测试会优先使用隔离临时目录或项目副本，不修改你的真实学习数据。
- `verify-archive.mjs` 会 fork 一个使用独立 `OJ_DATA_DIR` 的临时服务来验证导入/导出；不会碰真实 `submissions/`。
- `verify-ui.mjs` 使用无头 Chrome；如果本机 Chrome 路径特殊，可按脚本顶部说明调整环境变量。
- `.local-backup/` 是本地草稿、日志与截图目录，不提交、不发布。

## 新增功能时的约定

1. **纯逻辑放 `public/js/*.js` UMD 模块**（`if (typeof module === 'object') module.exports = api; else globalThis.OJXxx = api;`），便于在 Node 里单测，页面接线留在 `index.html`。
2. **不改写旧数据**：`localStorage` 结构变更要保留旧字段/旧值兼容并写迁移（参考 `review.js` 的 `sanitizeTemplateDrills` 和 `study-backup.js` 的导入校验）。
3. **所有动态文本必须转义**：页面重渲染处用 `esc()` / `escHtml()`，不要拼未转义的用户输入或题面字段。
4. **新增脚本记得加入** `server.js` 的 `publicScripts` 白名单、`index.html` 的 `<script>` 与 `tools/selfcheck.ps1` 的校验。
5. **更新 `README.md`** 的功能、测试数量与使用说明；版本号同时改 `package.json`、`desktop/package.json`、`APP_VERSION` 与测试断言。
6. 涉及 `submissions/` 或文件写操作时要在独立目录测试；不要提交个人 `submissions/`、`.local-backup/`、构建产物或任何 API Key。

## 构建便携 EXE

```powershell
cd desktop
npm install        # 只安装构建期依赖 postject（小包；不是运行时依赖）
npm run build      # 需 Node 24 + csc.exe；产物在 desktop/dist/
```

构建会把 `public / problems / server.js / problem-schema.js / links.json / package.json / README / LICENSE` 打入 Node SEA 引擎，再用 C# 启动器压缩嵌入为单文件 EXE。`dist/`、`work/`、`node_modules/` 均被 `.gitignore` 排除。发布时上传 `desktop/dist/*.exe`、校验和与 `git archive` 源码 zip。

## CI

`.github/workflows/ci.yml` 在 `windows-latest` 上运行无 g++ 依赖的模块与接口测试，并实际构建 EXE 作为工件。依赖 Chrome / g++ 的 154 项 UI 回归与全量自检仍在本地/发版前运行。
