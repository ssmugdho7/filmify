# Chalchitra Studio — desktop app (macOS + Windows)

The cross-platform version of Chalchitra Studio: Electron + React + TypeScript. It reads and writes the same project
files as the native macOS app (`../../Chalchitra`) and uses the same templates, styles, fonts, sounds and strings from
[`../../shared`](../../shared/README.md). Plan and milestones: [`docs/CROSS_PLATFORM_PLAN.md`](../../docs/CROSS_PLATFORM_PLAN.md).

## What's inside

Open the app and **Home** asks what you want to make: Ad, Reel/Short, YouTube, Tutorial, Music video, Captions, Edit a
video or Voice-over. You can also type a wish ("a tiktok for my shop", "বিজ্ঞাপন বানাতে চাই"). Each choice shows 3–5 steps
and tips, and **Start** opens the right page set up for it. The left bar has every page: Ad Maker, Editor, Record,
Captions, Voice, Music Video, Brand Kit, Learn and Settings.

The **Editor** keeps the everyday tools in one row:

- Split, Delete (closes the gap), Speed, Zoom (presets or zoom to a spot), Text, Hook ideas
- Stickers & GIFs, Transitions (with "Apply to all"), Motion graphics
- Audio, Voice (record at the playhead, clean up, effects, text to speech), Captions
- Filters, Canvas, Background, Undo/Redo

Selecting a clip shows its own tools. The first visit runs a short guided tour on a sample project. Replay it, or any
single feature, from **?** or **Learn**. Shortcuts: S split, Delete, Space play, Ctrl/⌘ + scroll zooms the timeline,
? shows them all.

| Home | Editor | Ad Maker |
|---|---|---|
| ![Home](../../docs/screenshots/en-02-home-howto.png) | ![Editor](../../docs/screenshots/en-05-zoom.png) | ![Ad Maker](../../docs/screenshots/en-13-ad-templates.png) |
| ![হোম](../../docs/screenshots/bn-01-home.png) | ![ট্যুর](../../docs/screenshots/bn-03-tour-preview.png) | ![শিখুন](../../docs/screenshots/bn-20-learn.png) |

Every page in both languages: [`docs/screenshots`](../../docs/screenshots/). Usability review with click counts:
[`docs/UX_REVIEW.md`](../../docs/UX_REVIEW.md). Refresh the screenshots with `npm run build && node scripts/screenshots.cjs`.

**My Voices** clones a voice once so every voice-over, ad and script can use it:

| Engine | Runs | Allowed use | Bangla |
|---|---|---|---|
| ElevenLabs | cloud, with your key | per your ElevenLabs plan | ✓ |
| OmniVoice | this computer, free | **personal use only** (model is CC BY-NC) | ✓ |
| Chatterbox | this computer, free | commercial use OK (MIT) | — |

Before anything is cloned, the app needs a consent tick ("my own voice" or "written permission"), which is stored
with the voice. Each engine's licence badge shows on the voice and in every voice picker. "Check clarity" speaks a test
sentence and has the on-device Whisper write down what it hears, then scores the match (1 − character error rate).
The free engines run as a Python sidecar ([`sidecar/voice_server.py`](sidecar/voice_server.py)) started with
[uv](https://docs.astral.sh/uv/). Install uv yourself; the app downloads an engine (3–4 GB, once) only when you press
**Set up**. Deleting an ElevenLabs voice also deletes it from your ElevenLabs account. To check a local engine for
real: `npm run build && node scripts/voice-check.cjs <reference.wav> omnivoice bn`.

The tour steps live in [`shared/tours/tours.json`](../../shared/tours/tours.json) (English + Bangla), so the text
can be changed without touching code.

## Run it

Requirements: Node 22+.

```bash
npm ci
npm run dev          # the app with hot reload
npm run build && npm start
```

If your npm blocks install scripts and Electron didn't download, run `node node_modules/electron/install.js`.

## Test it

```bash
npm run typecheck
npm test             # unit tests: project files, timing, speed ramps, ducking, fonts, text wrapping
npm run test:export  # builds, exports real MP4s and checks them, then clicks through the everyday tasks and the tour
```

`test:export` writes `export-report.json` (encoder used, time taken). With `ffprobe` installed it also checks the
files with it.

## Build installers

```bash
npm run dist:mac     # .dmg for Apple Silicon and Intel (release/)
npm run dist:win     # .exe installer for x64 and arm64 (build on Windows)
```

The installers are unsigned for now, so macOS Gatekeeper and Windows SmartScreen will warn on first open.

## How it works

| Part | Where |
|---|---|
| Project model, same JSON as the Swift app | `src/renderer/src/engine/model.ts` |
| Keyframes, speed ramps, layer order | `src/renderer/src/engine/timing.ts` |
| Frame renderer (Canvas 2D), used by preview, export and frame export | `src/renderer/src/engine/render.ts` |
| MP4 export: WebCodecs (system H.264 encoder) + mediabunny, AAC sound mixed with Web Audio | `src/renderer/src/engine/exporter.ts`, `audio.ts` |
| Local files served to the window with byte ranges (`media://`) | `src/main/index.ts` |
| Editor UI | `src/renderer/src/ui` |

Video is encoded with the operating system's hardware H.264 encoder (VideoToolbox on macOS, Media Foundation on
Windows) where there is one, and Chromium's built-in encoder otherwise. No GPL code is included.
