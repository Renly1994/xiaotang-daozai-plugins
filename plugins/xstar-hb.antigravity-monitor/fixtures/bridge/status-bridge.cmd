@echo off
chcp 65001 >nul
node "%~dp0bridge.js" --status
echo.
pause
