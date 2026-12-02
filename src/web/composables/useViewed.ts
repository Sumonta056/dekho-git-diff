import { ref } from 'vue';
import { api } from './useApi.ts';

export const marks = ref<Record<string, string>>({});
export const viewedError = ref<string | null>(null);

export async function loadViewed(): Promise<void> {
  try {
    marks.value = (await api.viewed()).marks;
  } catch (e) {
    viewedError.value = (e as Error).message;
  }
}

export function isViewed(key: string, hash: string): boolean {
  return marks.value[key] === hash;
}

export async function setViewed(key: string, hash: string, viewed: boolean): Promise<void> {
  const before = marks.value;
  const next = { ...before };
  if (viewed) next[key] = hash;
  else delete next[key];
  marks.value = next;
  viewedError.value = null;
  try {
    await api.setViewed({ key, hash, viewed });
  } catch (e) {
    marks.value = before;
    viewedError.value = (e as Error).message;
  }
}
