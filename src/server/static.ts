import { readFile, stat } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

export const PAGE_HEADERS: Record<string, string> = {
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};

const DEV_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>dekho</title></head>
<body style="font-family: system-ui, sans-serif; padding: 2rem">
<p>The page is not built. Run <code>npm run build</code>, or use <code>npm run dev:web</code> for the dev page.</p>
</body></html>
`;

async function isFile(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
}

function send(res: ServerResponse, status: number, type: string, body: string | Buffer, cache: string) {
  res.writeHead(status, { ...PAGE_HEADERS, 'content-type': type, 'cache-control': cache });
  res.end(body);
}

export async function serveStatic(webDir: string | null, pathname: string, res: ServerResponse): Promise<void> {
  const base = resolve(webDir ?? '.');
  const index = resolve(base, 'index.html');
  if (webDir === null || !(await isFile(index))) {
    send(res, 200, TYPES['.html'], DEV_PAGE, 'no-store');
    return;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    send(res, 400, 'text/plain; charset=utf-8', 'Bad path', 'no-store');
    return;
  }
  if (decoded.includes('\0')) {
    send(res, 400, 'text/plain; charset=utf-8', 'Bad path', 'no-store');
    return;
  }
  const target = resolve(base, '.' + (decoded.startsWith('/') ? decoded : '/' + decoded));
  if (target !== base && !target.startsWith(base + sep)) {
    send(res, 404, 'text/plain; charset=utf-8', 'Not found', 'no-store');
    return;
  }
  if (target !== base && target !== index && (await isFile(target))) {
    const hashed = decoded.startsWith('/assets/');
    send(
      res,
      200,
      TYPES[extname(target).toLowerCase()] ?? 'application/octet-stream',
      await readFile(target),
      hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    );
    return;
  }
  if (decoded.startsWith('/assets/')) {
    send(res, 404, 'text/plain; charset=utf-8', 'Not found', 'no-store');
    return;
  }
  send(res, 200, TYPES['.html'], await readFile(index), 'no-store');
}
