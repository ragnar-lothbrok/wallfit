/** Small static server for dist/. Usage: node scripts/serve.ts [port] */
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };

export function serve(port: number, dir = 'dist'): Promise<Server> {
  const s = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
    try {
      const body = await readFile(join(dir, path.endsWith('/') ? `${path}index.html` : path));
      res.writeHead(200, { 'content-type': TYPES[extname(path) || '.html'] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end('Not found'); }
  });
  return new Promise((ok) => s.listen(port, '127.0.0.1', () => ok(s)));
}

if (process.argv[1]?.endsWith('serve.ts')) {
  const port = Number(process.argv[2] ?? 4173);
  await serve(port);
  console.log(`http://127.0.0.1:${port}/`);
}
