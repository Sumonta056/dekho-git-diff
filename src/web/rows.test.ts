import { describe, expect, it } from 'vitest';
import type { Hunk } from '../shared/types.ts';
import { buildCode, hiddenAbove, splitRows, unifiedRows } from './rows.ts';
import { viewedKey } from './viewedKey.ts';

const hunk: Hunk = {
  oldStart: 10,
  oldLines: 3,
  newStart: 10,
  newLines: 3,
  header: 'export function useTracking() {',
  lines: [
    { type: 'ctx', text: 'a', oldNo: 10, newNo: 10 },
    { type: 'del', text: 'const x = 1;', oldNo: 11, newNo: null },
    { type: 'del', text: 'gone();', oldNo: 12, newNo: null },
    { type: 'add', text: 'const x = 2;', oldNo: null, newNo: 11 },
    { type: 'ctx', text: 'b', oldNo: 13, newNo: 12 },
  ],
};

describe('buildCode', () => {
  it('splits tokens at changed-word edges', () => {
    const code = buildCode(
      'const x = 2;',
      [
        { t: 'const', c: 'tk-k' },
        { t: ' x = 2;', c: '' },
      ],
      [
        { text: 'const x = ', changed: false },
        { text: '2', changed: true },
        { text: ';', changed: false },
      ],
    );
    expect(code).toEqual([
      {
        m: false,
        parts: [
          { t: 'const', c: 'tk-k' },
          { t: ' x = ', c: '' },
        ],
      },
      { m: true, parts: [{ t: '2', c: '' }] },
      { m: false, parts: [{ t: ';', c: '' }] },
    ]);
  });

  it('falls back to plain text when tokens do not match the line', () => {
    expect(buildCode('abc', [{ t: 'x', c: 'tk-k' }], null)).toEqual([{ m: false, parts: [{ t: 'abc', c: '' }] }]);
  });
});

describe('rows', () => {
  it('builds unified rows with line numbers', () => {
    const rows = unifiedRows(hunk, null, true);
    expect(rows.map((r) => [r.kind, r.o, r.n])).toEqual([
      ['ctx', 10, 10],
      ['del', 11, null],
      ['del', 12, null],
      ['add', null, 11],
      ['ctx', 13, 12],
    ]);
    expect(rows[1]!.code.some((g) => g.m)).toBe(true);
  });

  it('pairs del and add runs in split rows with an empty side', () => {
    const rows = splitRows(hunk, null, false);
    expect(rows.map((r) => [r.l.kind, r.r.kind])).toEqual([
      ['ctx', 'ctx'],
      ['del', 'add'],
      ['del', 'empty'],
      ['ctx', 'ctx'],
    ]);
  });

  it('counts unchanged lines above a hunk', () => {
    expect(hiddenAbove([hunk], 0)).toBe(9);
    expect(hiddenAbove([hunk, { ...hunk, oldStart: 20 }], 1)).toBe(7);
  });
});

describe('viewedKey', () => {
  it('builds compare and local keys', () => {
    expect(viewedKey('compare', 'src/a.ts', 'main', 'feature/x')).toBe('compare:main...feature/x@all:src/a.ts');
    expect(viewedKey('compare', 'src/a.ts', 'main', 'feature/x', 'abc123')).toBe('compare:main...feature/x@abc123:src/a.ts');
    expect(viewedKey('staged', 'src/a.ts')).toBe('staged::src/a.ts');
  });
});
