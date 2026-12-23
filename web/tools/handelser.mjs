// Händelseprovet: kör varje gren av varje händelse i Mulle.vst, via spelets egna vägar (rot = händelse med trigger
// eller som ingen annan startar; data längs vägen ställs in så att rätt gren väljs). Kör med snabb klocka:
//   PART=0/6 LIMIT=780 node tools/smoke.mjs 'http://127.0.0.1:5199/?auto&film=Login&snabb=8' utmapp tools/handelser.mjs
// Miljö: PART=i/n (delar per plats), ONLY='#Daisy #Fiona', LIST=fil med "plats händelse svar", NAT=1 (vänta ut platsens
// inledning i stället för att avbryta den), TID=1 (tider per gren). Rapporterar FEL, FAST (kön töms aldrig eller ett ljud
// tar aldrig slut), LÄMNAR (byter plats eller film) och NÅDDES INTE. Kända falsklarm: se CLAUDE.md.
import fs from 'node:fs';
const login = async ({ p, sleep, click }, name = 'Test') => { await sleep(1500); await p.keyboard.type(name, { delay: 60 }); await sleep(200); await click(640, 480); await sleep(1500); };
const D = JSON.parse(fs.readFileSync(new URL('../../extracted/data/Mulle.json', import.meta.url), 'utf8'));
const MS = ['#NotGiven', '#Given', '#Completed', '#GivenNoReverse'];
const qpath = e => { const q = (e['#question'] ?? '').trim(); return /^#(Mission|Div|Plate|Part)\b/.test(q) ? q : null; };
const valueFor = (e, k) => { const path = qpath(e), keys = Object.keys(e['#Answers'] ?? {}); if (!path) return null;
  if (/^[<>]?\d+$/.test(k)) { const n = +k.replace(/[<>]/, ''); return k[0] === '>' ? n + 1 : k[0] === '<' ? n - 1 : n; }
  if (k === '#otherwise') return path.startsWith('#Mission') ? MS.find(m => !keys.includes(m)) ?? '#XX' : 999; return k; };
// Grafen: (plats, händelse, svar) -> startEvent(mål). Mål söks först på samma plats, annars bland de gemensamma (#_00).
const ev = (pl, id) => D[pl]?.['#Events']?.[id] ?? D['#_00']['#Events'][id];
const owner = (pl, id) => D[pl]?.['#Events']?.[id] ? pl : D['#_00']['#Events'][id] ? '#_00' : null;
const into = new Map(); // "pl id" -> [[fromPl, fromId, key]]
for (const [pl, v] of Object.entries(D)) for (const [id, e] of Object.entries(v['#Events'] ?? {})) for (const [k, lines] of Object.entries(e['#Answers'] ?? {}))
  for (const l of [lines].flat()) for (const m of String(l).matchAll(/startEvent\(([^)]*)\)/gi)) for (const t of m[1].match(/#\w+/g) ?? []) {
    const o = owner(pl, t); if (!o) continue; const key = o + ' ' + t; if (!into.has(key)) into.set(key, []); into.get(key).push([pl, id, k]); }
const isRoot = (pl, id) => (ev(pl, id)['#Trigger'] ?? '').trim() !== '' || !into.has(pl + ' ' + id);
// Kortaste väg från en rot till (pl, id) inom samma plats eller via #_00.
const route = (pl, id) => { const seen = new Set([pl + ' ' + id]); let q = [[pl, id, []]];
  while (q.length) { const nq = []; for (const [p0, i0, path] of q) { if (isRoot(p0, i0)) return { root: [p0, i0], path };
    for (const [fp, fi, k] of into.get(p0 + ' ' + i0) ?? []) { const key = fp + ' ' + fi; if (seen.has(key)) continue; seen.add(key); nq.push([fp, fi, [[fp, fi, k], ...path]]); } } q = nq; }
  return null; };
const jobs = [];
for (const [pl, v] of Object.entries(D)) for (const [id, e] of Object.entries(v['#Events'] ?? {})) {
  const keys = Object.keys(e['#Answers'] ?? {}), r = route(pl, id);
  for (const k of (keys.length && qpath(e) ? keys : [keys[0] ?? '0'])) {
    if (!r) { jobs.push({ pl, id, k, none: true }); continue; }
    const sets = [...r.path, [pl, id, k]].map(([p0, i0, k0]) => { const e0 = ev(p0, i0); return qpath(e0) ? [qpath(e0), valueFor(e0, k0)] : null; }).filter(Boolean);
    const at = r.root[0] === '#_00' ? (pl === '#_00' ? '#build' : pl) : r.root[0];
    jobs.push({ pl: at, id, k, start: r.root[1], sets, via: r.path.length });
  }
}
const plates = [...new Set(jobs.map(j => j.pl))].sort(), [pi, pn] = (process.env.PART ?? '0/1').split('/').map(Number);
const load = new Map(plates.map(p => [p, 0])); const own = new Map(); const bins = Array.from({ length: pn }, () => 0);
for (const p of [...plates].sort((a, b) => jobs.filter(j => j.pl === b).length - jobs.filter(j => j.pl === a).length)) { const b = bins.indexOf(Math.min(...bins)); own.set(p, b); bins[b] += jobs.filter(j => j.pl === p).length; }
const redo = process.env.LIST ? new Set(fs.readFileSync(process.env.LIST, 'utf8').trim().split('\n')) : null;
const mine = redo ? jobs.filter(j => redo.has(`${j.pl} ${j.id} ${j.k}`) || redo.has(`#build ${j.id} ${j.k}`)).filter((_, i) => i % pn === pi) : process.env.ONLY ? jobs.filter(j => process.env.ONLY.split(' ').includes(j.pl)) : jobs.filter(j => own.get(j.pl) === pi);
// Upptagen = spelets prioritetskö har något (repliker, mellanbilder som inte går att klicka bort) eller ett ljud som inte slingar spelas.
const busy = () => { const q = mulle.G.g_omullesystem?.p.m_ogfxmanager?.p.m_oeventprioritizer?.p.m_aqueue; return (q?.a?.length ?? 0) + mulle.sound().filter(x => !x.loop && (x.state === 'playing' || x.state === 'loading')).length; };
export default async a => {
  const { p, sleep, ev } = a; const url = p.url(); let stats = { ok: 0, fast: 0, fel: 0, lamnar: 0 }, t0 = Date.now();
  const state = () => ev(b => { const ex = mulle.G.g_omullesystem?.p.m_oplatescodemanager?.p.m_aplateexecutors; return { film: mulle.env.movie, plate: mulle.str(ex?.k?.at(-1)), busy: (0, eval)(b)() }; }, '(' + busy.toString() + ')');
  const start = async () => { await login(a); await p.keyboard.press('Space'); await p.waitForFunction('mulle.env.movie==="Build"', { timeout: 15000 }); await sleep(600); };
  const restart = async () => { await p.goto(url, { waitUntil: 'load' }); await p.waitForFunction('window.mulle && !document.querySelector("#start")', { timeout: 20000 }); await start(); };
  const idle = async (ms, f0) => { const end = Date.now() + ms; let calm = 0; while (Date.now() < end) { await sleep(120); const s = await state(); if (f0 && s.film !== f0) return s; calm = s.busy ? 0 : calm + 1; if (calm >= 3) return s; } return { ...(await state()), stuck: true }; };
  const same = (a, b) => (a ?? '').replace('#', '').toLowerCase() === (b ?? '').replace('#', '').toLowerCase();
  const setd = j => ev(sets => { for (const [p, v] of sets) mulle.run(`setData([${p}], ${v})`); }, j.sets);
  // Sätt tillståndet och gå in på platsen, så att scenen byggs som i riktigt spel. Mulles uttråkningsrepliker stängs av.
  const goto = async (pl, j) => { await ev(() => mulle.run('stopAllEvents()')); if (j) await setd(j); await ev(x => mulle.run(`goPlate(${x})`), pl); let ok = false;
    for (let i = 0; i < 40 && !ok; i++) { await sleep(100); const s = await state(); ok = same(s.plate, pl) && !s.loading; }
    await sleep(400); await ev(() => mulle.run('removeAnimModifier(#Mulle, "CBoredMod")'));
    if (process.env.NAT) { const s = await idle(20000); if (s.stuck) return { ...s, arrived: ok }; } else await ev(() => mulle.run('stopAllEvents()'));
    return { ...(await state()), arrived: ok }; };
  await start(); let cur = null, film0 = 'Build';
  for (const j of mine) {
    if (j.none) { console.log('INGEN VÄG', j.pl, j.id); continue; }
    const tb = Date.now();
    try {
      { const s = await goto(j.pl, j); if (s.stuck) console.log('FAST vid inträde', j.pl, j.id, j.k); if (!s.arrived) console.log('KOM INTE IN', j.pl, s.plate); cur = j.pl; film0 = s.film; }
      const tg = Date.now(); const [l0, e0] = await ev(() => { mulle.log.length = 0; return [0, mulle.errors.length]; });
      await ev(({ sets, start }) => { mulle.run('stopAllEvents()'); for (const [p, v] of sets) mulle.run(`setData([${p}], ${v})`); mulle.run(`startEvent(${start})`); }, j);
      const s = await idle(14000, film0);
      const [log, errs] = await ev(([l, e]) => [mulle.log.slice(l), mulle.errors.slice(e).map(x => x.msg)], [l0, e0]);
      const si = log.findIndex(x => x === 'START EVENT ' + j.id.slice(1)), ans = si >= 0 ? (log.slice(si).find(x => x.startsWith('Answer ')) ?? '').slice(7) : '?';
      const tag = `${j.pl} ${j.id} [${j.k}→${ans}]` + (j.start !== j.id ? ` (från ${j.start})` : '');
      if (process.env.TID) console.log('T', tag, 'inträde', (tg - tb) / 1000, 'händelse', (Date.now() - tg) / 1000, 'logg:', log.filter(x => /^(START EVENT|Answer|Unknown|FEL)/.test(x)).join(' / ').slice(0, 300));
      if (errs.length) { stats.fel++; console.log('FEL', tag, errs.join(' | ').slice(0, 300)); }
      if (process.env.TID) console.log('T', tag, 'kö', await ev(() => mulle.str(mulle.G.g_omullesystem.p.m_ogfxmanager.p.m_oeventprioritizer.p.m_aqueue)));
      if (s.stuck) { stats.fast++; const sp = await ev(() => mulle.sound().filter(x => x.state === 'playing' || x.state === 'loading').map(x => x.key + ':' + x.state).join(',')); console.log('FAST', tag, 'ljud:', sp || '-', 'logg:', log.slice(-4).join(' / ').slice(0, 250)); }
      if (s.film !== film0) { stats.lamnar++; console.log('LÄMNAR', tag, '→ film', s.film); await restart(); cur = null; }
      else if (!same(s.plate, j.pl)) { stats.lamnar++; console.log('LÄMNAR', tag, '→', s.plate); cur = null; }
      if (ans === '?') { stats.ejnadd = (stats.ejnadd ?? 0) + 1; console.log('NÅDDES INTE', tag, 'via', j.start, j.via, 'steg'); }
      if (!errs.length && !s.stuck) stats.ok++;
    } catch (e) { console.log('AVBROTT I', j.pl, j.id, e.message.slice(0, 120)); await restart().catch(() => {}); cur = null; }
  }
  console.log('KLART', mine.length, 'grenar', JSON.stringify(stats), Math.round((Date.now() - t0) / 1000) + ' s', 'platser:', [...new Set(mine.map(j => j.pl))].join(' '));
};
