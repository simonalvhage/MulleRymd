import { describe, expect, it } from 'vitest';
import * as o from '../src/runtime/ops';
import { chunkState, getChunk, putChunk, delChunk, countChunks } from '../src/runtime/chunks';
import { F, Flt, LL, PL, S, pt, rc, str } from '../src/runtime/values';

describe('tal', () => {
  it('heltalsdivision trunkerar, float sprider sig', () => { expect(o.div(7, 2)).toBe(3); expect(o.div(-7, 2)).toBe(-3); expect(o.div(7, F(2))).toBe(3.5); expect(o.mul(F(2), 3)).toBeInstanceOf(Flt); expect(str(o.mul(F(2), 3))).toBe('6.0000'); });
  it('mod', () => { expect(o.mod(7, 3)).toBe(1); expect(o.mod(-7, 3)).toBe(-1); });
});
describe('jämförelser', () => {
  it('strängar och symboler', () => { expect(o.eq('Abc', 'aBC')).toBe(1); expect(o.eq(S('Lab'), S('lab'))).toBe(1); });
  it('VOID', () => { expect(o.eq(undefined, 0)).toBe(1); expect(o.eq(undefined, '')).toBe(0); expect(o.eq(undefined, undefined)).toBe(1); });
  it('listor', () => { expect(o.eq(LL([1, 'a']), LL([1, 'A']))).toBe(1); expect(o.ne(LL([]), LL([1]))).toBe(1); });
});
describe('listor', () => {
  it('sorterad proplista lägger nya efter lika', () => { const p = PL([]); o.mc(p, 'sort', []); for (const [k, v] of [[2, 'a'], [1, 'b'], [2, 'c'], [1, 'd']] as const) o.mc(p, 'addprop', [k, v]); expect(p.v).toEqual(['b', 'd', 'a', 'c']); });
  it('index: position för heltal, nyckel för symbol', () => { const p = PL([S('a'), 10, S('b'), 20]); expect(o.gi(p, 2)).toBe(20); expect(o.gi(p, S('b'))).toBe(20); expect(o.gi(p, S('c'))).toBeUndefined(); });
  it('utanför listan ger fel', () => { expect(() => o.gi(LL([1]), 2)).toThrow(); });
  it('setAt fyller på med 0', () => { const l = LL([]); o.si(l, 3, 7); expect(l.a).toEqual([0, 0, 7]); });
  it('duplicate är djup', () => { const l = LL([LL([1])]), d = o.mc(l, 'duplicate', []); d.a[0].a[0] = 9; expect(l.a[0].a[0]).toBe(1); });
  it('punkter och rektanglar', () => { expect(str(o.add(pt(1, 2), pt(3, 4)))).toBe('point(4, 6)'); expect(str(o.div(pt(800, 600), 2))).toBe('point(400, 300)'); expect(o.gp(rc(1, 2, 11, 22), 'height')).toBe(20); expect(o.inside(pt(10, 5), rc(0, 0, 10, 10))).toBe(0); });
  it('utskrift', () => { expect(str(PL([S('a'), LL(['x', F(1)]), S('b'), undefined]))).toBe('[#a: ["x", 1.0000], #b: <Void>]'); });
});
describe('textbitar', () => {
  it('läser', () => { expect(getChunk('ett två tre', 'word', 2)).toBe('två'); expect(getChunk('a\rb\rc', 'line', 2, 3)).toBe('b\rc'); expect(countChunks('a,b,,', 'item')).toBe(4); });
  it('skriver och tar bort', () => { chunkState.delim = ','; expect(putChunk('a,b', 'item', 4, 4, 'x', 'into')).toBe('a,b,,x'); expect(delChunk('a\rb\rc', 'line', 2)).toBe('a\rc'); expect(delChunk('a\rb', 'line', 2)).toBe('a'); expect(putChunk('abc', 'char', 2, 2, 'X', 'into')).toBe('aXc'); });
});
describe('VOID', () => { it('är mindre än alla tal men lika med 0', () => { expect(o.ge(undefined, 0)).toBe(0); expect(o.lt(undefined, 0)).toBe(1); expect(o.le(undefined, 0)).toBe(1); expect(o.gt(1, undefined)).toBe(1); }); });
