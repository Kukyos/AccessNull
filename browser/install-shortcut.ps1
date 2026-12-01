# Puts a "Novella" shortcut (winking Nova) on the desktop and in the Start menu.
$here = $PSScriptRoot
$exe = Join-Path $here 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path $exe)) { Write-Error 'Run "npm install" in the browser folder first.'; exit 1 }
$shell = New-Object -ComObject WScript.Shell
foreach ($dir in @([Environment]::GetFolderPath('Desktop'), (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'))) {
  $lnk = $shell.CreateShortcut((Join-Path $dir 'Novella.lnk'))
  $lnk.TargetPath = $exe
  $lnk.Arguments = "`"$here`""
  $lnk.WorkingDirectory = $here
  $lnk.IconLocation = Join-Path $here 'icon.ico'
  $lnk.Description = 'Novella: the browser built around Nova'
  $lnk.Save()
}
'Novella is on your desktop and in the Start menu.'
