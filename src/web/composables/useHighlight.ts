import { createHighlighterCore, type HighlighterCore, type LanguageRegistration, type ThemeRegistrationRaw } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import type { FileDiff, Hunk } from '../../shared/types.ts';
import type { LineTokens, Part } from '../rows.ts';

type Loader = () => Promise<{ default: LanguageRegistration[] }>;

const LOADERS: Record<string, Loader> = {
  typescript: () => import('shiki/langs/typescript.mjs'),
  javascript: () => import('shiki/langs/javascript.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  jsx: () => import('shiki/langs/jsx.mjs'),
  vue: () => import('shiki/langs/vue.mjs'),
  svelte: () => import('shiki/langs/svelte.mjs'),
  astro: () => import('shiki/langs/astro.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  scss: () => import('shiki/langs/scss.mjs'),
  less: () => import('shiki/langs/less.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
  toml: () => import('shiki/langs/toml.mjs'),
  xml: () => import('shiki/langs/xml.mjs'),
  java: () => import('shiki/langs/java.mjs'),
  kotlin: () => import('shiki/langs/kotlin.mjs'),
  groovy: () => import('shiki/langs/groovy.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  go: () => import('shiki/langs/go.mjs'),
  rust: () => import('shiki/langs/rust.mjs'),
  c: () => import('shiki/langs/c.mjs'),
  cpp: () => import('shiki/langs/cpp.mjs'),
  csharp: () => import('shiki/langs/csharp.mjs'),
  php: () => import('shiki/langs/php.mjs'),
  ruby: () => import('shiki/langs/ruby.mjs'),
  swift: () => import('shiki/langs/swift.mjs'),
  dart: () => import('shiki/langs/dart.mjs'),
  lua: () => import('shiki/langs/lua.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  graphql: () => import('shiki/langs/graphql.mjs'),
  shellscript: () => import('shiki/langs/shellscript.mjs'),
  dockerfile: () => import('shiki/langs/dockerfile.mjs'),
  make: () => import('shiki/langs/make.mjs'),
  ini: () => import('shiki/langs/ini.mjs'),
  properties: () => import('shiki/langs/properties.mjs'),
};

const ALIASES: Record<string, string> = {
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  md: 'markdown',
  yml: 'yaml',
  py: 'python',
  rs: 'rust',
  kt: 'kotlin',
  kts: 'kotlin',
  rb: 'ruby',
  cs: 'csharp',
  'c++': 'cpp',
  sh: 'shellscript',
  bash: 'shellscript',
  zsh: 'shellscript',
  shell: 'shellscript',
  docker: 'dockerfile',
  makefile: 'make',
  gql: 'graphql',
  htm: 'html',
  svg: 'xml',
  jsonc: 'json',
  json5: 'json',
  golang: 'go',
};

const COLORS: Record<string, string> = {
  '#010101': 'tk-k',
  '#020202': 'tk-s',
  '#030303': 'tk-c',
  '#040404': 'tk-f',
  '#050505': 'tk-t',
  '#060606': 'tk-y',
};

const THEME: ThemeRegistrationRaw = {
  name: 'dekho',
  type: 'dark',
  settings: [
    { settings: { foreground: '#000000', background: '#000000' } },
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#030303' } },
    { scope: ['string', 'punctuation.definition.string', 'string.template'], settings: { foreground: '#020202' } },
    {
      scope: ['keyword', 'storage', 'storage.type', 'storage.modifier', 'constant.language', 'variable.language'],
      settings: { foreground: '#010101' },
    },
    { scope: ['keyword.operator', 'punctuation'], settings: { foreground: '#000000' } },
    { scope: ['keyword.operator.new', 'keyword.operator.expression', 'keyword.operator.typeof'], settings: { foreground: '#010101' } },
    {
      scope: ['entity.name.function', 'support.function', 'meta.function-call entity.name.function', 'entity.other.attribute-name'],
      settings: { foreground: '#040404' },
    },
    { scope: ['entity.name.tag', 'punctuation.definition.tag'], settings: { foreground: '#050505' } },
    {
      scope: [
        'entity.name.type',
        'support.type',
        'support.class',
        'entity.name.class',
        'entity.other.inherited-class',
        'constant.numeric',
        'support.type.property-name',
      ],
      settings: { foreground: '#060606' },
    },
  ],
};

let core: Promise<HighlighterCore> | null = null;
const loaded = new Map<string, Promise<boolean>>();
const cache = new Map<string, Promise<LineTokens[] | null>>();

function highlighter(): Promise<HighlighterCore> {
  core ??= createHighlighterCore({ themes: [THEME], langs: [], engine: createJavaScriptRegexEngine({ forgiving: true }) });
  return core;
}

export function langId(language: string): string | null {
  const id = ALIASES[language.toLowerCase()] ?? language.toLowerCase();
  return id in LOADERS ? id : null;
}

function ensureLang(hl: HighlighterCore, id: string): Promise<boolean> {
  let p = loaded.get(id);
  if (!p) {
    p = LOADERS[id]!()
      .then((m) => hl.loadLanguage(...m.default))
      .then(() => true)
      .catch(() => false);
    loaded.set(id, p);
  }
  return p;
}

function tokenize(hl: HighlighterCore, lang: string, code: string): Part[][] {
  const { tokens } = hl.codeToTokens(code, { lang, theme: 'dekho' });
  return tokens.map((line) => line.map((t) => ({ t: t.content, c: COLORS[(t.color ?? '').toLowerCase()] ?? '' })));
}

function hunkTokens(hl: HighlighterCore, lang: string, h: Hunk): LineTokens {
  const oldIdx: number[] = [];
  const newIdx: number[] = [];
  h.lines.forEach((l, i) => {
    if (l.type !== 'add') oldIdx.push(i);
    if (l.type !== 'del') newIdx.push(i);
  });
  const out: LineTokens = [];
  const oldToks = tokenize(hl, lang, oldIdx.map((i) => h.lines[i]!.text).join('\n'));
  const newToks = tokenize(hl, lang, newIdx.map((i) => h.lines[i]!.text).join('\n'));
  oldIdx.forEach((li, k) => {
    if (h.lines[li]!.type === 'del') out[li] = oldToks[k] ?? [];
  });
  newIdx.forEach((li, k) => {
    out[li] = newToks[k] ?? [];
  });
  return out;
}

export function highlightFile(file: FileDiff): Promise<LineTokens[] | null> {
  const id = langId(file.language);
  if (!id || !file.hunks.length) return Promise.resolve(null);
  const key = `${file.hash}:${id}`;
  let p = cache.get(key);
  if (!p) {
    p = highlighter()
      .then(async (hl) => ((await ensureLang(hl, id)) ? file.hunks.map((h) => hunkTokens(hl, id, h)) : null))
      .catch(() => null);
    cache.set(key, p);
  }
  return p;
}
