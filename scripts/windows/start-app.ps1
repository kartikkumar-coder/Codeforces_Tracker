# Start the Vite workspace and its managed backend.
$ErrorActionPreference = 'Stop'
$repositoryRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location -LiteralPath $repositoryRoot

if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    Write-Error 'Node.js and npm are required. See the README setup guide.'
    exit 1
}

$venvPython = Join-Path $repositoryRoot 'venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $venvPython -PathType Leaf)) {
    Write-Error 'The local Python environment is missing. See the README setup guide.'
    exit 1
}

& npm.cmd run dev -- --open
exit $LASTEXITCODE
