# Draws the Morning Brief app icon: a white coffee cup with steam on the site's accent blue.
# Drawn at 1024px and downsampled, so edges are anti-aliased. The glyph stays inside the
# maskable safe zone (a circle of 40% radius), so one drawing serves every purpose.
import sys
from PIL import Image, ImageDraw

out = sys.argv[1]
S = 1024
BLUE = (37, 99, 235, 255)     # --accent, light theme
WHITE = (255, 255, 255, 255)

def glyph(d):
    # steam: three gentle sine waves with round ends
    import math
    for x0 in (395, 475, 555):
        pts = [(x0 + 22 * math.sin((y - 250) / 120 * 2 * math.pi), y) for y in range(250, 371, 4)]
        d.line(pts, fill=WHITE, width=30, joint="curve")
        for px, py in (pts[0], pts[-1]):
            d.ellipse((px - 15, py - 15, px + 15, py + 15), fill=WHITE)
    # handle, then the body over its inner half
    d.ellipse((585, 470, 775, 660), outline=WHITE, width=52)
    d.rounded_rectangle((285, 420, 665, 730), radius=70, fill=WHITE)
    d.rectangle((285, 420, 665, 520), fill=WHITE)            # square top rim
    # saucer
    d.rounded_rectangle((230, 765, 790, 815), radius=25, fill=WHITE)

def save(img, size, name):
    img.resize((size, size), Image.LANCZOS).save(f"{out}/{name}", optimize=True)

# Full-bleed: maskable (Android crops it) and apple-touch-icon (iOS rounds it, and shows
# transparency as black, so it must be opaque).
full = Image.new("RGBA", (S, S), BLUE)
glyph(ImageDraw.Draw(full))
save(full, 512, "icon-maskable-512.png")
save(full.convert("RGB"), 180, "apple-touch-icon.png")

# "any": a rounded square with transparent corners, for launchers that show the icon as-is.
anyi = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(anyi)
d.rounded_rectangle((0, 0, S - 1, S - 1), radius=220, fill=BLUE)
glyph(d)
save(anyi, 192, "icon-192.png")
save(anyi, 512, "icon-512.png")
