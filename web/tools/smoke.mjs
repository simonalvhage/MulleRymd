// Kör spelet i en egen headless Chrome: node tools/smoke.mjs <url> <utkatalog> [steg.mjs]
import process from 'node:process';
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import { existsSync, mkdirSync } from 'node:fs';
const [url, out, script] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const mac = process.platform === 'darwin', chrome = process.env.CHROME ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
if (!chrome) { console.error('Hittar inte Chrome. Ange sökvägen i miljövariabeln CHROME.'); process.exit(1); }
const b = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--window-size=800,600', ...(mac ? ['--use-angle=metal'] : [])], defaultViewport: { width: 800, height: 600 } });
const p = await b.newPage(), con = new Map();
p.on('console', m => { if (['error', 'warn'].includes(m.type())) { const t = m.text().slice(0, 400); con.set(t, (con.get(t) ?? 0) + 1); } }); p.on('pageerror', e => con.set('PAGEERROR ' + String(e.stack).slice(0, 600), 1));
// Hård gräns: stäng webbläsaren även om sidan låst sig.
setTimeout(() => { console.log('TIDSGRÄNS'); for (const [t, n] of con) console.log(n + 'x', t); b.process()?.kill('SIGKILL'); process.exit(2); }, Number(process.env.LIMIT ?? 50) * 1000).unref();
p.setDefaultTimeout(8000);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const api = { p, sleep, shot: n => p.screenshot({ path: `${out}/${n}.png` }), click: async (x, y) => { await p.mouse.move(x, y); await sleep(150); await p.mouse.down(); await sleep(80); await p.mouse.up(); await sleep(150); }, ev: (f, ...a) => p.evaluate(f, ...a) };
try { await p.goto(url, { waitUntil: 'load' }); await p.waitForFunction('window.mulle && !document.querySelector("#start")', { timeout: 20000 }); await (await import(pathToFileURL(script).href)).default(api); }
catch (e) { console.log('AVBROTT', e.message); await api.shot('avbrott').catch(() => {}); }
const er = await p.evaluate(() => window.mulle?.errors.map(e => `${e.n}x ${e.msg}\n   ${e.stack.split('\n').slice(1, 7).map(s => s.trim().replace(/\(?http:\/\/[^/]+\/src\//, '').replace(/\?t=\d+/, '')).join(' < ')}`) ?? []).catch(() => ['sidan svarar inte']);
console.log('LINGOFEL', er.length); er.slice(0, 15).forEach(e => console.log(e)); console.log('KONSOL', con.size); [...con].filter(([t]) => !t.startsWith('[Lingo]')).slice(0, 15).forEach(([t, n]) => console.log(n + 'x', t)); b.process()?.kill('SIGKILL'); process.exit(0);
