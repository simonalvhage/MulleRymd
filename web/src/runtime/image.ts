/** Lingos image-objekt ovanpå canvas, med Directors ink-lägen. */
import { unzlibSync } from 'fflate';
import { Color, F, Fixed, LList, LingoError, Native, PList, Pt, Rc, S, Sym, Val, isNum, num, rc, str, toInt } from './values';

export const newCanvas = (w: number, h: number): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };
const ctxOf = (c: HTMLCanvasElement, read = false) => c.getContext('2d', { willReadFrequently: read })!;

/** Avkodar 8-bitars RGB/RGBA-PNG utan interlace (det tools/extract_bitmaps.py skriver). */
export function decodePng(b: Uint8Array): ImageData {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), w = dv.getUint32(16), h = dv.getUint32(20), bpp = b[25] === 6 ? 4 : 3;
  if (b[24] !== 8 || (b[25] !== 6 && b[25] !== 2)) throw new Error('PNG-format stöds ej');
  const parts: Uint8Array[] = []; let p = 8, n = 0;
  while (p < b.length) { const l = dv.getUint32(p), t = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]); if (t === 'IDAT') { parts.push(b.subarray(p + 8, p + 8 + l)); n += l; } p += 12 + l; }
  const z = new Uint8Array(n); let o = 0; for (const x of parts) { z.set(x, o); o += x.length; }
  const d = unzlibSync(z), st = w * bpp, out = new Uint8ClampedArray(w * h * 4); let prev = new Uint8Array(st);
  for (let y = 0; y < h; y++) {
    const f = d[y * (st + 1)], row = d.subarray(y * (st + 1) + 1, (y + 1) * (st + 1));
    for (let i = 0; i < st; i++) {
      const a = i >= bpp ? row[i - bpp] : 0, u = prev[i], c = i >= bpp ? prev[i - bpp] : 0; let v = 0;
      if (f === 1) v = a; else if (f === 2) v = u; else if (f === 3) v = (a + u) >> 1;
      else if (f === 4) { const q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c); v = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      row[i] = row[i] + v;
    }
    for (let x = 0, i = y * w * 4; x < w; x++, i += 4) { out[i] = row[x * bpp]; out[i + 1] = row[x * bpp + 1]; out[i + 2] = row[x * bpp + 2]; out[i + 3] = bpp === 4 ? row[x * bpp + 3] : 255; }
    prev = row;
  }
  return new ImageData(out, w, h);
}

const INKS: Record<string, number> = { copy: 0, transparent: 1, reverse: 2, ghost: 3, notcopy: 4, matte: 8, mask: 9, blend: 32, addpin: 33, add: 34, subtractpin: 35, backgroundtransparent: 36, lightest: 37, subtract: 38, darkest: 39, lighten: 40, darken: 41 };
export const inkNum = (v: Val): number => (v === undefined ? 0 : v instanceof Sym ? INKS[v.key] ?? 0 : toInt(v));
const compOf = (ink: number): GlobalCompositeOperation => (ink === 33 || ink === 34 ? 'lighter' : ink === 37 ? 'lighten' : ink === 39 || ink === 41 ? 'multiply' : 'source-over');

/** Antal bilder som håller på att laddas; huvudloopen väntar in dem. */
export const pending = { n: 0, onIdle: null as null | (() => void) };
const done = () => { pending.n--; if (pending.n === 0) pending.onIdle?.(); };

export class Img extends Native {
  readonly ilk = 'image'; useAlpha: boolean; version = 0;
  private cv: HTMLCanvasElement | null = null; private el: HTMLImageElement | null = null; private data: ImageData | null = null;
  private keyed = new Map<string, HTMLCanvasElement>(); private loading = false;
  lastUsed = 0;
  constructor(public w: number, public h: number, public depth = 32, alpha = false, public url: string | null = null) { super(); this.useAlpha = alpha; }
  static blank(w: number, h: number, depth: number) { const i = new Img(w, h, depth); const c = ctxOf(i.canvas()); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); return i; }

  get ready() { return !this.url || !!this.cv || !!this.el; }
  /** Laddar bilden i bakgrunden. */
  load(): void {
    if (this.ready || this.loading) return;
    this.loading = true; pending.n++;
    const im = new Image(); im.src = this.url!;
    im.decode().then(() => { if (!this.cv) this.el = im; }, e => { console.error('Kunde inte ladda', this.url, e); this.cv ??= newCanvas(this.w, this.h); }).finally(() => { this.loading = false; done(); });
  }
  /** Släpper avkodade pixlar för en oförändrad bild. */
  unload() { if (this.url && this.version === 0) { this.el = null; this.cv = null; this.data = null; this.keyed.clear(); } }
  dropCaches() { this.data = null; this.keyed.clear(); }

  /** Skrivbar canvas. Hämtar bilden synkront om den inte är laddad. */
  canvas(): HTMLCanvasElement {
    if (this.cv) return this.cv;
    const c = newCanvas(this.w, this.h);
    if (this.el) ctxOf(c, true).drawImage(this.el, 0, 0);
    else if (this.url) {
      const x = new XMLHttpRequest(); x.open('GET', this.url, false); x.overrideMimeType('text/plain; charset=x-user-defined'); x.send();
      if (x.status === 200) { const t = x.responseText, b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); ctxOf(c, true).putImageData(decodePng(b), 0, 0); }
      else console.error('Kunde inte ladda', this.url, x.status);
    }
    return this.cv = c;
  }
  source(): CanvasImageSource { return this.cv ?? this.el ?? this.canvas(); }
  pixels(): ImageData { return this.data ??= ctxOf(this.canvas(), true).getImageData(0, 0, this.canvas().width, this.canvas().height); }
  touch() { this.version++; this.data = null; this.keyed.clear(); }
  copy(): Img { const i = new Img(this.w, this.h, this.depth, this.useAlpha); ctxOf(i.canvas()).drawImage(this.source(), 0, 0); return i; }

  /** Bilden färdig att rita med angivet ink (vit bakgrund bortplockad osv). */
  forInk(ink: number, bg: Color | null, fg: Color | null = null): CanvasImageSource {
    const mono = this.depth === 1;
    if (this.useAlpha && !mono && ink !== 35 && ink !== 38) return this.source();
    const key = (ink === 36 || ink === 1 || ink === 39 || ink === 41) && (ink === 36 || mono), matte = ink === 8 || ink === 9;
    const sub = ink === 35 || ink === 38;
    if (!key && !matte && !sub && !(mono && fg)) return this.source();
    const id = `${ink}|${bg?.css}|${fg?.css}`; let c = this.keyed.get(id); if (c) return c;
    const s = this.pixels(), d = new ImageData(new Uint8ClampedArray(s.data), s.width, s.height), a = d.data, r = bg?.r ?? 255, g = bg?.g ?? 255, b = bg?.b ?? 255;
    if (key) for (let i = 0; i < a.length; i += 4) { if (a[i] === r && a[i + 1] === g && a[i + 2] === b) a[i + 3] = 0; }
    else if (matte) {
      const w = s.width, h = s.height, st: number[] = [], seen = new Uint8Array(w * h);
      const tryPx = (p: number) => { if (!seen[p] && a[p * 4] === 255 && a[p * 4 + 1] === 255 && a[p * 4 + 2] === 255) { seen[p] = 1; st.push(p); } };
      for (let x = 0; x < w; x++) { tryPx(x); tryPx((h - 1) * w + x); } for (let y = 0; y < h; y++) { tryPx(y * w); tryPx(y * w + w - 1); }
      while (st.length) { const p = st.pop()!, x = p % w; a[p * 4 + 3] = 0; if (x > 0) tryPx(p - 1); if (x < w - 1) tryPx(p + 1); if (p >= w) tryPx(p - w); if (p < w * (h - 1)) tryPx(p + w); }
    }
    if (mono && fg) for (let i = 0; i < a.length; i += 4) if (a[i] < 128) { a[i] = fg.r; a[i + 1] = fg.g; a[i + 2] = fg.b; }
    c = newCanvas(s.width, s.height); ctxOf(c).putImageData(d, 0, 0); this.keyed.set(id, c); return c;
  }

  private outline: { v: number; m: Uint8Array } | null = null;
  /** 1 där bilden täcker med matte-ink (vitt utanför konturen är borta). */
  matte(): Uint8Array {
    if (this.outline?.v === this.version) return this.outline.m;
    const c = newCanvas(this.w, this.h), g = ctxOf(c, true); g.drawImage(this.forInk(8, null), 0, 0); const d = g.getImageData(0, 0, this.w, this.h).data, m = new Uint8Array(this.w * this.h);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 0 ? 1 : 0; this.outline = { v: this.version, m }; return m;
  }

  get(n: string): Val {
    switch (n) {
      case 'width': return this.w; case 'height': return this.h; case 'rect': return rc(0, 0, this.w, this.h); case 'depth': return this.depth;
      case 'usealpha': return this.useAlpha ? 1 : 0; case 'image': return this; case 'ilk': return S('image');
    }
    return super.get(n);
  }
  set(n: string, v: Val) { if (n === 'usealpha') { this.useAlpha = num(v) !== 0; this.keyed.clear(); this.version++; return; } super.set(n, v); }
  call(n: string, a: Val[]): Val {
    switch (n) {
      case 'duplicate': return this.copy();
      case 'getpixel': {
        const p = a[0] instanceof Pt || a[0] instanceof LList; const x = Math.floor(num(p ? a[0].a[0] : a[0])), y = Math.floor(num(p ? a[0].a[1] : a[1])), mode = p ? a[1] : a[2];
        if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
        const d = this.pixels(), i = (y * d.width + x) * 4, D = d.data, r = D[i], g = D[i + 1], b = D[i + 2], al = this.useAlpha ? D[i + 3] : 255;
        if (mode instanceof Sym && mode.key === 'integer') return this.depth === 16 ? ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3) : this.depth <= 8 ? 255 - r : ((al << 24) | (r << 16) | (g << 8) | b) | 0;
        return new Color(r, g, b);
      }
      case 'setpixel': { const p = a[0] instanceof Pt, x = toInt(p ? a[0].a[0] : a[0]), y = toInt(p ? a[0].a[1] : a[1]), c = p ? a[1] : a[2], g = ctxOf(this.canvas(), true); g.fillStyle = c instanceof Color ? c.css : '#000'; g.fillRect(x, y, 1, 1); this.touch(); return 1; }
      case 'fill': {
        const r = a[0] instanceof Rc ? a[0] : rc(a[0], a[1], a[2], a[3]); let c = a[0] instanceof Rc ? a[1] : a[4]; if (c instanceof PList) c = c.get(S('color'));
        const g = ctxOf(this.canvas(), true); g.fillStyle = c instanceof Color ? c.css : '#000'; g.fillRect(r.l, r.t, r.r - r.l, r.b - r.t); this.touch(); return 1;
      }
      case 'draw': { const g = ctxOf(this.canvas(), true), r = a[0] as Rc; const o = a[a.length - 1], c = o instanceof PList ? o.get(S('color')) : o; g.strokeStyle = c instanceof Color ? c.css : '#000'; g.strokeRect(r.l + .5, r.t + .5, r.r - r.l - 1, r.b - r.t - 1); this.touch(); return 1; }
      case 'setalpha': return this.setAlpha(a[0]);
      case 'extractalpha': return this.alphaImg(true);
      case 'createmask': return new Mask(this.alphaOrDark());
      case 'creatematte': return new Mask(this.alphaImg());
      case 'copypixels': copyPixels(this.canvas(), a[0], a[1], a[2], a[3], this.useAlpha); this.touch(); return 1;
      case 'crop': { const r = a[0] as Rc, i = new Img(r.r - r.l, r.b - r.t, this.depth, this.useAlpha); ctxOf(i.canvas()).drawImage(this.source(), -r.l, -r.t); return i; }
    }
    return super.call(n, a);
  }
  /** Alfakanalen som gråskala, vitt = täckande. inv ger Directors 8-bitarsvariant, svart = täckande. */
  private alphaImg(inv = false): Img { const s = this.pixels(), i = new Img(this.w, this.h, 8), o = new ImageData(s.width, s.height); for (let k = 0; k < o.data.length; k += 4) { const q = this.useAlpha ? s.data[k + 3] : 255, v = inv ? 255 - q : q; o.data[k] = o.data[k + 1] = o.data[k + 2] = v; o.data[k + 3] = 255; } ctxOf(i.canvas(), true).putImageData(o, 0, 0); return i; }
  private alphaOrDark(): Img { if (this.useAlpha) return this.alphaImg(); const s = this.pixels(), i = new Img(this.w, this.h, 8), o = new ImageData(s.width, s.height); for (let k = 0; k < o.data.length; k += 4) { const v = 255 - Math.round((s.data[k] + s.data[k + 1] + s.data[k + 2]) / 3); o.data[k] = o.data[k + 1] = o.data[k + 2] = v; o.data[k + 3] = 255; } ctxOf(i.canvas(), true).putImageData(o, 0, 0); return i; }
  private setAlpha(v: Val): Val {
    const d = this.pixels(), D = d.data;
    if (isNum(v)) { const x = toInt(v); for (let i = 3; i < D.length; i += 4) D[i] = x; }
    else if (v instanceof Img) {
      if (v.w !== this.w || v.h !== this.h) return 0;
      const s = v.pixels(), al = v.useAlpha && v.depth === 32;
      for (let i = 0; i < D.length; i += 4) D[i + 3] = al ? s.data[i + 3] : 255 - s.data[i];     // 8-bitars gråskala: svart = täckande
    } else throw new LingoError('setAlpha: ' + str(v));
    // putImageData på en helt genomskinlig canvas tappar färgen (förmultiplicerat); det räcker för spelet
    ctxOf(this.canvas(), true).putImageData(d, 0, 0); this.useAlpha = true; this.version++; this.data = null; this.keyed.clear(); return 1;
  }
  /** Satt när medlemmen inte har någon bild alls. */
  nil = false;
  str() { return this.nil ? '<image:0>' : `<image:${(this.w * 65536 + this.h + 4096).toString(16)}>`; }
}
export class Mask extends Native { readonly ilk = 'mask'; constructor(readonly img: Img) { super(); } }

/** Ritar src-rect av en källa till en rect eller fyrhörning. */
export function drawTo(g: CanvasRenderingContext2D, src: CanvasImageSource, s: Rc, dst: Val): void {
  const sw = s.r - s.l, sh = s.b - s.t; if (!sw || !sh) return;
  if (dst instanceof Rc) { if (dst.r !== dst.l && dst.b !== dst.t) g.drawImage(src, s.l, s.t, sw, sh, dst.l, dst.t, dst.r - dst.l, dst.b - dst.t); return; }
  const q = (dst as LList).a as Pt[]; if (q.length < 4) return;
  const affine = Math.abs(q[0].x + q[2].x - q[1].x - q[3].x) + Math.abs(q[0].y + q[2].y - q[1].y - q[3].y) < 1;
  const tri = (p0: Pt, p1: Pt, p2: Pt, u0: number, v0: number, u1: number, v1: number, u2: number, v2: number, clip: boolean) => {
    g.save();
    if (clip) { g.beginPath(); g.moveTo(p0.x, p0.y); g.lineTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.closePath(); g.clip(); }
    const den = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0), a = ((p1.x - p0.x) * (v2 - v0) - (p2.x - p0.x) * (v1 - v0)) / den, c = ((p2.x - p0.x) * (u1 - u0) - (p1.x - p0.x) * (u2 - u0)) / den, b = ((p1.y - p0.y) * (v2 - v0) - (p2.y - p0.y) * (v1 - v0)) / den, d = ((p2.y - p0.y) * (u1 - u0) - (p1.y - p0.y) * (u2 - u0)) / den;
    g.transform(a, b, c, d, p0.x - a * u0 - c * v0, p0.y - b * u0 - d * v0); g.drawImage(src, s.l, s.t, sw, sh, 0, 0, sw, sh); g.restore();
  };
  if (affine) tri(q[0], q[1], q[3], 0, 0, sw, 0, 0, sh, false);
  else { tri(q[0], q[1], q[2], 0, 0, sw, 0, sw, sh, true); tri(q[0], q[2], q[3], 0, 0, sw, sh, 0, sh, true); }
}

export function copyPixels(dst: HTMLCanvasElement, srcV: Val, dstR: Val, srcR: Rc, opt: Val, dstAlpha = true): void {
  if (!(srcV instanceof Img)) { srcV = srcV?.get?.('image'); if (!(srcV instanceof Img)) throw new LingoError('copyPixels: ingen bild'); }
  const o = (n: string) => (opt instanceof PList ? opt.get(S(n)) : undefined), src = srcV as Img;
  const ink = inkNum(o('ink')), bl = o('blend') ?? o('blendlevel'), alpha = bl === undefined ? 1 : num(bl) / (o('blend') !== undefined ? 100 : 255);
  let g = ctxOf(dst, true), from = src.forInk(ink, o('bgcolor') ?? null, o('color') ?? null);
  const mask = o('maskimage');
  if (mask !== undefined) {
    const m = (mask instanceof Mask ? mask.img : mask as Img).pixels(), off = o('maskoffset') as Pt | undefined, ox = off?.x ?? 0, oy = off?.y ?? 0;
    const w = Math.ceil(num(srcR.a[2]) - num(srcR.a[0])), h = Math.ceil(num(srcR.a[3]) - num(srcR.a[1])), t = newCanvas(w, h), tg = ctxOf(t, true);
    tg.drawImage(from, -srcR.l, -srcR.t); const d = tg.getImageData(0, 0, w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const mx = Math.floor(x + ox), my = Math.floor(y + oy), v = mx < 0 || my < 0 || mx >= m.width || my >= m.height ? 0 : m.data[(my * m.width + mx) * 4]; d.data[(y * w + x) * 4 + 3] = d.data[(y * w + x) * 4 + 3] * v / 255; }
    tg.putImageData(d, 0, 0); from = t; srcR = rc(0, 0, w, h);
  }
  if (ink === 38 || ink === 35) {     // subtract: dst - src, pixel för pixel i målytan
    const t = newCanvas(dst.width, dst.height), tg = ctxOf(t, true); drawTo(tg, from, srcR, dstR);
    const a = g.getImageData(0, 0, dst.width, dst.height), b = tg.getImageData(0, 0, dst.width, dst.height), A = a.data, B = b.data;
    for (let i = 0; i < A.length; i += 4) if (B[i + 3]) for (let k = 0; k < 3; k++) A[i + k] = ink === 38 ? A[i + k] - B[i + k] & 255 : Math.max(0, A[i + k] - B[i + k]);
    g.putImageData(a, 0, 0); return;
  }
  g.save(); g.globalAlpha = Math.max(0, Math.min(1, alpha)); g.globalCompositeOperation = compOf(ink); drawTo(g, from, srcR, dstR); g.restore(); void dstAlpha;
}
export { compOf };
export const quadOf = (r: Fixed): Pt[] => [new Pt([r.a[0], r.a[1]]), new Pt([r.a[2], r.a[1]]), new Pt([r.a[2], r.a[3]]), new Pt([r.a[0], r.a[3]])];
void F;
