import type { FileStatus } from '../shared/types.ts';

export const STATUS: Record<FileStatus, string> = { M: 'Modified', A: 'Added', D: 'Deleted', R: 'Renamed', U: 'Untracked' };

export function splitPath(p: string): [string, string] {
  const i = p.lastIndexOf('/');
  return i < 0 ? ['', p] : [p.slice(0, i + 1), p.slice(i + 1)];
}

export function blocks(a: number, d: number): ('a' | 'd' | '')[] {
  const t = a + d || 1;
  const na = Math.round((a / t) * 5);
  const nd = Math.min(5 - na, Math.round((d / t) * 5));
  return [...Array<'a'>(na).fill('a'), ...Array<'d'>(nd).fill('d'), ...Array<''>(5 - na - nd).fill('')];
}

export function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function relTime(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'yesterday';
  if (d < 30) return `${d} days ago`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo} mo ago`;
  return `${Math.floor(d / 365)} y ago`;
}
