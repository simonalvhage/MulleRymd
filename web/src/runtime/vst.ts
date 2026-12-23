/** Läsare för vList-filer (.vst). Se CLAUDE.md för formatet. */
import { F, LL, PList, S, Sym, Val, pt, rc } from './values';

export function readVst(buf: ArrayBuffer): Val {
  const d = new DataView(buf), b = new Uint8Array(buf), dec = new TextDecoder('windows-1252'); let p = 92; const syms: Sym[] = [];
  const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
  const text = () => { const n = u32(), s = dec.decode(b.subarray(p, p + n - 1)); p += n; return s; };
  if (u32() !== 7) throw new Error('vst: symboltabell saknas');
  const n = u32(); u32();
  for (let i = 0; i < n; i++) { if (u32() !== 0x103) throw new Error('vst: symbol väntades'); syms.push(S(text())); }
  const value = (): Val => {
    const at = p, t = u32();
    switch (t) {
      case 0: return undefined;
      case 1: { const v = d.getInt32(p); p += 4; return v; }
      case 2: return syms[u32() - 1];
      case 0x103: return text();
      case 6: { const v = d.getFloat64(p); p += 8; return F(v); }
      case 0x27: { const v = d.getFloat32(p); p += 4; return F(v); }
      case 7: { const c = u32(); u32(); const a: Val[] = []; for (let i = 0; i < c; i++) a.push(value()); return LL(a); }
      case 0x0a: case 0x10a: { const c = u32(); u32(); const l = new PList(); for (let i = 0; i < c; i++) { l.k.push(value()); l.v.push(value()); } return l; }
      case 0x3d: { const a = [value(), value(), value(), value()]; return rc(a[0], a[1], a[2], a[3]); }
      case 0x3e: { const x = value(); return pt(x, value()); }
    }
    throw new Error(`vst: okänd tagg 0x${t.toString(16)} vid ${at}`);
  };
  return value();
}
