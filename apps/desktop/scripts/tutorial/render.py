"""Assemble the recorded UI steps, narration and captions into an offline course."""
from concurrent.futures import ThreadPoolExecutor
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import textwrap
from PIL import Image, ImageDraw, ImageFont

repo = Path(__file__).resolve().parents[4]
script = Path(__file__).parent
recorded, narrated = map(Path, sys.argv[1:3])
destination = repo / "shared/learn"
destination.mkdir(parents=True, exist_ok=True)
catalog = json.loads((script / "lessons.json").read_text())
screens = json.loads((recorded / "shots.json").read_text())
font_root = repo / "shared/assets/fonts"
fonts = {name: str(next(font_root.rglob(f"HindSiliguri-{name}.ttf"))) for name in ("Bold", "Regular")}
video_size = (1440, 810)
fps = 15

def run(*args):
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *map(str, args)], check=True)

def duration(file):
    return float(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(file)], text=True
    ).strip())

def font(size, name="Bold"):
    return ImageFont.truetype(fonts[name], size)

def graphic(raw, area, index, group, title, step, number, count, *, cover=False):
    image = Image.new("RGB", video_size, "#101e1b")
    d = ImageDraw.Draw(image)
    for y in range(video_size[1]):
        d.line((0,y,1440,y), fill=(18-y//92, 36-y//82, 32-y//84))
    d.rectangle((0,0,8,810), fill="#78dec9")
    d.text((34, 29), "FILMIFY LEARN", font=font(23), fill="#92e7d5", anchor="lm")
    d.text((258, 29), title, font=font(28), fill="#f4f9f4", anchor="lm")
    d.text((1406, 29), f"{group.upper()}   /   CHAPTER {index+1:02}", font=font(19), fill="#abd1c7", anchor="rm")
    d.line((32,56,1408,56), fill="#405e55", width=1)
    raw = raw.convert("RGB")
    size = (1152, 680)
    x, y = (144, 65)
    d.rounded_rectangle((x-2, y-2, x+size[0]+1, y+size[1]+1), radius=4, fill="#547066")
    image.paste(raw.resize(size, Image.Resampling.LANCZOS), (x,y))
    if area:
        scale_x, scale_y = size[0]/raw.width, size[1]/raw.height
        ax = x + area["x"]*scale_x
        ay = y + area["y"]*scale_y
        w, h = area["width"]*scale_x, area["height"]*scale_y
        if w > 2 and h > 2:
            d.rounded_rectangle((ax-4, ay-4, ax+w+4, ay+h+4), radius=6, outline="#ffc766", width=3)
            if w < 220 and h < 42:
                d.polygon([(ax+w+6,ay+h/2),(ax+w+18,ay+h/2-7),(ax+w+18,ay+h/2+7)], fill="#ffc766")
    if cover:
        d.rounded_rectangle((46, 480, 860, 717), radius=17, fill="#142d26", outline="#69c8b2", width=2)
        d.text((77, 525), f"{index+1:02}   /   BREW BETTER COFFEE", font=font(25), fill="#8ee6d1", anchor="lm")
        d.multiline_text((75, 557), "\n".join(textwrap.wrap(title, 31)), font=font(48), fill="white", spacing=0)
    d.text((34, 778), f"{number:02} / {count:02}", font=font(22), fill="#a4dfd1", anchor="lm")
    d.text((130, 778), step, font=font(25), fill="#f2f7f4", anchor="lm")
    for n in range(count):
        end = 1405 - (count - 1 - n)*37
        d.rounded_rectangle((end-30,773,end,780), radius=3, fill=("#75d9bf" if n < number else "#486158"))
    return image

def slice_caption(text, start, end):
    lines = textwrap.wrap(text, 64, break_long_words=False)
    cues = ["\n".join(lines[i:i+2]) for i in range(0, len(lines), 2)]
    offset, total = start, sum(len(cue) for cue in cues)
    for index, cue in enumerate(cues):
        target = end if index == len(cues)-1 else offset + (end-start)*len(cue)/total
        yield {"start": round(offset, 3), "end": round(target, 3), "text": cue}
        offset = target

def render(entry):
    index, lesson = entry
    lesson_id, group, title, bangla, steps = lesson
    cached = narrated / f"{lesson_id}-mux.json"
    target = destination / f"{lesson_id}.webm"
    dependencies = [script / "lessons.json", Path(__file__)]
    for key, _, _ in steps:
        dependencies.extend([narrated / f"{lesson_id}-{key}.wav", *recorded.glob(f"{lesson_id}-{key}-*.png")])
    if cached.exists() and target.exists() and all(cached.stat().st_mtime > file.stat().st_mtime for file in dependencies):
        return json.loads(cached.read_text())
    item = {"id": lesson_id, "group": group, "title": title, "bn": bangla, "steps": []}
    with tempfile.TemporaryDirectory(prefix=f"filmify-{lesson_id}-") as folder:
        tmp = Path(folder)
        files = []
        offset = 0
        for number, (key, step, spoken) in enumerate(steps, 1):
            clip = f"{lesson_id}-{key}"
            wave = narrated / f"{clip}.wav"
            regions = screens[clip]
            length = math.ceil((duration(wave) + 0.75) * fps) / fps
            first = 0.28
            sentences = json.loads(wave.with_suffix(".json").read_text())
            captions = [cue for sentence in sentences for cue in slice_caption(sentence["text"], offset+first+sentence["start"], offset+first+sentence["end"])]
            sequence = []
            for take, bounds in enumerate(regions):
                with Image.open(recorded / f"{clip}-{take}.png") as shot:
                    frame = graphic(shot, bounds, index, group, title, step, number, len(steps))
                    if number == 1 and take == 0:
                        graphic(shot, bounds, index, group, title, step, number, len(steps), cover=True).save(destination / f"{lesson_id}.jpg", quality=84)
                    raster = tmp / f"{key}-{take}.png"
                    frame.save(raster)
                sequence.extend([f"file '{raster.name}'", f"duration {(length / len(regions)):.6f}"])
            sequence.append(f"file '{raster.name}'")
            visual = tmp / f"{key}-video.txt"
            visual.write_text("\n".join(sequence) + "\n")
            out = tmp / f"{key}.webm"
            run("-f", "concat", "-safe", 0, "-i", visual, "-i", wave, "-map", "0:v", "-map", "1:a",
                "-vf", f"fps={fps},format=yuv420p", "-af", "adelay=280,apad", "-t", length,
                "-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", 7, "-row-mt", 1, "-threads", 2,
                "-g", 30, "-crf", 28, "-b:v", 0, "-c:a", "libopus", "-b:a", "48k", "-ar", "48000", out)
            length = duration(out)
            files.append(f"file '{out.name}'")
            item["steps"].append({"title":step, "start":round(offset,3), "end":round(offset+length,3), "spoken":spoken, "captions":captions})
            offset += length
        listing = tmp / "concat.txt"
        listing.write_text("\n".join(files)+"\n")
        run("-f", "concat", "-safe", 0, "-i", listing, "-c:v", "copy",
            "-af", "loudnorm=I=-16:TP=-2:LRA=7", "-ar", "48000", "-c:a", "libopus", "-b:a", "48k", target)
        item["duration"] = round(duration(target), 3)
    print(f"{lesson_id}  {item['duration']:.2f}s  {target.stat().st_size / 1e6:.2f} MB", flush=True)
    cached.write_text(json.dumps(item, ensure_ascii=False), encoding="utf8")
    return item

only = set(sys.argv[3:])
with ThreadPoolExecutor(max_workers=3) as batch:
    manifest = list(batch.map(render, (entry for entry in enumerate(catalog) if not only or entry[1][0] in only)))
if not only:
    (destination / "course.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+"\n", encoding="utf8")
