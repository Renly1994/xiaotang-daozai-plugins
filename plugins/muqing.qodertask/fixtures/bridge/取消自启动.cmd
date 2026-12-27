@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0autostart.ps1" uninstall
set "RC=%ERRORLEVEL%"
pause
exit /b %RC%
