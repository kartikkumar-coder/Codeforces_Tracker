# Start FastAPI Backend with Auto-Restart
Set-Location C:\Users\KIIT\cf-tracker
& .\venv\Scripts\Activate.ps1
python backend_manager.py start
Write-Host "Backend started. Use 'python backend_manager.py status' to check."
Write-Host "Use 'python backend_manager.py logs' to see logs."
Read-Host "Press Enter to exit"