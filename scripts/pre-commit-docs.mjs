import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function getStagedDocs() {
  const out = execFileSync(
    'git',
    ['diff', '--cached', '--name-only', '--diff-filter=ACMR'],
    { encoding: 'utf8' }
  );

  return out
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((file) => file.length > 0 && /\.(md|mdx)$/i.test(file));
}

function hasValeCli() {
  const finder = process.platform === 'win32' ? 'where' : 'which';
  const check = spawnSync(finder, ['vale'], { stdio: 'ignore' });
  return check.status === 0;
}

function runCommand(cmd, args) {
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (res.error) {
    throw res.error;
  }
  if (typeof res.status === 'number' && res.status !== 0) {
    process.exit(res.status);
  }
}

function main() {
  const stagedDocs = getStagedDocs();
  if (stagedDocs.length === 0) {
    process.exit(0);
  }

  console.log(`Running pre-commit documentation checks on ${stagedDocs.length} staged file(s)...`);

  if (hasValeCli()) {
    runCommand('vale', ['--minAlertLevel=error', ...stagedDocs]);
  } else {
    console.log('Note: vale CLI not found locally; skipping Vale pre-commit check (CI will enforce).');
  }

  const minScore = process.env.DOCS_MIN_SCORE || '75';
  const stamp = `${process.pid}-${Date.now()}`;
  const tempJson = path.join(os.tmpdir(), `techwrittech-score-${stamp}.json`);
  const tempMd = path.join(os.tmpdir(), `techwrittech-score-${stamp}.md`);

  try {
    runCommand(process.execPath, [
      'scripts/score-docs.mjs',
      '--min-score',
      minScore,
      '--json',
      tempJson,
      '--markdown',
      tempMd,
      ...stagedDocs,
    ]);
  } finally {
    fs.rmSync(tempJson, { force: true });
    fs.rmSync(tempMd, { force: true });
  }

  console.log(`Pre-commit documentation checks passed (minimum score: ${minScore}).`);
}

main();
