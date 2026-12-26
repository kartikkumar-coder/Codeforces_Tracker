# Start the backend without the frontend.
$ErrorActionPreference = 'Stop'
$repositoryRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location -LiteralPath $repositoryRoot

$venvPython = Join-Path $repositoryRoot 'venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $venvPython -PathType Leaf)) {
    Write-Error 'The local Python environment is missing. See the README setup guide.'
    exit 1
}

& $venvPython backend_manager.py start
exit $LASTEXITCODE
