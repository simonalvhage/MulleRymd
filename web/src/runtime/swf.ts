/** Liten SWF-renderare (v5/6): former, bitmapfyllningar, sprites med namn, bildrutor och etiketter. */
import { unzlibSync } from 'fflate';
import { newCanvas, pending } from './image';

type Mx = [number, number, number, number, number, number];
type Cx = [number, number, number, number, number, number, number, number]; // mult rgba, add rgba
interface Fill { t: 'solid' | 'grad' | 'bmp'; c?: number[]; m?: Mx; stops?: [number, number[]][]; radial?: boolean; id?: number; clip?: boolean }
interface Line { w: number; c: number[] }
interface Part { path: Path2D; fill?: Fill; line?: Line }
interface Shape { t: 'shape'; parts: Part[] }
interface Placed { id: number; m: Mx; cx?: Cx; name?: string; from: number }
interface Clip { t: 'sprite'; frames: Map<number, Placed>[]; labels: string[]; stops: Set<number> }
interface Text { t: 'text'; m: Mx; recs: { font: number; c: number[]; x: number; y: number; h: number; g: [number, number][] }[] }
interface Bmp { t: 'bmp'; img: HTMLImageElement | null }
type Char = Shape | Clip | Text | Bmp | { t: 'font'; glyphs: Path2D[] };

class Bits {
  p = 0; b = 0;
  constructor(readonly d: Uint8Array, p = 0) { this.p = p; }
  align() { if (this.b) { this.b = 0; this.p++; } }
  u8() { this.align(); return this.d[this.p++]; }
  u16() { return this.u8() | (this.u8() << 8); }
  s16() { return (this.u16() << 16) >> 16; }
  u32() { return (this.u16() | (this.u16() << 16)) >>> 0; }
  ub(n: number) { let v = 0; while (n-- > 0) { v = v * 2 + ((this.d[this.p] >> (7 - this.b)) & 1); if (++this.b === 8) { this.b = 0; this.p++; } } return v; }
  sb(n: number) { if (!n) return 0; const v = this.ub(n); return v >= 2 ** (n - 1) ? v - 2 ** n : v; }
  str() { let s = ''; for (let c; (c = this.u8());) s += String.fromCharCode(c); return s; }
  rect() { this.align(); const n = this.ub(5); return [this.sb(n), this.sb(n), this.sb(n), this.sb(n)]; }
  matrix(): Mx { this.align(); let a = 1, d = 1, b = 0, c = 0; if (this.ub(1)) { const n = this.ub(5); a = this.sb(n) / 65536; d = this.sb(n) / 65536; } if (this.ub(1)) { const n = this.ub(5); b = this.sb(n) / 65536; c = this.sb(n) / 65536; } const n = this.ub(5), x = this.sb(n), y = this.sb(n); this.align(); return [a, b, c, d, x, y]; }
  cx(alpha: boolean): Cx { this.align(); const ad = this.ub(1), mu = this.ub(1), n = this.ub(4), k = alpha ? 4 : 3, r: Cx = [1, 1, 1, 1, 0, 0, 0, 0]; if (mu) for (let i = 0; i < k; i++) r[i] = this.sb(n) / 256; if (ad) for (let i = 0; i < k; i++) r[4 + i] = this.sb(n); this.align(); return r; }
  rgb(a: boolean) { return [this.u8(), this.u8(), this.u8(), a ? this.u8() : 255]; }
}

type Edge = [number, number, number, number, number?, number?]; // x0,y0,x1,y1[,cx,cy]
/** Fogar kanter till slutna konturer. */
function chain(es: Edge[]): Path2D {
  const p = new Path2D(), m = new Map<string, Edge[]>(), k = (x: number, y: number) => x + ',' + y;
  for (const e of es) { const s = k(e[0], e[1]); (m.get(s) ?? m.set(s, []).get(s)!).push(e); }
  const used = new Set<Edge>();
  for (const st of es) {
    if (used.has(st)) continue;
    let e: Edge | undefined = st; p.moveTo(st[0], st[1]);
    while (e) { used.add(e); if (e[4] === undefined) p.lineTo(e[2], e[3]); else p.quadraticCurveTo(e[4], e[5]!, e[2], e[3]); if (e[2] === st[0] && e[3] === st[1]) break; const l = m.get(k(e[2], e[3])); e = undefined; while (l?.length) { const q: Edge = l.pop()!; if (!used.has(q)) { e = q; break; } } }
    p.closePath();
  }
  return p;
}

function fills(r: Bits, v: number): Fill[] {
  let n = r.u8(); if (n === 255 && v > 1) n = r.u16(); const o: Fill[] = [];
  for (let i = 0; i < n; i++) {
    const t = r.u8();
    if (t === 0) o.push({ t: 'solid', c: r.rgb(v > 2) });
    else if (t & 0x40) { const id = r.u16(), m = r.matrix(); o.push({ t: 'bmp', id, m, clip: !!(t & 1) }); }
    else { const m = r.matrix(), k = r.u8() & 15, stops: [number, number[]][] = []; for (let j = 0; j < k; j++) stops.push([r.u8() / 255, r.rgb(v > 2)]); o.push({ t: 'grad', m, stops, radial: t === 0x12 }); }
  }
  return o;
}
function lines(r: Bits, v: number): Line[] { let n = r.u8(); if (n === 255 && v > 1) n = r.u16(); const o: Line[] = []; for (let i = 0; i < n; i++) o.push({ w: r.u16(), c: r.rgb(v > 2) }); return o; }

function shapeRecords(r: Bits, v: number, fs: Fill[], ls: Line[]): Part[] {
  const parts: Part[] = []; r.align(); let nf = r.ub(4), nl = r.ub(4), x = 0, y = 0, f0 = 0, f1 = 0, ln = 0;
  let fe = new Map<number, Edge[]>(), le = new Map<number, Edge[]>();
  const push = (m: Map<number, Edge[]>, k: number, e: Edge) => { if (k) (m.get(k) ?? m.set(k, []).get(k)!).push(e); };
  const flush = () => {
    for (const [k, es] of [...fe].sort((a, b) => a[0] - b[0])) if (fs[k - 1]) parts.push({ path: chain(es), fill: fs[k - 1] });
    for (const [k, es] of [...le].sort((a, b) => a[0] - b[0])) if (ls[k - 1]) { const p = new Path2D(); let lx = NaN, ly = NaN; for (const e of es) { if (e[0] !== lx || e[1] !== ly) p.moveTo(e[0], e[1]); if (e[4] === undefined) p.lineTo(e[2], e[3]); else p.quadraticCurveTo(e[4], e[5]!, e[2], e[3]); lx = e[2]; ly = e[3]; } parts.push({ path: p, line: ls[k - 1] }); }
    fe = new Map(); le = new Map();
  };
  const edge = (x1: number, y1: number, cx?: number, cy?: number) => { push(fe, f1, [x, y, x1, y1, cx, cy]); push(fe, f0, [x1, y1, x, y, cx, cy]); push(le, ln, [x, y, x1, y1, cx, cy]); x = x1; y = y1; };
  for (;;) {
    if (r.ub(1)) {
      if (r.ub(1)) { const n = r.ub(4) + 2; if (r.ub(1)) { const dx = r.sb(n), dy = r.sb(n); edge(x + dx, y + dy); } else if (r.ub(1)) edge(x, y + r.sb(n)); else edge(x + r.sb(n), y); }
      else { const n = r.ub(4) + 2, cx = x + r.sb(n), cy = y + r.sb(n), ax = cx + r.sb(n), ay = cy + r.sb(n); edge(ax, ay, cx, cy); }
    } else {
      const fl = r.ub(5); if (!fl) break;
      if (fl & 1) { const n = r.ub(5); x = r.sb(n); y = r.sb(n); }
      if (fl & 2) f0 = r.ub(nf); if (fl & 4) f1 = r.ub(nf); if (fl & 8) ln = r.ub(nl);
      if (fl & 16) { flush(); fs = fills(r, v); ls = lines(r, v); r.align(); nf = r.ub(4); nl = r.ub(4); if (!(fl & 2)) f0 = 0; if (!(fl & 4)) f1 = 0; if (!(fl & 8)) ln = 0; }
    }
  }
  flush(); return parts;
}

export interface FlashState { frame: number; hidden: Set<string>; sub: Map<string, number>; target: string }
export const flashState = (): FlashState => ({ frame: 1, hidden: new Set(), sub: new Map(), target: '' });
const css = (c: number[], x?: Cx) => { const v = x ? c.map((q, i) => Math.max(0, Math.min(255, q * x[i] + x[4 + i]))) : c; return `rgba(${Math.round(v[0])},${Math.round(v[1])},${Math.round(v[2])},${v[3] / 255})`; };
const mulCx = (a: Cx | undefined, b: Cx | undefined): Cx | undefined => (!a ? b : !b ? a : [0, 1, 2, 3, 4, 5, 6, 7].map(i => (i < 4 ? a[i] * b[i] : a[i] + b[i] * a[i - 4])) as Cx);

export class Swf {
  chars = new Map<number, Char>(); root!: Clip; box: number[]; fps: number; w: number; h: number; ready = true; private wait = 0; animated = false;
  constructor(raw: Uint8Array) {
    let d = raw; if (d[0] === 0x43) { const u = unzlibSync(d.subarray(8)); d = new Uint8Array(8 + u.length); d.set(raw.subarray(0, 8)); d.set(u, 8); }
    const r = new Bits(d, 8), b = r.rect(); r.align(); this.box = b; this.w = (b[1] - b[0]) / 20; this.h = (b[3] - b[2]) / 20; this.fps = r.u8() / 256 + r.u8(); r.u16();
    let jt: Uint8Array | null = null;
    const walk = (p: number, end: number): Clip => {
      const c: Clip = { t: 'sprite', frames: [], labels: [], stops: new Set() }; let cur = new Map<number, Placed>(), lab = '';
      while (p < end) {
        const h = d[p] | (d[p + 1] << 8); p += 2; const t = h >> 6; let l = h & 63; if (l === 63) { l = new DataView(d.buffer, d.byteOffset + p).getUint32(0, true); p += 4; }
        const q = new Bits(d, p), e = p + l; p = e;
        if (t === 0) break;
        if (t === 1) { c.frames.push(cur); c.labels.push(lab); lab = ''; cur = new Map(cur); }
        else if (t === 2 || t === 22 || t === 32) { const v = t === 2 ? 1 : t === 22 ? 2 : 3, id = q.u16(); q.rect(); q.align(); const f = fills(q, v), li = lines(q, v); this.chars.set(id, { t: 'shape', parts: shapeRecords(q, v, f, li) }); }
        else if (t === 39) { const id = q.u16(); q.u16(); const s = walk(q.p, e); this.chars.set(id, s); if (s.frames.length > 1) this.animated = true; }
        else if (t === 8) jt = d.subarray(q.p, e);
        else if (t === 6 || t === 21) { const id = q.u16(); this.jpeg(id, t === 6 ? jt : null, d.subarray(q.p, e)); }
        else if (t === 26) {
          const f = q.u8(), dp = q.u16(), old = cur.get(dp), o: Placed = f & 1 && old ? { ...old } : { id: 0, m: [1, 0, 0, 1, 0, 0], from: c.frames.length };
          if (f & 2) { o.id = q.u16(); if (!(f & 1)) o.from = c.frames.length; } if (f & 4) o.m = q.matrix(); if (f & 8) o.cx = q.cx(true); if (f & 16) q.u16(); if (f & 32) o.name = q.str(); cur.set(dp, o);
        }
        else if (t === 4) { const id = q.u16(), dp = q.u16(); cur.set(dp, { id, m: q.matrix(), from: c.frames.length }); }
        else if (t === 28) cur.delete(q.u16()); else if (t === 5) { q.u16(); cur.delete(q.u16()); }
        else if (t === 43) lab = q.str();
        else if (t === 12) { if (d[q.p] === 7) c.stops.add(c.frames.length); }
        else if (t === 10) { const id = q.u16(), b0 = q.p, n = (d[b0] | (d[b0 + 1] << 8)) / 2, gl: Path2D[] = []; for (let i = 0; i < n; i++) { const g = new Bits(d, b0 + (d[b0 + i * 2] | (d[b0 + i * 2 + 1] << 8))); gl.push(shapeRecords(g, 1, [{ t: 'solid', c: [0, 0, 0, 255] }], [])[0]?.path ?? new Path2D()); } this.chars.set(id, { t: 'font', glyphs: gl }); }
        else if (t === 11 || t === 33) {
          const id = q.u16(); q.rect(); const m = q.matrix(), gb = q.u8(), ab = q.u8(), recs: Text['recs'] = []; let font = 0, col = [0, 0, 0, 255], x = 0, y = 0, hh = 240;
          for (;;) { q.align(); const f = q.u8(); if (!f) break; if (f & 8) font = q.u16(); if (f & 4) col = q.rgb(t === 33); if (f & 1) x = q.s16(); if (f & 2) y = q.s16(); if (f & 8) hh = q.u16(); const n = q.u8(), g: [number, number][] = []; for (let i = 0; i < n; i++) g.push([q.ub(gb), q.sb(ab)]); recs.push({ font, c: col, x, y, h: hh, g }); x += g.reduce((s, v) => s + v[1], 0); }
          this.chars.set(id, { t: 'text', m, recs });
        }
      }
      if (!c.frames.length) c.frames.push(cur), c.labels.push('');
      return c;
    };
    this.root = walk(r.p, d.length);
  }
  private jpeg(id: number, tab: Uint8Array | null, b: Uint8Array) {
    // slå ihop tabeller och bild, och ta bort extra SOI/EOI i skarven
    const soi = (x: Uint8Array) => { let i = 0; while (x[i] === 0xff && (x[i + 1] === 0xd8 || x[i + 1] === 0xd9)) i += 2; return x.subarray(i); };
    const t = tab ? soi(tab) : new Uint8Array(0), te = t.length >= 2 && t[t.length - 2] === 0xff && t[t.length - 1] === 0xd9 ? t.subarray(0, -2) : t, c: Bmp = { t: 'bmp', img: null }; this.chars.set(id, c);
    this.wait++; this.ready = false; pending.n++;
    const im = new Image(), u = URL.createObjectURL(new Blob([new Uint8Array([0xff, 0xd8]), te as BlobPart, soi(b) as BlobPart], { type: 'image/jpeg' })); im.src = u;
    im.decode().then(() => { c.img = im; }, () => console.warn('SWF: trasig JPEG', id)).finally(() => { URL.revokeObjectURL(u); if (!--this.wait) this.ready = true; pending.n--; if (!pending.n) pending.onIdle?.(); });
  }
  get frameCount() { return this.root.frames.length; }
  names(frame: number): string[] { const o: string[] = []; for (const [, p] of [...this.root.frames[Math.min(frame, this.frameCount) - 1]].sort((a, b) => a[0] - b[0])) if (p.name) o.push(p.name); return o; }
  label(f: number) { return this.root.labels[f - 1] ?? ''; }
  /** Klipp med namnet under rot-tidslinjen (för tellTarget + goToFrame med etikett). */
  clip(name: string): Clip | null { for (const f of this.root.frames) for (const p of f.values()) if (p.name?.toLowerCase() === name.toLowerCase()) { const c = this.chars.get(p.id); if (c?.t === 'sprite') return c; } return null; }

  draw(g: CanvasRenderingContext2D, st: FlashState, tick: number) { g.save(); g.scale(1 / 20, 1 / 20); g.translate(-this.box[0], -this.box[2]); this.clipDraw(g, this.root, st.frame, st, tick, '', undefined); g.restore(); }
  private clipDraw(g: CanvasRenderingContext2D, c: Clip, frame: number, st: FlashState, tick: number, path: string, cx: Cx | undefined) {
    const f = c.frames[Math.max(0, Math.min(frame, c.frames.length) - 1)];
    for (const [, p] of [...f].sort((a, b) => a[0] - b[0])) {
      const nm = p.name ? (path + p.name).toLowerCase() : ''; if (nm && st.hidden.has(nm)) continue;
      const ch = this.chars.get(p.id); if (!ch) continue;
      const x = mulCx(cx, p.cx); if (x && x[3] <= 0 && x[7] <= 0) continue;
      g.save(); g.transform(...p.m);
      if (ch.t === 'sprite') { let fr = nm ? st.sub.get(nm) : undefined; if (fr === undefined) { fr = tick % ch.frames.length + 1; for (const s of ch.stops) if (fr > s) fr = s + 1; } this.clipDraw(g, ch, fr, st, tick, nm ? nm + '/' : path, x); }
      else if (ch.t === 'shape') for (const q of ch.parts) this.part(g, q, x);
      else if (ch.t === 'text') { g.transform(...ch.m); for (const r of ch.recs) { const fo = this.chars.get(r.font); if (fo?.t !== 'font') continue; let gx = r.x; for (const [i, adv] of r.g) { g.save(); g.translate(gx, r.y); g.scale(r.h / 1024, r.h / 1024); g.fillStyle = css(r.c, x); g.fill(fo.glyphs[i], 'evenodd'); g.restore(); gx += adv; } } }
      g.restore();
    }
  }
  private part(g: CanvasRenderingContext2D, q: Part, x?: Cx) {
    if (q.line) { g.strokeStyle = css(q.line.c, x); g.lineWidth = Math.max(q.line.w, 20); g.lineCap = g.lineJoin = 'round'; g.stroke(q.path); return; }
    const f = q.fill!;
    if (f.t === 'solid') { g.fillStyle = css(f.c!, x); g.fill(q.path, 'evenodd'); return; }
    g.save(); g.clip(q.path, 'evenodd'); g.transform(...f.m!);
    if (f.t === 'grad') { const k = f.radial ? g.createRadialGradient(0, 0, 0, 0, 0, 16384) : g.createLinearGradient(-16384, 0, 16384, 0); for (const [o, c] of f.stops!) k.addColorStop(o, css(c, x)); g.fillStyle = k; g.fillRect(-65536, -65536, 131072, 131072); }
    else { const b = this.chars.get(f.id!); if (b?.t === 'bmp' && b.img) { if (x) g.globalAlpha *= Math.max(0, Math.min(1, x[3])); if (f.clip) g.drawImage(b.img, 0, 0); else { const pt = g.createPattern(b.img, 'repeat')!; g.fillStyle = pt; g.fillRect(-32768, -32768, 65536, 65536); } } }
    g.restore();
  }
  /** Färdig bitmap i given skala (för träffytor och member.image). */
  raster(st: FlashState, scale = 1): HTMLCanvasElement { const c = newCanvas(Math.ceil(this.w * scale), Math.ceil(this.h * scale)), g = c.getContext('2d')!; g.scale(scale, scale); this.draw(g, st, 0); return c; }
}
