import { execSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const cfg = JSON.parse(readFileSync(join(root, '.claude/project.json'), 'utf8'));

const globToRegex = (glob) =>
  new RegExp(
    '^' +
      glob
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\*\/?/g, '\uE000')
        .replace(/\*/g, '[^/]*')
        .replace(/\uE000/g, '.*') +
      '$',
  );
const exempt = cfg.exempt.map(globToRegex);
const watch = cfg.watch.map(globToRegex);

const toRel = (f) => (f.startsWith(root + '/') ? relative(root, f) : f);

function specFor(file) {
  const rel = file.slice(cfg.srcDir.length + 1);
  return join(cfg.specDir, rel.replace(/\.[^./]+$/, cfg.specSuffix));
}

function needsSpec(file) {
  if (!file.startsWith(cfg.srcDir + '/')) return false;
  if (!cfg.sourceExtensions.some((ext) => file.endsWith(ext))) return false;
  return !exempt.some((r) => r.test(file));
}

function missingSpecs(files) {
  return files.filter(needsSpec).flatMap((f) => {
    const spec = specFor(f);
    return existsSync(join(root, spec)) ? [] : [`${f} -> ${spec}`];
  });
}

function block(message) {
  process.stderr.write(message.endsWith('\n') ? message : message + '\n');
  process.exit(2);
}

const args = process.argv.slice(2);
if (args[0] === '--dry-run') {
  const missing = missingSpecs(args.slice(1).map(toRel));
  if (missing.length) block(`Missing specs (source -> expected spec):\n${missing.join('\n')}`);
  console.log(`Spec check passed for: ${args.slice(1).join(' ')}`);
  process.exit(0);
}

const git = (cmd) => {
  try {
    return execSync(cmd, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
};
const changed = [...new Set((git('git diff --name-only HEAD') + git('git ls-files -o --exclude-standard')).split('\n').filter(Boolean))];
const relevant = changed.filter((f) => watch.some((r) => r.test(f)));
if (!relevant.length) process.exit(0);

const existing = relevant.filter((f) => existsSync(join(root, f)));
const missing = missingSpecs(existing);
if (missing.length) {
  block(
    `Blocked: every changed source file under ${cfg.srcDir}/ needs its spec (see the write-unit-tests skill).\n` +
      `Missing (source -> expected spec):\n${missing.join('\n')}`,
  );
}

const listSpecs = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true })
        .map(String)
        .filter((f) => f.endsWith(cfg.specSuffix))
        .sort()
    : [];
const hash = createHash('sha256');
hash.update(relevant.join('\n'));
hash.update(listSpecs(join(root, cfg.specDir)).join('\n'));
for (const f of existing) hash.update(readFileSync(join(root, f)));
const digest = hash.digest('hex');

const cacheDir = join(root, '.claude/.cache');
mkdirSync(cacheDir, { recursive: true });
const greenFile = join(cacheDir, 'last-green');
if (existsSync(greenFile) && readFileSync(greenFile, 'utf8') === digest) process.exit(0);

for (const script of cfg.checks) {
  const run = spawnSync('npm', ['run', '--silent', script], { cwd: root, encoding: 'utf8' });
  const out = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  writeFileSync(join(cacheDir, 'last-run.log'), out);
  if (run.status !== 0) {
    block(`Blocked: \`npm run ${script}\` failed. Fix it before finishing. Last lines:\n${out.split('\n').slice(-40).join('\n')}`);
  }
}

writeFileSync(greenFile, digest);
