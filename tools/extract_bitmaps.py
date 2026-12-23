"""Extraherar alla bitmaps ur extracted/dir/**.dir till extracted/gfx/<fil>/<num>_<namn>.png + index.json"""
import glob, json, os, re, struct, sys, collections
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from director import DirFile

def unpack(b, want):
    """PackBits. Data vars längd redan stämmer är okomprimerad."""
    if len(b) >= want: return bytes(b[:want]), 'raw'
    out = bytearray(); i = 0; n = len(b)
    while i < n and len(out) < want:
        c = b[i]; i += 1
        if c < 128: out += b[i:i + c + 1]; i += c + 1
        else:
            if i >= n: break
            out += b[i:i + 1] * (257 - c); i += 1
    ok = 'rle' if len(out) == want else 'kort(%d/%d)' % (len(out), want)
    return bytes(out[:want].ljust(want, b'\0')), ok

def mac_palette():
    v = [255, 204, 153, 102, 51, 0]
    p = [(r, g, b) for r in v for g in v for b in v][:-1]
    ramp = [238, 221, 187, 170, 136, 119, 85, 68, 34, 17]
    p += [(x, 0, 0) for x in ramp] + [(0, x, 0) for x in ramp] + [(0, 0, x) for x in ramp] + [(x, x, x) for x in ramp]
    return np.array(p + [(0, 0, 0)], np.uint8)
MAC = mac_palette()
GRAY = np.repeat(np.arange(255, -1, -1, dtype=np.uint8)[:, None], 3, 1)
# Directors Windows-palett (version 5 och senare), index 0 = vitt. Färgvärdena är kontrollerade mot ScummVM (engines/director).
WIN = np.frombuffer(bytes.fromhex(
    'ffffff00ffffff00ff0000ffffff0000ff00ff0000808080a0a0a4fffbf0333333996600336633003399cc00ff880000ffcc66ff99ccddddddff9900ff66ffff'
    '66ccff6699ff6666ff6633ff6600ff33ffff33ccff3399ff3366ff3333ff3300ff00ccff0099ff0066ff0033ccffffccffccccff99ccff66ccff33ccff00cccc'
    'ffcccccccccc99cccc66cccc33cccc00cc99ffcc99cccc9999cc9966cc9933cc9900cc66ffcc66cccc6699cc6666cc6633cc6600cc33ffcc33cccc3399cc3366'
    'cc3333cc3300d408ffcc00cccc0099cc0066cc0033cc000099ffff99ffcc99ff9999ff6699ff3399ff0099ccff99cccc99cc9999cc6699cc3399cc009999ff99'
    '99cc9999999999669999339999009966ff9966cc996699996666996633a166009933ff9933cc9933999933669933339933009900ff9900cc9900999900669900'
    '3399000066ffff66ffcc66ff9966ff6666ff3366ff0066ccff66cccc66cc9966cc6666cc3366cc006699ff6699cc6699996699666699336699006666ff6666cc'
    '6666996666666666336666006633ff6633cc6633996633666633336633006600ff6600cc66009966006666003366000033ffff33ffcc33ff9933ff6633ff3333'
    'ff0033ccff33cccc33cc9933cc6633cc3333cc003399ff3399cc3399993399663399333399003366ff3366cc336699336666336e333366003333ff3333cc3333'
    '9933336633333b3333003300ff3300cc33009933006633003333000000ffcc00ff9900ff6600ff3300ccff00cccc00cc9900cc6600cc3300cc000099ff0099cc'
    '0099990099660099330099000066ff0066cc0066990066660066330066000033ff0033cc0033a10033660033330033000000cc000099000066000033ee0000dd'
    '0000aa000090000077000055000044000022000011000000ee0000dd0000aa000088000077000055000044000022000011000000ee0000dd0000aa0000880000'
    '77000055000044000022000011222230ff9999ffccff99d4ff99d499ffff99f0f0f0a6c8f0c0dcc0c0c0c0008080800080000080808000008000800000000000'), np.uint8).reshape(256, 3)
BUILTIN = {0: MAC, -2: GRAY, -101: WIN}     # inbyggda paletter som de lagras i filen: Directors nummer + 1

def decode(m, palettes):
    s = m.spec
    pitch, t, l, b, r = struct.unpack_from('>Hhhhh', s); pitch &= 0x7fff
    w, h = r - l, b - t; regY, regX = struct.unpack_from('>hh', s, 18)
    depth = s[23] if pitch and len(s) > 23 else 1
    lib, pal = struct.unpack_from('>hh', s, 24) if len(s) >= 28 else (-1, 0)
    meta = dict(num=m.num, name=m.name, w=w, h=h, regX=regX - l, regY=regY - t, depth=depth)
    d = m.data('BITD')
    if d is None or w <= 0 or h <= 0: return None, dict(meta, note='saknar BITD')
    raw, how = unpack(d, pitch * h)
    a = np.frombuffer(raw, np.uint8).reshape(h, pitch)
    if depth == 32:
        if how == 'raw': c = a.reshape(h, pitch // 4, 4)[:, :w]
        else: c = a.reshape(h, 4, pitch // 4).transpose(0, 2, 1)[:, :w]
        rgb = c[:, :, 1:4]
    elif depth == 16:
        if how == 'raw': v = a.reshape(h, pitch // 2, 2)[:, :w].astype(np.uint16)
        else: v = a.reshape(h, 2, pitch // 2).transpose(0, 2, 1)[:, :w].astype(np.uint16)
        v = (v[:, :, 0] << 8) | v[:, :, 1]
        ch = [(v >> k) & 31 for k in (10, 5, 0)]
        rgb = np.stack([(x << 3) | (x >> 2) for x in ch], -1).astype(np.uint8)
    elif depth == 8:
        p = palettes.get(pal) if pal > 0 else BUILTIN.get(pal)
        if p is None: p = MAC; meta['note'] = 'palett %d ersatt med Mac' % pal
        rgb = p[a[:, :w]]; meta['pal'] = pal
    elif depth == 1:
        bits = np.unpackbits(a, axis=1)[:, :w]; rgb = np.stack([255 - bits * 255] * 3, -1).astype(np.uint8)
    else: return None, dict(meta, note='djup %d stöds ej' % depth)
    if how.startswith('kort'): meta['note'] = how
    al = m.data('ALFA')
    if al is not None and len(s) > 22 and s[22] & 0x10:      # bit 0x10 = useAlpha, annars är kanalen skräp
        aw = next((x for x in (w, w + 1, (w + 3) // 4 * 4) if unpack(al, x * h)[1] in ('raw', 'rle') and fits(al, x * h)), None)
        if aw is None: meta['note'] = 'ALFA-storlek okänd'
        else:
            q = np.frombuffer(unpack(al, aw * h)[0], np.uint8).reshape(h, aw)[:, :w]
            rgb = np.dstack([rgb, q]); meta['alpha'] = True
    if al is None and depth == 32 and len(s) > 22 and s[22] & 0x10:                    # alfan ligger i bilddatans första kanal
        rgb = np.dstack([rgb, c[:, :, 0]]); meta['alpha'] = True
    return Image.fromarray(np.ascontiguousarray(rgb)), meta

def fits(b, want):
    """Sant om dekomprimering förbrukar all data exakt vid 'want' byte."""
    if len(b) == want: return True
    i = tot = 0
    while i < len(b):
        c = b[i]
        if c < 128: tot += c + 1; i += c + 2
        else: tot += 257 - c; i += 2
    return tot == want

def one(job):
    """Extraherar del i av k för en fil; stora filer delas på flera processer."""
    p, part, parts = job
    if True:
        n = p.split('/')[2]; f = DirFile(p); ms = list(f.members())
        pals = {}
        for m in ms:
            if m.type == 'palette' and m.data('CLUT'):
                c = np.frombuffer(m.data('CLUT'), '>u2').reshape(-1, 3) >> 8
                q = np.zeros((256, 3), np.uint8); q[:len(c)] = c; pals[m.num] = pals[m.num - 1] = q
        idx = []; out = 'extracted/gfx/' + n
        for m in [x for x in ms if x.type == 'bitmap'][part::parts]:
            im, meta = decode(m, pals)
            if im:
                os.makedirs(out, exist_ok=True)
                meta['file'] = '%d_%s.png' % (m.num, re.sub(r'[^\w\-]+', '_', m.name))
                im.save(os.path.join(out, meta['file']))
            idx.append(meta)
        return n, idx

def main():
    from concurrent.futures import ProcessPoolExecutor
    jobs = []
    for p in sorted(glob.glob('extracted/dir/*/*.dir'), key=os.path.getsize, reverse=True):
        k = 8 if os.path.getsize(p) > 2e7 else 1; jobs += [(p, i, k) for i in range(k)]
    res = collections.defaultdict(list)
    with ProcessPoolExecutor(max(2, (os.cpu_count() or 4) - 2)) as ex:
        for n, idx in ex.map(one, jobs): res[n] += idx
    for n, idx in sorted(res.items()):
        if not idx: continue
        idx.sort(key=lambda x: x['num']); os.makedirs('extracted/gfx/' + n, exist_ok=True)
        json.dump(idx, open('extracted/gfx/%s/index.json' % n, 'w'), ensure_ascii=False, indent=0)
        print(n, len(idx), collections.Counter(x.get('note', 'ok') for x in idx).most_common(6))
if __name__ == '__main__': main()
