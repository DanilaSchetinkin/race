@echo off
cd /d "%~dp0" || exit /b 1
if not exist "node_modules\vite\bin\vite.js" (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 exit /b 1
)
call npm.cmd run dev -- --host 127.0.0.1 --open
if errorlevel 1 pause
