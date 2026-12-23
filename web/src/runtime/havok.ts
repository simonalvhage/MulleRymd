/**
 * Liten ersättare för Havok-xtran: klot som rör sig och studsar mot varandra och mot fasta plan.
 * Det är allt spelets skript använder. Rotation styrs bara av angularVelocity; ingen friktion.
 */
import * as T3 from 'three';
import { Member, findMember } from './cast';
import { F, Flt, Inst, LL, LingoError, Native, S, Sym, Val, isNum, num, str, toInt } from './values';
import { callOn } from './ops';
import { Vec } from './vec';
import type { Model3, World } from './w3d';

const V = (v: Val) => { const q = v as Vec; return new T3.Vector3(q.x, q.y, q.z); };
const L = (v: T3.Vector3) => new Vec(v.x, v.y, v.z);
export class Body extends Native {
  readonly ilk = 'rigidBody'; v = new T3.Vector3(); w = new T3.Vector3(); f = new T3.Vector3(); rest = .3; friction = .5; active = 1; pinned = 0; r: number; n: T3.Vector3;
  constructor(readonly name: string, readonly model: Model3, public mass: number) {
    super(); this.r = num((model.get('boundingsphere') as { a: Val[] }).a[1]); this.n = new T3.Vector3(0, 0, 1).applyQuaternion(model.t.q);
  }
  get fixed() { return this.mass <= 0 || this.pinned !== 0; } get p() { return this.model.t.p; }
  get(n: string): Val {
    switch (n) {
      case 'name': return this.name; case 'position': return L(this.p); case 'rotation': return this.model.t.get('axisangle'); case 'mass': return F(this.mass); case 'linearvelocity': return L(this.v); case 'angularvelocity': return L(this.w); case 'linearmomentum': return L(this.v.clone().multiplyScalar(this.mass));
      case 'restitution': return F(this.rest); case 'friction': return F(this.friction); case 'active': return this.active; case 'pinned': return this.pinned; case 'force': return L(this.f);
    }
    return super.get(n);
  }
  set(n: string, v: Val) {
    switch (n) {
      case 'position': this.p.copy(V(v)); return; case 'linearvelocity': this.v.copy(V(v)); return; case 'angularvelocity': this.w.copy(V(v)); return; case 'linearmomentum': this.v.copy(V(v)).divideScalar(this.mass || 1); return;
      case 'restitution': this.rest = num(v); return; case 'friction': this.friction = num(v); return; case 'mass': this.mass = num(v); return; case 'active': this.active = toInt(v); return; case 'pinned': this.pinned = toInt(v); return;
    }
    super.set(n, v);
  }
  call(n: string, a: Val[]): Val { switch (n) { case 'applyforce': this.f.add(V(a[0])); return 1; case 'applyimpulse': this.v.addScaledVector(V(a[0]), 1 / (this.mass || 1)); return 1; case 'attemptmoveto': this.p.copy(V(a[0])); return 1; } return super.call(n, a); }
}
interface Interest { a: string; b: string; min: number; h: string; o: Val }
export class Havok extends Native {
  readonly ilk = 'member'; private world: World | null = null; private bodies = new Map<string, Body>(); private want: Interest[] = []; private touching = new Set<string>(); private g = new T3.Vector3(); private scale = .0254;
  constructor(readonly m: Member) { super(); }
  get(n: string): Val { switch (n) { case 'initialized': return this.world ? 1 : 0; case 'gravity': return L(this.g); case 'scale': return F(this.scale); case 'rigidbody': return LL([...this.bodies.values()]); case 'timestep': return F(.025); case 'substeps': return 5; } return super.get(n); }
  set(n: string, v: Val) { if (n === 'gravity') this.g.copy(V(v)); }
  private body(v: Val): Body | undefined { return isNum(v) ? [...this.bodies.values()][toInt(v) - 1] : this.bodies.get(str(v).toLowerCase()); }
  private make(name: string, mass: number): Body { const md = this.world?.models.find(x => x.name.toLowerCase() === name.toLowerCase()); if (!md) throw new LingoError('Havok: modellen finns inte: ' + name); const b = new Body(md.name, md, mass); this.bodies.set(name.toLowerCase(), b); return b; }
  call(n: string, a: Val[]): Val {
    switch (n) {
      case 'initialize': { const w = findMember(a[0]).world(); if (!w) throw new LingoError('Havok: ingen 3D-värld'); this.clear(); this.world = w as World; if (a[2] !== undefined) this.scale = num(a[2]); return 1; }
      case 'shutdown': this.clear(); this.world = null; return 1; case 'reset': this.clear(); return 1;
      case 'makemovablerigidbody': return this.make(str(a[0]), num(a[1])); case 'makefixedrigidbody': return this.make(str(a[0]), 0); case 'rigidbody': return this.body(a[0]);
      case 'deleterigidbody': { const b = this.body(a[0] instanceof Body ? a[0].name : a[0]); if (!b) return 0; this.bodies.delete(b.name.toLowerCase()); const k = b.name.toLowerCase(); this.want = this.want.filter(i => i.a !== k && i.b !== k); return 1; }
      case 'registerinterest': this.want.push({ a: str(a[0]).toLowerCase(), b: a[1] instanceof Sym ? '*' : str(a[1]).toLowerCase(), min: num(a[3] ?? 0), h: (a[4] as Sym).key, o: a[5] }); return 1;
      case 'removeinterest': { const k = str(a[0]).toLowerCase(); this.want = this.want.filter(i => i.a !== k && i.b !== k); return 1; }
      case 'step': { const dt = num(a[0] ?? F(.025)), k = Math.max(1, toInt(a[1] ?? 5)), hits: [Interest, Val][] = []; for (let i = 0; i < k; i++) this.sub(dt / k, hits); for (const b of this.bodies.values()) b.f.set(0, 0, 0); for (const [i, d] of hits) if (i.o instanceof Inst) callOn(i.o, i.h, [d]); return 1; }
    }
    return super.call(n, a);
  }
  private clear() { this.bodies.clear(); this.want = []; this.touching.clear(); }
  private sub(dt: number, hits: [Interest, Val][]) {
    const bs = [...this.bodies.values()], mov = bs.filter(b => !b.fixed);
    for (const b of mov) { b.v.addScaledVector(b.f, dt / b.mass).addScaledVector(this.g, dt); b.p.addScaledVector(b.v, dt); const w = b.w.length(); if (w > 1e-9) b.model.t.q.premultiply(new T3.Quaternion().setFromAxisAngle(b.w.clone().divideScalar(w), w * dt)).normalize(); }
    for (let i = 0; i < mov.length; i++) for (const b of [...mov.slice(i + 1), ...bs.filter(x => x.fixed)]) {
      const a = mov[i], d = a.p.clone().sub(b.p); let n: T3.Vector3, gap: number;
      if (b.fixed) { const s = d.dot(b.n); n = b.n.clone().multiplyScalar(s < 0 ? -1 : 1); gap = Math.abs(s) - a.r; } else { const l = d.length(); n = l > 1e-9 ? d.divideScalar(l) : new T3.Vector3(1, 0, 0); gap = l - a.r - b.r; }
      const key = a.name + '|' + b.name; if (gap > 0) { if (gap > 1) this.touching.delete(key); continue; }
      const ia = 1 / a.mass, ib = b.fixed ? 0 : 1 / b.mass, rel = a.v.clone().sub(b.v).dot(n); a.p.addScaledVector(n, -gap * ia / (ia + ib)); if (ib) b.p.addScaledVector(n, gap * ib / (ia + ib));
      if (rel < 0) { const j = -(1 + Math.min(a.rest, b.rest)) * rel / (ia + ib); a.v.addScaledVector(n, j * ia); if (ib) b.v.addScaledVector(n, -j * ib); }
      if (this.touching.has(key)) continue; this.touching.add(key);
      const x = a.name.toLowerCase(), y = b.name.toLowerCase(), sp = Math.max(0, -rel) * this.scale;
      for (const w of this.want) if (((w.a === x && (w.b === y || w.b === '*')) || (w.a === y && (w.b === x || w.b === '*'))) && sp >= w.min) hits.push([w, LL([a.name, b.name, L(a.p.clone().addScaledVector(n, -a.r)), L(n), F(sp)])]);
    }
  }
}
void Flt; void S;
