<#
.SYNOPSIS
  Project/session finder: for every project, its last Claude Code session and the exact
  command that resumes it. `claude --resume` only lists sessions started in the current
  folder, so a session started one folder up (e.g. D:\Projects) is otherwise hard to find.
.EXAMPLES
  projects.ps1                 # one line per project, latest session
  projects.ps1 -Name knmaster  # all sessions of matching projects
  projects.ps1 -All            # also show sessions that match no project
#>
param([string]$Name = '', [switch]$All, [int]$Top = 3)

[Console]::OutputEncoding = [Text.Encoding]::UTF8
. (Join-Path $PSScriptRoot 'sessions.ps1')

$roots = @()
if (Test-Path 'D:\Projects') {
  $roots += Get-ChildItem 'D:\Projects' -Directory | Where-Object { $_.Name -notmatch '^[_.]' } | ForEach-Object { $_.FullName }
}
$roots += @(
  (Join-Path $env:USERPROFILE 'ai-job-search-tr'),
  (Join-Path $env:USERPROFILE 'espectre'),
  (Join-Path $env:USERPROFILE '.claude\company'),
  (Join-Path $env:USERPROFILE 'Desktop\Hayalet')
) | Where-Object { Test-Path $_ }

$sessions = @(Get-ClaudeSessions -WithTitle | Sort-Object LastWrite -Descending)

function Get-SessionProject($s) {
  # Hub: the main "ai company" chat runs from C:\Windows\System32
  if ($s.StartDir -eq 'C:\Windows\System32') { return 'AI Company (ana sohbet)' }
  # Score each project by how many cwd entries and touched file paths fall inside it
  $best = $null; $bestScore = 0
  $evidence = @($s.Cwds) + @($s.StartDir) + @($s.Paths)
  foreach ($r in $roots) {
    $score = @($evidence | Where-Object { Test-PathUnder $_ $r }).Count
    if ($score -gt $bestScore -or ($score -eq $bestScore -and $score -gt 0 -and $r.Length -gt $best.Length)) { $best = $r; $bestScore = $score }
  }
  return $best
}

# The same session id can exist in two folders (a copied or moved session): keep the newest
$sessions = @($sessions | Group-Object Id | ForEach-Object { $_.Group | Sort-Object LastWrite -Descending | Select-Object -First 1 } | Sort-Object LastWrite -Descending)

$rows = foreach ($s in $sessions) {
  $p = Get-SessionProject $s
  if (-not $p -and -not $All) { continue }
  [pscustomobject]@{
    Project = if ($p) { $p } else { '(eşleşmeyen)' }
    Session = $s
  }
}
if ($Name) { $rows = $rows | Where-Object { $_.Project -like "*$Name*" } }

$groups = $rows | Group-Object Project | Sort-Object { ($_.Group | ForEach-Object { $_.Session.LastWrite } | Measure-Object -Maximum).Maximum } -Descending
foreach ($g in $groups) {
  Write-Output ''
  Write-Output "== $($g.Name)"
  $list = $g.Group | Select-Object -First ($(if ($Name) { 50 } else { $Top }))
  foreach ($row in $list) {
    $s = $row.Session
    $title = if ($s.Title) { $s.Title.Substring(0, [Math]::Min(70, $s.Title.Length)) } else { '-' }
    Write-Output ("  {0:yyyy-MM-dd HH:mm}  {1}" -f $s.LastWrite, $title)
    Write-Output ("    cd /d `"{0}`" && claude --resume {1}" -f $s.StartDir, $s.Id)
    if ($g.Name -notlike 'AI Company*' -and $g.Name -ne '(eşleşmeyen)' -and $s.StartDir -and -not (Test-PathUnder $s.StartDir $g.Name)) {
      Write-Output "    (not: bu oturum proje klasöründe değil, $($s.StartDir) içinde başlatılmış; --resume listesinde orada görünür)"
    }
  }
}
