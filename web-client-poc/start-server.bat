@echo off
setlocal EnableDelayedExpansion
rem Start POC web server. If this POC is already running, just open the browser.
rem If the port is taken by something else, automatically try the next port.
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

rem Resolve PHP (prefer local Ragnarok Server PHP, then Laragon-style path, then PATH)
set "PHP=%ROOT%\..\Ragnarok\Server\bin\php\PHP-8.4.18\php.exe"
if not exist "%PHP%" set "PHP=D:\GAME\RO\Ragnarok-Portable\Ragnarok\Server\bin\php\PHP-8.4.18\php.exe"
if not exist "%PHP%" set "PHP=php"

set "PORT=8095"
set "GW="

if exist "%ROOT%\..\ws-gateway\port.txt" (
  set /p GW=<"%ROOT%\..\ws-gateway\port.txt"
)

:checkport
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul
if errorlevel 1 goto start

rem Port is in use: is it our POC server?
powershell -NoProfile -Command "try { $r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:%PORT%/index.html'; if($r.Content -match 'RO Web Client POC'){ exit 0 } else { exit 2 } } catch { exit 2 }"
if "%errorlevel%"=="0" (
  echo POC server is already running on port %PORT%.
  goto open
)

set /a PORT+=1
if %PORT% GTR 8110 (
  echo [ERROR] No free port found between 8095 and 8110.
  pause
  exit /b 1
)
goto checkport

:start
echo Opening http://0.0.0.0:%PORT%/ (local: http://127.0.0.1:%PORT%/) ...
if defined GW (
  start "" "http://127.0.0.1:%PORT%/?gw=%GW%"
) else (
  start "" "http://127.0.0.1:%PORT%/"
)
"%PHP%" -S 0.0.0.0:%PORT% -t "%ROOT%"
exit /b 0

:open
if defined GW (
  start "" "http://127.0.0.1:%PORT%/?gw=%GW%"
) else (
  start "" "http://127.0.0.1:%PORT%/"
)
pause
exit /b 0

