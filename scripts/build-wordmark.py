# Dandelion wordmark pipeline — clean vector-typography lockup.
# Renders: brand/wordmark.png (transparent, light text, icon+type hero lockup),
#          brand/wordmark-on-navy.png (navy gradient card baked, for light README),
#          src/renderer/src/assets/dandelion-wordmark.png (compact text-only for nav).
from PIL import Image, ImageDraw, ImageFont
import os

ROOT = 'D:/GIT/MultiFile'
FD = 'C:/Users/stefa/AppData/Local/Temp/dwfonts/'
f900 = FD + 'nunito-1.ttf'  # heaviest weight — verified visually
f800 = FD + 'nunito-0.ttf'
GREEN = '#92d150'      # leaf green, echoes the stem in the icon
TEXT = (238, 240, 244) # off-white
DIM = (150, 160, 185)  # slate for PUBLISH line
S = 4                  # supersample factor

def draw_lockup(d, x, y, scale, with_icon, icon_img=None):
    """Draws the lockup at supersampled scale. Returns total width/height."""
    isize = int(150 * scale) if with_icon else 0
    tx = x
    if with_icon and icon_img:
        ic = icon_img.resize((isize, isize), Image.LANCZOS)
        return isize  # caller pastes; type starts after icon
    return 0

def render(hero=True):
    """hero=True: icon+type. hero=False: compact text-only."""
    sc = S
    icon = Image.open(ROOT + '/brand/icon-1024.png').convert('RGBA')
    # measure pass
    fb = ImageFont.truetype(f900, int(92 * sc * (0.62 if not hero else 1)))
    fs = ImageFont.truetype(f800, int(30 * sc * (0.62 if not hero else 1)))
    w_pre = None
    tmp = Image.new('RGBA', (10, 10))
    td = ImageDraw.Draw(tmp)
    full = 'dandelion'
    w_full = td.textlength(full, font=fb)
    w_pre = td.textlength('dande', font=fb)
    # PUBLISH letterspacing width
    spacing = 14 * sc * (0.62 if not hero else 1)
    w_pub = sum(td.textlength(ch, font=fs) for ch in 'PUBLISH') + spacing * 6
    type_w = max(w_full, w_pub)
    type_h = int(150 * sc * (0.62 if not hero else 1))
    isize = int(170 * sc) if hero else 0
    gap = int(45 * sc) if hero else 0
    pad = int(40 * sc)
    W = int(pad * 2 + isize + gap + type_w + (30*sc if hero else 0))
    H = int(max(isize, type_h) + pad * 2) if hero else int(type_h + pad * 1.4)
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    y_center = H // 2
    x = pad
    if hero:
        ic = icon.resize((isize, isize), Image.LANCZOS)
        iy = y_center - isize // 2
        img.paste(ic, (x, iy), ic)
        x += isize + gap
    ty = y_center - type_h // 2 - int(6*sc)
    d.text((x, ty), 'dande', font=fb, fill=TEXT + (255,))
    d.text((x + w_pre, ty), 'lion', font=fb, fill=GREEN + (255,) if isinstance(GREEN, tuple) else GREEN)
    px = x + int(4 * sc)
    py = ty + int(108 * sc * (0.62 if not hero else 1))
    fspx = int(30 * sc * (0.62 if not hero else 1))
    for ch in 'PUBLISH':
        d.text((px, py), ch, font=fs, fill=DIM + (255,))
        px += d.textlength(ch, font=fs) + spacing
    # crop to content bbox with small margin
    bbox = img.getbbox()
    if bbox:
        m = int(8 * sc)
        img = img.crop((max(0, bbox[0]-m), max(0, bbox[1]-m), min(W, bbox[2]+m), min(H, bbox[3]+m)))
    return img, sc

# 1) hero transparent
hero, sc = render(hero=True)
hero_small = hero.resize((hero.width // sc, hero.height // sc), Image.LANCZOS)
hero_small.save(ROOT + '/brand/wordmark.png')
print('wordmark.png', hero_small.size)

# 2) navy card for light README
cw, chh = hero_small.width + 90, hero_small.height + 70
card = Image.new('RGBA', (cw * S, chh * S), (0, 0, 0, 0))
cd = ImageDraw.Draw(card)
navy1, navy2 = (1, 13, 32), (1, 36, 62)
# vertical gradient in rounded rect: draw gradient then mask
grad = Image.new('RGBA', (cw * S, chh * S))
gd = ImageDraw.Draw(grad)
for yy in range(chh * S):
    t = yy / (chh * S)
    c = tuple(int(navy1[k] + (navy2[k] - navy1[k]) * t) for k in range(3)) + (255,)
    gd.line([(0, yy), (cw * S, yy)], fill=c)
mask = Image.new('L', (cw * S, chh * S), 0)
md = ImageDraw.Draw(mask)
md.rounded_rectangle([0, 0, cw * S - 1, chh * S - 1], 26 * S, fill=255)
card.paste(grad, (0, 0), mask)
hero_big = hero.resize((hero_small.width * S, hero_small.height * S), Image.LANCZOS)
card.paste(hero_big, (45 * S, 35 * S), hero_big)
card = card.resize((cw, chh), Image.LANCZOS)
card.save(ROOT + '/brand/wordmark-on-navy.png')
print('wordmark-on-navy.png', card.size)

# 3) compact text-only for the app nav
nav, nsc = render(hero=False)
nav_small = nav.resize((nav.width // nsc, nav.height // nsc), Image.LANCZOS)
nav_small.save(ROOT + '/src/renderer/src/assets/dandelion-wordmark.png')
print('nav asset', nav_small.size)
