import { F, Flt, LingoError, Native, Val, isNum, num } from './values';
/** 3D-vektor. */
export class Vec extends Native {
  readonly ilk = 'vector';
  constructor(public x = 0, public y = 0, public z = 0) { super(); }
  get a(): Val[] { return [F(this.x), F(this.y), F(this.z)]; }
  get len() { return Math.hypot(this.x, this.y, this.z); }
  get(n: string): Val { if (n === 'x' || n === 'y' || n === 'z') return F(this[n]); if (n === 'magnitude' || n === 'length') return F(this.len); return super.get(n); }
  set(n: string, v: Val) { if (n === 'x' || n === 'y' || n === 'z') this[n] = num(v); else super.set(n, v); }
  index(i: Val) { return F([this.x, this.y, this.z][num(i) - 1]); }
  setIndex(i: Val, v: Val) { this[(['x', 'y', 'z'] as const)[num(i) - 1]] = num(v); }
  arith(op: string, a: Val, b: Val): Val {
    if (a instanceof Vec && b instanceof Vec) { if (op === '+') return new Vec(a.x + b.x, a.y + b.y, a.z + b.z); if (op === '-') return new Vec(a.x - b.x, a.y - b.y, a.z - b.z); if (op === '*') return F(a.x * b.x + a.y * b.y + a.z * b.z); }
    const v = (a instanceof Vec ? a : b) as Vec, k = a instanceof Vec ? b : a;
    if (isNum(k) || k instanceof Flt) { const s = num(k); if (op === '*') return new Vec(v.x * s, v.y * s, v.z * s); if (op === '/') return new Vec(v.x / s, v.y / s, v.z / s); if (op === '-' && a !== v) return new Vec(s - v.x, s - v.y, s - v.z); if (op === '+' || op === '-') { const q = op === '+' ? s : -s; return new Vec(v.x + q, v.y + q, v.z + q); } }
    throw new LingoError('vektoroperation ' + op);
  }
  call(n: string, a: Val[]): Val {
    const o = a[0] as Vec;
    switch (n) {
      case 'getnormalized': { const l = this.len || 1; return new Vec(this.x / l, this.y / l, this.z / l); }
      case 'normalize': { const l = this.len || 1; this.x /= l; this.y /= l; this.z /= l; return; }
      case 'duplicate': return new Vec(this.x, this.y, this.z); case 'dot': return F(this.x * o.x + this.y * o.y + this.z * o.z);
      case 'cross': case 'crossproduct': return new Vec(this.y * o.z - this.z * o.y, this.z * o.x - this.x * o.z, this.x * o.y - this.y * o.x);
      case 'distanceto': return F(Math.hypot(this.x - o.x, this.y - o.y, this.z - o.z));
      case 'anglebetween': return F(Math.acos(Math.max(-1, Math.min(1, (this.x * o.x + this.y * o.y + this.z * o.z) / ((this.len * o.len) || 1)))) * 180 / Math.PI);
      case 'getat': return this.index(a[0]); case 'setat': return this.setIndex(a[0], a[1]);
    }
    return super.call(n, a);
  }
  /** Director räknar med 32-bitars flyttal, därför en liten tolerans. */
  equals(o: Val) { if (!(o instanceof Vec)) return false; const t = 1e-6 * Math.max(1, this.len); return Math.abs(o.x - this.x) <= t && Math.abs(o.y - this.y) <= t && Math.abs(o.z - this.z) <= t; }
  str() { return `vector( ${this.x.toFixed(4)}, ${this.y.toFixed(4)}, ${this.z.toFixed(4)} )`; }
}
