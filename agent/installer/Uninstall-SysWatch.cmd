@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Uninstall-SysWatch.ps1"
if errorlevel 1 (
  echo.
  echo SysWatch uninstall did not complete.
  pause
  exit /b 1
)
echo.
pause
