# Desktop app: usability review (pages, simple editor, onboarding)

This review covers the redesign of the desktop app (`apps/desktop`). The old layout was one editor screen with a
toolbar of dialogs and an Inspector. The new layout has:

- a **Home** page that asks what you want to make,
- a left nav of full pages,
- a CapCut-style **Editor** with the most-used tools up front,
- a 5-step **Ad Maker**,
- a guided **feature tour** and a **Learn** page.

Screenshots of every page in English and Bangla are in [`docs/screenshots`](screenshots/). They are made with
`node apps/desktop/scripts/screenshots.cjs` after `npm run build`.

## Click counts for the 8 everyday tasks

Counts are clicks plus key presses. File pickers count as 1, and moving the playhead counts as 1. "Before" is the
previous desktop layout. Each "after" flow is also an automated end-to-end test in
[`apps/desktop/tests/e2e/tasks.test.ts`](../apps/desktop/tests/e2e/tasks.test.ts).

| # | Task | Before | After | How it is done now |
|---|---|---|---|---|
| 1 | 15 s Reel from 3 clips with captions | 9 | 5 | Home: **Reel** card (1). **Start** (1). Pick 3 files (1). The project is already 9:16 and the clips are end to end. **Captions** tool (1). **Auto captions** (1). |
| 2 | Split and delete a middle part | 7 | 6 | Playhead (1), **S** (1), playhead (1), **S** (1), click the middle (1), **Delete** (1). The gap closes by itself; before, the clip after it had to be dragged back. |
| 3 | 2× speed on one section | 8 (incl. a slider drag) | 6 | Two splits as above (4), **Speed** (1), **2×** (1). |
| 4 | Zoom in | 7 (two keyframes, two scale edits) | 2 | **Zoom** (1), **Zoom in** (1). A spot zoom is **Zoom to a spot** plus a click on the preview (3). |
| 5 | Text hook for the first 3 s | 8 (add text, type, size, animation, trim to 3 s) | 4 | **Hook** (1), type the topic (1), **Get hooks** (1), pick one of 5 (1). It is placed at 0–3 s with a slam animation, and a new pick replaces the old one. |
| 6 | Transition on all cuts | 2 per cut (6 for 4 clips) | 3 | **+** on any cut (1), choose a transition (1), **Apply to all** (1). |
| 7 | Record and clean a voice-over | not possible (record elsewhere and import) | 3 | **Voice** (1), **Record at the playhead** (1), **Stop** (1). "Clean up automatically" is on by default. It counts down 3-2-1, plays the video while you speak, and turns the music down under the voice. |
| 8 | Ad from a product photo | 10 (dialog, no photo cut-out) | 9 | **Ad Maker** (1), product name (1), **Add photos** (1), optional **Cut out** (1), **Next** ×2 (2), pick a hook (1), **Next** (1), **Make the ad** (1). **Open in Editor** works at every step. |
| — | Onboarding (first run) | none | 0 to start | The editor tour starts by itself the first time, on a sample project. **Skip** is one click and is remembered. Replay any feature from **? › Feature tour** or **Learn** (2 clicks). |

## Heuristics (Nielsen) and what changed

| Heuristic | Finding before | Change |
|---|---|---|
| Visibility of system status | Long jobs (captions, voice FX) showed little feedback. | Busy labels on buttons, a progress bar while saving a recording, an export progress list, and a recording timer. |
| Match with the real world | Tool names were technical ("keyframe", "chroma"). | Plain words in both languages: "Zoom in", "Punch in here", "Remove background", "Clean up voice". Big icons with labels. |
| User control and freedom | The tour or sample could get in the way. | **Skip** on every tour step and **Esc** to close. Skipping restores the user's empty project (undo brings the sample back). Voice FX are non-destructive ("Back to original"). Undo/Redo are in the tool row. |
| Consistency and standards | Each feature was a different modal. | Every feature is a full page with the same frame and the same nav. CapCut-like shortcuts: S split, Delete ripple, Space play, Ctrl/⌘ + scroll to zoom the timeline. |
| Error prevention | The ad wizard could be "made" without a voice ready. | **Make the ad** stays disabled until the chosen voice exists. Busy photo borders fall back with a message instead of a bad cut-out. |
| Recognition rather than recall | Effects had to be found in the Inspector. | Thumbnails that animate on hover for transitions, text animations and ad templates (built from your own photos). A clip toolbar shows only the tools for the selected clip type. |
| Flexibility and efficiency | No quick zoom or transition-to-all. | Presets, "Apply to all", hook ideas, motion graphics. The Advanced panel (exact numbers, keyframes) is folded away for experts. |
| Aesthetic and minimalist design | The Inspector showed everything at once. | Side panel for one tool at a time. Empty states with one clear action. |
| Help users recover from errors | Mic-blocked and nothing-recorded errors were silent. | Plain-language error lines in the recorder, and a toast for other failures. |
| Help and documentation | None in-app. | A 25-step editor tour (32 features in all) with **Try it** on a sample, a searchable Learn page (English or Bangla search), a shortcut sheet (**?**), first-use tips per tool, and **Reset all tips** in Settings. |

## Screenshot pass: what was found and fixed

- **Captions page was blocked.** It used its own modal backdrop. It now renders inline like the other pages.
- **Editor layout broke at 1440×900.** It was a grid; switching to flex fixed it. The page container class also
  clashed with the timeline's main-track class and was renamed.
- **Ad template thumbnails cut long words** (e.g. "COFFEE"). They were rendered on a smaller project, so the canvas
  shrank but the text did not. They now render at full size and scale down.
- **Learn page "Play" buttons wrapped.** They now stay on one line.
- **Ending the tour left the sample project behind.** That would have mixed the user's imported clips into it. It
  now restores the empty project.
- **Punch-in at the very end of a clip did nothing.** The zoom now starts early enough to be seen. A unit test covers it.

## Tests

- **Unit (Vitest):** editing engine, voice FX, hooks, intent matching, stickers, background removal, and the tour
  (skip, remember, reset, replay, every step's target and page).
- **End to end (Playwright + Electron, Mac and Windows CI):**
  - `smoke.test.ts`: text, undo, Bangla UI, stickers, playback.
  - `record.test.ts`: screen recording.
  - `tasks.test.ts`: Home to Reel, hook, transition to all, MP4 export, split and delete the middle, 2×, zoom in and
    spot zoom, voice record + clean + effect + back to original, ad from a photo.
  - `tour.test.ts`: auto-start, skip and remember, full editor tour with every target found and every **Try it**
    pressed, the pages tour, a Learn replay found by a Bangla search, and Reset all tips.
  - `export.test.ts`: decoded pixel and sound checks of exports.

## Not done yet

- Reverse playback.
- Lottie animations: motion graphics are built from the app's own layers instead.
- GIPHY search: skipped for licensing. Your own GIF/WebP/APNG files and emoji stickers work.
- Voice cloning (next milestone).
