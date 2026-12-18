@echo off
rem Double-click to start the PC network log. Optional CDN host: netwatch.cmd p8.example-cdn.net
chcp 65001 >nul
if "%~1"=="" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0netwatch.ps1"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0netwatch.ps1" -CdnHost %1
)
pause
