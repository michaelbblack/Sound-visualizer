#!/usr/bin/env node
// Render still views headlessly.
//   node tools/shot.mjs out.png "cam=2100,102,34,0,0&t=15.6&q=medium" [WxH]
// or many: node tools/shot.mjs outdir views.json [WxH]   (views.json: {"name":"query", ...})
// Query: cam=X,eyeY,z,yawDeg,pitchDeg[,fov]  t=hour  q=low|medium|high  only=a,b  skip=a,b  frames=n dt=s
// Optional: &eval=<urlencoded JS run after ready, with LINE in scope, then 2 more frames are not drawn>
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.woff2': 'font/woff2' };
export const serve = () => new Promise(r => { const s = http.createServer((q, a) => { const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')); if (!f.startsWith(root) || !fs.existsSync(f)) { a.writeHead(404); return a.end(); } a.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(a); }).listen(0, () => r({ url: `http://localhost:${s.address().port}/`, close: () => s.close() })); });
export const launch = () => pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, spec, size = '1280x720'] = process.argv.slice(2); const [w, h] = size.split('x').map(Number);
  const views = spec.endsWith('.json') ? JSON.parse(fs.readFileSync(spec)) : { [path.basename(out, '.png')]: spec };
  const dir = spec.endsWith('.json') ? out : path.dirname(out); fs.mkdirSync(dir, { recursive: true });
  const s = await serve(), b = await launch(); let bad = 0;
  const queue = Object.entries(views), worker = async () => { for (let job; (job = queue.shift());) { const [name, query] = job;
    const p = await b.newPage({ viewport: { width: w, height: h } }); const logs = [];
    p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver Message/.test(m.text())) logs.push(m.text().slice(0, 1500)); }); let fail; const died = new Promise((_, r) => { fail = r; }); died.catch(() => {}); p.on('pageerror', e => { logs.push('PAGEERROR ' + e.message); fail(e); });
    const t = Date.now(); const { eval: ev, ...rest } = Object.fromEntries(new URLSearchParams(query));
    await p.goto(s.url + '?shot=1&' + new URLSearchParams(rest).toString().replace(/%2C/g, ','));
    try { await Promise.race([died, p.waitForFunction(() => window.__shot, null, { timeout: +(process.env.SHOT_TIMEOUT || 100000), polling: 250 })]); if (ev) console.log(name, 'eval ->', JSON.stringify(await p.evaluate(ev))); } catch (e) { logs.push('NOT READY ' + e.message); }
    await p.screenshot({ path: path.join(dir, name + '.png'), timeout: 120000 }); const info = await p.evaluate(() => window.__shot || null);
    console.log(name, `${((Date.now() - t) / 1000).toFixed(1)}s`, JSON.stringify(info)); if (logs.length || !info || info.problems.length) { bad++; console.log([...new Set(logs)].slice(0, 8).join('\n')); } await p.close();
  } };
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
  await b.close(); s.close(); process.exit(bad ? 1 : 0);
}
