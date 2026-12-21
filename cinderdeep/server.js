// Zero-dependency static file server for public/.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve, join, extname, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT) || 3000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function cacheControl(ext) {
  if (ext === '.html' || ext === '.js' || ext === '.mjs' || ext === '.css') return 'no-cache';
  if (ext === '.woff2') return 'public, max-age=31536000, immutable';
  return 'public, max-age=3600';
}

function reply(res, code, body, type = 'text/plain; charset=utf-8', head = false) {
  res.writeHead(code, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-cache' });
  res.end(head ? undefined : body);
}

const server = createServer(async (req, res) => {
  const head = req.method === 'HEAD';
  if (req.method !== 'GET' && !head) {
    res.setHeader('Allow', 'GET, HEAD');
    return reply(res, 405, 'Method Not Allowed');
  }
  let pathname;
  try {
    pathname = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  } catch {
    return reply(res, 400, 'Bad Request', undefined, head);
  }
  if (pathname === '/healthz') return reply(res, 200, 'ok', undefined, head);
  if (pathname.includes('\0')) return reply(res, 400, 'Bad Request', undefined, head);

  let file = resolve(join(ROOT, pathname));
  if (file !== ROOT && !file.startsWith(ROOT + sep)) return reply(res, 403, 'Forbidden', undefined, head);
  try {
    let st = await stat(file);
    if (st.isDirectory()) {
      file = join(file, 'index.html');
      st = await stat(file);
    }
    const ext = extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': cacheControl(ext),
    });
    if (head) return res.end();
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch {
    reply(res, 404, 'Not Found', undefined, head);
  }
});

server.listen(PORT, '0.0.0.0', () => console.log(`cinderdeep listening on http://0.0.0.0:${PORT}`));

process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
});
