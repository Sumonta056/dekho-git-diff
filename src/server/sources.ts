import { createHash } from 'node:crypto';
import { lstat, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { ChangesResponse, Commit, CompareResponse, FileDiff, Source } from '../shared/types.ts';
import { DIFF_FLAGS, EMPTY_TREE, HttpError, checkRef, git, gitRun, literal, resolveCommit } from './git.ts';
import { parseDiff, toFileDiff, unquoteName, type ParsedFile } from './parse.ts';
import { languageOf } from './language.ts';

export const MAX_UNTRACKED = 500;
export const MAX_UNTRACKED_BYTES = 5 * 1024 * 1024;

function diffArgs(ws: boolean, extra: string[]): string[] {
  return ['diff', ...DIFF_FLAGS, ...(ws ? ['-w'] : []), ...extra];
}

async function blobSize(root: string, id: string | null, workPath: string | null): Promise<number | null> {
  if (id !== null && !/^0+$/.test(id)) {
    const r = await gitRun(root, ['cat-file', '-s', id], [0, 128]);
    if (r.code === 0) return Number(r.stdout.trim());
  }
  if (workPath === null) return null;
  try {
    return (await stat(join(root, workPath))).size;
  } catch {
    return null;
  }
}

function isWhitespaceOnly(f: ParsedFile): boolean {
  return f.status === 'M' && !f.binary && f.oldPath === null && !f.modeChanged && f.additions + f.deletions === 0;
}

async function finish(root: string, files: ParsedFile[], ws: boolean, worktree: boolean): Promise<FileDiff[]> {
  const kept = ws ? files.filter((f) => !isWhitespaceOnly(f)) : files;
  return Promise.all(
    kept.map(async (f) => {
      if (f.binary) {
        const hasOld = f.status !== 'A' && f.status !== 'U';
        const hasNew = f.status !== 'D';
        f.oldSize = hasOld ? await blobSize(root, f.oldId, null) : null;
        f.newSize = hasNew ? await blobSize(root, f.newId, worktree ? f.path : null) : null;
      }
      return toFileDiff(f);
    }),
  );
}

async function countWsHidden(root: string, ws: boolean, range: string[], shown: FileDiff[]): Promise<number> {
  if (!ws) return 0;
  const out = await git(root, ['diff', '--no-color', '--no-ext-diff', '-M', '--name-only', '-z', ...range]);
  const names = new Set(shown.map((f) => f.path));
  return out.split('\0').filter((p) => p.length > 0 && !names.has(p)).length;
}

async function untrackedList(root: string, path?: string): Promise<string[]> {
  const args = ['ls-files', '--others', '--exclude-standard', '-z'];
  if (path !== undefined) args.push('--', literal(path));
  const out = await git(root, args);
  return out.split('\0').filter((p) => p.length > 0 && !p.endsWith('/'));
}

function largeUntracked(path: string, size: number, mtimeMs: number): ParsedFile {
  return {
    path,
    oldPath: null,
    status: 'U',
    binary: false,
    oldSize: null,
    newSize: size,
    additions: 0,
    deletions: 0,
    tooLarge: true,
    hunks: [],
    hash: createHash('sha1').update(`untracked\0${path}\0${size}\0${mtimeMs}`).digest('hex'),
    language: languageOf(path),
    oldId: null,
    newId: null,
    modeChanged: false,
  };
}

async function untrackedDiff(root: string, path: string, full: boolean): Promise<ParsedFile | null> {
  let info;
  try {
    info = await lstat(join(root, path));
  } catch {
    return null;
  }
  if (info.isFile() && info.size > MAX_UNTRACKED_BYTES) {
    if (full) throw new HttpError(400, 'File is too large to show');
    return largeUntracked(path, info.size, info.mtimeMs);
  }
  try {
    const r = await gitRun(root, ['diff', ...DIFF_FLAGS, '--no-index', '--', '/dev/null', './' + path], [0, 1]);
    const f = parseDiff(r.stdout, { full })[0];
    if (!f) return null;
    f.status = 'U';
    f.oldPath = null;
    f.path = path;
    return f;
  } catch {
    return null;
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function getChanges(root: string, ws: boolean): Promise<ChangesResponse> {
  const [stagedRaw, unstagedRaw, untracked] = await Promise.all([
    git(root, diffArgs(ws, ['--cached'])),
    git(root, diffArgs(ws, [])),
    untrackedList(root),
  ]);
  const extra = await mapLimit(untracked.slice(0, MAX_UNTRACKED), 8, (p) => untrackedDiff(root, p, false));
  const unstagedFiles = [...parseDiff(unstagedRaw), ...extra.filter((f): f is ParsedFile => f !== null)];
  const [staged, unstaged] = await Promise.all([finish(root, parseDiff(stagedRaw), ws, false), finish(root, unstagedFiles, ws, true)]);
  const [hiddenStaged, hiddenUnstaged] = await Promise.all([
    countWsHidden(root, ws, ['--cached'], staged),
    countWsHidden(root, ws, [], unstaged),
  ]);
  return {
    staged,
    unstaged,
    untrackedSkipped: Math.max(0, untracked.length - MAX_UNTRACKED),
    wsHidden: hiddenStaged + hiddenUnstaged,
  };
}

function parseLog(out: string): Commit[] {
  const commits: Commit[] = [];
  for (const piece of out.split('\x1e')) {
    const lines = piece.split('\n');
    let headerIdx = -1;
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].includes('\x1f')) {
        headerIdx = i;
        break;
      }
    }
    const fileLines = (headerIdx >= 0 ? lines.slice(0, headerIdx) : lines).filter((l) => l.length > 0);
    const prev = commits[commits.length - 1];
    if (prev) prev.files.push(...fileLines.map(unquoteName));
    if (headerIdx >= 0) {
      const [sha, shortSha, subject, author, date] = lines[headerIdx].split('\x1f');
      commits.push({ sha, shortSha, subject, author, date, files: [] });
    }
  }
  return commits;
}

interface CompareRange {
  base: string;
  head: string;
  mergeBase: string | null;
  commits: Commit[];
  empty: string | null;
  diffRange: string[] | null;
}

async function compareRange(root: string, baseIn: unknown, headIn: unknown, commitIn: unknown): Promise<CompareRange> {
  const base = checkRef('base', baseIn);
  const head = checkRef('head', headIn);
  const [baseSha, headSha] = await Promise.all([resolveCommit(root, base), resolveCommit(root, head)]);
  if (baseSha === null) throw new HttpError(400, `Unknown base: ${base}`);
  if (headSha === null) throw new HttpError(400, `Unknown head: ${head}`);
  if (base === head) {
    return {
      base,
      head,
      mergeBase: null,
      commits: [],
      empty: 'Base and head are the same branch. Pick two different branches.',
      diffRange: null,
    };
  }
  const mb = await gitRun(root, ['merge-base', baseSha, headSha], [0, 1]);
  const mergeBase = mb.code === 0 ? mb.stdout.trim() || null : null;
  const log = await git(root, [
    'log',
    '--no-color',
    '--no-show-signature',
    '--format=%H%x1f%h%x1f%s%x1f%an%x1f%aI%x1e',
    '--name-only',
    `${baseSha}..${headSha}`,
  ]);
  const commits = parseLog(log);
  if (commits.length === 0) {
    return { base, head, mergeBase, commits, empty: `${head} has no commits that ${base} does not have.`, diffRange: null };
  }
  let diffRange = [`${baseSha}...${headSha}`];
  const hasCommit = commitIn !== undefined && commitIn !== null && commitIn !== '';
  if (!hasCommit && mergeBase === null) {
    return { base, head, mergeBase, commits, empty: `${head} and ${base} have no common history.`, diffRange: null };
  }
  if (hasCommit) {
    const ref = checkRef('commit', commitIn);
    const sha = await resolveCommit(root, ref);
    if (sha === null || !commits.some((c) => c.sha === sha)) {
      throw new HttpError(400, `Commit ${ref} is not in ${base}...${head}`);
    }
    const parent = await resolveCommit(root, `${sha}^1`);
    diffRange = [parent ?? EMPTY_TREE, sha];
  }
  return { base, head, mergeBase, commits, empty: null, diffRange };
}

export async function getCompare(
  root: string,
  q: { base?: unknown; head?: unknown; commit?: unknown; ws: boolean },
): Promise<CompareResponse> {
  const r = await compareRange(root, q.base, q.head, q.commit);
  let files: FileDiff[] = [];
  let wsHidden = 0;
  if (r.diffRange !== null) {
    const raw = await git(root, diffArgs(q.ws, [...r.diffRange]));
    files = await finish(root, parseDiff(raw), q.ws, false);
    wsHidden = await countWsHidden(root, q.ws, r.diffRange, files);
  }
  return { base: r.base, head: r.head, mergeBase: r.mergeBase, commits: r.commits, files, empty: r.empty, wsHidden };
}

async function findOldPath(root: string, args: string[], path: string): Promise<string | null | undefined> {
  const out = await git(root, ['diff', '--no-color', '--no-ext-diff', '-M', '--name-status', '-z', ...args]);
  const parts = out.split('\0');
  let i = 0;
  while (i < parts.length) {
    const code = parts[i];
    if (!code) {
      i += 1;
      continue;
    }
    if (code.startsWith('R') || code.startsWith('C')) {
      if (parts[i + 2] === path) return parts[i + 1];
      if (parts[i + 1] === path && code.startsWith('R')) return undefined;
      i += 3;
    } else {
      if (parts[i + 1] === path) return null;
      i += 2;
    }
  }
  return undefined;
}

async function trackedFile(root: string, ws: boolean, range: string[], path: string): Promise<FileDiff | null> {
  const oldPath = await findOldPath(root, range, path);
  if (oldPath === undefined) return null;
  const specs = [literal(path)];
  if (oldPath !== null) specs.push(literal(oldPath));
  const raw = await git(root, diffArgs(ws, [...range, '--', ...specs]));
  const f = parseDiff(raw, { full: true }).find((x) => x.path === path);
  if (!f) return null;
  return (await finish(root, [f], false, range.length === 0))[0];
}

export async function getFile(
  root: string,
  q: { source?: unknown; path?: unknown; base?: unknown; head?: unknown; commit?: unknown; ws: boolean },
): Promise<FileDiff> {
  const source = q.source as Source;
  if (source !== 'staged' && source !== 'unstaged' && source !== 'compare') {
    throw new HttpError(400, 'source must be staged, unstaged or compare');
  }
  const path = q.path;
  if (typeof path !== 'string' || path.length === 0 || path.includes('\0')) throw new HttpError(400, 'path is required');
  if (isAbsolute(path) || path.split(/[\\/]/).includes('..')) throw new HttpError(404, `No diff for ${path}`);
  let file: FileDiff | null = null;
  if (source === 'staged') file = await trackedFile(root, q.ws, ['--cached'], path);
  else if (source === 'unstaged') {
    file = await trackedFile(root, q.ws, [], path);
    if (file === null && (await untrackedList(root, path)).includes(path)) {
      const f = await untrackedDiff(root, path, true);
      if (f) file = (await finish(root, [f], false, true))[0];
    }
  } else {
    const r = await compareRange(root, q.base, q.head, q.commit);
    if (r.diffRange !== null) file = await trackedFile(root, q.ws, r.diffRange, path);
  }
  if (file === null) throw new HttpError(404, `No diff for ${path}`);
  return file;
}
