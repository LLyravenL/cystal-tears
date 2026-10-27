@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 22 LTS, then run this file again.
  pause
  exit /b 1
)
if not exist .env (
  copy .env.example .env >nul
  echo Set SITE_PASSWORD in the .env file to your shared site password.
  echo Save the file and close Notepad to continue.
  start /wait notepad .env
)
if not exist node_modules (
  call npm ci
  if errorlevel 1 (
    echo Dependency installation failed. Please copy the error shown above.
    pause
    exit /b 1
  )
)
echo Open http://localhost:5173 after the server says ready.
echo Keep this window open. Press Ctrl+C to stop the app.
call npm run dev
pause
