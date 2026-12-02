import { basename } from 'node:path';
import type { RepoInfo } from '../shared/types.ts';
import { git, gitRun } from './git.ts';

export async function getRepoInfo(root: string): Promise<RepoInfo> {
  const [head, refs] = await Promise.all([
    gitRun(root, ['symbolic-ref', '--short', '-q', 'HEAD'], [0, 1]),
    git(root, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']),
  ]);
  const branch = head.code === 0 ? head.stdout.trim() || null : null;
  const all = refs
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const branches = branch !== null && all.includes(branch) ? [branch, ...all.filter((b) => b !== branch)] : all;
  const defaultBase = all.includes('main') ? 'main' : all.includes('master') ? 'master' : (all[0] ?? branch ?? 'main');
  return { name: basename(root), root, branch, branches, defaultBase };
}
