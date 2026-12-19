$procs = Get-Process Dandelion -ErrorAction SilentlyContinue
foreach ($p in $procs) {
  Write-Output ("pid=" + $p.Id + " start=" + $p.StartTime.ToString("HH:mm:ss") + " titel=[" + $p.MainWindowTitle + "]")
}
