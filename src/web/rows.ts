import type { DiffLine, Hunk } from '../shared/types.ts';
import { wordDiff, type Seg } from './wordDiff.ts';

export interface Part {
  t: string;
  c: string;
}
export interface Group {
  m: boolean;
  parts: Part[];
}
export type Code = Group[];
export type LineTokens = Part[][];

export interface UniRow {
  kind: 'ctx' | 'add' | 'del';
  o: number | null;
  n: number | null;
  code: Code;
}
export interface Cell {
  kind: 'ctx' | 'add' | 'del' | 'empty';
  no: number | null;
  code: Code;
}
export interface SplitRow {
  l: Cell;
  r: Cell;
}

interface Chunk {
  ctx?: number;
  del: number[];
  add: number[];
}

export function hunkTitle(h: Hunk): string {
  if (h.header.startsWith('@@')) return h.header;
  return `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@${h.header ? ' ' + h.header : ''}`;
}

export function hiddenAbove(hunks: Hunk[], index: number): number {
  const h = hunks[index]!;
  if (h.oldStart <= 0) return 0;
  const prev = hunks[index - 1];
  const prevEnd = prev ? prev.oldStart + prev.oldLines - 1 : 0;
  return Math.max(0, h.oldStart - prevEnd - 1);
}

function chunks(lines: DiffLine[]): Chunk[] {
  const out: Chunk[] = [];
  let i = 0;
  while (i < lines.length) {
    if (lines[i]!.type === 'ctx') {
      out.push({ ctx: i++, del: [], add: [] });
      continue;
    }
    const del: number[] = [];
    const add: number[] = [];
    while (i < lines.length && lines[i]!.type === 'del') del.push(i++);
    while (i < lines.length && lines[i]!.type === 'add') add.push(i++);
    out.push({ del, add });
  }
  return out;
}

export function buildCode(text: string, toks: Part[] | undefined, segs: Seg[] | null): Code {
  const base: Part[] = toks && toks.map((p) => p.t).join('') === text ? toks : [{ t: text, c: '' }];
  if (!segs) return [{ m: false, parts: base }];
  const out: Code = [];
  const add = (m: boolean, p: Part) => {
    if (!p.t) return;
    const last = out[out.length - 1];
    if (last && last.m === m) last.parts.push(p);
    else out.push({ m, parts: [p] });
  };
  let ti = 0;
  let tOff = 0;
  for (const s of segs) {
    const mark = s.changed && s.text.trim() !== '';
    let left = s.text.length;
    while (left > 0 && ti < base.length) {
      const tok = base[ti]!;
      const take = Math.min(left, tok.t.length - tOff);
      add(mark, { t: tok.t.slice(tOff, tOff + take), c: tok.c });
      left -= take;
      tOff += take;
      if (tOff >= tok.t.length) {
        ti++;
        tOff = 0;
      }
    }
  }
  return out;
}

function pairSegs(lines: DiffLine[], c: Chunk, words: boolean): (readonly [Seg[], Seg[]] | null)[] {
  const out: (readonly [Seg[], Seg[]] | null)[] = [];
  if (!words) return out;
  for (let k = 0; k < Math.min(c.del.length, c.add.length); k++) {
    out[k] = wordDiff(lines[c.del[k]!]!.text, lines[c.add[k]!]!.text);
  }
  return out;
}

export function unifiedRows(h: Hunk, toks: LineTokens | null, words: boolean): UniRow[] {
  const rows: UniRow[] = [];
  const L = h.lines;
  for (const c of chunks(L)) {
    if (c.ctx !== undefined) {
      const l = L[c.ctx]!;
      rows.push({ kind: 'ctx', o: l.oldNo, n: l.newNo, code: buildCode(l.text, toks?.[c.ctx], null) });
      continue;
    }
    const segs = pairSegs(L, c, words);
    c.del.forEach((li, k) => {
      const l = L[li]!;
      rows.push({ kind: 'del', o: l.oldNo, n: null, code: buildCode(l.text, toks?.[li], segs[k]?.[0] ?? null) });
    });
    c.add.forEach((li, k) => {
      const l = L[li]!;
      rows.push({ kind: 'add', o: null, n: l.newNo, code: buildCode(l.text, toks?.[li], segs[k]?.[1] ?? null) });
    });
  }
  return rows;
}

const EMPTY: Cell = { kind: 'empty', no: null, code: [] };

export function splitRows(h: Hunk, toks: LineTokens | null, words: boolean): SplitRow[] {
  const rows: SplitRow[] = [];
  const L = h.lines;
  for (const c of chunks(L)) {
    if (c.ctx !== undefined) {
      const l = L[c.ctx]!;
      const code = buildCode(l.text, toks?.[c.ctx], null);
      rows.push({ l: { kind: 'ctx', no: l.oldNo, code }, r: { kind: 'ctx', no: l.newNo, code } });
      continue;
    }
    const segs = pairSegs(L, c, words);
    for (let k = 0; k < Math.max(c.del.length, c.add.length); k++) {
      const d = c.del[k];
      const a = c.add[k];
      const l: Cell =
        d === undefined ? EMPTY : { kind: 'del', no: L[d]!.oldNo, code: buildCode(L[d]!.text, toks?.[d], segs[k]?.[0] ?? null) };
      const r: Cell =
        a === undefined ? EMPTY : { kind: 'add', no: L[a]!.newNo, code: buildCode(L[a]!.text, toks?.[a], segs[k]?.[1] ?? null) };
      rows.push({ l, r });
    }
  }
  return rows;
}
