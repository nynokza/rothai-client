@echo off
chcp 65001 >nul
title RO Web Game - START
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0game-ctl.ps1" start
echo.
pause
