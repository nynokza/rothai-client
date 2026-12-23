@echo off
setlocal EnableDelayedExpansion
rem Start WebSocket gateway. If already running, do nothing.
rem If the port is taken by another app, try the next port automatically.
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

if exist "%ROOT%\..\tools\nodejs\node.exe" (
  set "NODE=%ROOT%\..\tools\nodejs\node.exe"
) else (
  set "NODE=node"
)
set "PORT=%~1"
if "%PORT%"=="" set "PORT=8096"
rem Optional: [port] [target host] [bind host]
rem   start-gateway.bat 8096 127.0.0.1           (local Emulator)
rem   start-gateway.bat 8096 43.254.133.235 0.0.0.0  (public)
set "TARGET_HOST=%~2"
if not "%TARGET_HOST%"=="" set "RO_TARGET_HOST=%TARGET_HOST%"
set "BIND_HOST=%~3"
if not "%BIND_HOST%"=="" set "RO_GATEWAY_BIND=%BIND_HOST%"

:checkport
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul
if errorlevel 1 goto start

rem Port is in use: is it our gateway? (check /health)
powershell -NoProfile -Command "try { $r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:%PORT%/health'; $j=$r.Content | ConvertFrom-Json; if($j.service -eq 'ro-ws-gateway'){ exit 0 } else { exit 2 } } catch { exit 2 }"
if "%errorlevel%"=="0" (
  echo Gateway is already running on port %PORT%.
  echo Open POC with: http://127.0.0.1:8095/?gw=%PORT%
  pause
  exit /b 0
)

set /a PORT+=1
if %PORT% GTR 8110 (
  echo [ERROR] No free port found between 8096 and 8110.
  pause
  exit /b 1
)
goto checkport

:start
set "GATEWAY_PORT=%PORT%"
echo Starting WebSocket gateway on port %PORT% ...
if defined RO_TARGET_HOST (
  echo Target game server host: %RO_TARGET_HOST%
) else (
  echo Target game server host: 43.254.133.235 ^(default^)
  echo Use "start-gateway.bat 8096 127.0.0.1" to bridge to the local Emulator instead.
)
if defined RO_GATEWAY_BIND (
  echo Listen address: %RO_GATEWAY_BIND%
) else (
  echo Listen address: 127.0.0.1 ^(local only; set 3rd arg 0.0.0.0 for public^)
)
if not "%PORT%"=="8096" (
  echo [NOTE] Port 8096 was busy - using %PORT% instead.
  echo [NOTE] Open POC with: http://127.0.0.1:8095/?gw=%PORT%
)
cd /d "%ROOT%"
"%NODE%" server.js
pause
