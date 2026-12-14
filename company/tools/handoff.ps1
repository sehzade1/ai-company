<#
.SYNOPSIS
  Handoff package: zips a project to give to another person (e.g. a friend who continues it).
  Leaves out dependencies, build output, keys and secrets, then runs a privacy scan; a finding
  stops the zip unless -Force is given.
.EXAMPLES
  handoff.ps1 -Project D:\Projects\futbol-tahmin
  handoff.ps1 -Project D:\Projects\futbol-tahmin -Out D:\paket.zip
  handoff.ps1 -Project D:\Projects\futbol-tahmin -DryRun     # list what would go in, write nothing
#>
param(
  [Parameter(Mandatory = $true)][string]$Project,
  [string]$Out = '',
  [switch]$DryRun,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$Project = (Resolve-Path $Project).Path.TrimEnd('\')
$name = Split-Path $Project -Leaf
if (-not $Out) { $Out = Join-Path 'D:\Projects\_handoff' ("{0}-{1:yyyyMMdd-HHmm}.zip" -f $name, (Get-Date)) }

# 1) Candidate files: in a git repo, tracked + untracked-but-not-ignored (honours .gitignore)
$isGit = Test-Path (Join-Path $Project '.git')
if ($isGit) {
  $rel = @(git -C $Project -c core.quotepath=off ls-files --cached --others --exclude-standard) | ForEach-Object { $_ -replace '/', '\' }
} else {
  $rel = @(Get-ChildItem $Project -Recurse -File -Force | ForEach-Object { $_.FullName.Substring($Project.Length + 1) })
}
$rel = $rel | Where-Object { Test-Path -LiteralPath (Join-Path $Project $_) -PathType Leaf }

# 2) Always left out, even when git tracks them
$dirRx = '(^|\\)(node_modules|\.git|\.expo|\.venv|venv|__pycache__|\.gradle|_keys|keys|secrets)(\\|$)'
$fileRx = '(^|\\)(\.env(\..+)?|.*\.(keystore|jks|pem|key|p12|pfx|p8|der|ppk|apk|aab)|settings\.local\.json|(keystore|local|signing)\.properties|\.credentials.*|id_rsa.*|.*\.log)$'
$skipped = @($rel | Where-Object { $_ -match $dirRx -or $_ -match $fileRx })
$files = @($rel | Where-Object { $_ -notmatch $dirRx -and $_ -notmatch $fileRx })

# 3) Privacy scan on text files: user name, mail addresses, tokens, private keys, cloud folders
$userName = Split-Path $env:USERPROFILE -Leaf
$pattern = [regex]::Escape($userName) + '|[A-Za-z0-9._%+-]+@(hotmail|gmail|outlook|yahoo|icloud)\.|gh[pousr]_[A-Za-z0-9]{20}|sk-ant-[A-Za-z0-9]|sk-[A-Za-z0-9]{32}|AIza[0-9A-Za-z_\-]{20}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|One[D]rive|(password|passwd|storePassword|keyPassword)\s*[=:]\s*["''][^"''$\s]{4,}["'']'
$binExt = '\.(png|jpe?g|gif|webp|ico|bmp|zip|7z|gz|ttf|otf|woff2?|mp3|wav|ogg|mp4|pdf|exe|dll|so|bin|pck|import)$'
$leaks = foreach ($f in $files) {
  if ($f -match $binExt) { continue }
  $full = Join-Path $Project $f
  if ((Get-Item -LiteralPath $full).Length -gt 20MB) { Write-Output "  (taranmadı, 20 MB üstü: $f)"; continue }
  Select-String -LiteralPath $full -Pattern $pattern -AllMatches -ErrorAction SilentlyContinue |
    ForEach-Object { [pscustomobject]@{ File = $f; Line = $_.LineNumber; Match = $_.Matches[0].Value } }
}

$size = ($files | ForEach-Object { (Get-Item -LiteralPath (Join-Path $Project $_)).Length } | Measure-Object -Sum).Sum
Write-Output ("Proje: {0}  |  {1} dosya, {2:N1} MB  |  dışarıda bırakılan: {3}" -f $Project, $files.Count, ($size / 1MB), $skipped.Count)
if ($skipped.Count) {
  $skipped | ForEach-Object { ($_ -split '\\')[0] } | Group-Object | Sort-Object Count -Descending | Select-Object -First 8 |
    ForEach-Object { Write-Output ("  - {0} ({1})" -f $_.Name, $_.Count) }
}
if ($leaks) {
  Write-Output ''
  Write-Output 'GİZLİLİK TARAMASI: şu satırlar kişisel veri veya gizli anahtar olabilir:'
  $leaks | Select-Object -First 30 | ForEach-Object { Write-Output ("  {0}:{1}  [{2}]" -f $_.File, $_.Line, $_.Match) }
  if (-not $Force) { Write-Output 'Zip oluşturulmadı. Satırları temizle ya da bilerek göndermek için -Force kullan.'; exit 2 }
  Write-Output '-Force verildi: bulgulara rağmen devam ediliyor.'
}
if ($DryRun) { Write-Output ''; $files | ForEach-Object { Write-Output "  $_" }; Write-Output '(DryRun: zip yazılmadı)'; exit 0 }

# 4) Zip with forward-slash entry names (opens correctly on Windows, macOS and Linux)
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
New-Item -ItemType Directory -Force (Split-Path $Out -Parent) | Out-Null
if (Test-Path $Out) { throw "Zaten var: $Out" }
$zip = [IO.Compression.ZipFile]::Open($Out, 'Create')
try {
  foreach ($f in $files) {
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $Project $f), "$name/" + ($f -replace '\\', '/'), 'Optimal') | Out-Null
  }
} finally { $zip.Dispose() }
Write-Output ("Hazır: {0} ({1:N1} MB)" -f $Out, ((Get-Item $Out).Length / 1MB))
if (Test-Path (Join-Path $Project 'package.json')) { Write-Output 'Alan kişi önce: npm install' }
if (Test-Path (Join-Path $Project 'requirements.txt')) { Write-Output 'Alan kişi önce: pip install -r requirements.txt' }
