<#
.SYNOPSIS
  Weekly maintenance report (Operations). READ-ONLY: it reports, it never deletes, installs or pushes.
  Checks: disk space, signing keys without a confirmed backup, repos with no off-PC copy,
  repos behind their remote, uncommitted work, Ollama update, big caches, due reminders.
.EXAMPLES
  health.ps1             # report + save to work\health\health-<date>.md
  health.ps1 -NoFetch    # skip `git fetch` (offline / faster)
#>
param([switch]$NoFetch)

$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$company = Join-Path $env:USERPROFILE '.claude\company'
$lines = New-Object System.Collections.Generic.List[string]
$warn = 0
function Say([string]$s) { $lines.Add($s); Write-Output $s }
function Warn([string]$s) { $script:warn++; Say "  [!] $s" }
function Ok([string]$s) { Say "  [ok] $s" }

Say ("# Bakım raporu {0:yyyy-MM-dd HH:mm}" -f (Get-Date))

# 1) Disk space
Say ''; Say '## Disk'
foreach ($d in Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Used -ne $null -and ($_.Used + $_.Free) -gt 1GB }) {   # skips empty card readers
  $free = [math]::Round($d.Free / 1GB); $total = [math]::Round(($d.Used + $d.Free) / 1GB)
  $msg = "$($d.Name): $free GB boş / $total GB"
  if ($free -lt 20) { Warn "$msg (kritik, 20 GB altı)" } elseif ($free -lt 50) { Warn "$msg (50 GB altı)" } else { Ok $msg }
}

# 2) Signing keys: every folder in D:\Projects\_keys needs a line "<folder> <yyyy-MM-dd> <where>" in _keys\YEDEK.txt
Say ''; Say '## İmza anahtarları'
$keysDir = 'D:\Projects\_keys'
if (Test-Path $keysDir) {
  $backupFile = Join-Path $keysDir 'YEDEK.txt'
  $backups = if (Test-Path $backupFile) { Get-Content $backupFile -Encoding UTF8 } else { @() }
  foreach ($k in Get-ChildItem $keysDir -Directory) {
    $line = $backups | Where-Object { $_ -match "^\s*$([regex]::Escape($k.Name))\s+\d{4}-\d{2}-\d{2}" } | Select-Object -Last 1
    if ($line) { Ok "$($k.Name): yedek kaydı var ($($line.Trim()))" }
    else { Warn "$($k.Name): yedeği onaylanmadı. Anahtarı USB/şifreli buluta kopyala, sonra $backupFile içine '$($k.Name) $(Get-Date -Format yyyy-MM-dd) <nereye>' satırı ekle. Anahtar kaybolursa uygulamaya güncelleme yüklenemez." }
  }
} else { Ok 'anahtar klasörü yok' }

# 3) Git repos: off-PC copy, behind remote, uncommitted work
Say ''; Say '## Repolar'
$repoRoots = @(Get-ChildItem 'D:\Projects' -Directory -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }) +
  @((Join-Path $env:USERPROFILE 'ai-job-search-tr'), (Join-Path $env:USERPROFILE 'espectre'))
foreach ($r in $repoRoots) {
  if (-not (Test-Path (Join-Path $r '.git'))) { continue }
  $name = $r
  $remotes = @(git -C $r remote 2>$null)
  $dirty = @(git -C $r status --porcelain 2>$null).Count
  $last = git -C $r log -1 --format='%cs' 2>$null
  if (-not $remotes.Count) {
    Warn "$name : uzak kopyası yok (sadece bu PC'de; disk bozulursa kaybolur). Son commit $last, commitlenmemiş $dirty dosya."
    continue
  }
  if (-not $NoFetch) { git -C $r fetch --quiet --all 2>$null | Out-Null }
  $up = git -C $r rev-parse --abbrev-ref '@{u}' 2>$null
  $behind = if ($up) { [int](git -C $r rev-list --count "HEAD..$up" 2>$null) } else { 0 }
  $ahead = if ($up) { [int](git -C $r rev-list --count "$up..HEAD" 2>$null) } else { 0 }
  $msg = "$name : $up, $behind geride, $ahead ileride, commitlenmemiş $dirty dosya, son commit $last"
  if ($behind -gt 0 -or $dirty -gt 20) { Warn $msg } else { Ok $msg }
  $url = git -C $r remote get-url origin 2>$null
  if ($url) { if (-not $seenUrls) { $seenUrls = @{} }; if ($seenUrls[$url]) { Warn "$name ile $($seenUrls[$url]) aynı reponun iki ayrı kopyası (dosyalar farklılaşabilir; hangisi asıl, karar ver)" } else { $seenUrls[$url] = $name } }
}

# 4) Ollama update
Say ''; Say '## Ollama'
$local = (& ollama --version 2>$null) -replace '[^0-9.]', ''
try {
  $rel = Invoke-RestMethod 'https://api.github.com/repos/ollama/ollama/releases/latest' -TimeoutSec 15 -Headers @{ 'User-Agent' = 'company-health' }
  $latest = $rel.tag_name.TrimStart('v')
  if ($local -and [version]$latest -gt [version]$local) { Warn "Ollama $local kurulu, $latest çıkmış (kurulum kullanıcı onayıyla)" } else { Ok "Ollama $local güncel" }
} catch { Say "  [?] Ollama sürümü kontrol edilemedi (kurulu: $local)" }
$models = @(& ollama list 2>$null | Select-Object -Skip 1 | ForEach-Object { ($_ -split '\s+')[0] } | Where-Object { $_ })
if ($models.Count) { Say "  modeller: $($models -join ', ')" }

# 5) Big caches (info only; cleaning needs the user's OK)
Say ''; Say '## Önbellekler (bilgi)'
$caches = [ordered]@{
  'Temp'      = $env:TEMP
  'pip cache' = Join-Path $env:LOCALAPPDATA 'pip\Cache'
  'npm cache' = Join-Path $env:LOCALAPPDATA 'npm-cache'
}
foreach ($c in $caches.GetEnumerator()) {
  if (-not (Test-Path $c.Value)) { continue }
  $gb = [math]::Round(((Get-ChildItem $c.Value -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum) / 1GB, 1)
  if ($gb -ge 5) { Warn "$($c.Key): $gb GB (temizlik önerilebilir)" } else { Ok "$($c.Key): $gb GB" }
}

# 6) Due reminders: company\reminders.txt, lines "yyyy-MM-dd text"; '#' lines and done lines ("[x]") skipped
Say ''; Say '## Hatırlatmalar'
$remFile = Join-Path $company 'reminders.txt'
$due = @()
if (Test-Path $remFile) {
  foreach ($l in Get-Content $remFile -Encoding UTF8) {
    if ($l -match '^\s*(\d{4}-\d{2}-\d{2})\s+(?!\[x\])(.+)$' -and [datetime]$Matches[1] -le (Get-Date).Date) { $due += "$($Matches[1]) $($Matches[2])" }
  }
}
if ($due.Count) { $due | ForEach-Object { Warn "zamanı geldi: $_" } } else { Ok 'zamanı gelen hatırlatma yok' }

Say ''; Say "Özet: $warn uyarı. Bu rapor hiçbir şeyi silmez, kurmaz veya göndermez."
$outDir = Join-Path $company 'work\health'
New-Item -ItemType Directory -Force $outDir | Out-Null
$lines | Set-Content -Encoding UTF8 (Join-Path $outDir ("health-{0:yyyy-MM-dd}.md" -f (Get-Date)))
