#!/usr/bin/env python3
"""Bygger webbversionen av "Upptäck rymden med Mulle Meck" från din egen skiva.

    python3 bygg.py skiva.iso        första gången (ISO-fil, monterad skiva eller mapp med skivans innehåll)
    python3 bygg.py                  fortsätter, eller bygger om det som ändrats
    python3 bygg.py --spela          startar spelet i webbläsaren
    python3 bygg.py --kontrollera    jämför skivan och bygget med facit
    python3 bygg.py --rent [skiva]   gör om allt från början (original/ behålls om ingen skiva anges)

Klart resultat: web/dist, en mapp med bara html, javascript och filer som kan läggas på ett webbhotell.
"""
import argparse, hashlib, json, os, re, shutil, subprocess, sys, tempfile, time
ROOT = os.path.dirname(os.path.abspath(__file__)); os.chdir(ROOT)
PR = 'tools/ProjectorRays'; PR_URL = 'https://github.com/ProjectorRays/ProjectorRays'; PR_VER = '193929d8a8b0bf1eab761cf54b37a3643f608898'
PRX = PR + '/build/projectorrays'; PY = 'tools/.venv/bin/python'; STAMP = 'extracted/.klart.json'
BREW = 'brew install cmake ninja boost mpg123 unshield ffmpeg node python'
APT = 'sudo apt install git cmake ninja-build g++ libboost-dev libmpg123-dev zlib1g-dev unshield ffmpeg p7zip-full python3-venv   (Node från nodejs.org)'

def fel(*a): sys.exit('\nSTOPP: ' + '\n'.join(a))
def kor(*cmd, cwd=None, tyst=False):
    r = subprocess.run(cmd, cwd=cwd, stdin=subprocess.DEVNULL, **(dict(stdout=subprocess.PIPE, stderr=subprocess.STDOUT) if tyst else {}))
    if r.returncode: fel('Kommandot misslyckades: ' + ' '.join(cmd), *([r.stdout.decode('utf-8', 'replace')[-1500:]] if tyst else []))

# --- 1. program som behövs ---
def program():
    saknas = [p for p in ('git', 'cmake', 'ninja', 'unshield', 'ffmpeg', 'ffprobe', 'node', 'npm') if not shutil.which(p)]
    if saknas: fel('De här programmen saknas: ' + ', '.join(saknas), 'Mac:   ' + BREW, 'Linux: ' + APT)
    if sys.version_info < (3, 12): fel('Python 3.12 eller nyare behövs. Du kör %s.' % sys.version.split()[0])
    v = tuple(map(int, re.findall(r'\d+', subprocess.check_output(['node', '-v'], text=True))[:3]))
    if not ((20, 19) <= v < (21,) or v >= (22, 12)): fel('Node 20.19+ eller 22.12+ behövs. Du har %s.' % '.'.join(map(str, v)))

# --- 2. skivan -> original/ (bara filerna som behövs; exe-filer och kopieringsskydd rörs inte) ---
BEHOVS = re.compile(r'^(tohd/(movies/[^/]+\.(dxr|cxt|vst|swf|txt)|sound/[^/]+\.(mp3|wav)|data/mulle\.vst|help/.+|mullerymd\.ini)|movies/[^/]+\.swf|data\d\.(cab|hdr))$', re.I)
def filer(top): return [os.path.relpath(os.path.join(r, f), top).replace(os.sep, '/') for r, _, fs in os.walk(top) for f in fs]
def hitta(top):
    """Mappen som innehåller ToHD/Movies/MulleScripts.cxt, oavsett stora och små bokstäver."""
    for f in filer(top):
        if f.lower().endswith('tohd/movies/mullescripts.cxt'): return os.path.join(top, *f.split('/')[:-3])
def kopiera(top):
    ratt = {f.lower(): f for f in json.load(open('tools/facit.json', encoding='utf-8'))['skiva']} if os.path.exists('tools/facit.json') else {}
    val = [f for f in filer(top) if BEHOVS.match(f)]
    if sum('/sound/' in f.lower() for f in val) < 1000: fel('Skivan saknar de lösa ljudfilerna i ToHD/Sound. Windows-skivan behövs; Mac-skivan räcker inte.')
    if not any(f.lower() == 'data1.cab' for f in val): fel('data1.cab saknas på skivan. Där ligger filen med spelarnas startdata.')
    tmp = 'original.tmp'; shutil.rmtree(tmp, ignore_errors=True)
    for f in val:
        d = os.path.join(tmp, ratt.get(f.lower(), f)); os.makedirs(os.path.dirname(d), exist_ok=True); shutil.copyfile(os.path.join(top, f), d)
    if os.path.exists('original'): shutil.rmtree('original')
    os.rename(tmp, 'original'); print(len(val), 'filer kopierade till original/')
def skiva(src):
    src = os.path.abspath(os.path.expanduser(src))
    if (os.path.realpath(src) + os.sep).startswith(os.path.realpath('original') + os.sep): fel('Lägg skivan utanför original/. Den mappen skrivs över av bygget.')
    if os.path.isdir(src):
        top = hitta(src); return kopiera(top) if top else fel('Hittar inte ToHD/Movies/MulleScripts.cxt i ' + src)
    if not os.path.isfile(src): fel('Filen finns inte: ' + src)
    with tempfile.TemporaryDirectory(dir=ROOT, prefix='.iso-') as t:
        # Montera i första hand. En hybridskiva kan visa bara Mac-delen, och då packas ISO-filen upp i stället.
        if shutil.which('hdiutil'):
            m = os.path.join(t, 'mnt'); os.mkdir(m)
            if subprocess.run(['hdiutil', 'attach', '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', m, src], capture_output=True, stdin=subprocess.DEVNULL).returncode == 0:
                try:
                    top = hitta(m)
                    if top: return kopiera(top)
                finally: subprocess.run(['hdiutil', 'detach', '-force', m], capture_output=True)
        for i, (p, arg) in enumerate((('7zz', ['x', '-y', '-o{}', src]), ('7z', ['x', '-y', '-o{}', src]), ('bsdtar', ['-xf', src, '-C', '{}']))):
            if not shutil.which(p): continue
            u = os.path.join(t, 'ut%d' % i); os.mkdir(u); subprocess.run([p] + [a.replace('{}', u) for a in arg], capture_output=True, stdin=subprocess.DEVNULL)
            top = hitta(u)
            if top: return kopiera(top)
            shutil.rmtree(u, ignore_errors=True)
    fel('Kunde inte läsa ' + src, 'Montera skivan själv och ange mappen i stället. En .bin/.cue-fil måste först göras om till .iso.')

# --- 3–8. byggsteg ---
def projectorrays():
    if not os.path.isdir(PR + '/.git'): kor('git', 'clone', '-q', PR_URL, PR)
    if subprocess.run(['git', '-C', PR, 'cat-file', '-e', PR_VER + '^{commit}'], capture_output=True).returncode: kor('git', '-C', PR, 'fetch', '-q', 'origin')
    kor('git', '-C', PR, 'checkout', '-q', PR_VER)
    kor('cmake', '-S', PR, '-B', PR + '/build', '-G', 'Ninja', tyst=True); kor('cmake', '--build', PR + '/build', tyst=True)
def paket():
    if not os.path.exists(PY): kor(sys.executable, '-m', 'venv', 'tools/.venv')
    kor(PY, '-m', 'pip', 'install', '-q', '--disable-pip-version-check', '-r', 'requirements.txt'); kor('npm', 'ci', '--no-audit', '--no-fund', cwd='web')
def dekompilera():
    M = 'original/ToHD/Movies'; shutil.rmtree('extracted/dir', ignore_errors=True); n = 0
    for f in sorted(os.listdir(M)):
        b, e = os.path.splitext(f)
        if e.lower() not in ('.dxr', '.cxt'): continue
        d = 'extracted/dir/%s_%s' % (b, e[1:].lower()); os.makedirs(d)      # en mapp per fil: Car.dxr och car.cxt krockar annars
        kor(PRX, 'decompile', M + '/' + f, '--dump-scripts', '-o', d + '/', tyst=True); n += 1
        if not any(x.endswith('.dir') for x in os.listdir(d)): fel('Dekompileringen gav ingen fil för ' + f)
    # Spelarnas startdata (Data.cst) finns bara i installationsarkivet.
    shutil.rmtree('extracted/installer', ignore_errors=True); kor('unshield', '-d', 'extracted/installer', 'x', 'original/data1.cab', tyst=True)
    cst = [f for f in filer('extracted/installer') if f.lower().endswith('/data.cst')]
    if not cst: fel('Data.cst hittades inte i data1.cab.')
    os.makedirs('extracted/dir/Data_cst'); kor(PRX, 'decompile', 'extracted/installer/' + cst[0], '-o', 'extracted/dir/Data_cst/Data.dir', tyst=True); print(n + 1, 'filer dekompilerade')
def bilder(): shutil.rmtree('extracted/gfx', ignore_errors=True); kor(PY, 'tools/extract_bitmaps.py')
def filmer(): shutil.rmtree('web/public/assets/video', ignore_errors=True); kor(PY, 'tools/build_video.py')
def material():
    for d in ('gfx', 'sound', 'snd', 'swf', 'help', 'data'): shutil.rmtree('web/public/assets/' + d, ignore_errors=True)
    if os.path.exists('extracted/durations.json'): os.remove('extracted/durations.json')
    kor(PY, 'tools/build_assets.py'); kor(PY, 'tools/export_scores.py')
    os.makedirs('extracted/data', exist_ok=True); kor(PY, 'tools/vst_to_json.py', 'original/ToHD/Data/Mulle.vst', 'extracted/data/Mulle.json', tyst=True)   # till händelseprovet
def webb(): kor('npm', 'run', 'build', cwd='web')
def kor_kontroll():
    r = subprocess.run([PY, 'tools/facit.py']); return r.returncode == 0

STEG = [   # (namn, funktion, filer som avgör om steget måste göras om, resultat som måste finnas)
    ('Bygger dekompilatorn ProjectorRays', projectorrays, [], PRX),
    ('Installerar Python- och Node-paket', paket, ['requirements.txt', 'web/package-lock.json'], 'web/node_modules/vite'),
    ('Dekompilerar spelets filer', dekompilera, [], 'extracted/dir/Data_cst/Data.dir'),
    ('Packar upp bilder', bilder, ['tools/extract_bitmaps.py', 'tools/director.py'], 'extracted/gfx'),
    ('Gör om filmerna till mp4', filmer, ['tools/build_video.py'], 'web/public/assets/video'),
    ('Bygger ljud, texter och register', material, ['tools/build_assets.py', 'tools/xmed.py', 'tools/swfinfo.py', 'tools/export_scores.py', 'tools/director.py', 'tools/build_video.py', 'tools/extract_bitmaps.py'], 'web/public/assets/manifest.json'),
]
def nyckel(fs): return hashlib.sha256(b''.join(open(f, 'rb').read() for f in fs)).hexdigest()[:16]

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); ap.add_argument('skiva', nargs='?')
    for f in ('spela', 'kontrollera', 'rent'): ap.add_argument('--' + f, action='store_true')
    a = ap.parse_args()
    if a.spela:
        if not os.path.exists('web/dist/index.html'): fel('Bygg spelet först: python3 bygg.py skiva.iso')
        print('Spelet öppnas i webbläsaren. Avsluta med Ctrl+C.')
        try: sys.exit(subprocess.run(['npm', 'run', 'preview', '--', '--open'], cwd='web').returncode)
        except KeyboardInterrupt: return
    if a.kontrollera:
        if not os.path.exists('web/public/assets/manifest.json') or not os.path.exists(PY): fel('Bygg spelet först: python3 bygg.py skiva.iso')
        sys.exit(0 if kor_kontroll() else 1)
    t0 = time.time(); program()
    if a.rent:
        for d in ('extracted', 'web/public', 'web/dist', 'web/src/generated'): shutil.rmtree(d, ignore_errors=True)
    if a.skiva:
        print('== Läser skivan', flush=True); skiva(a.skiva); shutil.rmtree('extracted', ignore_errors=True)
    if not os.path.isdir('original/ToHD'): fel('Ange din skiva första gången: python3 bygg.py skiva.iso')
    os.makedirs('extracted', exist_ok=True); klart = json.load(open(STAMP)) if os.path.exists(STAMP) else {}
    for namn, f, dep, ut in STEG:
        k = nyckel(dep)
        if klart.get(f.__name__) == k and os.path.exists(ut): print('== %s: redan klart' % namn); continue
        print('== ' + namn, flush=True); f(); klart[f.__name__] = k; json.dump(klart, open(STAMP, 'w'))
    print('== Översätter skripten och bygger webbsidan', flush=True); webb()
    print('== Kontrollerar mot facit', flush=True); ok = kor_kontroll()
    print('\n%s på %d min %d s. Spela: python3 bygg.py --spela   Mapp för webbhotell: web/dist' % ('Klart, och resultatet är identiskt med facit,' if ok else 'Klart, men med avvikelser från facit (se ovan),', *divmod(int(time.time() - t0), 60)))
if __name__ == '__main__': main()
