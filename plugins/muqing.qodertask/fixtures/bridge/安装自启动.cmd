@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0autostart.ps1" install
set "RC=%ERRORLEVEL%"
pause
exit /b %RC%
