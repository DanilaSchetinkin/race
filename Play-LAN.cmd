@echo off
cd /d "%~dp0" || exit /b 1
if not exist "node_modules\vite\bin\vite.js" (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 exit /b 1
)
call npm.cmd run dev -- --host --open
if errorlevel 1 pause
