/**
 * Shockwave 3D ovanpå three.js: den delmängd av API:t som spelets skript använder.
 * Världarnas innehåll skapas av skripten; här finns bara noder, resurser, shaders, ljus och kamera.
 */
import * as T3 from 'three';
import { Member, ext3d } from './cast';
import { Img } from './image';
import { Color, F, LL, LList, LingoError, Native, PL, PList, Pt, S, Sym, Val, isNum, num, pt, str, toInt } from './values';
import { Vec } from './vec';
import { B, seen3d } from './builtins';
import { Havok } from './havok';

const RAD = Math.PI / 180, ONE = new T3.Vector3(1, 1, 1);
const v3 = (a: Val, b?: Val, c?: Val) => (a instanceof Vec ? new T3.Vector3(a.x, a.y, a.z) : new T3.Vector3(num(a), num(b ?? 0), num(c ?? 0)));
const vec = (v: T3.Vector3) => new Vec(v.x, v.y, v.z);
/** Shockwave roterar kring x, sedan y, sedan z. */
const euler = (v: T3.Vector3) => new T3.Quaternion().setFromEuler(new T3.Euler(v.x * RAD, v.y * RAD, v.z * RAD, 'ZYX'));
/** Tolkar argumenten till rotate: (x,y,z), (vektor) eller (punkt, axel, vinkel). */
function rotArgs(a: Val[]): { p: T3.Vector3 | null; q: T3.Quaternion } {
  if (a.length >= 3 && a[0] instanceof Vec && a[1] instanceof Vec) { const ax = v3(a[1]); return { p: v3(a[0]), q: ax.lengthSq() < 1e-20 ? new T3.Quaternion() : new T3.Quaternion().setFromAxisAngle(ax.normalize(), num(a[2]) * RAD) }; }
  return { p: null, q: euler(v3(a[0], a[1], a[2])) };
}

export class Transform extends Native {
  readonly ilk = 'transform'; p = new T3.Vector3(); q = new T3.Quaternion(); s = new T3.Vector3(1, 1, 1);
  from(o: Transform) { this.p.copy(o.p); this.q.copy(o.q); this.s.copy(o.s); return this; }
  /** Rotation i det yttre rummet, runt origo eller en punkt. */
  turn(q: T3.Quaternion, at: T3.Vector3 | null) { if (at) this.p.sub(at); this.p.applyQuaternion(q); if (at) this.p.add(at); this.q.premultiply(q).normalize(); }
  get(n: string): Val {
    switch (n) {
      case 'position': return vec(this.p); case 'scale': return vec(this.s); case 'rotation': { const e = new T3.Euler().setFromQuaternion(this.q, 'ZYX'); return new Vec(e.x / RAD, e.y / RAD, e.z / RAD); }
      case 'axisangle': { const q = this.q.w < 0 ? new T3.Quaternion(-this.q.x, -this.q.y, -this.q.z, -this.q.w) : this.q, s = Math.hypot(q.x, q.y, q.z); return LL([s < 1e-9 ? new Vec(0, 1, 0) : new Vec(q.x / s, q.y / s, q.z / s), F(2 * Math.atan2(s, q.w) / RAD)]); }
      case 'xaxis': return vec(new T3.Vector3(1, 0, 0).applyQuaternion(this.q)); case 'yaxis': return vec(new T3.Vector3(0, 1, 0).applyQuaternion(this.q)); case 'zaxis': return vec(new T3.Vector3(0, 0, 1).applyQuaternion(this.q));
    }
    return super.get(n);
  }
  set(n: string, v: Val) { if (n === 'position') this.p.copy(v3(v)); else if (n === 'rotation') this.q.copy(euler(v3(v))); else if (n === 'scale') this.s.copy(v3(v)); else super.set(n, v); }
  call(n: string, a: Val[]): Val {
    switch (n) {
      case 'duplicate': return new Transform().from(this); case 'identity': this.p.set(0, 0, 0); this.q.identity(); this.s.copy(ONE); return;
      case 'translate': this.p.add(v3(a[0], a[1], a[2])); return; case 'pretranslate': this.p.add(v3(a[0], a[1], a[2]).multiply(this.s).applyQuaternion(this.q)); return;
      case 'rotate': { const r = rotArgs(a); this.turn(r.q, r.p); return; }
      case 'prerotate': { const r = rotArgs(a); if (r.p) { const d = r.p.clone().sub(r.p.clone().applyQuaternion(r.q)); this.p.add(d.multiply(this.s).applyQuaternion(this.q)); } this.q.multiply(r.q).normalize(); return; }
      case 'scale': { const k = scaleArg(a); this.p.multiply(k); this.s.multiply(k); return; } case 'prescale': this.s.multiply(scaleArg(a)); return;
      case 'inverse': { const m = new T3.Matrix4().compose(this.p, this.q, this.s).invert(), t = new Transform(); m.decompose(t.p, t.q, t.s); return t; }
      case 'interpolate': { const o = a[0] as Transform, k = num(a[1]) / 100, t = new Transform().from(this); t.p.lerp(o.p, k); t.q.slerp(o.q, k); t.s.lerp(o.s, k); return t; }
    }
    return super.call(n, a);
  }
  equals(o: Val) { return o instanceof Transform && o.p.equals(this.p) && o.q.equals(this.q) && o.s.equals(this.s); }
  str() { return `transform(${[...this.p, ...this.q, ...this.s].map(x => x.toFixed(4)).join(', ')})`; }
}
const scaleArg = (a: Val[]) => (a[0] instanceof Vec ? v3(a[0]) : a.length >= 3 ? v3(a[0], a[1], a[2]) : new T3.Vector3().setScalar(num(a[0])));

/** Texturens bild är en ögonblickskopia, precis som i Director. */
class Texture extends Native {
  readonly ilk = 'texture'; tex: T3.CanvasTexture; w: number; h: number; hasAlpha: boolean; canvas: HTMLCanvasElement; private x: Record<string, Val> = { quality: S('low'), nearfiltering: 1, renderformat: S('default'), compressed: 1 };
  constructor(readonly name: string, src: Val) {
    super(); const i = src instanceof Member ? src.image() : src; if (!(i instanceof Img)) throw new LingoError('newTexture: ingen bild för ' + name); i.canvas();
    const c = document.createElement('canvas'); c.width = this.w = Math.max(1, i.w); c.height = this.h = Math.max(1, i.h); this.hasAlpha = i.useAlpha; if (i.w > 0 && i.h > 0) c.getContext('2d')!.drawImage(i.forInk(0, null) as CanvasImageSource, 0, 0);
    this.canvas = c; this.tex = new T3.CanvasTexture(c); this.tex.colorSpace = T3.NoColorSpace; this.tex.wrapS = this.tex.wrapT = T3.RepeatWrapping; this.tex.anisotropy = 4;
  }
  get(n: string): Val { if (n === 'name') return this.name; if (n === 'width') return this.w; if (n === 'height') return this.h; if (n === 'type') return S('fromImageObject'); if (n in this.x) return this.x[n]; return super.get(n); }
  set(n: string, v: Val) { this.x[n] = v; }
}

const MAXL = 8;
const VERT = `varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.0); vP=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`;
/** Som fasta grafikpipelinen: (emissive + ambient + diffuse) klipps till 1 och multipliceras med texturen. */
const FRAG = `uniform vec3 emissive, ambient, diffuse, specular, ambLight; uniform float shininess, opacity; uniform bool useMap; uniform sampler2D map; uniform int nl; uniform vec4 lp[${MAXL}]; uniform vec3 lc[${MAXL}];
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; vec3 c=emissive+ambient*ambLight; vec3 s=vec3(0.0); vec3 e=normalize(cameraPosition-vP);
for(int i=0;i<${MAXL};i++){ if(i>=nl) break; vec3 l=normalize(lp[i].w>0.5?lp[i].xyz-vP:lp[i].xyz); float d=max(dot(n,l),0.0); c+=diffuse*lc[i]*d; if(shininess>0.0&&d>0.0) s+=specular*lc[i]*pow(max(dot(n,normalize(l+e)),0.0),shininess); }
vec4 t=useMap?texture2D(map,vUv):vec4(1.0); gl_FragColor=vec4(min(c,1.0)*t.rgb+s*t.a,t.a*opacity); if(gl_FragColor.a<0.004) discard; }`;
const c3 = (c: Val) => { const k = c as Color; return new T3.Vector3(k.r / 255, k.g / 255, k.b / 255); };

class Shader extends Native {
  readonly ilk = 'shader'; tex: Texture | null = null; readonly mat: T3.ShaderMaterial;
  private x: Record<string, Val> = { emissive: new Color(0, 0, 0), ambient: new Color(63, 63, 63), diffuse: new Color(255, 255, 255), specular: new Color(255, 255, 255), shininess: F(30), blend: 100, transparent: 1, renderstyle: S('fill'), flat: 0, blendfunction: S('multiply') };
  constructor(readonly name: string) {
    super(); this.mat = new T3.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { emissive: { value: new T3.Vector3() }, ambient: { value: new T3.Vector3() }, diffuse: { value: new T3.Vector3() }, specular: { value: new T3.Vector3() }, ambLight: { value: new T3.Vector3() }, shininess: { value: 0 }, opacity: { value: 1 }, useMap: { value: false }, map: { value: null }, nl: { value: 0 }, lp: { value: Array.from({ length: MAXL }, () => new T3.Vector4()) }, lc: { value: Array.from({ length: MAXL }, () => new T3.Vector3()) } } });
  }
  /** Skriver egenskaperna till materialet inför ritning. */
  sync(side: T3.Side) {
    const u = this.mat.uniforms, x = this.x, bl = Math.max(0, Math.min(100, num(x.blend))) / 100; for (const k of ['emissive', 'ambient', 'diffuse', 'specular']) u[k].value = c3(x[k]);
    u.shininess.value = num(x.shininess); u.opacity.value = bl; u.useMap.value = !!this.tex; u.map.value = this.tex?.tex ?? null; const tr = bl < 1 || (!!this.tex?.hasAlpha && num(x.transparent) !== 0);
    this.mat.transparent = tr; this.mat.depthWrite = !tr; this.mat.side = side; const wf = (x.renderstyle as Sym).key !== 'fill'; if (this.mat.wireframe !== wf) { this.mat.wireframe = wf; this.mat.needsUpdate = true; }
  }
  get(n: string): Val { if (n === 'name') return this.name; if (n === 'type') return S('standard'); if (n === 'texture') return this.tex ?? undefined; if (n === 'texturelist') return new Idx(() => this.tex, v => { this.tex = v as Texture; }); if (n in this.x) return this.x[n]; return super.get(n); }
  set(n: string, v: Val) { if (n === 'texture') { this.tex = v instanceof Texture ? v : null; return; } this.x[n] = v; }
}
/** Lista där bara första platsen används (shaderList, textureList). */
class Idx extends Native {
  readonly ilk = 'list'; constructor(private g: () => Val, private s: (v: Val) => void) { super(); }
  get(n: string): Val { if (n === 'count') return 1; return super.get(n); } index(_i: Val) { return this.g() ?? undefined; } setIndex(i: Val, v: Val) { if (toInt(i) === 1) this.s(v); }
}

class Resource extends Native {
  readonly ilk = 'modelResource'; private geo: T3.BufferGeometry | null = null; private x: Record<string, Val>;
  constructor(readonly name: string, readonly type: string, readonly face: string) {
    super(); const d: Record<string, Record<string, Val>> = { sphere: { radius: F(25), resolution: 20 }, plane: { width: F(1), length: F(1), widthvertices: 2, lengthvertices: 2 }, box: { width: F(50), height: F(50), length: F(50) }, cylinder: { topradius: F(25), bottomradius: F(25), height: F(50), resolution: 20, numsegments: 2, topcap: 1, bottomcap: 1, startangle: F(0), endangle: F(360) } };
    if (!d[type]) throw new LingoError(`3D-resursen #${type} stöds inte`); this.x = d[type];
  }
  get side(): T3.Side { return this.face === 'both' ? T3.DoubleSide : this.face === 'back' ? T3.BackSide : T3.FrontSide; }
  geometry(): T3.BufferGeometry {
    if (this.geo) return this.geo; const n = (k: string) => num(this.x[k]);
    switch (this.type) {
      case 'sphere': { const r = Math.max(1, Math.round(n('resolution'))); this.geo = new T3.SphereGeometry(n('radius'), Math.max(6, r * 2), Math.max(4, r)); break; }
      case 'plane': this.geo = new T3.PlaneGeometry(n('width'), n('length')).rotateY(Math.PI); break;               // framsidan är vänd mot -z
      case 'box': this.geo = new T3.BoxGeometry(n('width'), n('height'), n('length')); break;
      default: this.geo = new T3.CylinderGeometry(n('topradius'), n('bottomradius'), n('height'), Math.max(3, n('resolution')), Math.max(1, n('numsegments')), !n('topcap') && !n('bottomcap'), n('startangle') * RAD, (n('endangle') - n('startangle')) * RAD);
    }
    return this.geo;
  }
  get(n: string): Val { if (n === 'name') return this.name; if (n === 'type') return S(this.type); if (n in this.x) return this.x[n]; return super.get(n); }
  set(n: string, v: Val) { if (!(n in this.x)) { super.set(n, v); return; } this.x[n] = v; this.geo?.dispose(); this.geo = null; }
}

abstract class Node3 extends Native {
  t = new Transform(); parent: Node3 | null = null; kids: Node3[] = []; inWorld = true; abstract readonly obj: T3.Object3D; pointDir: LList = LL([new Vec(0, 0, 1), new Vec(0, 1, 0)]); private x: Record<string, Val> = {};
  constructor(readonly name: string, readonly w: World) { super(); }
  matrix(): T3.Matrix4 { const m = new T3.Matrix4().compose(this.t.p, this.t.q, this.t.s); return this.parent ? this.parent.matrix().multiply(m) : m; }
  worldTransform(): Transform { const t = new Transform(); this.matrix().decompose(t.p, t.q, t.s); return t; }
  attach(p: Node3 | null, keepWorld: boolean) {
    for (let q = p; q; q = q.parent) if (q === this) throw new LingoError('3D-nod kan inte vara sin egen förälder');
    const w = keepWorld ? this.matrix() : null; if (this.parent) this.parent.kids = this.parent.kids.filter(k => k !== this); this.parent = p; p?.kids.push(this);
    if (w) { if (p) w.premultiply(p.matrix().invert()); w.decompose(this.t.p, this.t.q, this.t.s); }
  }
  /** Kör en ändring i världens koordinater. */
  private inSpace(f: (t: Transform) => void) { const t = this.worldTransform(); f(t); const m = new T3.Matrix4().compose(t.p, t.q, t.s); if (this.parent) m.premultiply(this.parent.matrix().invert()); m.decompose(this.t.p, this.t.q, this.t.s); }
  get(n: string): Val {
    switch (n) {
      case 'name': return this.name; case 'transform': return this.t; case 'worldposition': return vec(this.worldTransform().p); case 'parent': return this.parent ?? undefined; case 'pointatorientation': return this.pointDir;
      case 'child': return new Coll(() => this.kids, 'child'); case 'boundingsphere': { const s = new T3.Sphere(); this.bounds(s); return LL([vec(s.center), F(s.radius)]); }
    }
    if (n in this.x) return this.x[n]; if (n === 'meshdeform') return LL([]); return super.get(n);
  }
  protected bounds(s: T3.Sphere) { s.center.copy(this.worldTransform().p); s.radius = 0; }
  set(n: string, v: Val) { if (n === 'transform') this.t.from(v as Transform); else if (n === 'parent') this.attach(v instanceof Node3 ? v : null, false); else if (n === 'pointatorientation') this.pointDir = v as LList; else this.x[n] = v; }
  call(n: string, a: Val[]): Val {
    switch (n) {
      case 'translate': {
        const last = a[a.length - 1], sp = last instanceof Sym ? last.key : 'self', d = v3(a[0], a[1], a[2]);
        if (sp === 'world') this.inSpace(t => t.p.add(d)); else if (sp === 'parent') this.t.p.add(d); else this.t.p.add(d.applyQuaternion(this.t.q)); return;
      }
      case 'rotate': {
        const last = a[a.length - 1], sp = last instanceof Sym ? last.key : 'self', r = rotArgs(last instanceof Sym ? a.slice(0, -1) : a);
        if (sp === 'world') this.inSpace(t => t.turn(r.q, r.p ?? (r.p === null && a[0] instanceof Vec ? null : t.p.clone()))); else if (sp === 'parent') this.t.turn(r.q, r.p); else { if (r.p) this.t.p.add(r.p.clone().sub(r.p.clone().applyQuaternion(r.q)).applyQuaternion(this.t.q)); this.t.q.multiply(r.q).normalize(); } return;
      }
      case 'scale': this.t.s.multiply(scaleArg(a)); return;
      case 'pointat': {
        const to = a[0] instanceof Node3 ? a[0].worldTransform().p : v3(a[0]), up = a[1] instanceof Vec ? v3(a[1]) : new T3.Vector3(0, 1, 0);
        this.inSpace(t => {
          const f = to.clone().sub(t.p); if (f.lengthSq() < 1e-12) return; const cam = this instanceof Camera, look = basis(cam ? f.clone().negate() : f, up), own = cam ? new T3.Quaternion() : basis(v3(this.pointDir.a[0]), v3(this.pointDir.a[1])); t.q.copy(look.multiply(own.invert())).normalize();
        }); return;
      }
      case 'getworldtransform': return this.worldTransform(); case 'addchild': { const c = a[0] as Node3; c.attach(this, (a[1] as Sym)?.key !== 'preserveparent'); c.inWorld = this.inWorld; return; }
      case 'addmodifier': case 'removemodifier': return 1; case 'removefromworld': this.inWorld = false; return; case 'addtoworld': this.inWorld = true; return; case 'isinworld': return this.inWorld ? 1 : 0;
    }
    return super.call(n, a);
  }
  str() { return `${this.ilk}("${this.name}")`; }
}
/** Rotation som lägger z längs f och y så nära upp som möjligt. */
function basis(f: T3.Vector3, up: T3.Vector3): T3.Quaternion {
  const z = f.clone().normalize(); let x = up.clone().cross(z); if (x.lengthSq() < 1e-12) x = (Math.abs(z.x) < .9 ? new T3.Vector3(1, 0, 0) : new T3.Vector3(0, 0, 1)).cross(z); x.normalize();
  return new T3.Quaternion().setFromRotationMatrix(new T3.Matrix4().makeBasis(x, z.clone().cross(x), z));
}

export type Model3 = Model;
class Model extends Node3 {
  readonly ilk = 'model'; readonly obj = new T3.Mesh(); shader: Shader; visibility = 'front';
  constructor(name: string, w: World, public res: Resource | null) { super(name, w); this.shader = w.defShader; }
  protected bounds(s: T3.Sphere) { const t = this.worldTransform(); s.center.copy(t.p); if (this.res) { const g = this.res.geometry(); if (!g.boundingSphere) g.computeBoundingSphere(); s.copy(g.boundingSphere!).applyMatrix4(this.matrix()); } }
  get(n: string): Val { switch (n) { case 'shaderlist': return new Idx(() => this.shader, v => { this.shader = v as Shader; }); case 'shader': return this.shader; case 'resource': return this.res ?? undefined; case 'visibility': return S(this.visibility); } return super.get(n); }
  set(n: string, v: Val) {
    if (n === 'shaderlist' || n === 'shader') { const s = v instanceof LList ? v.a[0] : v; if (!(s instanceof Shader)) throw new LingoError('shaderList: ingen shader'); this.shader = s; } else if (n === 'resource') this.res = v as Resource; else if (n === 'visibility') this.visibility = (v as Sym).key; else super.set(n, v);
  }
}
class Light extends Node3 {
  readonly ilk = 'light'; readonly obj = new T3.Object3D(); color: Val = new Color(191, 191, 191); constructor(name: string, w: World, readonly type: string) { super(name, w); }
  get(n: string): Val { if (n === 'color') return this.color; if (n === 'type') return S(this.type); return super.get(n); } set(n: string, v: Val) { if (n === 'color') this.color = v; else super.set(n, v); }
}
class Overlay extends Native {
  readonly ilk = 'overlay'; private x: Record<string, Val> = { blend: 100, scale: F(1), rotation: F(0) }; reg = pt(0, 0); constructor(public tex: Texture, public loc: Pt) { super(); }
  get(n: string): Val { if (n === 'source') return this.tex; if (n === 'loc') return this.loc; if (n === 'regpoint') return this.reg; if (n in this.x) return this.x[n]; return super.get(n); }
  set(n: string, v: Val) { if (n === 'source') this.tex = v as Texture; else if (n === 'loc') this.loc = pt(v.a[0], v.a[1]); else if (n === 'regpoint') this.reg = pt(v.a[0], v.a[1]); else this.x[n] = v; }
  draw(g: CanvasRenderingContext2D) {
    const b = num(this.x.blend) / 100; if (b <= 0) return; const k = num(this.x.scale); g.save(); g.globalAlpha *= Math.min(1, b); g.translate(num(this.loc.a[0]), num(this.loc.a[1])); if (num(this.x.rotation)) g.rotate(-num(this.x.rotation) * RAD); g.scale(k, k);
    g.drawImage(this.tex.canvas, -num(this.reg.a[0]), -num(this.reg.a[1])); g.restore();
  }
}
export class Camera extends Node3 {
  readonly ilk = 'camera'; readonly obj = new T3.PerspectiveCamera(); fov = 34.516; hither = 5; yon = 1e6; overlays: Overlay[] = []; backdrops: Overlay[] = [];
  get(n: string): Val { switch (n) { case 'fieldofview': case 'projectionangle': return F(this.fov); case 'hither': return F(this.hither); case 'yon': return F(this.yon); case 'overlay': return new Coll(() => this.overlays, 'overlay'); case 'backdrop': return new Coll(() => this.backdrops, 'backdrop'); case 'colorbuffer': return PL([]); } return super.get(n); }
  set(n: string, v: Val) { if (n === 'fieldofview' || n === 'projectionangle') this.fov = num(v); else if (n === 'hither') this.hither = num(v); else if (n === 'yon') this.yon = num(v); else super.set(n, v); }
  setup(aspect: number) { const c = this.obj, t = this.worldTransform(); c.fov = this.fov; c.aspect = aspect; c.near = Math.max(this.hither, 1e-4); c.far = this.yon; c.position.copy(t.p); c.quaternion.copy(t.q); c.updateProjectionMatrix(); c.updateMatrixWorld(true); return c; }
  call(n: string, a: Val[]): Val {
    switch (n) {
      case 'addoverlay': this.overlays.push(new Overlay(a[0], pt(a[1].a[0], a[1].a[1]))); return; case 'addbackdrop': this.backdrops.push(new Overlay(a[0], pt(a[1].a[0], a[1].a[1]))); return; case 'removeoverlay': this.overlays.splice(toInt(a[0]) - 1, 1); return; case 'removebackdrop': this.backdrops.splice(toInt(a[0]) - 1, 1); return;
      case 'worldspacetospritespace': { const [w, h] = this.w.view, p = v3(a[0]); const c = this.setup(w / h), q = p.clone().applyMatrix4(c.matrixWorldInverse); if (q.z >= 0) return undefined; p.project(c); return pt(Math.round((p.x + 1) / 2 * w), Math.round((1 - p.y) / 2 * h)); }
      case 'spritespacetoworldspace': { const [w, h] = this.w.view, c = this.setup(w / h), p = new T3.Vector3(num(a[0].a[0]) / w * 2 - 1, 1 - num(a[0].a[1]) / h * 2, .5).unproject(c), o = c.position; return vec(p.sub(o).normalize().multiplyScalar(500).add(o)); }
      case 'modelsunderloc': return this.w.pick(this, a[0], a[1] === undefined ? 100 : toInt(a[1]), (a[2] as Sym)?.key === 'detailed'); case 'modelunderloc': return this.w.pick(this, a[0], 1, false).a[0];
    }
    return super.call(n, a);
  }
}

/** Samling med namn och index: model[1], model("x"), model.count. */
class Coll extends Native {
  readonly ilk = 'list'; constructor(private l: () => Native[], private kind: string) { super(); }
  get(n: string): Val { if (n === 'count') return this.l().length; return super.get(n); }
  index(i: Val): Val { const l = this.l(); if (isNum(i)) { const v = l[toInt(i) - 1]; if (!v) throw new LingoError(`${this.kind}[${toInt(i)}] finns inte (${l.length})`); return v; } const k = str(i).toLowerCase(); return l.find(x => (x as any).name?.toLowerCase() === k); }
  byArg(i: Val): Val { return isNum(i) ? this.l()[toInt(i) - 1] : this.index(i); }
}

let gl: T3.WebGLRenderer | null = null;
function renderer(): T3.WebGLRenderer { if (!gl) { gl = new T3.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); gl.outputColorSpace = T3.LinearSRGBColorSpace; gl.toneMapping = T3.NoToneMapping; gl.autoClear = true; } return gl; }

export class World extends Native {
  readonly ilk = 'member'; models: Model[] = []; lights: Light[] = []; cams: Camera[] = []; shaders: Shader[] = []; textures: Texture[] = []; res: Resource[] = []; defShader!: Shader; view: [number, number] = [320, 240]; bg = new Color(0, 0, 0); private x: Record<string, Val> = {};
  constructor(readonly m: Member) { super(); this.reset(); }
  private reset() { for (const s of this.shaders) s.mat.dispose(); for (const t of this.textures) t.tex.dispose(); this.defShader = new Shader('DefaultShader'); this.models = []; this.lights = []; this.textures = []; this.res = []; this.shaders = [this.defShader]; const c = new Camera('DefaultView', this); c.t.p.set(0, 0, 250); this.cams = [c];
    const am = new Light('UIAmbient', this, 'ambient'), di = new Light('UIDirectional', this, 'directional'); am.color = new Color(63, 63, 63); di.color = new Color(255, 255, 255); di.t.q.copy(euler(new T3.Vector3(-45, 0, 0))); this.lights = [am, di]; }
  private coll(n: string): Coll | null { const l: Record<string, () => Native[]> = { model: () => this.models, light: () => this.lights, camera: () => this.cams, shader: () => this.shaders, texture: () => this.textures, modelresource: () => this.res }; return l[n] ? new Coll(l[n], n) : null; }
  get(n: string): Val {
    const c = this.coll(n); if (c) return c; switch (n) { case 'state': return 4; case 'percentstreamed': return 100; case 'loaded': return 1; case 'width': return this.m.d.w; case 'height': return this.m.d.h; case 'bgcolor': return this.bg; case 'regpoint': return pt(this.m.d.w >> 1, this.m.d.h >> 1); case 'rect': return this.x.rect ?? undefined; }
    return this.x[n] ?? 0;
  }
  set(n: string, v: Val) { if (n === 'bgcolor' && v instanceof Color) this.bg = v; else this.x[n] = v; }
  private name(l: Native[], v: Val): string { const s = str(v); if (l.some(x => (x as any).name.toLowerCase() === s.toLowerCase())) throw new LingoError(`3D-namnet '${s}' används redan`); return s; }
  private kill(l: Native[], v: Val): Val { const i = isNum(v) ? toInt(v) - 1 : l.findIndex(x => (x as any).name.toLowerCase() === str(v).toLowerCase()); if (i < 0 || i >= l.length) return 0; const [o] = l.splice(i, 1); if (o instanceof Node3) { o.attach(null, false); for (const k of [...o.kids]) k.attach(null, true); } return 1; }
  call(n: string, a: Val[]): Val {
    const c = this.coll(n); if (c) return a.length ? c.byArg(a[0]) : c.byArg(1); const add = <N extends Native>(l: N[], o: N) => { l.push(o); return o; };
    switch (n) {
      case 'resetworld': this.reset(); return 1; case 'newtexture': return add(this.textures, new Texture(this.name(this.textures, a[0]), a[2])); case 'newshader': return add(this.shaders, new Shader(this.name(this.shaders, a[0])));
      case 'newmodelresource': return add(this.res, new Resource(this.name(this.res, a[0]), (a[1] as Sym).key, (a[2] as Sym)?.key ?? 'front')); case 'newmodel': return add(this.models, new Model(this.name(this.models, a[0]), this, a[1] instanceof Resource ? a[1] : null));
      case 'newlight': return add(this.lights, new Light(this.name(this.lights, a[0]), this, (a[1] as Sym).key)); case 'newcamera': return add(this.cams, new Camera(this.name(this.cams, a[0]), this));
      case 'deletemodel': return this.kill(this.models, a[0]); case 'deletelight': return this.kill(this.lights, a[0]); case 'deletetexture': return this.kill(this.textures, a[0]); case 'deleteshader': return this.kill(this.shaders, a[0]); case 'deletemodelresource': return this.kill(this.res, a[0]); case 'deletecamera': return this.kill(this.cams, a[0]);
      case 'count': return this.coll((a[0] as Sym).key)?.get('count') ?? 0; case 'registerforevent': case 'unregisterallevents': return 1;
    }
    return super.call(n, a);
  }
  /** Bygger three-scenen från noderna. */
  private scene(): T3.Scene {
    const sc = new T3.Scene(); sc.matrixAutoUpdate = false; const amb = new T3.Vector3(), lp: T3.Vector4[] = [], lc: T3.Vector3[] = [];
    for (const l of this.lights) { if (!l.inWorld) continue; const c = c3(l.color); if (l.type === 'ambient') { amb.add(c); continue; } if (lp.length >= MAXL) continue; const t = l.worldTransform(), d = new T3.Vector3(0, 0, 1).applyQuaternion(t.q); lp.push(l.type === 'directional' ? new T3.Vector4(d.x, d.y, d.z, 0) : new T3.Vector4(t.p.x, t.p.y, t.p.z, 1)); lc.push(c); }
    const done = new Set<Shader>();
    for (const m of this.models) {
      if (!m.res || !m.inWorld || m.visibility === 'none') continue; const o = m.obj, s = m.shader; if (!done.has(s)) { done.add(s); s.sync(m.visibility === 'both' ? T3.DoubleSide : m.res.side); const u = s.mat.uniforms; u.ambLight.value = amb; u.nl.value = lp.length; lp.forEach((p, i) => { u.lp.value[i].copy(p); u.lc.value[i].copy(lc[i]); }); }
      o.geometry = m.res.geometry(); o.material = s.mat; o.matrixAutoUpdate = false; o.matrix.copy(m.matrix()); o.matrixWorld.copy(o.matrix); o.userData.m = m; sc.add(o);
    }
    return sc;
  }
  draw(g: CanvasRenderingContext2D, w: number, h: number, scale: number) {
    this.view = [w, h]; const r = renderer(), pw = Math.max(1, Math.round(w * scale)), ph = Math.max(1, Math.round(h * scale)), c = this.cams[0]; const z = r.getSize(new T3.Vector2()); if (z.x !== pw || z.y !== ph) r.setSize(pw, ph, false);
    r.setClearColor(new T3.Color(this.bg.r / 255, this.bg.g / 255, this.bg.b / 255), 1); r.render(this.scene(), c.setup(w / h)); g.drawImage(r.domElement, 0, 0, w, h);
    g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); for (const o of c.overlays) o.draw(g); g.restore();
  }
  pick(cam: Camera, p: Pt, max: number, detailed: boolean): LList {
    const [w, h] = this.view, rc = new T3.Raycaster(); rc.setFromCamera(new T3.Vector2(num(p.a[0]) / w * 2 - 1, 1 - num(p.a[1]) / h * 2), cam.setup(w / h)); const seen = new Set<Model>(), out: Val[] = [];
    for (const i of rc.intersectObjects(this.scene().children, false)) { const m = i.object.userData.m as Model; if (seen.has(m)) continue; seen.add(m); out.push(detailed ? PL([S('model'), m, S('distance'), F(i.distance), S('isectPosition'), vec(i.point), S('meshID'), 1, S('faceID'), (i.faceIndex ?? 0) + 1]) : m); if (out.length >= max) break; }
    return LL(out);
  }
  str() { return this.m.str(); }
}

class Services extends Native {
  readonly ilk = 'rendererServices'; private r: Val = S('openGL');
  get(n: string): Val { if (n === 'renderer' || n === 'currentrenderer') return this.r; if (n === 'rendererdevicelist') return LL([S('openGL'), S('directX7_0')]); if (n === 'modifiers' || n === 'primitives') return LL([]); return super.get(n); }
  set(n: string, v: Val) { if (n === 'renderer') this.r = v; }
  call(n: string, a: Val[]): Val { if (n === 'gethardwareinfo') return PL([S('present'), 1, S('vendor'), 'WebGL', S('model'), 'three.js', S('version'), '1', S('maxTextureSize'), pt(4096, 4096), S('supportedTextureRenderFormats'), LL([S('rgba8888')]), S('textureUnits'), 8, S('depthBufferRange'), LL([24]), S('colorBufferRange'), LL([32])]); return super.call(n, a); }
}
const services = new Services();
export function install3d() { B.transform = () => new Transform(); seen3d.services = () => services; ext3d.make = m => { if (m.d.type === 'havok') return new Havok(m); m.d.w ??= 320; m.d.h ??= 240; return new World(m); }; }
void (0 as unknown as PList);
