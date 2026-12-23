/** Lingo-strängar: char/word/item/line. Alla index är 1-baserade. */
export type ChunkKind = 'char' | 'word' | 'item' | 'line';
export const chunkState = { delim: ',' };
type Span = [number, number];

export function spans(s: string, kind: ChunkKind): Span[] {
  if (kind === 'char') { const r: Span[] = []; for (let i = 0; i < s.length; i++) r.push([i, i + 1]); return r; }
  const out: Span[] = [];
  if (kind === 'word') { const re = /[^\s\x00-\x20\u00a0]+/g; let m; while ((m = re.exec(s))) out.push([m.index, m.index + m[0].length]); return out; }
  if (kind === 'line') { let st = 0; const re = /\r\n|\r|\n/g; let m; while ((m = re.exec(s))) { out.push([st, m.index]); st = m.index + m[0].length; } out.push([st, s.length]); return s === '' ? [[0, 0]] : out; }
  const d = chunkState.delim; let st = 0;
  for (;;) { const i = d ? s.indexOf(d, st) : -1; if (i < 0) break; out.push([st, i]); st = i + d.length; }
  out.push([st, s.length]); return out;
}
export const countChunks = (s: string, k: ChunkKind) => (k === 'char' ? s.length : s === '' ? 0 : spans(s, k).length);

function range(s: string, k: ChunkKind, a: number, b: number): Span | null {
  if (k === 'char') { const x = Math.max(a, 1), y = Math.min(b, s.length); return x > y ? null : [x - 1, y]; }
  const sp = spans(s, k); const x = Math.max(a, 1), y = Math.min(b, sp.length);
  return x > y ? null : [sp[x - 1][0], sp[y - 1][1]];
}
export function getChunk(s: string, k: ChunkKind, a: number, b = a): string { const r = range(s, k, a, b); return r ? s.slice(r[0], r[1]) : ''; }

export function putChunk(s: string, k: ChunkKind, a: number, b: number, v: string, mode: string): string {
  let r = range(s, k, a, b);
  if (!r) {                       // fyll på med avgränsare
    if (k === 'char') { r = a < 1 ? [0, 0] : [s.length, s.length]; }
    else {
      const d = k === 'line' ? '\r' : k === 'item' ? chunkState.delim : ' ', have = countChunks(s, k) || (k === 'word' ? 0 : 1);
      if (a > have) s += d.repeat(a - have);
      r = [s.length, s.length];
    }
  }
  if (mode === 'after') return s.slice(0, r[1]) + v + s.slice(r[1]);
  if (mode === 'before') return s.slice(0, r[0]) + v + s.slice(r[0]);
  return s.slice(0, r[0]) + v + s.slice(r[1]);
}
export function delChunk(s: string, k: ChunkKind, a: number, b = a): string {
  const r = range(s, k, a, b); if (!r) return s;
  let [x, y] = r;
  if (k !== 'char') {
    const sp = spans(s, k), last = Math.min(b, sp.length);
    if (last < sp.length) y = sp[last][0]; else if (a > 1) x = sp[Math.max(a, 1) - 2][1];
  }
  return s.slice(0, x) + s.slice(y);
}
