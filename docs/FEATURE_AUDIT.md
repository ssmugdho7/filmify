# Feature audit

Status of every feature asked for, checked against the code and the test suite (`./scripts/test.sh`).
**Done** = works and is covered by a test or was checked by hand. **Partial** = exists but is thinner than asked.
**Missing** = not in the app yet. The "Plan" column says which phase of the current round closes the gap.

Audit date: 2026-12-06, at commit 3e79dbd (33 tests passing).

## Features from the original list

| Feature | Status | Evidence | Gap / Plan |
|---|---|---|---|
| Script to Video (script → voice, scenes, captions) | Partial | `Features/ScriptToVideo/ScriptToVideo.swift`; `MediaTests` script-to-video EN/BN | Without user media, scenes are plain colour backgrounds with no title or motion. Phase 3: template engine + "Make an ad". |
| Auto Caption, 10 styles, Bangla + English | Done | `Features/Captions/CaptionStyle.swift` (10 `CaptionStyleID`s), `Transcriber.swift` (WhisperKit); `CaptionTests` all styles EN/BN + burned-in export; Whisper EN/BN (opt-in) | Cue text can't be edited after transcription (Phase 2: caption editor). |
| AI Voice (text → voice-over) | Done | `Features/Voice`, `Features/AI/RemoteVoice.swift`; Mac voices free, ElevenLabs/OpenAI/Google/compatible with a key; `AITests` chunking + retries; `MediaTests` voice EN/BN | Paid providers not tested live (no keys). |
| Screen Record: highlight, click marks, spotlight, auto-zoom | Done | `Features/ScreenRecord/*`; `MediaTests` cursor effects + export; permission failure path | Real capture needs the user's Screen Recording permission. |
| Text animations you can drag | Partial | `TextAnimation` (8 presets) in `Model/Layers.swift`; drag on preview in `Editor/PreviewPanel.swift`; `RenderTests` text animations | No preset gallery to drag from (Phase 2). |
| Reels pack: templates + sound effects | Partial | `Features/Templates/ReelsTemplates.swift` (4 templates), `SoundEffects.swift` (8 procedural SFX) | Only 4 templates with placeholder thumbnails (Phase 3: ~20 data-driven templates, CC0 SFX). |
| Create Music (image + visualizer) | Done | `Features/Music/AudioLevels.swift`, `MusicVideo` in `Sheets.swift`; `MediaTests` 3 styles + export | — |
| Shapes | Done | `ShapeKind` (6 kinds); `RenderTests` shapes | — |
| Green screen | Done | `ChromaKey`; `RenderTests` green screen image + video | — |
| 3D carousel | Done | `Features/Effects/Carousel.swift`; `RenderTests` carousel | — |
| Logo | Missing | No logo/watermark/brand layer | Phase 2: Brand Kit + logo layer with corner presets and intro/outro. |
| Color (grading / filters) | Done | `ColorAdjust` + filter presets in Inspector; `RenderTests` color | — |
| Export frame PNG/JPG | Done | `Exporter.exportFrame`; `ExportTests` frames | — |
| 16:9 and 9:16 video | Done | `AspectPreset` (5), `PlatformPresets.swift` (17 presets), reframing; `ExportTests` 6 presets | No custom pixel size (Phase 2). |
| Bangla and English UI | Partial | `App/L10n.swift` (en/bn table) | Many labels are hard-coded English: inspector (Key color, Tolerance, Softness, Highlight, Click, Auto zoom, Size, Filter), picker items showing raw enum names, timeline "Split (S)", preview "Canvas"/"Safe zones"/Fit/Fill/Center, record sheet, export player, alerts (Phase 2). Default font "Hind Siliguri" is referenced but not bundled (Phase 3). |

## Extras from the reference product

| Feature | Status | Evidence | Gap / Plan |
|---|---|---|---|
| 32 transitions | Partial | `TransitionKind`: 7 + none; `RenderTests` transitions | Phase 2: about 20 more. |
| Speed-ramp graph | Missing | `Clip.speed` is constant; `RenderTests` 2x speed | Phase 2: keyframed speed curve. |
| Bring to front / send to back | Missing | Fixed 4 tracks, no reorder | Phase 2. |
| Custom canvas pixel size | Missing | Fixed `AspectPreset` sizes | Phase 2. |
| Voice-over → SRT | Done | Voice sheet "Also add captions" + `SRT` export; `CaptionTests` SRT | — |
| Music/SFX fades | Done | `Clip.fadeIn/fadeOut` → audio mix ramps | Volume ducking under voice is missing (Phase 3). |
| 30/60 fps recording | Done | `RecordSheet` FPS picker → `ScreenRecorder.fps` | — |
| Floating stop bar | Done | `StopBar` in `RecordSheet.swift` | — |

## Asked for in this round (marketing / ads)

| Feature | Status | Plan |
|---|---|---|
| Brand Kit (logo, colours, fonts, CTA, handle) | Missing | Phase 2 |
| Templates with placeholders, per-aspect layouts, voice-length timing, ~20 kinds | Missing | Phase 3 |
| "Make an ad" from context / script / images / voice | Missing | Phase 3 (AI storyboard with a key, rule-based without) |
| Product cut-outs, Ken Burns, colour-matched backgrounds | Missing | Phase 3 (Vision) |
| Stock media (Pexels / Pixabay with the user's key) | Missing | Phase 3 |
| Lottie overlays | Missing | Phase 3 (lottie-ios, Apache-2.0; "Import Lottie") |
| Music beds + music ducking | Missing | Phase 3 |
| Bundled Bangla + Latin fonts (OFL) | Missing | Phase 3 |
| Own-voice cloning | Missing | Phase 4 prep: "My Voices" guided recording + consent; provider cloning waits for your choice |
