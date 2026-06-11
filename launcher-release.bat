@echo off
setlocal

cd /d "%~dp0"

set "APP_EXE="

rem 1) 优先尝试当前源码目录中的本地解包产物（更贴合开发/验收场景）
if exist "%~dp0dist\win-unpacked\timea.exe" (
  set "APP_EXE=%~dp0dist\win-unpacked\timea.exe"
)

rem 2) 其次回退到 NSIS 默认安装目录
if not defined APP_EXE if exist "%LOCALAPPDATA%\Programs\timea\timea.exe" (
  set "APP_EXE=%LOCALAPPDATA%\Programs\timea\timea.exe"
)

if not defined APP_EXE (
  echo [timEa launcher] Cannot find release executable.
  echo Tried:
  echo   1) %~dp0dist\win-unpacked\timea.exe
  echo   2) %LOCALAPPDATA%\Programs\timea\timea.exe
  echo.
  echo Please install the app ^(build:win^) or generate unpacked build ^(build:unpack^).
  echo.
  echo Quick fix:
  echo   - If you are in source project mode, run: npm run build:unpack
  echo   - Then retry [3] Release^(Visible^) in launcher.bat
  echo.
  if not exist "%~dp0dist\win-unpacked\timea.exe" (
    echo Tip: current project has no dist\win-unpacked\timea.exe yet.
  )
  pause
  exit /b 1
)

echo [timEa launcher] Starting release app:
echo %APP_EXE%
echo.

start "timEa" "%APP_EXE%"
