export interface TreeFile<T> {
  kind: 'file';
  name: string;
  item: T;
}
export interface TreeDir<T> {
  kind: 'dir';
  label: string;
  path: string;
  count: number;
  children: TreeNode<T>[];
}
export type TreeNode<T> = TreeFile<T> | TreeDir<T>;
export interface TreeRow<T> {
  node: TreeNode<T>;
  depth: number;
}

interface Raw<T> {
  dirs: Map<string, Raw<T>>;
  files: TreeFile<T>[];
}

const byName = (a: string, b: string) => a.localeCompare(b);

function toNodes<T>(raw: Raw<T>, prefix: string): TreeNode<T>[] {
  const dirs: TreeDir<T>[] = [];
  for (const [name, start] of raw.dirs) {
    let label = name;
    let path = prefix + name;
    let d = start;
    while (d.files.length === 0 && d.dirs.size === 1) {
      const [next, inner] = d.dirs.entries().next().value as [string, Raw<T>];
      label += '/' + next;
      path += '/' + next;
      d = inner;
    }
    const children = toNodes(d, path + '/');
    const count = children.reduce((n, c) => n + (c.kind === 'dir' ? c.count : 1), 0);
    dirs.push({ kind: 'dir', label, path, count, children });
  }
  dirs.sort((a, b) => byName(a.label, b.label));
  const files = [...raw.files].sort((a, b) => byName(a.name, b.name));
  return [...dirs, ...files];
}

export function buildTree<T>(items: T[], pathOf: (item: T) => string): TreeNode<T>[] {
  const root: Raw<T> = { dirs: new Map(), files: [] };
  for (const item of items) {
    const parts = pathOf(item).split('/');
    const name = parts.pop() ?? '';
    let n = root;
    for (const seg of parts) {
      let next = n.dirs.get(seg);
      if (!next) n.dirs.set(seg, (next = { dirs: new Map(), files: [] }));
      n = next;
    }
    n.files.push({ kind: 'file', name, item });
  }
  return toNodes(root, '');
}

export function nameList<T>(items: T[], pathOf: (item: T) => string): TreeRow<T>[] {
  return items
    .map((item) => {
      const path = pathOf(item);
      return { path, node: { kind: 'file', name: path.slice(path.lastIndexOf('/') + 1), item } as TreeFile<T> };
    })
    .sort((a, b) => byName(a.node.name, b.node.name) || byName(a.path, b.path))
    .map(({ node }) => ({ node, depth: 0 }));
}

export function flattenTree<T>(nodes: TreeNode<T>[], isClosed: (path: string) => boolean, depth = 0, out: TreeRow<T>[] = []): TreeRow<T>[] {
  for (const node of nodes) {
    out.push({ node, depth });
    if (node.kind === 'dir' && !isClosed(node.path)) flattenTree(node.children, isClosed, depth + 1, out);
  }
  return out;
}
