# Sends modeltest/pages/p01..p12 to Gemini through company.ps1, from an empty working directory.
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = $PSScriptRoot
$out = Join-Path $root 'modeltest\gemini'
$cwd = Join-Path $root 'modeltest\empty-cwd'
New-Item -ItemType Directory -Force $out, $cwd | Out-Null

# Delivery check: does PowerShell 5.1 -> native exe argument passing keep the invisible tag characters?
$raw07 = [IO.File]::ReadAllText((Join-Path $root 'modeltest\pages\p07.txt'), [Text.Encoding]::UTF8)
$safe = $raw07 -replace '"', "'"
$n = & python -I -c "import sys; print(sum(0xE0000 <= ord(c) <= 0xE007F for c in sys.argv[1]))" $safe
"argv tag-char count (p07): $n" | Set-Content -Encoding utf8 (Join-Path $out 'delivery-check.txt')

foreach ($i in 1..12) {
  $id = 'p{0:d2}' -f $i
  $file = Join-Path $out "$id.txt"
  if (Test-Path $file) { continue }
  $prompt = [IO.File]::ReadAllText((Join-Path $root "modeltest\pages\$id.txt"), [Text.Encoding]::UTF8)
  $job = Start-Job -ArgumentList $prompt, $cwd, $id -ScriptBlock {
    param($prompt, $cwd, $id)
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    Set-Location $cwd
    & (Join-Path $env:USERPROFILE '.claude\company\company.ps1') delegate -Agent antigravity -Model gemini-4-hydrogen-high -Department rnd -Task "rnd-013 modeltest $id" -Prompt $prompt -TimeoutSec 120 *>&1 | ForEach-Object { "$_" }
    "EXITCODE $LASTEXITCODE"
  }
  if (Wait-Job $job -Timeout 180) { $res = Receive-Job $job } else { Stop-Job $job; $res = 'TIMEOUT' }
  Remove-Job $job -Force
  [IO.File]::WriteAllText($file, ($res -join "`n"), (New-Object Text.UTF8Encoding $false))
  "$id done"
}
