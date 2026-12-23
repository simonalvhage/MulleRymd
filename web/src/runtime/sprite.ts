/** Sprites och scenritning. */
import { BASE, Member, findMember, noMember, videos } from './cast';
import { Img, compOf, copyPixels, inkNum, newCanvas, pending } from './image';
import { FlashState, flashState } from './swf';
import { speed } from './speed';
import { drawText } from './text';
import { Color, LL, LList, LingoError, Native, PL, Pt, Rc, S, Sym, Val, isNum, num, pt, rc, str, toInt } from './values';

export const STAGE_W = 800, STAGE_H = 600, CURSOR = 495;
export const clock = { tick: 0, ms: 0 };
const WHITE = new Color(255, 255, 255);

export class Sprite extends Native {
  readonly ilk = 'sprite'; member: Member = noMember; x = 0; y = 0; ink = 0; blend = 100; rotation = 0; skew = 0; flipH = 0; flipV = 0; visible = 1; puppet = 0; ow: number | null = null; oh: number | null = null;
  color: Val = undefined; bg: Val = undefined; lineSize = 1; trails = 0; scripts = LL([]); quad: Pt[] | null = null; flash: FlashState = flashState(); private z: number | null = null; since = 0; scale: Val = undefined; editable = 0; extra: Record<string, Val> = {};
  private shown: { m: Member; x: number; y: number; tick: number } | null = null;
  /** Flashmedlem med Directors flagga "spelar": går framåt i sin egen takt tills sista bildrutan (eller slingar). */
  private autoplay: { t: number; f: number } | null = null;
  private cache: { key: string; c: HTMLCanvasElement } | null = null; video: HTMLVideoElement | null = null; ended = false;
  constructor(readonly n: number) { super(); }
  get locZ() { return this.z ?? this.n; }
  /** Visad storlek före rotation. */
  size(): [number, number] { const m = this.member; let k = 1; if (m.d.type === 'flash' || m.d.type === 'vectorShape') { k = num(m.extra.scale ?? 100) / 100; if (this.scale !== undefined) k *= isNum(this.scale) ? num(this.scale) / 100 : 1; } return [this.ow ?? m.w * k, this.oh ?? m.h * k]; }
  /** Registreringspunkten i skärmpixlar. */
  reg(): [number, number] { const [w, h] = this.size(), m = this.member, [rx, ry] = m.reg(); return [m.w ? rx * w / m.w : 0, m.h ? ry * h / m.h : 0]; }
  box(): [number, number, number, number] { const [w, h] = this.size(), [rx, ry] = this.reg(), fx = this.flipH ? w - rx : rx, fy = this.flipV ? h - ry : ry; return [this.x - fx, this.y - fy, this.x - fx + w, this.y - fy + h]; }
  corners(): Pt[] {
    if (this.quad) return this.quad; const [l, t, r, b] = this.box(), a = this.rotation * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return ([[l, t], [r, t], [r, b], [l, b]] as const).map(([x, y]) => pt(Math.round(this.x + (x - this.x) * c - (y - this.y) * s), Math.round(this.y + (x - this.x) * s + (y - this.y) * c)));
  }
  rect(): Rc { if (this.rotation || this.quad) { const q = this.corners(), X = q.map(p => p.x), Y = q.map(p => p.y); return rc(Math.floor(Math.min(...X)), Math.floor(Math.min(...Y)), Math.ceil(Math.max(...X)), Math.ceil(Math.max(...Y))); } return rc(...(this.box().map(Math.round) as [number, number, number, number])); }

  /** Täcker spriten punkten? Matte-ink räknas med sin kontur, allt annat med rektangeln. */
  private outline(): ((x: number, y: number) => boolean) | null {
    if (this.ink !== 8 || this.quad || this.rotation || this.member.d.type !== 'bitmap') return null; const im = this.member.get('image'); if (!(im instanceof Img) || !im.w || !im.h) return null;
    const m = im.matte(), [l, t, r, b] = this.box(), kx = im.w / (r - l), ky = im.h / (b - t);
    return (x, y) => { let u = Math.floor((x + .5 - l) * kx), v = Math.floor((y + .5 - t) * ky); if (u < 0 || v < 0 || u >= im.w || v >= im.h) return false; if (this.flipH) u = im.w - 1 - u; if (this.flipV) v = im.h - 1 - v; return m[v * im.w + u] === 1; };
  }
  /** Träffar punkten spriten? Rektangeln, och för matte-ink konturen. */
  hit(x: number, y: number): boolean { const r = this.rect(); if (x < r.l || x >= r.r || y < r.t || y >= r.b) return false; const f = this.outline(); return !f || f(x, y); }
  meets(o: Sprite): boolean {
    const p = this.rect(), q = o.rect(), l = Math.max(p.l, q.l), t = Math.max(p.t, q.t), r = Math.min(p.r, q.r), b = Math.min(p.b, q.b); if (l >= r || t >= b) return false;
    const f = this.outline(), g = o.outline(); if (!f && !g) return true;
    for (let y = t; y < b; y++) for (let x = l; x < r; x++) if ((!f || f(x, y)) && (!g || g(x, y))) return true;
    return false;
  }

  setMember(v: Val) {
    const m = v instanceof Member ? v : findMember(v === undefined ? 0 : v); if (m === this.member) return;
    if (this.video) { this.video.pause(); this.video = null; }
    this.member = m; this.since = clock.tick; this.cache = null; this.quad = null; this.flash = flashState(); this.ended = false; m.preload();
    this.autoplay = m.d.type === 'flash' && m.d.plays && m.d.src && !m.d.video ? { t: speed.now(), f: 1 } : null;
    if (m.d.video) { const u = BASE + 'video/' + m.d.video, vd = videos.get(m.d.video) ?? document.createElement('video'); if (!vd.src) { vd.src = u; vd.preload = 'auto'; videos.set(m.d.video, vd); } vd.currentTime = 0; vd.playbackRate = Math.min(16, speed.factor); vd.onended = () => { this.ended = true; }; vd.onerror = () => { console.error('Filmen kunde inte spelas', u); this.ended = true; }; this.video = vd; vd.play().catch(e => console.warn('video', e)); }
  }
  /** Stegar en självspelande flashfilm. Anropas i början av varje bildruta, så att skript som sätter bildrutan vinner. */
  advanceFlash(now: number) {
    const a = this.autoplay; if (!a) return; const d = this.member.d, n = this.member.swf()?.frameCount ?? d.frames ?? 1;
    let f = a.f + Math.floor((now - a.t) * (d.fps || 12) / 1000);
    if (f > n) { if (d.loop) f = (f - 1) % n + 1; else { f = n; this.autoplay = null; } }
    this.flash.frame = f;
  }
  get frame(): number { if (this.video) { const n = toInt(this.member.get('framecount')); return this.ended ? n : Math.max(1, Math.min(n - 1, Math.floor(this.video.currentTime * 24) + 1)); } if (this.member.d.type === 'filmloop') return (clock.tick - this.since) % this.member.d.loop.length + 1; return this.flash.frame; }

  get(n: string): Val {
    switch (n) {
      case 'member': return this.member; case 'membernum': return this.member.d.num; case 'castlibnum': return this.member.get('castlibnum'); case 'spritenum': return this.n;
      case 'camera': { const w = this.member.world(); if (w) return w.call('camera', []); break; }
      case 'loc': return pt(this.x, this.y); case 'loch': return this.x; case 'locv': return this.y; case 'locz': return this.locZ;
      case 'rect': return this.rect(); case 'width': return Math.round(this.size()[0]); case 'height': return Math.round(this.size()[1]);
      case 'left': return this.rect().a[0]; case 'top': return this.rect().a[1]; case 'right': return this.rect().a[2]; case 'bottom': return this.rect().a[3];
      case 'ink': return this.ink; case 'blend': return this.blend; case 'rotation': return this.rotation; case 'skew': return this.skew; case 'fliph': return this.flipH; case 'flipv': return this.flipV; case 'visible': return this.visible; case 'puppet': return this.puppet;
      case 'stretch': return this.ow !== null || this.oh !== null ? 1 : 0; case 'color': return this.color ?? new Color(0, 0, 0); case 'bgcolor': return this.bg ?? WHITE; case 'forecolor': return this.extra.forecolor ?? 255; case 'backcolor': return this.extra.backcolor ?? 0;
      case 'scriptinstancelist': return this.scripts; case 'scriptlist': return LL([]); case 'quad': return LL(this.corners()); case 'frame': return this.frame; case 'framecount': return this.member.get('framecount');
      case 'regpoint': return this.member.get('regpoint'); case 'trails': return this.trails; case 'linesize': return this.lineSize; case 'scale': return this.scale ?? 100; case 'playing': return (this.video && !this.ended) || this.autoplay ? 1 : 0; case 'editable': return this.editable; case 'type': return 1;
      case 'objectlist': return LL(this.member.d.type === 'flash' && this.member.d.src ? this.member.swf()!.names(this.flash.frame).map(S) : []);
    }
    if (n in this.extra) return this.extra[n];
    if (['tweened', 'startframe', 'endframe', 'pattern', 'constraint', 'image', 'cursor', 'moveablesprite', 'iseffect'].includes(n)) return 0;
    const w = this.member.world(); if (w && n === 'camera') return w.get('camera');
    return super.get(n);
  }
  set(n: string, v: Val) {
    switch (n) {
      case 'member': this.setMember(v); return; case 'membernum': this.setMember(findMember(v, this.member.cast ? this.member.get('castlibnum') : 1)); return;
      case 'loc': this.x = num(v.a[0]); this.y = num(v.a[1]); if (v.a[2] !== undefined) this.z = num(v.a[2]); this.quad = null; return; case 'loch': this.x = num(v); return; case 'locv': this.y = num(v); return; case 'locz': this.z = num(v); return;
      case 'rect': { const [l, t, r, b] = v.a.map(num); this.ow = r - l; this.oh = b - t; const [rx, ry] = this.reg(); this.x = l + rx; this.y = t + ry; return; }
      case 'width': this.ow = num(v); this.oh ??= this.size()[1]; return; case 'height': this.oh = num(v); this.ow ??= this.size()[0]; return;
      case 'left': this.x += num(v) - this.rect().l; return; case 'top': this.y += num(v) - this.rect().t; return;
      case 'right': this.ow = num(v) - this.rect().l; return; case 'bottom': this.oh = num(v) - this.rect().t; return;
      case 'stretch': if (!num(v)) { this.ow = this.oh = null; this.quad = null; } return;
      case 'ink': this.ink = inkNum(v); return; case 'blend': this.blend = num(v); return; case 'rotation': this.rotation = num(v); return; case 'skew': this.skew = num(v); return; case 'fliph': this.flipH = num(v) ? 1 : 0; return; case 'flipv': this.flipV = num(v) ? 1 : 0; return;
      case 'visible': this.visible = num(v) ? 1 : 0; return; case 'puppet': this.puppet = num(v) ? 1 : 0; if (!this.puppet) this.reset(); return;
      case 'color': this.color = v; return; case 'bgcolor': this.bg = v; return; case 'forecolor': this.extra.forecolor = v; this.color = v === 0 ? WHITE : v === 255 ? new Color(0, 0, 0) : this.color; return; case 'backcolor': this.extra.backcolor = v; return;
      case 'scriptinstancelist': this.scripts = v as LList; return; case 'trails': this.trails = num(v); return; case 'linesize': this.lineSize = num(v); return; case 'scale': this.scale = v; return; case 'editable': this.editable = num(v); return;
      case 'quad': this.quad = (v as LList).a.map(p => p.duplicate()); return; case 'frame': this.goTo(v); return;
    }
    this.extra[n] = v;
  }
  /** puppet = 0 återställer kanalen till partituret, som är tomt i spelet. */
  /** Tillbaka till filmens score: alla kanaler har ink 36 och en tom medlem där. */
  private reset() { this.setMember(0); this.ow = this.oh = null; this.ink = 36; this.blend = 100; this.rotation = this.skew = 0; this.flipH = this.flipV = 0; this.z = null; this.color = this.bg = undefined; this.scale = undefined; this.visible = 1; this.quad = null; this.scripts = LL([]); this.editable = 0; }
  wipe() { this.reset(); this.x = this.y = 0; this.puppet = 0; this.extra = {}; }
  private goTo(v: Val) {
    if (this.video) { const f = toInt(v), c = this.frame; if (Math.abs(f - c) > 12) this.video.currentTime = (f - 1) / 24; return; }
    if (this.member.d.type !== 'flash') return; const s = this.member.swf()!, tgt = this.flash.target;
    if (tgt) { const c = s.clip(tgt); if (!c) return; let f = typeof v === 'string' || v instanceof Sym ? c.labels.findIndex(l => l.toLowerCase() === str(v).toLowerCase()) + 1 : toInt(v); if (f < 1) f = 1; this.flash.sub.set(tgt.toLowerCase(), f); return; }
    let f = typeof v === 'string' || v instanceof Sym ? s.root.labels.findIndex(l => l.toLowerCase() === str(v).toLowerCase()) + 1 : toInt(v); f = Math.max(1, Math.min(s.frameCount, f)); this.flash.frame = f; if (this.autoplay) this.autoplay = { t: speed.now(), f };
  }
  call(n: string, a: Val[]): Val {
    switch (n) {
      case 'gotoframe': this.goTo(a[0]); return 1;
      case 'getframelabel': return this.member.d.src ? this.member.swf()!.label(toInt(a[0])) : '';
      case 'telltarget': this.flash.target = str(a[0]).replace(/^\//, ''); return 1; case 'endtelltarget': this.flash.target = ''; return 1;
      case 'setflashproperty': { const t = (str(a[0]) || this.flash.target).replace(/^\//, '').toLowerCase(); if ((a[1] as Sym).key === 'visible') { if (num(a[2])) this.flash.hidden.delete(t); else this.flash.hidden.add(t); } return 1; }
      case 'play': case 'stop': case 'rewind': case 'pause': if (this.video) n === 'play' ? void this.video.play() : this.video.pause(); return 1;
      case 'intersects': return this.meets(a[0] instanceof Sprite ? a[0] : sprites[toInt(a[0])]) ? 1 : 0;
      case 'mapmembertostage': { const p = a[0] as Pt, [l, t] = this.box(), [w, h] = this.size(); return pt(Math.round(l + p.x * w / (this.member.w || 1)), Math.round(t + p.y * h / (this.member.h || 1))); }
      case 'camera': { const w = this.member.world(); if (w) return w.call('camera', a); break; }
      case 'setsprite': return 1; case 'count': return 0;
    }
    return super.call(n, a);
  }
  str() { return `(sprite ${this.n})`; }

  draw(g: CanvasRenderingContext2D, scale: number) {
    const m = this.member, d = m.d; if (!this.visible || this.blend <= 0 || d.type === 'empty') return;
    const [w, h] = this.size(); if (w <= 0 || h <= 0) return;
    const [rx, ry] = this.reg(), fg = this.color instanceof Color ? this.color : null;
    g.save(); g.globalAlpha = Math.min(1, this.blend / 100); g.globalCompositeOperation = compOf(this.ink);
    if (this.quad && m.img) { copyPixels(g.canvas, m.img, LL(this.quad.map(p => pt(p.x * scale, p.y * scale))), rc(0, 0, m.w, m.h), PL([S('ink'), this.ink, S('blend'), this.blend])); g.restore(); return; }
    if (d.type === 'bitmap' && !m.img!.ready) {
      // Bilden laddas fortfarande. Står spriten kvar på samma ställe (en animation) visas förra bilden så länge,
      // i stället för en tom bildruta. Director laddade synkront och visade aldrig något tomt.
      const sh = this.shown; m.preload();
      if (sh && sh.m !== m && sh.m.img?.ready && Math.abs(sh.x - this.x) < 3 && Math.abs(sh.y - this.y) < 3 && clock.tick - sh.tick < 30) { g.restore(); const keep = this.member; this.member = sh.m; try { this.draw(g, scale); } finally { this.member = keep; } }
      else g.restore();
      return;
    }
    if (d.type === 'bitmap') this.shown = { m, x: this.x, y: this.y, tick: clock.tick };
    if (d.type === 'bitmap' && !this.rotation && !this.skew) {
      // Som Director: hela skärmpixlar. Annars kantutjämnas kanterna och rutor som ligger kant i kant får glipor som blinkar.
      if (m.img!.ready && m.w > 0) {
        const T = g.getTransform(), [l, t, r, b] = this.box(), X0 = Math.round(T.a * l + T.e), Y0 = Math.round(T.d * t + T.f), X1 = Math.round(T.a * r + T.e), Y1 = Math.round(T.d * b + T.f);
        if (X1 > X0 && Y1 > Y0) {
          m.img!.lastUsed = clock.tick; g.setTransform(this.flipH ? -1 : 1, 0, 0, this.flipV ? -1 : 1, this.flipH ? X0 + X1 : 0, this.flipV ? Y0 + Y1 : 0);
          g.drawImage(m.img!.forInk(this.ink, this.bg instanceof Color ? this.bg : null, fg), X0, Y0, X1 - X0, Y1 - Y0);
        }
      }
      g.restore(); return;
    }
    g.translate(this.x, this.y); if (this.rotation) g.rotate(this.rotation * Math.PI / 180); if (this.skew) g.transform(1, 0, Math.tan(this.skew * Math.PI / 180), 1, 0, 0);
    if (this.flipH || this.flipV) g.scale(this.flipH ? -1 : 1, this.flipV ? -1 : 1);
    g.translate(-rx, -ry);
    switch (d.type) {
      case 'bitmap': if (m.img!.ready && m.w > 0) { m.img!.lastUsed = clock.tick; g.drawImage(m.img!.forInk(this.ink, this.bg instanceof Color ? this.bg : null, fg), 0, 0, w, h); } break;
      case 'flash': case 'vectorShape': {
        if (this.video) { if (this.video.readyState >= 2) g.drawImage(this.video, 0, 0, w, h); break; }
        if (m.extra.vertexlist !== undefined) { drawVector(g, m, w, h); break; }
        const f = m.swf(); if (!f || !f.ready) break;
        const sc = scale * w / (f.w || 1), key = `${this.flash.frame}|${[...this.flash.hidden].join()}|${[...this.flash.sub].join()}|${sc.toFixed(3)}|${f.animated ? clock.tick : 0}`;
        if (this.cache?.key !== key) { const c = newCanvas(Math.ceil(f.w * sc), Math.ceil(f.h * sc)), q = c.getContext('2d')!; q.scale(sc, sc); f.draw(q, this.flash, Math.floor((clock.tick - this.since) * f.fps / 24)); this.cache = { key, c }; }
        g.drawImage(this.cache.c, 0, 0, w, h); break;
      }
      case 'text': case 'field': g.scale(w / m.w, h / m.h); drawText(g, m.layout(), fg?.css); break;
      case 'shape': {
        g.fillStyle = g.strokeStyle = fg?.css ?? '#000'; g.lineWidth = this.lineSize || 1; const t = d.shape, sp = d.spec as string, fill = sp.slice(28, 30) !== '00', dir = sp.slice(32, 34);
        g.beginPath(); if (t === 4) { if (dir === '06') { g.moveTo(0, h); g.lineTo(w, 0); } else { g.moveTo(0, 0); g.lineTo(w, h); } g.stroke(); break; }
        if (t === 3) g.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, 7); else g.rect(0, 0, w, h); if (fill) g.fill(); else if (this.lineSize) g.stroke(); break;
      }
      case 'filmloop': {
        g.scale(w / m.w, h / m.h); g.translate(-d.x, -d.y); const fr = d.loop[(clock.tick - this.since) % d.loop.length] as number[][], al = g.globalAlpha;
        for (const [mb, x, y, fw, fh, ink, bl] of fr) { const q = m.cast!.members.get(mb); if (!q || bl <= 0) continue; const [qx, qy] = q.reg(); g.globalAlpha = al * bl / 100; g.globalCompositeOperation = compOf(ink); const k = fw / (q.w || 1), l = fh / (q.h || 1); if (q.img?.ready) { q.img.lastUsed = clock.tick; g.drawImage(q.img.forInk(ink, null), x - qx * k, y - qy * l, fw, fh); } else if (q.d.type === 'flash' && q.swf()?.ready) { g.save(); g.translate(x - qx * k, y - qy * l); g.scale(k, l); q.swf()!.draw(g, flashState(), Math.floor((clock.tick - this.since) / 2)); g.restore(); } }
        break;
      }
      case 'shockwave3d': (m.world() as any)?.draw?.(g, w, h, scale); break;
    }
    g.restore();
  }
}
function drawVector(g: CanvasRenderingContext2D, m: Member, w: number, h: number) {
  const vl = m.extra.vertexlist as LList; if (!(vl instanceof LList) || vl.a.length < 2) return;
  const v = vl.a.map(p => p.get(S('vertex')) as Pt).filter(Boolean), sc = m.extra.strokecolor, fc = m.extra.fillcolor; g.translate(w / 2, h / 2); g.beginPath(); v.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); if (num(m.extra.closed)) g.closePath();
  if (fc instanceof Color && num(m.extra.closed)) { g.fillStyle = fc.css; g.fill(); } g.strokeStyle = sc instanceof Color ? sc.css : '#fff'; g.lineWidth = num(m.extra.strokewidth ?? 1); g.stroke();
}

export const sprites: Sprite[] = Array.from({ length: 1001 }, (_, i) => new Sprite(i));
export function getSprite(v: Val): Sprite { if (v instanceof Sprite) return v; const s = sprites[toInt(v)]; if (!s) throw new LingoError('sprite finns inte: ' + str(v)); return s; }

/** Scenen. Det som ritas direkt i (the stage).image ligger kvar ovanpå tills nästa ruta ritar nytt. */
class StageImg extends Img {
  over = newCanvas(STAGE_W, STAGE_H); used = false; private at = -1;
  constructor() { super(STAGE_W, STAGE_H, 32); }
  private begin() { if (this.at !== clock.tick) { this.at = clock.tick; this.over.getContext('2d')!.clearRect(0, 0, STAGE_W, STAGE_H); } this.used = true; }
  clear() { this.used = false; this.at = -1; this.over.getContext('2d')!.clearRect(0, 0, STAGE_W, STAGE_H); }
  canvas(): HTMLCanvasElement { const c = newCanvas(STAGE_W, STAGE_H), g = c.getContext('2d', { willReadFrequently: true })!; paint(g, 1, true); return c; }
  source() { return this.canvas(); }
  forInk() { return this.canvas(); }
  pixels() { return this.canvas().getContext('2d')!.getImageData(0, 0, STAGE_W, STAGE_H); }
  call(n: string, a: Val[]): Val {
    if (n === 'copypixels') { this.begin(); copyPixels(this.over, a[0], a[1], a[2], a[3]); return 1; }
    if (n === 'fill') { this.begin(); const r = a[0] as Rc, c = a[1], g = this.over.getContext('2d')!; g.fillStyle = c instanceof Color ? c.css : '#000'; g.fillRect(r.l, r.t, r.r - r.l, r.b - r.t); return 1; }
    if (n === 'duplicate') { const i = new Img(STAGE_W, STAGE_H, 32); i.canvas().getContext('2d')!.drawImage(this.canvas(), 0, 0); return i; }
    return super.call(n, a);
  }
}
export const stageImg = { v: null as StageImg | null, get() { return this.v ??= new StageImg(); } };
export class Stage extends Native {
  readonly ilk = 'window';
  get(n: string): Val { switch (n) { case 'rect': case 'drawrect': case 'sourcerect': return rc(0, 0, STAGE_W, STAGE_H); case 'image': return stageImg.get(); case 'title': case 'name': return 'stage'; case 'visible': return 1; case 'bgcolor': return new Color(0, 0, 0); } return super.get(n); }
  set() { /* fönsteregenskaper saknar betydelse på webben */ }
}
export const stage = new Stage();

function order(): Sprite[] { const o: Sprite[] = []; for (const s of sprites) if (s.n > 0 && s.member.d.type !== 'empty') o.push(s); return o.sort((a, b) => a.locZ - b.locZ || a.n - b.n); }
export const visibleReady = () => order().every(s => s.n === CURSOR || !s.visible || s.x < -5000 || s.member.ready);
export const forceLoad = () => { for (const s of order()) if (!s.member.ready) s.member.preload(); };
function paint(g: CanvasRenderingContext2D, scale: number, noCursor: boolean) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.scale(scale, scale);
  for (const s of order()) { if (noCursor && s.n === CURSOR) continue; try { s.draw(g, scale); } catch (e) { console.error('Ritfel i sprite', s.n, s.member.str(), e); s.visible = 0; } }
  const st = stageImg.v; if (st?.used) g.drawImage(st.over, 0, 0);
}
export const screen = { g: null as CanvasRenderingContext2D | null, scale: 1, cursor: null as HTMLCanvasElement | null, cursorKey: '' };
export function render() { if (screen.g) paint(screen.g, screen.scale, true); }
/** Muspekaren ritas i en egen liten canvas som följer musen utan fördröjning. */
/** Har spelet visat sin egen pekare? Innan dess, och i scorefilmerna (startmenyn, eftertexterna), syns systemets pekare.
 *  Därefter bestämmer spelet, som också gömmer pekaren med flit, t.ex. under filmer. */
let ownCursor = false;
export function resetCursor() { ownCursor = false; document.body.classList.remove('egenpekare'); }
export function drawCursor() {
  const c = screen.cursor, s = sprites[CURSOR]; if (!c) return; const m = s.member;
  // Pekaren ritas inte i paint(), så den måste markeras som använd här. Annars frigörs bilden efter en minut och pekaren försvinner.
  if (m.img) { m.img.lastUsed = clock.tick; if (!m.ready) m.preload(); }
  const k = m.d.type === 'empty' || !m.ready ? '' : m.str() + m.version + screen.scale;
  if (k && !ownCursor) { ownCursor = true; document.body.classList.add('egenpekare'); }
  if (k === screen.cursorKey) return; screen.cursorKey = k; if (!k) { c.style.display = 'none'; return; }
  const [rx, ry] = m.reg(); c.width = Math.ceil(m.w * screen.scale); c.height = Math.ceil(m.h * screen.scale); const g = c.getContext('2d')!; g.scale(screen.scale, screen.scale); if (m.img) g.drawImage(m.img.forInk(m.img.useAlpha ? 0 : 36, null), 0, 0); c.style.display = 'block'; c.dataset.rx = String(rx); c.dataset.ry = String(ry);
}
void pending;
