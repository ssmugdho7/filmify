# Chalchitra Studio — desktop app (macOS + Windows)

The cross-platform version of Chalchitra Studio: Electron + React + TypeScript. It reads and writes the same project
files as the native macOS app (`../../Chalchitra`) and uses the same templates, styles, fonts, sounds and strings from
[`../../shared`](../../shared/README.md). Plan and milestones: [`docs/CROSS_PLATFORM_PLAN.md`](../../docs/CROSS_PLATFORM_PLAN.md).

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
npm run test:export  # builds, exports real 9:16 and 16:9 MP4s and checks them, then clicks through the UI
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
