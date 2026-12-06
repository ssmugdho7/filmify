# Cross-platform plan (Mac + Windows)

**Decision (6 Dec 2026):** one app for macOS and Windows, built with Electron. The Swift app stays the working macOS app
until the new one catches up, then it is renamed "Chalchitra Studio (Mac native)".

## Shape

```
apps/desktop/                Electron + React + TypeScript (electron-vite)
  src/main/                  windows, menus, file access (media:// protocol), keys (safeStorage), native tools
  src/preload/               the small, typed bridge the UI may call
  src/renderer/              React UI + the engine
    engine/                  project model, interpolation, scene renderer (Canvas 2D now, WebGL for shaders later),
                             audio mix (Web Audio), exporter (WebCodecs → MP4)
shared/                      templates, styles, presets, prompts, strings, fonts, music, SFX (read by both apps)
Chalchitra/ …                the Swift macOS app (unchanged location so its scripts keep working)
```

## Key choices

| Need | Choice | Why |
|---|---|---|
| One renderer for preview, export, frame export | Our own scene renderer on `<canvas>` | Same pixels everywhere; no After Effects/Remotion dependency |
| Video encode | WebCodecs `VideoEncoder` (H.264, hardware: VideoToolbox / Media Foundation) + `mediabunny` (MPL-2.0; successor to `mp4-muxer`) | No GPL encoder in the shipped app; fast |
| Audio mix (volume, fades, ducking) | `OfflineAudioContext` gain automation → `AudioEncoder` (AAC) | Exact sample timing, same code on both OSes |
| Source video frames | Export: exact frames decoded with WebCodecs through `mediabunny`; preview: `<video>` elements kept in step with the playhead | Frame-accurate export, smooth preview |
| Anything WebCodecs can't open | FFmpeg **LGPL** build, downloaded per platform at build time (M2) | Licence-safe for a commercial app |
| Captions | whisper.cpp (MIT) binaries; Metal on Mac, CPU (+Vulkan) on Windows; model downloaded on first use | Bangla + English, word timestamps |
| Free voices | macOS `say`, Windows SAPI via PowerShell `System.Speech` | Built into each OS |
| AI providers | Port of the Swift provider layer (retries, clear errors); keys encrypted with Electron `safeStorage` | |
| Screen recording | `desktopCapturer` + `MediaRecorder`; clicks/cursor via `uiohook-napi` (MIT) | |
| Packaging | electron-builder: `.dmg` (arm64 + x64), NSIS `.exe` (x64, arm64) | |
| Project files | Same JSON as the Swift app (Swift `Codable` shape), so projects open in either app | |

## Milestones (each ends in a commit, a push to `ssmugdho7/filmify` and a report)

1. **M1** ✅ skeleton app, project model, timeline, preview, export of text/shapes/images/video to MP4 (Mac). Tested: unit tests, real 9:16 + 16:9 exports with pixels checked, UI smoke test, project files opening in both apps.
2. **M2** captions (whisper.cpp), voices + AI providers, templates from `shared/`, platform presets, reframing.
3. **M3** screen recorder + cursor effects, effects/transitions (WebGL), Brand Kit, "Make an ad", stock media, Lottie.
4. **M4** voice cloning (ElevenLabs + optional local engine, "Personal use only" badges), signed-ready packaging.

## Windows

Nothing here can run Windows. Code stays platform-neutral (paths via `path`, no shell-isms), the Windows installer is
cross-built where electron-builder allows, and GitHub Actions (`.github/workflows/ci.yml`) builds and tests on
`windows-latest`. Anything verified only by CI, or not at all, is listed in each milestone report.
