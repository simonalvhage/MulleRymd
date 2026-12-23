"""Läser oskyddade Director-filer (.dir från ProjectorRays): chunks, cast-medlemmar och metadata."""
import struct

TYPES = {1:'bitmap',2:'filmloop',3:'text',4:'palette',5:'picture',6:'sound',7:'button',8:'shape',9:'movie',
         10:'digitalvideo',11:'script',12:'rte',13:'ole',14:'transition',15:'xtra'}

class DirFile:
    def __init__(self, path):
        d = self.d = open(path, 'rb').read()
        self.e = {b'RIFX': '>', b'XFIR': '<'}[d[:4]]
        self.mmap = []
        off = self.u('I', 24)
        p = off + 8
        hl, el = self.u('H', p), self.u('H', p + 2); used = self.u('i', p + 8)
        for i in range(used):
            q = p + hl + i * el
            self.mmap.append((self.cc(q), self.u('i', q + 4), self.u('i', q + 8)))
        self.keys = {}          # ägarens chunk-id -> [(typ, chunk-id)]
        for i, (c, _, _) in enumerate(self.mmap):
            if c == 'KEY*':
                k = self.off(i); es = self.u('H', k); n = self.u('i', k + 8)
                for j in range(n):
                    q = k + 12 + j * es
                    self.keys.setdefault(self.u('i', q + 4), []).append((self.cc(q + 8), self.u('i', q)))
    def u(self, f, p): return struct.unpack_from(self.e + f, self.d, p)[0]
    def cc(self, p):
        b = self.d[p:p + 4]; return (b if self.e == '>' else b[::-1]).decode('latin1')
    def off(self, i): return self.mmap[i][2] + 8
    def chunk(self, i):
        c, n, o = self.mmap[i]; return self.d[o + 8:o + 8 + n]
    def find(self, cc): return [i for i, m in enumerate(self.mmap) if m[0] == cc]

    def libs(self):
        """[(namn, minMember, CAS*-chunk)]"""
        out = []
        for i in self.find('CAS*'):
            owner = next((o for o, l in self.keys.items() if ('CAS*', i) in l), None)
            out.append((owner, i))
        return out

    def members(self):
        lo = 1
        for t in ('DRCF', 'VWCF'):
            f = self.find(t)
            if f: lo = struct.unpack_from('>h', self.chunk(f[0]), 12)[0]; break
        for owner, i in self.libs():
            c = self.chunk(i)
            for j in range(len(c) // 4):
                cid = struct.unpack_from('>I', c, j * 4)[0]
                if cid: yield Member(self, owner, max(lo, 1) + j, cid)

class Member:
    def __init__(self, f, lib, num, cid):
        self.f, self.lib, self.num, self.cid = f, lib, num, cid
        c = f.chunk(cid)
        t, il, sl = struct.unpack_from('>III', c)
        self.type = TYPES.get(t, str(t)); info = c[12:12 + il]; self.spec = c[12 + il:12 + il + sl]
        self.items = []
        if il >= 20:
            o = struct.unpack_from('>I', info)[0]
            if o + 2 <= il:
                n = struct.unpack_from('>H', info, o)[0]
                if n:
                    offs = struct.unpack_from('>%dI' % (n + 1), info, o + 2); b = o + 2 + 4 * (n + 1)
                    offs = offs[:n] + (offs[n],)
                    self.items = [info[b + offs[k]:b + offs[k + 1]] for k in range(n)]
        self.name = self.items[1][1:].decode('cp1252', 'replace') if len(self.items) > 1 and self.items[1] else ''
        self.children = dict(f.keys.get(cid, []))
        self.xtra = ''
        if self.type == 'xtra' and len(self.spec) > 4:
            l = struct.unpack_from('>I', self.spec)[0]; self.xtra = self.spec[4:4 + l].decode('latin1')
    def data(self, cc): return self.f.chunk(self.children[cc]) if cc in self.children else None
