"""Lay out the voice takes on a continuous sample clock before delivery."""
from pathlib import Path
import subprocess
import tempfile
import wave

LEAD = .28
RATE = 24000
VOICE_FILTER = (
    "highpass=f=70,acompressor=threshold=0.125:ratio=2:attack=16:release=105,"
    "loudnorm=I=-16:TP=-2:LRA=6,aresample=48000,asetpts=N/SR/TB"
)

def mix_narration(video: Path, output: Path, takes: list[tuple[float, Path]], seconds: float) -> None:
    with tempfile.TemporaryDirectory(prefix="filmify-mix-") as folder:
        mix = Path(folder) / "narration.wav"
        with wave.open(str(mix), "wb") as channel:
            channel.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            cursor = 0
            for start, take in takes:
                silence = round((start + LEAD) * RATE) - cursor
                if silence < 0:
                    raise ValueError(f"Overlapping narration at {take.name}")
                channel.writeframesraw(bytes(silence * 2))
                with wave.open(str(take), "rb") as clip:
                    if (clip.getnchannels(), clip.getsampwidth(), clip.getframerate()) != (1, 2, RATE):
                        raise ValueError(f"Expected mono PCM at 24 kHz in {take.name}")
                    count = clip.getnframes()
                    channel.writeframesraw(clip.readframes(count))
                cursor += silence + count
            channel.writeframesraw(bytes(max(0, round(seconds * RATE) - cursor) * 2))
        subprocess.run([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(video), "-i", str(mix),
            "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", VOICE_FILTER,
            "-ar", "48000", "-c:a", "libopus", "-b:a", "96k", "-t", str(seconds), str(output)
        ], check=True)
