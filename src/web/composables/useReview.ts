import { computed, reactive } from 'vue';
import type { ChangesResponse, CompareResponse, FileDiff, RepoInfo, Source } from '../../shared/types.ts';
import { viewedKey } from '../viewedKey.ts';
import { api } from './useApi.ts';
import { prefs } from './usePrefs.ts';
import { isViewed } from './useViewed.ts';

export type Mode = 'changes' | 'compare';
export type Group = 'Staged' | 'Unstaged' | null;

export interface ViewFile {
  file: FileDiff;
  group: Group;
  source: Source;
  key: string;
  idx: number;
}

export const state = reactive({
  repo: null as RepoInfo | null,
  mode: 'changes' as Mode,
  base: '',
  head: '',
  commit: null as string | null,
  changes: null as ChangesResponse | null,
  compare: null as CompareResponse | null,
  compareCount: null as number | null,
  loading: true,
  error: null as string | null,
  compareError: null as string | null,
  cur: 0,
  full: {} as Record<string, FileDiff>,
  folded: {} as Record<string, boolean>,
  settings: false,
  stageError: null as string | null,
  staging: '',
});

function withFull(key: string, f: FileDiff): FileDiff {
  const full = state.full[key];
  return full && full.hash === f.hash ? full : f;
}

export const view = computed(() => {
  const files: ViewFile[] = [];
  let hidden = 0;
  const add = (list: FileDiff[], group: Group, source: Source) => {
    for (const f of list) {
      const key = viewedKey(source, f.path, state.base, state.head, state.commit);
      files.push({ file: withFull(key, f), group, source, key, idx: files.length });
    }
  };
  if (state.mode === 'changes' && state.changes) {
    add(state.changes.staged, 'Staged', 'staged');
    add(state.changes.unstaged, 'Unstaged', 'unstaged');
    hidden = state.changes.wsHidden ?? 0;
  } else if (state.mode === 'compare' && state.compare) {
    add(state.compare.files, null, 'compare');
    hidden = state.compare.wsHidden ?? 0;
  }
  const seen = files.filter((v) => isViewed(v.key, v.file.hash)).length;
  const adds = files.reduce((n, v) => n + v.file.additions, 0);
  const dels = files.reduce((n, v) => n + v.file.deletions, 0);
  return { files, hidden, seen, adds, dels };
});

export const changesCount = computed(() => (state.changes ? state.changes.staged.length + state.changes.unstaged.length : null));

let seq = 0;

function defaultHead(repo: RepoInfo): string {
  return repo.branch && repo.branch !== repo.defaultBase
    ? repo.branch
    : (repo.branches.find((b) => b !== repo.defaultBase) ?? repo.defaultBase);
}

export async function loadRepo(): Promise<void> {
  const repo = await api.repo();
  state.repo = repo;
  let reset = false;
  if (!state.base || !repo.branches.includes(state.base)) {
    state.base = repo.defaultBase;
    reset = true;
  }
  if (!state.head || !repo.branches.includes(state.head)) {
    state.head = defaultHead(repo);
    reset = true;
  }
  if (reset) state.commit = null;
}

export async function refresh(): Promise<void> {
  const my = ++seq;
  const was = view.value.files[state.cur];
  try {
    await loadRepo();
    if (my !== seq) return;
    const canCompare = Boolean(state.base && state.head);
    const [changes, compare, all] = await Promise.allSettled([
      api.changes(prefs.ws),
      canCompare ? api.compare(state.base, state.head, state.commit, prefs.ws) : Promise.resolve(null),
      canCompare && state.commit ? api.compare(state.base, state.head, null, prefs.ws) : Promise.resolve(null),
    ]);
    if (my !== seq) return;
    if (changes.status === 'rejected') throw changes.reason;
    state.changes = changes.value;
    if (compare.status === 'fulfilled') {
      const cmp = compare.value;
      const full = all.status === 'fulfilled' ? all.value : null;
      state.compare = cmp;
      state.compareCount = (full ?? cmp)?.files.length ?? null;
      state.compareError = null;
      if (state.commit && cmp && !cmp.commits.some((c) => c.sha === state.commit || c.shortSha === state.commit)) state.commit = null;
    } else {
      state.compare = null;
      state.compareCount = null;
      state.compareError = (compare.reason as Error).message;
    }
    state.error = null;
  } catch (e) {
    if (my !== seq) return;
    state.error = (e as Error).message;
  } finally {
    if (my === seq) state.loading = false;
  }
  if (my !== seq) return;
  const files = view.value.files;
  const keep = was ? (files.find((v) => v.key === was.key) ?? files.find((v) => v.file.path === was.file.path)) : undefined;
  state.cur = keep ? keep.idx : Math.min(state.cur, Math.max(0, files.length - 1));
}

export async function stageFile(v: ViewFile): Promise<void> {
  if (v.source === 'compare' || state.staging) return;
  state.staging = v.key;
  state.stageError = null;
  try {
    await api.stage(v.file.path, v.source === 'unstaged' ? 'stage' : 'unstage');
    await refresh();
  } catch (e) {
    state.stageError = (e as Error).message;
  } finally {
    state.staging = '';
  }
}

export async function loadFull(v: ViewFile): Promise<void> {
  const full = await api.file({
    source: v.source,
    path: v.file.path,
    base: v.source === 'compare' ? state.base : undefined,
    head: v.source === 'compare' ? state.head : undefined,
    commit: v.source === 'compare' ? state.commit : undefined,
    ws: prefs.ws,
  });
  state.full[v.key] = full;
}

export function toggleFold(key: string): void {
  state.folded[key] = !state.folded[key];
}

export function setMode(m: Mode): void {
  if (state.mode === m) return;
  const had = state.commit;
  state.mode = m;
  state.commit = null;
  state.cur = 0;
  if (had) void refresh();
}

export function setBranches(base: string, head: string): void {
  state.base = base;
  state.head = head;
  state.commit = null;
  state.cur = 0;
  void refresh();
}

export function setCommit(sha: string | null): void {
  state.commit = sha;
  state.cur = 0;
  void refresh();
}

export function stepCommit(dir: 1 | -1): void {
  const commits = state.compare?.commits ?? [];
  if (state.mode !== 'compare' || !commits.length) return;
  const list = [null, ...commits.map((c) => c.sha)];
  const i = Math.max(0, list.indexOf(state.commit));
  setCommit(list[(i + dir + list.length) % list.length] ?? null);
}
