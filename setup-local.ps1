param([switch]$Start)
$ErrorActionPreference = 'Stop'
$runtime = Get-Command node -ErrorAction Stop
$major = [int]((& $runtime.Source --version).TrimStart('v').Split('.')[0])
if ($major -lt 22) { throw 'Node.js 22 or newer is required.' }
Push-Location -LiteralPath $PSScriptRoot
try {
    & $runtime.Source --test version-cycle.test.cjs version-priority.test.cjs version-conference.test.cjs v060-first-night-contract.test.cjs
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    & $runtime.Source verify-local.cjs
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    if ($Start) { & $runtime.Source serve.cjs; exit $LASTEXITCODE }
} finally { Pop-Location }