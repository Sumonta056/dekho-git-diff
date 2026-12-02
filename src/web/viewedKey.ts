import type { Source } from '../shared/types.ts';

export function viewedKey(source: Source, path: string, base = '', head = '', commit: string | null = null): string {
  return source === 'compare' ? `${source}:${base}...${head}@${commit ?? 'all'}:${path}` : `${source}::${path}`;
}
