import { describe, expect, it } from 'vitest';
import { buildTree, flattenTree, nameList } from './tree.ts';

const paths = [
  'CLAUDE.md',
  'apps/api/src/main/java/com/hishab/account/service/AccountService.java',
  'apps/api/src/main/java/com/hishab/data/dto/ImportSnapshot.java',
  'apps/api/src/main/java/com/hishab/data/dto/SnapshotPending.java',
  'apps/api/src/main/java/com/hishab/data/ExportService.java',
  'apps/web/src/Pending.vue',
];

const rows = (closed: string[] = []) =>
  flattenTree(
    buildTree(paths, (p) => p),
    (p) => closed.includes(p),
  ).map((r) => `${'  '.repeat(r.depth)}${r.node.kind === 'dir' ? `${r.node.label}/ (${r.node.count})` : r.node.name}`);

describe('buildTree', () => {
  it('joins single-child folders and shows each folder relative to its parent', () => {
    expect(rows()).toEqual([
      'apps/ (5)',
      '  api/src/main/java/com/hishab/ (4)',
      '    account/service/ (1)',
      '      AccountService.java',
      '    data/ (3)',
      '      dto/ (2)',
      '        ImportSnapshot.java',
      '        SnapshotPending.java',
      '      ExportService.java',
      '  web/src/ (1)',
      '    Pending.vue',
      'CLAUDE.md',
    ]);
  });

  it('keeps the full path of a joined folder as its id', () => {
    const tree = buildTree(paths, (p) => p);
    const apps = tree[0];
    if (apps?.kind !== 'dir') throw new Error('expected a folder');
    expect(apps.children[0]).toMatchObject({ kind: 'dir', path: 'apps/api/src/main/java/com/hishab' });
  });

  it('hides the contents of a closed folder but keeps the folder row', () => {
    expect(rows(['apps/api/src/main/java/com/hishab'])).toEqual([
      'apps/ (5)',
      '  api/src/main/java/com/hishab/ (4)',
      '  web/src/ (1)',
      '    Pending.vue',
      'CLAUDE.md',
    ]);
  });

  it('returns only files when all files are in the repo root', () => {
    expect(
      flattenTree(
        buildTree(['b.md', 'a.md'], (p) => p),
        () => false,
      ).map((r) => r.node.kind === 'file' && r.node.name),
    ).toEqual(['a.md', 'b.md']);
  });

  it('lists only file names, sorted by name and then by path, in Names mode', () => {
    const rows = nameList(['src/b/Item.ts', 'z.md', 'src/a/Item.ts', 'Alpha.ts'], (p) => p);
    expect(rows.map((r) => (r.node.kind === 'file' ? `${r.depth}:${r.node.name}:${r.node.item}` : 'dir'))).toEqual([
      '0:Alpha.ts:Alpha.ts',
      '0:Item.ts:src/a/Item.ts',
      '0:Item.ts:src/b/Item.ts',
      '0:z.md:z.md',
    ]);
  });
});
