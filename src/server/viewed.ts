import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ViewedRequest, ViewedState } from '../shared/types.ts';
import { HttpError } from './git.ts';

export const MAX_MARKS = 5000;

export interface ViewedStore {
  read(): Promise<ViewedState>;
  set(req: ViewedRequest): Promise<ViewedState>;
}

export function parseViewedRequest(body: string): ViewedRequest {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new HttpError(400, 'Body must be JSON');
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new HttpError(400, 'Body must be an object');
  const { key, hash, viewed } = data as Record<string, unknown>;
  if (typeof key !== 'string' || key.length === 0 || key.length > 2000)
    throw new HttpError(400, 'key must be a string of 1 to 2000 characters');
  if (typeof hash !== 'string' || !/^[0-9a-f]{40}$/.test(hash)) throw new HttpError(400, 'hash must be 40 hex characters');
  if (typeof viewed !== 'boolean') throw new HttpError(400, 'viewed must be a boolean');
  return { key, hash, viewed };
}

export function createViewedStore(gitDir: string): ViewedStore {
  const dir = join(gitDir, 'dekho');
  const file = join(dir, 'viewed.json');
  let queue: Promise<unknown> = Promise.resolve();

  async function load(): Promise<Record<string, string>> {
    try {
      const data: unknown = JSON.parse(await readFile(file, 'utf8'));
      const marks = (data as { marks?: unknown })?.marks;
      if (typeof marks !== 'object' || marks === null || Array.isArray(marks)) return {};
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(marks)) if (typeof v === 'string') out[k] = v;
      return out;
    } catch {
      return {};
    }
  }

  async function save(marks: Record<string, string>): Promise<void> {
    await mkdir(dir, { recursive: true });
    const tmp = join(dir, `viewed.json.${process.pid}.${randomBytes(4).toString('hex')}.tmp`);
    try {
      await writeFile(tmp, JSON.stringify({ marks }), 'utf8');
      await rename(tmp, file);
    } catch (err) {
      await rm(tmp, { force: true });
      throw err;
    }
  }

  return {
    async read() {
      await queue.catch(() => undefined);
      return { marks: await load() };
    },
    set(req) {
      const run = queue
        .catch(() => undefined)
        .then(async () => {
          const marks = await load();
          delete marks[req.key];
          if (req.viewed) marks[req.key] = req.hash;
          const keys = Object.keys(marks);
          for (let i = 0; i < keys.length - MAX_MARKS; i++) delete marks[keys[i]];
          await save(marks);
          return { marks };
        });
      queue = run;
      return run;
    },
  };
}
