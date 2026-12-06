# Architecture

**Stack:** Swift 5.10, SwiftUI (macOS 14+), AVFoundation, Core Image, ScreenCaptureKit, WhisperKit (Core ML).
The Xcode project is generated from `project.yml` with XcodeGen so the repo stays diff-friendly.

## Data model (`Model/`)
`Project` is a plain Codable value: canvas preset, media library, tracks of `Clip`s, caption cues and caption style.
A `Clip` holds its content (media, text, shape, solid, carousel, visualizer), timing (start, duration, trim, speed),
keyframed transform, fades, chroma key, color adjustments, entry transition and optional cursor effects.
Projects save as JSON. Undo/redo snapshots the whole value (cheap, since media is referenced by URL).

## Rendering (`Rendering/`)
One renderer drives preview, video export and frame export:

1. `CompositionBuilder` turns the project into an `AVMutableComposition` (one track per media clip so layers can overlap)
   plus an audio mix (volume, fades). A generated blank carrier track keeps the compositor running for text-only projects.
2. `LayerCompositor` is a custom `AVVideoCompositing` that, per frame, collects source frames and calls `FrameRenderer`.
3. `FrameRenderer` composites with Core Image, bottom track first: media (aspect-fit), keyframed transform, green screen,
   color, transitions, cursor effects, then captions on top.

Every frame is drawn in project space and then reframed into the output size (`Reframer`: blur-fill, black bars or crop),
so one project exports to any platform shape. Preview = `AVPlayer` + that composition (optionally "preview as" a platform with
safe-zone guides). Export = `AVAssetReader` → `AVAssetWriter` with per-platform size, fps, codec and bitrate
(`PlatformPresets.swift`), batch-exported into `~/Downloads/Chalchitra Exports/<project>/`, then played in-app or shared.
Frame export = `AVAssetImageGenerator` at the playhead → PNG/JPG.

## Features
- **Captions:** `WhisperTranscriber` (WhisperKit large-v3 turbo, word timestamps, VAD chunking) → `CaptionChunker` → cues.
  10 styles in `CaptionStyle.swift` (whole line, active-word highlight, word reveal, one-word pop). SRT export.
- **AI providers (`Features/AI`):** `AIProviderStore` keeps per-provider base URL + model names (UserDefaults) and keys (Keychain),
  and routes each job (voice / transcription / text) to a provider or to the free built-in engine. Three protocols:
  `VoiceProvider`, `Transcriber`, `TextModel`. Implementations: ElevenLabs (TTS + Scribe), OpenAI-compatible (speech,
  transcriptions with word timestamps, chat completions; also Groq/OpenRouter/Ollama), Claude Messages API, Gemini
  generateContent, Google Cloud TTS, macOS voices, WhisperKit. Adding a provider = one enum case + one struct.
  `AIWriter` holds the prompts for scripts, caption translation and titles/hashtags.
- **Script to Video:** splits the script into scenes (paragraphs, or sentences ending in . ! ? ।), voices each scene,
  lays out visuals (user media with Ken Burns, else color backgrounds), and times captions from the known text.
- **Screen Record:** ScreenCaptureKit → AVAssetWriter (30/60 fps, system audio), mic via AVAudioRecorder, cursor samples
  at 30 Hz and global click events. Our own app is excluded from capture, so the floating stop bar never appears.
  Cursor highlight, ripple/pulse, spotlight and per-click auto-zoom are applied non-destructively at render time.
- **Music video:** FFT spectrum per frame (Accelerate) → bars / wave / circle visualizer over a slowly zooming image.
- **Templates / SFX:** Reels layouts are code-defined projects; sound effects are synthesized (no third-party assets).

## Roadmap
- Thumbnails/waveforms on timeline clips, snapping, multi-select, ripple delete.
- Speed-ramp graph editor, more transitions (cube, doors, film burn).
- Caption word editing UI and per-word timing nudges.
- Stock media search (Pexels API) for Script to Video.
- ElevenLabs provider + voice cloning (paid, opt-in).
- Signed/notarized DMG builds via GitHub Actions.
