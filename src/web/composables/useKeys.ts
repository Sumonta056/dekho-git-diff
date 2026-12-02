import { onMounted, onUnmounted } from 'vue';

export type KeyMap = Record<string, () => void>;

function inField(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  if (t instanceof HTMLInputElement) return t.type !== 'checkbox';
  return t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement;
}

export function useKeys(map: KeyMap, onEscape: () => boolean): void {
  function onKey(e: KeyboardEvent) {
    if (e.altKey) return;
    if (e.metaKey || e.ctrlKey) {
      const mod = map['mod+' + e.key];
      if (!mod) return;
      e.preventDefault();
      mod();
      return;
    }
    if (e.key === 'Escape') {
      if (onEscape()) e.preventDefault();
      return;
    }
    if (inField(e.target)) return;
    const fn = map[e.key];
    if (!fn) return;
    e.preventDefault();
    fn();
  }
  onMounted(() => document.addEventListener('keydown', onKey));
  onUnmounted(() => document.removeEventListener('keydown', onKey));
}
