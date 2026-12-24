@echo off
chcp 65001 >nul
cd /d "%~dp0"
dotnet build "DaozaiScreenTime.csproj" -c Release
if errorlevel 1 (
  echo 编译失败，请确认已安装 .NET 11 SDK。
  pause
  exit /b 1
)
if exist "collector-dist" rd /s /q "collector-dist"
mkdir "collector-dist"
for %%F in (DaozaiScreenTime.exe DaozaiScreenTime.dll DaozaiScreenTime.deps.json DaozaiScreenTime.runtimeconfig.json) do copy /Y "bin\Release\net11.0\%%F" "collector-dist\" >nul
echo.
echo 编译完成：collector-dist\DaozaiScreenTime.exe，双击「启动采集器.cmd」即可运行。
pause