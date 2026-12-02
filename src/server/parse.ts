import { createHash } from 'node:crypto';
import { LARGE_DIFF_LINES, type FileDiff, type FileStatus, type Hunk } from '../shared/types.ts';
import { languageOf } from './language.ts';

export interface ParsedFile extends FileDiff {
  oldId: string | null;
  newId: string | null;
  modeChanged: boolean;
}

export const LARGE_DIFF_BYTES = 512 * 1024;

const ESCAPES: Record<string, number> = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, '\\': 92 };

export function unquote(s: string): { value: string; end: number } {
  const bytes: number[] = [];
  let i = 1;
  while (i < s.length && s[i] !== '"') {
    const ch = s[i];
    if (ch === '\\') {
      const next = s[i + 1] ?? '';
      if (/[0-7]/.test(next)) {
        bytes.push(parseInt(s.slice(i + 1, i + 4), 8));
        i += 4;
        continue;
      }
      bytes.push(ESCAPES[next] ?? next.charCodeAt(0));
      i += 2;
      continue;
    }
    for (const b of Buffer.from(ch, 'utf8')) bytes.push(b);
    i += 1;
  }
  return { value: Buffer.from(bytes).toString('utf8'), end: i + 1 };
}

export function unquoteName(s: string): string {
  return s.startsWith('"') ? unquote(s).value : s;
}

function stripPrefix(p: string, prefix: string): string {
  return p.startsWith(prefix) ? p.slice(prefix.length) : p;
}

function parseHeaderPaths(rest: string): { a: string | null; b: string | null } {
  if (rest.startsWith('"')) {
    const first = unquote(rest);
    const tail = rest.slice(first.end + 1);
    const b = unquoteName(tail);
    return { a: stripPrefix(first.value, 'a/'), b: stripPrefix(b, 'b/') };
  }
  const q = rest.indexOf(' "');
  if (q >= 0) {
    return { a: stripPrefix(rest.slice(0, q), 'a/'), b: stripPrefix(unquote(rest.slice(q + 1)).value, 'b/') };
  }
  const p = (rest.length - 5) / 2;
  if (Number.isInteger(p) && p > 0 && rest.startsWith('a/') && rest.slice(2 + p, 5 + p) === ' b/') {
    const a = rest.slice(2, 2 + p);
    if (a === rest.slice(5 + p)) return { a, b: a };
  }
  const sep = rest.indexOf(' b/');
  if (sep < 0) return { a: null, b: null };
  return { a: stripPrefix(rest.slice(0, sep), 'a/'), b: rest.slice(sep + 3) };
}

function fileLinePath(line: string, prefix: string): string | null {
  let raw = line.slice(4);
  if (raw.endsWith('\t')) raw = raw.slice(0, -1);
  if (raw === '/dev/null') return null;
  return stripPrefix(unquoteName(raw), prefix);
}

function isZeroId(id: string): boolean {
  return /^0+$/.test(id);
}

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;

function parseChunk(lines: string[], raw: string, full: boolean): ParsedFile {
  const header = parseHeaderPaths(lines[0].slice('diff --git '.length));
  let status: FileStatus = 'M';
  let oldPath: string | null = header.a;
  let newPath: string | null = header.b;
  let renameFrom: string | null = null;
  let renameTo: string | null = null;
  let binary = false;
  let oldId: string | null = null;
  let newId: string | null = null;
  let additions = 0;
  let deletions = 0;
  let modeChanged = false;
  let headerEnd = lines.length;
  const hunks: Hunk[] = [];
  let i = 1;
  while (i < lines.length) {
    const line = lines[i];
    const m = HUNK_RE.exec(line);
    if (m) {
      if (hunks.length === 0) headerEnd = Math.min(headerEnd, i);
      const hunk: Hunk = {
        oldStart: Number(m[1]),
        oldLines: m[2] === undefined ? 1 : Number(m[2]),
        newStart: Number(m[3]),
        newLines: m[4] === undefined ? 1 : Number(m[4]),
        header: m[5] ?? '',
        lines: [],
      };
      let remOld = hunk.oldLines;
      let remNew = hunk.newLines;
      let oldNo = hunk.oldStart;
      let newNo = hunk.newStart;
      i += 1;
      while (i < lines.length && (remOld > 0 || remNew > 0)) {
        const l = lines[i];
        const c = l[0];
        if (c === '\\') {
          i += 1;
          continue;
        }
        if (c === ' ' || l === '') {
          hunk.lines.push({ type: 'ctx', text: l.slice(1), oldNo: oldNo++, newNo: newNo++ });
          remOld -= 1;
          remNew -= 1;
        } else if (c === '+') {
          hunk.lines.push({ type: 'add', text: l.slice(1), oldNo: null, newNo: newNo++ });
          remNew -= 1;
          additions += 1;
        } else if (c === '-') {
          hunk.lines.push({ type: 'del', text: l.slice(1), oldNo: oldNo++, newNo: null });
          remOld -= 1;
          deletions += 1;
        } else {
          break;
        }
        i += 1;
      }
      hunks.push(hunk);
      continue;
    }
    if (hunks.length === 0) {
      if (line.startsWith('new file mode')) status = 'A';
      else if (line.startsWith('deleted file mode')) status = 'D';
      else if (line.startsWith('old mode ') || line.startsWith('new mode ')) modeChanged = true;
      else if (line.startsWith('rename from ')) renameFrom = unquoteName(line.slice(12));
      else if (line.startsWith('rename to ')) renameTo = unquoteName(line.slice(10));
      else if (line.startsWith('copy from ')) renameFrom = unquoteName(line.slice(10));
      else if (line.startsWith('copy to ')) {
        renameTo = unquoteName(line.slice(8));
        status = 'A';
      } else if (line.startsWith('index ')) {
        const ids = /^index ([0-9a-f]+)\.\.([0-9a-f]+)/.exec(line);
        if (ids) {
          oldId = ids[1];
          newId = ids[2];
        }
      } else if (line.startsWith('--- ')) oldPath = fileLinePath(line, 'a/');
      else if (line.startsWith('+++ ')) newPath = fileLinePath(line, 'b/');
      else if (line.startsWith('Binary files ') || line === 'GIT binary patch') {
        binary = true;
        break;
      }
    }
    i += 1;
  }
  if (renameFrom !== null && renameTo !== null) {
    oldPath = renameFrom;
    newPath = renameTo;
    if (status === 'M') status = 'R';
  }
  if (status === 'A' && renameFrom === null) oldPath = null;
  if (status === 'D') newPath = null;
  const path = newPath ?? oldPath ?? header.b ?? header.a ?? '';
  const tooLarge = !full && (additions + deletions > LARGE_DIFF_LINES || Buffer.byteLength(raw, 'utf8') > LARGE_DIFF_BYTES);
  if (oldId !== null && isZeroId(oldId) && status === 'A') oldId = null;
  if (newId !== null && isZeroId(newId) && status === 'D') newId = null;
  return {
    path,
    oldPath: renameFrom !== null ? oldPath : null,
    status,
    binary,
    oldSize: null,
    newSize: null,
    additions,
    deletions,
    tooLarge,
    hunks: binary || tooLarge ? [] : hunks,
    hash: createHash('sha1')
      .update(binary || (oldId === null && newId === null) ? raw : lines.slice(0, headerEnd).join('\n'))
      .digest('hex'),
    language: languageOf(path),
    oldId,
    newId,
    modeChanged,
  };
}

export function parseDiff(text: string, options: { full?: boolean } = {}): ParsedFile[] {
  const lines = text.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  const files: ParsedFile[] = [];
  let start = -1;
  let skipping = false;
  const flush = (end: number) => {
    if (start < 0 || skipping) return;
    const chunk = lines.slice(start, end);
    files.push(parseChunk(chunk, chunk.join('\n') + '\n', options.full === true));
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isGit = line.startsWith('diff --git ');
    if (isGit || line.startsWith('diff --cc ') || line.startsWith('diff --combined ')) {
      flush(i);
      start = i;
      skipping = !isGit;
    }
  }
  flush(lines.length);
  return files;
}

export function toFileDiff(f: ParsedFile): FileDiff {
  const { oldId: _o, newId: _n, modeChanged: _m, ...rest } = f;
  return rest;
}
