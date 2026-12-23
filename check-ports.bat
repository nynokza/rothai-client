@echo off
title RO Port Check
echo ============================================
echo  RO Port Check
echo ============================================
for %%P in (8095 8096 3310 3306 6900 6121 5121) do (
  echo.
  echo --- TCP port %%P ---
  netstat -ano | findstr /R /C:":%%P .*LISTENING"
)
echo.
echo --- Docker containers mapping 3306 ---
docker ps --format "{{.Names}} | {{.Ports}}" 2>nul | findstr 3306
echo.
echo NOTE: RO MariaDB now runs on port 3310 (Laragon MariaDB status above).
echo       Docker containers may still use 3306 - that is fine now, RO no longer uses 3306.
echo       rAthena configs (conf\inter_athena.conf) and FluxCP (servers.php) use 3310.
pause
