/** Kompilerar all dekompilerad Lingo till src/generated/<fil>.js + index.ts */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseScript } from '../src/lingo/parser';
import { genScript, OPS, Symbols } from '../src/lingo/codegen';

const root = resolve(import.meta.dirname, '../../extracted/dir'), out = resolve(import.meta.dirname, '../src/generated');
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const mods: string[] = []; let n = 0, fail = 0;
for (const f of readdirSync(root).sort()) {
  const base = join(root, f); const stem = readdirSync(base).find(x => x.endsWith('.dir'))?.slice(0, -4);
  if (!stem || !existsSync(join(base, stem, 'casts'))) continue;
  const syms = new Symbols(), parts: string[] = [];
  for (const cast of readdirSync(join(base, stem, 'casts')).sort()) for (const s of readdirSync(join(base, stem, 'casts', cast)).filter(x => x.endsWith('.ls')).sort()) {   // ordningen avgör vilket skript som vinner när två har samma hanterare
    const m = /^(\w+)Script (\d+)(?: - (.*))?\.ls$/.exec(s); if (!m) throw new Error('namn: ' + s);
    const src = new TextDecoder('macintosh').decode(readFileSync(join(base, stem, 'casts', cast, s)));
    try { parts.push(`{t:${JSON.stringify(m[1].toLowerCase())},num:${m[2]},name:${JSON.stringify(m[3] ?? '')},...${genScript(parseScript(src), syms)}}`); n++; }
    catch (e) { fail++; console.error(f, s, (e as Error).message); }
  }
  if (!parts.length) continue;
  writeFileSync(join(out, f + '.js'), `// Genererad av tools/build-scripts.ts. Ändra inte för hand.\n/* eslint-disable */\nexport default function(R){\nconst {${OPS.join(',')}}=R;\n${syms.decl()}\nreturn [\n${parts.join(',\n')}\n];}\n`);
  mods.push(f);
}
writeFileSync(join(out, 'index.ts'), `// Genererad\n/* eslint-disable */\n${mods.map((m, i) => `// @ts-ignore\nimport m${i} from './${m}.js';`).join('\n')}\nexport const scriptModules: Record<string, (r: unknown) => any[]> = { ${mods.map((m, i) => `${m}: m${i}`).join(', ')} };\n`);
console.log(`${n} skript kompilerade i ${mods.length} moduler, ${fail} fel`);
if (fail) process.exit(1);
