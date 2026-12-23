param(
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][string]$Destination,
  [switch]$Mirror
)
# Upload a staged folder (from deploy\stage-deploy.js) to the main machine.
# Examples:
#   .\deploy\upload-to-main.ps1 -Source D:\RO-deploy\web -Destination \\MAIN-PC\ro-deploy\web
#   .\deploy\upload-to-main.ps1 -Source D:\RO-deploy\gateway -Destination \\MAIN-PC\ro-deploy\gateway -Mirror
# Destination can be an SMB/UNC share, a mapped drive, or a local folder on the main machine.
$rcArgs = @($Source, $Destination, '/Z', '/MT:8', '/R:2', '/W:3', '/NP', '/TEE')
if ($Mirror) { $rcArgs += '/MIR' } else { $rcArgs += '/E' }
& robocopy @rcArgs
$code = $LASTEXITCODE
if ($code -ge 8) { Write-Error "robocopy failed with exit code $code"; exit $code }
Write-Host "robocopy OK (exit code $code)"
exit 0
