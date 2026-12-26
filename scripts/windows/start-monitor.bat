@echo off
setlocal
cd /d "%~dp0..\.."
if not exist "venv\Scripts\python.exe" (
  echo [ERROR] The local Python environment is missing. See the README setup guide.
  pause
  exit /b 1
)
echo Starting backend monitor. Press Ctrl+C to stop.
"venv\Scripts\python.exe" backend_manager.py monitor
set "exitCode=%errorlevel%"
if not "%exitCode%"=="0" pause
exit /b %exitCode%
