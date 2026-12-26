@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "GAME_URL=http://127.0.0.1:5188/?practice=s15"
node -e "fetch(process.env.GAME_URL,{signal:AbortSignal.timeout(1500)}).then(r=>r.text()).then(t=>process.exit(t.includes('<title>Drift King</title>')?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  start "" "%GAME_URL%"
  exit /b 0
)
if not exist "node_modules\vite\bin\vite.js" (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
call npm.cmd run dev -- --host 127.0.0.1 --port 5188 --open "/?practice=s15"
if errorlevel 1 pause
