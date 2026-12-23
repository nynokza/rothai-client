@echo off
rem Wrapper so the script works even when PowerShell execution policy blocks .ps1 files.
rem Usage: upload-to-main.bat -Source D:\RO-deploy\web -Destination \\MAIN-PC\ro-deploy\web [-Mirror]
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0upload-to-main.ps1" %*
exit /b %errorlevel%
