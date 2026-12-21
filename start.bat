@echo off
setlocal
cd /d "%~dp0"
if not defined OJ_PORT set "OJ_PORT=8207"
if "%OJ_PORT%"=="0" set "OJ_PORT=8207"
set "OJ_START_URL=http://127.0.0.1:%OJ_PORT%/#home"

rem OJ_NO_BROWSER=1 时只起服务、不开浏览器（自检/自动化用）
where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 没有找到 node 命令：请先安装 Node.js 并勾选 "Add to PATH"，然后重新双击本文件。
  echo 下载地址：https://nodejs.org/
  if not defined OJ_NO_BROWSER pause
  exit /b 1
)

node "tools\probe-instance.js"
if errorlevel 3 goto check_failed
if errorlevel 2 goto port_busy
if not errorlevel 1 (
  echo 本项目 OJ 已经在运行了，直接打开浏览器。%OJ_START_URL%
  if not defined OJ_NO_BROWSER start "" "%OJ_START_URL%"
  exit /b 0
)

echo 正在启动本地判题服务...
start "OJ 判题服务（关掉这个窗口即停止）" /min cmd /c "node server.js"

rem 再核对地址上的项目身份，通过后才打开浏览器。
node "tools\probe-instance.js" --wait
if errorlevel 3 goto check_failed
if errorlevel 2 goto port_busy
if errorlevel 1 (
  echo.
  echo [错误] 本项目服务在 20 秒内没有就绪。请查看判题服务窗口里的报错。
  if not defined OJ_NO_BROWSER pause
  exit /b 1
)

echo.
echo √ 本项目服务已就绪：%OJ_START_URL%
echo   服务运行在另一个（最小化的）窗口里，关掉它即停止服务。
if not defined OJ_NO_BROWSER start "" "%OJ_START_URL%"
exit /b 0

:port_busy
echo [错误] 端口 %OJ_PORT% 已由其他项目或服务占用。请换一个端口。如果运行的是旧版 OJ，请先关闭原来的窗口。
if not defined OJ_NO_BROWSER pause
exit /b 1

:check_failed
echo [错误] 无法检查本地服务。请确认 OJ_PORT 是有效端口，Node.js 可正常运行。
if not defined OJ_NO_BROWSER pause
exit /b 1
