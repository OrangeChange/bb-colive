param([int]$OwnerPid, [string]$OutputPath)
$ErrorActionPreference = 'Stop'
$all = Get-CimInstance Win32_Process
$included = [System.Collections.Generic.HashSet[int]]::new()
[void]$included.Add($OwnerPid)
do {
  $added = $false
  foreach ($process in $all) {
    if ($included.Contains([int]$process.ParentProcessId) -and $included.Add([int]$process.ProcessId)) { $added = $true }
  }
} while ($added)
$gpuIds = @($all | Where-Object { $included.Contains([int]$_.ProcessId) -and $_.CommandLine -match '--type=gpu-process' } | ForEach-Object { [int]$_.ProcessId })
while (Get-Process -Id $OwnerPid -ErrorAction SilentlyContinue) {
  $counters = @(Get-CimInstance Win32_PerfRawData_PerfProc_Process | Where-Object { $included.Contains([int]$_.IDProcess) })
  [pscustomobject]@{
    unixMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    privateBytes = ($counters | Measure-Object PrivateBytes -Sum).Sum
    privateWorkingSet = ($counters | Measure-Object WorkingSetPrivate -Sum).Sum
    gpuPrivateBytes = ($counters | Where-Object { $gpuIds -contains [int]$_.IDProcess } | Measure-Object PrivateBytes -Sum).Sum
  } | ConvertTo-Json -Compress | Add-Content -LiteralPath $OutputPath -Encoding utf8
  Start-Sleep -Milliseconds 500
}
