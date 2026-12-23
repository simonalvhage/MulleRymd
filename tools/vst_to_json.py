#!/usr/bin/env python3
"""Avkodar vList-filer (.vst) till JSON.

python3 vst_to_json.py in.vst [ut.json]

Symboler skrivs som "#Namn", rect som {"$rect": [l,t,r,b]}, point som {"$point": [x,y]}.
Som nyckel i en proplist blir rect/point en sträng: "rect(l, t, r, b)".
"""
import json, struct, sys

HEADER = 92

class Reader:
    def __init__(self, data):
        self.d, self.p, self.tags, self.dups = data, HEADER, {}, []
        self.u32()                      # 7 (lista)
        n = self.u32(); self.u32()
        self.syms = []
        for _ in range(n):
            self.u32(); self.syms.append(self.text())

    def unpack(self, fmt, size):
        v = struct.unpack_from(fmt, self.d, self.p)[0]; self.p += size; return v
    def u32(self): return self.unpack('>I', 4)
    def i32(self): return self.unpack('>i', 4)
    def text(self):
        l = self.u32(); s = self.d[self.p:self.p + l - 1].decode('cp1252', errors='replace')
        self.p += l; return s

    def value(self):
        start = self.p; tag = self.u32(); self.tags[tag] = self.tags.get(tag, 0) + 1
        base = tag & 0xff
        if base == 1: return self.i32()
        if base == 2: return '#' + self.syms[self.u32() - 1]
        if base == 3: return self.text()
        if base == 6: return self.unpack('>d', 8)
        if base == 7:
            c = self.u32(); self.u32(); return [self.value() for _ in range(c)]
        if base == 0x0a:
            c = self.u32(); self.u32(); o = {}
            for _ in range(c):
                k = key(self.value()); v = self.value()
                if k in o: self.dups.append((start, k))
                o[k] = v
            return o
        if base == 0x27: return self.unpack('>f', 4)
        if base == 0x3d: return {'$rect': [self.value() for _ in range(4)]}
        if base == 0x3e: return {'$point': [self.value() for _ in range(2)]}
        raise ValueError('okänd tagg %x vid %d: %s' % (tag, start, self.d[start:start + 48].hex(' ')))

def key(k):
    if isinstance(k, dict):
        (name, vals), = k.items()
        return '%s(%s)' % (name[1:], ', '.join(map(str, vals)))
    return str(k)

def main():
    r = Reader(open(sys.argv[1], 'rb').read())
    v = r.value()
    print('OK slut', r.p, 'av', len(r.d), {hex(k): n for k, n in r.tags.items()})
    if r.dups: print('VARNING dubbla nycklar (sista vinner):', len(r.dups), r.dups[:10])
    if len(sys.argv) > 2:
        with open(sys.argv[2], 'w', encoding='utf-8') as f:
            json.dump(v, f, ensure_ascii=False, indent=1)

if __name__ == '__main__':
    main()
