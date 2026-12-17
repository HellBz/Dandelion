$procs = Get-Process MultiPublish -ErrorAction SilentlyContinue | Where-Object {$_.MainWindowHandle -ne 0}
if ($procs) {
  $procs | ForEach-Object { $_.CloseMainWindow() | Out-Null }
  Write-Output "CloseMainWindow gesendet"
} else {
  Write-Output "kein hauptfenster gefunden"
}
