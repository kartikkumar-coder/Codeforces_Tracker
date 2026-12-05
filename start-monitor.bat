@echo off
cd /d C:\Users\KIIT\cf-tracker
call venv\Scripts\activate.bat
echo Starting backend monitor (auto-restart on crash)...
echo Press Ctrl+C to stop monitor
python backend_manager.py monitor
pause