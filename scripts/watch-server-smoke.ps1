$ErrorActionPreference = "Continue"

param(
  [int]$IntervalSeconds = 5
)

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

while ($true) {
  $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
  Write-Host "[$timestamp] Running server smoke test..."
  npm run smoke:server
  if ($LASTEXITCODE -ne 0) {
    Write-Warning "Smoke test failed with exit code $LASTEXITCODE."
  } else {
    Write-Host "Smoke test passed."
  }
  Start-Sleep -Seconds $IntervalSeconds
}
