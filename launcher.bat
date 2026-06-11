@echo off
setlocal

cd /d "%~dp0"

:menu
cls
echo ======================================
echo timEa Launcher (Unified Entry)
echo ======================================
echo [1] Dev    (Visible)   - launcher-dev.bat
echo [2] Dev    (Silent)    - launcher-dev.vbs
echo [3] Release(Visible)   - launcher-release.bat
echo [4] Release(Silent)    - launcher-release.vbs
echo [0] Exit
echo.
set /p CHOICE=Select an option: 

if "%CHOICE%"=="1" goto dev_visible
if "%CHOICE%"=="2" goto dev_silent
if "%CHOICE%"=="3" goto release_visible
if "%CHOICE%"=="4" goto release_silent
if "%CHOICE%"=="0" goto end

echo Invalid option.
timeout /t 1 >nul
goto menu

:dev_visible
if not exist "%~dp0launcher-dev.bat" (
  echo launcher-dev.bat not found.
  pause
  goto menu
)
call "%~dp0launcher-dev.bat"
goto menu

:dev_silent
if not exist "%~dp0launcher-dev.vbs" (
  echo launcher-dev.vbs not found.
  pause
  goto menu
)
start "" wscript "%~dp0launcher-dev.vbs"
echo Started dev silent launcher.
pause
goto menu

:release_visible
if not exist "%~dp0launcher-release.bat" (
  echo launcher-release.bat not found.
  pause
  goto menu
)
call "%~dp0launcher-release.bat"
pause
goto menu

:release_silent
if not exist "%~dp0launcher-release.vbs" (
  echo launcher-release.vbs not found.
  pause
  goto menu
)
start "" wscript "%~dp0launcher-release.vbs"
echo Started release silent launcher.
pause
goto menu

:end
exit /b 0
