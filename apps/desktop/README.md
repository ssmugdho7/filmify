# Filmify — desktop app (macOS + Windows)

The cross-platform version of Filmify: Electron + React + TypeScript. It reads and writes the same project
files as the native macOS app (`../../Chalchitra`) and uses the same templates, styles, fonts, sounds and strings from
[`../../shared`](../../shared/README.md). Plan and milestones: [`docs/CROSS_PLATFORM_PLAN.md`](../../docs/CROSS_PLATFORM_PLAN.md).

## What's inside

Open the app and **Home** asks what you want to make: Ad, Reel/Short, YouTube, Tutorial, Music video, Captions, Edit a
video or Voice-over. You can also type a wish ("a tiktok for my shop", "বিজ্ঞাপন বানাতে চাই"). Each choice shows 3–5 steps
and tips, and **Start** opens the right page set up for it. The left bar has every page: Create Content, Ad Maker, Editor, Record,
Captions, Voice, Music Video, Brand Kit, Learn and Settings.

**Create content** builds editable videos from notes or a script using 12 built-in genre presets. Pick a
9:16 Reel (15–60 seconds) or a 16:9 video (2–5 minutes), then add photos, clips, captions, music or narration.
The presets and built-in voices use zero model tokens. A configured AI writer can draft the script in one
optional request, and cloud narration uses the selected provider. Bangla narration requires a Bangla-capable voice.

In **Review scenes**, see the opening, on-screen wording and proposed footage before generating. **Fit the material**
limits holds around narration and keeps a medium video within its two-minute minimum. Use **Keep exact length**
when you have planned footage or pauses for the remaining time. The finished timeline opens in the Editor.
Islamic Content starts with music off and uses the creator's supplied sources. Storytelling uses a hook, turning
point and payoff. The ten presets with view counts are ranked by the public top-five view totals per category in [TrendReport’s December 6,
2026 U.S. YouTube chart](https://trendreport.com/charts/2026-12-06/). These are cumulative video view counts.
Categories can overlap, and one large upload can dominate a category. The chart is a sample from YouTube.
[Meta’s Reels report](https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/) provides
platform context for making original videos for Facebook.

**Token Saver** is off by default. Enable it in Settings or next to the AI draft button in Create Content.
It keeps Home suggestions and initial ad writing local where possible, shortens explicit writing prompts,
lowers output budgets and skips automatic retries for compact drafts. Voice and transcription charges follow
your selected provider. Home offers a first-video tour, and Learn replays it and the individual tools.

The **Editor** keeps Add, AI Edit, Split, Text, Annotate, Audio, Captions and Undo within reach.
**More tools** expands speed, zoom, transitions, filters and effects. In **View**, show the media library,
Inspector and clip actions when needed, and set the timeline to compact, standard, expanded or hidden.
**Preview** expands playback and restores the same workspace when you exit.

To draw on an edit, pause at the detail, select **Annotate** and drag with a pen, arrow or box. Choose
the mark's duration, or trim the annotation on its own timeline track. The track's visibility control
applies to preview and export. Projects save marks as editable Filmify desktop clip data.

The **Record** page offers Screen, Camera and Audio modes. Choose a screen or window, start recording,
then review the saved file before sending it to the Editor. For a full display, **Ctrl/⌘ + Shift + 8**
freezes the last captured picture and brings up the drawing surface. **Done drawing** resumes the
capture and clears the temporary marks. Window and camera recordings can be marked live in their
preview. **Ctrl/⌘ + Shift + 9** saves the current take. Recordings are stored in the system's Videos
folder under `Filmify/Recordings`.

In **Settings → Modules and storage**, turn optional destinations on or off, remove downloaded speech
models or release idle models from memory. Disabled modules stay available to re-enable, and cached
speech models download again when captions, voice prompts or voice clarity need them.

**AI Edit** takes a typed prompt, a TXT/Markdown/CSV brief, a JPEG/PNG/WebP reference, or a voice recording
or audio file. The first voice transcription may download the local Whisper model. Read the transcript,
then choose **Propose edits**. The configured model receives the prompt, selected attachments and nearby
clip names and timings. Images require a vision-capable model. Review a plan for cuts, trims, speed,
gain and fades, titles, transitions, aspect ratio or caption style, then apply it as one undo step.
Token Saver sends fewer clips, a smaller reference image and a shorter plan.

Save an editable project, then use **Save As** for a client revision. Keep the source media in place so
Filmify can reopen it. **Export** shows output dimensions and frame rates for the project and platform
presets. Under **Encoding settings**, set a frame-rate or bitrate override for every selected MP4.

The first Editor visit opens a guided practice project. Replay the full Editor tour or a single feature
from **?** or **Learn** in English or Bangla. The practice project preserves the working draft and undo history.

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

Run `npm run build && node scripts/benchmark-content.cjs` for the no-key video benchmark. It needs `ffprobe`
and English and Bangla system voices. It exports three test videos and writes timings and a shot-by-shot
report to the printed temporary directory. Set `FILMIFY_BENCH_APP` to benchmark a packaged executable.

## Install

Every push to `main` builds the installers on GitHub Actions. Open the repository's **Actions** tab, pick the
latest green **CI** run, and download the artifact (you need to be signed in to GitHub):

| Artifact | Contains |
|---|---|
| `Chalchitra-macOS` | `Filmify-<version>-arm64.dmg` (Apple Silicon) and `-x64.dmg` (Intel Mac) |
| `Chalchitra-Windows` | `Filmify-Setup-<version>-x64.exe` and `-arm64.exe` |

The installers are not signed yet, so the system warns the first time:

- **macOS:** open the .dmg and drag **Filmify** to **Applications**. The first time, open it by
  right-clicking the app and choosing **Open**, then **Open** again. On recent macOS versions you may need
  **System Settings › Privacy & Security › Open Anyway** instead.
- **Windows:** run the Setup .exe. If SmartScreen says "Windows protected your PC", click **More info › Run anyway**.
  You can choose the install folder. The app is then in the Start menu.

The app asks for microphone permission the first time you record a voice, and for screen recording permission the
first time you use Record.

## Build installers

```bash
npm run dist:mac     # .dmg for Apple Silicon and Intel (release/)
npm run dist:win     # .exe installer for x64 and arm64 (build on Windows)
```

To check a build the way it will be installed:

```bash
CHALCHITRA_PACKAGED_APP="release/mac-arm64/Filmify.app/Contents/MacOS/Filmify" npx vitest run --config vitest.export.config.ts tests/packaged
```

This test opens every page, checks that the templates, fonts, sounds and voice sidecar are bundled, makes an ad and
exports a real MP4. CI runs it on macOS and Windows after building the installers.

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
