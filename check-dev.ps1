$procs = Get-Process electron -ErrorAction SilentlyContinue
$mitFenster = $procs | Where-Object {$_.MainWindowHandle -ne 0}
Write-Output ("electron-prozesse: " + $procs.Count + ", mit fenster: " + ($mitFenster | Measure-Object).Count)
foreach ($p in $mitFenster) { Write-Output ("  fenster-titel: [" + $p.MainWindowTitle + "]") }
