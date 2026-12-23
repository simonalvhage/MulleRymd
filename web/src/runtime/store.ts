/** Sparar Data-casten (spelare och foton) i IndexedDB. */
import type { CastFile, Member } from './cast';

interface Rec { num: number; name: string; type: string; text?: string; png?: string; w?: number; h?: number; rx?: number; ry?: number }
const db = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('mulle-rymden', 1); r.onupgradeneeded = () => r.result.createObjectStore('cast'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const pngs = new WeakMap<Member, { v: number; s: string }>();
const rec = (m: Member): Rec => {
  const r: Rec = { num: m.d.num, name: m.d.name, type: m.d.type }; if (m.isText) r.text = m.d.text;
  if (m.img) { const c = pngs.get(m); r.png = c && c.v === m.version ? c.s : m.img.canvas().toDataURL(); pngs.set(m, { v: m.version, s: r.png }); r.w = m.w; r.h = m.h; r.rx = m.d.regX; r.ry = m.d.regY; } return r;
};
let queue: Promise<void> = Promise.resolve();
export function saveStore(f: CastFile): Promise<void> {
  const data = { recs: [...f.changed].map(rec), erased: [...f.erased] };
  return (queue = queue.then(async () => { const d = await db(); await req(d.transaction('cast', 'readwrite').objectStore('cast').put(data, 'Data')); d.close(); }).catch(e => console.error('Kunde inte spara', e)));
}
/** Väntar tills alla påbörjade sparningar är klara. */
export const flushStore = (): Promise<void> => queue;
export async function loadStore(f: CastFile): Promise<void> {
  try {
    const d = await db(), v = await req(d.transaction('cast').objectStore('cast').get('Data')) as { recs: Rec[]; erased: number[] } | undefined; d.close(); if (!v) return;
    for (const n of v.erased) { f.members.delete(n); f.erased.add(n); }
    for (const r of v.recs) {
      const m = f.members.get(r.num) ?? f.add(r.type, r.num); m.d.name = r.name; m.d.type = r.type; if (r.text !== undefined) m.setText(r.text);
      if (r.png && m.img) { const im = new Image(); im.src = r.png; await im.decode(); m.img.w = m.d.w = r.w!; m.img.h = m.d.h = r.h!; m.d.regX = r.rx; m.d.regY = r.ry; m.img.canvas().getContext('2d')!.drawImage(im, 0, 0); m.img.version = 1; } m.touch();
    }
    f.reindex();
  } catch (e) { console.error('Kunde inte läsa sparade spel', e); }
}
