@echo off
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0bridge.ps1" -Mode DisableStartup
echo.
pause
