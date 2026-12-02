import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { request, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ChangesResponse, CompareResponse, FileDiff, RepoInfo, ViewedState } from '../shared/types.ts';
import { LARGE_DIFF_LINES } from '../shared/types.ts';
import { LARGE_DIFF_BYTES } from './parse.ts';
import { createDekhoServer, type DekhoServer } from './server.ts';
import { MAX_UNTRACKED, MAX_UNTRACKED_BYTES } from './sources.ts';
import { createEventHub, isIgnored, MAX_CLIENTS } from './watch.ts';

for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

const dirs: string[] = [];
const servers: DekhoServer[] = [];

function makeRepo(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dekho-test-')));
  dirs.push(dir);
  g(dir, 'init', '-q', '-b', 'main');
  g(dir, 'config', 'user.name', 'Test');
  g(dir, 'config', 'user.email', 'test@example.com');
  g(dir, 'config', 'commit.gpgsign', 'false');
  return dir;
}

function g(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

function write(root: string, path: string, content: string | Buffer) {
  mkdirSync(join(root, path, '..'), { recursive: true });
  writeFileSync(join(root, path), content);
}

function commit(root: string, msg: string) {
  g(root, 'add', '-A');
  g(root, 'commit', '-q', '-m', msg);
}

async function start(root: string, webDir: string | null = null) {
  const gitDir = g(root, 'rev-parse', '--absolute-git-dir').trim();
  const app = createDekhoServer({ root, gitDir, webDir });
  servers.push(app);
  const port = await app.listen(0);
  return { app, port };
}

interface Res {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

function call(
  port: number,
  path: string,
  opts: { method?: string; host?: string; body?: string; headers?: Record<string, string> } = {},
): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: opts.method ?? 'GET',
        headers: { host: opts.host ?? `127.0.0.1:${port}`, ...(opts.headers ?? {}) },
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on('error', reject);
    if (opts.body !== undefined) req.write(opts.body);
    req.end();
  });
}

async function getJson<T>(port: number, path: string): Promise<T> {
  const r = await call(port, path);
  if (r.status !== 200) throw new Error(`${path} → ${r.status} ${r.body}`);
  return JSON.parse(r.body) as T;
}

afterAll(async () => {
  await Promise.all(servers.map((s) => s.close()));
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe('changes', () => {
  let root: string;
  let port: number;
  beforeAll(async () => {
    root = makeRepo();
    write(root, 'a.txt', 'one\ntwo\nthree\n');
    write(root, 'ws.txt', 'alpha beta\n');
    write(root, 'gone.txt', 'bye\n');
    commit(root, 'init');
    write(root, 'a.txt', 'one\nTWO\nthree\n');
    g(root, 'add', 'a.txt');
    write(root, 'a.txt', 'one\nTWO\nthree\nfour\n');
    write(root, 'ws.txt', 'alpha    beta\n');
    g(root, 'rm', '-q', 'gone.txt');
    write(root, 'new dir/naïve file.md', 'hello\n');
    ({ port } = await start(root));
  });

  it('shows a file staged and unstaged in both arrays', async () => {
    const c = await getJson<ChangesResponse>(port, '/api/changes');
    const staged = c.staged.find((f) => f.path === 'a.txt')!;
    const unstaged = c.unstaged.find((f) => f.path === 'a.txt')!;
    expect(staged).toMatchObject({ status: 'M', additions: 1, deletions: 1 });
    expect(staged.hunks[0].lines.filter((l) => l.type !== 'ctx')).toEqual([
      { type: 'del', text: 'two', oldNo: 2, newNo: null },
      { type: 'add', text: 'TWO', oldNo: null, newNo: 2 },
    ]);
    expect(unstaged).toMatchObject({ status: 'M', additions: 1, deletions: 0 });
    expect(unstaged.hunks[0].lines.filter((l) => l.type === 'add')).toEqual([{ type: 'add', text: 'four', oldNo: null, newNo: 4 }]);
    expect(staged.hash).toMatch(/^[0-9a-f]{40}$/);
    expect(staged.hash).not.toBe(unstaged.hash);
  });

  it('lists deletions staged and untracked files as U in unstaged', async () => {
    const c = await getJson<ChangesResponse>(port, '/api/changes');
    expect(c.staged.find((f) => f.path === 'gone.txt')).toMatchObject({ status: 'D', deletions: 1 });
    const u = c.unstaged.find((f) => f.path === 'new dir/naïve file.md');
    expect(u).toMatchObject({ status: 'U', additions: 1, deletions: 0, oldPath: null, language: 'md' });
    expect(u!.hunks[0].lines).toEqual([{ type: 'add', text: 'hello', oldNo: null, newNo: 1 }]);
  });

  it('hides whitespace-only changes with ws=1', async () => {
    const plain = await getJson<ChangesResponse>(port, '/api/changes');
    expect(plain.unstaged.map((f) => f.path)).toContain('ws.txt');
    const ws = await getJson<ChangesResponse>(port, '/api/changes?ws=1');
    expect(ws.unstaged.map((f) => f.path)).not.toContain('ws.txt');
    expect(ws.unstaged.map((f) => f.path)).toContain('a.txt');
  });

  it('returns one file for staged, unstaged and untracked', async () => {
    const s = await getJson<FileDiff>(port, '/api/file?source=staged&path=a.txt');
    expect(s).toMatchObject({ path: 'a.txt', additions: 1, deletions: 1, tooLarge: false });
    const u = await getJson<FileDiff>(port, `/api/file?source=unstaged&path=${encodeURIComponent('new dir/naïve file.md')}`);
    expect(u).toMatchObject({ status: 'U', additions: 1 });
    const missing = await call(port, '/api/file?source=staged&path=nope.txt');
    expect(missing.status).toBe(404);
    const outside = await call(port, `/api/file?source=unstaged&path=${encodeURIComponent('../../etc/hosts')}`);
    expect(outside.status).toBe(404);
    const bad = await call(port, '/api/file?source=other&path=a.txt');
    expect(bad.status).toBe(400);
  });

  it('works before the first commit', async () => {
    const fresh = makeRepo();
    write(fresh, 'first.ts', 'export {};\n');
    g(fresh, 'add', 'first.ts');
    const { port: p } = await start(fresh);
    const c = await getJson<ChangesResponse>(p, '/api/changes');
    expect(c.staged).toHaveLength(1);
    expect(c.staged[0]).toMatchObject({ path: 'first.ts', status: 'A', language: 'ts' });
    const repo = await getJson<RepoInfo>(p, '/api/repo');
    expect(repo.branch).toBe('main');
  });
});

describe('large and binary files', () => {
  let root: string;
  let port: number;
  beforeAll(async () => {
    root = makeRepo();
    write(root, 'keep.txt', 'x\n');
    write(root, 'img.bin', Buffer.from([0, 1, 2, 3, 0, 5]));
    write(root, 'renamed-from.txt', 'a\nb\nc\nd\ne\nf\ng\nh\n');
    commit(root, 'init');
    const n = LARGE_DIFF_LINES + 5;
    write(root, 'big.txt', Array.from({ length: n }, (_, i) => `line ${i}`).join('\n') + '\n');
    write(root, 'img.bin', Buffer.from([0, 1, 2, 3, 0, 5, 6, 7, 8, 9]));
    g(root, 'mv', 'renamed-from.txt', 'renamed-to.txt');
    write(root, 'renamed-to.txt', 'a\nb\nc\nd\ne\nf\ng\nH\n');
    g(root, 'add', '-A');
    ({ port } = await start(root));
  });

  it('folds a large file and /api/file gives all hunks', async () => {
    const n = LARGE_DIFF_LINES + 5;
    const c = await getJson<ChangesResponse>(port, '/api/changes');
    const big = c.staged.find((f) => f.path === 'big.txt')!;
    expect(big).toMatchObject({ tooLarge: true, hunks: [], additions: n, deletions: 0 });
    const full = await getJson<FileDiff>(port, '/api/file?source=staged&path=big.txt');
    expect(full.tooLarge).toBe(false);
    expect(full.hunks.flatMap((h) => h.lines)).toHaveLength(n);
    expect(full.hash).toBe(big.hash);
  });

  it('reports binary sizes', async () => {
    const c = await getJson<ChangesResponse>(port, '/api/changes');
    expect(c.staged.find((f) => f.path === 'img.bin')).toMatchObject({ binary: true, hunks: [], oldSize: 6, newSize: 10 });
  });

  it('detects a staged rename with edits, also in /api/file', async () => {
    const c = await getJson<ChangesResponse>(port, '/api/changes');
    const r = c.staged.find((f) => f.path === 'renamed-to.txt')!;
    expect(r).toMatchObject({ status: 'R', oldPath: 'renamed-from.txt', additions: 1, deletions: 1 });
    const one = await getJson<FileDiff>(port, '/api/file?source=staged&path=renamed-to.txt');
    expect(one).toMatchObject({ status: 'R', oldPath: 'renamed-from.txt', hash: r.hash });
  });
});

describe('compare', () => {
  let root: string;
  let port: number;
  let featureCommits: string[];
  let rootSha: string;
  beforeAll(async () => {
    root = makeRepo();
    write(root, 'base.txt', 'base\n');
    commit(root, 'root');
    rootSha = g(root, 'rev-parse', 'HEAD').trim();
    g(root, 'checkout', '-q', '-b', 'feature');
    write(root, 'f1.txt', 'one\n');
    commit(root, 'feat one');
    write(root, 'f2.txt', 'two\n');
    commit(root, 'feat two');
    featureCommits = [g(root, 'rev-parse', 'HEAD').trim(), g(root, 'rev-parse', 'HEAD~1').trim()];
    g(root, 'checkout', '-q', 'main');
    write(root, 'main-only.txt', 'later\n');
    commit(root, 'main after split');
    g(root, 'checkout', '-q', '--orphan', 'lonely');
    g(root, 'rm', '-rq', '--cached', '.');
    rmSync(join(root, 'base.txt'));
    rmSync(join(root, 'main-only.txt'));
    write(root, 'solo.txt', 'solo\n');
    g(root, 'add', 'solo.txt');
    g(root, 'commit', '-q', '-m', 'orphan root');
    g(root, 'checkout', '-q', '-f', 'main');
    ({ port } = await start(root));
  });

  it('is three-dot: commits on base after the split do not show', async () => {
    const c = await getJson<CompareResponse>(port, '/api/compare?base=main&head=feature');
    expect(c.empty).toBeNull();
    expect(c.mergeBase).toBe(rootSha);
    expect(c.files.map((f) => f.path).sort()).toEqual(['f1.txt', 'f2.txt']);
    expect(c.commits.map((x) => x.sha)).toEqual(featureCommits);
    expect(c.commits[0]).toMatchObject({ subject: 'feat two', author: 'Test', files: ['f2.txt'] });
    expect(c.commits[1].files).toEqual(['f1.txt']);
    expect(c.commits[0].shortSha.length).toBeGreaterThanOrEqual(4);
  });

  it('limits files to one commit but keeps the full commit list', async () => {
    const short = featureCommits[1].slice(0, 8);
    const c = await getJson<CompareResponse>(port, `/api/compare?base=main&head=feature&commit=${short}`);
    expect(c.files.map((f) => f.path)).toEqual(['f1.txt']);
    expect(c.commits).toHaveLength(2);
    const one = await getJson<FileDiff>(port, `/api/file?source=compare&base=main&head=feature&commit=${short}&path=f1.txt`);
    expect(one).toMatchObject({ path: 'f1.txt', status: 'A' });
  });

  it('diffs a root commit against the empty tree', async () => {
    const sha = g(root, 'rev-parse', 'lonely').trim();
    const c = await getJson<CompareResponse>(port, `/api/compare?base=main&head=lonely&commit=${sha}`);
    expect(c.mergeBase).toBeNull();
    expect(c.files).toHaveLength(1);
    expect(c.files[0]).toMatchObject({ path: 'solo.txt', status: 'A', additions: 1 });
  });

  it('returns an empty message, not a 500, for branches with no common history', async () => {
    const c = await getJson<CompareResponse>(port, '/api/compare?base=main&head=lonely');
    expect(c).toMatchObject({ mergeBase: null, files: [], empty: 'lonely and main have no common history.' });
    expect(c.commits).toHaveLength(1);
  });

  it('rejects a commit outside the range', async () => {
    const r = await call(port, `/api/compare?base=main&head=feature&commit=${rootSha}`);
    expect(r.status).toBe(400);
  });

  it('gives empty messages', async () => {
    const same = await getJson<CompareResponse>(port, '/api/compare?base=main&head=main');
    expect(same).toMatchObject({ empty: 'Base and head are the same branch. Pick two different branches.', files: [], commits: [] });
    const none = await getJson<CompareResponse>(port, '/api/compare?base=feature&head=main~1');
    expect(none.empty).toBe('main~1 has no commits that feature does not have.');
    expect(none.files).toEqual([]);
  });

  it('rejects bad refs with 400', async () => {
    for (const q of ['base=nope&head=feature', 'base=main&head=--output=x', 'base=-x&head=main', 'head=main']) {
      const r = await call(port, `/api/compare?${q}`);
      expect(r.status, q).toBe(400);
      expect(JSON.parse(r.body)).toHaveProperty('error');
    }
  });

  it('lists branches with the current one first and main as default base', async () => {
    g(root, 'checkout', '-q', 'feature');
    const repo = await getJson<RepoInfo>(port, '/api/repo');
    expect(repo).toMatchObject({ branch: 'feature', branches: ['feature', 'lonely', 'main'], defaultBase: 'main', root });
    g(root, 'checkout', '-q', '--detach', 'HEAD');
    expect((await getJson<RepoInfo>(port, '/api/repo')).branch).toBeNull();
    g(root, 'checkout', '-q', 'main');
  });
});

describe('http', () => {
  let root: string;
  let port: number;
  let webPort: number;
  beforeAll(async () => {
    root = makeRepo();
    write(root, 'a.txt', 'a\n');
    commit(root, 'init');
    write(root, 'a.txt', 'b\n');
    ({ port } = await start(root));
    const web = join(root, '..', `web-${Date.now()}`);
    dirs.push(web);
    write(web, 'index.html', '<!doctype html><title>dekho</title>');
    write(web, 'assets/app-123.js', 'console.log(1)');
    ({ port: webPort } = await start(root, web));
  });

  it('rejects a wrong Host header with 403', async () => {
    for (const host of ['evil.com', `evil.com:${port}`, '127.0.0.1', `127.0.0.1:${port + 1}`]) {
      const r = await call(port, '/api/repo', { host });
      expect(r.status, host).toBe(403);
      expect(JSON.parse(r.body)).toHaveProperty('error');
    }
    expect((await call(port, '/api/repo', { host: `localhost:${port}` })).status).toBe(200);
  });

  it('sends API headers, 404 for unknown routes and 405 for other methods', async () => {
    const ok = await call(port, '/api/repo');
    expect(ok.headers['cache-control']).toBe('no-store');
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
    expect(ok.headers['content-type']).toMatch(/application\/json/);
    expect((await call(port, '/api/nope')).status).toBe(404);
    expect((await call(port, '/api/repo', { method: 'DELETE' })).status).toBe(405);
    expect((await call(port, '/api/changes', { method: 'PUT', body: '{}' })).status).toBe(405);
  });

  it('round-trips viewed marks and rejects bad bodies', async () => {
    expect(await getJson<ViewedState>(port, '/api/viewed')).toEqual({ marks: {} });
    const hash = 'c'.repeat(40);
    const put = (body: unknown, headers: Record<string, string> = {}) =>
      call(port, '/api/viewed', { method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
    const set = await put({ key: 'unstaged::a.txt', hash, viewed: true });
    expect(set.status).toBe(200);
    expect(JSON.parse(set.body)).toEqual({ marks: { 'unstaged::a.txt': hash } });
    expect(await getJson<ViewedState>(port, '/api/viewed')).toEqual({ marks: { 'unstaged::a.txt': hash } });
    const del = await put({ key: 'unstaged::a.txt', hash, viewed: false });
    expect(JSON.parse(del.body)).toEqual({ marks: {} });
    for (const bad of [
      { key: 'k', hash: 'xyz', viewed: true },
      { key: 'k', hash, viewed: 'yes' },
      { key: '', hash, viewed: true },
      { key: 'k'.repeat(2001), hash, viewed: true },
    ]) {
      expect((await put(bad)).status).toBe(400);
    }
    expect((await call(port, '/api/viewed', { method: 'PUT', body: '{not json' })).status).toBe(400);
    const big = await call(port, '/api/viewed', { method: 'PUT', body: 'x'.repeat(70 * 1024) });
    expect(big.status).toBe(413);
    expect(JSON.parse(big.body)).toEqual({ error: 'Request body is too large.' });
    expect((await put({ key: 'k', hash, viewed: true }, { origin: 'http://evil.com' })).status).toBe(403);
  });

  it('recovers from a corrupt viewed file', async () => {
    const gitDir = g(root, 'rev-parse', '--absolute-git-dir').trim();
    write(gitDir, 'dekho/viewed.json', '{broken');
    expect(await getJson<ViewedState>(port, '/api/viewed')).toEqual({ marks: {} });
  });

  it('serves the page with security headers and blocks path traversal', async () => {
    const page = await call(webPort, '/');
    expect(page.status).toBe(200);
    expect(page.body).toContain('<title>dekho</title>');
    expect(page.headers['content-security-policy']).toContain("default-src 'self'");
    expect(page.headers['x-frame-options']).toBe('DENY');
    expect(page.headers['cache-control']).toBe('no-store');
    const asset = await call(webPort, '/assets/app-123.js');
    expect(asset.headers['content-type']).toMatch(/javascript/);
    expect(asset.headers['cache-control']).toContain('immutable');
    expect((await call(webPort, '/some/route')).body).toContain('<title>dekho</title>');
    for (const p of [
      '/../package.json',
      '/..%2fpackage.json',
      '/%2e%2e/%2e%2e/package.json',
      '/..%2f..%2f' + root.slice(1) + '/.git/config',
      '/assets/..%2f..%2fa.txt',
    ]) {
      const r = await call(webPort, p);
      expect(r.body, p).not.toContain('"name"');
      expect(r.body, p).not.toContain('[core]');
      expect(r.body, p).not.toBe('b\n');
    }
  });

  it('shows a build hint when there is no built page', async () => {
    const r = await call(port, '/');
    expect(r.status).toBe(200);
    expect(r.body).toContain('npm run build');
  });

  it('pushes a change event when a file changes', async () => {
    const events = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('no change event within 3 s')), 3000);
      const req = request({ host: '127.0.0.1', port, path: '/api/events', headers: { host: `127.0.0.1:${port}` } }, (res) => {
        expect(res.headers['content-type']).toBe('text/event-stream');
        let buf = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => {
          buf += c;
          if (buf.includes('event: change')) {
            clearTimeout(timeout);
            req.destroy();
            resolve(buf);
          }
        });
        setTimeout(() => write(root, 'a.txt', 'changed\n'), 150);
      });
      req.on('error', () => undefined);
      req.end();
    });
    const data = /event: change\ndata: (.*)\n/.exec(events)![1];
    expect(JSON.parse(data).at).toBeTypeOf('number');
  });
});

describe('review fixes', () => {
  it('lists an untracked file named - without hanging git', async () => {
    const root = makeRepo();
    write(root, 'a.txt', 'a\n');
    commit(root, 'init');
    write(root, '-', 'dash\n');
    const { port } = await start(root);
    const c = await getJson<ChangesResponse>(port, '/api/changes');
    expect(c.unstaged.find((f) => f.path === '-')).toMatchObject({ status: 'U', additions: 1 });
    const one = await getJson<FileDiff>(port, '/api/file?source=unstaged&path=-');
    expect(one).toMatchObject({ path: '-', status: 'U', additions: 1 });
  });

  it('with ws=1 keeps renames and empty new files and counts only whitespace-only edits as hidden', async () => {
    const root = makeRepo();
    write(root, 'moved.txt', 'a\nb\n');
    write(root, 'ws.txt', 'alpha beta\n');
    commit(root, 'init');
    g(root, 'mv', 'moved.txt', 'moved-to.txt');
    write(root, 'empty.txt', '');
    g(root, 'add', 'empty.txt');
    write(root, 'ws.txt', 'alpha    beta\n');
    g(root, 'add', 'ws.txt');
    const { port } = await start(root);
    const c = await getJson<ChangesResponse>(port, '/api/changes?ws=1');
    const paths = c.staged.map((f) => f.path);
    expect(paths).toContain('moved-to.txt');
    expect(paths).toContain('empty.txt');
    expect(paths).not.toContain('ws.txt');
    expect(c.wsHidden).toBe(1);
    expect((await getJson<ChangesResponse>(port, '/api/changes')).wsHidden).toBe(0);
  });

  it('keeps the hash when whitespace mode toggles and the real change is the same', async () => {
    const root = makeRepo();
    write(root, 'mix.txt', 'one two\nkeep\nold\n');
    commit(root, 'init');
    write(root, 'mix.txt', 'one   two\nkeep\nnew\n');
    const { port } = await start(root);
    const plain = (await getJson<ChangesResponse>(port, '/api/changes?ws=0')).unstaged.find((f) => f.path === 'mix.txt')!;
    const ws = (await getJson<ChangesResponse>(port, '/api/changes?ws=1')).unstaged.find((f) => f.path === 'mix.txt')!;
    expect(plain.deletions).toBe(2);
    expect(ws.deletions).toBe(1);
    expect(ws.hash).toBe(plain.hash);
    write(root, 'mix.txt', 'one   two\nkeep\nnewer\n');
    const changed = (await getJson<ChangesResponse>(port, '/api/changes?ws=1')).unstaged.find((f) => f.path === 'mix.txt')!;
    expect(changed.hash).not.toBe(plain.hash);
  });

  it('folds a diff over the byte limit but /api/file still gives all hunks', async () => {
    const root = makeRepo();
    write(root, 'keep.txt', 'x\n');
    commit(root, 'init');
    const line = 'y'.repeat(70 * 1024);
    const lines = 10;
    expect(lines * line.length).toBeGreaterThan(LARGE_DIFF_BYTES);
    write(root, 'wide.txt', Array.from({ length: lines }, () => line).join('\n') + '\n');
    g(root, 'add', 'wide.txt');
    const { port } = await start(root);
    const c = await getJson<ChangesResponse>(port, '/api/changes');
    expect(c.staged.find((f) => f.path === 'wide.txt')).toMatchObject({ tooLarge: true, hunks: [], additions: lines, deletions: 0 });
    const full = await getJson<FileDiff>(port, '/api/file?source=staged&path=wide.txt');
    expect(full.tooLarge).toBe(false);
    expect(full.hunks.flatMap((h) => h.lines)).toHaveLength(lines);
  });

  it('does not diff an untracked file over 5 MB and /api/file answers 400', async () => {
    const root = makeRepo();
    write(root, 'keep.txt', 'x\n');
    commit(root, 'init');
    const size = MAX_UNTRACKED_BYTES + 10;
    write(root, 'huge.log', Buffer.alloc(size, 97));
    const { port } = await start(root);
    const c = await getJson<ChangesResponse>(port, '/api/changes');
    expect(c.unstaged.find((f) => f.path === 'huge.log')).toMatchObject({
      status: 'U',
      binary: false,
      tooLarge: true,
      hunks: [],
      additions: 0,
      deletions: 0,
      newSize: size,
    });
    const r = await call(port, '/api/file?source=unstaged&path=huge.log');
    expect(r.status).toBe(400);
    expect(JSON.parse(r.body)).toEqual({ error: 'File is too large to show' });
  });

  it('reports how many untracked files were skipped over the limit', async () => {
    const root = makeRepo();
    write(root, 'keep.txt', 'x\n');
    commit(root, 'init');
    for (let i = 0; i < MAX_UNTRACKED + 3; i++) write(root, `many/f${i}.txt`, `${i}\n`);
    const { port } = await start(root);
    const c = await getJson<ChangesResponse>(port, '/api/changes');
    expect(c.unstaged).toHaveLength(MAX_UNTRACKED);
    expect(c.untrackedSkipped).toBe(3);
  }, 60_000);

  it('answers 503 to more than the allowed number of event clients', async () => {
    const root = makeRepo();
    write(root, 'a.txt', 'a\n');
    commit(root, 'init');
    const { port } = await start(root);
    const open: ReturnType<typeof request>[] = [];
    await Promise.all(
      Array.from(
        { length: MAX_CLIENTS },
        () =>
          new Promise<void>((resolve, reject) => {
            const req = request({ host: '127.0.0.1', port, path: '/api/events', headers: { host: `127.0.0.1:${port}` } }, (res) => {
              if (res.statusCode === 200) resolve();
              else reject(new Error(`status ${res.statusCode}`));
            });
            req.on('error', () => undefined);
            req.end();
            open.push(req);
          }),
      ),
    );
    const extra = await call(port, '/api/events');
    expect(extra.status).toBe(503);
    for (const r of open) r.destroy();
  });

  it('ignores build output folders at the repo root', () => {
    for (const p of ['dist/a.js', 'build', '.nuxt/x', '.next/y', 'target/z', 'out/o', 'coverage/c', 'node_modules/x'])
      expect(isIgnored(p), p).toBe(true);
    for (const p of ['src/dist.ts', 'src/out/a.ts', 'distribution/a']) expect(isIgnored(p), p).toBe(false);
  });

  it('polls git instead of watching on Linux', async () => {
    const root = makeRepo();
    write(root, 'a.txt', 'a\n');
    commit(root, 'init');
    const gitDir = g(root, 'rev-parse', '--absolute-git-dir').trim();
    const hub = createEventHub(root, gitDir, { platform: 'linux', pollMs: 100, debounceMs: 20 });
    let out = '';
    const fake = { writeHead: () => fake, write: (c: string) => ((out += c), true), on: () => fake, end: () => undefined };
    hub.add(fake as unknown as ServerResponse);
    await new Promise((r) => setTimeout(r, 250));
    write(root, 'a.txt', 'changed\n');
    await expect.poll(() => out, { timeout: 3000 }).toContain('event: change');
    hub.close();
  });
});

describe('stage and unstage', () => {
  const paths = (r: ChangesResponse) => ({ staged: r.staged.map((f) => f.path).sort(), unstaged: r.unstaged.map((f) => f.path).sort() });

  async function setup() {
    const root = makeRepo();
    write(root, 'a.txt', 'one\n');
    write(root, 'old.txt', 'keep me\nline two\nline three\n');
    commit(root, 'init');
    write(root, 'a.txt', 'one\ntwo\n');
    write(root, 'new.txt', 'fresh\n');
    const { port } = await start(root);
    const origin = `http://127.0.0.1:${port}`;
    const post = (route: string, body: unknown, headers: Record<string, string> = {}) =>
      call(port, route, {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json', origin, ...headers },
      });
    return { root, port, post };
  }

  it('stages and unstages a modified file and an untracked file', async () => {
    const { port, post } = await setup();
    expect((await post('/api/stage', { path: 'a.txt' })).status).toBe(200);
    expect((await post('/api/stage', { path: 'new.txt' })).status).toBe(200);
    expect(paths(await getJson<ChangesResponse>(port, '/api/changes'))).toEqual({ staged: ['a.txt', 'new.txt'], unstaged: [] });
    expect((await post('/api/unstage', { path: 'a.txt' })).status).toBe(200);
    expect((await post('/api/unstage', { path: 'new.txt' })).status).toBe(200);
    expect(paths(await getJson<ChangesResponse>(port, '/api/changes'))).toEqual({ staged: [], unstaged: ['a.txt', 'new.txt'] });
  });

  it('unstages both sides of a staged rename', async () => {
    const { root, port, post } = await setup();
    g(root, 'mv', 'old.txt', 'moved.txt');
    const before = await getJson<ChangesResponse>(port, '/api/changes');
    expect(before.staged.find((f) => f.path === 'moved.txt')).toMatchObject({ status: 'R', oldPath: 'old.txt' });
    expect((await post('/api/unstage', { path: 'moved.txt' })).status).toBe(200);
    expect(paths(await getJson<ChangesResponse>(port, '/api/changes')).staged).toEqual([]);
  });

  it('unstages a new file before the first commit', async () => {
    const root = makeRepo();
    write(root, 'first.txt', 'hi\n');
    g(root, 'add', 'first.txt');
    const { port } = await start(root);
    const r = await call(port, '/api/unstage', {
      method: 'POST',
      body: JSON.stringify({ path: 'first.txt' }),
      headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` },
    });
    expect(r.status).toBe(200);
    expect(paths(await getJson<ChangesResponse>(port, '/api/changes'))).toEqual({ staged: [], unstaged: ['first.txt'] });
  });

  it('rejects requests from other sites, without JSON, or for paths not in the list', async () => {
    const { root, port, post } = await setup();
    expect((await post('/api/stage', { path: 'a.txt' }, { origin: 'http://evil.com' })).status).toBe(403);
    expect(
      (
        await call(port, '/api/stage', {
          method: 'POST',
          body: JSON.stringify({ path: 'a.txt' }),
          headers: { 'content-type': 'application/json' },
        })
      ).status,
    ).toBe(403);
    expect((await post('/api/stage', { path: 'a.txt' }, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await post('/api/stage', { path: 'not-changed.txt' })).status).toBe(400);
    expect((await post('/api/stage', { path: '../outside' })).status).toBe(400);
    expect((await post('/api/unstage', { path: 'a.txt' })).status).toBe(400);
    expect((await post('/api/stage', { path: 42 })).status).toBe(400);
    expect((await post('/api/changes', { path: 'a.txt' })).status).toBe(405);
    expect(g(root, 'diff', '--cached', '--name-only')).toBe('');
  });
});
