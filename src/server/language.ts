const BY_EXT: Record<string, string> = {
  ts: 'ts',
  mts: 'ts',
  cts: 'ts',
  tsx: 'tsx',
  js: 'js',
  jsx: 'jsx',
  mjs: 'js',
  cjs: 'js',
  vue: 'vue',
  json: 'json',
  md: 'md',
  css: 'css',
  scss: 'scss',
  html: 'html',
  java: 'java',
  kt: 'kotlin',
  kts: 'kotlin',
  py: 'python',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  php: 'php',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  yaml: 'yaml',
  sql: 'sql',
  xml: 'xml',
  toml: 'toml',
  gradle: 'groovy',
};

export function languageOf(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1);
  if (base === 'Dockerfile' || base.startsWith('Dockerfile.') || base.endsWith('.dockerfile')) return 'docker';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return 'text';
  return BY_EXT[base.slice(dot + 1).toLowerCase()] ?? 'text';
}
