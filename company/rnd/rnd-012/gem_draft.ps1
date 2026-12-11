param([string]$T)
$d = '{{HOME}}\.claude\company\rnd\rnd-012'
$spec = Get-Content "$d\tasks\$T.md" -Raw
$p = "Implement the following task in Node.js (CommonJS, no packages). Follow the spec exactly, including every edge case and error type. Reply with the complete code of the module in ONE ```js code block and nothing else.`n`n$spec"
& '{{HOME}}\.claude\company\company.ps1' delegate -Agent antigravity -Department rnd -Task "rnd-012 gemini draft $T" -Model gemini-4-hydrogen-high -TimeoutSec 400 -Prompt $p *> "$d\logs\gemini-draft-$T.txt"
