@echo off
setlocal
cd /d "%~dp0"
title EmbodiedSplat Platform Launcher
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-local.ps1" %*
if errorlevel 1 (
    echo.
    echo [EmbodiedSplat] Launcher exited with error code %errorlevel%.
    pause
)
endlocal
