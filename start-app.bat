@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found on your PATH.
  echo Install Node.js 20 or newer from https://nodejs.org/ and reopen this launcher.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found on your PATH.
  echo Install Node.js (it ships with npm) from https://nodejs.org/ and reopen this launcher.
  pause
  exit /b 1
)

if not exist "venv\Scripts\python.exe" (
  echo [ERROR] Backend Python environment not found: "%CD%\venv\Scripts\python.exe"
  echo The backend cannot start without it. Create it from this folder with:
  echo   python -m venv venv
  echo   venv\Scripts\python -m pip install -r backend\requirements.txt
  pause
  exit /b 1
)

echo Starting Codeforces Tracker (frontend and backend)...
echo Close this window or press Ctrl+C to stop both.
npm run dev -- --open
if errorlevel 1 (
  echo.
  echo [ERROR] The dev server exited with an error. Review the output above.
  pause
)
