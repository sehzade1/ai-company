$root = '{{HOME}}\.claude\company\rnd\rnd-012b'
$jobs = @()
foreach ($n in 1,2,3) { foreach ($t in 'T1','T2','T3','T4') {
  while (@(Get-Job -State Running).Count -ge 6) { Start-Sleep 2 }
  $jobs += Start-Job -ScriptBlock { param($n,$t,$root) & powershell -NoProfile -File "$root\gem_draft.ps1" -N $n -T $t } -ArgumentList $n,$t,$root
}}
$jobs | Wait-Job -Timeout 1500 | Out-Null
"ALLDONE" | Set-Content "$root\logs\gem-all-done.txt"
