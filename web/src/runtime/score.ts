/**
 * Uppspelning av scoren, bildruta för bildruta. Bara startmenyn (LbMenu) och eftertexterna (credits) behöver det:
 * huvudspelet styrs av skript i bildruta 1. Data: assets/data/scores.json (tools/export_scores.py).
 *
 * Ordningen per bildruta följer Director: (ny bildruta: sprites, beginSprite, prepareFrame) enterFrame, ritning,
 * exitFrame och sedan nästa bildruta, eller den som go() valde. Tempokanalen kan hålla kvar en bildruta en viss tid
 * eller tills någon klickar.
 */
import { speed } from './speed';
import { B, env, input, lingoValue } from './builtins';
import { Member, castLibs, findMember } from './cast';
import { callOn } from './ops';
import { clock, sprites } from './sprite';
import { Inst, LL, PList, Sym, Val, isNum, str, toInt } from './values';

type Ref = [number, number, number];
type Spr = [number, number, number, number, number, number, number, number, number, number, number];   // castLib, medlem, ink (0x80 = sträckt), x, y, bredd, höjd, blend, förgrund, bakgrund, spann
interface Frame { script: Ref | null; tempo: number; sound: Ref | null; sprites: Record<string, Spr> }
interface Span { start: number; end: number; ch: number; behaviors: [number, number, string | null][] }
export interface ScoreData { fps: number; frames: Frame[]; labels: [number, string][]; spans: Record<string, Span> }

export const scores = new Map<string, ScoreData>();
const SOUND = 2;   // scorens ljudkanal (kanal 3 i filen) är ljudkanal 2

class Player {
  frame = 1; private entering = true; private next: number | null = null; private until = 0; private click = false;
  /** Kanal (0 = bildrutans skript) -> spannet och dess beteenden. */
  private live = new Map<number, { span: number; rec: string; insts: Inst[] }>();
  private sound = 0; private inside = new Set<number>();
  private t0 = performance.now(); private loaded = false;
  constructor(readonly d: ScoreData) {}
  /** Alla medlemmar scoren visar. */
  members(): Member[] { const s = new Set<Member>(); for (const f of this.d.frames) for (const r of Object.values(f.sprites)) s.add(findMember(r[1], r[0])); return [...s]; }
  /** Håller kvar början tills scorens bilder är laddade (högst 8 s), så att animationer inte hackar och halkar efter ljudet. */
  holding(): boolean {
    if (this.loaded) return false; const ms = this.members(); ms.forEach(m => m.preload());
    if (ms.some(m => !m.ready) && performance.now() - this.t0 < 8000) return true;
    this.loaded = true; return false;
  }

  label(name: string): number | null { const l = this.d.labels.find(x => x[1].toLowerCase() === name.toLowerCase()); return l ? l[0] : null; }
  /** go(...) inom filmen. Ger false om målet inte finns här (då är det ett filmbyte). */
  go(v: Val): boolean {
    const L = this.d.labels.map(x => x[0]).sort((a, b) => a - b);
    let f: number | null = null;
    if (isNum(v)) f = toInt(v);
    else if (v instanceof Sym) {
      const k = v.key.toLowerCase(), cur = L.filter(x => x <= this.frame).pop() ?? 1;
      if (k === 'next') f = L.find(x => x > this.frame) ?? this.frame; else if (k === 'previous') f = L.filter(x => x < cur).pop() ?? cur; else if (k === 'loop') f = cur; else return false;
    } else f = this.label(str(v));
    if (f === null) return false;
    this.next = Math.max(1, Math.min(this.d.frames.length, f)); return true;
  }

  private send(insts: Inst[], h: string, a: Val[] = []): boolean { let any = false; for (const i of insts) if (i.owner(h)) { any = true; callOn(i, h, a); } return any; }
  private all(): Inst[] { return [...this.live.entries()].sort((a, b) => b[0] - a[0]).flatMap(([, v]) => v.insts); }
  private make(ch: number, sp: Span): Inst[] {
    const out: Inst[] = [];
    for (const [lib, num, par] of sp.behaviors) {
      const s = castLibs[lib - 1]?.file.scripts.get(num); if (!s) continue;   // LbMenu pekar på en medlem 16 som inte är något skript
      const i = new Inst(s); i.p.spritenum = ch;
      if (par) { const p = lingoValue(par); if (p instanceof PList) for (let k = 0; k < p.k.length; k++) i.p[(p.k[k] instanceof Sym ? (p.k[k] as Sym).key : str(p.k[k])).toLowerCase()] = p.v[k]; }
      out.push(i);
    }
    return out;
  }

  /** Går in i bildrutan om den är ny och skickar enterFrame. */
  enter() {
    if (this.entering) {
      this.entering = false; const fr = this.d.frames[this.frame - 1], born: Inst[] = [];
      const want = new Map<number, [number, string]>();
      if (fr.script) want.set(0, [fr.script[2], '']);
      for (const [k, r] of Object.entries(fr.sprites)) want.set(+k, [r[10], JSON.stringify(r)]);
      for (const [ch, v] of [...this.live]) if (!want.has(ch) || want.get(ch)![0] !== v.span) {
        this.send(v.insts, 'endsprite'); this.live.delete(ch);
        if (ch > 0) { const s = sprites[ch]; if (!s.puppet) { s.setMember(0); s.scripts = LL([]); s.ow = s.oh = null; } }
      }
      for (const [ch, [span, rec]] of want) {
        const old = this.live.get(ch);
        if (ch > 0 && (!old || old.rec !== rec) && !sprites[ch].puppet) {
          const r = fr.sprites[ch], s = sprites[ch];
          s.setMember(findMember(r[1], r[0])); s.x = r[3]; s.y = r[4]; s.ink = r[2] & 0x3F; s.blend = r[7];
          if (r[2] & 0x80) { s.ow = r[5]; s.oh = r[6]; } else s.ow = s.oh = null;   // bara sträckta sprites får scorens storlek
        }
        if (old) { old.rec = rec; continue; }
        const sp = this.d.spans[String(span)], insts = sp ? this.make(ch, sp) : [];
        this.live.set(ch, { span, rec, insts }); born.push(...insts); if (ch > 0) sprites[ch].scripts = LL(insts);
      }
      const snd = fr.sound ? fr.sound[2] || -1 : 0;
      if (snd !== this.sound) { const c = B.sound([SOUND], 0) as { play(m: Val): void; stop(): void }; if (fr.sound) c.play(findMember(fr.sound[1], fr.sound[0])); else c.stop(); this.sound = snd; }
      const t = fr.tempo; this.click = t === -128; this.until = t < 0 && t >= -60 ? speed.now() + -t * 1000 : 0;
      if (t > 0) env.tempo = t;
      this.send(born, 'beginsprite');
    }
    this.hover();
    if (!this.waiting()) { this.send(this.all(), 'prepareframe'); this.send(this.all(), 'enterframe'); }
  }
  private waiting() { return this.next === null && (this.click || speed.now() < this.until); }
  /** exitFrame och vidare till nästa bildruta. */
  exit() {
    if (this.waiting()) return;
    this.send(this.all(), 'exitframe');
    const n = this.next ?? (this.frame >= this.d.frames.length ? 1 : this.frame + 1); this.next = null;
    if (n !== this.frame) { this.frame = n; this.entering = true; } else this.entering = false;
    this.click = false; this.until = 0;
  }

  /** Översta aktiva sprite (en med beteenden) under muspekaren; sprites utan skript släpper igenom musen som i Director.
   *  Matte-ink räknar konturen, som intersects. */
  private top(): number { let best = 0, z = -Infinity; for (const s of sprites) if (s.n > 0 && this.live.get(s.n)?.insts.length && s.visible && s.member.d.type !== 'empty' && s.locZ >= z && s.hit(input.x, input.y)) { best = s.n; z = s.locZ; } return best; }
  private hover() {
    const t = this.top();
    for (const ch of [...this.inside]) if (ch !== t) { this.inside.delete(ch); this.send(this.live.get(ch)?.insts ?? [], 'mouseleave'); }
    if (t && !this.inside.has(t) && this.live.has(t)) { this.inside.add(t); this.send(this.live.get(t)!.insts, 'mouseenter'); }
    if (t) this.send(this.live.get(t)?.insts ?? [], 'mousewithin');
  }
  /** Musklick: först den översta spriten, sedan bildrutans skript. Ger false om ingen tog hand om det. */
  mouse(down: boolean): boolean {
    const h = down ? 'mousedown' : 'mouseup'; if (!down && this.click) this.click = false;
    const t = this.top(); if (t && this.send(this.live.get(t)?.insts ?? [], h)) return true;
    return this.send(this.live.get(0)?.insts ?? [], h);
  }
}

export let player: Player | null = null;
export function startScore(movie: string) {
  const d = [...scores].find(([k]) => k.toLowerCase() === movie.toLowerCase())?.[1];
  player = d ? new Player(d) : null; env.tempo = d?.fps || 24;
}
void clock;
