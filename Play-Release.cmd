@echo off
cd /d "%~dp0" || exit /b 1
if not exist "node_modules\vite\bin\vite.js" (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 exit /b 1
)
echo Building Drift King from the current source...
call npm.cmd run build
if errorlevel 1 (
  pause
  exit /b 1
)
echo Drift King V7 - production build, LAN enabled.
echo Connect the phone to the same Wi-Fi and open the Network address below.
call npm.cmd run preview -- --host 0.0.0.0 --port 5173 --strictPort --open http://127.0.0.1:5173/
if errorlevel 1 pause
