@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Please install Node.js 22 or newer.
  pause
  exit /b 1
)
echo Starting RevisFamille local server...
echo Browser will open automatically at http://127.0.0.1:4173
echo Keep this window open while studying. Close it to stop.
node server.mjs
pause
