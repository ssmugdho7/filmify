"""Chalchitra Studio local voice cloning sidecar.

Started by the app with uv, which installs the engine's packages into its own cache the first time:

    uv run --python 3.11 --with <packages> voice_server.py --engine omnivoice|chatterbox

Protocol (one JSON object per line):
  app -> stdin:   {"id": "1", "text": "...", "ref_audio": "/path/ref.wav", "ref_text": "...", "language": "bn", "out": "/path/out.wav"}
  stdout -> app:  {"ready": true, "engine": "...", "device": "..."}            once the model is loaded
                  {"id": "1", "ok": true, "path": "/path/out.wav", "seconds": 3.2}
                  {"id": "1", "ok": false, "error": "..."}
Everything else (download progress, warnings) goes to stderr. Nothing here opens a network port.

Engines:
  omnivoice   k2-fsa/OmniVoice. Code Apache-2.0, model weights CC BY-NC: personal use only. Speaks Bangla.
  chatterbox  Resemble AI Chatterbox Multilingual (MIT). 23 languages, no Bangla.
"""
import argparse
import json
import sys


def log(*parts):
    print(*parts, file=sys.stderr, flush=True)


def reply(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def pick_device(torch):
    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) is not None and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def load_omnivoice(torch, device):
    import soundfile as sf
    from omnivoice import OmniVoice

    model = OmniVoice.from_pretrained(
        "k2-fsa/OmniVoice",
        device_map="cuda:0" if device == "cuda" else device,
        dtype=torch.float16 if device != "cpu" else torch.float32,
    )

    def speak(req):
        kwargs = {"text": req["text"], "ref_audio": req["ref_audio"]}
        if req.get("ref_text"):
            kwargs["ref_text"] = req["ref_text"]
        audio = model.generate(**kwargs)  # a list of 1-D float arrays at 24 kHz
        sf.write(req["out"], audio[0], 24000)
        return len(audio[0]) / 24000

    return speak


CHATTERBOX_LANGS = {"ar", "da", "de", "el", "en", "es", "fi", "fr", "he", "hi", "it", "ja", "ko", "ms", "nl", "no", "pl", "pt", "ru", "sv", "sw", "tr", "zh"}


def load_chatterbox(torch, device):
    import torchaudio as ta
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    model = ChatterboxMultilingualTTS.from_pretrained(device=device, t3_model="v3")

    def speak(req):
        lang = (req.get("language") or "en")[:2].lower()
        if lang not in CHATTERBOX_LANGS:
            raise ValueError(f"Chatterbox cannot speak '{lang}'. Use OmniVoice or ElevenLabs for this language.")
        wav = model.generate(req["text"], language_id=lang, audio_prompt_path=req["ref_audio"])
        ta.save(req["out"], wav, model.sr)
        return wav.shape[-1] / model.sr

    return speak


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", choices=["omnivoice", "chatterbox"], required=True)
    ap.add_argument("--check", action="store_true", help="load the model and exit (used for setup)")
    args = ap.parse_args()

    import torch

    device = pick_device(torch)
    log(f"loading {args.engine} on {device}")
    speak = (load_omnivoice if args.engine == "omnivoice" else load_chatterbox)(torch, device)
    reply({"ready": True, "engine": args.engine, "device": device})
    if args.check:
        return

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req = {}
        try:
            req = json.loads(line)
            seconds = speak(req)
            reply({"id": req.get("id"), "ok": True, "path": req["out"], "seconds": seconds})
        except Exception as e:  # report and keep serving
            reply({"id": req.get("id"), "ok": False, "error": f"{type(e).__name__}: {e}"})


if __name__ == "__main__":
    main()
