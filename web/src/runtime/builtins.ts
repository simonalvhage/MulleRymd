/** Inbyggda Lingo-funktioner, "the"-egenskaper och xtras. */
import { Gen, Symbols } from '../lingo/codegen';
import { parseValue } from '../lingo/parser';
import * as ops from './ops';
import { G, T, callOn, gp, inside, mc } from './ops';
import { CastLib, Member, castLibs, findMember, getCast } from './cast';
import { Img, inkNum } from './image';
import { Bass, audio, openChannel } from './sound';
import { STAGE_H, STAGE_W, getSprite, render, stage } from './sprite';
import { Vec } from './vec';
import { speed } from './speed';
import { readVst } from './vst';
import { Color, F, Fixed, Inst, LL, LList, LingoError, Native, PL, PList, Pt, Rc, S, ScriptDef, ScriptRef, Sym, Val, floatPrecision, ilk, isFloat, isInt, isNum, num, pt, rc, setFloatPrecision, str, toInt } from './values';

export const DIR = 'C:\\Mulle\\', MOVIES = DIR + 'Movies\\';
export const input = { x: 400, y: 300, down: false, rdown: false, key: '', code: 0, keys: new Set<number>(), shift: false, ctrl: false, alt: false, meta: false, passed: null as null | boolean };
export const files = { vst: new Map<string, ArrayBuffer>(), text: new Map<string, string>() };
export const env = { movie: 'Login', go: (_m: string, _f: Val): void => {}, frame: (): number => 1, goFrame: (_v: Val): boolean => false, log: false, tempo: 24, t0: performance.now(), openURL: (_u: string): void => {}, quit: (): void => {}, soundUrl: (_m: Member): string | null => null };
export const log: string[] = [];
export const say = (...a: Val[]) => { const s = a.map(x => str(x, a.length > 1)).join(' '); log.push(s); if (log.length > 600) log.splice(0, 200); if (env.log) console.debug('[put]', s); };
export const seen3d: { services: null | (() => Native) } = { services: null };

// --- skriptuppslag ---
const refs = new Map<ScriptDef, ScriptRef>(), movieInst = new Map<ScriptDef, Inst>(); let movieIdx: Map<string, ScriptDef> | null = null;
export const invalidate = () => { movieIdx = null; };
/** Handlers som ersätts av TypeScript. */
export const overrides: Record<string, (a: Val[]) => Val> = { pott: a => say(...a) };
export function movieHandler(n: string): ScriptDef | undefined { if (!movieIdx) { movieIdx = new Map(); for (const c of castLibs) for (const s of c.file.movieScripts) for (const h of Object.keys(s.h)) if (!movieIdx.has(h)) movieIdx.set(h, s); } return movieIdx.get(n); }
export function callMovie(n: string, a: Val[] = []): Val { const s = movieHandler(n); if (!s) return; let i = movieInst.get(s); if (!i) movieInst.set(s, i = new Inst(s)); return s.h[n].apply(i, a); }
export function scriptRef(v: Val): ScriptRef {
  let d: ScriptDef | undefined; const m = v instanceof Member ? v : isNum(v) ? findMember(v) : null;
  if (m) d = m.cast?.scripts.get(m.d.num); else { const s = str(v); for (const c of castLibs) if ((d = c.file.script(s))) break; }
  if (!d) throw new LingoError('Skriptet finns inte: ' + str(v)); let r = refs.get(d); if (!r) refs.set(d, r = new ScriptRef(d)); return r;
}
ops.hooks.create = (r, a) => { const i = new Inst(r.s); if (!a) return i; return r.s.h.new ? r.s.h.new.call(i, i, ...a) : i; };

// --- value() ---
const compiled = new Map<string, ((r: Val, scope?: () => Record<string, Val>) => Val) | null>();
export function lingoValue(s: string, scope?: () => Record<string, Val>): Val {
  let f = compiled.get(s);
  if (f === undefined) {
    try {
      const sy = new Symbols(), g = new Gen({ props: [], globals: [], handlers: [] }, sy), js = g.e(parseValue(s)), loc = [...new Set(js.match(/(?<![\w$."])_[a-z0-9_$]+/g) ?? [])];
      f = new Function('R', 'scope', `const {S,F,LL,PL,add,sub,mul,div,mod,cat,cats,eq,ne,lt,gt,le,ge,and,or,not,neg,gp,gi,gr,mc,fn,ck,the,numof,contains,starts}=R;${sy.decl()}${loc.length ? 'const {' + loc.join() + '}=scope?scope():{};' : ''}return ${js};`) as (r: Val, scope?: () => Record<string, Val>) => Val;
    } catch (e) { f = null; if (env.log) console.debug('value() misslyckades', s.slice(0, 120), e); }
    if (compiled.size > 5000) compiled.clear(); compiled.set(s, f);
  }
  if (!f) return undefined; try { return f(R, scope); } catch (e) { say('value: ' + (e as Error).message); return undefined; }
}
ops.hooks.value = v => lingoValue(v);

// --- xtras ---
class FileXtra extends Native {
  readonly ilk = 'instance';
  call(n: string, a: Val[]): Val {
    const nm = () => str(a[0]).split('\\').pop()!.toLowerCase();
    switch (n) { case 'new': return this; case 'fx_foldertolist': case 'fx_volumestolist': return LL([]); case 'fx_fileexists': return files.vst.has(nm()) || audio.files.has(nm()) || files.text.has(nm()) ? 1 : 0; case 'fx_filegetmoddate': return ''; case 'fx_errornumber': return 0; case 'fx_errorstring': case 'fx_getversion': case 'fx_filesaveasdialog': case 'fx_fileopendialog': return ''; }
    if (n.startsWith('fx_')) return 1; return super.call(n, a);
  }
}
class FileIO extends Native {
  readonly ilk = 'instance'; private f = ''; private st = 0; private p = 0;
  call(n: string, a: Val[]): Val {
    switch (n) {
      case 'new': return new FileIO(); case 'openfile': this.f = str(a[0]).split('\\').pop()!.toLowerCase(); this.p = 0; this.st = files.text.has(this.f) || toInt(a[1]) === 2 ? 0 : -37; if (this.st === 0 && !files.text.has(this.f)) files.text.set(this.f, ''); return this.st;
      case 'createfile': files.text.set(str(a[0]).split('\\').pop()!.toLowerCase(), ''); this.st = 0; return 0; case 'closefile': return 0; case 'status': return this.st; case 'error': return 'OK'; case 'delete': files.text.delete(this.f); return 0;
      case 'readfile': return (files.text.get(this.f) ?? '').slice(this.p); case 'getlength': return (files.text.get(this.f) ?? '').length; case 'setposition': this.p = toInt(a[0]); return 0;
      case 'readline': { const t = files.text.get(this.f) ?? '', m = /[^\r\n]*(\r\n|\r|\n)?/.exec(t.slice(this.p)); this.p += m![0].length; return m![0]; }
      case 'writestring': { const t = files.text.get(this.f) ?? '', s = str(a[0]).slice(0, 2e5); files.text.set(this.f, (t.slice(0, this.p) + s).slice(-2e5)); this.p += s.length; return 0; }
    }
    return super.call(n, a);
  }
}
class VList extends Native {
  readonly ilk = 'instance'; private f = '';
  call(n: string, a: Val[]): Val {
    if (n === 'new') { const v = new VList(); v.f = str(a[0]).split('\\').pop()!.toLowerCase(); return v; }
    if (n === 'read') { const b = files.vst.get(this.f); if (!b) { say('vList saknas: ' + this.f); return 0; } return readVst(b); }
    if (n === 'write') return 0; return super.call(n, a);
  }
}
class Dummy extends Native { readonly ilk = 'instance'; constructor(readonly name: string) { super(); } get(n: string): Val { return n === 'name' ? this.name : 0; } set() { /* ignoreras */ } call(n: string): Val { return n === 'new' ? this : 0; } }
class XtraRef extends Native { readonly ilk = 'xtra'; constructor(readonly name: string, readonly make: () => Native) { super(); } get(n: string): Val { if (n === 'name') return this.name; return super.get(n); } call(n: string, a: Val[]): Val { const o = this.make(); return n === 'new' ? o.call('new', a) : o.call(n, a); } }
const xtras = [new XtraRef('BASS', () => new Bass()), new XtraRef('vList', () => new VList()), new XtraRef('FileXtra4', () => new FileXtra()), new XtraRef('FileIO', () => new FileIO()), new XtraRef('MUI', () => new Dummy('MUI')), new XtraRef('Amplitude', () => new Dummy('Amplitude'))];

/** sound(n): Directors egna ljudkanaler, används av minispelen. */
class SoundChan extends Native {
  readonly ilk = 'instance'; private ch: ReturnType<typeof openChannel> | null = null; vol = 255;
  play(m: Val) { this.stop(); if (m instanceof PList) m = m.get(S('member')); if (!(m instanceof Member)) return; const u = env.soundUrl(m); if (!u) return; this.ch = openChannel(u, u); this.ch.c.setVol(this.vol / 2.55); this.ch.c.play(!!num(m.extra.loop ?? 0)); }
  stop() { this.ch?.c.free(); this.ch = null; } get busy() { const s = this.ch?.c.state; return s === 'playing' || s === 'loading' ? 1 : 0; }
  get(n: string): Val { if (n === 'volume') return this.vol; if (n === 'status') return this.busy ? 3 : 0; if (n === 'pan' || n === 'elapsedtime') return 0; return super.get(n); }
  set(n: string, v: Val) { if (n === 'volume') { this.vol = num(v); this.ch?.c.setVol(this.vol / 2.55); } }
  call(n: string, a: Val[]): Val { switch (n) { case 'play': case 'queue': this.play(a[0]); return; case 'stop': this.stop(); return; case 'isbusy': return this.busy; case 'getplaylist': return LL([]); case 'setplaylist': case 'fadein': case 'fadeout': case 'rewind': case 'breakloop': case 'pause': return; } return super.call(n, a); }
}
const soundChans = new Map<number, SoundChan>();
export const stopChans = () => { for (const c of soundChans.values()) c.stop(); };

const DAY = 864e5;
class DateV extends Native {
  readonly ilk = 'date'; seconds = 0; constructor(public t: number) { super(); }
  get(n: string): Val { const d = new Date(this.t); switch (n) { case 'year': return d.getUTCFullYear(); case 'month': return d.getUTCMonth() + 1; case 'day': return d.getUTCDate(); case 'seconds': return this.seconds; } return super.get(n); }
  set(n: string, v: Val) { if (n === 'seconds') this.seconds = num(v); else super.set(n, v); }
  arith(op: string, a: Val, b: Val): Val { if (a instanceof DateV && b instanceof DateV) return Math.round((a.t - b.t) / DAY); const d = a instanceof DateV ? a : b as DateV, k = num(a instanceof DateV ? b : a) * DAY; const r = new DateV(op === '-' ? d.t - k : d.t + k); r.seconds = d.seconds; return r; }
  str() { return `date( ${this.get('year')}, ${this.get('month')}, ${this.get('day')} )`; }
}
const today = () => { const d = new Date(), v = new DateV(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); v.seconds = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); return v; };

const flat = (a: Val[]) => (a.length === 1 && (a[0] instanceof LList || a[0] instanceof Fixed) ? a[0].a : a.length === 1 && a[0] instanceof PList ? a[0].v : a);
const ext = (a: Val[], s: number): Val => { const l = flat(a); if (!l.length) return 0; let m = l[0]; for (const x of l) if (T(s > 0 ? ops.gt(x, m) : ops.lt(x, m))) m = x; return m; };
const KEYNAME: Record<string, number> = {}; 'a0 s1 d2 f3 h4 g5 z6 x7 c8 v9 b11 q12 w13 e14 r15 y16 t17 o31 u32 i34 p35 l37 j38 k40 n45 m46'.split(' ').forEach(x => { KEYNAME[x[0]] = +x.slice(1); }); KEYNAME[' '] = 49; KEYNAME['\r'] = 36; KEYNAME['\t'] = 48;

/** cp1252 128–159, så att numToChar(147) blir “ precis som i speldatan. */
const CP = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 32 }, (_, i) => i + 128));
type Fn = (a: Val[], self: Val) => Val;
export const B: Record<string, Fn> = {
  // typer
  objectp: a => (a[0] !== undefined && (a[0] instanceof Inst || a[0] instanceof Native || a[0] instanceof LList || a[0] instanceof PList || a[0] instanceof Fixed) ? 1 : 0),
  listp: a => (a[0] instanceof LList || a[0] instanceof PList || a[0] instanceof Fixed ? 1 : 0), voidp: a => (a[0] === undefined ? 1 : 0), stringp: a => (typeof a[0] === 'string' ? 1 : 0), integerp: a => (isInt(a[0]) ? 1 : 0), floatp: a => (isFloat(a[0]) ? 1 : 0), symbolp: a => (a[0] instanceof Sym ? 1 : 0),
  ilk: a => { if (a.length < 2) return S(ilk(a[0])); const k = (a[1] as Sym).key, i = ilk(a[0]).toLowerCase(); return i === k || (k === 'list' && ['proplist', 'point', 'rect'].includes(i)) || (k === 'number' && (i === 'integer' || i === 'float')) || (k === 'object' && a[0] instanceof Inst) ? 1 : 0; },
  string: a => str(a[0]), symbol: a => (a[0] instanceof Sym ? a[0] : S(str(a[0]))), value: a => (typeof a[0] === 'string' ? lingoValue(a[0], a[1]) : a[0]),
  integer: a => { const x = a[0]; if (typeof x === 'string') { const m = /^\s*[-+]?\d+(\.\d+)?\s*$/.exec(x); return m ? toInt(parseFloat(x)) : undefined; } return x === undefined ? undefined : x instanceof Sym ? 0 : toInt(x); },
  float: a => { const x = a[0]; if (typeof x === 'string') { const v = Number(x.trim()); return x.trim() === '' || Number.isNaN(v) ? x : F(v); } return x === undefined ? undefined : F(num(x)); },
  list: a => LL([...a]), point: a => pt(a[0], a[1]), rect: a => (a.length === 2 ? rc(a[0].a[0], a[0].a[1], a[1].a[0], a[1].a[1]) : a.length === 1 ? rc(a[0].a[0], a[0].a[1], a[0].a[2], a[0].a[3]) : rc(a[0], a[1], a[2], a[3])),
  rgb: a => (typeof a[0] === 'string' ? Color.hex(a[0]) : new Color(toInt(a[0]), toInt(a[1]), toInt(a[2]))), color: a => (a[0] instanceof Sym ? new Color(toInt(a[1]), toInt(a[2]), toInt(a[3])) : new Color(toInt(a[0]), toInt(a[1]), toInt(a[2]))), vector: a => new Vec(num(a[0]), num(a[1]), num(a[2])),
  paletteindex: a => { const v = 255 - toInt(a[0]); return new Color(v, v, v); },
  // matte
  abs: a => (isInt(a[0]) ? Math.abs(a[0]) : F(Math.abs(num(a[0])))), max: a => ext(a, 1), min: a => ext(a, -1), sqrt: a => F(Math.sqrt(Math.abs(num(a[0])))), power: a => F(Math.pow(num(a[0]), num(a[1]))), sin: a => F(Math.sin(num(a[0]))), cos: a => F(Math.cos(num(a[0]))), tan: a => F(Math.tan(num(a[0]))), atan: a => F(a.length > 1 ? Math.atan2(num(a[0]), num(a[1])) : Math.atan(num(a[0]))), exp: a => F(Math.exp(num(a[0]))), log: a => F(Math.log(num(a[0]))), pi: () => Math.PI,
  random: a => { if (a.length > 1) { const l = toInt(a[0]), h = toInt(a[1]); return l + Math.floor(Math.random() * (Math.max(h - l, 0) + 1)); } return 1 + Math.floor(Math.random() * Math.max(1, toInt(a[0]))); },
  bitand: a => toInt(a[0]) & toInt(a[1]), bitor: a => toInt(a[0]) | toInt(a[1]), bitxor: a => toInt(a[0]) ^ toInt(a[1]), bitnot: a => ~toInt(a[0]),
  inside: a => inside(a[0], a[1]), intersect: a => mc(a[0], 'intersect', [a[1]]), union: a => mc(a[0], 'union', [a[1]]), inflate: a => mc(a[0], 'inflate', [a[1], a[2]]),
  map: a => { const [t, s, d] = a, f = (p: Val, i: number) => { const sl = num(s.a[i]), sw = num(s.a[i + 2]) - sl, dl = num(d.a[i]), dw = num(d.a[i + 2]) - dl; return Math.round(dl + (num(p) - sl) * dw / (sw || 1)); }; return t instanceof Pt ? pt(f(t.a[0], 0), f(t.a[1], 1)) : rc(f(t.a[0], 0), f(t.a[1], 1), f(t.a[2], 0), f(t.a[3], 1)); },
  // strängar
  offset: a => { if (a[0] instanceof Rc) return mc(a[0], 'offset', [a[1], a[2]]); const n = str(a[0]).toLowerCase(); return n === '' ? 0 : str(a[1]).toLowerCase().indexOf(n) + 1; }, length: a => str(a[0]).length, chartonum: a => { const s = str(a[0]), c = s ? s.charCodeAt(0) : 0, i = CP.indexOf(s[0]); return c > 159 && i >= 0 ? i + 128 : c; }, numtochar: a => { const c = toInt(a[0]); return c > 127 && c < 160 ? CP[c - 128] : String.fromCharCode(c); }, chars: a => str(a[0]).slice(toInt(a[1]) - 1, toInt(a[2])),
  // medlemmar, sprites, skript
  member: a => findMember(a[0], a[1]), field: a => findMember(a[0], a[1]), castlib: a => getCast(a[0]), sprite: a => getSprite(a[0]), script: a => scriptRef(a.length > 1 ? findMember(a[0], a[1]) : a[0]), image: a => { const i = Img.blank(toInt(a[0]), toInt(a[1]), toInt(a[2] ?? 32)); if (isNum(a[3]) && toInt(a[3]) > 0 && toInt(a[2]) >= 24) i.useAlpha = true; return i; },
  new: a => { const x = a[0]; if (!(x instanceof Sym)) return mc(x, 'new', a.slice(1)); const t = x.key, w = a[1], file = w instanceof CastLib ? w.file : w instanceof Member && w.cast ? w.cast : castLibs[0].file; let n = w instanceof Member ? w.d.num : 1; if (!(w instanceof Member)) while (file.members.has(n)) n++; return file.add(t, n); },
  preloadmember: a => { for (const x of a) findMember(x).preload(); }, unloadmember: () => undefined, preload: () => undefined, updatestage: () => { render(); }, clearglobals: () => undefined,
  call: (a) => { const h = a[0] instanceof Sym ? a[0].key : str(a[0]).toLowerCase(), t = a[1], r = a.slice(2); let v: Val; const one = (o: Val) => { if (o instanceof Inst) { if (o.owner(h)) v = callOn(o, h, r); } else if (o instanceof Native) v = o.call(h, r); }; if (t instanceof LList) for (const o of [...t.a]) one(o); else if (t instanceof PList) for (const o of [...t.v]) one(o); else if (t instanceof Inst || t instanceof Native) one(t); else if (t === undefined && a.length < 2) v = callMovie(h, r); return v; },
  // system
  nothing: () => undefined, beep: () => undefined, cursor: () => undefined, abort: () => { throw new Abort(); }, halt: () => env.quit(), quit: () => env.quit(), restart: () => undefined, alert: a => { say('ALERT: ' + str(a[0])); console.warn('[alert]', str(a[0])); }, pass: () => { input.passed = true; }, dontpassevent: () => { input.passed = false; }, stopevent: () => { input.passed = false; },
  go: a => { if (a.length === 1 && env.goFrame(a[0])) return; if (a.length > 1 || typeof a[0] === 'string') env.go(str(a.length > 1 ? a[1] : a[0]), a.length > 1 ? a[0] : 1); }, play: a => { if (a.length > 1) env.go(str(a[1]), a[0]); },
  xtra: a => { const x = isNum(a[0]) ? xtras[toInt(a[0]) - 1] : xtras.find(q => q.name.toLowerCase() === str(a[0]).toLowerCase()); if (!x) { say('Xtra saknas: ' + str(a[0])); return new XtraRef(str(a[0]), () => new Dummy(str(a[0]))); } return x; },
  getnthfilenameinfolder: a => (str(a[0]).toLowerCase().includes('\\sound') ? soundNames[toInt(a[1]) - 1] ?? '' : ''), sound: a => { const n = toInt(a[0]); let c = soundChans.get(n); if (!c) soundChans.set(n, c = new SoundChan()); return c; }, soundbusy: a => (B.sound([a[0]], 0) as SoundChan).busy, puppetsound: a => { const m = a.length > 1 ? a[1] : a[0], c = B.sound([a.length > 1 ? a[0] : 1], 0) as SoundChan; if (isNum(m) && !num(m)) c.stop(); else c.play(findMember(m)); },
  keypressed: a => { const k = a[0]; if (k === undefined) return input.keys.size ? 1 : 0; const c = isNum(k) ? toInt(k) : KEYNAME[str(k).toLowerCase()] ?? -1; return input.keys.has(c) ? 1 : 0; },
  date: a => new DateV(Date.UTC(toInt(a[0]), toInt(a[1]) - 1, toInt(a[2]))), window: () => new Dummy('window'), param: () => undefined, getrendererservices: () => seen3d.services?.() ?? new Dummy('renderer'), baopenurl: a => { env.openURL(str(a[0])); return 1; }, open: a => { if (/help\.htm$/i.test(str(a[0]))) env.openURL('assets/help/Mullerymd.htm'); return 1; },   // hjälpknappen i startmenyn
  bafindapp: () => '', dsclose: () => 1, dsopen: () => 0, xabass_apply3d: () => 1, showglobals: () => undefined, rollover: () => 0, charpostoloc: a => findMember(a[0]).call('charpostoloc', [a[1]]), importfileinto: () => 0,
};
export const soundNames: string[] = [];
export class Abort extends Error {}

export function fn(n: string, a: Val[], self: Val): Val {
  const o = overrides[n]; if (o) return o(a);
  const t = a[0]; if (t instanceof Inst && t.owner(n)) return callOn(t, n, a.slice(1));
  if (n !== 'new' && movieHandler(n)) return callMovie(n, a);
  const b = B[n]; if (b) return b(a, self);
  if (t !== undefined && (typeof t === 'object' || typeof t === 'string')) return mc(t, n, a.slice(1));
  throw new LingoError('Handlern är inte definierad: ' + n);
}
ops.hooks.fn = (n, a) => B[n](a, undefined);

export function the(n: string): Val {
  switch (n) {
    case 'milliseconds': return Math.floor(speed.now() - env.t0) + 100000; case 'ticks': return Math.floor((speed.now() - env.t0) * .06) + 6000; case 'moviepath': case 'applicationpath': return MOVIES; case 'moviename': return env.movie + '.dir';
    case 'mouseloc': return pt(input.x, input.y); case 'mouseh': return input.x; case 'mousev': return input.y; case 'mousedown': return input.down ? 1 : 0; case 'rightmousedown': return input.rdown ? 1 : 0; case 'mouseup': return input.down ? 0 : 1;
    case 'stage': return stage; case 'runmode': return 'Projector'; case 'machinetype': return 256; case 'platform': return 'Windows,32'; case 'shiftdown': return input.shift ? 1 : 0; case 'controldown': return input.ctrl ? 1 : 0; case 'optiondown': return input.alt ? 1 : 0; case 'commanddown': return input.meta ? 1 : 0;
    case 'key': return input.key; case 'keycode': return input.code; case 'frame': return env.frame(); case 'frametempo': return env.tempo; case 'maxinteger': return 2147483647; case 'floatprecision': return floatPrecision; case 'itemdelimiter': return chunk().delim; case 'sounddevicelist': return LL(['MacroMix']); case 'sounddevice': return 'MacroMix';
    case 'stageleft': case 'stagetop': return 0; case 'stageright': return STAGE_W; case 'stagebottom': return STAGE_H; case 'freeblock': case 'freebytes': return 5e8; case 'paramcount': return 0; case 'currentspritenum': return 0; case 'selstart': case 'selend': return 0; case 'environment': return PL([S('osVersion'), 'Windows', S('platform'), 'Windows,32']);
    case 'systemdate': return today(); case 'date': case 'long date': case 'short date': return new Date().toLocaleDateString('sv-SE'); case 'long time': case 'time': return new Date().toLocaleTimeString('sv-SE'); case 'last': return 0;
  }
  throw new LingoError(`the ${n} stöds ej`);
}
const chunk = () => chunkRef; import { chunkState as chunkRef } from './chunks';
export function setThe(n: string, v: Val) { if (n === 'itemdelimiter') ops.setDelim(str(v)); else if (n === 'floatprecision') setFloatPrecision(toInt(v)); else if (!['alerthook', 'sounddevice', 'searchcurrentfolder', 'selstart', 'selend', 'debugplaybackenabled'].includes(n)) say('the ' + n + ' kan inte sättas'); }
export function numof(w: string, o: Val): Val {
  if (w === 'castmembers' || w === 'members') return (o === undefined ? castLibs[0] : getCast(o)).file.max; if (w === 'castlibs') return castLibs.length; if (w === 'xtras') return xtras.length;
  const s = o instanceof Native ? str(o.get('text')) : str(o), k = w.replace(/s$/, ''); return gp(gp(s, k), 'count');
}
/** Objektet som genererad kod får: ops plus uppslag. */
export const R = { ...ops, S, F, LL, PL, G, fn, the, setThe, numof, put: (...a: Val[]) => say(...a) };
void inkNum;
