@echo off
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "%~dp0scripts\windows\start-spatial-window-host.ps1"
exit /b %errorlevel%
