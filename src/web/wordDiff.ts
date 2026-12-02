export interface Seg {
  text: string;
  changed: boolean;
}
export type WordDiff = [Seg[], Seg[]];

export const MAX_CELLS = 250000;
export const MIN_SIMILARITY = 0.4;

export function tokens(s: string): string[] {
  return s.match(/\s+|[\w$]+|[^\w\s$]/g) ?? [];
}

function push(out: Seg[], text: string, changed: boolean): void {
  const last = out[out.length - 1];
  if (last && last.changed === changed) last.text += text;
  else out.push({ text, changed });
}

export function wordDiff(a: string, b: string): WordDiff | null {
  const A = tokens(a);
  const B = tokens(b);
  const n = A.length;
  const m = B.length;
  if (!n || !m || n * m > MAX_CELLS) return null;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i]![j] = A[i] === B[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  if (dp[0]![0]! / Math.max(n, m) < MIN_SIMILARITY) return null;
  const ra: Seg[] = [];
  const rb: Seg[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      push(ra, A[i++]!, false);
      push(rb, B[j++]!, false);
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) push(ra, A[i++]!, true);
    else push(rb, B[j++]!, true);
  }
  while (i < n) push(ra, A[i++]!, true);
  while (j < m) push(rb, B[j++]!, true);
  return [ra, rb];
}
