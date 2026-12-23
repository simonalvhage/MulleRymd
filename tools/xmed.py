"""Parser för TextXtra-medlemmar (XMED)."""
def sections(x):
    p = 20 if x[:4] == b'FFFF' else 0; out = {}; head = tokens(x[:0])
    i = x.find(b'\x030000')
    while 0 <= i < len(x) - 20 and x[i] == 3:
        try: sid = int(x[i+1:i+5], 16); ln = int(x[i+5:i+13], 16); cnt = int(x[i+13:i+21], 16)
        except ValueError: break
        out[sid] = (cnt, x[i+21:i+20+ln]); i += 20 + ln
    return out
def tokens(b):
    out = []; last = {1: 0, 2: 0}; i = 0
    while i < len(b):
        c = b[i]; i += 1
        if c in (1, 2):
            j = i + (b[i:i+1] == b'-')
            while j < len(b) and b[j] in b'0123456789ABCDEFabcdef': j += 1
            last[c] = int(b[i:j] or b'0', 16); out.append(last[c]); i = j
        elif c == 0:
            j = b.find(b',', i)
            if j < 0: break
            try: n = int(b[i:j], 16)
            except ValueError: break
            out.append(b[j+1:j+1+n]); i = j + 1 + n
        elif c in (0x81, 0x82): out.append(last[c & 3])
        elif c in (0xC1, 0xC2): out += [last[c & 3]] * b[i]; i += 1
        else: break
    return out
def paragraphs(r):
    """Justering per styckemall (avsnitt 7): fält 0 = 0 vänster, 1 mitten, 2 höger. En mall är 54 fält plus 4 per tabb (fält 29)."""
    n, v = r['par_raw']; out = []; i = 0
    while len(out) < n and i + 30 <= len(v):
        out.append(('left', 'center', 'right')[v[i]] if v[i] in (0, 1, 2) else 'left'); i += 54 + 4 * v[i + 29]
    return out
def parse(x):
    s = sections(x); r = {}
    t = tokens(s[2][1]) if 2 in s else []; r['text'] = b''.join(v for v in t if isinstance(v, bytes)).decode('cp1252', 'replace')
    n6, b6 = s.get(6, (0, b'')); t6 = tokens(b6); k = len(t6) // n6 if n6 else 0
    r['styles_raw'] = [t6[i*k:(i+1)*k] for i in range(n6)]
    n8, b8 = s.get(8, (0, b'')); r['fonts'] = [v[1:1+v[0]].decode('cp1252', 'replace') for v in tokens(b8) if isinstance(v, bytes) and v[:1] not in (b'', b'\0')]
    n4, b4 = s.get(4, (0, b'')); r['runs_raw'] = (n4, tokens(b4)); r['par_raw'] = (s.get(7, (0, b''))[0], tokens(s.get(7, (0, b''))[1])); r['parruns'] = (s.get(5,(0,b''))[0], tokens(s.get(5, (0, b''))[1]))
    r['s0'] = tokens(s[0][1]) if 0 in s else []
    r['s1'] = tokens(s[1][1]) if 1 in s else []
    return r
if __name__ == '__main__':
    import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from director import *; import collections, glob
    seen = collections.Counter()
    for p in ['Language_cxt/Language', 'Houston_cxt/Houston', 'Login_cxt/Login', 'Balcony_cxt/Balcony', 'credits_dxr/credits', 'car_cxt/car', 'Graphics_cxt/Graphics', 'MulleScripts_cxt/MulleScripts']:
        for m in DirFile('extracted/dir/%s.dir' % p).members():
            if m.xtra != 'text': continue
            r = parse(m.data('XMED')); sig = (p.split('/')[1], tuple(r['fonts']), len(r['styles_raw']))
            seen[sig] += 1
            if seen[sig] <= 2:
                print('\n', sig, m.num, m.name, 'WH', struct.unpack_from('>II', m.spec, 48), repr(r['text'][:60]), len(r['text']))
                for q in r['styles_raw']: print('  ST', len(q), q)
                print('  RUN', r['runs_raw'], 'PAR', r['par_raw'], r['parruns']); print('  S1', r['s1'])
    print(seen)
