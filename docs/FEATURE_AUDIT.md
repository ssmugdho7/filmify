# Feature audit

Status of every feature asked for, checked against the code and the test suite (`./scripts/test.sh`).
**Done** = works and is covered by a test or was checked by hand. **Partial** = exists but is thinner than asked.
**Missing** = not in the app yet. The "Plan" column says which phase of the current round closes the gap.

Audit date: 2026-12-06, first at commit 3e79dbd; updated after Phases 2 and 3 (see the "After" column in each table).

## Features from the original list

| Feature | Status | Evidence | Gap / Plan |
|---|---|---|---|
| Script to Video (script → voice, scenes, captions) | **Done** | `ScriptToVideo.swift`; and "Make an ad" (`TemplateEngine`) which designs every scene; `AdTests.makeAnAdEndToEnd` | — |
| Auto Caption, 10 styles, Bangla + English | **Done** | `CaptionStyle.swift`, `Transcriber.swift`, caption editor `CaptionEditing.swift` + `EditSheets.swift`; `CaptionTests`, `EditorTests.captionEditing` | — |
| AI Voice (text → voice-over) | Done | `Features/Voice`, `Features/AI/RemoteVoice.swift`; Mac voices free, ElevenLabs/OpenAI/Google/compatible with a key; `AITests` chunking + retries; `MediaTests` voice EN/BN | Paid providers not tested live (no keys). |
| Screen Record: highlight, click marks, spotlight, auto-zoom | Done | `Features/ScreenRecord/*`; `MediaTests` cursor effects + export; permission failure path | Real capture needs the user's Screen Recording permission. |
| Text animations you can drag | **Done** (Phase 2) | 14 animations; 20 presets in `Features/Templates/TextPresets.swift`, gallery in `MediaPanel` (drag onto preview/timeline); `EditorTests` presets EN/BN | — |
| Reels pack: templates + sound effects | **Done** (Phase 3) | 22 templates (`Features/Ads/AdTemplates.swift`) with live thumbnails, 16 original SFX, 4 music beds; `AdTests` renders every template 9:16 + 16:9 EN/BN | SFX are original/generated rather than Kenney CC0 packs. |
| Create Music (image + visualizer) | Done | `Features/Music/AudioLevels.swift`, `MusicVideo` in `Sheets.swift`; `MediaTests` 3 styles + export | — |
| Shapes | Done | `ShapeKind` (6 kinds); `RenderTests` shapes | — |
| Green screen | Done | `ChromaKey`; `RenderTests` green screen image + video | — |
| 3D carousel | Done | `Features/Effects/Carousel.swift`; `RenderTests` carousel | — |
| Logo | **Done** (Phase 2) | `Features/Brand/BrandKit.swift` (`LogoLayer`, `BrandKitStore`); `EditorTests` logo in every corner, watermark | — |
| Color (grading / filters) | Done | `ColorAdjust` + filter presets in Inspector; `RenderTests` color | — |
| Export frame PNG/JPG | Done | `Exporter.exportFrame`; `ExportTests` frames | — |
| 16:9 and 9:16 video | **Done** | 5 aspects + custom pixel size, 17 platform presets; `ExportTests`, `EditorTests.customCanvasExportsAtThatSize` | — |
| Bangla and English UI | **Done** | `L10n.swift` + `L10n+Extra.swift`; 11 OFL Bangla/Latin font families bundled and registered at launch; `EditorTests.everyUIStringHasBangla` | — |

## Extras from the reference product

| Feature | Status | Evidence | Gap / Plan |
|---|---|---|---|
| 32 transitions | **Done** (Phase 2) | 32 + none in `Transitions.swift`, adjustable length; `RenderTests` all transitions | — |
| Speed-ramp graph | **Done** (Phase 2) | `SpeedRamp.swift`, graph editor in Inspector; `EditorTests.speedRampExportShowsTheRightFrames` | — |
| Bring to front / send to back | **Done** (Phase 2) | `Project.moveLayer`, Clip menu ⌘[ ⌘], Inspector, timeline; `EditorTests.bringToFrontAndSendToBack` | — |
| Custom canvas pixel size | **Done** (Phase 2) | `Project.customSize`, Canvas menu › Custom size | — |
| Voice-over → SRT | Done | Voice sheet "Also add captions" + `SRT` export; `CaptionTests` SRT | — |
| Music/SFX fades | **Done** | `AudioEnvelope.swift` (fades + ducking under the Voice track); `AdTests.duckingLowersMusicOnlyWhileSpeaking` | — |
| 30/60 fps recording | Done | `RecordSheet` FPS picker → `ScreenRecorder.fps` | — |
| Floating stop bar | Done | `StopBar` in `RecordSheet.swift` | — |

## Asked for in this round (marketing / ads)

| Feature | Status | Plan |
|---|---|---|
| Brand Kit (logo, colours, fonts, CTA, handle) | **Done** (Phase 2) |
| Templates with placeholders, per-aspect layouts, voice-length timing, ~20 kinds | **Done**: 22 templates, also exported to `shared/templates/ad-templates.json` |
| "Make an ad" from context / script / images / voice | **Done**: AI storyboard (strict JSON, validated) or rule-based; Mac/AI voice or your own recording; ducked music; SFX |
| Product cut-outs, Ken Burns, colour-matched backgrounds | Partial: Ken Burns + brand-coloured accent shapes done; background removal moves to the cross-platform app |
| Stock media (Pexels / Pixabay with the user's key) | Missing: moved to the cross-platform app (M3) |
| Lottie overlays | Missing: moved to the cross-platform app (lottie-web, MIT) |
| Music beds + music ducking | **Done** |
| Bundled Bangla + Latin fonts (OFL) | **Done** |
| Own-voice cloning | Missing: decided (ElevenLabs + local engine), built in the cross-platform app (M4) |
