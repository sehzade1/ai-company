# Runs rnd-012b headless with Claude Sonnet when the weekly brake allows; otherwise reschedules itself +6 h.
$ErrorActionPreference = 'Continue'
$dir = Join-Path $env:USERPROFILE '.claude\company\rnd\rnd-012b'
$log = Join-Path $dir 'run.log'
$task = 'AICompany-rnd012b'
function Write-Log($m) { Add-Content -Path $log -Value ("{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $m) -Encoding UTF8 }

$lim = & (Join-Path $env:USERPROFILE '.claude\company\tools\limit-check.ps1') 2>$null
$hit = ($lim | Select-String '^weekly_brake_hit:\s*True').Count -gt 0
if ($hit) {
  $at = (Get-Date).AddHours(6)
  $null = Register-ScheduledTask -TaskName $task -Force -Action (New-ScheduledTaskAction -Execute (Get-Command powershell.exe).Source -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`"") -Trigger (New-ScheduledTaskTrigger -Once -At $at) -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries)
  Write-Log "weekly brake still on ($(($lim | Select-String '^weekly_usd').Line)); rescheduled to $($at.ToString('yyyy-MM-dd HH:mm'))"
  exit 0
}

Write-Log 'starting rnd-012b (claude -p, sonnet)'
Set-Location $dir
$prompt = "Read brief.md in this folder and carry out the experiment exactly as described. You are the General Manager (Claude Sonnet) of the AI company; company tools are in {{HOME}}\.claude\company\."
$out = Join-Path $dir ("run-{0:yyyyMMdd-HHmmss}.json" -f (Get-Date))
$claudeExe = (Get-Command claude -ErrorAction SilentlyContinue).Source; if (-not $claudeExe) { $claudeExe = Join-Path $env:USERPROFILE '.local\bin\claude.exe' }
$prompt | & $claudeExe -p --model sonnet --permission-mode auto --output-format json 2>&1 | Out-File -FilePath $out -Encoding utf8
$txt = [IO.File]::ReadAllText($out)
$status = if ($txt -match 'RND012B_DONE') { 'DONE' } elseif ($txt -match 'RND012B_BLOCKED') { 'BLOCKED' } elseif ($txt -match '(?i)usage limit|limit reached') { 'LIMIT' } else { 'UNKNOWN' }
Write-Log "finished: $status (output $out)"
& schtasks.exe /Delete /F /TN $task 2>&1 | Out-Null
