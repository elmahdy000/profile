param(
  [ValidateSet("start", "stop", "status", "restart")]
  [string]$Action = "start"
)

$ErrorActionPreference = "Stop"
$scriptPath = "d:\profile\scripts\agy-telegram-bridge.mjs"
$lockPath = Join-Path $env:TEMP "agy_tg_bridge.lock"
$logPath = Join-Path $env:TEMP "agy_tg_bridge.log"

function Get-BridgeProcesses {
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
    Where-Object { $_.CommandLine -like "*agy-telegram-bridge.mjs*" }
}

function Stop-Bridge {
  $procs = Get-BridgeProcesses
  foreach ($p in $procs) {
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Get-CimInstance Win32_Process -Filter "Name = 'agy.exe'" |
    Where-Object { $_.CommandLine -like "*--input-format*stream-json*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  if (Test-Path $lockPath) {
    Remove-Item $lockPath -Force -ErrorAction SilentlyContinue
  }
}

switch ($Action) {
  "status" {
    $procs = Get-BridgeProcesses
    if ($procs) {
      $pids = ($procs | Select-Object -ExpandProperty ProcessId) -join ", "
      Write-Host "RUNNING (PID: $pids)"
      if (Test-Path $logPath) {
        Get-Content $logPath -Tail 10
      }
    } else {
      Write-Host "STOPPED"
    }
  }
  "stop" {
    Stop-Bridge
    Write-Host "Bridge stopped."
  }
  "restart" {
    Stop-Bridge
    Start-Sleep -Milliseconds 500
    & $PSCommandPath -Action start
  }
  "start" {
    $procs = Get-BridgeProcesses
    if ($procs) {
      $pids = ($procs | Select-Object -ExpandProperty ProcessId) -join ", "
      Write-Host "Bridge already running (PID: $pids)"
      exit 0
    }
    $nodeExe = (Get-Command node -ErrorAction Stop).Source
    $proc = Start-Process -FilePath $nodeExe -ArgumentList $scriptPath -WorkingDirectory "d:\profile" -WindowStyle Hidden -PassThru
    Start-Sleep -Seconds 2
    if (Get-Process -Id $proc.Id -ErrorAction SilentlyContinue) {
      Write-Host "Bridge started in background (PID: $($proc.Id)). Log: $logPath"
    } else {
      Write-Error "Bridge failed to stay running. Check $logPath"
    }
  }
}
