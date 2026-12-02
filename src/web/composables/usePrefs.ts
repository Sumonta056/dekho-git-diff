import { reactive, watch } from 'vue';

export type Skin = 'system' | 'ember' | 'ember-light' | 'graphite' | 'harbor' | 'paper';
export const SKINS: [Skin, string][] = [
  ['system', 'System (Ember)'],
  ['ember', 'Ember dark'],
  ['ember-light', 'Ember light'],
  ['graphite', 'Graphite'],
  ['harbor', 'Harbor'],
  ['paper', 'Paper'],
];

export const FONT_MIN = 10;
export const FONT_MAX = 20;
export const FONT_DEFAULT = 19;

export interface Prefs {
  layout: 'unified' | 'split';
  wrap: boolean;
  ws: boolean;
  words: boolean;
  side: boolean;
  skin: Skin;
  fontSize: number;
  one: boolean;
  tree: boolean;
}

const KEY = 'dekho-prefs';
const defaults: Prefs = {
  layout: 'unified',
  wrap: false,
  ws: true,
  words: true,
  side: true,
  skin: 'graphite',
  fontSize: FONT_DEFAULT,
  one: true,
  tree: false,
};

function load(): Prefs {
  const p: Prefs = { ...defaults };
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (raw && typeof raw === 'object') {
      const r = raw as Record<string, unknown>;
      if (r.layout === 'unified' || r.layout === 'split') p.layout = r.layout;
      for (const k of ['wrap', 'ws', 'words', 'side', 'one', 'tree'] as const) if (typeof r[k] === 'boolean') p[k] = r[k];
      if (SKINS.some(([v]) => v === r.skin)) p.skin = r.skin as Skin;
      if (Number.isInteger(r.fontSize) && (r.fontSize as number) >= FONT_MIN && (r.fontSize as number) <= FONT_MAX)
        p.fontSize = r.fontSize as number;
    }
  } catch {
    return p;
  }
  return p;
}

export const prefs = reactive<Prefs>(load());

export function setFontSize(n: number): void {
  prefs.fontSize = Math.min(FONT_MAX, Math.max(FONT_MIN, n));
}

function applySkin(skin: Skin): void {
  if (skin === 'system') document.documentElement.removeAttribute('data-skin');
  else document.documentElement.setAttribute('data-skin', skin);
}

function applyFontSize(n: number): void {
  document.documentElement.style.setProperty('--code-size', `${n}px`);
}

applySkin(prefs.skin);
applyFontSize(prefs.fontSize);
watch(
  prefs,
  (p) => {
    applySkin(p.skin);
    applyFontSize(p.fontSize);
    try {
      localStorage.setItem(KEY, JSON.stringify(p));
    } catch {
      return;
    }
  },
  { deep: true },
);
