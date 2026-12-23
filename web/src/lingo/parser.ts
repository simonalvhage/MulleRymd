/** Lexer och parser för den Lingo-dialekt som ProjectorRays skriver ut (punktsyntax). */

export type Expr =
  | { k: 'int'; v: number } | { k: 'float'; v: number } | { k: 'str'; v: string } | { k: 'sym'; v: string }
  | { k: 'const'; v: string } | { k: 'var'; n: string } | { k: 'list'; items: Expr[] }
  | { k: 'plist'; items: [Expr, Expr][] } | { k: 'call'; n: string; args: Expr[] }
  | { k: 'method'; o: Expr; n: string; args: Expr[] } | { k: 'prop'; o: Expr; n: string }
  | { k: 'idx'; o: Expr; i: Expr; j?: Expr } | { k: 'the'; n: string }
  | { k: 'bin'; op: string; a: Expr; b: Expr } | { k: 'neg'; a: Expr } | { k: 'not'; a: Expr }
  | { k: 'numof'; what: string; o: Expr | null } | { k: 'chunk'; t: string; a: Expr; b?: Expr; o: Expr };

export type Stmt =
  | { k: 'assign'; l: Expr; r: Expr } | { k: 'expr'; e: Expr } | { k: 'put'; args: Expr[] }
  | { k: 'putinto'; v: Expr; mode: 'into' | 'after' | 'before'; l: Expr } | { k: 'delete'; l: Expr }
  | { k: 'if'; c: Expr; t: Stmt[]; e: Stmt[] } | { k: 'while'; c: Expr; b: Stmt[] }
  | { k: 'for'; v: string; a: Expr; z: Expr; down: boolean; b: Stmt[] } | { k: 'in'; v: string; l: Expr; b: Stmt[] }
  | { k: 'case'; v: Expr; cases: { m: Expr[]; b: Stmt[] }[]; other: Stmt[] | null }
  | { k: 'return'; e: Expr | null } | { k: 'exit' } | { k: 'break' } | { k: 'next' } | { k: 'global'; n: string[] };

export interface Handler { name: string; params: string[]; body: Stmt[]; line: number }
export interface Script { props: string[]; globals: string[]; handlers: Handler[] }

type Tok = { t: 'num' | 'float' | 'str' | 'id' | 'sym' | 'op' | 'nl' | 'eof'; v: string; line: number; sp: boolean };

const isIdStart = (c: string) => /[A-Za-z_\u00c0-\u024f]/.test(c);
const isId = (c: string) => /[A-Za-z0-9_\u00c0-\u024f]/.test(c);

export function lex(src: string): Tok[] {
  const out: Tok[] = []; let i = 0, line = 1; const n = src.length; let sp = false;
  const push = (t: Tok['t'], v: string) => { out.push({ t, v, line, sp }); sp = false; };
  while (i < n) {
    const c = src[i];
    if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; push('nl', ''); line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\u00a0') { sp = true; i++; continue; }
    if (c === '-' && src[i + 1] === '-') { while (i < n && src[i] !== '\n' && src[i] !== '\r') i++; continue; }
    if (c === '\\' || c === '¬') { i++; while (i < n && src[i] !== '\n' && src[i] !== '\r') i++; if (src[i] === '\r' && src[i + 1] === '\n') i++; i++; line++; continue; }
    if (c === '"') { let j = src.indexOf('"', i + 1); if (j < 0) j = n; push('str', src.slice(i + 1, j)); i = j + 1; continue; }
    if (c === '#') { let j = i + 1; while (j < n && isId(src[j])) j++; if (j === i + 1 && /[?*!]/.test(src[j] ?? '')) j++; push('sym', src.slice(i + 1, j)); i = j; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      let j = i, f = false;
      while (j < n && /[0-9]/.test(src[j])) j++;
      if (src[j] === '.' && src[j + 1] !== '.' && !isIdStart(src[j + 1] ?? '')) { f = true; j++; while (j < n && /[0-9]/.test(src[j])) j++; }
      const m = /^[eE][+-]?[0-9]+/.exec(src.slice(j, j + 8)); if (m) { f = true; j += m[0].length; }
      push(f ? 'float' : 'num', src.slice(i, j)); i = j; continue;
    }
    if (isIdStart(c)) { let j = i + 1; while (j < n && isId(src[j])) j++; push('id', src.slice(i, j)); i = j; continue; }
    const two = src.slice(i, i + 2);
    if (['<>', '<=', '>=', '&&', '..'].includes(two)) { push('op', two); i += 2; continue; }
    push('op', c); i++;
  }
  push('nl', ''); push('eof', ''); return out;
}

const CONST = new Set(['void', 'empty', 'return', 'quote', 'tab', 'space', 'enter', 'backspace', 'true', 'false', 'pi']);
const CHUNK = new Set(['char', 'word', 'item', 'line']);

export class LingoSyntaxError extends Error {}

export class Parser {
  p = 0; toks: Tok[];
  constructor(src: string) { this.toks = lex(src); }
  get t() { return this.toks[this.p]; }
  peek(o = 1) { return this.toks[Math.min(this.p + o, this.toks.length - 1)]; }
  err(m: string): never { throw new LingoSyntaxError(`rad ${this.t.line}: ${m} (vid '${this.t.v || this.t.t}')`); }
  is(v: string) { const t = this.t; return (t.t === 'op' && t.v === v) || (t.t === 'id' && t.v.toLowerCase() === v); }
  eat(v: string) { if (this.is(v)) { this.p++; return true; } return false; }
  need(v: string) { if (!this.eat(v)) this.err(`väntade '${v}'`); }
  id() { if (this.t.t !== 'id') this.err('väntade namn'); return this.toks[this.p++].v; }
  nls() { while (this.t.t === 'nl') this.p++; }
  eol() { if (this.t.t !== 'nl' && this.t.t !== 'eof') this.err('väntade radslut'); this.nls(); }

  script(): Script {
    const s: Script = { props: [], globals: [], handlers: [] }; this.nls();
    while (this.t.t !== 'eof') {
      if (this.eat('property')) { s.props.push(...this.names()); this.eol(); }
      else if (this.eat('global')) { s.globals.push(...this.names()); this.eol(); }
      else if (this.is('on')) s.handlers.push(this.handler());
      else this.err('okänd toppnivå');
    }
    return s;
  }
  names() { const r = [this.id()]; while (this.eat(',')) r.push(this.id()); return r; }
  handler(): Handler {
    const line = this.t.line; this.need('on'); const name = this.id(); const params: string[] = [];
    const par = this.eat('(');
    if (this.t.t === 'id') params.push(...this.names());
    if (par) this.need(')');
    this.eol();
    const body = this.block(['end']); this.need('end'); if (this.t.t === 'id') this.p++; this.eol();
    return { name, params, body, line };
  }
  block(stop: string[]): Stmt[] {
    const out: Stmt[] = []; this.nls();
    while (!stop.some(s => this.is(s))) { if (this.t.t === 'eof') this.err('oväntat filslut'); out.push(this.stmt()); this.nls(); }
    return out;
  }
  stmt(): Stmt {
    const t = this.t, w = t.t === 'id' ? t.v.toLowerCase() : '', nx = this.peek();
    const isKw = !(nx.t === 'op' && (nx.v === '=' || nx.v === '.'));
    if (isKw) switch (w) {
      case 'if': return this.ifStmt();
      case 'repeat': return this.repeat();
      case 'case': return this.caseStmt();
      case 'global': this.p++; return { k: 'global', n: this.names() };
      case 'return': { this.p++; const e = this.t.t === 'nl' ? null : this.expr(); while (this.eat(',')) this.expr(); return { k: 'return', e }; }
      case 'exit': this.p++; if (this.eat('repeat')) return { k: 'break' }; return { k: 'exit' };
      case 'next': if (nx.t === 'id' && nx.v.toLowerCase() === 'repeat') { this.p += 2; return { k: 'next' }; } break;
      case 'put': return this.put();
      case 'delete': this.p++; return { k: 'delete', l: this.postfix() };
      case 'set': { this.p++; const l = this.postfix(); if (!this.eat('to')) this.need('='); return { k: 'assign', l, r: this.expr() }; }
    }
    const l = this.postfix();
    if (this.eat('=')) return { k: 'assign', l, r: this.expr() };
    // kommandosyntax utan parenteser: "go 1, ..." / "alert x"
    if (l.k === 'var' && this.t.t !== 'nl' && this.t.t !== 'eof' && !this.is('else') && !this.is('end')) {
      const args = [this.expr()]; while (this.eat(',')) args.push(this.expr());
      return { k: 'expr', e: { k: 'call', n: l.n, args } };
    }
    if (l.k === 'var') return { k: 'expr', e: { k: 'call', n: l.n, args: [] } };
    return { k: 'expr', e: l };
  }
  put(): Stmt {
    this.need('put'); if (this.t.t === 'nl') return { k: 'put', args: [] };
    const v = this.expr();
    for (const mode of ['into', 'after', 'before'] as const) if (this.eat(mode)) return { k: 'putinto', v, mode, l: this.postfix() };
    const args = [v]; while (this.eat(',')) args.push(this.expr());
    return { k: 'put', args };
  }
  ifStmt(): Stmt {
    this.need('if'); const c = this.expr(); this.need('then');
    if (this.t.t !== 'nl') {               // enradig form
      const s = this.stmt(); let e: Stmt[] = []; const save = this.p; this.nls();
      if (this.eat('else')) e = (this.t.t as string) === 'nl' ? this.elseBlock() : [this.stmt()]; else this.p = save;
      return { k: 'if', c, t: [s], e };
    }
    const th = this.block(['else', 'end']); let e: Stmt[] = [];
    if (this.eat('else')) {
      if (this.t.t !== 'nl') { const s = this.stmt(); if (s.k === 'if') return { k: 'if', c, t: th, e: [s] }; e = [s]; this.nls(); }
      else e = this.block(['end']);
    }
    this.need('end'); this.need('if');
    return { k: 'if', c, t: th, e };
  }
  elseBlock() { const b = this.block(['end']); this.need('end'); this.need('if'); return b; }
  repeat(): Stmt {
    this.need('repeat');
    if (this.eat('while')) { const c = this.expr(); this.eol(); const b = this.rep(); return { k: 'while', c, b }; }
    this.need('with'); const v = this.id();
    if (this.eat('in')) { const l = this.expr(); this.eol(); return { k: 'in', v, l, b: this.rep() }; }
    this.need('='); const a = this.expr(); const down = this.eat('down'); this.need('to'); const z = this.expr(); this.eol();
    return { k: 'for', v, a, z, down, b: this.rep() };
  }
  rep() { const b = this.block(['end']); this.need('end'); this.need('repeat'); return b; }
  caseStmt(): Stmt {
    this.need('case'); const v = this.expr(); this.need('of'); this.eol();
    const cases: { m: Expr[]; b: Stmt[] }[] = []; let other: Stmt[] | null = null;
    while (!this.is('end')) {
      if (this.is('otherwise')) { this.p++; this.eat(':'); other = this.caseBody(); continue; }
      const m = [this.expr()]; while (this.eat(',')) m.push(this.expr()); this.need(':');
      cases.push({ m, b: this.caseBody() });
    }
    this.need('end'); this.need('case'); return { k: 'case', v, cases, other };
  }
  /** Kropp i case: pågår tills nästa etikett. En etikett är en rad där 'uttryck[, uttryck]:' följs av radslut. */
  caseBody(): Stmt[] {
    const b: Stmt[] = []; this.nls();
    while (!this.is('end') && !this.is('otherwise') && !this.isLabel()) { b.push(this.stmt()); this.nls(); }
    return b;
  }
  isLabel() {
    let d = 0;
    for (let i = this.p; ; i++) {
      const t = this.toks[i];
      if (t.t === 'nl' || t.t === 'eof') return false;
      if (t.t !== 'op') { if (i === this.p && t.t === 'id' && ['if', 'repeat', 'case', 'put', 'set', 'return'].includes(t.v.toLowerCase())) return false; continue; }
      if (t.v === '(' || t.v === '[') d++; else if (t.v === ')' || t.v === ']') d--;
      else if (d === 0 && t.v === ':') return true; else if (d === 0 && t.v === '=') return false;
    }
  }

  // --- uttryck ---
  expr(): Expr { return this.logic(); }
  logic(): Expr { let a = this.cmp(); while (this.is('and') || this.is('or')) { const op = this.toks[this.p++].v.toLowerCase(); a = { k: 'bin', op, a, b: this.cmp() }; } return a; }
  cmp(): Expr {
    let a = this.cat();
    for (;;) {
      const op = this.t.t === 'op' || this.t.t === 'id' ? this.t.v.toLowerCase() : '';
      if (!['=', '<>', '<', '>', '<=', '>=', 'contains', 'starts', 'intersects', 'within'].includes(op)) return a;
      this.p++; a = { k: 'bin', op, a, b: this.cat() };
    }
  }
  cat(): Expr { let a = this.add(); while (this.is('&') || this.is('&&')) { const op = this.toks[this.p++].v; a = { k: 'bin', op, a, b: this.add() }; } return a; }
  add(): Expr { let a = this.mul(); while (this.t.t === 'op' && (this.t.v === '+' || this.t.v === '-')) { const op = this.toks[this.p++].v; a = { k: 'bin', op, a, b: this.mul() }; } return a; }
  mul(): Expr { let a = this.unary(); while (this.is('*') || this.is('/') || this.is('mod')) { const op = this.toks[this.p++].v.toLowerCase(); a = { k: 'bin', op, a, b: this.unary() }; } return a; }
  unary(): Expr {
    if (this.t.t === 'op' && this.t.v === '-') {
      this.p++; const a = this.unary();
      return a.k === 'int' ? { k: 'int', v: -a.v } : a.k === 'float' ? { k: 'float', v: -a.v } : { k: 'neg', a };
    }
    if (this.t.t === 'op' && this.t.v === '+') { this.p++; return this.unary(); }
    if (this.is('not')) { this.p++; return { k: 'not', a: this.unary() }; }
    return this.postfix();
  }
  args(end: string): Expr[] { const r: Expr[] = []; if (this.eat(end)) return r; do { if (this.is(end)) break; r.push(this.expr()); } while (this.eat(',')); this.need(end); return r; }
  postfix(): Expr {
    let e = this.primary();
    for (;;) {
      if (this.t.t !== 'op') return e;
      if (this.t.v === '.' && this.peek().t === 'id') {
        this.p++; const n = this.id();
        if (this.t.t === 'op' && (this.t.v as string) === '(' && !this.t.sp) { this.p++; e = { k: 'method', o: e, n, args: this.args(')') }; }
        else e = { k: 'prop', o: e, n };
      } else if (this.t.v === '[' && !(this.t.sp && e.k === 'the')) {
        this.p++; const i = this.expr(); let j: Expr | undefined;
        if (this.eat('..')) j = this.expr();
        else if (this.eat(',')) { this.err('flera index stöds ej'); }
        this.need(']'); e = { k: 'idx', o: e, i, j };
      } else return e;
    }
  }
  primary(): Expr {
    const t = this.t; this.p++;
    switch (t.t) {
      case 'num': return { k: 'int', v: parseInt(t.v, 10) };
      case 'float': return { k: 'float', v: parseFloat(t.v) };
      case 'str': return { k: 'str', v: t.v };
      case 'sym': return { k: 'sym', v: t.v };
      case 'op':
        if (t.v === '(') { const e = this.expr(); this.need(')'); return e; }
        if (t.v === '[') return this.list();
        break;
      case 'id': {
        const w = t.v.toLowerCase();
        if (this.t.t === 'op' && this.t.v === '(' && !(this.t.sp && (CONST.has(w) || CHUNK.has(w)))) { this.p++; return { k: 'call', n: t.v, args: this.args(')') }; }
        if (w === 'the') return this.the();
        if (CONST.has(w)) return { k: 'const', v: w };
        // äldre syntax: member "x" of castLib "y", castLib "x", field "x", char 1 to 2 of s, sprite 3
        if (['castlib', 'member', 'sprite', 'field', 'script', 'sound', 'xtra', 'window'].includes(w) && ['str', 'num', 'id'].includes(this.t.t) && !['and', 'or', 'of', 'then', 'to', 'contains', 'mod'].includes(this.t.v.toLowerCase())) {
          const a = this.postfix(); const args = [a];
          if (w === 'member' && this.is('of') && this.peek().v.toLowerCase() === 'castlib') { this.p += 2; args.push(this.primary()); }
          return { k: 'call', n: t.v, args };
        }
        if (CHUNK.has(w) && this.t.t !== 'nl' && !(this.t.t === 'op' && this.t.v !== '(')) {
          const save = this.p;
          try { const a = this.add(); let b: Expr | undefined; if (this.eat('to')) b = this.add(); if (this.eat('of') || this.eat('in')) return { k: 'chunk', t: w, a, b, o: this.postfix() }; } catch (e) { if (!(e instanceof LingoSyntaxError)) throw e; }
          this.p = save;
        }
        return { k: 'var', n: t.v };
      }
    }
    this.p--; this.err('oväntat uttryck');
  }
  the(): Expr {
    const n = this.id(), w = n.toLowerCase();
    if (w === 'number' && this.eat('of')) {
      const u = this.t.t === 'id' ? this.t.v.toLowerCase() : '';
      if (u === 'castmembers') { this.p++; return { k: 'numof', what: u, o: (this.eat('of'), this.postfix()) }; }
      if (u === 'castlibs' || u === 'xtras') { this.p++; return { k: 'numof', what: u, o: null }; }
      if (['chars', 'words', 'items', 'lines'].includes(u)) { this.p++; if (!this.eat('in')) this.need('of'); return { k: 'numof', what: u, o: this.postfix() }; }
      return { k: 'prop', o: this.postfix(), n: 'number' };
    }
    if (w === 'last' && CHUNK.has(this.t.v.toLowerCase())) {          // the last char in X
      const c = this.id().toLowerCase(); if (!this.eat('in')) this.need('of'); const o = this.postfix();
      return { k: 'chunk', t: c, a: { k: 'numof', what: c + 's', o }, o };
    }
    if (['long', 'short', 'abbr', 'abbreviated'].includes(w) && this.t.t === 'id') return { k: 'the', n: w + ' ' + this.id() };
    if (this.is('of')) { this.p++; return { k: 'prop', o: this.postfix(), n }; }
    return { k: 'the', n };
  }
  list(): Expr {
    this.nls();
    if (this.eat(':')) { this.nls(); this.need(']'); return { k: 'plist', items: [] }; }
    if (this.eat(']')) return { k: 'list', items: [] };
    const items: Expr[] = [], pairs: [Expr, Expr][] = []; let isP = false;
    for (;;) {
      this.nls(); if (this.is(']')) break;
      const a = this.expr(); this.nls();
      if (this.eat(':')) { isP = true; this.nls(); pairs.push([a.k === 'var' ? { k: 'sym', v: a.n } : a, this.expr()]); } else items.push(a);
      this.nls(); if (!this.eat(',')) break;
    }
    this.need(']'); return isP ? { k: 'plist', items: pairs } : { k: 'list', items };
  }
}

export const parseScript = (src: string) => new Parser(src).script();
/** Tolkar längsta giltiga uttryck från strängens början, som value(). */
export function parseValue(src: string): Expr { const p = new Parser(src); p.nls(); return p.expr(); }
