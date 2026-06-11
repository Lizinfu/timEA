@echo off
setlocal

cd /d "%~dp0"

echo [timEa launcher] Starting development mode...
echo.

where npm >nul 2>nul
if errorlevel 1 (
  echo [Error] npm not found. Please install Node.js and ensure npm is in PATH.
  pause
  exit /b 1
)

call npm run dev

echo.
echo [timEa launcher] Process exited.
pause
