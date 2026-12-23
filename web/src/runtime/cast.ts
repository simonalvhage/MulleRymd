/** Cast-bibliotek och medlemmar. */
import { Swf } from './swf';
import { Img, newCanvas } from './image';
import { LL, LList, LingoError, Native, PList, S, ScriptDef, Sym, Val, isNum, num, pt, rc, str, toInt } from './values';
import { TLine, TextInfo, defaultStyle, drawText, layout, textHeight, charPos } from './text';
import { Color } from './values';

export const BASE = 'assets/';
export interface MData { num: number; name: string; type: string; [k: string]: any }
export const TYPE_SYM: Record<string, string> = { bitmap: 'bitmap', flash: 'flash', vectorShape: 'vectorShape', text: 'text', field: 'field', script: 'script', sound: 'sound', filmloop: 'filmLoop', shape: 'shape', palette: 'palette', shockwave3d: 'shockwave3d', font: 'font', transition: 'transition', havok: 'havok' };
export const swfs = new Map<string, Swf | 'loading'>();
export const videos = new Map<string, HTMLVideoElement>();
/** Kopplas in av three-modulen. */
export const ext3d = { make: null as null | ((m: Member) => Native) };

export class Member extends Native {
  readonly ilk = 'member'; img: Img | null = null; version = 0; private lines: TLine[] | null = null; extra: Record<string, Val> = {}; dirty = false; private w3d: Native | null = null;
  constructor(public d: MData, public cast: CastFile | null) { super(); if (d.type === 'shockwave3d') { d.w ??= 320; d.h ??= 240; } if (d.src && d.type === 'bitmap') this.img = new Img(d.w, d.h, d.depth, !!d.alpha, `${BASE}gfx/${d.src}`); else if (d.type === 'bitmap') this.img = new Img(d.w || 0, d.h || 0, d.depth || 32); }
  get type() { return this.d.type; } get isText() { return this.d.type === 'text' || this.d.type === 'field'; }
  get number(): number { if (!this.cast) return this.d.num; const i = castLibs.findIndex(c => c.file === this.cast); return i < 0 ? -1 : i === 0 ? this.d.num : (i + 1) * 65536 + this.d.num; }
  get w(): number { if (this.img) return this.img.w; return this.d.w ?? (this.d.box ? this.d.box[1] - this.d.box[0] : 0); }
  get h(): number { if (this.img) return this.img.h; if (this.isText) return this.d.type === 'text' ? Math.max(textHeight(this.layout()), 1) : Math.max(this.d.h ?? 0, textHeight(this.layout())); return this.d.h ?? (this.d.box ? this.d.box[3] - this.d.box[2] : 0); }
  reg(): [number, number] { if (this.extra.reg) return [this.extra.reg.x, this.extra.reg.y]; if (this.d.type === 'bitmap') return [this.d.regX ?? 0, this.d.regY ?? 0]; if (this.d.type === 'flash' || this.d.type === 'filmloop' || this.d.type === 'vectorShape' || this.d.type === 'shockwave3d') return [Math.trunc(this.w / 2), Math.trunc(this.h / 2)]; return [0, 0]; }
  info(): TextInfo { return { text: this.d.text ?? '', w: this.d.w || 480, styles: this.d.styles ??= [defaultStyle()], runs: this.d.runs ?? [], align: this.d.align ?? 'left', wrap: this.extra.wordwrap !== 0 }; }
  layout(): TLine[] { return this.lines ??= layout(this.info()); }
  touch() { this.lines = null; this.version++; this.dirty = true; if (this.cast) this.cast.changed.add(this); }
  swf(): Swf | null {
    const s = this.d.src as string; if (!s) return null; const c = swfs.get(s); if (c instanceof Swf) return c; if (c) return null;
    const x = new XMLHttpRequest(); x.open('GET', BASE + 'swf/' + s, false); x.overrideMimeType('text/plain; charset=x-user-defined'); x.send(); const t = x.responseText, b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i);
    const f = new Swf(b); swfs.set(s, f); return f;
  }
  /** Fler steg behövs innan medlemmen kan ritas. */
  get ready(): boolean { if (this.d.type === 'bitmap') return !this.img || this.img.ready; if (this.d.type === 'flash' && this.d.src) return this.swf()!.ready; if (this.d.type === 'filmloop') return this.loopMembers().every(m => m.ready); return true; }
  loopMembers(): Member[] { return this.extra.loopm ??= [...new Set((this.d.loop as number[][][]).flat().map(r => r[0]))].map(n => this.cast!.members.get(n)).filter((m): m is Member => !!m); }
  preload() { if (this.d.type === 'bitmap') this.img?.load(); else if (this.d.type === 'flash') this.swf(); else if (this.d.type === 'filmloop') this.loopMembers().forEach(m => m.preload()); }
  image(): Img {
    if (this.img) return this.img;
    if (this.isText) { const c = new Img(this.w, this.h, 32, true); drawText(c.canvas().getContext('2d')!, this.layout()); return c; }
    if (this.d.type === 'flash' && this.d.src) { const c = new Img(this.w, this.h, 32, true), f = this.swf()!; c.canvas().getContext('2d')!.drawImage(f.raster({ frame: 1, hidden: new Set(), sub: new Map(), target: '' }), 0, 0); return c; }
    { const i = new Img(0, 0, 32); i.nil = true; return i; }
  }
  setText(s: string) { this.d.text = s; const st = this.d.runs?.[0]?.[1] ?? 0; this.d.runs = [[0, st]]; this.touch(); }
  private style() { const st = (this.d.styles ??= [defaultStyle()]); return st[this.d.runs?.[0]?.[1] ?? 0] ?? st[0]; }
  world(): Native | null { return this.w3d ??= (this.d.type === 'shockwave3d' || this.d.type === 'havok') && ext3d.make ? ext3d.make(this) : null; }

  get(n: string): Val {
    const w3 = this.world(); if (w3 && !['name', 'number', 'type', 'castlibnum', 'membernum'].includes(n)) return w3.get(n);
    switch (n) {
      case 'number': return this.number; case 'membernum': return this.d.num; case 'castlibnum': return Math.max(0, castLibs.findIndex(c => c.file === this.cast) + 1);
      case 'name': return this.d.name; case 'type': return S(TYPE_SYM[this.d.type] ?? this.d.type);
      case 'text': return this.isText ? this.d.text ?? '' : ''; case 'width': return this.w; case 'height': return this.h; case 'rect': return rc(0, 0, this.w, this.h);
      case 'regpoint': { const [x, y] = this.reg(); return pt(x, y); }
      case 'image': return this.image(); case 'usealpha': return this.img?.useAlpha ? 1 : 0; case 'depth': return this.img?.depth ?? 32; case 'picture': return this.image();
      case 'loaded': return 1; case 'size': return 1000; case 'filename': return this.extra.filename ?? ''; case 'scale': return this.extra.scale ?? 100;
      case 'framecount': return this.d.video ? Math.max(1, Math.round((videos.get(this.d.video)?.duration || 1e4) * 24)) : this.d.src && this.d.type === 'flash' ? this.swf()!.frameCount : this.d.loop?.length ?? 1;
      case 'color': case 'forecolor': return this.isText ? Color.hex(this.style().color) : this.extra[n]; case 'fontsize': return Math.round(this.style().size); case 'font': return this.style().font;
      case 'media': return this; case 'scripttext': return ''; case 'line': case 'word': case 'char': case 'item': return new TextChunks(this, n);
    }
    if (n in this.extra) return this.extra[n];
    if (['duration', 'samplerate', 'channelcount', 'samplesize', 'loop', 'preload', 'editable', 'boxtype', 'antialias', 'scripttype', 'centerregpoint', 'creationdate', 'comments', 'linked', 'vertexlist', 'fillmode', 'closed', 'strokecolor', 'strokewidth', 'fillcolor', 'wordwrap', 'alignment', 'bgcolor'].includes(n)) return n === 'vertexlist' ? LL([]) : 0;
    return super.get(n);
  }
  set(n: string, v: Val) {
    const w3 = this.world(); if (w3 && n !== 'name') { w3.set(n, v); return; }
    switch (n) {
      case 'text': this.setText(str(v)); return;
      case 'name': this.d.name = str(v); this.cast?.reindex(); this.touch(); return;
      case 'image': case 'picture': case 'media': { const i = v instanceof Member ? v.img ?? v.image() : v as Img; if (!(i instanceof Img)) throw new LingoError('member.image: ingen bild'); const keep = this.img && this.d.w > 0; this.img = i.copy(); this.img.version = 1; if (!keep || this.d.w !== i.w || this.d.h !== i.h) { this.d.regX = i.w >> 1; this.d.regY = i.h >> 1; } this.d.w = i.w; this.d.h = i.h; this.d.type = 'bitmap'; this.touch(); return; }
      case 'regpoint': this.extra.reg = v.duplicate(); return;
      case 'width': this.d.w = toInt(v); this.touch(); return; case 'height': this.d.h = toInt(v); this.touch(); return;
      case 'rect': this.d.w = toInt(v.a[2]) - toInt(v.a[0]); this.d.h = toInt(v.a[3]) - toInt(v.a[1]); this.touch(); return;
      case 'color': case 'forecolor': if (this.isText && v instanceof Color) { const c = '#' + [v.r, v.g, v.b].map(x => x.toString(16).padStart(2, '0')).join(''); this.d.styles = [{ ...this.style(), color: c }]; this.d.runs = [[0, 0]]; this.touch(); } else this.extra[n] = v; return;
      case 'fontsize': { const o = this.style(), z = toInt(v), k = z / o.size; this.d.styles = [{ ...o, size: z, asc: Math.round(o.asc * k), desc: Math.round(o.desc * k) }]; this.d.runs = [[0, 0]]; this.touch(); return; }
      case 'font': this.d.styles = [{ ...this.style(), font: str(v) }]; this.d.runs = [[0, 0]]; this.touch(); return;
      case 'alignment': this.d.align = str(v).toLowerCase(); this.touch(); return; case 'usealpha': if (this.img) this.img.set('usealpha', v); return;
    }
    this.extra[n] = v; this.version++; if (n === 'wordwrap') this.lines = null;
  }
  call(n: string, a: Val[]): Val {
    switch (n) {
      case 'erase': this.cast?.members.delete(this.d.num); this.cast?.reindex(); if (this.cast) { this.cast.changed.delete(this); this.cast.erased.add(this.d.num); } this.d = { num: this.d.num, name: '', type: 'empty' }; this.img = null; return;
      case 'delete': this.setText(''); return; case 'duplicate': return this;
      case 'locvtolinepos': { const y = num(a[0]), l = this.layout(); for (let i = 0; i < l.length; i++) if (y < l[i].y + l[i].h) return i + 1; return l.length; }
      case 'linepostolocv': { const l = this.layout(); return l[toInt(a[0]) - 1]?.y ?? 0; }
      case 'charpostoloc': { const [x, y] = charPos(this.layout(), toInt(a[0])); return pt(Math.round(x), Math.round(y)); }
      case 'loctocharpos': { const p = a[0], l = this.layout().find(q => num(p.a[1]) < q.y + q.h); return l ? l.start + 1 : this.d.text.length; }
      case 'preload': this.preload(); return; case 'count': return (this.get(str(a[0]).toLowerCase()) as Native).get('count'); case 'stop': case 'play': case 'rewind': return;
    }
    const w3 = this.world(); if (w3) return w3.call(n, a);
    return super.call(n, a);
  }
  str() { const i = castLibs.findIndex(c => c.file === this.cast) + 1; return `(member ${this.d.num} of castLib ${Math.max(0, i)})`; }
  equals(o: Val) { return this === o || (o instanceof Member && this.d.type === 'empty' && o.d.type === 'empty' && this.d.num === o.d.num); }
}
class TextChunks extends Native { readonly ilk = 'list'; constructor(private m: Member, private k: string) { super(); } get(n: string): Val { if (n === 'count') { const t = this.m.d.text ?? ''; return this.k === 'char' ? t.length : t === '' ? 0 : this.k === 'line' ? t.split(/\r\n|\r|\n/).length : this.k === 'item' ? t.split(',').length : t.trim().split(/\s+/).length; } return super.get(n); } }

export const missing = (n = -1) => new Member({ num: n, name: '', type: 'empty' }, null);
export const noMember = missing(0), notFound = missing(-1);

/** Innehållet i en .cxt/.dxr. Delas mellan alla filmer, precis som en länkad extern cast. */
export class CastFile {
  members = new Map<number, Member>(); private names = new Map<string, Member>(); scripts = new Map<number, ScriptDef>(); movieScripts: ScriptDef[] = []; changed = new Set<Member>(); erased = new Set<number>(); max = 0;
  constructor(readonly key: string, data: MData[], defs: ScriptDef[]) {
    for (const d of data) this.members.set(d.num, new Member(d, this));
    for (const s of defs) { this.scripts.set(s.num, s); if (s.t === 'movie') this.movieScripts.push(s); this.members.set(s.num, new Member({ num: s.num, name: s.name, type: 'script' }, this)); }
    this.reindex();
  }
  reindex() { this.names.clear(); this.max = 0; for (const n of [...this.members.keys()].sort((a, b) => a - b)) { const m = this.members.get(n)!, k = m.d.name.toLowerCase(); this.max = Math.max(this.max, n); if (k && !this.names.has(k)) this.names.set(k, m); } }
  find(name: string) { return this.names.get(name.toLowerCase()); }
  /** Första skriptet med namnet (medlemmar av annan typ kan heta samma sak). */
  script(name: string): ScriptDef | undefined { const k = name.toLowerCase(); let b: ScriptDef | undefined; for (const s of this.scripts.values()) if (s.t !== 'movie' && s.name.toLowerCase() === k && (!b || s.num < b.num)) b = s; return b; }
  add(type: string, num: number): Member { const m = new Member({ num, name: '', type, w: type === 'bitmap' ? 0 : 480, h: 0, text: '' }, this); this.members.set(num, m); this.erased.delete(num); this.reindex(); m.touch(); return m; }
}
export const castFiles = new Map<string, CastFile>();
export const castHooks = { open: (_file: string): CastFile | null => null, save: (_f: CastFile): void => {}, changed: (): void => {} };

export class CastLib extends Native {
  readonly ilk = 'castLib'; constructor(public name: string, public path: string, public file: CastFile) { super(); }
  get(n: string): Val { switch (n) { case 'name': return this.name; case 'filename': return this.path; case 'number': return castLibs.indexOf(this) + 1; case 'member': return this; case 'preloadmode': return 0; } return super.get(n); }
  set(n: string, v: Val) {
    if (n === 'filename') { const f = castHooks.open(str(v)); if (f) { this.file = f; this.path = str(v); castHooks.changed(); } else console.warn('Cast saknas:', str(v)); return; }
    if (n === 'name') { this.name = str(v); return; } super.set(n, v);
  }
  index(i: Val) { return findMember(i, this); }
  call(n: string, a: Val[]) { if (n === 'save') { castHooks.save(this.file); return 1; } return super.call(n, a); }
  str() { return `(castLib ${castLibs.indexOf(this) + 1})`; }
}
export const castLibs: CastLib[] = [];
export function getCast(v: Val): CastLib { if (v instanceof CastLib) return v; const c = isNum(v) ? castLibs[toInt(v) - 1] : castLibs.find(x => x.name.toLowerCase() === str(v).toLowerCase()); if (!c) throw new LingoError('castLib finns inte: ' + str(v, true)); return c; }
export function findMember(w: Val, cast?: Val): Member {
  if (w instanceof Member) return w;
  if (isNum(w)) {
    let n = toInt(w), c: CastLib | undefined;
    if (cast !== undefined) c = getCast(cast); else { c = castLibs[n >= 65536 ? (n >> 16) - 1 : 0]; n &= 65535; }
    if (toInt(w) <= 0) return toInt(w) === 0 ? noMember : notFound;
    return c?.file.members.get(n) ?? new Member({ num: n, name: '', type: 'empty' }, c?.file ?? null);
  }
  const s = str(w);
  if (cast !== undefined) return getCast(cast).file.find(s) ?? notFound;
  for (const c of castLibs) { const m = c.file.find(s); if (m) return m; } return notFound;
}
void LList; void PList; void Sym; void newCanvas;
