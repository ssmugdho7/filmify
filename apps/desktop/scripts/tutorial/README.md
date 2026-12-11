# Filmify Learn production

`lessons.json` holds the scripts, chapter titles, and shot order. Run these commands from `apps/desktop` on a Mac with the dependencies installed. The capture uses an isolated Electron profile, sample media, a simulated mic, and a local fixture for the provider example.

```sh
npm run build
output="$(mktemp -d)"
python3 scripts/tutorial/sources.py "$output/rushes"
uv run scripts/tutorial/narrate.py "$output/voice"
cp "$output/voice/captions-edit.wav" "$output/rushes/Narration.wav"
node scripts/tutorial/capture.cjs "$output/rushes" "$output/recorded"
python3 scripts/tutorial/render.py "$output/recorded" "$output/voice"
```

The scripts also use Python with Pillow, FFmpeg with libvpx and Opus, and FFprobe. The narration dependencies and model revision are pinned in `narrate.py`. The renderer writes the WebM clips, posters, and timing manifest to `shared/learn`.

To export a standalone lesson movie with chapter markers and selectable English subtitles, run `python3 scripts/tutorial/master.py release/Filmify-Editing-Tutorial.mp4`. The release workflow builds it from the bundled clips.
