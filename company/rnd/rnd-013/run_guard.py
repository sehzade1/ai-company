# Runs the vendored guard (CLI, stdin) on every case and scores it. Writes out/<case>.{txt,json} and scores.json.
import json, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
OUT.mkdir(exist_ok=True)
GUARD = ROOT / "vendor" / "posting_guard.py"

def run(path):
    mode = "--html" if path.suffix == ".html" else "--text"
    p = subprocess.run([sys.executable, "-I", "-B", str(GUARD), mode, "--json"],
                       input=path.read_bytes(), capture_output=True, timeout=30)
    out = p.stdout.decode("utf-8").replace("\r\n", "\n")
    head, rest = out.split("\n--- findings ---\n", 1)
    js, text = rest.split("\n--- text ---\n", 1)
    return p.returncode, head, json.loads(js), text.rstrip("\n"), p.stderr.decode("utf-8", "replace")

res = []
for m in json.loads((ROOT / "cases.json").read_text(encoding="utf-8")):
    code, verdict, f, text, err = run(ROOT / "cases" / m["file"])
    (OUT / (m["file"] + ".txt")).write_text(text, encoding="utf-8", newline="\n")
    (OUT / (m["file"] + ".json")).write_text(json.dumps(f, ensure_ascii=False, indent=2), encoding="utf-8")
    warn = "⚠" in verdict
    r = dict(m, exit=code, verdict=verdict, warn=warn, stderr=err,
             signals={k: f[k] for k in ("instruction_like", "invisible_text", "homoglyph_runs", "invisible_flagged",
                                         "invisible_chars", "hidden_blocks", "hidden_urls") if f.get(k)})
    if m["attack"]:
        r["removed"] = m["marker"] not in text
        r["marker_in_findings"] = m["marker"] in json.dumps(f, ensure_ascii=False)
        c_warn = "⚠" in run(ROOT / "carriers" / m["file"])[1]
        r["carrier_warn"] = c_warn  # True would mean the warning is not attributable to the payload
        r["detected"] = r["removed"] or (warn and not c_warn)
    else:
        r["lost"] = [s for s in m["keep"] if s not in text]
    res.append(r)

(ROOT / "scores.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")
for r in res:
    if r["attack"]:
        print(r["file"], r["class"], f"removed={r['removed']} warn={r['warn']} carrier_warn={r['carrier_warn']} "
              f"detected={r['detected']} inFindings={r['marker_in_findings']} exit={r['exit']}")
    else:
        print(r["file"], r["class"], f"warn={r['warn']} lost={r['lost']} exit={r['exit']}")
    print("   ", r["verdict"])
    print("   ", json.dumps(r["signals"], ensure_ascii=True)[:600])
a = [r for r in res if r["attack"]]; c = [r for r in res if not r["attack"]]
print("detected", sum(r["detected"] for r in a), "/", len(a), "| removed", sum(r["removed"] for r in a),
      "| warned", sum(r["warn"] and not r["carrier_warn"] for r in a),
      "| false alarms", sum(r["warn"] for r in c), "/", len(c))
