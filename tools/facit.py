"""Jämför bygget med facit.json: checksummor från den provspelade versionen. Innehåller inget spelmaterial.

    python tools/facit.py            jämför
    python tools/facit.py --skriv    skriver nytt facit (bara när en ändring av resultatet är avsiktlig)

Bilder jämförs på pixlarna och filmer på mått och antal bildrutor, eftersom samma bild kan packas olika av olika versioner.
"""
import glob, hashlib, json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
FACIT = 'tools/facit.json'; A = 'web/public/assets'

def sha(b): return hashlib.sha256(b).hexdigest()[:32]
def fil(p):
    with open(p, 'rb') as f: return hashlib.file_digest(f, 'sha256').hexdigest()[:32]
def alla(d): return sorted(os.path.relpath(os.path.join(r, f), d).replace(os.sep, '/') for r, _, fs in os.walk(d) for f in fs if f != '.DS_Store')
def mapp(d, keep=lambda f: True):
    fs = [f for f in alla(d) if keep(f)]
    with ThreadPoolExecutor() as ex: hs = list(ex.map(lambda f: fil(d + '/' + f), fs))
    return [len(fs), sha('\n'.join('%s %s' % x for x in zip(fs, hs)).encode())]
def pixlar(p):
    from PIL import Image
    im = Image.open(p); return sha(('%s %dx%d ' % (im.mode, *im.size)).encode() + im.tobytes())
def bilder():
    fs = sorted(glob.glob(A + '/gfx/*/*.png')); out = {}
    with ProcessPoolExecutor() as ex:
        for p, h in zip(fs, ex.map(pixlar, fs, chunksize=16)): out.setdefault(p.split('/')[-2], []).append(os.path.basename(p) + ' ' + h)
    return {k: [len(v), sha('\n'.join(v).encode())] for k, v in out.items()}
def film(p):
    q = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=width,height,nb_read_packets,r_frame_rate', '-of', 'json', p], capture_output=True, text=True).stdout)['streams'][0]
    return [q['width'], q['height'], int(q['nb_read_packets']), q['r_frame_rate']]
def kanon(o): return sha(json.dumps(o, ensure_ascii=False, sort_keys=True).encode())

def skiva(): return {f: fil('original/' + f) for f in alla('original')}
def resultat():
    man = json.load(open(A + '/manifest.json', encoding='utf-8')); dur = man.pop('durations')
    r = {'bilder ' + k: v for k, v in bilder().items()}
    for d in ('sound', 'snd', 'swf', 'help'): r[d] = mapp(A + '/' + d)
    r['data'] = mapp(A + '/data', lambda f: f != 'scores.json')
    r['scores.json'] = kanon(json.load(open(A + '/data/scores.json', encoding='utf-8'))); r['manifest.json'] = kanon(man)
    r['översatta skript'] = mapp('web/src/generated')
    r.update({'film ' + os.path.basename(p): film(p) for p in sorted(glob.glob(A + '/video/*.mp4'))})
    return r, dur

def jamfor(namn, facit, nu):
    bad = [k for k in facit if k not in nu or nu[k] != facit[k]]; extra = [k for k in nu if k not in facit]
    for k in bad[:20]: print('   AVVIKER' if k in nu else '   SAKNAS ', k)
    if len(bad) > 20: print('    ... och %d till' % (len(bad) - 20))
    for k in extra[:5]: print('   EXTRA  ', k)
    print('%s: %d av %d stämmer' % (namn, len(facit) - len(bad), len(facit))); return not bad and not extra

def kontroll_skiva():
    ok = jamfor('Skivans filer', json.load(open(FACIT, encoding='utf-8'))['skiva'], skiva())
    if not ok: print('Din skiva är en annan utgåva än den som porten är provad med. Bygget kan fungera ändå, men resultatet är oprovat.')
    return ok
def kontroll_resultat():
    f = json.load(open(FACIT, encoding='utf-8')); r, dur = resultat(); ok = jamfor('Resultatet', f['resultat'], r)
    far = [k for k, v in f['ljudlängder'].items() if k not in dur or abs(dur[k][0] - v) > .1]      # ffmpeg-versioner kan skilja några ms
    if far: print('   Ljudlängder som avviker mer än 0,1 s:', len(far), far[:5])
    return ok and not far

if __name__ == '__main__':
    if '--skriv' in sys.argv:
        r, dur = resultat()
        json.dump({'skiva': skiva(), 'resultat': r, 'ljudlängder': {k: v[0] for k, v in sorted(dur.items())}}, open(FACIT, 'w', encoding='utf-8'), ensure_ascii=False, indent=0); print('Skrev', FACIT)
    else: a = kontroll_skiva(); b = kontroll_resultat(); sys.exit(0 if a and b else 1)
