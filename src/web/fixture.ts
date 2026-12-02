import type { ChangesResponse, CompareResponse, DiffLine, FileDiff, FileStatus, Hunk, RepoInfo } from '../shared/types.ts';

function hunk(oldStart: number, newStart: number, header: string, raw: string[]): Hunk {
  let o = oldStart;
  let n = newStart;
  const lines: DiffLine[] = raw.map((r) => {
    const text = r.slice(1);
    if (r[0] === '-') return { type: 'del', text, oldNo: o++, newNo: null };
    if (r[0] === '+') return { type: 'add', text, oldNo: null, newNo: n++ };
    return { type: 'ctx', text, oldNo: o++, newNo: n++ };
  });
  const oldLines = lines.filter((l) => l.type !== 'add').length;
  const newLines = lines.filter((l) => l.type !== 'del').length;
  return { oldStart, oldLines, newStart, newLines, header, lines };
}

function file(path: string, status: FileStatus, language: string, hunks: Hunk[], extra: Partial<FileDiff> = {}): FileDiff {
  const all = hunks.flatMap((h) => h.lines);
  return {
    path,
    oldPath: null,
    status,
    binary: false,
    oldSize: null,
    newSize: null,
    additions: all.filter((l) => l.type === 'add').length,
    deletions: all.filter((l) => l.type === 'del').length,
    tooLarge: false,
    hunks,
    hash: path + status,
    language,
    ...extra,
  };
}

const header = file('components/AppHeader/AppHeader.vue', 'M', 'vue', [
  hunk(52, 52, '', [
    ' ',
    ' <script setup lang="ts">',
    " import { AppBar } from '@app/ui';",
    "-import { useBus } from '@app/composables';",
    " import { useRoute } from 'vue-router';",
    ' ',
  ]),
  hunk(120, 119, 'const onSearch = (query: string) => {', [
    '   // Send the query to the search page.',
    "   router.push({ path: '/search', query: { q: query } });",
    ' };',
    '-',
    '-let stop: (() => void) | undefined;',
    '-onMounted(() => {',
    "-  stop = useBus({ 'app-search': onSearch });",
    '-});',
    ' </script>',
    ' ',
    ' <style lang="scss">',
  ]),
]);
const tracking = file('composables/useTracking.ts', 'M', 'ts', [
  hunk(1, 1, '', [
    " import { ref } from 'vue';",
    "-import { pushOld } from '~/utils/oldBus';",
    "+import { track } from '@app/tracking';",
    "+import type { TrackEvent } from '@app/tracking';",
    ' ',
    ' export function useTracking() {',
    '-  const queue = ref<unknown[]>([]);',
    '+  const queue = ref<TrackEvent[]>([]);',
  ]),
  hunk(18, 19, 'export function useTracking() {', [
    '   function send(event: TrackEvent) {',
    '-    pushOld(event);',
    '+    if (!event.action) return;',
    '+    track(event);',
    '     queue.value.push(event);',
    '   }',
  ]),
]);
const fmt = file('utils/formatDate.ts', 'M', 'ts', [
  hunk(3, 3, '', [
    ' export function formatDate(value: string | Date) {',
    "-  return date.toLocaleDateString('en-GB', {",
    "+  return date.toLocaleDateString('fr-FR', {",
    "     day: 'numeric',",
    ' }',
  ]),
]);
const search = file('server/api/search.post.ts', 'U', 'ts', [
  hunk(0, 1, '', [
    "+import { defineEventHandler, readBody } from 'h3';",
    '+',
    '+export default defineEventHandler(async (event) => {',
    '+  const body = await readBody<{ query: string }>(event);',
    '+  return { results: [], total: 0, query: body.query };',
    '+});',
  ]),
]);
const pkg = file('package.json', 'M', 'json', [
  hunk(14, 14, '"dependencies": {', [
    '     "@app/composables": "^4.2.0",',
    '-    "@app/old-bus": "^1.8.3",',
    '+    "@app/tracking": "^2.0.1",',
    '     "vue": "^3.5.0",',
  ]),
]);
const logo = file('public/logo.png', 'M', 'text', [], { binary: true, oldSize: 20480, newSize: 23552 });
const big = file('data/cities.json', 'A', 'json', [], { tooLarge: true, additions: 4200 });
const renamed = file('utils/dates.ts', 'R', 'ts', [hunk(1, 1, '', ["-export const A = 'a';", "+export const A = 'b';"])], {
  oldPath: 'utils/date.ts',
});

const repo: RepoInfo = {
  name: 'my-app',
  root: '/tmp/my-app',
  branch: 'feature/tracking',
  branches: ['main', 'develop', 'feature/tracking'],
  defaultBase: 'main',
};
const configStaged = file('nuxt.config.ts', 'M', 'ts', [
  hunk(3, 3, 'export default defineNuxtConfig({', ["   modules: ['@app/ui'],", '+  devtools: { enabled: true },']),
]);
const configUnstaged = file('nuxt.config.ts', 'M', 'ts', [
  hunk(4, 4, 'export default defineNuxtConfig({', ['   devtools: { enabled: true },', '+  ssr: false,']),
]);

let changes: ChangesResponse;

export function resetFixture(): void {
  changes = {
    staged: [configStaged, pkg, logo],
    unstaged: [configUnstaged, header, tracking, fmt, search, big, renamed],
  };
}
resetFixture();

function readPath(body: RequestInit['body']): string {
  try {
    return (JSON.parse(String(body)) as { path: string }).path;
  } catch {
    throw new Error('The body is not valid JSON.');
  }
}

function move(action: 'stage' | 'unstage', body: RequestInit['body']): { ok: true } {
  const path = readPath(body);
  const from = action === 'stage' ? 'unstaged' : 'staged';
  const to = action === 'stage' ? 'staged' : 'unstaged';
  const f = changes[from].find((x) => x.path === path);
  if (!f) throw new Error(`${path} is not in the ${from} changes.`);
  changes = {
    ...changes,
    [from]: changes[from].filter((x) => x.path !== path),
    [to]: [...changes[to].filter((x) => x.path !== path), f],
  };
  return { ok: true };
}
const compare: CompareResponse = {
  base: 'main',
  head: 'feature/tracking',
  mergeBase: 'abc',
  empty: null,
  commits: [
    {
      sha: 'a41c9e2000',
      shortSha: 'a41c9e2',
      subject: 'feat: send search through the tracking library',
      author: 'Sam',
      date: new Date(Date.now() - 7200e3).toISOString(),
      files: [],
    },
    {
      sha: 'e19f4b8000',
      shortSha: 'e19f4b8',
      subject: 'feat(api): add a search endpoint',
      author: 'Ana',
      date: new Date(Date.now() - 720e3).toISOString(),
      files: [],
    },
  ],
  files: [header, tracking, search],
};

export function fixture(url: string, init?: RequestInit): unknown {
  const u = new URL(url, location.origin);
  if (u.pathname === '/api/repo') return repo;
  if (u.pathname === '/api/changes') return changes;
  if (u.pathname === '/api/stage') return move('stage', init?.body);
  if (u.pathname === '/api/unstage') return move('unstage', init?.body);
  if (u.pathname === '/api/compare') return u.searchParams.get('commit') ? { ...compare, files: [tracking] } : compare;
  if (u.pathname === '/api/file')
    return {
      ...big,
      tooLarge: false,
      hunks: [
        hunk(
          0,
          1,
          '',
          Array.from({ length: 30 }, (_, i) => `+  { "id": ${i} },`),
        ),
      ],
    };
  if (u.pathname === '/api/viewed') return init?.method === 'PUT' ? { marks: {} } : { marks: {} };
  return null;
}
