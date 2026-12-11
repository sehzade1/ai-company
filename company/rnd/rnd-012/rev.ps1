param([string]$Agent,[string]$Role,[string]$Draft,[string]$T,[string]$Tag,[string]$Model='',[string]$Effort='')
$d = '{{HOME}}\.claude\company\rnd\rnd-012'
$spec = Get-Content "$d\tasks\$T.md" -Raw
$code = Get-Content "$d\drafts\$Draft-$T.js" -Raw
$p = "Review this JavaScript implementation against its spec. List only REAL bugs where the code deviates from the spec or crashes (with a concrete failing input and expected vs actual), plus at most 3 minor notes labelled MINOR. Do not rewrite the file. Be concise.`n`n=== SPEC ===`n$spec`n=== CODE ===`n$code"
$h = @{ Command = 'delegate'; Agent = $Agent; Role = $Role; Department = 'rnd'; Task = "rnd-012 review $Tag $T"; TimeoutSec = 400; Prompt = $p }
if ($Model) { $h.Model = $Model }
if ($Effort) { $h.Effort = $Effort }
& '{{HOME}}\.claude\company\company.ps1' @h *> "$d\reviews\$Tag-$T.txt"
