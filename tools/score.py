"""Läser scoredata (VWSC) ur en Director-film: förinställda sprites per kanal i bildruta 1."""
import struct, sys, glob, collections
from director import DirFile

def frames(d, limit=None):
    off = struct.unpack_from('>I', d, 8)[0]; cnt = struct.unpack_from('>I', d, off)[0]
    tab = struct.unpack_from('>%dI' % (cnt + 1), d, off + 12); base = off + 12 + 4 * (cnt + 1)
    e = d[base + tab[0]:base + tab[1]]
    ln, hdr, nfr, ver, rec, nch, _ = struct.unpack_from('>IIIHHHH', e, 0)
    buf = bytearray(rec * nch); i = hdr; out = []
    while i < min(ln, len(e)) and (limit is None or len(out) < limit):
        n = struct.unpack_from('>H', e, i)[0]; end = i + max(n, 2); i += 2
        while i < end:
            size, at = struct.unpack_from('>HH', e, i); i += 4; buf[at:at + size] = e[i:i + size]; i += size
        out.append(bytes(buf))
    return dict(frames=nfr, version=ver, rec=rec, channels=nch), out

def sprites(fr, rec):
    """Kanal 1.. börjar efter de sex specialkanalerna."""
    for n in range(6, len(fr) // rec):
        r = fr[n * rec:(n + 1) * rec]
        if any(r): yield n - 5, r

if __name__ == '__main__':
    for p in sorted(glob.glob('extracted/dir/*_dxr/*.dir')):
        f = DirFile(p)
        for i in f.find('VWSC') or f.find(b'VWSC'):
            h, fr = frames(f.chunk(i)); sp = list(sprites(fr[0], h['rec'])) if fr else []
            print(p.split('/')[2], h, 'lästa', len(fr), 'sprites', len(sp))
            print('   ink-byte', collections.Counter(r[1] for _, r in sp).most_common(5))
            for n, r in sp[:3] + sp[-2:]: print('  ', n, r.hex(' ', 4))
