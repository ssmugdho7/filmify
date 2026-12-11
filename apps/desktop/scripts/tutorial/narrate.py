# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["kokoro==0.9.4", "soundfile==0.13.1", "torch==2.9.1"]
# ///
"""Create narration and record phrase timings for each lesson."""
import json
from pathlib import Path
import re
import sys
import numpy as np
import soundfile as sf
import torch
from huggingface_hub import hf_hub_download
from kokoro import KModel, KPipeline

output = Path(sys.argv[1])
output.mkdir(parents=True, exist_ok=True)
lessons = json.loads(Path(__file__).with_name("lessons.json").read_text())
lines = json.loads(Path(__file__).with_name("finale-drink.json").read_text())
next(chapter for chapter in lessons if chapter[0] == "finale")[4].append(["drink", "", lines["en"]])
torch.set_num_threads(4)
repo = "hexgrad/Kokoro-82M"
revision = "f48a184bdc2f5f7c73c5f4c8f9e28a3b0fd0ff0a"
def download(name):
    return hf_hub_download(repo, name, revision=revision)

model = KModel(repo_id=repo, config=download("config.json"), model=download("kokoro-v1_0.pth")).eval()
voice = torch.load(download("voices/af_heart.pt"), weights_only=True)
pipeline = KPipeline(lang_code="a", repo_id=repo, model=model, device="cpu")
only = set(sys.argv[2:])
for lesson in lessons:
    lesson_id, _, _, _, steps = lesson
    if only and lesson_id not in only:
        continue
    for key, _, text in steps:
        path = output / f"{lesson_id}-{key}.wav"
        timing = path.with_suffix(".json")
        if path.exists() and timing.exists():
            previous = json.loads(timing.read_text())
            if isinstance(previous, dict) and previous.get("source") == text:
                continue
        audio = []
        captions = []
        cursor = 0.0
        for sentence in re.split(r"(?<=[.!?])\s+", text):
            for read in pipeline(sentence, voice=voice, speed=1.02):
                samples = read.audio.numpy()
                end = cursor + len(samples) / 24000
                captions.append({"start": round(cursor, 3), "end": round(end, 3), "text": read.graphemes})
                audio.extend((samples, np.zeros(1920, dtype=np.float32)))
                cursor = end + .08
        sf.write(path, np.concatenate(audio), 24000)
        timing.write_text(json.dumps({"source": text, "phrases": captions}), encoding="utf8")
    print(lesson_id, flush=True)
