$procs = Get-Process Dandelion -ErrorAction SilentlyContinue
foreach ($p in $procs) {
  Write-Output ("pid=" + $p.Id + " handle=" + $p.MainWindowHandle + " titel=[" + $p.MainWindowTitle + "]")
}
