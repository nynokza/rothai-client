@echo off
chcp 65001 >nul
title RO Web Game - RESTART
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0game-ctl.ps1" restart
echo.
pause
