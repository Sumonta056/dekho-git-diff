import { execFile } from 'node:child_process';

export const DIFF_FLAGS = [
  '--no-color',
  '--no-ext-diff',
  '--no-textconv',
  '--src-prefix=a/',
  '--dst-prefix=b/',
  '--full-index',
  '--submodule=short',
  '-M',
];

export const GIT_TIMEOUT_MS = 30_000;
export const MAX_GIT_OUTPUT = 64 * 1024 * 1024;

export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class GitError extends Error {
  stderr: string;
  constructor(args: string[], stderr: string) {
    super(`git ${args.join(' ')} failed`);
    this.stderr = stderr;
  }
}

export interface GitResult {
  stdout: string;
  code: number;
}

export function gitRun(cwd: string, args: string[], okCodes: number[] = [0]): Promise<GitResult> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'git',
      ['-c', 'core.quotepath=off', ...args],
      {
        cwd,
        maxBuffer: MAX_GIT_OUTPUT,
        timeout: GIT_TIMEOUT_MS,
        killSignal: 'SIGKILL',
        encoding: 'utf8',
        env: { ...process.env, LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0' },
      },
      (err, stdout, stderr) => {
        if (!err) {
          resolve({ stdout, code: 0 });
          return;
        }
        if ((err as NodeJS.ErrnoException).code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
          reject(new HttpError(500, 'The diff is too large to load (over 64 MB).'));
          return;
        }
        if (err.killed) {
          reject(new HttpError(500, `git ${args[0] ?? ''} took longer than ${GIT_TIMEOUT_MS / 1000} s and was stopped.`));
          return;
        }
        const code = typeof err.code === 'number' ? err.code : -1;
        if (okCodes.includes(code)) resolve({ stdout, code });
        else reject(new GitError(args, stderr || err.message));
      },
    );
    child.stdin?.end();
  });
}

export async function git(cwd: string, args: string[]): Promise<string> {
  return (await gitRun(cwd, args)).stdout;
}

export function literal(path: string): string {
  return `:(literal)${path}`;
}

export function checkRef(name: string, ref: unknown): string {
  if (typeof ref !== 'string' || ref.length === 0) throw new HttpError(400, `${name} is required`);
  if (ref.startsWith('-') || ref.length > 400 || /[\0\n\r]/.test(ref)) {
    throw new HttpError(400, `${name} is not a valid ref`);
  }
  return ref;
}

export async function resolveCommit(cwd: string, ref: string): Promise<string | null> {
  const r = await gitRun(cwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], [0, 1, 128]);
  return r.code === 0 ? r.stdout.trim() : null;
}
