@echo off
set "ROOT=%~dp0.."
if not exist "%ROOT%\main.js" set "ROOT=%~dp0..\.."
cd /d "%ROOT%"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Please install Node.js 18 or newer first.
  pause
  exit /b 1
)
echo Starting Qoder read-only bridge on http://127.0.0.1:17864/qoder
echo Data folder: %USERPROFILE%\.qoder-cn
echo Press Ctrl+C to stop.
node main.js --bridge %*
pause
