import { describe, expect, it } from 'vitest';
import { blocks, kb, relTime, splitPath, STATUS } from './format.ts';

describe('splitPath', () => {
  it('splits a nested path into folder with trailing slash and file name', () => {
    expect(splitPath('src/web/App.vue')).toEqual(['src/web/', 'App.vue']);
  });

  it('gives an empty folder for a file in the repo root', () => {
    expect(splitPath('README.md')).toEqual(['', 'README.md']);
  });
});

describe('blocks', () => {
  it('always gives 5 cells', () => {
    for (const [a, d] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [7, 3],
      [1000, 1],
    ] as const) {
      expect(blocks(a, d)).toHaveLength(5);
    }
  });

  it('shows the share of added and deleted lines', () => {
    expect(blocks(10, 0)).toEqual(['a', 'a', 'a', 'a', 'a']);
    expect(blocks(0, 10)).toEqual(['d', 'd', 'd', 'd', 'd']);
    expect(blocks(3, 2)).toEqual(['a', 'a', 'a', 'd', 'd']);
    expect(blocks(0, 0)).toEqual(['', '', '', '', '']);
  });
});

describe('kb', () => {
  it('shows bytes as kilobytes with one decimal', () => {
    expect(kb(0)).toBe('0.0 KB');
    expect(kb(1536)).toBe('1.5 KB');
  });
});

describe('relTime', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const MIN = 60_000;
  const H = 60 * MIN;
  const D = 24 * H;

  it('gives a short relative time for each range', () => {
    expect(relTime(ago(10_000), now)).toBe('just now');
    expect(relTime(ago(5 * MIN), now)).toBe('5 min ago');
    expect(relTime(ago(3 * H), now)).toBe('3 h ago');
    expect(relTime(ago(D), now)).toBe('yesterday');
    expect(relTime(ago(4 * D), now)).toBe('4 days ago');
    expect(relTime(ago(60 * D), now)).toBe('2 mo ago');
    expect(relTime(ago(800 * D), now)).toBe('2 y ago');
  });

  it('treats a time in the future as just now', () => {
    expect(relTime(ago(-5 * MIN), now)).toBe('just now');
  });

  it('gives an empty string for a date it cannot read', () => {
    expect(relTime('not a date', now)).toBe('');
  });
});

describe('STATUS', () => {
  it('has a label for every file status', () => {
    expect(STATUS).toEqual({ M: 'Modified', A: 'Added', D: 'Deleted', R: 'Renamed', U: 'Untracked' });
  });
});
