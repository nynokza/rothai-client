@echo off
cd /d "%~dp0"
if exist "D:\GAME\RO\tools\nodejs\node.exe" (
  set "NODE=D:\GAME\RO\tools\nodejs\node.exe"
) else (
  set "NODE=node"
)
echo Starting RO packet capture proxy...
echo   client -> 127.0.0.1:6900/6121/5121 -> rAthena backend 127.0.0.2:6900/6121/5121
echo   logs: %~dp0logs\
echo.
echo IMPORTANT: close old Emulator servers first, then start Emulator after this window is open.
echo.
"%NODE%" proxy.js
pause
