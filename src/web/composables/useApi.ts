import {
  API,
  type ChangesResponse,
  type CompareResponse,
  type FileDiff,
  type RepoInfo,
  type Source,
  type ViewedRequest,
  type ViewedState,
} from '../../shared/types.ts';

export class ApiError extends Error {}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('fixture')) {
    const { fixture } = await import('../fixture.ts');
    return fixture(url, init) as T;
  }
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ApiError('The dekho server does not answer. Is it still running?');
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = body && typeof body === 'object' && 'error' in body ? String(body.error) : `Request failed (${res.status})`;
    throw new ApiError(msg);
  }
  return body as T;
}

function qs(params: Record<string, string | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? '?' + s : '';
}

export interface FileQuery {
  source: Source;
  path: string;
  base?: string;
  head?: string;
  commit?: string | null;
  ws: boolean;
}

export const api = {
  repo: () => request<RepoInfo>(API.repo),
  changes: (ws: boolean) => request<ChangesResponse>(API.changes + qs({ ws: ws ? '1' : '0' })),
  compare: (base: string, head: string, commit: string | null, ws: boolean) =>
    request<CompareResponse>(API.compare + qs({ base, head, commit, ws: ws ? '1' : '0' })),
  file: (q: FileQuery) =>
    request<FileDiff>(
      API.file + qs({ source: q.source, path: q.path, base: q.base, head: q.head, commit: q.commit, ws: q.ws ? '1' : '0' }),
    ),
  viewed: () => request<ViewedState>(API.viewed),
  stage: (path: string, action: 'stage' | 'unstage') =>
    request<{ ok: true }>(action === 'stage' ? API.stage : API.unstage, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    }),
  setViewed: (body: ViewedRequest) =>
    request<ViewedState>(API.viewed, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
};
