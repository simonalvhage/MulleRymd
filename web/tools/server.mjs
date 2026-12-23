// Provserver för den färdiga mappen. Skiljer på stora och små bokstäver, som de flesta webbhotell.   node tools/server.mjs <mapp> <port>
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(process.argv[2]), T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.css': 'text/css' };
http.createServer((q, r) => {
  let u = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (u.endsWith('/')) u += 'index.html'; let d = root;
  for (const p of u.split('/').filter(Boolean)) { if (p === '..' || !fs.existsSync(d) || !fs.statSync(d).isDirectory() || !fs.readdirSync(d).includes(p)) { console.log('404', u); r.writeHead(404).end(); return; } d = path.join(d, p); }
  if (!fs.statSync(d).isFile()) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': T[path.extname(d)] ?? 'application/octet-stream' }); fs.createReadStream(d).pipe(r);
}).listen(+process.argv[3], '127.0.0.1');
