@echo off
powershell.exe -NoProfile -File "%~dp0Start-OpenChat.ps1" %*
if errorlevel 1 pause
