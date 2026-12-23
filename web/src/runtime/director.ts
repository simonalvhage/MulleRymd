/** Laddar filmer och casts, driver bildrutor och skickar vidare mus och tangentbord. */
import { scriptModules } from '../generated';
import { B, DIR, MOVIES, Abort, R, callMovie, env, files, input, invalidate, lingoValue, say, soundNames, stopChans } from './builtins';
import { BASE, CastFile, CastLib, MData, Member, castFiles, castHooks, castLibs } from './cast';
import { pending } from './image';
import { G, mc } from './ops';
import { audio, stopAllSounds } from './sound';
import { speed } from './speed';
import { clock, drawCursor, forceLoad, render, resetCursor, sprites, stageImg, visibleReady } from './sprite';
import { loadStore, saveStore } from './store';
import { install3d } from './w3d';
import { player, scores, startScore, type ScoreData } from './score';
import { F, Inst, LList, PL, Rc, S, ScriptDef, Val, str } from './values';

interface Manifest { casts: Record<string, MData[]>; movies: Record<string, { name: string; file: string }[]>; sounds: string[]; durations: Record<string, [number, number, number]>; ini: string }
let man: Manifest; let next: string | null = null; let running = false; let starting = false;
export const errors: { msg: string; n: number; stack: string }[] = [];
export const state = { fatal: '', movies: 0 };

export function guard<X>(what: string, f: () => X): X | undefined {
  try { return f(); } catch (e) {
    if (e instanceof Abort) return; const m = `${what}: ${(e as Error).message}`, o = errors.find(x => x.msg === m); if (o) { o.n++; return; }
    errors.push({ msg: m, n: 1, stack: String((e as Error).stack) }); console.error('[Lingo]', m, e); say('FEL ' + m);
  }
}
const keyOf = (path: string, movie: string): string | null => {
  const b = (path.split(/[\\/:]/).pop() ?? '').replace(/\.(cxt|cst|dxr|dir)$/i, '').toLowerCase(); if (!b) return Object.keys(man.casts).find(k => k.toLowerCase() === movie.toLowerCase() + '_dxr') ?? null;
  return Object.keys(man.casts).find(k => k.toLowerCase() === b + '_cxt' || k.toLowerCase() === b + '_cst') ?? null;
};
/** 3D-vyn i originalet täckte muspekaren och ritade en egen. Här ligger pekaren alltid överst, så kopian göms. */
function hideCursorCopy(d: ScriptDef) {
  const org = d.h.setcursoroverlay; if (!org) return;
  d.h.setcursoroverlay = function (this: Val, ...a: Val[]) { const r = org.apply(this, a); mc(a[0].p.m_osp3dcursor, 'setblend', [0]); return r; };
}
/** Bilkartans rutor laddas först när de syns. Här laddas de som ligger strax utanför bild i förväg, så att ingen ruta visas tom. */
function preloadNearTiles(d: ScriptDef) {
  const org = d.h.hframe; if (!org) return; const MARGIN = 300;
  d.h.hframe = function (this: Val, ...a: Val[]) {
    const r = org.apply(this, a), p = (this as Inst).p, m = p.m_mbpic, box = p.m_rctonmap as Rc;
    const gc = (G.g_odir as Inst | undefined)?.p.m_ogfxconverter as Inst | undefined, v = gc?.p.m_rctcurrentlyvisiblemaparea as Rc | undefined;
    if (m instanceof Member && !m.ready && box instanceof Rc && v instanceof Rc && box.r >= v.l - MARGIN && box.l <= v.r + MARGIN && box.b >= v.t - MARGIN && box.t <= v.b + MARGIN) m.preload();
    return r;
  };
}
function open(key: string): CastFile {
  let f = castFiles.get(key); if (f) return f; const mod = scriptModules[key], defs = (mod ? mod(R) : []) as ScriptDef[];
  for (const d of defs) { const n = d.name.toLowerCase(); if (n === 'csolarsystem') hideCursorCopy(d); else if (n === 'cmappic') preloadNearTiles(d); }
  f = new CastFile(key, structuredClone(man.casts[key] ?? []), defs); castFiles.set(key, f); return f;
}
castHooks.open = p => { const k = keyOf(p, env.movie); return k ? open(k) : p.toLowerCase().includes('empty') || p.toLowerCase().includes('sound') ? emptyFile() : null; };
castHooks.changed = invalidate; castHooks.save = f => { void saveStore(f); };
let empty: CastFile | null = null; const emptyFile = () => (empty ??= new CastFile('empty', [], []));

function loadMovie(name: string) {
  const mk = Object.keys(man.movies).find(k => k.toLowerCase() === name.toLowerCase()); if (!mk) { say('Filmen finns inte: ' + name); console.error('Filmen finns inte:', name); return; }
  if (running) guard('stopMovie', () => callMovie('stopmovie'));
  running = true; state.movies++; for (const s of sprites) s.wipe(); stageImg.v?.clear(); stopChans();
  env.movie = mk; castLibs.length = 0;
  for (const c of man.movies[mk]) { const k = keyOf(c.file, mk); castLibs.push(new CastLib(c.name, MOVIES + (c.file || mk), k ? open(k) : emptyFile())); }
  invalidate(); starting = true; startScore(mk); if (player) resetCursor(); guard('prepareMovie', () => callMovie('preparemovie'));
}
/** go(1, film) byter film direkt; prepareMovie körs innan go returnerar. */
env.go = m => loadMovie(m.split(/[\\/:]/).pop()!.replace(/\.(dir|dxr)$/i, ''));
/** halt/quit: originalet avslutades här. Spelet stannar, och main.ts laddar om sidan. */
export const quitHooks = { onQuit: (): void => {} };
let halted = false;
env.quit = () => { if (halted) return; halted = true; stopChans(); stopAllSounds(); quitHooks.onQuit(); };
env.frame = () => player?.frame ?? 1;
env.goFrame = v => !!player && player.go(v);
env.soundUrl = (m: Member) => (m.d.src ? BASE + 'snd/' + m.d.src : null);

/** En bildruta: byt film om det begärts, kör enterFrame och rita. */
export function step(draw = true) {
  if (next) { const n = next; next = null; loadMovie(n); }
  if (starting) { starting = false; guard('startMovie', () => callMovie('startmovie')); }
  if (halted) return;
  clock.tick++; { const now = speed.now(); for (const s of sprites) s.advanceFlash(now); }
  const g = G['g_ogeneral']; if (g instanceof Inst) guard('enterFrame', () => mc(g, 'enterframe', []));
  if (player?.holding()) { if (draw) { render(); drawCursor(); } return; }
  if (player) guard('enterFrame', () => player!.enter());
  if (clock.tick % 240 === 0) for (const f of castFiles.values()) for (const m of f.members.values()) if (m.img && m.img.lastUsed < clock.tick - 1500) m.img.unload();
  if (draw) { render(); drawCursor(); }
  if (player && !halted) guard('exitFrame', () => player!.exit());
}
let last = 0, acc = 0, waited = 0;
export function frame(now: number) {
  const dt = Math.min(200, now - last); last = now; acc += dt * speed.factor; const len = 1000 / env.tempo;
  if (acc < len) return;
  if (!visibleReady() && waited < 8000) { forceLoad(); waited += dt; acc = len; return; }
  waited = 0;
  const n = Math.min(speed.factor, Math.floor(acc / len)); for (let i = 0; i < n; i++) { acc -= len; step(i === n - 1); }
  acc = Math.min(acc, len);
}

// --- inmatning ---
const CODES: Record<string, number> = { KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyH: 4, KeyG: 5, KeyZ: 6, KeyX: 7, KeyC: 8, KeyV: 9, KeyB: 11, KeyQ: 12, KeyW: 13, KeyE: 14, KeyR: 15, KeyY: 16, KeyT: 17, Digit1: 18, Digit2: 19, Digit3: 20, Digit4: 21, Digit6: 22, Digit5: 23, Equal: 24, Digit9: 25, Digit7: 26, Minus: 27, Digit8: 28, Digit0: 29, BracketRight: 30, KeyO: 31, KeyU: 32, BracketLeft: 33, KeyI: 34, KeyP: 35, Enter: 36, KeyL: 37, KeyJ: 38, Quote: 39, KeyK: 40, Semicolon: 41, Backslash: 42, Comma: 43, Slash: 44, KeyN: 45, KeyM: 46, Period: 47, Tab: 48, Space: 49, Backspace: 51, Escape: 53, NumpadEnter: 76, F1: 122, F2: 120, F3: 99, F4: 118, F5: 96, Home: 115, PageUp: 116, Delete: 117, End: 119, PageDown: 121, ArrowLeft: 123, ArrowRight: 124, ArrowDown: 125, ArrowUp: 126 };
const mods = (e: MouseEvent | KeyboardEvent) => { input.shift = e.shiftKey; input.ctrl = e.ctrlKey; input.alt = e.altKey; input.meta = e.metaKey; };
export function mouse(down: boolean, right = false) { if (right) { input.rdown = down; return; } input.down = down; if (halted) return; guard(down ? 'mouseDown' : 'mouseUp', () => { if (!player?.mouse(down)) callMovie(down ? 'mousedown' : 'mouseup'); }); }
export function moveTo(x: number, y: number) { input.x = Math.round(x); input.y = Math.round(y); }
export function key(e: KeyboardEvent, down: boolean): boolean {
  mods(e); const c = CODES[e.code]; if (c === undefined) return false; const rep = input.keys.has(c); if (down) input.keys.add(c); else input.keys.delete(c); input.code = c; input.key = e.key.length === 1 ? e.key : e.key === 'Enter' ? '\r' : e.key === 'Backspace' ? '\b' : '';
  if (down) {
    const ed = sprites.find(s => s.member.isText && (s.scripts.a.length > 0 || s.editable || s.member.extra.editable === 1));
    if (ed) { input.passed = null; for (const o of ed.scripts.a) guard('keyDown', () => { if (o instanceof Inst && o.owner('keydown')) mc(o, 'keydown', []); }); if ((input.passed as boolean | null) === false) return true; edit(ed.member, e); }
    if (rep) return true;
  }
  const g = G['g_ogeneral']; if (g instanceof Inst) guard(down ? 'keyDown' : 'keyUp', () => mc(g, down ? 'keydown' : 'keyup', [])); return true;
}
function edit(m: Member, e: KeyboardEvent) { const t = str(m.d.text ?? ''); if (e.key === 'Backspace') m.setText(t.slice(0, -1)); else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) m.setText(t + e.key); }
/** Släpper alla tangenter, t.ex. när fönstret tappar fokus. */
export function releaseAll() { if (input.keys.size) { input.keys.clear(); const g = G['g_ogeneral']; if (g instanceof Inst) guard('keyUp', () => mc(g, 'keyup', [])); } if (input.down) mouse(false); }

export async function boot(first = 'LbMenu') {
  install3d();
  man = await (await fetch(BASE + 'manifest.json')).json(); audio.info = man.durations; for (const s of man.sounds) { audio.files.set(s.toLowerCase(), s); soundNames.push(s); }
  await Promise.all(['Mulle', 'Data', 'MapEarthCar', 'MapEuropaCar', 'MapMarsCar', 'MapMercCar', 'MapMoonCar'].map(async n => { const r = await fetch(`${BASE}data/${n}.vst`); if (r.ok) files.vst.set(n.toLowerCase() + '.vst', await r.arrayBuffer()); else console.error('Saknas', n); }));
  const sc = await fetch(BASE + 'data/scores.json'); if (sc.ok) for (const [k, v] of Object.entries(await sc.json() as Record<string, ScoreData>)) scores.set(k, v);
  const so = await fetch(BASE + 'data/SolarSystem.txt'); if (so.ok) files.text.set('solarsystem.txt', new TextDecoder('windows-1252').decode(await so.arrayBuffer()));
  files.text.set('mullerymd.ini', man.ini); const l = man.ini.indexOf('=['); G['g_paini'] = l >= 0 ? lingoValue(man.ini.slice(l + 1).split(/\r|\n/)[0]) : PL([]);
  G['g_papaths'] = PL([S('Save'), DIR + 'Data\\', S('VST'), DIR + 'Data\\', S('Plugins'), DIR + 'Plugins\\', S('Sound'), DIR + 'Sound\\']);
  await loadStore(open(Object.keys(man.casts).find(k => k.startsWith('Data'))!)); next = first;
  warmScore(first);
}
/** Börjar ladda en scorefilms bilder i förväg, t.ex. medan startknappen visas. */
function warmScore(movie: string) {
  const d = [...scores].find(([k]) => k.toLowerCase() === movie.toLowerCase())?.[1], libs = man.movies[movie]; if (!d || !libs) return;
  for (const f of d.frames) for (const r of Object.values(f.sprites)) { const k = keyOf(libs[r[0] - 1]?.file ?? '', movie); if (k) open(k).members.get(r[1])?.preload(); }
}
export const jump = (m: string) => { next = m; };
void B; void F; void pending; void stopAllSounds; type _ = LList | Val; 
