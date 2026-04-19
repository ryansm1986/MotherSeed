$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

$listeners = Get-NetTCPConnection -LocalPort 2567 -State Listen -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty OwningProcess -Unique

if ($listeners) {
  foreach ($pid in $listeners) {
    try {
      Stop-Process -Id $pid -Force -ErrorAction Stop
      Write-Host "Stopped server process $pid on port 2567."
    } catch {
      Write-Warning "Failed to stop process ${pid}: $($_.Exception.Message)"
    }
  }
  Start-Sleep -Milliseconds 400
} else {
  Write-Host "No listening server found on port 2567."
}

npm run dev:server
