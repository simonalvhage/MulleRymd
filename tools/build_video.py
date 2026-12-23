"""Gör om skivans fristående filmer (.swf: intro, outro, rymdresor) till mp4 i web/public/assets/video.

Måste köras före build_assets.py: manifestet pekar bara ut filmer som redan finns.
"""
import glob, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
OUT = 'web/public/assets/video'

def conv(src):
    dst = '%s/%s.mp4' % (OUT, os.path.basename(src)[:-4]); tmp = dst + '.tmp.mp4'
    r = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-preset', 'slow',
                        '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', tmp], capture_output=True, text=True, stdin=subprocess.DEVNULL)
    if r.returncode: return '%s: %s' % (src, r.stderr.strip()[-400:])
    os.replace(tmp, dst)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); files = sorted(glob.glob('original/ToHD/Movies/*.swf') + glob.glob('original/Movies/*.swf'))
    with ThreadPoolExecutor(3) as ex: bad = [x for x in ex.map(conv, files) if x]
    print(len(files) - len(bad), 'filmer'); sys.exit('\n'.join(bad) if bad or not files else 0)
