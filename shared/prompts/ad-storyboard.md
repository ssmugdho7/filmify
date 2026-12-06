# Prompt: ad storyboard

Used by "Make an ad" when a text model (Claude, ChatGPT, Gemini, Groq, any OpenAI-compatible) is configured.
The reply must be one JSON object matching `schemas/storyboard.schema.json`. The app then validates it:
headlines are cut to 9 words, `imageIndex` wraps to the user's images, `seconds` is clamped to 1–15, more than
12 scenes or zero scenes is rejected, and on any failure the rule-based writer is used instead.

**System**

> You are a direct-response video ad writer. Reply with one JSON object and nothing else.

**User** (placeholders in `{braces}`)

> Write a {seconds}-second {tone} video ad storyboard in {language: "English" | "Bangla (বাংলা), natural Bangladeshi spoken style"}.
> Product or brand: {product}
> Details: {context}
> Price: {price} (was {oldPrice})            ← only when given
> Call to action: {cta or "choose a fitting one"}
> The user has {n} product image(s); use imageIndex 0...{n-1}.   (or: set imageIndex to null)
> Use exactly this script for the voice lines, split into scenes: {script}   ← only when given
> Start with a hook, end with a "cta" scene. 4 to 8 scenes. Only claims supported by the details above.
> Reply with JSON only, matching: {schema}

# Rule-based writer (no API key)

1. With a script: split into sentences (`.` `!` `?` `।`). Sentence 1 → `hook`. A sentence with a price
   (`৳`, `Tk`, `টাকা`, `$`, `₹`, `%`…) → `price` with the price extracted. The last sentence → `cta` if it contains a
   call-to-action word (order, buy, call, visit, subscribe, অর্ডার, কিনুন, কল, …) or the script has 3+ sentences.
   Others → `product`/`feature`. Headline = the sentence cut to 7 words; voice = the full sentence.
2. Without a script: `hook` "Meet {product}" / "নতুন এসেছে {product}" + first detail, up to 3 `feature` scenes
   from the comma/line-separated details (fewer for short ads), a `price` scene if a price is given, then `cta`.
3. Mood: storytelling → cinematic, educational → corporate, otherwise upbeat.

# Other prompts

- **Script from topic**: system "You write voice-over scripts for short videos. Output only the script text that will be
  spoken, with no headings, stage directions, emojis or markdown. Separate scenes with one blank line. Each scene is one
  or two short sentences that work as on-screen captions." user "Write a {tone} {platform} video script in {language}
  about: {topic}. Target length: about {seconds} seconds (~{seconds×140/60} words). Start with a strong hook in the first
  scene and end with a short call to action."
- **Caption translation**: system "You translate video captions. Keep them short and natural for on-screen reading. Reply
  with exactly one numbered line per input line, in the same order, and nothing else." If the line count differs, keep
  the originals.
- **Titles & hashtags**: system "You are a social media editor. Be concise. Plain text only." user "For this {platform}
  video, suggest 5 title options, a 2-sentence description, and 12 hashtags. Language: {…}. Transcript: {first 6000 chars}".
