"""Extraherar flash/vectorShape (.swf), texter, inbäddade ljud, fonter och filmloopar (rå SCVW)."""
import glob, json, os, re, struct, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from director import DirFile

def safe(s): return re.sub(r'[^\w\-]+', '_', s)

def xmed_text(x):
    """Textmedlem (TextXtra): första textblocket ligger efter en rad 'XXXX,LLLL,<text>'."""
    m = re.search(rb'\x03([0-9A-Fa-f]+),', x) or re.search(rb'2C([0-9A-F]+),', x)
    out = []
    for g in re.finditer(rb'([0-9A-F]{1,8}),', x):
        n = int(g.group(1), 16); s = x[g.end():g.end() + n]
        if n and len(s) == n and x[g.end() + n:g.end() + n + 1] == b'\x03': out.append(s)
    return out

idx = {}
for p in sorted(glob.glob('extracted/dir/*/*.dir')):
    n = p.split('/')[2]; f = DirFile(p)
    for m in f.members():
        x = m.data('XMED'); base = '%d_%s' % (m.num, safe(m.name)); rec = None
        def put(kind, ext, data):
            d = 'extracted/%s/%s' % (kind, n); os.makedirs(d, exist_ok=True)
            fn = '%s/%s.%s' % (d, base, ext); open(fn, 'wb').write(data); return fn
        if m.type == 'xtra' and x and m.xtra in ('flash', 'vectorShape'):
            rec = dict(file=put('swf', 'swf', x[12:12 + struct.unpack_from('>I', x, 8)[0]]))
        elif m.type == 'xtra' and x and m.xtra == 'font': rec = dict(file=put('font', 'xmed', x))
        elif m.type == 'xtra' and x and m.xtra == 'text':
            t = xmed_text(x); rec = dict(text=[s.decode('cp1252', 'replace') for s in t]); put('text', 'xmed', x)
        elif m.type == 'text' and m.data('STXT'):
            s = m.data('STXT'); h, l, _ = struct.unpack_from('>III', s); rec = dict(text=[s[h:h + l].decode('cp1252', 'replace')])
        elif m.type == 'sound':
            if m.data('ediM'): rec = dict(file=put('snd', 'mp3', m.data('ediM')))
            elif m.data('sndS'): put('snd', 'sndH', m.data('sndH')); rec = dict(file=put('snd', 'sndS', m.data('sndS')))
        elif m.type == 'filmloop': rec = dict(file=put('loop', 'scvw', m.data('SCVW')), spec=m.spec.hex())
        elif m.type == 'shape': rec = dict(spec=m.spec.hex())
        if rec: idx.setdefault(n, []).append(dict(num=m.num, name=m.name, type=m.xtra or m.type, **rec))
json.dump(idx, open('extracted/misc.json', 'w'), ensure_ascii=False, indent=1)
