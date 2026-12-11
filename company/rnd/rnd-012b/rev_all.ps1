$root = '{{HOME}}\.claude\company\rnd\rnd-012b'
$specs = @()
foreach ($d in 'claude-d3-T1','claude-d1-T4','claude-d2-T3') { $specs += ,@('B','codex','code-reviewer',$d,'high'); $specs += ,@('D','antigravity','director-engineering',$d,'') }
foreach ($d in 'gemini-d1-T1','gemini-d2-T1','gemini-d1-T4','gemini-d3-T3') { $specs += ,@('G','antigravity','director-engineering',$d,'') }
$jobs = @()
foreach ($s in $specs) {
  while (@(Get-Job -State Running).Count -ge 5) { Start-Sleep 2 }
  $jobs += Start-Job -ScriptBlock { param($s,$root) & powershell -NoProfile -File "$root\rev.ps1" -Arm $s[0] -Agent $s[1] -Role $s[2] -Draft $s[3] -Effort $s[4] } -ArgumentList (,$s),$root
}
$jobs | Wait-Job -Timeout 1500 | Out-Null
"ALLDONE" | Set-Content "$root\reviews\done.txt"
