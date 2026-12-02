import { watch, type FSWatcher } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { relative, sep } from 'node:path';
import { gitRun } from './git.ts';

const IGNORED = [
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)\.git\/(objects|logs|dekho)(\/|$)/,
  /^(dist|build|\.nuxt|\.next|target|out|coverage)(\/|$)/,
];
export const MAX_CLIENTS = 20;
const GITDIR_IGNORED = /^(objects|logs|dekho)(\/|$)/;

export interface EventHub {
  add(res: ServerResponse): boolean;
  close(): void;
}

export function isIgnored(name: string): boolean {
  const p = name.split(sep).join('/');
  return IGNORED.some((re) => re.test(p));
}

export function createEventHub(
  root: string,
  gitDir: string,
  options: { debounceMs?: number; pingMs?: number; pollMs?: number; platform?: NodeJS.Platform } = {},
): EventHub {
  const debounceMs = options.debounceMs ?? 300;
  const pingMs = options.pingMs ?? 25_000;
  const pollMs = options.pollMs ?? 2000;
  const clients = new Set<ServerResponse>();
  let watchers: FSWatcher[] = [];
  let timer: NodeJS.Timeout | null = null;
  let ping: NodeJS.Timeout | null = null;
  let poll: NodeJS.Timeout | null = null;
  let lastPoll: string | null = null;

  const broadcast = () => {
    timer = null;
    const msg = `event: change\ndata: ${JSON.stringify({ at: Date.now() })}\n\n`;
    for (const c of clients) c.write(msg);
  };
  const trigger = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(broadcast, debounceMs);
  };

  const startPolling = () => {
    stopWatchers();
    if (poll) return;
    const tick = async () => {
      try {
        const [st, head] = await Promise.all([
          gitRun(root, ['status', '--porcelain=v2', '-z'], [0]),
          gitRun(root, ['rev-parse', 'HEAD'], [0, 128]),
        ]);
        const snap = st.stdout + '\0' + head.stdout;
        if (lastPoll !== null && snap !== lastPoll) trigger();
        lastPoll = snap;
      } catch {
        return;
      }
    };
    void tick();
    poll = setInterval(() => void tick(), pollMs);
  };

  const stopWatchers = () => {
    for (const w of watchers) w.close();
    watchers = [];
  };

  const start = () => {
    ping = setInterval(() => {
      for (const c of clients) c.write(': ping\n\n');
    }, pingMs);
    if ((options.platform ?? process.platform) === 'linux') {
      startPolling();
      return;
    }
    try {
      const w = watch(root, { recursive: true }, (_e, name) => {
        if (name === null || !isIgnored(String(name))) trigger();
      });
      w.on('error', startPolling);
      watchers.push(w);
      const rel = relative(root, gitDir);
      if (rel.startsWith('..') || rel === gitDir) {
        const g = watch(gitDir, { recursive: true }, (_e, name) => {
          if (name === null || !GITDIR_IGNORED.test(String(name).split(sep).join('/'))) trigger();
        });
        g.on('error', startPolling);
        watchers.push(g);
      }
    } catch {
      startPolling();
    }
  };

  const stop = () => {
    stopWatchers();
    if (timer) clearTimeout(timer);
    if (ping) clearInterval(ping);
    if (poll) clearInterval(poll);
    timer = ping = poll = null;
    lastPoll = null;
  };

  return {
    add(res) {
      if (clients.size >= MAX_CLIENTS) return false;
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
        'x-content-type-options': 'nosniff',
      });
      res.write('retry: 2000\n\n');
      clients.add(res);
      if (clients.size === 1) start();
      res.on('close', () => {
        clients.delete(res);
        if (clients.size === 0) stop();
      });
      return true;
    },
    close() {
      for (const c of clients) c.end();
      clients.clear();
      stop();
    },
  };
}
