@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-SysWatch.ps1"
if errorlevel 1 (
  echo.
  echo SysWatch installation did not complete.
  pause
  exit /b 1
)
echo.
echo You may close this window.
pause
