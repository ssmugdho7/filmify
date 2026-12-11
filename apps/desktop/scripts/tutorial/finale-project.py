"""Prepare the editable example shown in the course finale."""
import json
import math
from pathlib import Path
import sys
from uuid import uuid4

work, sources, voices = (Path(arg).resolve() for arg in sys.argv[1:4])
language = sys.argv[4]
work.mkdir(parents=True, exist_ok=True)
assets = Path(__file__).resolve().parents[4] / "shared" / "assets"
bn = language == "bn"

def rgba(r, g, b, a=1):
    return dict(r=r, g=g, b=b, a=a)

def content(kind, value):
    return {kind: {"_0": value}}

def transform(x=.5, y=.5, scale=1, rotation=0):
    return dict(x=x, y=y, scale=scale, rotation=rotation, opacity=1)

def clip(kind, value, start, duration, **settings):
    return dict(id=str(uuid4()), content=content(kind, value), start=start, duration=duration, **settings)

def track(name, kind, clips):
    return dict(id=str(uuid4()), name=name, kind=kind, clips=clips, isHidden=False, isMuted=False)

def example(portrait):
    name = "Short" if portrait else "YouTube"
    aspect = "portrait9x16" if portrait else "landscape16x9"
    bg, foreground, text, voice, media, cues = ([] for _ in range(6))
    cream = rgba(.99,.91,.77)
    accent = rgba(.49,.91,.77)
    dark = rgba(.04,.09,.076)
    orange = rgba(.97,.68,.4)
    spoken = json.loads((voices / "finale-drink.json").read_text())
    assets_used = [
        ("wide", sources / "01 Wide.webm", "video", 6),
        ("pour", sources / "02 Pour.webm", "video", 6),
        ("cup", sources / "03 Cup.png", "image", 5),
        ("score", assets / "music/calm.m4a", "audio", 64),
        ("voice", voices / "finale-drink.wav", "audio", spoken["phrases"][-1]["end"] + .5)
    ]
    for id, path, kind, duration in assets_used:
        if not path.exists():
            raise ValueError(f"Missing example media: {path.name}")
        media.append(dict(id=id, url=path.as_uri(), kind=kind, duration=duration))
    title = ["ঘরে বানান\nদারুণ কফি", "ধীরে ঢালুন", "তৈরি আপনার কফি"] if bn else ["A better cup\nat home", "Pour slowly", "Ready to sip"]
    beats = ["০১  /  প্রস্তুতি", "০২  /  ঢালুন", "০৩  /  উপভোগ"] if bn else ["01  /  PREP", "02  /  POUR", "03  /  SERVE"]
    sub = ["ফিল্টার ভিজিয়ে নিন", "ছোট ছোট বৃত্তে পানি দিন", "একটু অপেক্ষা করে চেখে দেখুন"] if bn else ["Rinse the filter", "Use small circles", "Let it settle, then taste"]
    cut = [0, 5, 10, 15]
    tts_offset = .40
    voice_length = spoken["phrases"][-1]["end"]
    # Align the three picture edits to the changes in the example voice-over.
    assert len(spoken["phrases"]) >= 3, spoken["phrases"]
    cut[1:3] = [round((tts_offset+line["start"])*30)/30 for line in spoken["phrases"][1:3]]
    cut[3] = max(cut[2]+3.2, math.ceil((voice_length + tts_offset + .75)*30)/30)
    for i, line in enumerate(spoken["phrases"]):
        words = line["text"].split()
        end = tts_offset+line["end"]
        start = tts_offset+line["start"]
        spans = []
        cursor = start
        for word in words:
            word_end = cursor + (end-start)/len(words)
            spans.append({"text":word,"start":cursor,"end":word_end})
            cursor = word_end
        cues.append({"id":str(uuid4()),"words":spans})
    voice.append(clip("media","voice",tts_offset,voice_length,volume=1,fadeIn=.08,fadeOut=.12))
    bg.append(clip("gradient",dict(colors=[dark,rgba(.12,.21,.16),rgba(.29,.16,.09)],angle=145,drift=0),0,cut[3]))
    for i,id in enumerate(("wide","pour","cup")):
        start,end = cut[i:i+2]
        seconds=end-start
        # Hold the original illustration if a sentence needs more time than the rush.
        speed = min(1,5.82/seconds)
        shift=.51 if portrait else .71
        scale=.985 if portrait else .51
        y = .43 if portrait else .48
        foreground.append(clip("media",id,start,seconds,speed=speed,volume=0,
            baseTransform=transform(shift,y,scale),
            keyframes=[dict(id=str(uuid4()),time=0,transform=transform(shift,y,scale),easing="easeInOut"),
                       dict(id=str(uuid4()),time=seconds-.03,transform=transform(shift,y,scale*(1.018 if i != 1 else 1.075)),easing="easeInOut")],
            transitionIn="crossfade" if i else "none",transitionDuration=.34,fadeIn=.25,fadeOut=.22))
        def title_clip(value,x,y,size,color,animation="fadeUp",delay=.09):
            return clip("text",dict(text=value,fontName="Hind Siliguri Bold",fontSize=size,color=color,
                strokeWidth=0,animation=animation,wrap=.88 if portrait else .38),start+delay,seconds-delay-.11,
                baseTransform=transform(x,y),fadeOut=.16)
        x=.5 if portrait else .235
        text.append(title_clip(beats[i],x,.135 if portrait else .26,45 if portrait else 37,accent))
        text.append(title_clip(title[i],x,.235 if portrait else .435,107 if portrait else 95,cream,delay=.23))
        text.append(title_clip(sub[i],x,.655 if portrait else .63,44 if portrait else 40,cream,delay=.42))
        text.append(clip("shape",dict(kind="rectangle",size=dict(width=160,height=4),fill=orange,strokeWidth=0),start+.15,seconds-.26,
            baseTransform=transform(x,.29 if portrait else .54),fadeIn=.2,fadeOut=.16))
    return dict(name=f"Brew better coffee {name}",aspect=aspect,fps=30,background=dark,media=media,
        tracks=[track("Video 1","visual",bg),track("Illustrations","visual",foreground),track("Titles","visual",text),
                track("Music","audio",[clip("media","score",0,cut[3],volume=.24,fadeIn=.55,fadeOut=1.15)]),
                track("Voice","audio",voice),track("Captions","caption",[])],
        captions=cues,captionStyle="minimalLower",duckLevel=.42)

jobs = []
for portrait in (False,True):
    format = "vertical" if portrait else "wide"
    project = work / f"{language}-{format}.filmify"
    project.write_text(json.dumps(example(portrait),ensure_ascii=False),encoding="utf8")
    jobs.append(dict(name=format,project=str(project),out=str(work/f"{language}-{format}.mp4"),samples=[]))
(work/f"{language}-jobs.json").write_text(json.dumps({"jobs":jobs}),encoding="utf8")
