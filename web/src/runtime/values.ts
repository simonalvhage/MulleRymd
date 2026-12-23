/**
 * Lingo-värden i JavaScript.
 *  integer -> JS-heltal, float -> JS-tal med decimaldel, eller Flt för heltalsvärda flyttal (5.0)
 *  string -> string, VOID -> undefined, symbol -> Sym, listor -> LList/PList, objekt -> Inst/Native
 */
export type Val = any;

export class LingoError extends Error {}

export class Flt { constructor(readonly v: number) {} valueOf() { return this.v; } }
/** Skapar ett Lingo-float. */
export const F = (x: number): Val => (Number.isInteger(x) || !Number.isFinite(x) ? new Flt(x) : x);
export const isFloat = (x: Val) => x instanceof Flt || (typeof x === 'number' && !Number.isInteger(x));
export const isInt = (x: Val): x is number => typeof x === 'number' && Number.isInteger(x);
export const isNum = (x: Val) => typeof x === 'number' || x instanceof Flt;
/** Talvärdet av vilket Lingo-värde som helst. */
export function num(x: Val): number {
  if (typeof x === 'number') return x;
  if (x instanceof Flt) return x.v;
  if (x === undefined || x === null) return 0;
  if (typeof x === 'string') { const v = parseFloat(x.trim()); return Number.isNaN(v) ? 0 : v; }
  if (typeof x === 'boolean') return x ? 1 : 0;
  throw new LingoError(`Tal väntades, fick ${str(x)}`);
}
/** Avrundar som integer(). */
export const rnd = (x: number) => (x < 0 ? -Math.floor(-x + 0.5) : Math.floor(x + 0.5));
export const toInt = (x: Val): number => rnd(num(x));

export class Sym { constructor(readonly name: string, readonly key: string) {} }
const table = new Map<string, Sym>();
export function S(name: string): Sym { const k = name.toLowerCase(); let s = table.get(k); if (!s) table.set(k, s = new Sym(name, k)); return s; }

/** Objekt som implementeras i TypeScript men syns från Lingo. */
export abstract class Native {
  abstract readonly ilk: string;
  get(name: string): Val { throw new LingoError(`Egenskapen '${name}' saknas på ${this.str()}`); }
  set(name: string, _v: Val): void { throw new LingoError(`Kan inte sätta '${name}' på ${this.str()}`); }
  call(name: string, _a: Val[]): Val { throw new LingoError(`Metoden '${name}' saknas på ${this.str()}`); }
  str(): string { return `<${this.ilk}>`; }
  equals(o: Val): boolean { return this === o; }
}

export const cmpKey = (a: Val, b: Val): number => {
  const na = isNum(a), nb = isNum(b);
  if (na && nb) return num(a) - num(b);
  if (na !== nb) return na ? -1 : 1;
  const sa = a instanceof Sym ? a.key : typeof a === 'string' ? a.toLowerCase() : '', sb = b instanceof Sym ? b.key : typeof b === 'string' ? b.toLowerCase() : '';
  if (sa || sb) return sa < sb ? -1 : sa > sb ? 1 : 0;
  if (a instanceof LList && b instanceof LList) { for (let i = 0; i < Math.min(a.a.length, b.a.length); i++) { const c = cmpKey(a.a[i], b.a[i]); if (c) return c; } return a.a.length - b.a.length; }
  return 0;
};
/** Likhet för nycklar och getPos: typad, strängar skiftlägeskänsliga. */
export function same(a: Val, b: Val): boolean {
  if (a === b) return true;
  if (isNum(a) && isNum(b)) return num(a) === num(b);
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (a instanceof LList) return b instanceof LList && a.a.length === b.a.length && a.a.every((x, i) => same(x, b.a[i]));
  if (a instanceof PList) return b instanceof PList && a.k.length === b.k.length && a.k.every((x, i) => same(x, b.k[i]) && same(a.v[i], b.v[i]));
  if (a instanceof Fixed) return b instanceof Fixed && a.ilk === b.ilk && a.a.every((x, i) => num(x) === num(b.a[i]));
  if (a instanceof Native) return a.equals(b);
  return false;
}

const dup = (x: Val): Val => (x instanceof LList || x instanceof PList || x instanceof Fixed ? x.duplicate() : x);
const oob = (i: number, n: number): never => { throw new LingoError(`Index ${i} utanför listan (1..${n})`); };

export class LList {
  sorted = false;
  constructor(public a: Val[] = []) {}
  insertSorted(v: Val) { let i = this.a.length; while (i > 0 && cmpKey(this.a[i - 1], v) > 0) i--; this.a.splice(i, 0, v); }
  add(v: Val) { if (this.sorted) this.insertSorted(v); else this.a.push(v); }
  at(i: number): Val { if (i < 1 || i > this.a.length) oob(i, this.a.length); return this.a[i - 1]; }
  setAt(i: number, v: Val) { if (i < 1) oob(i, this.a.length); while (this.a.length < i - 1) this.a.push(0); this.a[i - 1] = v; }
  pos(v: Val) { return this.a.findIndex(x => same(x, v)) + 1; }
  duplicate(): LList { const l = new LList(this.a.map(dup)); l.sorted = this.sorted; return l; }
  sort() { this.a = this.a.map((v, i) => [v, i] as const).sort((x, y) => cmpKey(x[0], y[0]) || x[1] - y[1]).map(x => x[0]); this.sorted = true; }
}

export class PList {
  sorted = false;
  constructor(public k: Val[] = [], public v: Val[] = []) {}
  find(key: Val): number {
    const k = this.k;
    if (typeof key === 'object' || typeof key === 'string' || typeof key === 'number') { const i = k.indexOf(key); if (i >= 0 || key instanceof Sym || typeof key === 'string') return i; }
    for (let i = 0; i < k.length; i++) if (same(k[i], key)) return i;
    return -1;
  }
  get(key: Val): Val { const i = this.find(key); return i < 0 ? undefined : this.v[i]; }
  addProp(key: Val, v: Val) {
    if (this.sorted) { let i = this.k.length; while (i > 0 && cmpKey(this.k[i - 1], key) > 0) i--; this.k.splice(i, 0, key); this.v.splice(i, 0, v); }
    else { this.k.push(key); this.v.push(v); }
  }
  set(key: Val, v: Val) { const i = this.find(key); if (i < 0) this.addProp(key, v); else this.v[i] = v; }
  at(i: number): Val { if (i < 1 || i > this.v.length) oob(i, this.v.length); return this.v[i - 1]; }
  del(i: number) { this.k.splice(i, 1); this.v.splice(i, 1); }
  pos(v: Val) { return this.v.findIndex(x => same(x, v)) + 1; }
  duplicate(): PList { const p = new PList(this.k.map(dup), this.v.map(dup)); p.sorted = this.sorted; return p; }
  sort() { const ix = this.k.map((_, i) => i).sort((x, y) => cmpKey(this.k[x], this.k[y]) || x - y); this.k = ix.map(i => this.k[i]); this.v = ix.map(i => this.v[i]); this.sorted = true; }
}
export const LL = (a: Val[]) => new LList(a);
export const PL = (kv: Val[]) => { const k: Val[] = [], v: Val[] = []; for (let i = 0; i < kv.length; i += 2) { k.push(kv[i]); v.push(kv[i + 1]); } return new PList(k, v); };

/** point och rect: listliknande med fast längd. */
export abstract class Fixed {
  abstract readonly ilk: 'point' | 'rect';
  constructor(public a: Val[]) {}
  at(i: number): Val { if (i < 1 || i > this.a.length) oob(i, this.a.length); return this.a[i - 1]; }
  setAt(i: number, v: Val) { if (i < 1 || i > this.a.length) oob(i, this.a.length); this.a[i - 1] = v; }
  n(i: number) { return num(this.a[i]); }
  abstract duplicate(): Fixed;
  make(a: Val[]): Fixed { return this instanceof Pt ? new Pt(a) : new Rc(a); }
}
export class Pt extends Fixed {
  readonly ilk = 'point'; duplicate() { return new Pt([...this.a]); }
  get x() { return num(this.a[0]); } get y() { return num(this.a[1]); }
}
export class Rc extends Fixed {
  readonly ilk = 'rect'; duplicate() { return new Rc([...this.a]); }
  get l() { return num(this.a[0]); } get t() { return num(this.a[1]); } get r() { return num(this.a[2]); } get b() { return num(this.a[3]); }
}
export const pt = (x: Val, y: Val) => new Pt([x, y]);
export const rc = (l: Val, t: Val, r: Val, b: Val) => new Rc([l, t, r, b]);

export class Color extends Native {
  readonly ilk = 'color';
  constructor(public r: number, public g: number, public b: number) { super(); }
  static hex(s: string) { const n = parseInt(s.replace('#', ''), 16) || 0; return new Color(n >> 16 & 255, n >> 8 & 255, n & 255); }
  get css() { return `rgb(${this.r},${this.g},${this.b})`; }
  get(n: string) { if (n === 'red') return this.r; if (n === 'green') return this.g; if (n === 'blue') return this.b; return super.get(n); }
  set(n: string, v: Val) { const x = toInt(v); if (n === 'red') this.r = x; else if (n === 'green') this.g = x; else if (n === 'blue') this.b = x; else super.set(n, v); }
  call(n: string, a: Val[]) { if (n === 'hexstring') return '#' + [this.r, this.g, this.b].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase(); if (n === 'duplicate') return new Color(this.r, this.g, this.b); return super.call(n, a); }
  str() { return `rgb( ${this.r}, ${this.g}, ${this.b} )`; }
  equals(o: Val) { return o instanceof Color && o.r === this.r && o.g === this.g && o.b === this.b; }
}

// --- skript och instanser ---
export interface ScriptDef { t: string; num: number; name: string; p: string[]; h: Record<string, (this: any, ...a: Val[]) => Val> }
let serial = 1;
/** Instans av ett parent script. Egenskaper ligger i p med gemena namn; ancestor är en vanlig egenskap. */
export class Inst {
  id = serial++; p: Record<string, Val> = Object.create(null); names: Record<string, string> | null = null;
  constructor(readonly s: ScriptDef) { for (const n of s.p) this.p[n] = undefined; }
  /** Instansen i ancestor-kedjan som äger handlern. */
  owner(h: string): Inst | null { let o: Val = this; while (o instanceof Inst) { if (o.s.h[h]) return o; o = o.p.ancestor; } return null; }
  holder(p: string): Inst | null { let o: Val = this; while (o instanceof Inst) { if (p in o.p) return o; o = o.p.ancestor; } return null; }
}
/** script("X"): samma sak som ett objekt med statiska egenskaper. */
export class ScriptRef extends Inst {}

export let floatPrecision = 4;
export const setFloatPrecision = (n: number) => { floatPrecision = n; };

export function str(x: Val, nested = false): string {
  if (x === undefined || x === null) return nested ? '<Void>' : '';
  if (typeof x === 'string') return nested ? `"${x}"` : x;
  if (typeof x === 'number') return Number.isInteger(x) ? String(x) : x.toFixed(floatPrecision);
  if (x instanceof Flt) return x.v.toFixed(floatPrecision);
  if (x instanceof Sym) return (nested ? '#' : '') + x.name;
  if (x instanceof LList) return `[${x.a.map(v => str(v, true)).join(', ')}]`;
  if (x instanceof PList) return x.k.length ? `[${x.k.map((k, i) => `${str(k, true)}: ${str(x.v[i], true)}`).join(', ')}]` : '[:]';
  if (x instanceof Fixed) return `${x.ilk}(${x.a.map(v => str(v, true)).join(', ')})`;
  if (x instanceof ScriptRef) return `(script "${x.s.name}")`;
  if (x instanceof Inst) return `<offspring "${x.s.name}" 2 ${x.id.toString(16)}>`;
  if (x instanceof Native) return x.str();
  return String(x);
}

export function ilk(x: Val): string {
  if (x === undefined || x === null) return 'void';
  if (typeof x === 'string') return 'string';
  if (typeof x === 'number') return Number.isInteger(x) ? 'integer' : 'float';
  if (x instanceof Flt) return 'float';
  if (x instanceof Sym) return 'symbol';
  if (x instanceof LList) return 'list';
  if (x instanceof PList) return 'propList';
  if (x instanceof ScriptRef) return 'script';
  if (x instanceof Inst) return 'instance';
  if (x instanceof Fixed || x instanceof Native) return x.ilk;
  return 'object';
}
