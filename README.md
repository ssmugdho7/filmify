# Chalchitra Studio (চলচ্চিত্র স্টুডিও)

A native macOS video maker for YouTube, Facebook Reels, tutorials and ads. Bangla and English UI.

| Feature | Where it lives |
|---|---|
| Script to Video (auto voice-over, scenes, captions) | `Features/ScriptToVideo` |
| Auto Caption, 10 styles, Bangla + English, SRT export | `Features/Captions` (Whisper, on-device) |
| AI Voice (text to voice-over) | `Features/Voice` (Google Cloud TTS for Bangla, macOS voices for English) |
| Screen Record with cursor highlight, click ripple/pulse, spotlight, auto-zoom | `Features/ScreenRecord` (ScreenCaptureKit) |
| Draggable text animations | `Rendering/TextRasterizer.swift`, `Editor/PreviewPanel.swift` |
| Reels templates + sound effects | `Features/Templates` (SFX are generated in code, royalty-free) |
| Music video (image + audio visualizer) | `Features/Music` |
| Shapes, green screen, 3D carousel, color filters, transitions | `Features/Effects` |
| Export video 16:9 / 9:16 / 1:1 / 4:5, export frame PNG/JPG | `Rendering/Exporter.swift` |

## Build

Requirements: macOS 14+, Xcode 15.4+ (Xcode 16 recommended), Homebrew.

```bash
./scripts/bootstrap.sh          # installs XcodeGen if needed and generates Chalchitra.xcodeproj
open Chalchitra.xcodeproj       # then press Run
# or from the terminal:
xcodebuild -project Chalchitra.xcodeproj -scheme Chalchitra -configuration Debug build
```

First launch: macOS will ask for Screen Recording and Microphone permission when you use the recorder.
The first Auto Caption run downloads the Whisper model (about 600 MB) and then works offline.

For natural Bangla voices, add a Google Cloud Text-to-Speech API key in Settings (stored in the Keychain).

## Keyboard

Space play/pause, S split, K keyframe, Delete remove clip, ⌘Z / ⇧⌘Z undo/redo, ⌘S save.

See `ARCHITECTURE.md` for how it fits together.
