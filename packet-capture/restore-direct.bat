@echo off
setlocal
title Restore RO configs to direct mode (bypass capture proxy)
set "BK=%~dp0backup"
set "EMU=D:\GAME\RO\Ragnarok-Portable\Ragnarok\Emulator\conf"
set "RAT=D:\GAME\RO\Ragnarok-Portable\rathena-master\conf"
echo Restoring configs from backup (removes capture proxy bindings 127.0.0.2)...
copy /Y "%BK%\Emulator\conf\login_athena.conf" "%EMU%\login_athena.conf" >nul
copy /Y "%BK%\Emulator\conf\char_athena.conf" "%EMU%\char_athena.conf" >nul
copy /Y "%BK%\Emulator\conf\map_athena.conf" "%EMU%\map_athena.conf" >nul
copy /Y "%BK%\rathena-master\conf\login_athena.conf" "%RAT%\login_athena.conf" >nul
copy /Y "%BK%\rathena-master\conf\char_athena.conf" "%RAT%\char_athena.conf" >nul
copy /Y "%BK%\rathena-master\conf\map_athena.conf" "%RAT%\map_athena.conf" >nul
echo Done. Close packet-capture proxy, then start Emulator normally.
echo NOTE: DB port 3310 settings are in inter_athena.conf and were NOT changed by this restore.
pause
