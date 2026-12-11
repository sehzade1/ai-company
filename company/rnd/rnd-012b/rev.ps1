param([string]$Arm,[string]$Agent,[string]$Role,[string]$Draft,[string]$Effort='')
$root = '{{HOME}}\.claude\company\rnd\rnd-012b'
$T = [regex]::Match($Draft,'T\d').Value
$spec = [IO.File]::ReadAllText("$root\tasks\$T.md", [Text.Encoding]::UTF8)
$code = [IO.File]::ReadAllText("$root\drafts\$Draft.js", [Text.Encoding]::UTF8)
$p = "Review this JavaScript implementation against its spec. You cannot run code; review statically. List only REAL bugs where the code deviates from the spec or crashes (with a concrete failing input and expected vs actual), plus at most 3 minor notes labelled MINOR. Do not rewrite the file. Be concise.`n`n=== SPEC ===`n$spec`n=== CODE ===`n$code"
$pf = "$root\logs\prompt-rev-$Arm-$Draft.txt"
[IO.File]::WriteAllText($pf, $p, (New-Object Text.UTF8Encoding($false)))
$h = @{ Command='delegate'; Agent=$Agent; Role=$Role; Department='rnd'; Task="rnd-012b review $Arm $Draft"; TimeoutSec=500; PromptFile=$pf }
if ($Agent -eq 'antigravity') { $h.Model='gemini-4-hydrogen-high' }
if ($Effort) { $h.Effort=$Effort }
$sw = [Diagnostics.Stopwatch]::StartNew()
& '{{HOME}}\.claude\company\company.ps1' @h *> "$root\reviews\$Arm-$Draft.txt"
"$Arm $Draft $($sw.Elapsed.TotalSeconds)" | Add-Content "$root\reviews\times.txt"
