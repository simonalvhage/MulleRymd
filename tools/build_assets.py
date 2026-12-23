"""Bygger web/public/assets: bilder (png), swf, ljud, vst och manifest.json med alla cast-medlemmar."""
import glob, json, os, re, shutil, struct, sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from director import DirFile
import xmed, swfinfo
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
SRC = 'original/ToHD'; OUT = 'web/public/assets'

def conv(job):
    a, b = job
    if os.path.exists(b) and os.path.getmtime(b) >= os.path.getmtime(a): return
    shutil.copyfile(a, b)

def castlist(f):
    out = []
    for i in f.find('MCsL'):
        c = f.chunk(i); do, _, ic, ipm = struct.unpack_from('>IHHH', c); k = struct.unpack_from('>H', c, do)[0]
        offs = list(struct.unpack_from('>%dI' % k, c, do + 2)) + [struct.unpack_from('>I', c, do + 2 + 4 * k)[0]]; b = do + 6 + 4 * k
        it = [c[b + offs[j]:b + offs[j + 1]] for j in range(k)]
        s = lambda x: x[1:1 + x[0]].decode('latin1') if x else ''
        for j in range(ic): q = it[j * ipm + 1:j * ipm + 1 + ipm]; out.append(dict(name=s(q[0]), file=re.split(r'[\\/:]', s(q[1]))[-1].rsplit('.', 1)[0]))
    return out

def filmloop(b):
    """SCVW -> [[medlem, x, y, b, h, ink, blend%, castlib], ...] per bildruta"""
    n = struct.unpack_from('>I', b, 16)[0]; o = struct.unpack_from('>2I', b, 24); e = b[24 + 4 * n + o[0]:24 + 4 * n + o[1]]
    L, p, nf, _, rs, ch = struct.unpack_from('>IIIHHH', e); buf = bytearray(rs * ch); out = []
    while p < L and len(out) < nf:
        fl = struct.unpack_from('>H', e, p)[0]
        if fl < 2: break
        q = p + 2
        while q < p + fl: sz, of = struct.unpack_from('>HH', e, q); buf[of:of + sz] = e[q + 4:q + 4 + sz]; q += 4 + sz
        p += fl; fr = []
        for c in range(6, ch):
            r = buf[c * rs:c * rs + rs]; lib, mb = struct.unpack_from('>hH', r, 4)
            if mb: y, x, h, w = struct.unpack_from('>hhhh', r, 12); fr.append([mb, x, y, w, h, r[1] & 63, round(100 - r[21] / 2.55), lib])
        out.append(fr)
    return out

def rgb16(v): return '#%02x%02x%02x' % tuple(x >> 8 for x in v)

def text_member(m):
    r = xmed.parse(m.data('XMED')); h, w = struct.unpack_from('>II', m.spec, 48)
    rr = r['runs_raw'][1]; runs = [[rr[i], rr[i + 1]] for i in range(0, len(rr) - 1, 2)]
    st = []
    for s in r['styles_raw']:
        if len(s) < 41: continue
        font = r['fonts'][s[1]] if s[1] < len(r['fonts']) else 'Arial'
        st.append(dict(font=font, size=s[19] / 65536, color=rgb16(s[10:13]), bold=s[40] != 0, italic=s[41] != 0, asc=s[4], desc=s[5]))
    # Medlemmens justering är första styckets. (Fält 20 i styckemallen är en räknare, inte justeringen.)
    ps = xmed.paragraphs(r); pr = r['parruns'][1]; k = pr[1] if len(pr) > 1 else 0
    return dict(text=r['text'], w=w, h=h, styles=st, runs=[x for x in runs if x[1] < len(st)], align=ps[k] if k < len(ps) else 'left')

def main():
    man = dict(casts={}, movies={}, sounds=[], ini=open(SRC + '/MulleRymd.ini', encoding='latin1').read()); jobs = []
    vids = {os.path.basename(v)[:-4].lower(): os.path.basename(v) for v in glob.glob(OUT + '/video/*.mp4')}
    if not vids: sys.exit('Filmerna saknas i %s/video. Kör tools/build_video.py först.' % OUT)
    for p in sorted(glob.glob('extracted/dir/*/*.dir')):
        n = p.split('/')[2]; f = DirFile(p); gfx = {}
        if os.path.exists('extracted/gfx/%s/index.json' % n): gfx = {x['num']: x for x in json.load(open('extracted/gfx/%s/index.json' % n))}
        ms = []
        for m in f.members():
            t = m.xtra or m.type; r = dict(num=m.num, name=m.name, type=t); x = m.data('XMED')
            if t == 'bitmap':
                g = gfx.get(m.num, {})
                for k in ('w', 'h', 'regX', 'regY', 'depth', 'alpha'): r[k] = g.get(k, 0)
                if 'file' in g:
                    r['src'] = '%s/%s.png' % (n, g['file'][:-4]); os.makedirs(OUT + '/gfx/' + n, exist_ok=True); jobs.append(('extracted/gfx/%s/%s' % (n, g['file']), OUT + '/gfx/' + r['src']))
            elif t in ('flash', 'vectorShape'):
                if x:
                    d = x[12:12 + struct.unpack_from('>I', x, 8)[0]]; fn = '%s_%d.swf' % (n, m.num); os.makedirs(OUT + '/swf', exist_ok=True); open(OUT + '/swf/' + fn, 'wb').write(d)
                    _, box, fps, frames, _ = swfinfo.load(OUT + '/swf/' + fn); r.update(src=fn, box=[v / 20 for v in box], fps=fps, frames=frames)
                elif m.name.lower() in vids: r['video'] = vids[m.name.lower()]
                if t == 'vectorShape': r['spec'] = m.spec.hex()
                else:
                    q = m.spec; i = q.find(b'FLSH') + 4   # fält: ..., centerRegPoint, regV, regH, 0, 0, höjd, bredd
                    r['h'], r['w'] = struct.unpack_from('>II', q, i + 48); r['plays'] = struct.unpack_from('>I', q, i + 64)[0]; r['loop'] = struct.unpack_from('>I', q, i + 76)[0]   # plays = spelar själv, loop = slingar
            elif t == 'text' and x: r.update(text_member(m))
            elif t == 'text' and m.data('STXT') is not None:
                s = m.data('STXT'); h, l, _ = struct.unpack_from('>III', s); r.update(type='field', text=s[h:h + l].decode('cp1252', 'replace'))
            elif t == 'palette': pass
            elif t == 'shape':
                s = m.spec; ty, a, b, c, d = struct.unpack_from('>Hhhhh', s); r.update(shape=ty, w=d - b, h=c - a, spec=s.hex())
            elif t == 'filmloop':
                r['loop'] = filmloop(m.data('SCVW')) if m.data('SCVW') else []; a, b, c, d = struct.unpack_from('>hhhh', m.spec); r.update(w=d - b, h=c - a, x=b, y=a)
            elif t == 'sound':
                if m.data('ediM'):
                    fn = '%s_%d.mp3' % (n, m.num); os.makedirs(OUT + '/snd', exist_ok=True); open(OUT + '/snd/' + fn, 'wb').write(m.data('ediM')); r['src'] = fn
                elif m.data('sndS'): sndh(m, n, r)
            elif t == 'script': continue
            ms.append(r)
        man['casts'][n] = ms
        cl = castlist(f)
        if cl: man['movies'][n[:-4]] = cl
    os.makedirs(OUT + '/sound', exist_ok=True)
    for s in sorted(os.listdir(SRC + '/Sound')):
        if s.lower().endswith(('.mp3', '.wav')):
            man['sounds'].append(s); d = OUT + '/sound/' + s
            if not os.path.exists(d): shutil.copyfile(SRC + '/Sound/' + s, d)
    man['durations'] = durations([OUT + '/sound/' + x for x in man['sounds']] + glob.glob(OUT + '/snd/*'))
    os.makedirs(OUT + '/data', exist_ok=True)
    if os.path.isdir(SRC + '/Help'): shutil.copytree(SRC + '/Help', OUT + '/help', dirs_exist_ok=True)   # hjälpknappen i startmenyn
    for v in [SRC + '/Data/Mulle.vst'] + glob.glob(SRC + '/Movies/*.vst') + [SRC + '/Movies/SolarSystem.txt']: shutil.copyfile(v, OUT + '/data/' + os.path.basename(v))
    json.dump(man, open(OUT + '/manifest.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    with ThreadPoolExecutor() as ex: list(ex.map(conv, jobs))
    print(len(jobs), 'bilder', len(man['sounds']), 'ljud')

def durations(files):
    """[sekunder, samplingsfrekvens, kanaler] per ljudfil (cache i extracted/durations.json)"""
    import subprocess
    cf = 'extracted/durations.json'; c = json.load(open(cf)) if os.path.exists(cf) else {}
    def f(p):
        if os.path.basename(p) in c: return
        o = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate,channels:format=duration', '-of', 'json', p], capture_output=True, text=True).stdout)
        c[os.path.basename(p)] = [round(float(o['format']['duration']), 3), int(o['streams'][0]['sample_rate']), o['streams'][0]['channels']]
    with ThreadPoolExecutor(8) as ex: list(ex.map(f, files))
    json.dump(c, open(cf, 'w')); return {k.lower(): v for k, v in c.items()}

def sndh(m, n, r):
    """Rå PCM (sndH-huvud, big-endian) -> wav"""
    import wave
    h = struct.unpack('>25I', m.data('sndH')[:100]); r['sndH'] = h
    d = m.data('sndS')
    # Fälten: 9 = antal sampel, 11 = frekvens, 17 = bitar per sampel, 19 = kanaler. 16 bitar är big-endian.
    rate, bits, ch = h[11] or 22050, h[17] or 16, h[19] or 1; r['rate'] = rate
    if bits == 16:
        import array
        a = array.array('h'); a.frombytes(d[:len(d) // 2 * 2]); a.byteswap(); d = a.tobytes()
    fn = '%s_%d.wav' % (n, m.num); os.makedirs(OUT + '/snd', exist_ok=True)
    with wave.open(OUT + '/snd/' + fn, 'wb') as w:
        w.setnchannels(ch); w.setsampwidth(bits // 8); w.setframerate(rate); w.writeframes(d)
    r['src'] = fn
if __name__ == '__main__': main()
