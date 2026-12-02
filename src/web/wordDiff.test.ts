import { describe, expect, it } from 'vitest';
import { MAX_CELLS, tokens, wordDiff } from './wordDiff.ts';

const join = (segs: { text: string }[]) => segs.map((s) => s.text).join('');
const changed = (segs: { text: string; changed: boolean }[]) => segs.filter((s) => s.changed).map((s) => s.text);

describe('tokens', () => {
  it('splits words, spaces and punctuation', () => {
    expect(tokens("const a = f('x');")).toEqual(['const', ' ', 'a', ' ', '=', ' ', 'f', '(', "'", 'x', "'", ')', ';']);
  });
  it('keeps $ inside words', () => {
    expect(tokens('$fetch')).toEqual(['$fetch']);
  });
});

describe('wordDiff', () => {
  it('marks only the changed word', () => {
    const r = wordDiff("  return date.toLocaleDateString('en-GB', {", "  return date.toLocaleDateString('fr-FR', {");
    expect(r).not.toBeNull();
    const [a, b] = r!;
    expect(changed(a)).toEqual(['en', 'GB']);
    expect(changed(b)).toEqual(['fr', 'FR']);
  });

  it('keeps the full text on both sides', () => {
    const x = 'const queue = ref<unknown[]>([]);';
    const y = 'const queue = ref<TrackEvent[]>([]);';
    const [a, b] = wordDiff(x, y)!;
    expect(join(a)).toBe(x);
    expect(join(b)).toBe(y);
    expect(changed(a)).toEqual(['unknown']);
    expect(changed(b)).toEqual(['TrackEvent']);
  });

  it('merges neighbour segments with the same state', () => {
    const [a] = wordDiff('a b c', 'a x y c')!;
    expect(a.every((s, i) => i === 0 || s.changed !== a[i - 1]!.changed)).toBe(true);
  });

  it('marks indentation changes as whitespace segments', () => {
    const [a, b] = wordDiff('    foo();', '  foo();')!;
    expect(changed(a)).toEqual(['    ']);
    expect(changed(b)).toEqual(['  ']);
  });

  it('returns null when lines are less than 40 % similar', () => {
    expect(wordDiff('import { ref } from "vue";', 'export default 42')).toBeNull();
  });

  it('returns null for an empty side', () => {
    expect(wordDiff('', 'abc')).toBeNull();
    expect(wordDiff('abc', '')).toBeNull();
  });

  it('returns null when n·m is over MAX_CELLS', () => {
    const long = Array.from({ length: 300 }, (_, i) => 'w' + i).join(' ');
    expect(tokens(long).length * tokens(long).length).toBeGreaterThan(MAX_CELLS);
    expect(wordDiff(long, long + ' x')).toBeNull();
  });

  it('returns all unchanged for equal lines', () => {
    const [a, b] = wordDiff('same line', 'same line')!;
    expect(a).toEqual([{ text: 'same line', changed: false }]);
    expect(b).toEqual([{ text: 'same line', changed: false }]);
  });
});
