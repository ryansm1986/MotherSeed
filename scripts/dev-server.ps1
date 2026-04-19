$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$serverDir = Join-Path $repoRoot "packages\server"
$logDir = Join-Path $repoRoot ".logs"
$sharedLog = Join-Path $logDir "shared-watch.log"
$serverLog = Join-Path $logDir "server-watch.log"

function Should-StopServerProcess {
  param(
    [CimInstance]$Process,
    [string]$RepoRoot
  )

  $commandLine = $Process.CommandLine
  if ([string]::IsNullOrWhiteSpace($commandLine)) {
    return $false
  }

  $normalized = $commandLine.Replace('/', '\')
  if ($normalized -notlike "*$RepoRoot*") {
    return $false
  }

  return (
    $normalized -match 'tsx.*watch src\\index\.ts' -or
    $normalized -match 'npm-cli\.js" run dev -w @motherseed/server' -or
    $normalized -match 'scripts\\dev-server\.ps1' -or
    $normalized -match 'packages\\server\\dist\\index\.js' -or
    ($normalized -match 'tsc' -and $normalized -match '--watch' -and ($normalized -match '@motherseed/shared' -or $normalized -match '@motherseed/server'))
  )
}

function Add-ProcessTree {
  param(
    [int]$ProcessId,
    [hashtable]$ProcessTable,
    [System.Collections.Generic.HashSet[int]]$Accumulator
  )

  if (-not $ProcessTable.ContainsKey($ProcessId)) {
    return
  }

  if (-not $Accumulator.Add($ProcessId)) {
    return
  }

  foreach ($candidate in $ProcessTable.Values) {
    if ([int]$candidate.ParentProcessId -eq $ProcessId) {
      Add-ProcessTree -ProcessId ([int]$candidate.ProcessId) -ProcessTable $ProcessTable -Accumulator $Accumulator
    }
  }
}

function Stop-ExistingServerProcesses {
  param([string]$RepoRoot)

  $allProcesses = Get-CimInstance Win32_Process
  $processTable = @{}
  foreach ($process in $allProcesses) {
    $processTable[[int]$process.ProcessId] = $process
  }

  $targetIds = [System.Collections.Generic.HashSet[int]]::new()
  $listeners = Get-NetTCPConnection -LocalPort 2567 -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique

  foreach ($listenerPid in $listeners) {
    Add-ProcessTree -ProcessId ([int]$listenerPid) -ProcessTable $processTable -Accumulator $targetIds
  }

  foreach ($process in $allProcesses) {
    if (Should-StopServerProcess -Process $process -RepoRoot $RepoRoot) {
      Add-ProcessTree -ProcessId ([int]$process.ProcessId) -ProcessTable $processTable -Accumulator $targetIds
    }
  }

  $orderedIds = @($targetIds) | Sort-Object -Descending
  foreach ($processId in $orderedIds) {
    try {
      Stop-Process -Id $processId -Force -ErrorAction Stop
      Write-Host "Stopped prior server-related process: PID $processId"
    } catch {
      Write-Warning "Failed to stop PID ${processId}: $($_.Exception.Message)"
    }
  }

  if ($orderedIds.Count -gt 0) {
    Start-Sleep -Milliseconds 600
  }
}

New-Item -ItemType Directory -Force -Path $logDir | Out-Null
Set-Location $repoRoot

Stop-ExistingServerProcesses -RepoRoot $repoRoot

Write-Host "Building shared and server once before starting watchers..."
npm run build -w @motherseed/shared
npm run build -w @motherseed/server

Write-Host "Starting TypeScript watchers..."
$sharedWatcher = Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/d /s /c npm run build -w @motherseed/shared -- --watch --preserveWatchOutput > `"$sharedLog`" 2>&1" `
  -WorkingDirectory $repoRoot `
  -PassThru

$serverWatcher = Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/d /s /c npm run build -w @motherseed/server -- --watch --preserveWatchOutput > `"$serverLog`" 2>&1" `
  -WorkingDirectory $repoRoot `
  -PassThru

Write-Host "Shared watcher PID: $($sharedWatcher.Id)"
Write-Host "Server watcher PID: $($serverWatcher.Id)"
Write-Host "Logs:"
Write-Host "  $sharedLog"
Write-Host "  $serverLog"
Write-Host "Starting Node watch server from packages/server/dist/index.js ..."

try {
  Set-Location $serverDir
  node --watch dist/index.js
} finally {
  foreach ($watcher in @($sharedWatcher, $serverWatcher)) {
    if ($null -ne $watcher) {
      try {
        Stop-Process -Id $watcher.Id -Force -ErrorAction Stop
      } catch {
      }
    }
  }
}
