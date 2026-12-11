"""Render annotated tutorial chapters with a camera, matched narration and editable captions."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import textwrap
from PIL import Image, ImageDraw, ImageFont
from course_audio import LEAD as lead, mix_narration

repo = Path(__file__).resolve().parents[4]
script = Path(__file__).parent
recorded, narrated = map(Path, sys.argv[1:3])
language = sys.argv[3]
if language not in ("en", "bn"):
    raise SystemExit("Choose en or bn.")
course = repo / "shared/learn"
destination = course if language == "en" else course / "bn"
destination.mkdir(parents=True, exist_ok=True)
catalog = json.loads((script / "lessons.json").read_text())
localized = json.loads((script / "lessons-bn.json").read_text()) if language == "bn" else {}
screens = json.loads((recorded / "shots.json").read_text())
labels = json.loads((script / "focus-labels.json").read_text())
phrase_marks = {
    "tracks-group": {"bn": [0, 2, 3]},
    "zoom-zoom": {"bn": [0, 2, 3]},
}
fonts = {weight: next((repo / "shared/assets/fonts").rglob(f"HindSiliguri-{weight}.ttf")) for weight in ("Bold", "Regular")}
width, height = 1920, 1080
view_w, view_h = 1832, 868
view_x, view_y = 44, 78
fps = 30
selected = set(sys.argv[4:])
finale_dir = Path(os.environ["FILMIFY_TUTORIAL_FINALE"]) if os.environ.get("FILMIFY_TUTORIAL_FINALE") else None
group_bn = {"Start":"শুরু করুন", "Build":"এডিট তৈরি", "Advanced":"উন্নত টুল", "Finish":"শেষ ও প্রকাশ"}

def run(*args):
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-filter_complex_threads", "1", *map(str, args)], check=True)

def duration(file):
    result = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(file)], text=True
    )
    return float(result.strip())

def text(image, xy, value, size, color, bold=True, right=False):
    if language == "bn" and any("\u0980" <= ch <= "\u09ff" for ch in value):
        with tempfile.TemporaryDirectory(prefix="filmify-text-") as directory:
            tmp = Path(directory)
            config = tmp / "fonts.conf"
            config.write_text(f'<fontconfig><dir>{fonts["Regular"].parent}</dir><cachedir>{tmp}</cachedir></fontconfig>')
            png = tmp / "text.png"
            style = " Bold" if bold else ""
            subprocess.run(["pango-view", "-q", "--pixels", "--margin=0", "--background=transparent", f"--foreground={color}",
                            f"--font=Hind Siliguri{style} {size}", f"--text={value}", "-o", str(png)],
                           env={**os.environ, "FONTCONFIG_FILE": str(config)}, check=True)
            with Image.open(png) as line:
                box = line.getbbox()
                if box:
                    line = line.crop(box)
                    x, y = xy
                    image.paste(line, (x - (line.width if right else 0), y - line.height // 2), line)
    else:
        draw = ImageDraw.Draw(image)
        font = ImageFont.truetype(str(fonts["Bold" if bold else "Regular"]), size)
        draw.text(xy, value, font=font, fill=color, anchor="rm" if right else "lm")

def plate(chapter, group, lesson_title, step_title, step, count, annotation):
    base = Image.new("RGB", (width, height), "#10231f")
    draw = ImageDraw.Draw(base)
    for y in range(height):
        draw.line((0, y, width, y), fill=(17-y//165, 35-y//106, 31-y//105))
    draw.rectangle((0, 0, 8, height), fill="#83edce")
    draw.rounded_rectangle((32, 16, 215, 62), radius=8, fill="#2b4b43")
    text(base, (50, 41), "FILMIFY LEARN", 25, "#acf3df")
    text(base, (241, 41), lesson_title, 31, "#f4f8f4")
    group_name = group_bn[group] if language == "bn" else group.upper()
    text(base, (1870, 41), f"{group_name}  ·  {chapter:02}", 23, "#abd6ca", right=True)
    draw.rectangle((view_x-2, view_y-2, view_x+view_w+1, view_y+view_h+1), fill="#416359")
    draw.rounded_rectangle((32, 964, 151, 1028), radius=10, fill="#6ae0bc")
    text(base, (49, 998), f"{step:02} / {count:02}", 30, "#10352d")
    text(base, (176, 996), step_title, 38, "#f4f8f4")
    if annotation:
        text(base, (1870, 994), annotation, 26, "#ffd582", right=True)
    for i in range(count):
        left = 34 + i * 57
        draw.rounded_rectangle((left, 1048, left + 49, 1056), radius=3, fill="#80e7cd" if i < step else "#506c63")
    return base

def camera_shot(file, region):
    cap = Image.open(file).convert("RGB")
    # Pad the original screenshot to fit the screen plate without stretching the UI.
    shot_w = math.ceil(cap.height * view_w / view_h / 2) * 2
    if shot_w < cap.width:
        cap.thumbnail((shot_w, cap.height), Image.Resampling.LANCZOS)
    x_pad = (shot_w - cap.width) // 2
    shot = Image.new("RGB", (shot_w, cap.height), "#111917")
    shot.paste(cap, (x_pad, 0))
    if not region:
        return shot, None
    x, y, w, h = (region[k] for k in ("x", "y", "width", "height"))
    left, top = max(x_pad, x + x_pad - 5), max(0, y - 5)
    right, bottom = min(x_pad + cap.width - 1, x + x_pad + w + 5), min(cap.height - 1, y + h + 5)
    if right - left < 3 or bottom - top < 3:
        return shot, None
    draw = ImageDraw.Draw(shot)
    color = "#ffd582"
    draw.rounded_rectangle((left, top, right, bottom), radius=7, outline="#0b1616", width=8)
    draw.rounded_rectangle((left, top, right, bottom), radius=7, outline=color, width=3)
    mark_x, mark_y = min(right - 10, left + 14), top - 12 if top >= 24 else bottom + 13
    if mark_y < shot.height - 10:
        draw.line((mark_x, mark_y, mark_x, top if top >= 24 else bottom), fill=color, width=3)
        draw.ellipse((mark_x-8,mark_y-8,mark_x+8,mark_y+8), fill="#1a2523", outline=color, width=3)
        draw.ellipse((mark_x-2,mark_y-2,mark_x+2,mark_y+2), fill=color)
    zoom = max(1.08, min(2.45, shot.width / ((right-left)*1.4 + 215), shot.height / ((bottom-top)*1.25 + 120)))
    return shot, ((left + right) / 2 / shot.width, (top + bottom) / 2 / shot.height, zoom, x_pad / shot.width)

video_encoder = ("-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "7", "-row-mt", "1",
                 "-threads", "3", "-g", "150", "-crf", "29", "-b:v", "0", "-pix_fmt", "yuv420p", "-an")

def focus_video(base, shot, focus, frames, target, prefix, start=0.18):
    base_file, source_file = prefix.with_suffix(".base.png"), prefix.with_suffix(".screen.png")
    base.save(base_file)
    shot.save(source_file)
    cx, cy, goal, padding = focus or (.5, .5, 1, 0)
    enter = min(16, max(4, frames // 6))
    exit_frames = min(12, max(3, frames // 9))
    hold = min(round(start*fps), frames//8)
    ease_in = f"clip((on-{hold})/{enter},0,1)"
    ease_out = f"clip(({frames}-on)/{exit_frames},0,1)"
    progress = f"min({ease_in},{ease_out})"
    p = f"({progress})*({progress})*(3-2*({progress}))"
    z = f"1+{goal-1:.5f}*({p})"
    border = f"iw*min({padding:.5f},(1-1/zoom)/2)"
    horizontal = f"clip(iw*(0.5+({cx-.5:.5f})*({p}))-iw/zoom/2,{border},iw-iw/zoom-{border})"
    vertical = f"clip(ih*(0.5+({cy-.5:.5f})*({p}))-ih/zoom/2,0,ih-ih/zoom)"
    filters = (f"[1:v]scale=2*iw:2*ih:flags=bicubic,zoompan=z='{z}':x='{horizontal}':y='{vertical}'"
               f":d={frames}:s={view_w}x{view_h}:fps={fps}[desk];[0:v][desk]overlay={view_x}:{view_y}:shortest=1")
    run("-loop", 1, "-framerate", fps, "-i", base_file, "-i", source_file, "-filter_complex", filters,
        "-frames:v", frames, *video_encoder, target)

def motion_video(base, key, count, frames, target, tmp):
    sequence = []
    # These are editor-rendered frames of the transition, title or keyframed effect.
    active = min(frames, max(round(3.5*fps), count*4))
    for i in range(count):
        raw, _ = camera_shot(recorded / f"{key}-{i}.png", None)
        composite = base.copy()
        composite.paste(raw.resize((view_w, view_h), Image.Resampling.LANCZOS), (view_x,view_y))
        frame = tmp / f"{key}-motion-{i}.png"
        composite.save(frame)
        end = round((i + 1) * active / count) if i + 1 < count else frames
        start = round(i * active / count)
        sequence.extend([f"file '{frame.name}'", f"duration {(end-start)/fps:.7f}"])
    sequence.append(f"file '{frame.name}'")
    listing = tmp / f"{key}-motion.txt"
    listing.write_text("\n".join(sequence) + "\n")
    run("-f", "concat", "-safe", 0, "-i", listing, "-vf", f"fps={fps},tpad=stop_mode=clone:stop_duration=1", "-frames:v", frames, *video_encoder, target)

def split_caption(value, start, end):
    letters = 45 if language == "bn" else 56
    lines = textwrap.wrap(value, letters, break_long_words=False, break_on_hyphens=False)
    cues = ["\n".join(lines[i:i+2]) for i in range(0, len(lines), 2)]
    offset, total = start, sum(len(cue) for cue in cues)
    for i, cue in enumerate(cues):
        target = end if i == len(cues)-1 else offset + (end-start)*len(cue)/total
        yield {"start": round(offset, 3), "end": round(target, 3), "text": cue}
        offset = target

def narration(wave, offset):
    timing = json.loads(wave.with_suffix(".json").read_text())
    phrases = timing if isinstance(timing, list) else timing["phrases"]
    return phrases, [cue for phrase in phrases for cue in split_caption(
        phrase["text"], offset+lead+phrase["start"], offset+lead+phrase["end"])]

def finale_source(key):
    if not finale_dir:
        raise ValueError("Set FILMIFY_TUTORIAL_FINALE to the folder with the four Filmify exports.")
    return finale_dir / f"{language}-{key}.mp4"

def finale_playback(source, key, target, prefix):
    """Play the actual Filmify export from beginning to end with its own mix."""
    if key == "wide":
        effects = ["-vf", "fps=30,scale=1920:1080"]
    else:
        background = Image.new("RGB", (width, height), "#101d18")
        d = ImageDraw.Draw(background)
        d.rounded_rectangle((55, 424, 575, 656), 24, fill="#1c3129", outline="#456759", width=2)
        text(background, (91, 484), "9:16", 66, "#9af0d6")
        text(background, (91, 554), "YouTube Shorts", 39, "#f4f8f4")
        text(background, (91, 612), "সম্পূর্ণ এক্সপোর্ট" if language == "bn" else "Finished export", 25, "#a9c8ba")
        d.line((1320, 539, 1485, 539), fill="#456759", width=2)
        text(background, (1510, 539), "ফোনের ফ্রেম" if language == "bn" else "Phone framing", 27, "#a9c8ba")
        screen = prefix.with_suffix(".portrait.png")
        background.save(screen)
        effects = ["-loop", 1, "-framerate", fps, "-i", screen, "-filter_complex",
                   "[0:v]fps=30,scale=-2:1080[short];[1:v][short]overlay=(W-w)/2:0:shortest=1"]
    run("-i", source, *effects, *video_encoder, target)
    narration_file = prefix.with_suffix(".example.wav")
    run("-i", source, "-vn", "-ac", 1, "-ar", 24000, "-c:a", "pcm_s16le", narration_file)
    return narration_file, duration(target)

def render(entry):
    index, lesson = entry
    lesson_id, group, title, bangla, original = lesson
    steps = [(key, *(localized[lesson_id][key] if language == "bn" else (label, script))) for key, label, script in original]
    target = destination / f"{lesson_id}.webm"
    poster = destination / f"{lesson_id}.jpg"
    cached = narrated / f"{lesson_id}-{language}-camera.json"
    dependencies = []
    for key, _, _ in steps:
        name = f"{lesson_id}-{key}"
        dependencies += [narrated / f"{name}.wav", narrated / f"{name}.json"]
        if lesson_id == "finale":
            dependencies.append(finale_source(key))
        else:
            dependencies.extend(recorded / f"{name}-{i}.png" for i in range(len(screens[name])))
    fingerprint = sha256(Path(__file__).read_bytes() + (script / "course_audio.py").read_bytes() + json.dumps((lesson, steps, labels, [x.stat().st_mtime_ns for x in dependencies])).encode()).hexdigest()
    if cached.exists() and target.exists() and poster.exists():
        prior = json.loads(cached.read_text())
        if prior["fingerprint"] == fingerprint:
            return prior["lesson"]
    item = {"id": lesson_id, "group": group, "title": title, "bn": bangla, "steps": []}
    lesson_title = bangla if language == "bn" else title
    with tempfile.TemporaryDirectory(prefix=f"filmify-shot-{lesson_id}-") as folder:
        tmp = Path(folder)
        segments = []
        takes = []
        offset = 0.0
        for number, (key, step, spoken) in enumerate(steps, 1):
            clip = f"{lesson_id}-{key}"
            wave = narrated / f"{clip}.wav"
            if lesson_id == "finale":
                source = finale_source(key)
                poster_frame = tmp / f"{key}-still.png"
                run("-ss", 1.4, "-i", source, "-frames:v", 1, poster_frame)
                regions = [None]
            else:
                regions = screens[clip]
            hints = labels.get(clip, [])
            frames = math.ceil((duration(wave) + lead + .47) * fps)
            length = frames / fps
            phrases, captions = narration(wave, offset)
            out = tmp / f"{key}-step.webm"
            base = plate(index+1, group, lesson_title, step, number, len(steps), "  ›  ".join(hints))
            if lesson_id == "finale":
                image = Image.open(poster_frame).convert("RGB")
                image.thumbnail((view_w-40, view_h-34), Image.Resampling.LANCZOS)
                base.paste(image, (view_x+(view_w-image.width)//2,view_y+(view_h-image.height)//2))
                if number == 1:
                    base.save(poster, quality=90)
                plate_file = tmp / f"{key}-intro.png"
                base.save(plate_file)
                run("-loop", 1, "-framerate", fps, "-i", plate_file, "-frames:v", frames, *video_encoder, out)
            elif len(regions) > 2 and not any(regions):
                motion_video(base, clip, len(regions), frames, out, tmp)
            else:
                if number == 1:
                    still = base.copy()
                    raw, _ = camera_shot(recorded / f"{clip}-0.png", regions[0])
                    still.paste(raw.resize((view_w, view_h), Image.Resampling.LANCZOS), (view_x,view_y))
                    still.save(poster, quality=89)
                shots = []
                start = 0
                # With multiple recorded UI states, cut on the corresponding spoken phrase.
                for i, area in enumerate(regions):
                    count = len(regions)
                    anchors = phrase_marks.get(clip, {}).get(language, list(range(count)))
                    next_phrase = anchors[i+1] if i+1 < len(anchors) else i+1
                    end = frames if i+1 == count else round(
                        (phrases[next_phrase]["start"]+lead-.23)*fps if next_phrase < len(phrases) else (i+1)*frames/count
                    )
                    end = frames if i+1 == count else min(frames-(count-i-1)*18, max(start+18, end))
                    shot, focus = camera_shot(recorded / f"{clip}-{i}.png", area)
                    path = tmp / f"{key}-focus-{i}.webm"
                    step_base = plate(index+1, group, lesson_title, step, number, len(steps), hints[min(i,len(hints)-1)] if hints else "")
                    focus_video(step_base, shot, focus, end-start, path, tmp / f"{key}-plate-{i}", .14 if i else .22)
                    start = end
                    shots.append(f"file '{path.name}'")
                playlist = tmp / f"{key}-shots.txt"
                playlist.write_text("\n".join(shots) + "\n")
                run("-f", "concat", "-safe", 0, "-i", playlist, "-c", "copy", out)
            step_start = offset
            takes.append((offset, wave))
            offset += length
            segments.extend([f"file '{out.name}'", f"duration {length:.7f}"])
            result = {}
            if lesson_id == "finale":
                playback = tmp / f"{key}-play.webm"
                example_audio, playback_length = finale_playback(source, key, playback, tmp / key)
                result["playbackStart"] = round(offset, 3)
                takes.append((offset-lead, example_audio))
                offset += playback_length
                segments.extend([f"file '{playback.name}'", f"duration {playback_length:.7f}"])
            item["steps"].append({"title":step, "start":round(step_start,3), "end":round(offset,3),
                                  "spoken":spoken, "captions":captions, **result})
        listing = tmp / "concat.txt"
        listing.write_text("\n".join(segments) + "\n")
        visual = tmp / "chapter.webm"
        run("-f", "concat", "-safe", 0, "-i", listing, "-c", "copy", visual)
        mix_narration(visual, target, takes, offset)
        item["duration"] = round(duration(target), 3)
    cached.write_text(json.dumps({"fingerprint":fingerprint,"lesson":item}, ensure_ascii=False), encoding="utf8")
    print(f"{language} {lesson_id}  {item['duration']:.2f}s  {target.stat().st_size / 1e6:.2f} MB", flush=True)
    return item

with ThreadPoolExecutor(max_workers=int(os.environ.get("FILMIFY_RENDER_JOBS", "3"))) as batch:
    manifest = list(batch.map(render, (entry for entry in enumerate(catalog) if not selected or entry[1][0] in selected)))
manifest_path = course / ("course.json" if language == "en" else "course-bn.json")
if selected:
    old = json.loads(manifest_path.read_text()) if manifest_path.exists() else []
    index = {lesson["id"]: lesson for lesson in old + manifest}
    manifest = [index[lesson[0]] for lesson in catalog if lesson[0] in index]
manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+"\n", encoding="utf8")
