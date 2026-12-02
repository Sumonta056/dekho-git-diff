#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { git } from './git.ts';
import { createDekhoServer } from './server.ts';

const HELP = `Usage: dekho-git-diff [options]

Serve a review page for the git changes in the current repo.

Options:
  --port <n>   Port on 127.0.0.1 (default: a free port)
  --no-open    Do not open the browser
  --help       Show this help
`;

function openBrowser(url: string) {
  const onDone = () => undefined;
  if (process.platform === 'darwin') execFile('open', [url], onDone);
  else if (process.platform === 'win32') execFile('rundll32', ['url.dll,FileProtocolHandler', url], onDone);
  else execFile('xdg-open', [url], onDone);
}

function fail(message: string): never {
  console.error(`dekho: ${message}`);
  process.exit(1);
}

function readArgs() {
  try {
    return parseArgs({
      options: {
        port: { type: 'string' },
        'no-open': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    }).values;
  } catch (err) {
    return fail(`${(err as Error).message}\n\n${HELP}`);
  }
}

async function main() {
  const values = readArgs();
  if (values.help) {
    process.stdout.write(HELP);
    return;
  }
  const port = values.port === undefined ? 0 : Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) fail('--port must be a number from 0 to 65535');
  let root = '';
  let gitDir = '';
  try {
    root = (await git(process.cwd(), ['rev-parse', '--show-toplevel'])).trim();
    gitDir = (await git(root, ['rev-parse', '--absolute-git-dir'])).trim();
  } catch {
    fail('this folder is not inside a git repo. Run dekho-git-diff inside a repo.');
  }
  if (!root) fail('no work tree here (bare repo?). Run dekho-git-diff inside a checked-out repo.');
  const app = createDekhoServer({ root, gitDir });
  let actual = 0;
  try {
    actual = await app.listen(port);
  } catch (err) {
    fail(`could not listen on 127.0.0.1:${port}: ${(err as Error).message}`);
  }
  const url = `http://127.0.0.1:${actual}`;
  console.log(`dekho → ${url}`);
  console.log(`repo: ${basename(root)} (${root})`);
  if (!values['no-open']) openBrowser(url);
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    void app.close().then(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void main();
