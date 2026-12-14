$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$runtimeConfig = Join-Path (Get-Location) '.data/runtime.json'
$projectNode = $null
if (Test-Path -LiteralPath $runtimeConfig) {
    $projectNode = (Get-Content -LiteralPath $runtimeConfig -Raw | ConvertFrom-Json).node
}
if (-not $projectNode -or -not (Test-Path -LiteralPath $projectNode)) {
    $projectNode = (Get-Command node -ErrorAction Stop).Source
}
$projectNodeVersion = & $projectNode --version
if ($projectNodeVersion -notmatch '^v24\.') {
    throw 'Node.js 24 is required. Install or select Node 24, then run pnpm run setup.'
}
$env:Path = (Split-Path -Parent $projectNode) + [IO.Path]::PathSeparator + $env:Path
& $projectNode scripts/setup.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if (-not (Test-Path -LiteralPath 'packages/db/generated/client.ts')) {
    & $projectNode packages/db/node_modules/prisma/build/index.js generate --config packages/db/prisma.config.ts
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
& $projectNode scripts/dev.mjs
exit $LASTEXITCODE
