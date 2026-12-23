param(
  [Parameter(Mandatory = $true)][string]$Source,
  [ValidateSet('web', 'gateway')][string]$Kind = 'web',
  [string]$Destination = '',
  [switch]$IncludeAssets,
  [switch]$Force,
  [switch]$DryRun
)
# Pull files from the main machine (where the web client is hosted) back to this dev machine.
#
#   .\deploy\pull-from-main.ps1 -Kind web     -Source \\MAIN-PC\ro-deploy\web     [-DryRun] [-Force] [-IncludeAssets]
#   .\deploy\pull-from-main.ps1 -Kind gateway -Source \\MAIN-PC\ro-deploy\gateway [-DryRun] [-Force]
#   (or double-click / run deploy\pull-from-main.bat with the same arguments)
#
# Default destination:
#   web     -> <repo>\web-client-poc
#   gateway -> <repo>\ws-gateway
#
# What is NOT pulled back by default (to avoid breaking the dev checkout):
#   - assets\      (20 GB; main may hold a --maps=... subset whose assets\maps\index.json only lists
#                   a few maps - pulling it back would shrink the dev manifest). Use -IncludeAssets to
#                   pull assets too, or copy specific map folders manually.
#   - js\config.js (main may set a production gatewayUrl; dev keeps gatewayUrl: '' = auto-detect)
#   - node_modules\, port.txt, *.log, docs\, tools\, reference\
#   - files that are newer on THIS machine (/XO); use -Force to let the main machine win anyway.
# Existing dev-only files are never deleted (robocopy /E, no /MIR).

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot

if (-not $Destination) {
  if ($Kind -eq 'gateway') { $Destination = Join-Path $Root 'ws-gateway' }
  else { $Destination = Join-Path $Root 'web-client-poc' }
}
if (-not (Test-Path -LiteralPath $Source)) {
  Write-Host "ERROR: Source not found: $Source" -ForegroundColor Red
  Write-Host '       Check the share/path on the main machine, e.g. \\MAIN-PC\ro-deploy\web or \\MAIN-PC\C`$\RO\web'
  exit 2
}

$rcArgs = @($Source, $Destination, '/E', '/Z', '/R:2', '/W:3', '/NP', '/TEE')
if (-not $Force) { $rcArgs += '/XO' }   # do not overwrite files that are newer on this dev machine
if ($DryRun) { $rcArgs += '/L' }        # list only, copy nothing

if ($Kind -eq 'gateway') {
  $rcArgs += '/XD'
  $rcArgs += @('node_modules', 'logs', '.git')
  $rcArgs += '/XF'
  $rcArgs += @('port.txt', '*.log')
} else {
  $rcArgs += '/XD'
  $rcArgs += @('node_modules', '.git', 'docs', 'tools', 'reference')
  $rcArgs += '/XF'
  $rcArgs += @('config.js', 'port.txt', '*.log')
  if (-not $IncludeAssets) {
    $rcArgs += '/XD'
    $rcArgs += 'assets'
  }
}

Write-Host "Pulling $Kind from $Source"
Write-Host "  -> $Destination$(if ($DryRun) { '  [DRY RUN: nothing will be written]' })"
if ($IncludeAssets -and $Kind -eq 'web') {
  Write-Warning 'IncludeAssets: assets will be compared/copied too (large). If the main machine was staged with --maps=subset, check assets\maps\index.json after pulling (restore from your backup if it shrank).'
}

& robocopy @rcArgs
$code = $LASTEXITCODE
if ($code -ge 8) { Write-Host "ERROR: robocopy failed with exit code $code" -ForegroundColor Red; exit $code }
if ($DryRun) {
  Write-Host "Dry run OK (robocopy exit code $code) - review the list above, then run again without -DryRun."
} else {
  Write-Host "Pull OK (robocopy exit code $code)."
  if ($Kind -eq 'web') {
    Write-Host 'Note: js\config.js was NOT overwritten - if the main machine uses a custom gatewayUrl, copy it by hand.'
    Write-Host '      assets\ were NOT pulled - dev keeps its full map manifest.'
  }
}
exit 0
