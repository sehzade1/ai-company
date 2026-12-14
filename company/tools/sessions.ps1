# Shared helper (dot-source it): reads Claude Code session files under ~/.claude/projects.
# Used by projects.ps1 (project/session finder) and guard.ps1 (conflict guard hook).
# Only the first and last part of each .jsonl is read, so very large sessions stay fast.

$script:ClaudeProjectsDir = Join-Path $env:USERPROFILE '.claude\projects'

function ConvertTo-WinPath([string]$p) {
  $p = $p -replace '\\\\', '\'
  if ($p -match '^/([a-zA-Z])(/|$)(.*)$') { $p = $Matches[1].ToUpper() + ':\' + ($Matches[3] -replace '/', '\') }
  return $p.TrimEnd('\')
}

function Read-FileSlice([string]$path, [long]$offset, [int]$count) {
  $fs = [IO.File]::Open($path, 'Open', 'Read', 'ReadWrite')
  try {
    if ($offset -lt 0) { $offset = 0 }
    $fs.Seek($offset, 'Begin') | Out-Null
    $buf = New-Object byte[] $count
    $n = $fs.Read($buf, 0, $count)
    return [Text.Encoding]::UTF8.GetString($buf, 0, $n)
  } finally { $fs.Dispose() }
}

function Get-ClaudeSessions {
  param([int]$RecentMinutes = 0, [switch]$WithTitle)
  $files = Get-ChildItem $script:ClaudeProjectsDir -Filter *.jsonl -File -Recurse -ErrorAction SilentlyContinue |
    Where-Object { $_.Directory.Parent.FullName -eq $script:ClaudeProjectsDir }   # top-level sessions only, not subagent logs
  if ($RecentMinutes -gt 0) {
    $since = (Get-Date).AddMinutes(-$RecentMinutes)
    $files = $files | Where-Object { $_.LastWriteTime -ge $since }
  }
  foreach ($f in $files) {
    $head = Read-FileSlice $f.FullName 0 262144
    $tail = Read-FileSlice $f.FullName ($f.Length - 1048576) 1048576
    $start = [regex]::Match($head, '"cwd":"((?:[^"\\]|\\.)*)"')
    $cwds = @([regex]::Matches($tail, '"cwd":"((?:[^"\\]|\\.)*)"') | ForEach-Object { ConvertTo-WinPath $_.Groups[1].Value })
    # Files the session read or wrote recently (tool inputs): sessions often work by absolute path, not by cwd
    $paths = @([regex]::Matches($tail, '"(?:file_path|notebook_path)":"((?:[^"\\]|\\.)*)"') | ForEach-Object { ConvertTo-WinPath $_.Groups[1].Value })
    $o = [pscustomobject]@{
      Id        = $f.BaseName
      File      = $f.FullName
      LastWrite = $f.LastWriteTime
      StartDir  = if ($start.Success) { ConvertTo-WinPath $start.Groups[1].Value } else { '' }
      LastCwd   = if ($cwds.Count) { $cwds[-1] } else { '' }
      Cwds      = @($cwds | Select-Object -Unique)
      Paths     = @($paths)
      Title     = ''
    }
    if ($WithTitle) {
      foreach ($m in [regex]::Matches($head, '"type":"user","message":\{"role":"user","content":(?:"|\[\{"type":"text","text":")((?:[^"\\]|\\.){1,160})')) {
        $t = ($m.Groups[1].Value -replace '\\n', ' ' -replace '\\"', '"' -replace '\\\\', '\' -replace '<pasted_content[^>]*>', '').Trim()
        if ($t -and $t -notmatch '^(<|\[)' -and $t -notmatch '^(Caveat|This session is being continued)') { $o.Title = $t; break }
      }
    }
    $o
  }
}

function Test-PathUnder([string]$child, [string]$root) {
  if (-not $child -or -not $root) { return $false }
  $c = $child.TrimEnd('\') + '\'; $r = $root.TrimEnd('\') + '\'
  return $c.StartsWith($r, [StringComparison]::OrdinalIgnoreCase)
}

# Project root of a file: nearest folder with .git; without git, the file's own folder.
function Get-ProjectRoot([string]$filePath) {
  $d = Split-Path ([IO.Path]::GetFullPath($filePath)) -Parent
  $probe = $d
  while ($probe) {
    if (Test-Path (Join-Path $probe '.git')) { return [pscustomobject]@{ Root = $probe; Git = $true } }
    $parent = Split-Path $probe -Parent
    if ($parent -eq $probe) { break }
    $probe = $parent
  }
  return [pscustomobject]@{ Root = $d; Git = $false }
}
