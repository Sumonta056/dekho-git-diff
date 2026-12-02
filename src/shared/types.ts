export type FileStatus = 'M' | 'A' | 'D' | 'R' | 'U';
export type LineType = 'ctx' | 'add' | 'del';
export type Source = 'staged' | 'unstaged' | 'compare';
export interface DiffLine {
  type: LineType;
  text: string;
  oldNo: number | null;
  newNo: number | null;
}
export interface Hunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  header: string;
  lines: DiffLine[];
}
export interface FileDiff {
  path: string;
  oldPath: string | null;
  status: FileStatus;
  binary: boolean;
  oldSize: number | null;
  newSize: number | null;
  additions: number;
  deletions: number;
  tooLarge: boolean;
  hunks: Hunk[];
  hash: string;
  language: string;
}
export interface ChangesResponse {
  staged: FileDiff[];
  unstaged: FileDiff[];
  untrackedSkipped?: number;
  wsHidden?: number;
}
export interface Commit {
  sha: string;
  shortSha: string;
  subject: string;
  author: string;
  date: string;
  files: string[];
}
export interface CompareResponse {
  base: string;
  head: string;
  mergeBase: string | null;
  commits: Commit[];
  files: FileDiff[];
  empty: string | null;
  wsHidden?: number;
}
export interface RepoInfo {
  name: string;
  root: string;
  branch: string | null;
  branches: string[];
  defaultBase: string;
}
export interface ViewedState {
  marks: Record<string, string>;
}
export interface ViewedRequest {
  key: string;
  hash: string;
  viewed: boolean;
}
export interface ChangeEvent {
  at: number;
}
export const LARGE_DIFF_LINES = 1000;
export const API = {
  repo: '/api/repo',
  changes: '/api/changes',
  compare: '/api/compare',
  file: '/api/file',
  viewed: '/api/viewed',
  events: '/api/events',
  stage: '/api/stage',
  unstage: '/api/unstage',
} as const;
