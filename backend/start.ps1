$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    function Invoke-BackendCommand {
        param([string]$Program, [string[]]$CommandArgs)
        & $Program @CommandArgs
        if ($LASTEXITCODE -ne 0) { throw "Falló $Program (código $LASTEXITCODE)." }
    }

    if (-not (Test-Path -LiteralPath '.venv/Scripts/python.exe')) {
        Invoke-BackendCommand uv @('venv', '--python', '3.12', '--cache-dir', '.uv-cache')
    }
    $backendPython = (Resolve-Path -LiteralPath '.venv/Scripts/python.exe').Path
    Invoke-BackendCommand uv @('pip', 'install', '--python', $backendPython, '--cache-dir', '.uv-cache', '-r', 'requirements.txt')
    if (-not $env:DJANGO_SECRET_KEY -and -not $env:DJANGO_DEBUG) { $env:DJANGO_DEBUG = 'true' }
    Invoke-BackendCommand $backendPython @('manage.py', 'migrate')
    Invoke-BackendCommand $backendPython @('manage.py', 'load_class_mapping')
    Invoke-BackendCommand $backendPython @('manage.py', 'runserver', '127.0.0.1:8001')
} finally {
    Pop-Location
}
