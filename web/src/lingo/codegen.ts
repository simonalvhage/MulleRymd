/** Lingo-AST -> JavaScript. Körtidsfunktionerna (gp, sp, mc, ...) finns i runtime/ops.ts. */
import type { Expr, Handler, Script, Stmt } from './parser';

const CONST: Record<string, string> = {
  void: 'undefined', empty: '""', return: '"\\r"', quote: '"\\""', tab: '"\\t"', space: '" "', enter: '"\\x03"', backspace: '"\\b"', true: '1', false: '0', pi: 'Math.PI',
};
const BIN: Record<string, string> = {
  '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', mod: 'mod', '&': 'cat', '&&': 'cats', '=': 'eq', '<>': 'ne', '<': 'lt', '>': 'gt', '<=': 'le', '>=': 'ge',
  and: 'and', or: 'or', contains: 'contains', starts: 'starts', intersects: 'intersects', within: 'within',
};
const BOOL = new Set(['=', '<>', '<', '>', '<=', '>=', 'and', 'or', 'contains', 'starts']);
const CHUNK: Record<string, string> = { char: 'char', word: 'word', item: 'item', line: 'line', chars: 'char', words: 'word', items: 'item', lines: 'line' };
const lc = (s: string) => s.toLowerCase();
const id = (s: string) => '_' + lc(s).replace(/[^a-z0-9_]/g, c => '$' + c.charCodeAt(0).toString(16));
const q = JSON.stringify;

export class Symbols {
  map = new Map<string, string>();
  ref(name: string) { let v = this.map.get(name); if (!v) this.map.set(name, v = '$' + this.map.size); return v; }
  decl() { return [...this.map].map(([n, v]) => `const ${v}=S(${q(n)});`).join('\n'); }
}

export class Gen {
  props: Set<string>; globals: Set<string>; own: Set<string>;
  private locals = new Set<string>(); private params = new Set<string>(); private hg = new Set<string>(); private tmp = 0;
  constructor(script: Script, private syms: Symbols) {
    this.props = new Set(script.props.map(lc)); this.globals = new Set(script.globals.map(lc)); this.own = new Set(script.handlers.map(h => lc(h.name)));
  }

  handler(h: Handler): string {
    this.locals = new Set(); this.params = new Set(h.params.map(lc)); this.hg = new Set(); this.tmp = 0;
    this.collect(h.body);
    const body = this.block(h.body, 1);
    const loc = [...this.locals].filter(l => !this.params.has(l));
    const seen = [...new Set([...loc, ...this.params])].filter(l => l !== 'me').map(id).join(',');
    return `function(${h.params.map(id).join(',')}){\n${loc.length ? ' let ' + loc.map(id).join(',') + ';\n' : ''}${body.replaceAll('/*SCOPE*/', seen)}}`;
  }
  private collect(b: Stmt[]) {
    for (const s of b) {
      if (s.k === 'global') s.n.forEach(n => this.hg.add(lc(n)));
      else if (s.k === 'if') { this.collect(s.t); this.collect(s.e); }
      else if (s.k === 'while' || s.k === 'for' || s.k === 'in') this.collect(s.b);
      else if (s.k === 'case') { s.cases.forEach(c => this.collect(c.b)); if (s.other) this.collect(s.other); }
    }
  }
  variable(n: string): string {
    const l = lc(n);
    if (this.params.has(l)) return id(l);
    if (this.hg.has(l) || this.globals.has(l)) return `G[${q(l)}]`;
    if (this.props.has(l)) return `this.p[${q(l)}]`;
    this.locals.add(l); return id(l);
  }

  block(b: Stmt[], d: number): string { return b.map(s => ' '.repeat(d) + this.stmt(s, d) + '\n').join(''); }
  sub(b: Stmt[], d: number) { return `{\n${this.block(b, d + 1)}${' '.repeat(d)}}`; }
  stmt(s: Stmt, d: number): string {
    switch (s.k) {
      case 'global': return '';
      case 'expr': return this.e(s.e) + ';';
      case 'assign': return this.assign(s.l, this.e(s.r)) + ';';
      case 'put': return `put(${s.args.map(a => this.e(a)).join(',')});`;
      case 'putinto': return this.putInto(s.l, this.e(s.v), s.mode) + ';';
      case 'delete': return this.del(s.l) + ';';
      case 'if': return `if(${this.cond(s.c)})${this.sub(s.t, d)}` + (s.e.length ? (s.e.length === 1 && s.e[0].k === 'if' ? 'else ' + this.stmt(s.e[0], d) : 'else' + this.sub(s.e, d)) : '');
      case 'while': return `while(${this.cond(s.c)})${this.sub(s.b, d)}`;
      case 'for': {
        const v: Expr = { k: 'var', n: s.v }, x = this.e(v);
        return `for(${this.assign(v, this.e(s.a))};${s.down ? 'ge' : 'le'}(${x},${this.e(s.z)});${this.assign(v, `${s.down ? 'sub' : 'add'}(${x},1)`)})${this.sub(s.b, d)}`;
      }
      case 'in': {
        const t = ++this.tmp;
        return `{const l${t}=${this.e(s.l)},n${t}=cnt(l${t});for(let i${t}=1;i${t}<=n${t};i${t}++){${this.assign({ k: 'var', n: s.v }, `itm(l${t},i${t})`)};\n${this.block(s.b, d + 1)}${' '.repeat(d)}}}`;
      }
      case 'case': {
        const t = ++this.tmp; let o = `{const c${t}=${this.e(s.v)};`;
        s.cases.forEach((c, i) => { o += `${i ? 'else ' : ''}if(${c.m.map(m => `eq(c${t},${this.e(m)})`).join('||')})${this.sub(c.b, d)}`; });
        if (s.other) o += s.cases.length ? 'else' + this.sub(s.other, d) : this.sub(s.other, d);
        return o + '}';
      }
      case 'return': return s.e ? `return ${this.e(s.e)};` : 'return;';
      case 'exit': return 'return;';
      case 'break': return 'break;';
      case 'next': return 'continue;';
    }
  }
  cond(e: Expr): string { return (e.k === 'bin' && BOOL.has(e.op)) || e.k === 'not' ? this.e(e) : `T(${this.e(e)})`; }

  /** idx(prop(x,'char'),i,j) -> [x,'char',i,j] */
  private chunkOf(l: Expr): [Expr, string, Expr, Expr?] | null {
    if (l.k === 'idx' && l.o.k === 'prop' && CHUNK[lc(l.o.n)]) return [l.o.o, CHUNK[lc(l.o.n)], l.i, l.j];
    if (l.k === 'chunk') return [l.o, l.t, l.a, l.b];
    return null;
  }
  assign(l: Expr, v: string): string {
    switch (l.k) {
      case 'var': return `${this.variable(l.n)}=${v}`;
      case 'the': return `setThe(${q(lc(l.n))},${v})`;
      case 'prop': return `sp(${this.e(l.o)},${q(lc(l.n))},${v})`;
      case 'idx': return `si(${this.e(l.o)},${this.e(l.i)},${v})`;
      case 'call': if (lc(l.n) === 'field') return `sp(${this.e(l)},"text",${v})`;
    }
    throw new Error('kan inte tilldela ' + l.k);
  }
  putInto(l: Expr, v: string, mode: string): string {
    const c = this.chunkOf(l);
    if (c) return this.putInto(c[0], `putck(${this.e(c[0])},${q(c[1])},${this.e(c[2])},${c[3] ? this.e(c[3]) : 'undefined'},${v},${q(mode)})`, 'into');
    if (l.k === 'call') return `sp(${this.e(l)},"text",${mode === 'into' ? v : `join(gp(${this.e(l)},"text"),${v},${q(mode)})`})`;
    return this.assign(l, mode === 'into' ? v : `join(${this.e(l)},${v},${q(mode)})`);
  }
  del(l: Expr): string {
    const c = this.chunkOf(l);
    if (!c) return `mc(${this.e(l)},"delete",[])`;
    return this.putInto(c[0], `delck(${this.e(c[0])},${q(c[1])},${this.e(c[2])},${c[3] ? this.e(c[3]) : 'undefined'})`, 'into');
  }

  e(x: Expr): string {
    switch (x.k) {
      case 'int': return x.v < 0 ? `(${x.v})` : String(x.v);
      case 'float': return Number.isInteger(x.v) ? `F(${x.v})` : x.v < 0 ? `(${x.v})` : String(x.v);
      case 'str': return q(x.v);
      case 'sym': return this.syms.ref(x.v);
      case 'const': return CONST[x.v];
      case 'var': return this.variable(x.n);
      case 'list': return `LL([${x.items.map(i => this.e(i)).join(',')}])`;
      case 'plist': return `PL([${x.items.map(([k, v]) => this.e(k) + ',' + this.e(v)).join(',')}])`;
      case 'neg': return `neg(${this.e(x.a)})`;
      case 'not': return `not(${this.e(x.a)})`;
      case 'bin': return `${BIN[x.op]}(${this.e(x.a)},${this.e(x.b)})`;
      case 'the': return `the(${q(lc(x.n))})`;
      case 'numof': return `numof(${q(x.what)},${x.o ? this.e(x.o) : 'undefined'})`;
      case 'prop': return `gp(${this.e(x.o)},${q(lc(x.n))})`;
      case 'chunk': case 'idx': {
        const c = this.chunkOf(x);
        if (c) return `ck(${this.e(c[0])},${q(c[1])},${this.e(c[2])},${c[3] ? this.e(c[3]) : 'undefined'})`;
        if (x.k === 'idx') return x.j ? `gr(${this.e(x.o)},${this.e(x.i)},${this.e(x.j)})` : `gi(${this.e(x.o)},${this.e(x.i)})`;
        break;
      }
      case 'method': return `mc(${this.e(x.o)},${q(lc(x.n))},[${x.args.map(a => this.e(a)).join(',')}])`;
      case 'call': {
        const n = lc(x.n), a = x.args.map(y => this.e(y)).join(',');
        if (n !== 'new' && this.own.has(n)) return `H[${q(n)}].call(this${a ? ',' + a : ''})`;
        if (n === 'value' && x.args.length === 1) return `fn("value",[${a},()=>({/*SCOPE*/})],this)`;   // value() ser anroparens variabler
        return `fn(${q(n)},[${a}],this)`;
      }
    }
    throw new Error('okänt uttryck ' + (x as Expr).k);
  }
}

/** Namn på allt som genererad kod behöver ur ops.ts. */
export const OPS = ['S', 'F', 'LL', 'PL', 'G', 'T', 'add', 'sub', 'mul', 'div', 'mod', 'cat', 'cats', 'eq', 'ne', 'lt', 'gt', 'le', 'ge', 'and', 'or', 'not', 'neg', 'contains', 'starts',
  'intersects', 'within', 'gp', 'sp', 'gi', 'si', 'gr', 'mc', 'fn', 'ck', 'putck', 'delck', 'join', 'the', 'setThe', 'numof', 'put', 'cnt', 'itm'];

export function genScript(s: Script, syms: Symbols): string {
  const g = new Gen(s, syms);
  const hs = s.handlers.map(h => `H[${q(lc(h.name))}]=${g.handler(h)};`);
  return `(()=>{const H=Object.create(null);\n${hs.join('\n')}\nreturn {p:${q(s.props.map(lc))},h:H};})()`;
}
