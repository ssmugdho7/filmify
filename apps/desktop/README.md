# Filmify — desktop app (macOS + Windows)

The cross-platform version of Filmify: Electron + React + TypeScript. It reads and writes the same project
files as the native macOS app (`../../Chalchitra`) and uses the same templates, styles, fonts, sounds and strings from
[`../../shared`](../../shared/README.md). Plan and milestones: [`docs/CROSS_PLATFORM_PLAN.md`](../../docs/CROSS_PLATFORM_PLAN.md).

## What's inside

Filmify opens directly into a single editing workspace in English or Bangla. The desktop workbench
follows the media, stage, Inspector and timeline layout of [OpenFilm Edit](https://github.com/openfilm/openfilm).

The **Editor** opens with the media bin, preview, Inspector and timeline in view. Search and filter imported
media in the bin. Select a card for **Add to timeline**, **Preview / trim**, and **Remove from media**.
Removing a card keeps its existing timeline clips. Drag a card onto the timeline to place it directly.
Drag either pane divider to resize it. Select the scissors on a video or audio card
to preview the source, mark an In and Out point, and insert just that range at the playhead. The timeline shows sampled video frames and audio waveforms. Lock a track from its header
to protect its contents. On the timeline, Shift-click selects a range and Cmd/Ctrl-click toggles individual clips.
You can also turn on **Multi-select**. **Group** lets the selected clips move together, and **Ungroup** restores
individual selection. Groups are saved with the project. **Disable clip** or **Shift+E** hides and mutes one clip while retaining its timing.
The Editor keeps Add, AI Edit, Split, Text, Annotate, Audio, Captions and Undo within reach.
**More tools** expands speed, zoom, transitions, filters and effects. In **View**, show the media library,
Inspector and clip actions when needed, and set the timeline to compact, standard, expanded or hidden.
**Preview** expands playback and restores the same workspace when you exit.

To draw on an edit, pause at the detail, select **Annotate** and drag with a pen, arrow or box. Choose
the mark's duration, or trim the annotation on its own timeline track. The track's visibility control
applies to preview and export. Projects save marks as editable Filmify desktop clip data.

Use **? → AI Providers** in the Editor to set up an optional provider and Token Saver. The dialog also
has **Modules and storage** for Editor options, freeing idle speech models from memory and clearing
downloaded models. Filmify downloads the models again when a feature needs them.

**Asset Library** is available from the Editor. Filter **Projects** by 9:16 or 16:9 and use case, then
preview a layout before opening it as a new draft. Eight new layouts include a result-first tutorial, a matched
comparison, an interview excerpt, a product demo, a quiet reflection and a repeatable series episode. New layouts
give each replaceable shot a name on the timeline. Use **Replace shot** to fit an image or clip into the existing
slot, then edit the sample titles. **Graphics** adds editable speaker cards, quotes, callouts, chapter titles and
series openings or closings to the current timeline.

**Motion Kit** bundles 320 motion presets from jasperliu's MIT-licensed pack. Browse the thumbnails and
preview each animation. Customize the text, data, accent, framing and duration, then add it at the
playhead as a timeline clip. Filmify renders transparent presets as WebM overlays and opaque presets
as MP4 clips. Preview and rendering run locally.

**Sounds & music** indexes 6,678 tracks and effects from five official OpenFilm CC0 packs.
**Included with Filmify** shows 12 sounds and music tracks ready for offline use. Preview or insert any
indexed asset on demand. Filmify checks the published checksum and retains the local file for saved
projects and future offline use.

**Opus Showcase** indexes all 703 entries from the linked [Opus video collection](https://github.com/yihui-dev/awesome-opus5-5-videos).
Search by creator, title, technology or topic. Each reference links to its source prompt and post, plus
a remake where available. Use the suggested motion preset as a starting point or import a rendered
video from your own remake.

Open **Skills** in the media bin and paste a public GitHub repository link, or install a folder from
your device. Search the installed collection and preview or insert supported video, image and audio
files. GitHub media is cached when requested, and local media stays linked to the selected folder.
Collections with an Opus-style video index also show creator links, prompts, remakes and suggested
Motion Kit presets. Reference videos belong to their creators. Skill installation reads the files and
index as data, without running repository code.

**Hooks** offers 16 opening patterns in English and Bangla. Enter a topic and a detail you can show, choose a
goal, and browse opening lines with first-shot directions. You can set the editor title's appearance and
duration. Built-in suggestions and templates run offline. The optional AI button uses your configured model
and respects Token Saver.

The reusable series parts were informed by [OpenFilm’s video spec examples](https://github.com/WEBGRS/openfilm-skill-template).
The hook angles were informed by [HyperFrames’ story design](https://github.com/heygen-com/hyperframes/blob/main/skills/pr-to-video/references/story-design.md)
and the [proof-first hook workflow](https://github.com/agentreacher/skills/blob/main/skills/viral-hooks/SKILL.md).
Filmify renders the layouts as its own editable text and shape layers.

**AI Edit** takes a typed prompt, a TXT/Markdown/CSV brief, a JPEG/PNG/WebP reference, or a voice recording
or audio file. The first voice transcription may download the local Whisper model. Read the transcript,
then choose **Propose edits**. The configured model receives the prompt, selected attachments and nearby
clip names and timings. Images require a vision-capable model. Review a plan for cuts, trims, speed,
gain and fades, titles, transitions, aspect ratio or caption style, then apply it as one undo step.
Token Saver sends fewer clips, a smaller reference image and a shorter plan.

Save an editable project, then use **Save As** for a client revision. Keep the source media in place so
Filmify can reopen it. **Export** shows output dimensions and frame rates for the project and platform
presets. Under **Encoding settings**, set a frame-rate or bitrate override for every selected MP4.

The first Editor visit opens a guided practice project. Replay it from **? → Feature tour** in English
or Bangla. The practice project preserves the working draft and undo history.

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

Run `npm run benchmark` to measure launch, a 24-shot edit, local skill import and MP4 export.
The report includes export speed and peak resident memory. Install `ffprobe` first. Set
`FILMIFY_BENCH_APP` to benchmark a packaged build.

## Install

Filmify 0.4.7 and newer check [GitHub Releases](https://github.com/ssmugdho7/filmify/releases) when the Editor opens
and every four hours while that screen stays open. The Editor shows **Update** when a newer stable release has an
installer for the app's operating system and architecture. Click it to download the installer, then run the
installer manually. **Help → Check for updates** checks on demand. Earlier Filmify versions need a manual
installation of 0.4.7 or newer to get release notifications.

For maintainers, publish a version tag matching the app version to run the installer and release workflow.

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

The app asks for microphone permission the first time you record a voice-over or voice prompt.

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

## Video lessons

Choose **Learn** in the editor or **Video lessons** from Editing Help. **Watch all** advances through the course in order. Use the chapter markers, search, or the full-course scrubber to jump to a topic. Choose **English** or **বাংলা** in Narration. Both versions have captions and a time-linked transcript. The footage shows the English editor, with Bengali lesson titles and instructions in the Bengali version. **Back to editor** keeps your open project and undo history. The final chapter plays the actual YouTube and Shorts exports in full, with separate jump buttons.

[Latest Mac and Windows installers](https://github.com/ssmugdho7/filmify/releases/latest)
