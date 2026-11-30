# stop.ps1 - stops EVENTRA and MySQL cleanly.
# Usage:   .\stop.ps1
$root = $PSScriptRoot
$bin  = 'C:\Program Files\MySQL\MySQL Server 8.4\bin'

Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -like '*server.js*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Write-Host 'EVENTRA stopped.' }

if (Get-Process mysqld -ErrorAction SilentlyContinue) {
  $pw = (Get-Content "$root\.env" | Where-Object { $_ -like 'DB_PASSWORD=*' }).Substring(12)
  $env:MYSQL_PWD = $pw
  & "$bin\mysqladmin.exe" -u root shutdown   # clean shutdown so no data is lost
  Remove-Item Env:MYSQL_PWD
  Write-Host 'MySQL stopped.'
}
