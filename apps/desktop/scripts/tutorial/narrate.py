# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["kokoro==0.9.4", "soundfile==0.13.1", "torch==2.9.1"]
# ///
"""Create narration and record phrase timings for each lesson."""
import json
from pathlib import Path
import sys
import numpy as np
import soundfile as sf
import torch
from huggingface_hub import hf_hub_download
from kokoro import KModel, KPipeline

output = Path(sys.argv[1])
output.mkdir(parents=True, exist_ok=True)
lessons = json.loads(Path(__file__).with_name("lessons.json").read_text())
torch.set_num_threads(4)
repo = "hexgrad/Kokoro-82M"
revision = "f48a184bdc2f5f7c73c5f4c8f9e28a3b0fd0ff0a"
def download(name):
    return hf_hub_download(repo, name, revision=revision)

model = KModel(repo_id=repo, config=download("config.json"), model=download("kokoro-v1_0.pth")).eval()
voice = torch.load(download("voices/af_heart.pt"), weights_only=True)
pipeline = KPipeline(lang_code="a", repo_id=repo, model=model, device="cpu")
for lesson in lessons:
    lesson_id, _, _, _, steps = lesson
    for key, _, text in steps:
        path = output / f"{lesson_id}-{key}.wav"
        if path.exists():
            continue
        audio = []
        captions = []
        cursor = 0.0
        for read in pipeline(text, voice=voice, speed=1.02):
            samples = read.audio.numpy()
            end = cursor + len(samples) / 24000
            captions.append({"start": round(cursor, 3), "end": round(end, 3), "text": read.graphemes})
            audio.append(samples)
            cursor = end
        sf.write(path, np.concatenate(audio), 24000)
        path.with_suffix(".json").write_text(json.dumps(captions), encoding="utf8")
    print(lesson_id, flush=True)
