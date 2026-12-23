@echo off
rem Wrapper so the script works even when PowerShell execution policy blocks .ps1 files.
rem Usage: pull-from-main.bat -Kind web -Source \\MAIN-PC\ro-deploy\web [-DryRun] [-Force] [-IncludeAssets]
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0pull-from-main.ps1" %*
exit /b %errorlevel%
