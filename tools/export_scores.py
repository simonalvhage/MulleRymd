"""Exporterar scoren (VWSC) och markörerna (VWLB) för filmer som spelas bildruta för bildruta.

Huvudspelet styrs helt av skript i bildruta 1 och behöver ingen score. Det gäller bara startmenyn (LbMenu)
och eftertexterna (credits). Utdata: web/public/assets/data/scores.json.

Formatet (Director MX 2004, scoreversion 13), utrett ur filerna:
- Bildruta: 1006 kanaler à 48 byte, lagrade som ändringar mot förra bildrutan.
  Kanal 0 = bildrutans skript, 1 = tempo, 3 = ljud, 6.. = sprite 1...
- Sprite: typ(1) ink(1: låga 6 bitar = ink, 0x80 = sträckt till bredd/höjd, annars medlemmens egen storlek) förgrund(1) bakgrund(1) castLib(2) medlem(2) spann(4) y(2) x(2) höjd(2) bredd(2)
  färgkod(1) blend(1, 0 = helt synlig) ...
- Spann (post n i VWSC): start(4) slut(4) ... kanal(4 vid byte 16). Post n+1: beteenden à 8 byte
  castLib(2) medlem(2) parameterpost(4); parameterposten är en Lingo-lista som text.
- Tempo (kanal 1, byte 6, med tecken): 1..120 = bilder/s, -1..-60 = vänta så många sekunder, -128 = vänta på klick.
"""
import json, struct, sys
from pathlib import Path
from director import DirFile

ROOT = Path(__file__).resolve().parent.parent
MOVIES = {'LbMenu': 'extracted/dir/LbMenu_dxr/LbMenu.dir', 'credits': 'extracted/dir/credits_dxr/credits.dir'}
REC = 48


def entries(d):
    off = struct.unpack_from('>I', d, 8)[0]; cnt = struct.unpack_from('>I', d, off)[0]
    tab = struct.unpack_from('>%dI' % (cnt + 1), d, off + 12); base = off + 12 + 4 * (cnt + 1)
    return [d[base + tab[k]:base + tab[k + 1]] for k in range(cnt)]


def frames(e):
    ln, hdr, nfr, ver, rec, nch, _ = struct.unpack_from('>IIIHHHH', e, 0)
    assert rec == REC, rec
    buf = bytearray(rec * nch); i = hdr; out = []
    while i < min(ln, len(e)):
        n = struct.unpack_from('>H', e, i)[0]; end = i + max(n, 2); i += 2
        while i < end:
            size, at = struct.unpack_from('>HH', e, i); i += 4; buf[at:at + size] = e[i:i + size]; i += size
        out.append(bytes(buf))
    return out[:nfr]


def labels(f):
    for t in ('VWLB', b'VWLB'):
        try: ids = f.find(t)
        except Exception: continue
        for j in ids or []:
            d = f.chunk(j); n = struct.unpack_from('>H', d, 0)[0]
            pairs = [struct.unpack_from('>HH', d, 2 + 4 * k) for k in range(n + 1)]
            text = d[2 + 4 * (n + 1):]
            return [[pairs[k][0], text[pairs[k][1]:pairs[k + 1][1]].decode('cp1252')] for k in range(n)]
    return []


def export(path):
    f = DirFile(str(ROOT / path)); i = (f.find('VWSC') or f.find(b'VWSC'))[0]; es = entries(f.chunk(i))
    fr = frames(es[0]); spans = {}

    def span(idx):
        if not idx or idx >= len(es) or len(es[idx]) < 20: return 0
        if idx not in spans:
            start, end = struct.unpack_from('>II', es[idx], 0); ch = struct.unpack_from('>I', es[idx], 16)[0]; beh = []
            b = es[idx + 1] if idx + 1 < len(es) else b''
            for k in range(0, len(b) - 7, 8):
                lib, num, par = struct.unpack_from('>HHI', b, k)
                if num: beh.append([lib, num, es[par].decode('cp1252').rstrip('\0') if par and par < len(es) and es[par] else None])
            spans[idx] = dict(start=start, end=end, ch=ch, behaviors=beh)
        return idx

    out = []
    for x in fr:
        c = [x[k * REC:(k + 1) * REC] for k in range(len(x) // REC)]
        lib, num, sp = struct.unpack_from('>HHI', c[0], 0)
        tempo = struct.unpack_from('>b', c[1], 6)[0] if any(c[1]) else 0
        slib, snum, ssp = struct.unpack_from('>HHI', c[3], 0)
        sprites = {}
        for k in range(6, len(c)):
            r = c[k]
            if not any(r[:20]): continue
            typ, ink, fore, back, l, m, s, y, xx, h, w = struct.unpack_from('>BBBBHHIhhhh', r, 0)
            if not typ and not m: continue
            sprites[k - 5] = [l, m, ink, xx, y, w, h, round(100 - r[21] * 100 / 255), fore, back, span(s)]
        out.append(dict(script=[lib, num, span(sp)] if num else None, tempo=tempo, sound=[slib, snum, span(ssp)] if snum else None, sprites=sprites))
    fps = 0
    for t in ('DRCF', b'DRCF', 'VWCF', b'VWCF'):
        try: ids = f.find(t)
        except Exception: ids = None
        if ids: fps = struct.unpack_from('>h', f.chunk(ids[0]), 54)[0]; break
    return dict(fps=fps, frames=out, labels=labels(f), spans={str(k): v for k, v in spans.items()})


if __name__ == '__main__':
    res = {name: export(p) for name, p in MOVIES.items()}
    dst = ROOT / 'web/public/assets/data/scores.json'; dst.write_text(json.dumps(res, ensure_ascii=False))
    for n, s in res.items(): print(n, len(s['frames']), 'bildrutor,', len(s['spans']), 'spann, markörer', s['labels'])
