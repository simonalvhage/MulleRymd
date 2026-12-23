/** Text- och fältmedlemmar: radbrytning, mätning och ritning. */
export interface TStyle { font: string; size: number; color: string; bold: boolean; italic: boolean; asc: number; desc: number }
export interface TextInfo { text: string; w: number; styles: TStyle[]; runs: [number, number][]; align: 'left' | 'center' | 'right'; wrap?: boolean }
interface Seg { s: string; x: number; st: TStyle }
export interface TLine { start: number; end: number; y: number; h: number; asc: number; w: number; x: number; segs: Seg[] }

const mctx = () => (mctx.c ??= document.createElement('canvas').getContext('2d')!); mctx.c = null as CanvasRenderingContext2D | null;
const family = (f: string) => { const n = f.replace(/\*/g, '').trim(), l = n.toLowerCase(); if (l.startsWith('verdana')) return 'Verdana, Geneva, sans-serif'; if (/lcd|led|liquid|crystal|matrix|micr|justov|keypunch/.test(l)) return '"Courier New", monospace'; if (l === 'courier') return '"Courier New", Courier, monospace'; if (l === 'wide latin') return 'Georgia, serif'; return `"${n}", Arial, Helvetica, sans-serif`; };
export const fontOf = (s: TStyle) => `${s.italic ? 'italic ' : ''}${s.bold || /bold/i.test(s.font) ? 'bold ' : ''}${s.size}px ${family(s.font)}`;
export const defaultStyle = (): TStyle => ({ font: 'Arial', size: 12, color: '#000000', bold: false, italic: false, asc: 12, desc: 3 });

export function layout(t: TextInfo): TLine[] {
  const g = mctx(), out: TLine[] = [], base = t.styles.length ? t.styles : [defaultStyle()], runs = t.runs.length ? t.runs : [[0, 0] as [number, number]], s = t.text;
  const styleAt = (i: number) => { let k = runs[0][1]; for (const r of runs) { if (r[0] <= i) k = r[1]; else break; } return base[k] ?? base[0]; };
  const width = (a: number, b: number) => { let w = 0, i = a; while (i < b) { const st = styleAt(i); let j = i + 1; while (j < b && styleAt(j) === st) j++; g.font = fontOf(st); w += g.measureText(s.slice(i, j)).width; i = j; } return w; };
  let y = 0;
  const emit = (a: number, b: number, end: number) => {
    let vis = b; while (vis > a && s[vis - 1] === ' ') vis--;
    const segs: Seg[] = []; let x = 0, i = a, asc = 0, desc = 0;
    while (i < b) { const st = styleAt(i); let j = i + 1; while (j < b && styleAt(j) === st) j++; g.font = fontOf(st); segs.push({ s: s.slice(i, j), x, st }); x += g.measureText(s.slice(i, j)).width; asc = Math.max(asc, st.asc); desc = Math.max(desc, st.desc); i = j; }
    if (!segs.length) { const st = styleAt(Math.min(a, Math.max(0, s.length - 1))); asc = st.asc; desc = st.desc; }
    const vw = width(a, vis), ox = t.align === 'center' ? (t.w - vw) / 2 : t.align === 'right' ? t.w - vw : 0;
    out.push({ start: a, end, y, h: asc + desc, asc, w: vw, x: ox, segs }); y += asc + desc;
  };
  let p = 0;
  for (const para of s.split(/\r\n|\r|\n/)) {
    const a0 = p, e0 = p + para.length; let a = a0, brk = -1;
    if (t.wrap !== false) for (let i = a0; i < e0; i++) {
      if (s[i] === ' ' || s[i] === '-') { if (width(a, i + (s[i] === '-' ? 1 : 0)) <= t.w) { brk = i + 1; continue; } if (brk < 0) brk = i + 1; emit(a, brk, brk); a = brk; brk = i + 1 > a ? i + 1 : -1; }
    }
    if (t.wrap !== false && brk > a && brk < e0 && width(a, e0) > t.w) { emit(a, brk, brk); a = brk; }
    emit(a, e0, e0 + 1); p = e0 + 1;
  }
  return out;
}
export const textHeight = (l: TLine[]) => (l.length ? l[l.length - 1].y + l[l.length - 1].h : 0);
export function drawText(g: CanvasRenderingContext2D, ls: TLine[], color?: string) {
  g.textBaseline = 'alphabetic';
  for (const l of ls) for (const q of l.segs) { g.font = fontOf(q.st); g.fillStyle = color ?? q.st.color; g.fillText(q.s, l.x + q.x, l.y + l.asc); }
}
export function charPos(ls: TLine[], i: number): [number, number] { const g = mctx(); for (const l of ls) if (i < l.end || l === ls[ls.length - 1]) { let n = i - l.start, x = l.x; for (const q of l.segs) { g.font = fontOf(q.st); if (n <= q.s.length) return [x + q.x + g.measureText(q.s.slice(0, Math.max(0, n))).width, l.y + l.h]; n -= q.s.length; } return [l.x + l.w, l.y + l.h]; } return [0, 0]; }
