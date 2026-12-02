import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChangesResponse, FileDiff } from '../shared/types.ts';
import * as fx from './fixture.ts';

const firstStaged = ['nuxt.config.ts', 'package.json', 'public/logo.png'];
const firstUnstaged = [
  'nuxt.config.ts',
  'components/AppHeader/AppHeader.vue',
  'composables/useTracking.ts',
  'utils/formatDate.ts',
  'server/api/search.post.ts',
  'data/cities.json',
  'utils/dates.ts',
];

function post(url: string, path: string): unknown {
  return fx.fixture(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  });
}

const stage = (path: string) => post('/api/stage', path);
const unstage = (path: string) => post('/api/unstage', path);

function changes(): ChangesResponse {
  return fx.fixture('/api/changes?ws=1') as ChangesResponse;
}

function paths(list: FileDiff[]): string[] {
  return list.map((f) => f.path).sort();
}

function find(list: FileDiff[], path: string): FileDiff[] {
  return list.filter((f) => f.path === path);
}

const sorted = (list: string[]) => [...list].sort();

beforeEach(() => {
  vi.stubGlobal('location', { origin: 'http://localhost:5173' });
  fx.resetFixture();
});

describe('fixture file in both groups', () => {
  it('replaces the staged entry when the unstaged one is staged', () => {
    const moved = find(changes().unstaged, 'nuxt.config.ts');
    stage('nuxt.config.ts');
    expect(find(changes().staged, 'nuxt.config.ts')).toEqual(moved);
    expect(find(changes().unstaged, 'nuxt.config.ts')).toHaveLength(0);
  });

  it('replaces the unstaged entry when the staged one is unstaged', () => {
    const moved = find(changes().staged, 'nuxt.config.ts');
    unstage('nuxt.config.ts');
    expect(find(changes().unstaged, 'nuxt.config.ts')).toEqual(moved);
    expect(find(changes().staged, 'nuxt.config.ts')).toHaveLength(0);
  });
});

describe('fixture stage', () => {
  it('answers ok for a stage of an unstaged file', () => {
    expect(stage('components/AppHeader/AppHeader.vue')).toEqual({ ok: true });
  });

  it('moves a staged file out of unstaged and into staged', () => {
    stage('components/AppHeader/AppHeader.vue');
    const c = changes();
    expect(paths(c.staged)).toEqual(sorted([...firstStaged, 'components/AppHeader/AppHeader.vue']));
    expect(paths(c.unstaged)).toEqual(sorted(firstUnstaged.filter((p) => p !== 'components/AppHeader/AppHeader.vue')));
  });

  it('keeps the file diff the same when it moves to staged', () => {
    const before = find(changes().unstaged, 'composables/useTracking.ts');
    stage('composables/useTracking.ts');
    expect(find(changes().staged, 'composables/useTracking.ts')).toEqual(before);
  });

  it('keeps the oldPath of a staged rename', () => {
    stage('utils/dates.ts');
    const moved = find(changes().staged, 'utils/dates.ts');
    expect(moved).toHaveLength(1);
    expect(moved[0].status).toBe('R');
    expect(moved[0].oldPath).toBe('utils/date.ts');
  });

  it('throws the server message for a path that is staged only', () => {
    expect(() => stage('package.json')).toThrow(new Error('package.json is not in the unstaged changes.'));
  });

  it('throws the server message for a path that is not changed', () => {
    expect(() => stage('nope/missing.ts')).toThrow(new Error('nope/missing.ts is not in the unstaged changes.'));
  });

  it('leaves both lists as they were after a refused stage', () => {
    expect(() => stage('package.json')).toThrow();
    const c = changes();
    expect(paths(c.staged)).toEqual(sorted(firstStaged));
    expect(paths(c.unstaged)).toEqual(sorted(firstUnstaged));
  });
});

describe('fixture unstage', () => {
  it('answers ok for an unstage of a staged file', () => {
    expect(unstage('package.json')).toEqual({ ok: true });
  });

  it('moves an unstaged file out of staged and into unstaged', () => {
    unstage('package.json');
    const c = changes();
    expect(paths(c.staged)).toEqual(sorted(firstStaged.filter((p) => p !== 'package.json')));
    expect(paths(c.unstaged)).toEqual(sorted([...firstUnstaged, 'package.json']));
  });

  it('keeps the file diff the same when it moves to unstaged', () => {
    const before = find(changes().staged, 'public/logo.png');
    unstage('public/logo.png');
    expect(find(changes().unstaged, 'public/logo.png')).toEqual(before);
  });

  it('keeps the oldPath of a rename that is staged and then unstaged', () => {
    stage('utils/dates.ts');
    expect(find(changes().staged, 'utils/dates.ts')).toHaveLength(1);
    unstage('utils/dates.ts');
    const c = changes();
    expect(find(c.staged, 'utils/dates.ts')).toEqual([]);
    const back = find(c.unstaged, 'utils/dates.ts');
    expect(back).toHaveLength(1);
    expect(back[0].oldPath).toBe('utils/date.ts');
  });

  it('throws the server message for a path that is unstaged only', () => {
    expect(() => unstage('utils/formatDate.ts')).toThrow(new Error('utils/formatDate.ts is not in the staged changes.'));
  });

  it('leaves both lists as they were after a refused unstage', () => {
    expect(() => unstage('utils/formatDate.ts')).toThrow();
    const c = changes();
    expect(paths(c.staged)).toEqual(sorted(firstStaged));
    expect(paths(c.unstaged)).toEqual(sorted(firstUnstaged));
  });
});

describe('fixture stage round trip', () => {
  it('ends with one staged entry and none unstaged after stage, unstage, stage', () => {
    stage('utils/formatDate.ts');
    unstage('utils/formatDate.ts');
    stage('utils/formatDate.ts');
    const c = changes();
    expect(find(c.staged, 'utils/formatDate.ts')).toHaveLength(1);
    expect(find(c.unstaged, 'utils/formatDate.ts')).toEqual([]);
  });

  it('ends with one unstaged entry and none staged after unstage, stage, unstage', () => {
    unstage('package.json');
    stage('package.json');
    unstage('package.json');
    const c = changes();
    expect(find(c.unstaged, 'package.json')).toHaveLength(1);
    expect(find(c.staged, 'package.json')).toEqual([]);
  });

  it('refuses a second stage of the same file', () => {
    stage('data/cities.json');
    expect(() => stage('data/cities.json')).toThrow(new Error('data/cities.json is not in the unstaged changes.'));
    expect(find(changes().staged, 'data/cities.json')).toHaveLength(1);
  });
});

describe('resetFixture', () => {
  it('restores the first lists after moves', () => {
    stage('components/AppHeader/AppHeader.vue');
    unstage('package.json');
    fx.resetFixture();
    const c = changes();
    expect(paths(c.staged)).toEqual(sorted(firstStaged));
    expect(paths(c.unstaged)).toEqual(sorted(firstUnstaged));
  });
});
