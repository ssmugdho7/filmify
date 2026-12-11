# Filmify

[![CI](https://github.com/ssmugdho7/filmify/actions/workflows/ci.yml/badge.svg)](https://github.com/ssmugdho7/filmify/actions/workflows/ci.yml)

A video maker for YouTube, Facebook Reels, tutorials and ads with English and Bangla UI.

[Download Filmify for macOS or Windows](https://github.com/ssmugdho7/filmify/releases/latest). In the [desktop editor](apps/desktop/README.md), choose **Learn** for the offline video course with individual lessons and a chapter timeline.

## Native Swift edition

The table and build commands below describe the native macOS edition.

| Feature | Where it lives |
|---|---|
| Script to Video (auto voice-over, scenes, captions) | `Features/ScriptToVideo` |
| Auto Caption, 10 styles, Bangla + English, SRT export, AI translate | `Features/Captions` (on-device Whisper free; ElevenLabs Scribe, OpenAI, Groq with your key) |
| AI writing: scripts from a topic, caption translation, titles + hashtags | `Features/AI` (Claude, ChatGPT, Gemini, Groq, OpenRouter, Ollama…) |
| AI Voice (text to voice-over) | `Features/Voice`, `Features/AI` (macOS voices free; ElevenLabs, OpenAI, Google TTS or any OpenAI-compatible server with your key) |
| Screen Record with cursor highlight, click ripple/pulse, spotlight, auto-zoom | `Features/ScreenRecord` (ScreenCaptureKit) |
| Draggable text animations | `Rendering/TextRasterizer.swift`, `Editor/PreviewPanel.swift` |
| Reels templates + sound effects | `Features/Templates` (SFX are generated in code, royalty-free) |
| Music video (image + audio visualizer) | `Features/Music` |
| Shapes, green screen, 3D carousel, color filters, transitions | `Features/Effects` |
| Export for 16 platform presets (YouTube, Shorts, Reels, TikTok, WhatsApp…), batch export, blur/black-bar/crop reframing, in-app player and share | `Rendering/PlatformPresets.swift`, `Rendering/Exporter.swift` |
| Preview as any platform with safe-zone guides | `Editor/PreviewPanel.swift` |
| Export frame PNG/JPG | `Rendering/Exporter.swift` |
| **Make an ad**: 22 templates (product, sale, testimonial, before/after, tips, how-to, app, restaurant, real estate, event, course, YouTube intro/outro, lower third, quote, countdown, Eid, Puja, Boishakh, hiring, podcast), AI or rule-based storyboard, voice, ducked music, SFX | `Features/Ads` |
| Brand Kit + logo/watermark with animated intro/outro | `Features/Brand` |
| 32 transitions, speed ramps, layer order, caption editor, custom canvas size, 20 drag-in text styles | `Features/Effects`, `Rendering/SpeedRamp.swift`, `Editor` |
| Bundled Bangla + Latin fonts (OFL), original music beds and SFX | `shared/assets` (see `THIRD_PARTY_NOTICES.md`) |

Portable data (templates, styles, presets, prompts, strings, assets) shared by the Mac and Windows app lives in
[`shared/`](shared/README.md). Feature status: [`docs/FEATURE_AUDIT.md`](docs/FEATURE_AUDIT.md).

## Build

Requirements: macOS 14+, Xcode 15.4+ (Xcode 16 recommended), Homebrew.

```bash
./scripts/bootstrap.sh          # installs XcodeGen if needed and generates Chalchitra.xcodeproj
open Chalchitra.xcodeproj       # then press Run
# or from the terminal:
xcodebuild -project Chalchitra.xcodeproj -scheme Chalchitra -configuration Debug build
```

Without Xcode (Command Line Tools only, `xcode-select --install`):

```bash
./scripts/build-app.sh --install   # builds and installs "/Applications/Filmify Native.app"
open -a "Filmify Native"        # or Cmd-Space and type "Filmify", or use Launchpad
./scripts/test.sh                  # runs the tests, including real exports in every aspect ratio
```

Re-run `./scripts/build-app.sh --install` after pulling changes to update the installed app.
Without `--install` the script only builds `build/Chalchitra.app` for a quick try.

First launch: macOS will ask for Screen Recording and Microphone permission when you use the recorder.
The first Auto Caption run downloads the Whisper model (about 600 MB) and then works offline.

## Bring your own AI keys

Everything works free out of the box (Mac voices, on-device Whisper). For more, open **Settings › AI Providers**
(key icon in the toolbar), paste a key, press **Test key**, and choose which provider handles Voice, Captions and Writing.

| Provider | Voice | Captions | Writing |
|---|---|---|---|
| ElevenLabs | ✓ (eleven_v4, Bangla + cloned voices) | ✓ (Scribe) | |
| OpenAI (ChatGPT) | ✓ | ✓ | ✓ |
| Anthropic (Claude) | | | ✓ |
| Google Gemini | | | ✓ |
| Google Cloud TTS | ✓ (bn-IN Wavenet) | | |
| Groq | | ✓ | ✓ |
| Custom OpenAI-compatible (OpenRouter, DeepSeek, Ollama, LM Studio…) | ✓ | ✓ | ✓ |

Keys are stored in the macOS Keychain. Model names are editable and **Fetch available models** lists what your key can use,
so new models work without an app update. Note: OpenAI has announced `gpt-4o-mini-tts` shuts down on 6 Jan 2027; pick a newer
speech model in Settings when one is available on `/audio/speech`.

## Keyboard

Space play/pause, S split, K keyframe, Delete remove clip, ⌘Z / ⇧⌘Z undo/redo, ⌘S save.

See `ARCHITECTURE.md` for how it fits together.
