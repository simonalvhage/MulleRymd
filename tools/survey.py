import glob, collections, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from director import *
for p in sorted(glob.glob('extracted/dir/*/*.dir')):
    f = DirFile(p); ms = list(f.members())
    print(p.split('/')[2], len(ms), 'libs', len(f.libs()), dict(collections.Counter(m.type + (':' + m.xtra if m.xtra else '') for m in ms)),
          '| data', dict(collections.Counter(k for m in ms for k in m.children)))
