param([string]$Mode,[string]$Agent,[string]$Role,[string]$Draft,[string]$T,[string]$Tag,[string]$Model='',[string]$Effort='')
$d = '{{HOME}}\.claude\company\rnd\rnd-012'
$dq = '<DQ>'
$note = "NOTE: the transport strips the double-quote character, so in the text below every double quote is written as <DQ>. Treat <DQ> as the real double-quote character (U+0022). In your reply use real characters (e.g. the JS string '\u0022' or '""'), never <DQ>.`n`n"
$spec = (Get-Content "$d\tasks\$T.md" -Raw).Replace('"',$dq)
if($Mode -eq 'draft'){ $p = $note + "Implement the following task in Node.js (CommonJS, no packages). Follow the spec exactly, including every edge case and error type. Reply with the complete code of the module in ONE ```js code block and nothing else.`n`n$spec" }
else { $code=(Get-Content "$d\drafts\$Draft-$T.js" -Raw).Replace('"',$dq); $p = $note + "Review this JavaScript implementation against its spec. List only REAL bugs where the code deviates from the spec or crashes (with a concrete failing input and expected vs actual), plus at most 3 minor notes labelled MINOR. Do not rewrite the file. Be concise.`n`n=== SPEC ===`n$spec`n=== CODE ===`n$code" }
$h = @{ Command='delegate'; Agent=$Agent; Department='rnd'; Task="rnd-012 v2 $Mode $Tag $T"; TimeoutSec=400; Prompt=$p }
if($Role){$h.Role=$Role}; if($Model){$h.Model=$Model}; if($Effort){$h.Effort=$Effort}
$out = if($Mode -eq 'draft'){"$d\logs\gemini-draft-v2-$T.txt"}else{"$d\reviews\$Tag-v2-$T.txt"}
& '{{HOME}}\.claude\company\company.ps1' @h *> $out
