import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { LARGE_DIFF_LINES } from '../shared/types.ts';
import { languageOf } from './language.ts';
import { parseDiff } from './parse.ts';

const Z = '0'.repeat(40);
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);

describe('parseDiff', () => {
  it('parses a modified file with line numbers', () => {
    const raw = [
      'diff --git a/src/app.ts b/src/app.ts',
      `index ${A}..${B} 100644`,
      '--- a/src/app.ts',
      '+++ b/src/app.ts',
      '@@ -10,4 +10,5 @@ function main() {',
      ' one',
      '-two',
      '+TWO',
      '+three',
      ' four',
      ' five',
      '',
    ].join('\n');
    const [f] = parseDiff(raw);
    expect(f).toMatchObject({
      path: 'src/app.ts',
      oldPath: null,
      status: 'M',
      binary: false,
      additions: 2,
      deletions: 1,
      tooLarge: false,
      language: 'ts',
      hash: createHash('sha1').update(raw.split('\n').slice(0, 4).join('\n')).digest('hex'),
    });
    expect(f.hunks).toHaveLength(1);
    const h = f.hunks[0];
    expect(h).toMatchObject({ oldStart: 10, oldLines: 4, newStart: 10, newLines: 5, header: 'function main() {' });
    expect(h.lines).toEqual([
      { type: 'ctx', text: 'one', oldNo: 10, newNo: 10 },
      { type: 'del', text: 'two', oldNo: 11, newNo: null },
      { type: 'add', text: 'TWO', oldNo: null, newNo: 11 },
      { type: 'add', text: 'three', oldNo: null, newNo: 12 },
      { type: 'ctx', text: 'four', oldNo: 12, newNo: 13 },
      { type: 'ctx', text: 'five', oldNo: 13, newNo: 14 },
    ]);
  });

  it('parses added and deleted files and splits several files', () => {
    const raw = [
      'diff --git a/new.md b/new.md',
      'new file mode 100644',
      `index ${Z}..${A}`,
      '--- /dev/null',
      '+++ b/new.md',
      '@@ -0,0 +1,2 @@',
      '+# hi',
      '+there',
      'diff --git a/old.py b/old.py',
      'deleted file mode 100644',
      `index ${B}..${Z}`,
      '--- a/old.py',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-print(1)',
      '',
    ].join('\n');
    const files = parseDiff(raw);
    expect(files).toHaveLength(2);
    expect(files[0]).toMatchObject({ path: 'new.md', status: 'A', oldPath: null, additions: 2, deletions: 0, language: 'md' });
    expect(files[0].hunks[0].lines[0]).toEqual({ type: 'add', text: '# hi', oldNo: null, newNo: 1 });
    expect(files[1]).toMatchObject({ path: 'old.py', status: 'D', additions: 0, deletions: 1, language: 'python' });
    expect(files[1].hunks[0]).toMatchObject({ oldStart: 1, oldLines: 1, newStart: 0, newLines: 0 });
    expect(files[0].hash).not.toBe(files[1].hash);
  });

  it('parses a rename with edits', () => {
    const raw = [
      'diff --git a/a/old name.js b/b/new name.js',
      'similarity index 80%',
      'rename from a/old name.js',
      'rename to b/new name.js',
      `index ${A}..${B} 100644`,
      '--- a/a/old name.js\t',
      '+++ b/b/new name.js\t',
      '@@ -1,2 +1,2 @@',
      ' x',
      '-y',
      '+z',
      '',
    ].join('\n');
    const [f] = parseDiff(raw);
    expect(f).toMatchObject({ path: 'b/new name.js', oldPath: 'a/old name.js', status: 'R', additions: 1, deletions: 1, language: 'js' });
  });

  it('parses a pure rename without hunks', () => {
    const raw = ['diff --git a/x.txt b/y.txt', 'similarity index 100%', 'rename from x.txt', 'rename to y.txt', ''].join('\n');
    const [f] = parseDiff(raw);
    expect(f).toMatchObject({ path: 'y.txt', oldPath: 'x.txt', status: 'R', additions: 0, deletions: 0, hunks: [] });
  });

  it('parses a binary file', () => {
    const raw = ['diff --git a/img.png b/img.png', `index ${A}..${B} 100644`, 'Binary files a/img.png and b/img.png differ', ''].join('\n');
    const [f] = parseDiff(raw);
    expect(f).toMatchObject({ path: 'img.png', status: 'M', binary: true, hunks: [], additions: 0, deletions: 0, oldId: A, newId: B });
  });

  it('skips the no-newline marker', () => {
    const raw = [
      'diff --git a/f.txt b/f.txt',
      `index ${A}..${B} 100644`,
      '--- a/f.txt',
      '+++ b/f.txt',
      '@@ -1 +1 @@',
      '-old',
      '\\ No newline at end of file',
      '+new',
      '\\ No newline at end of file',
      '',
    ].join('\n');
    const [f] = parseDiff(raw);
    expect(f.hunks[0]).toMatchObject({ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1 });
    expect(f.hunks[0].lines).toEqual([
      { type: 'del', text: 'old', oldNo: 1, newNo: null },
      { type: 'add', text: 'new', oldNo: null, newNo: 1 },
    ]);
  });

  it('decodes C-quoted paths', () => {
    const raw = [
      'diff --git "a/na\\303\\257ve\\tfile.txt" "b/na\\303\\257ve\\tfile.txt"',
      'new file mode 100644',
      `index ${Z}..${A}`,
      '--- /dev/null',
      '+++ "b/na\\303\\257ve\\tfile.txt"',
      '@@ -0,0 +1 @@',
      '+x',
      '',
    ].join('\n');
    const [f] = parseDiff(raw);
    expect(f.path).toBe('naïve\tfile.txt');
    expect(f.status).toBe('A');
  });

  it('reads paths with spaces from the header when there are no --- lines', () => {
    const raw = ['diff --git a/my dir/a b.txt b/my dir/a b.txt', 'old mode 100644', 'new mode 100755', ''].join('\n');
    const [f] = parseDiff(raw);
    expect(f).toMatchObject({ path: 'my dir/a b.txt', status: 'M', hunks: [] });
  });

  it('treats a hunk line that looks like a header as content', () => {
    const raw = [
      'diff --git a/x.md b/x.md',
      `index ${A}..${B} 100644`,
      '--- a/x.md',
      '+++ b/x.md',
      '@@ -1,2 +1,2 @@',
      '--- a/oops',
      '+++ b/oops',
      ' ',
      '',
    ].join('\n');
    const [f] = parseDiff(raw);
    expect(f.path).toBe('x.md');
    expect(f.hunks[0].lines.map((l) => l.type)).toEqual(['del', 'add', 'ctx']);
    expect(f.hunks[0].lines[0].text).toBe('-- a/oops');
  });

  it('folds diffs over the limit but keeps the counts', () => {
    const n = LARGE_DIFF_LINES + 1;
    const body = Array.from({ length: n }, (_, i) => `+line ${i}`);
    const raw = [
      'diff --git a/big.txt b/big.txt',
      'new file mode 100644',
      `index ${Z}..${A}`,
      '--- /dev/null',
      '+++ b/big.txt',
      `@@ -0,0 +1,${n} @@`,
      ...body,
      '',
    ].join('\n');
    const [folded] = parseDiff(raw);
    expect(folded).toMatchObject({ tooLarge: true, hunks: [], additions: n, deletions: 0 });
    const [full] = parseDiff(raw, { full: true });
    expect(full.tooLarge).toBe(false);
    expect(full.hunks[0].lines).toHaveLength(n);
    expect(full.hash).toBe(folded.hash);
  });

  it('returns nothing for empty input', () => {
    expect(parseDiff('')).toEqual([]);
  });
});

describe('languageOf', () => {
  it('maps extensions to Shiki ids', () => {
    expect(languageOf('a/b/c.vue')).toBe('vue');
    expect(languageOf('build.gradle')).toBe('groovy');
    expect(languageOf('infra/Dockerfile')).toBe('docker');
    expect(languageOf('x.yml')).toBe('yaml');
    expect(languageOf('README')).toBe('text');
    expect(languageOf('.gitignore')).toBe('text');
    expect(languageOf('x.unknown')).toBe('text');
  });
});
