"""Build the standalone full tutorial with MP4 chapter markers and captions."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile

course = Path(__file__).resolve().parents[4] / "shared/learn"
bengali = len(sys.argv) > 2 and sys.argv[2] == "bn"
lessons = json.loads((course / ("course-bn.json" if bengali else "course.json")).read_text(encoding="utf8"))
clips = course / "bn" if bengali else course
assert lessons, "No tutorial chapters"
lang = "ben" if bengali else "eng"
target = Path(sys.argv[1]).resolve()
target.parent.mkdir(parents=True, exist_ok=True)

def timestamp(ms):
    whole, millis = divmod(ms, 1000)
    minutes, seconds = divmod(whole, 60)
    hours, minutes = divmod(minutes, 60)
    return f"{hours:02}:{minutes:02}:{seconds:02},{millis:03}"

def quoted(path):
    return "'" + path.as_posix().replace("'", "'\\''") + "'"

with tempfile.TemporaryDirectory(prefix="filmify-course-") as work:
    tmp = Path(work)
    clip_list, metadata, subtitles = [], [";FFMETADATA1", "title=Brew better coffee with Filmify"], []
    start = 0
    index = 1
    for lesson in lessons:
        clip_list.append(f"file {quoted(clips / (lesson['id'] + '.webm'))}")
        end = start + round(lesson["duration"] * 1000)
        metadata.extend(["[CHAPTER]", "TIMEBASE=1/1000", f"START={start}", f"END={end}", f"title={lesson['bn' if bengali else 'title']}"])
        for step in lesson["steps"]:
            for caption in step["captions"]:
                a, b = (timestamp(start + round(caption[k] * 1000)) for k in ("start", "end"))
                subtitles.append(f"{index}\n{a} --> {b}\n{caption['text']}\n")
                index += 1
        start = end
    (tmp / "clips.txt").write_text("\n".join(clip_list) + "\n", encoding="utf8")
    (tmp / "chapters.txt").write_text("\n".join(metadata) + "\n", encoding="utf8")
    (tmp / "captions.srt").write_text("\n".join(subtitles), encoding="utf8")
    subprocess.run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "warning", "-f", "concat", "-safe", "0", "-i", str(tmp / "clips.txt"),
        "-f", "ffmetadata", "-i", str(tmp / "chapters.txt"), "-i", str(tmp / "captions.srt"),
        "-map", "0:v", "-map", "0:a", "-map", "2:s", "-map_metadata", "1", "-map_chapters", "1",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k",
        "-af", "aresample=async=1000:first_pts=0,asetpts=N/SR/TB",
        "-c:s", "mov_text", "-metadata:s:s:0", f"language={lang}", "-metadata:s:a:0", f"language={lang}", "-disposition:s:0", "0", "-movflags", "+faststart", str(target)
    ], check=True)
