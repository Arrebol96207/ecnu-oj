@echo off
setlocal
cd /d "%~dp0"
if not defined OJ_PORT set "OJ_PORT=8207"
set "OJ_NO_BROWSER=1"
call "%~dp0start.bat"
if errorlevel 1 exit /b 1
if defined OJ_NO_APP exit /b 0
set "OJ_APP_URL=http://127.0.0.1:%OJ_PORT%/#home"
set "EDGE1=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
set "EDGE2=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
set "CHROME1=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
set "CHROME2=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if exist "%EDGE1%" (start "" "%EDGE1%" --app="%OJ_APP_URL%" --window-size=1440,960 & exit /b 0)
if exist "%EDGE2%" (start "" "%EDGE2%" --app="%OJ_APP_URL%" --window-size=1440,960 & exit /b 0)
if exist "%CHROME1%" (start "" "%CHROME1%" --app="%OJ_APP_URL%" --window-size=1440,960 & exit /b 0)
if exist "%CHROME2%" (start "" "%CHROME2%" --app="%OJ_APP_URL%" --window-size=1440,960 & exit /b 0)
start "" "%OJ_APP_URL%"
exit /b 0
