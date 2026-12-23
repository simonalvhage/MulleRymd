/**
 * Provläge (?prov eller ?prov=mars): loggar in som "Prov", hoppar över introt och startar ett rymdspel direkt.
 * En panel nere till vänster startar om valfritt spel. Bara för att pröva svårighetsgraden.
 */
import { env } from './runtime/builtins';
import { key, mouse, moveTo } from './runtime/director';

const SPEL: Record<string, [string, string]> = {
  manen: ['Landa på Månen', 'startGame(#Land,[#Plate:#Moon,#Succeeded:[#GoPlate:#Robot],#Failed:[#StartEvent:#LandFailed]])'],
  mars: ['Landa på Mars', 'startGame(#Land,[#Plate:#Mars,#Succeeded:[#GoPlate:#Robot],#Failed:[#StartEvent:#LandFailed]])'],
  merkurius: ['Landa på Merkurius', 'startGame(#Land,[#Plate:#Merc,#Succeeded:[#GoPlate:#Robot],#Failed:[#StartEvent:#LandFailed]])'],
  europa: ['Landa på Europa', 'startGame(#Land,[#Plate:#Europa,#Succeeded:[#GoPlate:#Robot],#Failed:[#StartEvent:#LandFailed]])'],
  asteroider: ['Asteroidfältet', 'setData([#Div, #RocketDestination, #Value], #Europa)\rstartGame(#Asteroids,[#Succeeded:[#StartEvent:#GameAsteroidsEuropaSucceeded],#Failed:[#StartEvent:#GameAsteroidsFailed]])'],
};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const tryck = (k: string, code: string) => { key(new KeyboardEvent('keydown', { key: k, code }), true); key(new KeyboardEvent('keyup', { key: k, code }), false); };

export async function provlage(val: string, run: (s: string) => void) {
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:8px;bottom:8px;display:flex;flex-direction:column;gap:4px;font:13px Verdana,sans-serif;z-index:9';
  let upptagen = false;
  const starta = async (id: string) => {
    if (upptagen) return; upptagen = true;
    // Resmålet #Prov har ingen händelse, så resescenen öppnas utan filmer och mellanbilder.
    run('setData([#Div, #RocketDestination, #Value], #Prov)'); run('goPlate(#SpaceTravel)'); await sleep(900);
    for (const rad of SPEL[id][1].split('\r')) run(rad);
    upptagen = false;
  };
  for (const [id, [namn]] of Object.entries(SPEL)) {
    const b = document.createElement('button'); b.textContent = namn; b.tabIndex = -1;
    b.style.cssText = 'padding:4px 8px;border:0;border-radius:6px;background:#ffd21fcc;cursor:pointer;text-align:left';
    b.onmousedown = e => e.preventDefault();   // fokus stannar inte på knappen, så mellanslag går till spelet
    b.onclick = () => void starta(id);
    panel.append(b);
  }
  const hjalp = document.createElement('div'); hjalp.style.cssText = 'color:#fff;opacity:.75;max-width:170px';
  hjalp.textContent = 'Piltangenter styr, upp = motor. Mellanslag = stråle / hoppa över tal.';
  panel.append(hjalp);
  // Logga in och hoppa över introt.
  for (let i = 0; i < 100 && env.movie !== 'Login'; i++) await sleep(100);
  await sleep(1500);
  for (const c of 'Prov') tryck(c, 'Key' + c.toUpperCase());
  await sleep(200); moveTo(640, 480); mouse(true); mouse(false);
  for (let i = 0; i < 60 && env.movie !== 'Build'; i++) { await sleep(500); if (i % 3 === 2) tryck(' ', 'Space'); }
  await sleep(800);
  document.body.append(panel);
  await starta(val in SPEL ? val : 'manen');
}
