"""Builds docs/banner.gif, the picture shown when the site link is pasted in Discord, WhatsApp etc.
WhatsApp shows only the first frame and dislikes heavy files, so keep it under ~600 KB."""
import io, os
from PIL import Image, ImageDraw, ImageFont
import build_art as B

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# (artwork id, horizontal focus 0..1 used when cropping)
ARTS = [("max-bachira-and-monster", .42), ("max-vergil", .5), ("max-hiori", .45),
        ("genos", .82), ("max-demon-king", .45), ("joe-ninja", .5)]
W, H, PANEL = 800, 420, 330
BG, PINK, YELLOW, CYAN, WHITE, MUTED = (12, 10, 18), (255, 46, 114), (255, 217, 61), (56, 225, 255), (255, 255, 255), (170, 164, 190)

def font(size, name="segoeuib"):
    return ImageFont.truetype(rf"C:\Windows\Fonts\{name}.ttf", size)

def art(slug, focus):
    data = open(os.path.join(ROOT, "docs", "art", slug + ".full.bin"), "rb").read()
    im = Image.open(io.BytesIO(B.scramble(data, slug))).convert("RGB")
    aw, ah = W - PANEL, H
    s = max(aw / im.width, ah / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    x = round((im.width - aw) * focus)
    return im.crop((x, 0, x + aw, ah))

def frame(i):
    f = Image.new("RGB", (W, H), BG)
    f.paste(art(*ARTS[i]), (PANEL, 0))
    d = ImageDraw.Draw(f)
    d.polygon([(PANEL, 0), (PANEL + 34, 0), (PANEL, H)], fill=BG)          # slanted edge
    d.line([(PANEL + 36, 0), (PANEL + 2, H)], fill=PINK, width=5)
    name = font(70, "seguibl")
    d.text((28, 18), "kozzy", font=name, fill=WHITE)
    d.text((28 + d.textlength("kozzy", font=name), 18), ".", font=name, fill=PINK)
    d.text((31, 108), "ART COMMISSIONS", font=font(23), fill=CYAN)
    d.text((31, 138), "anime / manga style", font=font(18, "segoeui"), fill=MUTED)
    d.text((28, 176), "$30 USD", font=font(46, "seguibl"), fill=YELLOW)
    d.text((31, 236), "£40 GBP · full color, average", font=font(17, "segoeui"), fill=MUTED)
    for row, line in enumerate(("PayPal only · pay first", "Delivery: 1–3 days average", "Discord: kozzy.")):
        y = 278 + row * 31
        d.ellipse([31, y + 9, 39, y + 17], fill=PINK)
        d.text((50, y), line, font=font(19), fill=WHITE)
    for k in range(len(ARTS)):                                              # slide dots
        x = 31 + k * 22
        d.rounded_rectangle([x, 392, x + (16 if k == i else 7), 399], 3, fill=YELLOW if k == i else (80, 72, 105))
    return f

frames = [frame(i) for i in range(len(ARTS))]
# one shared palette keeps the text panel identical between frames, so only the art is re-stored
sheet = Image.new("RGB", (W, H * len(frames)))
for i, f in enumerate(frames):
    sheet.paste(f, (0, H * i))
pal = sheet.quantize(192, method=Image.MEDIANCUT)
q = [f.quantize(palette=pal, dither=Image.NONE) for f in frames]
out = os.path.join(ROOT, "docs", "banner.gif")
q[0].save(out, save_all=True, append_images=q[1:], duration=1800, loop=0, optimize=True, disposal=1)
print(os.path.getsize(out) // 1024, "KB")
