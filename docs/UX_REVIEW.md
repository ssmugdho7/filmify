# Desktop app: usability review (pages, simple editor, onboarding)

This review covers the redesign of the desktop app (`apps/desktop`). The old layout was one editor screen with a
toolbar of dialogs and an Inspector. The new layout has:

- a **Home** page that asks what you want to make,
- a left nav of full pages,
- a CapCut-style **Editor** with the most-used tools up front,
- a 5-step **Ad Maker**,
- **Create Content** for videos from genre presets, notes and footage,
- **My Voices** and optional AI provider settings with Token Saver,
- a **first-video tour**, a guided Editor tour and a searchable **Learn** page.

Screenshots from the previous desktop review are in [`docs/screenshots`](screenshots/). They are made with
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
| — | Onboarding (first run) | Editor tour | 1 to start the quick tour | Home explains Create Content, pacing, voice and Token Saver. The first Editor visit offers its own guided tour. Learn can replay both tours in English and Bangla. |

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


## No-key content benchmark

On December 7, 2026, we ran the same creator briefs through the previous and updated packaged apps on an
Apple Silicon Mac. Each run used a fresh profile with HTTP and HTTPS blocked and registered zero network
attempts. English and Bangla narration used installed system voices. FFprobe checked H.264 video, AAC audio,
dimensions and duration. Timings are from one run of each build and will vary by machine and voice.

| Sample | Runtime | First scene | Longest narration gap | Build to Editor | MP4 export |
|---|---:|---:|---:|---:|---:|
| English how-to Reel | 30.0 → 24.8 s | 6.6 → 2.0 s | 3.4 → 1.6 s | 4.3 s → 2.3 s | 4.8 s → 3.8 s |
| Bangla Islamic Content Reel | 30.0 → 27.5 s | 4.4 → 4.0 s | 2.4 → 1.6 s | 2.3 s → 1.8 s | 4.3 s → 3.8 s |
| Bangla Storytelling video | 120.0 → 120.0 s | 12.2 → 3.5 s | 1.6 → 1.1 s | 7.3 s → 5.3 s | 16.9 s → 16.9 s |

The two-line medium brief previously produced a 120-second cut with an 80-second narration gap. The updated
app identifies it as roughly seven seconds of usable material and keeps the brief open for revision. The
exact-length option remains available when a creator plans to fill the extra time with footage. Compared with
the previous Reel, the opening now uses the creator's actual question and the cut no longer shows template
directions such as “Walk through the steps.” The benchmark checks that captions preserve the supplied narration.

For an audience review, the opening should deliver the title's promise and the video should contribute an
original detail, example or perspective. These checks reflect platform guidance. Audience retention and
qualified views require data from published videos. [YouTube audience retention guide](https://support.google.com/youtube/answer/9314415) · [Meta's original Reels guidance](https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/)

To repeat the benchmark, use [benchmark-content.cjs](../apps/desktop/scripts/benchmark-content.cjs) from the
desktop app folder. The app checks the three exported videos and the sparse-brief behavior. The benchmark also
writes the timings and rendered videos to its temporary output folder.

## Client editing and delivery recheck

At the 1100×700 minimum window size, the project controls, tool row, preview and timeline share the
Editor. The recheck covers keyboard clip selection, Snap, Fit timeline, custom dimensions and project frame
rate. Switching projects prompts to save, discard or cancel when the current project has changes.

The revision workflow saves and reopens a separate project file, then exports a 640×360 MP4 at 24 fps
from a 50 fps project. The test reads the output file to verify those dimensions and frame rate. A
failed output path produces a job error and leaves the dialog ready to close and retry.

AI Edit tests use a mock vision-capable provider. They verify text, a brief and a reference image,
the review step before applying, one-step undo, and rejection of stale or invalid plans. The English
and Bangla tours show the editor controls alongside Create Content, local narration and Token Saver.
The guided exercises run in a practice project with the working project restored afterward.

## Recording, annotation and workspace checks

The 1100×700 desktop layout keeps the preview, primary tools and timeline together. Additional tools,
clip actions, properties and timeline height can be changed independently. Playback focus shows the
same rendered cut as the timeline.

Recording checks use synthetic screen, camera and microphone sources. They verify audio-only output,
camera video, and a freeze-and-draw mark in the recorded pixels. Editor checks confirm the annotation
track appears in a frame export and disappears when hidden. Module checks exercise persistent
workspace selection and remove a local cache fixture while preserving a project file.

## Tests

- **Unit (Vitest):** editing engine, voice FX, hooks, intent matching, stickers, background removal, and the tour
  (skip, remember, reset, replay, every step's target and page).
- **End to end (Playwright + Electron, Mac and Windows CI):**
  - `smoke.test.ts`: text, undo, Bangla UI, stickers, playback.
  - `record.test.ts`: screen recording.
  - `tasks.test.ts`: Home to Reel, hook, transition to all, MP4 export, split and delete the middle, 2×, zoom in and
    spot zoom, voice record + clean + effect + back to original, ad from a photo.
  - `content.test.ts`: local voice, fitted and exact timing, shot selection, and a narrated MP4 export.
  - `token-saver.test.ts`: saved opt-in, request size, output-limit handling, local fallbacks and no retries using a mock server.
  - `tour.test.ts`: Home quick start, auto-start, skip and remember, full editor tour with every target found and every **Try it**
    pressed, the pages tour, a Learn replay found by a Bangla search, and Reset all tips.
  - `export.test.ts`: decoded pixel and sound checks of exports.

## Not done yet

- Reverse playback.
- Lottie animations: motion graphics are built from the app's own layers instead.
- GIPHY search: skipped for licensing. Your own GIF/WebP/APNG files and emoji stickers work.
