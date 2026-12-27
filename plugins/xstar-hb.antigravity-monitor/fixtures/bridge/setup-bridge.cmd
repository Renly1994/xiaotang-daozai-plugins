@echo off
chcp 65001 >nul
node "%~dp0bridge.js" --setup
echo.
pause
