import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { API } from '../shared/types.ts';
import { GitError, HttpError } from './git.ts';
import { getRepoInfo } from './repo.ts';
import { getChanges, getCompare, getFile } from './sources.ts';
import { applyStage, parseStageRequest } from './stage.ts';
import { serveStatic } from './static.ts';
import { createViewedStore, parseViewedRequest } from './viewed.ts';
import { createEventHub, type EventHub } from './watch.ts';

const MAX_BODY = 64 * 1024;

export interface DekhoOptions {
  root: string;
  gitDir: string;
  webDir?: string | null;
  debounceMs?: number;
}

export interface DekhoServer {
  server: Server;
  events: EventHub;
  listen(port: number): Promise<number>;
  close(): Promise<void>;
}

const API_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, API_HEADERS);
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const onData = (c: Buffer) => {
      size += c.length;
      if (size <= MAX_BODY) {
        chunks.push(c);
        return;
      }
      req.off('data', onData);
      req.pause();
      reject(new HttpError(413, 'Request body is too large.'));
    };
    req.on('data', onData);
    req.on('end', () => {
      if (size <= MAX_BODY) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

export function createDekhoServer(opts: DekhoOptions): DekhoServer {
  const here = fileURLToPath(import.meta.url);
  const webDir = opts.webDir !== undefined ? opts.webDir : here.endsWith('.ts') ? null : fileURLToPath(new URL('../web/', import.meta.url));
  const viewed = createViewedStore(opts.gitDir);
  const events = createEventHub(opts.root, opts.gitDir, { debounceMs: opts.debounceMs });
  let port = 0;

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const host = req.headers.host;
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
      json(res, 403, { error: 'Host not allowed' });
      return;
    }
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
    const path = url.pathname;
    const q = Object.fromEntries(url.searchParams);
    const ws = q.ws === '1';
    if (method === 'POST') {
      if (path !== API.stage && path !== API.unstage) {
        json(res, 405, { error: 'Method not allowed' });
        return;
      }
      if (req.headers.origin !== `http://127.0.0.1:${port}` && req.headers.origin !== `http://localhost:${port}`) {
        json(res, 403, { error: 'Origin not allowed' });
        return;
      }
      if (!(req.headers['content-type'] ?? '').startsWith('application/json')) {
        json(res, 415, { error: 'Content-Type must be application/json' });
        return;
      }
      await applyStage(opts.root, path === API.stage ? 'stage' : 'unstage', parseStageRequest(await readBody(req)));
      json(res, 200, { ok: true });
      return;
    }
    if (method === 'PUT') {
      if (path !== API.viewed) {
        json(res, 405, { error: 'Method not allowed' });
        return;
      }
      const origin = req.headers.origin;
      if (origin !== undefined && origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) {
        json(res, 403, { error: 'Origin not allowed' });
        return;
      }
      json(res, 200, await viewed.set(parseViewedRequest(await readBody(req))));
      return;
    }
    if (method !== 'GET') {
      json(res, 405, { error: 'Method not allowed' });
      return;
    }
    if (path === '/api' || path.startsWith('/api/')) {
      switch (path) {
        case API.repo:
          json(res, 200, await getRepoInfo(opts.root));
          return;
        case API.changes:
          json(res, 200, await getChanges(opts.root, ws));
          return;
        case API.compare:
          json(res, 200, await getCompare(opts.root, { base: q.base, head: q.head, commit: q.commit, ws }));
          return;
        case API.file:
          json(res, 200, await getFile(opts.root, { ...q, ws }));
          return;
        case API.viewed:
          json(res, 200, await viewed.read());
          return;
        case API.events:
          if (!events.add(res)) json(res, 503, { error: 'Too many open pages are watching this repo.' });
          return;
        default:
          json(res, 404, { error: 'Not found' });
          return;
      }
    }
    await serveStatic(webDir, path, res);
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (err instanceof HttpError) {
        if (err.status === 413) {
          res.setHeader('connection', 'close');
          res.on('finish', () => req.destroy());
        }
        json(res, err.status, { error: err.message });
        return;
      }
      if (err instanceof GitError) console.error(`dekho: ${err.message}\n${err.stderr.trim()}`);
      else console.error('dekho:', err);
      json(res, 500, { error: err instanceof GitError ? 'git failed' : 'Server error' });
    });
  });

  return {
    server,
    events,
    listen(p) {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(p, '127.0.0.1', () => {
          server.off('error', reject);
          port = (server.address() as AddressInfo).port;
          resolve(port);
        });
      });
    },
    close() {
      events.close();
      return new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}
