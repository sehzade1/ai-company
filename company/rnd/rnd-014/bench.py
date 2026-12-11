"""rnd-014: local worker A/B. Gemma 3 12B (Ollama) vs Qwen4-35B-A3B (colibri v2.4.0).
Same prompts, OpenAI-compatible chat endpoints, measures wall time and completion tokens."""
import json, time, urllib.request, sys, pathlib

OUT = pathlib.Path(__file__).parent
ARMS = {
    "gemma3-12b": ("http://127.0.0.1:11434/v1/chat/completions", "gemma3:12b"),
    "qwen4-35b": ("http://127.0.0.1:8000/v1/chat/completions", None),  # id read from /v1/models
    # rnd-015: NVIDIA Nemotron via Ollama
    "nemo-bolt": ("http://127.0.0.1:11434/v1/chat/completions", "nemotron-3.5-bolt:e4b-q4_K_M"),
    "nemo-lightning": ("http://127.0.0.1:11434/v1/chat/completions", "nemotron-3.5-lightning"),
}
TASKS = {
    "tr2en": "Translate this Turkish text into natural English. Output only the translation.\n\n"
             "Projeyi ayrı bir pencerede başlatıyoruz; önce mevcut kodu D:\\Projects altına taşıyıp yol haritası "
             "çıkaracağız. Telefon testleri kullanıcıya kalıyor, çünkü kameranın Wi-Fi ağına bağlanmak gerekiyor.",
    "en2tr": "Aşağıdaki İngilizce metni doğal bir Türkçeye çevir. Sadece çeviriyi yaz.\n\n"
             "The page guard removed eight hidden payloads but missed an injection that was split across two lines. "
             "Treat it as an advisory cleaner, not a security boundary.",
    "summary_tr": "Şu metni Türkçe olarak en fazla 2 cümleyle özetle:\n\n"
                  "Haftalık Claude limiti beş günde yaklaşık 317 dolarlık kullanımla doldu. Maliyetin yüzde 63'ü, "
                  "uzun otonom döngüde büyüyen bağlamı tekrar tekrar okuyan Opus ana oturumundan geliyordu. "
                  "Yeni yapıda döngüyü Sonnet genel müdür yürütüyor, her iş paketi yeni bir oturumda çalışıyor, "
                  "direktörler Gemini oldu ve haftalık 200 dolarlık bir fren eklendi.",
    "code": "Write a Python function `merge_intervals(intervals)` that merges overlapping closed intervals "
            "given as a list of [start, end] pairs and returns them sorted. Output only the code.",
}

def post(url, payload, timeout=900):
    req = urllib.request.Request(url, data=json.dumps(payload).encode("utf-8"),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))

def main():
    arms = sys.argv[1:] or list(ARMS)
    results = []
    for arm in arms:
        url, model = ARMS[arm]
        if model is None:
            with urllib.request.urlopen(url.replace("/chat/completions", "/models")) as r:
                model = json.loads(r.read().decode("utf-8"))["data"][0]["id"]
        for name, prompt in TASKS.items():
            payload = {"model": model, "messages": [{"role": "user", "content": prompt}],
                       "max_tokens": 400, "temperature": 0.2}
            if arm == "qwen4-35b":
                payload["reasoning_effort"] = "off"
            elif arm.startswith("nemo-"):
                payload["reasoning_effort"] = "none"  # Ollama: thinking off, same as the other arms
            t = time.time()
            try:
                r = post(url, payload)
                text = r["choices"][0]["message"]["content"]
                ctoks = r.get("usage", {}).get("completion_tokens")
                err = None
            except Exception as e:
                text, ctoks, err = "", None, repr(e)
            dt = time.time() - t
            results.append({"arm": arm, "task": name, "seconds": round(dt, 1), "completion_tokens": ctoks,
                            "tok_per_s": round(ctoks / dt, 1) if ctoks else None, "error": err, "output": text})
            print(f"{arm:12} {name:11} {dt:6.1f}s tok={ctoks} err={err}", flush=True)
    path = OUT / f"results-{'-'.join(arms)}.json"
    path.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    print("saved", path)

if __name__ == "__main__":
    main()
