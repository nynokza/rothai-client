@echo off
chcp 65001 >nul
title RO Web Game - STATUS
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0game-ctl.ps1" status
echo.
pause
