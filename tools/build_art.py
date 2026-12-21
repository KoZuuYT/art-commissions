"""Converts .kra files into web layer packs. Usage:
   python tools/build_art.py "<projects folder>"
The .kra originals are only read, never copied into the site."""
import zipfile, glob, io, os, re, sys, json, zlib
import xml.etree.ElementTree as ET
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw, ImageFont

CFG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "projects_path.txt")   # not published
BASE = sys.argv[1] if len(sys.argv) > 1 else open(CFG, encoding="utf-8").read().strip()
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "art")
NS = '{http://www.calligra.org/DTD/krita}'
MAXSIDE = 1280          # published resolution cap
WM_TEXT = "KOZZY \u00b7 PORTFOLIO"
# default visibility override for files whose groups are all hidden (sprite sheets)
SHOW = {"gatito-coiso": "Neutro bra\u00e7o p cima"}

SKIP_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "skip_layers.txt")   # not published
SKIP = set(open(SKIP_FILE).read().split()) if os.path.exists(SKIP_FILE) else set()     # layer uuids left out of the site

def slugify(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower().replace('&', '-and-')).strip('-')

def lzf(d):
    out = bytearray(); i = 0; n = len(d)
    while i < n:
        c = d[i]; i += 1
        if c < 32:
            out += d[i:i+c+1]; i += c+1
        else:
            l = c >> 5
            if l == 7: l += d[i]; i += 1
            dist = ((c & 31) << 8) + d[i] + 1; i += 1
            l += 2; ref = len(out) - dist
            if dist >= l: out += out[ref:ref+l]
            else: out += (out[ref:] * (l // dist + 1))[:l]
    return out

def read_layer(z, path, W, H, ox, oy):
    f = io.BytesIO(z.read(path))
    head = {}
    while True:
        k, v = f.readline().decode().split()
        head[k] = int(v)
        if k == 'DATA': break
    assert head['PIXELSIZE'] == 4, "only 8-bit RGBA"
    tw, th = head['TILEWIDTH'], head['TILEHEIGHT']
    img = np.zeros((H, W, 4), np.uint8)
    try:
        dp = z.read(path + '.defaultpixel')
        img[:] = (dp[2], dp[1], dp[0], dp[3])
    except KeyError: pass
    for _ in range(head['DATA']):
        x, y, _c, size = f.readline().decode().strip().split(',')
        x, y = int(x)+ox, int(y)+oy
        raw = f.read(int(size))
        if x >= W or y >= H or x+tw <= 0 or y+th <= 0: continue
        data = lzf(raw[1:]) if raw[0] == 1 else raw[1:]
        planes = np.frombuffer(bytes(data), np.uint8).reshape(4, th, tw)
        tile = np.dstack((planes[2], planes[1], planes[0], planes[3]))
        x0, y0 = max(x, 0), max(y, 0); x1, y1 = min(x+tw, W), min(y+th, H)
        img[y0:y1, x0:x1] = tile[y0-y:y1-y, x0-x:x1-x]
    return img

def watermark_mask(w, h):
    font = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", max(22, w//34))
    side = int((w*w + h*h) ** .5) + 40
    m = Image.new('L', (side, side), 0); d = ImageDraw.Draw(m)
    tw = int(d.textlength(WM_TEXT, font=font)); step = font.size * 5
    for row, y in enumerate(range(0, side, step)):
        for x in range(-(row % 2) * tw//2, side, tw + font.size*4):
            d.text((x, y), WM_TEXT, font=font, fill=255)
    m = m.rotate(28, resample=Image.BICUBIC)
    l, t = (side-w)//2, (side-h)//2
    return np.asarray(m.crop((l, t, l+w, t+h)), np.float32) / 255

def stamp(rgba, mask, strength=.12):
    a = np.asarray(rgba).astype(np.float32)
    lum = a[..., :3] @ np.array([.3, .59, .11], np.float32)
    target = np.where(lum < 140, 255., 0.)[..., None]
    k = (mask * strength)[..., None]
    a[..., :3] = a[..., :3]*(1-k) + target*k
    return Image.fromarray((a + .5).astype(np.uint8), 'RGBA')

def webp(im, q=84):
    b = io.BytesIO(); im.save(b, 'WEBP', quality=q, alpha_quality=92, method=4); return b.getvalue()

def scramble(data, key):
    """Light obfuscation so the published files are not openable images."""
    s = zlib.crc32(key.encode()) or 1
    table = bytearray()
    for _ in range(1024):
        s ^= (s << 13) & 0xffffffff; s ^= s >> 17; s ^= (s << 5) & 0xffffffff
        table.append(s & 255)
    a = np.frombuffer(data, np.uint8)
    k = np.resize(np.frombuffer(bytes(table), np.uint8), a.size)
    return (a ^ k).tobytes()

def process(path):
    name = os.path.splitext(os.path.basename(path))[0]
    slug = slugify(name)
    z = zipfile.ZipFile(path)
    x = z.read('maindoc.xml').decode('utf-8', 'replace')
    x = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]|&#x?0*[0-8bBcCeEfF];', '', x)
    image = ET.fromstring(x).find(NS+'IMAGE')
    W, H = int(image.get('width')), int(image.get('height'))
    s = min(1.0, MAXSIDE / max(W, H))
    w, h = round(W*s), round(H*s)
    mask = watermark_mask(w, h)
    files = {n.split('/layers/', 1)[1]: n for n in z.namelist() if '/layers/' in n}
    blobs = bytearray(); count = [0, 0]

    def walk(el):
        result = []
        box = el.find(NS+'layers')
        for c in (box.findall(NS+'layer') if box is not None else []):
            kind = c.get('nodetype')
            if kind not in ('paintlayer', 'grouplayer') or c.get('uuid') in SKIP: continue
            nm = c.get('name') or 'layer'
            node = {'n': nm, 'o': round(int(c.get('opacity', 255))/255, 3),
                    'm': c.get('compositeop'), 'v': int(c.get('visible', '1'))}
            flags = c.get('channelflags') or ''
            if len(flags) == 4 and flags[3] == '0': node['c'] = 1     # inherit alpha
            if re.search(r'assinatura|signature|watermark', nm, re.I): node['l'] = 1
            if kind == 'grouplayer':
                node['k'] = [] ; node['k'] = walk(c)
                if c.get('passthrough') == '1': node['pt'] = 1
                if not node['k']: continue
                count[1] += 1
                if slug in SHOW and nm == SHOW[slug]: node['v'] = 1
            else:
                img = read_layer(z, files[c.get('filename')], W, H, int(c.get('x', 0)), int(c.get('y', 0)))
                if not img[..., 3].any(): continue
                pil = Image.fromarray(img, 'RGBA')
                if s < 1: pil = pil.convert('RGBa').resize((w, h), Image.LANCZOS).convert('RGBA')
                bb = pil.getchannel('A').getbbox()
                if not bb: continue
                part = stamp(pil.crop(bb), mask[bb[1]:bb[3], bb[0]:bb[2]])
                data = webp(part)
                node.update(x=bb[0], y=bb[1], w=bb[2]-bb[0], h=bb[3]-bb[1], at=len(blobs), len=len(data))
                blobs.extend(data)
                count[0] += 1
            result.append(node)
        return result

    tree = walk(image)          # Krita order: top layer first
    merged = Image.open(io.BytesIO(z.read('mergedimage.png'))).convert('RGBA').resize((w, h), Image.LANCZOS)
    if merged.getchannel('A').getbbox() is None:        # nothing visible: compose from packed layers
        canvas = Image.new('RGBA', (w, h), (255, 255, 255, 255))
        def draw(nodes):
            for n in reversed(nodes):
                if not n['v']: continue
                if 'k' in n: draw(n['k']); continue
                part = Image.open(io.BytesIO(bytes(blobs[n['at']:n['at']+n['len']]))).convert('RGBA')
                layer = Image.new('RGBA', (w, h)); layer.paste(part, (n['x'], n['y']))
                if n.get('c'): continue
                canvas.alpha_composite(layer)
        draw(tree); merged = canvas
    else:
        merged = stamp(merged, mask, .10)
    flat = Image.new('RGBA', merged.size, (255, 255, 255, 255)); flat.alpha_composite(merged)
    thumb = flat.copy(); thumb.thumbnail((640, 480), Image.LANCZOS)
    for suffix, data in (('layers', bytes(blobs)), ('full', webp(flat, 86)), ('thumb', webp(thumb, 80))):
        open(os.path.join(OUT, f'{slug}.{suffix}.bin'), 'wb').write(scramble(data, slug))
    return {'slug': slug, 'file': name, 'w': w, 'h': h, 'layers': count[0], 'groups': count[1],
            'tree': tree, 'bytes': len(blobs)}

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    files = sorted(glob.glob(BASE+r"\comissoes\**\*.kra", recursive=True)) + sorted(glob.glob(BASE+r"\thumbs do max\*.kra"))
    only = [a for a in sys.argv[2:] if a.lower().endswith('.kra')]   # optional: rebuild just these files
    if only:
        files = only
    with Pool(max(2, os.cpu_count()-2)) as p:
        arts = p.map(process, files, chunksize=1)
    if only:   # merge into the existing index
        idx = os.path.join(OUT, '_index.json')
        old = {a['slug']: a for a in json.load(open(idx, encoding='utf-8'))}
        for a in arts:
            old[a['slug']] = {k: v for k, v in a.items() if k != 'tree'}
        for a in arts:
            json.dump(a.pop('tree'), open(os.path.join(OUT, a['slug']+'.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        json.dump(list(old.values()), open(idx, 'w', encoding='utf-8'), ensure_ascii=False)
        print('added/updated:', [a['slug'] for a in arts], sum(a['layers'] for a in arts), 'layers')
        import make_tags
        sys.exit(0)
    for a in arts:
        json.dump(a.pop('tree'), open(os.path.join(OUT, a['slug']+'.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump(arts, open(os.path.join(OUT, '_index.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print(len(arts), 'artworks,', sum(a['layers'] for a in arts), 'layers,', round(sum(a['bytes'] for a in arts)/1e6, 1), 'MB of layers')
    import make_tags   # refreshes docs/js/catalog.js
