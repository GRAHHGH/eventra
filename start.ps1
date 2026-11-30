# start.ps1 - starts MySQL (if needed) and EVENTRA, then opens the browser.
# Usage (PowerShell, from C:\dev\eventra):   .\start.ps1
$ErrorActionPreference = 'Stop'
$root  = $PSScriptRoot
$bin   = 'C:\Program Files\MySQL\MySQL Server 8.4\bin'
$data  = 'C:\dev\mysql-data'
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')

function Test-Port($port) {
  try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', $port); $c.Close(); $true } catch { $false }
}

# 1. MySQL
if (Test-Port 3306) {
  Write-Host 'MySQL is already running.'
} else {
  Write-Host 'Starting MySQL...'
  Start-Process -FilePath "$bin\mysqld.exe" -ArgumentList "--datadir=$data", '--console' -WindowStyle Hidden -RedirectStandardError "$data\run.log"
  for ($i = 0; $i -lt 30 -and -not (Test-Port 3306); $i++) { Start-Sleep 1 }
  if (-not (Test-Port 3306)) { throw "MySQL did not start. See $data\run.log" }
}

# 2. EVENTRA
if (Test-Port 3000) {
  Write-Host 'EVENTRA is already running.'
} else {
  Write-Host 'Starting EVENTRA...'
  Start-Process -FilePath node -ArgumentList 'server.js' -WorkingDirectory $root -WindowStyle Hidden `
    -RedirectStandardOutput "$root\server.log" -RedirectStandardError "$root\server.err"
  for ($i = 0; $i -lt 15 -and -not (Test-Port 3000); $i++) { Start-Sleep 1 }
  if (-not (Test-Port 3000)) { throw "EVENTRA did not start. See $root\server.err" }
}

Write-Host 'Ready: http://localhost:3000' -ForegroundColor Green
Start-Process 'http://localhost:3000'
