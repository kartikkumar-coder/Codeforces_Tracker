@echo off
cd /d C:\Users\KIIT\cf-tracker
call venv\Scripts\activate.bat
python backend_manager.py start
echo Backend started. Use 'python backend_manager.py status' to check.
echo Use 'python backend_manager.py logs' to see logs.
pause