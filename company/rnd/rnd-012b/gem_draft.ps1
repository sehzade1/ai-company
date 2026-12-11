param([string]$N,[string]$T)
$root = '{{HOME}}\.claude\company\rnd\rnd-012b'
$spec = [IO.File]::ReadAllText("$root\tasks\$T.md", [Text.Encoding]::UTF8)
$p = "Implement the following task in Node.js (CommonJS, no packages). Follow the spec exactly, including every edge case, error type and output format. Reply with the complete code of the module in ONE ``````js code block and nothing else.`n`n$spec"
$pf = "$root\logs\prompt-draft-$T.txt"
[IO.File]::WriteAllText($pf, $p, (New-Object Text.UTF8Encoding($false)))
$sw = [Diagnostics.Stopwatch]::StartNew()
& '{{HOME}}\.claude\company\company.ps1' delegate -Agent antigravity -Department rnd -Task "rnd-012b gemini draft d$N $T" -Model gemini-4-hydrogen-high -TimeoutSec 500 -PromptFile $pf *> "$root\logs\gemini-draft-d$N-$T.txt"
"$N $T $($sw.Elapsed.TotalSeconds)" | Add-Content "$root\logs\gemini-draft-times.txt"
