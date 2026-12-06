# shared/ — portable data for every Chalchitra app

Plain JSON, Markdown and asset files that both the macOS app (Swift, `Chalchitra/`) and the cross-platform app
(Electron, `apps/desktop/`) read. Nothing here is code. Colours are `{ "r", "g", "b", "a" }` in 0–1 sRGB;
positions are fractions of the canvas (x from the left, y from the top); sizes are pixels at a 1080 px short side.

| Path | What |
|---|---|
| `templates/ad-templates.json` | 22 ad/social templates: look (`background`, animations, transition, SFX, music mood, captions) and sample scenes in `en` and `bn` (storyboard scene format). |
| `templates/text-presets.json` | 20 drag-and-drop text styles. `brandRole` (primary/secondary/accent/dark/light) means "use that Brand Kit colour" for the box (or the text when there is no box). |
| `schemas/storyboard.schema.json` | JSON Schema for an ad storyboard (what the AI writes and templates render). |
| `prompts/ad-storyboard.md` | Exact AI prompts and the rule-based writer's rules. |
| `presets/platforms.json` | 17 export targets: size, fps, bitrate, codec, duration limit, safe zones (fraction of height covered by platform UI). `master` = project size. |
| `presets/aspects.json` | Canvas presets. A project may instead have `customSize` (even numbers, max 8192). |
| `styles/caption-styles.json` | The 10 caption looks. `mode`: wholeLine, highlightActive (karaoke), revealWords, oneWord. |
| `styles/transitions.json` | 32 entry transitions (ids, default length). Behaviour: see `docs/TRANSITIONS.md`. |
| `styles/text-animations.json` | 14 text entry animations (0.6 s). |
| `styles/speed-ramps.json` | Speed-curve presets: speeds at evenly spaced points across the source, linear in between. |
| `styles/color-filters.json` | Colour filter presets (Core Image names; other renderers map them to LUTs/shaders). |
| `brand/brand-kit.default.json` | Default Brand Kit: 5 colours (primary, secondary, accent, dark, light), fonts, CTA, contacts. |
| `audio/sound-effects.json`, `assets/sfx/*.wav` | 16 original sound effects (generated in code, no third-party rights). |
| `audio/music-beds.json`, `assets/music/*.m4a` | 4 original 64 s music beds (upbeat, calm, corporate, cinematic). Loop or trim; fade the tail. |
| `fonts/fonts.json`, `assets/fonts/` | Bundled SIL OFL fonts with Bangla + Latin coverage; licences in `assets/licenses/fonts/`. |
| `i18n/strings.json` | Every UI string, `{ key: { en, bn } }`. |

The JSON is generated from the Swift definitions: `CHALCHITRA_WRITE_SHARED=1 ./scripts/test.sh --filter SharedData`.
`./scripts/test.sh` fails if these files fall out of date.
