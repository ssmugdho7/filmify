# Filmify Learn production

The English and Bengali courses follow the same 28 chapters. Each version has its own spoken timings and captions. The camera starts with enough context to orient the viewer, follows the highlighted control, and returns to the wider view. When a step contains several recorded UI states, the cut to the next state is timed to the matching spoken phrase. Filmify switches versions at the same step.

Run these commands from `apps/desktop` on a Mac with the dependencies installed. Capture uses a separate Electron profile, original sample artwork, a simulated mic, and a local fixture for the AI provider example. It contains no production project files, recordings, or API keys.

```sh
npm run build
output="$(mktemp -d)"
python3 scripts/tutorial/sources.py "$output/rushes"
uv run scripts/tutorial/narrate.py "$output/en"
node scripts/tutorial/narrate-bn.cjs "$output/bn"
cp "$output/en/captions-edit.wav" "$output/rushes/Narration.wav"
node scripts/tutorial/capture.cjs "$output/rushes" "$output/recorded"
for language in en bn; do
  python3 scripts/tutorial/finale-project.py "$output/finale" "$output/rushes" "$output/$language" "$language"
  CHALCHITRA_EXPORT_JOBS="$output/finale/$language-jobs.json" \
    CHALCHITRA_USER_DATA="$output/finale/profile-$language" node_modules/.bin/electron .
done
export FILMIFY_TUTORIAL_FINALE="$output/finale"
python3 scripts/tutorial/render.py "$output/recorded" "$output/en" en
python3 scripts/tutorial/render.py "$output/recorded" "$output/bn" bn
python3 scripts/tutorial/master.py release/Filmify-Editing-Tutorial.mp4
python3 scripts/tutorial/master.py release/Filmify-Editing-Tutorial-Bangla.mp4 bn
```

Production uses Python with Pillow, Pango for Bengali text shaping, and FFmpeg with VP9 and Opus. The English voice uses Kokoro. The Bengali voice uses Filmify’s Bengali voice worker and caches its pinned ONNX weights for subsequent rendering when `FILMIFY_TUTORIAL_VOICE_PROFILE` points to an existing isolated profile. The app ships the rendered chapters, posters, captions, and transcripts. It does not need those voice models to play the course.

## Coverage

| Editor workflow | Course chapters |
| --- | --- |
| Launch, import, source trim, media-bin actions, view controls, shortcuts | Workspace, Source, Rough cut, Precision |
| Main and overlay track editing, trim, split, delete, undo, duplicate, reorder, grouping, mute and lock | Rough cut, Tracks, Precision |
| Resize, placement, replace, title formatting, stickers, GIF, motion, graphics, editable drawings and freeze frame | Transform, Titles, Graphics, Annotations |
| Templates, hook writing, reusable graphics, Motion Kit, offline sounds, Showcase, and Skills | Assets, Asset Workbench |
| Clip gain, mute, detach audio, fades, SFX, narration import and recording, text-to-speech, ducking, voice effects | Sound, Voice, Precision |
| Caption transcription, manual cues, timing, styles, split and merge, subtitle file export | Captions, Handoff |
| Timed zoom, pan over stills, keyframes, speed curves, transitions, filters, gradients, chroma key and image cutouts | Zoom, Keyframes, Speed, Transitions, Color, Background |
| Inspector controls for logo, carousel, visualizer and cursor effects when the opened project contains those layers or cursor data | Imported layers |
| Script to Video, AI Edit review, per-task provider routing, Token Saver, optional modules and model storage | Assist, Settings, Script |
| Frame rate, canvas size, vertical version, preview, editable save, export settings and presets, stills and subtitling | Format, Delivery, Handoff |
| Full end-to-end playback of the exported landscape edit and the manually reframed vertical Short | Finale |

The final chapter plays actual Filmify MP4 exports made by the editor’s production exporter. Each layout uses the same narration and three cuts for its language, with independent text placement and framing for each format. The sample’s captions and mix are part of the export.
