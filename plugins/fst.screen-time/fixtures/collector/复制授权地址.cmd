@echo off
chcp 65001 >nul
setlocal
set "FILE=%LOCALAPPDATA%\DaozaiScreenTime\授权地址.txt"
if not exist "%FILE%" (
  echo 未找到授权地址文件，请先启动一次采集器再运行本脚本。
  pause
  exit /b 1
)
powershell -NoProfile -Command "Set-Clipboard -Value ([IO.File]::ReadAllText((Join-Path $env:LOCALAPPDATA 'DaozaiScreenTime\授权地址.txt'), [Text.Encoding]::UTF8))"
if errorlevel 1 (
  echo 复制失败，请手动打开：%LOCALAPPDATA%\DaozaiScreenTime\授权地址.txt
  pause
  exit /b 1
)
type "%FILE%"
echo.
echo 已复制全部授权地址到剪贴板：数据源地址填到岛仔插件「授权数据源」，归类页地址填到插件设置「应用归类页地址」。
pause
exit /b 0