@echo off
chcp 65001 >nul
node "%~dp0bridge.js" --start %*
echo.
pause
