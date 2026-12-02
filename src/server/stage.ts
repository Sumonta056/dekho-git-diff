import type { FileDiff } from '../shared/types.ts';
import { GitError, gitRun, HttpError, literal } from './git.ts';
import { getChanges } from './sources.ts';

export type StageAction = 'stage' | 'unstage';

export function parseStageRequest(body: string): string {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    throw new HttpError(400, 'The body is not valid JSON.');
  }
  const path = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).path : undefined;
  if (typeof path !== 'string' || path.length === 0 || path.length > 4096 || /[\0\n\r]/.test(path)) {
    throw new HttpError(400, 'path must be a file path.');
  }
  return path;
}

function pathsOf(f: FileDiff): string[] {
  return f.oldPath && f.oldPath !== f.path ? [f.oldPath, f.path] : [f.path];
}

async function hasHead(root: string): Promise<boolean> {
  return (await gitRun(root, ['rev-parse', '--verify', '--quiet', 'HEAD'], [0, 1, 128])).code === 0;
}

export async function applyStage(root: string, action: StageAction, path: string): Promise<void> {
  const changes = await getChanges(root, false);
  const list = action === 'stage' ? changes.unstaged : changes.staged;
  const file = list.find((f) => f.path === path);
  if (!file) throw new HttpError(400, `${path} is not in the ${action === 'stage' ? 'unstaged' : 'staged'} changes.`);
  const specs = pathsOf(file).map(literal);
  let args: string[];
  if (action === 'stage') args = ['add', '-A', '--', ...specs];
  else if (await hasHead(root)) args = ['restore', '--staged', '--', ...specs];
  else args = ['rm', '--cached', '-r', '--quiet', '--', ...specs];
  try {
    await gitRun(root, args);
  } catch (e) {
    if (e instanceof GitError && e.stderr.includes('index.lock')) throw new HttpError(409, 'Another git command is running. Try again.');
    throw e;
  }
}
