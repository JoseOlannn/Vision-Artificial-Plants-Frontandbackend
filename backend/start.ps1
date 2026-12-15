$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    function Invoke-BackendCommand {
        param([string]$Program, [string[]]$CommandArgs)
        & $Program @CommandArgs
        if ($LASTEXITCODE -ne 0) { throw "Falló $Program (código $LASTEXITCODE)." }
    }

    if (-not (Test-Path -LiteralPath 'node_modules')) {
        Invoke-BackendCommand 'npm.cmd' @('install')
    }
    Invoke-BackendCommand 'npm.cmd' @('run', 'migrate')
    Invoke-BackendCommand 'npm.cmd' @('run', 'seed:catalog')
    Invoke-BackendCommand 'npm.cmd' @('run', 'dev')
} finally {
    Pop-Location
}
