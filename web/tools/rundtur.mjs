// Rundturen: loggar in, går till varje plats i spelet och kontrollerar att den öppnas utan fel. Skärmbild av varje plats.
//   PART=0/3 LIMIT=110 node tools/smoke.mjs 'http://127.0.0.1:5199/?auto&film=Login' utmapp tools/rundtur.mjs
// PART=i/n kör var n:te plats, så att delarna kan köras samtidigt. Theatre hoppas över: filmen finns inte på skivan. Platser utan vyer (MoonConcert) är tomma i spelets data och besöks aldrig.
import fs from 'node:fs';
const D = JSON.parse(fs.readFileSync(new URL('../../extracted/data/Mulle.json', import.meta.url), 'utf8'));
const [pi, pn] = (process.env.PART ?? '0/1').split('/').map(Number);
const platser = Object.keys(D).filter(k => !/^#(_00|theatre)$/i.test(k) && Object.keys(D[k]['#Views']).length).filter((_, i) => i % pn === pi);
export default async ({ p, sleep, ev, shot, click }) => {
  await sleep(1500); await p.keyboard.type('Test', { delay: 60 }); await sleep(200); await click(640, 480); await sleep(1500);
  await p.keyboard.press('Space'); await p.waitForFunction('mulle.env.movie==="Build"', { timeout: 15000 }); await sleep(600);
  let fel = 0;
  for (const pl of platser) {
    const e0 = await ev(() => mulle.errors.length); await ev(x => { mulle.run('stopAllEvents()'); mulle.run(`goPlate(${x})`); }, pl);
    let nu = ''; for (let i = 0; i < 40; i++) { await sleep(100); nu = await ev(() => mulle.str(mulle.G.g_omullesystem?.p.m_oplatescodemanager?.p.m_aplateexecutors?.k?.at(-1)) ?? ''); if (nu.replace('#', '').toLowerCase() === pl.slice(1).toLowerCase()) break; }
    await sleep(900); await shot(pl.slice(1)); const e = await ev(n => mulle.errors.slice(n).map(x => x.msg), e0);
    if (e.length || nu.replace('#', '').toLowerCase() !== pl.slice(1).toLowerCase()) { fel++; console.log('FEL', pl, 'hamnade i', nu, e.join(' | ')); }
  }
  console.log(`RUNDTUR ${platser.length - fel} av ${platser.length} platser utan fel`);
};
