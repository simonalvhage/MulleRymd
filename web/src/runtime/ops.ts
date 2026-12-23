/** Operatorer, egenskaps- och metodanrop för genererad kod. */
import { Color, F, Fixed, Flt, Inst, LL, LList, LingoError, Native, PL, PList, Pt, Rc, S, ScriptRef, Sym, Val, cmpKey, ilk, isFloat, isInt, isNum, num, pt, rc, rnd, same, str, toInt } from './values';
import { ChunkKind, countChunks, delChunk, getChunk, putChunk, chunkState } from './chunks';

export const G: Record<string, Val> = Object.create(null);
const i32 = (x: number) => (x > 2147483647 || x < -2147483648 ? x | 0 : x);

// --- aritmetik ---
type Op = '+' | '-' | '*' | '/' | '%';
function scalar(op: Op, a: Val, b: Val): Val {
  const fl = isFloat(a) || isFloat(b) || (typeof a === 'string' && a.includes('.')) || (typeof b === 'string' && b.includes('.'));
  const x = num(a), y = num(b);
  switch (op) {
    case '+': return fl ? F(x + y) : i32(x + y);
    case '-': return fl ? F(x - y) : i32(x - y);
    case '*': return fl ? F(x * y) : i32(x * y);
    case '/': if (y === 0) { if (fl) return F(x / y); throw new LingoError('Division med noll'); } return fl ? F(x / y) : Math.trunc(x / y);
    case '%': if (y === 0) throw new LingoError('mod noll'); return fl ? F(x % y) : (x % y) + 0;
  }
}
function arith(op: Op, a: Val, b: Val): Val {
  if (a instanceof Native || b instanceof Native) {
    const o = (a instanceof Native ? a : b) as any;
    if (o.arith) return o.arith(op, a, b);
    if (a instanceof Color && b instanceof Color) { const f = (p: number, q: number) => Math.max(0, Math.min(255, op === '+' ? p + q : p - q)); return new Color(f(a.r, b.r), f(a.g, b.g), f(a.b, b.b)); }
  }
  const la = a instanceof LList || a instanceof Fixed, lb = b instanceof LList || b instanceof Fixed;
  if (la || lb) {
    const A = la ? a.a : null, B = lb ? b.a : null, n = A && B ? Math.min(A.length, B.length) : (A ?? B)!.length, r: Val[] = [];
    for (let i = 0; i < n; i++) r.push(arith(op, A ? A[i] : a, B ? B[i] : b));
    const shape = la ? a : b; return shape instanceof Fixed && r.length === shape.a.length ? shape.make(r) : new LList(r);
  }
  if (a instanceof PList || b instanceof PList) { const p = a instanceof PList ? a : b; return new PList([...p.k], p.v.map((v: Val, i: number) => arith(op, a instanceof PList ? v : a, b instanceof PList ? b.v[i] : b))); }
  return scalar(op, a, b);
}
export const add = (a: Val, b: Val): Val => (isInt(a) && isInt(b) ? i32(a + b) : arith('+', a, b));
export const sub = (a: Val, b: Val): Val => (isInt(a) && isInt(b) ? i32(a - b) : arith('-', a, b));
export const mul = (a: Val, b: Val): Val => arith('*', a, b);
export const div = (a: Val, b: Val): Val => arith('/', a, b);
export const mod = (a: Val, b: Val): Val => arith('%', a, b);
export const neg = (a: Val): Val => (isInt(a) ? -a + 0 : isNum(a) ? F(-num(a)) : arith('*', a, -1));

// --- jämförelser ---
const asNumber = (s: string): number | null => (/^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(s) ? parseFloat(s) : null);
export function equal(a: Val, b: Val): boolean {
  if (a === b) return true;
  if (isNum(a) && isNum(b)) return num(a) === num(b);
  if (typeof a === 'string' && typeof b === 'string') return a.toLowerCase() === b.toLowerCase();
  if (a === undefined || b === undefined) { const o = a === undefined ? b : a; return isNum(o) && num(o) === 0; }
  if (a instanceof Sym || b instanceof Sym) { const s = (a instanceof Sym ? a : b) as Sym, o = a instanceof Sym ? b : a; return typeof o === 'string' && o.toLowerCase() === s.key; }
  if (typeof a === 'string' && isNum(b)) { const n = asNumber(a); return n !== null && n === num(b); }
  if (typeof b === 'string' && isNum(a)) { const n = asNumber(b); return n !== null && n === num(a); }
  if (a instanceof LList && b instanceof LList) return a.a.length === b.a.length && a.a.every((x, i) => equal(x, b.a[i]));
  if (a instanceof Fixed && b instanceof LList) return a.a.length === b.a.length && a.a.every((x, i) => equal(x, b.a[i]));
  if (a instanceof LList && b instanceof Fixed) return equal(b, a);
  return same(a, b);
}
const cmp = (a: Val, b: Val): number => {
  if (isInt(a) && isInt(b)) return a - b;
  if (typeof a === 'string' && typeof b === 'string') { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }
  if (a === undefined && isNum(b)) return -1;             // VOID räknas som mindre än alla tal
  if (b === undefined && isNum(a)) return 1;
  if ((isNum(a) || a === undefined || typeof a === 'string') && (isNum(b) || b === undefined || typeof b === 'string')) return num(a) - num(b);
  if (a instanceof Fixed && b instanceof Fixed) { const d = a.a.map((x, i) => num(x) - num(b.a[i])); return d.every(x => x < 0) ? -1 : d.every(x => x > 0) ? 1 : d.every(x => x === 0) ? 0 : NaN; }
  if (a instanceof LList && !a.a.length && isNum(b)) return 0 - num(b) || 0; if (b instanceof LList && !b.a.length && isNum(a)) return num(a);   // tom lista räknas som 0
  if (isNum(a) !== isNum(b) && (a instanceof LList || b instanceof LList || a instanceof PList || b instanceof PList || a instanceof Inst || b instanceof Inst)) return isNum(b) ? 1 : -1; // objekt räknas som större än tal
  return cmpKey(a, b);
};
export const eq = (a: Val, b: Val) => (equal(a, b) ? 1 : 0);
export const ne = (a: Val, b: Val) => (equal(a, b) ? 0 : 1);
export const lt = (a: Val, b: Val) => (cmp(a, b) < 0 ? 1 : 0);
export const gt = (a: Val, b: Val) => (cmp(a, b) > 0 ? 1 : 0);
export const le = (a: Val, b: Val) => (cmp(a, b) <= 0 || equal(a, b) ? 1 : 0);
export const ge = (a: Val, b: Val) => (cmp(a, b) >= 0 ? 1 : 0);
export function T(x: Val): boolean {
  if (typeof x === 'number') return x !== 0;
  if (x === undefined) return false;
  if (x instanceof Flt) return x.v !== 0;
  if (typeof x === 'string') return num(x) !== 0;
  return true;
}
export const and = (a: Val, b: Val) => (T(a) && T(b) ? 1 : 0);
export const or = (a: Val, b: Val) => (T(a) || T(b) ? 1 : 0);
export const not = (a: Val) => (T(a) ? 0 : 1);
export const cat = (a: Val, b: Val) => str(a) + str(b);
export const cats = (a: Val, b: Val) => str(a) + ' ' + str(b);
export const contains = (a: Val, b: Val) => (str(a).toLowerCase().includes(str(b).toLowerCase()) ? 1 : 0);
export const starts = (a: Val, b: Val) => (str(a).toLowerCase().startsWith(str(b).toLowerCase()) ? 1 : 0);
/** sprite A intersects B (se Sprite.meets) / sprite A within B, på omslutande rektanglar. */
const sprRect = (v: Val): Rc => gp(hooks.fn('sprite', [v]), 'rect') as Rc;
export const intersects = (a: Val, b: Val): Val => mc(hooks.fn('sprite', [a]), 'intersects', [b]);
export const within = (a: Val, b: Val): Val => { const p = sprRect(a), q = sprRect(b); return p.l >= q.l && p.r <= q.r && p.t >= q.t && p.b <= q.b ? 1 : 0; };

// --- text ---
const CH: Record<string, ChunkKind> = { char: 'char', word: 'word', item: 'item', line: 'line', chars: 'char', words: 'word', items: 'item', lines: 'line' };
const textOf = (o: Val): string | null => (typeof o === 'string' ? o : o instanceof Native && (o as any).isText ? str(o.get('text')) : null);
export function ck(o: Val, k: ChunkKind, i: Val, j?: Val): Val {
  const s = textOf(o); if (s === null) { const l = gp(o, k); return j === undefined ? gi(l, i) : gr(l, i, j); }
  return getChunk(s, k, toInt(i), j === undefined ? toInt(i) : toInt(j));
}
export const putck = (o: Val, k: ChunkKind, i: Val, j: Val, v: Val, mode: string): Val => putChunk(str(o instanceof Native ? textOf(o) : o), k, toInt(i), j === undefined ? toInt(i) : toInt(j), str(v), mode);
export const delck = (o: Val, k: ChunkKind, i: Val, j: Val): Val => delChunk(str(o instanceof Native ? textOf(o) : o), k, toInt(i), j === undefined ? toInt(i) : toInt(j));
export const join = (a: Val, v: Val, mode: string) => (mode === 'after' ? str(a) + str(v) : str(v) + str(a));
class ChunkList extends Native {
  readonly ilk = 'list'; constructor(private s: string, private k: ChunkKind) { super(); }
  get(n: string) { if (n === 'count') return countChunks(this.s, this.k); return super.get(n); }
  call(n: string, a: Val[]) { if (n === 'count') return countChunks(this.s, this.k); return super.call(n, a); }
  str() { return this.s; }
}

// --- egenskaper ---
export function gp(o: Val, n: string): Val {
  if (o instanceof Inst) {
    if (n in o.p) return o.p[n];
    const h = o.holder(n); if (h) return h.p[n];
    if (n === 'script') return o; if (n === 'count') return o.s.p.length;
    throw new LingoError(`Egenskapen '${n}' finns inte i ${str(o)}`);
  }
  if (o instanceof PList) { if (n === 'count' && o.find(S('count')) < 0) return o.v.length; const i = o.find(S(n)); if (i >= 0) return o.v[i]; if (n === 'length') return o.v.length; if (n === 'ilk') return S('propList'); return undefined; }
  if (o instanceof LList) { if (n === 'count' || n === 'length') return o.a.length; if (n === 'ilk') return S('list'); throw new LingoError(`Egenskapen '${n}' finns inte på en lista`); }
  if (typeof o === 'string') {
    if (n === 'length') return o.length; if (CH[n]) return new ChunkList(o, CH[n]);
    if (n === 'value') return hooks.value(o); if (n === 'ilk') return S('string'); if (n === 'string') return o; if (n === 'integer') return hooks.fn('integer', [o]); if (n === 'float') return hooks.fn('float', [o]);
  }
  if (o instanceof Fixed) return fixedGet(o, n);
  if (o instanceof Native) return o.get(n);
  if (n === 'ilk') return S(ilk(o));
  throw new LingoError(`Egenskapen '${n}' på ${str(o, true)}`);
}
function fixedGet(o: Fixed, n: string): Val {
  const a = o.a;
  if (n === 'count') return a.length;
  if (o instanceof Pt) { if (n === 'loch' || n === 'x') return a[0]; if (n === 'locv' || n === 'y') return a[1]; }
  else switch (n) { case 'left': return a[0]; case 'top': return a[1]; case 'right': return a[2]; case 'bottom': return a[3]; case 'width': return sub(a[2], a[0]); case 'height': return sub(a[3], a[1]); }
  if (n === 'ilk') return S(o.ilk);
  throw new LingoError(`Egenskapen '${n}' på ${str(o)}`);
}
export function sp(o: Val, n: string, v: Val): void {
  if (o instanceof Inst) { const h = o.holder(n); if (h) h.p[n] = v; else throw new LingoError(`Egenskapen '${n}' finns inte i ${str(o)}`); return; }
  if (o instanceof PList) { o.set(S(n), v); return; }
  if (o instanceof Pt) { if (n === 'loch') { o.a[0] = v; return; } if (n === 'locv') { o.a[1] = v; return; } }
  if (o instanceof Rc) { const i = ['left', 'top', 'right', 'bottom'].indexOf(n); if (i >= 0) { o.a[i] = v; return; } if (n === 'width') { o.a[2] = add(o.a[0], v); return; } if (n === 'height') { o.a[3] = add(o.a[1], v); return; } }
  if (o instanceof Native) { o.set(n, v); return; }
  throw new LingoError(`Kan inte sätta '${n}' på ${str(o, true)}`);
}
export function gi(o: Val, i: Val): Val {
  if (o instanceof LList || o instanceof Fixed) return isNum(i) ? o.at(toInt(i)) : gp(o, i instanceof Sym ? i.key : str(i));
  if (o instanceof PList) return isInt(i) ? o.at(i) : o.get(i);
  if (o instanceof Inst) return i instanceof Sym || typeof i === 'string' ? gp(o, (i instanceof Sym ? i.key : i.toLowerCase())) : undefined;
  if (typeof o === 'string') return getChunk(o, 'char', toInt(i));
  if (o instanceof Native) { const f = (o as any).index; if (f) return f.call(o, i); if (i instanceof Sym) return o.get(i.key); }
  throw new LingoError(`Kan inte indexera ${str(o, true)} med ${str(i, true)}`);
}
export function gr(o: Val, i: Val, j: Val): Val {
  const a = toInt(i), b = toInt(j);
  if (o instanceof LList) return new LList(o.a.slice(a - 1, b));
  if (typeof o === 'string') return getChunk(o, 'char', a, b);
  throw new LingoError('Intervall på ' + str(o, true));
}
export function si(o: Val, i: Val, v: Val): void {
  if (o instanceof LList || o instanceof Fixed) { o.setAt(toInt(i), v); return; }
  if (o instanceof PList) { if (isInt(i)) { const k = i; if (k < 1 || k > o.v.length) throw new LingoError(`Index ${k} utanför proplistan`); o.v[k - 1] = v; } else o.set(i, v); return; }
  if (o instanceof Inst) { hooks.setAProp(o, i, v); return; }
  if (o instanceof Native) { const f = (o as any).setIndex; if (f) { f.call(o, i, v); return; } }
  throw new LingoError(`Kan inte sätta index i ${str(o, true)}`);
}
export const cnt = (l: Val): number => {
  if (l instanceof LList || l instanceof Fixed) return l.a.length; if (l instanceof PList) return l.v.length;
  if (l === undefined || isNum(l)) return 0; return toInt(gp(l, 'count'));
};
export const itm = (l: Val, i: number): Val => { if (l instanceof PList) return l.v[i - 1]; if (l instanceof LList || l instanceof Fixed) return l.a[i - 1]; return gi(l, i); };

// --- metodanrop ---
function listCall(o: LList, n: string, a: Val[]): Val {
  switch (n) {
    case 'add': o.add(a[0]); return; case 'append': o.sorted = false; o.a.push(a[0]); return;
    case 'addat': { o.sorted = false; const i = toInt(a[0]); while (o.a.length < i - 1) o.a.push(0); o.a.splice(Math.max(i - 1, 0), 0, a[1]); return; }
    case 'getat': return gi(o, a[0]); case 'setat': case 'setaprop': case 'setprop': return si(o, a[0], a[1]);
    case 'getaprop': case 'getprop': { const i = toInt(a[0]); return i >= 1 && i <= o.a.length ? o.a[i - 1] : undefined; }
    case 'deleteat': { const i = toInt(a[0]); if (i < 1 || i > o.a.length) throw new LingoError('deleteAt: index ' + i); o.a.splice(i - 1, 1); return; }
    case 'deleteone': { const i = o.pos(a[0]); if (i) { o.a.splice(i - 1, 1); return 1; } return 0; }
    case 'deleteall': o.a.length = 0; return; case 'deleteprop': return listCall(o, 'deleteat', a);
    case 'getone': case 'getpos': case 'findpos': return o.pos(a[0]);
    case 'getlast': return o.a[o.a.length - 1]; case 'count': return o.a.length;
    case 'sort': o.sort(); return; case 'duplicate': return o.duplicate();
    case 'max': return maxOf(o.a, 1); case 'min': return maxOf(o.a, -1);
    case 'findposnear': { const i = o.a.findIndex(x => cmpKey(x, a[0]) >= 0); return i < 0 ? o.a.length + 1 : i + 1; }
  }
  throw new LingoError(`Metoden '${n}' finns inte på en lista`);
}
const maxOf = (a: Val[], sgn: number): Val => { let m = a[0]; for (const x of a) if (sgn * cmp(x, m) > 0) m = x; return m === undefined ? 0 : m; };
function plistCall(o: PList, n: string, a: Val[]): Val {
  switch (n) {
    case 'addprop': o.addProp(a[0], a[1]); return; case 'setaprop': o.set(a[0], a[1]); return;
    case 'setprop': if (o.find(a[0]) < 0) throw new LingoError('setProp: ' + str(a[0], true)); o.set(a[0], a[1]); return;
    case 'getaprop': return o.get(a[0]);
    case 'getprop': { const i = o.find(a[0]); if (i < 0) throw new LingoError('getProp: ' + str(a[0], true)); return o.v[i]; }
    case 'getpropat': { const i = toInt(a[0]); if (i < 1 || i > o.k.length) throw new LingoError('getPropAt: ' + i); return o.k[i - 1]; }
    case 'getat': return o.at(toInt(a[0])); case 'setat': o.v[toInt(a[0]) - 1] = a[1]; return;
    case 'deleteprop': { const i = o.find(a[0]); if (i < 0) return 0; o.del(i); return 1; }
    case 'deleteat': { const i = toInt(a[0]); if (i < 1 || i > o.k.length) throw new LingoError('deleteAt: index ' + i); o.del(i - 1); return; }
    case 'deleteone': { const i = o.pos(a[0]); if (i) { o.del(i - 1); return 1; } return 0; }
    case 'deleteall': o.k.length = 0; o.v.length = 0; return;
    case 'findpos': { const i = o.find(a[0]); return i < 0 ? undefined : i + 1; }
    case 'findposnear': { const i = o.k.findIndex(x => cmpKey(x, a[0]) >= 0); return i < 0 ? o.k.length + 1 : i + 1; }
    case 'getpos': return o.pos(a[0]); case 'getone': { const i = o.pos(a[0]); return i ? o.k[i - 1] : 0; }
    case 'getlast': return o.v[o.v.length - 1]; case 'count': return o.v.length;
    case 'sort': o.sort(); return; case 'duplicate': return o.duplicate();
    case 'max': return maxOf(o.v, 1); case 'min': return maxOf(o.v, -1);
  }
  throw new LingoError(`Metoden '${n}' finns inte på en proplista`);
}
function fixedCall(o: Fixed, n: string, a: Val[]): Val {
  switch (n) {
    case 'duplicate': return o.duplicate(); case 'getat': return o.at(toInt(a[0])); case 'setat': o.setAt(toInt(a[0]), a[1]); return; case 'count': return o.a.length;
    case 'inside': return inside(o as Pt, a[0]);
    case 'intersect': { const r = o as Rc, q = a[0] as Rc, l = Math.max(r.l, q.l), t = Math.max(r.t, q.t), x = Math.min(r.r, q.r), b = Math.min(r.b, q.b); return l < x && t < b ? rc(l, t, x, b) : rc(0, 0, 0, 0); }
    case 'union': { const r = o as Rc, q = a[0] as Rc; return rc(Math.min(r.l, q.l), Math.min(r.t, q.t), Math.max(r.r, q.r), Math.max(r.b, q.b)); }
    case 'inflate': { const r = o as Rc; return rc(sub(r.a[0], a[0]), sub(r.a[1], a[1]), add(r.a[2], a[0]), add(r.a[3], a[1])); }
    case 'offset': { const r = o as Rc; return rc(add(r.a[0], a[0]), add(r.a[1], a[1]), add(r.a[2], a[0]), add(r.a[3], a[1])); }
    case 'getaprop': return n in {} ? 0 : gi(o, a[0]);
  }
  throw new LingoError(`Metoden '${n}' finns inte på ${str(o)}`);
}
export const inside = (p: Pt, r: Rc) => { if (!(p instanceof Pt) || !(r instanceof Rc)) throw new LingoError('inside: fel typer'); return p.x >= r.l && p.x < r.r && p.y >= r.t && p.y < r.b ? 1 : 0; };

export function setAProp(o: Inst, k: Val, v: Val) { const n = k instanceof Sym ? k.key : str(k).toLowerCase(); const h = o.holder(n) ?? o; if (!(n in h.p) && k instanceof Sym) (o.names ??= {})[n] = k.name; h.p[n] = v; }
export function callOn(o: Inst, n: string, a: Val[]): Val { const w = o.owner(n)!; return w.s.h[n].call(w, o, ...a); }
export function mc(o: Val, n: string, a: Val[]): Val {
  if (o instanceof Inst) {
    if (o instanceof ScriptRef && (n === 'new' || n === 'rawnew')) return hooks.create(o, n === 'new' ? a : null);
    if (o.owner(n)) return callOn(o, n, a);
    switch (n) {
      case 'getaprop': { const k = a[0] instanceof Sym ? a[0].key : str(a[0]).toLowerCase(); return o.holder(k)?.p[k]; }
      case 'getprop': return gp(o, a[0] instanceof Sym ? a[0].key : str(a[0]).toLowerCase());
      case 'setaprop': case 'setprop': setAProp(o, a[0], a[1]); return;
      case 'handler': return o.s.h[(a[0] as Sym).key] ? 1 : 0;
      case 'handlers': return new LList(Object.keys(o.s.h).map(S));
      case 'count': return o.s.p.length;
      case 'getpropat': return S(o.names?.[Object.keys(o.p)[toInt(a[0]) - 1]] ?? Object.keys(o.p)[toInt(a[0]) - 1]);
      case 'getat': return Object.values(o.p)[toInt(a[0]) - 1];
    }
    throw new LingoError(`Handlern '${n}' finns inte i ${str(o)}`);
  }
  if (o instanceof LList) return listCall(o, n, a);
  if (o instanceof PList) return plistCall(o, n, a);
  if (o instanceof Fixed) return fixedCall(o, n, a);
  if (o instanceof Native) return o.call(n, a);
  if (typeof o === 'string') { if (n === 'count') return countChunks(str(o), CH[(a[0] as Sym)?.key] ?? 'char'); if (n === 'duplicate') return o; }
  throw new LingoError(`Metoden '${n}' på ${str(o, true)}`);
}

/** Kopplas in av movie.ts. */
export const hooks = {
  value: (_s: string): Val => undefined, fn: (_n: string, _a: Val[]): Val => undefined, setAProp,
  create: (_s: ScriptRef, _a: Val[] | null): Val => undefined,
};
export const setDelim = (s: string) => { chunkState.delim = s; };
export { F, LL, PL, S, pt, rc, rnd };
