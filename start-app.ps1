# Start the whole app (frontend + backend) with one command.
# The Vite plugin owns the backend lifecycle, so stopping this script stops the backend too.

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Test-CommandAvailable {
    param([Parameter(Mandatory = $true)][string]$Name)

    return $null -ne (Get-Command $Name -ErrorAction SilentlyContinue)
}

if (-not (Test-CommandAvailable -Name 'node')) {
    Write-Host '[ERROR] Node.js was not found on your PATH.' -ForegroundColor Red
    Write-Host 'Install Node.js 20 or newer from https://nodejs.org/ and reopen this launcher.'
    Read-Host 'Press Enter to close this window'
    exit 1
}

if (-not (Test-CommandAvailable -Name 'npm')) {
    Write-Host '[ERROR] npm was not found on your PATH.' -ForegroundColor Red
    Write-Host 'Install Node.js (it ships with npm) from https://nodejs.org/ and reopen this launcher.'
    Read-Host 'Press Enter to close this window'
    exit 1
}

$venvPython = Join-Path $PSScriptRoot 'venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $venvPython)) {
    Write-Host "[ERROR] Backend Python environment not found: $venvPython" -ForegroundColor Red
    Write-Host 'The backend cannot start without it. Create it from this folder with:'
    Write-Host '  python -m venv venv'
    Write-Host '  venv\Scripts\python -m pip install -r backend\requirements.txt'
    Read-Host 'Press Enter to close this window'
    exit 1
}

Write-Host 'Starting Codeforces Tracker (frontend and backend)...'
Write-Host 'Close this window or press Ctrl+C to stop both.'

& npm run dev -- --open
$exitCode = $LASTEXITCODE

if ($exitCode -ne 0) {
    Write-Host ''
    Write-Host "[ERROR] The dev server exited with code $exitCode. Review the output above." -ForegroundColor Red
    Read-Host 'Press Enter to close this window'
}

exit $exitCode
