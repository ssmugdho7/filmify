"""Generate original illustrated rushes for the coffee tutorial."""
import math
import random
import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

destination = Path(sys.argv[1])
destination.mkdir(parents=True, exist_ok=True)
fonts = Path(__file__).resolve().parents[4] / "shared/assets/fonts"
def text_font(size):
    return ImageFont.truetype(str(next(fonts.rglob('HindSiliguri-Bold.ttf'))), size)

def coffee(name, palette, index):
    width, height = 1280, 720
    image = Image.new("RGB", (width, height))
    d = ImageDraw.Draw(image)
    top, bottom, cream, coffee_color = palette
    for y in range(height):
        p = y / height
        d.line((0, y, width, y), fill=tuple(round(a + (b - a) * p) for a,b in zip(top,bottom)))
    randomizer = random.Random(841)
    for _ in range(2400):
        x, y = randomizer.randrange(width), randomizer.randrange(height)
        tint = 6 if randomizer.random() > 0.5 else -6
        d.point((x,y), fill=tuple(max(0, min(c + tint, 255)) for c in image.getpixel((x,y))))
    d.rounded_rectangle((33, 33, 1247, 687), radius=22, outline=(*cream,), width=2)
    d.line((85, 104, 660, 104), fill=cream, width=2)
    d.text((83, 70), "THE MORNING LAB    /    COFFEE SERIES", font=text_font(23), fill=cream, anchor="ls")
    left = 740 if index != 2 else 770
    d.ellipse((left-161, 175, left+301, 640), fill=bottom, outline=cream, width=3)
    d.ellipse((left+200, 340, left+333, 468), fill=cream)
    d.ellipse((left+221, 362, left+306, 445), fill=bottom)
    d.ellipse((left-92, 240, left+236, 568), fill=cream)
    d.ellipse((left-69, 263, left+213, 545), fill=coffee_color)
    for ring in range(4):
        r = 86 + 10 * ring
        d.arc((left+71-r, 404-r, left+71+r, 404+r), 14 + 35*ring, 250 + 17*ring, fill=cream, width=4)
    if index == 1:
        d.polygon([(1280, 55), (1159, 126), (1101, 211), (1073, 179), (1089, 101), (1159, 38)], fill=cream)
        d.line((1101, 200, 1003, 279, 901, 348, 836, 393), fill=cream, width=8)
        d.ellipse((822, 378, 847, 405), fill=cream)
    for i in range(9):
        a = .9 + .31*i
        x, y = left + 70 + math.cos(a)*253, 403 + math.sin(a)*253
        d.ellipse((x-11, y-7, x+11, y+7), fill=coffee_color)
        d.line((x-3,y-5,x+3,y+5), fill=cream, width=1)
    title = ["Brew better\ncoffee", "Pour in\nslow circles", "Enjoy every\nsip"][index]
    d.multiline_text((77, 208), title, font=text_font(81), fill=cream, spacing=1)
    d.text((83, 621), f"COFFEE AT HOME    /    0{index + 1}", font=text_font(22), fill=cream)
    image.save(destination / f"{name}.png")
    if index < 2:
        subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(destination / f"{name}.png"),
          "-f", "lavfi", "-i", f"sine=frequency={295+index*80}:sample_rate=48000",
          "-vf", "zoompan=z='1+on*0.00036':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=150:s=960x540:fps=25",
          "-af", "volume=0.12", "-t", "6", "-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "6",
          "-pix_fmt", "yuv420p", "-c:a", "libopus", str(destination / f"{name}.webm")], check=True)

coffee("01 Wide", ((74,44,32),(31,26,22),(255,223,174),(76,40,26)), 0)
coffee("02 Pour", ((34,86,80),(15,36,32),(242,229,174),(97,49,29)), 1)
coffee("03 Cup", ((108,62,36),(47,19,14),(255,223,174),(90,38,22)), 2)
green = Image.new("RGB", (1280,720), "#00ff00")
d = ImageDraw.Draw(green)
d.rounded_rectangle((410,250,870,470),radius=32,fill="#182927")
d.text((640,360), "TIP  /  POUR SLOWLY", fill="#ffa960", font=text_font(44), anchor="mm")
green.save(destination / "Green screen tip.png")
