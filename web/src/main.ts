import { speed } from './runtime/speed';
import { boot, errors, frame, guard, jump, key, mouse, moveTo, quitHooks, releaseAll, step } from './runtime/director';
import { flushStore } from './runtime/store';
import { audio, soundState } from './runtime/sound';
import { STAGE_H, STAGE_W, render, screen, sprites } from './runtime/sprite';
import { callMovie, env, input, lingoValue, log } from './runtime/builtins';
import { G } from './runtime/ops';
import { str } from './runtime/values';
import * as cast from './runtime/cast';

const cv = document.querySelector<HTMLCanvasElement>('#stage')!, cur = document.querySelector<HTMLCanvasElement>('#cursor')!, start = document.querySelector<HTMLButtonElement>('#start')!;
let css = 1;
function resize() {
  css = Math.min(innerWidth / STAGE_W, innerHeight / STAGE_H); const d = Math.min(2, css * devicePixelRatio);
  cv.style.width = `${STAGE_W * css}px`; cv.style.height = `${STAGE_H * css}px`; cv.width = Math.round(STAGE_W * d); cv.height = Math.round(STAGE_H * d);
  screen.g = cv.getContext('2d', { alpha: false })!; screen.scale = cv.width / STAGE_W; screen.cursor = cur; screen.cursorKey = '?'; render();
}
function place(e: PointerEvent) { const r = cv.getBoundingClientRect(); moveTo((e.clientX - r.left) / css, (e.clientY - r.top) / css); moveCursor(); }
function moveCursor() { const r = cv.getBoundingClientRect(), k = css / screen.scale; cur.style.transform = `translate(${r.left + (input.x - Number(cur.dataset.rx ?? 0)) * css}px,${r.top + (input.y - Number(cur.dataset.ry ?? 0)) * css}px) scale(${k})`; }
addEventListener('resize', resize);
addEventListener('pointermove', place);
cv.addEventListener('pointerdown', e => { place(e); cv.setPointerCapture(e.pointerId); if (e.button === 0) mouse(true); else mouse(true, true); });
cv.addEventListener('pointerup', e => { place(e); mouse(false, e.button !== 0); });
cv.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => { if (e.metaKey || start.isConnected) return; if (key(e, true)) e.preventDefault(); });
addEventListener('keyup', e => { if (!start.isConnected) key(e, false); });
addEventListener('blur', releaseAll);

const q = new URLSearchParams(location.search); env.log = q.has('log');
if (q.has('snabb')) speed.factor = Math.max(1, Math.min(16, Number(q.get('snabb')) || 8)); // provläge för robotspelaren
const loop = (t: number) => { requestAnimationFrame(loop); guard('bildruta', () => { frame(t); moveCursor(); }); };
/** Felsökning från konsolen: mulle.run('goPlate(#Lab)'), mulle.errors */
Object.assign(window, { mulle: { errors, log, sprites, input, G, step, jump, str, cast, env, sound: soundState, value: lingoValue, mouse, moveTo, run: (s: string) => { guard('run', () => callMovie('run', [s])); } } });
resize();
env.openURL = u => { window.open(u, '_blank', 'noopener'); };
// halt: originalet stängdes, och nästa start blev alltid ren. Här laddas sidan om (efter att sparningarna är klara),
// så att inget från förra omgången ligger kvar. Då visas startknappen igen.
quitHooks.onQuit = () => { void flushStore().finally(() => { location.href = location.pathname; }); };
await boot(q.get('film') ?? (q.has('prov') ? 'Login' : 'LbMenu'));
start.disabled = false; start.textContent = 'Starta';
const begin = () => { void audio.init().resume(); start.remove(); document.body.classList.add('spelar'); requestAnimationFrame(loop); };
start.onclick = begin; if (q.has('auto')) begin();
if (q.has('prov')) { const v = q.get('prov') ?? ''; const go = () => void import('./provspel').then(m => m.provlage(v, s => (window as any).mulle.run(s))); if (start.isConnected) start.addEventListener('click', go, { once: true }); else go(); }
