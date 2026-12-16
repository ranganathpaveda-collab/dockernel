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

function runCommand(cmd, args, { shell = false } = {}) {
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    shell,
  });

  if (res.error) {
    throw res.error;
  }
  return typeof res.status === 'number' ? res.status : 1;
}

function main() {
  const stagedDocs = getStagedDocs();
  if (stagedDocs.length === 0) {
    process.exit(0);
  }

  console.log(`Running pre-commit documentation checks on ${stagedDocs.length} staged file(s)...`);

  if (hasValeCli()) {
    const valeStatus = runCommand('vale', ['--minAlertLevel=error', ...stagedDocs], {
      shell: process.platform === 'win32',
    });
    if (valeStatus !== 0) {
      process.exit(valeStatus);
    }
  } else {
    console.log('Note: vale CLI not found locally; skipping Vale pre-commit check (CI will enforce).');
  }

  const minScore = process.env.DOCS_MIN_SCORE || '75';
  const stamp = `${process.pid}-${Date.now()}`;
  const tempJson = path.join(os.tmpdir(), `techwrittech-score-${stamp}.json`);
  const tempMd = path.join(os.tmpdir(), `techwrittech-score-${stamp}.md`);

  let scorerStatus = 1;
  try {
    scorerStatus = runCommand(process.execPath, [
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

  if (scorerStatus !== 0) {
    process.exit(scorerStatus);
  }

  console.log(`Pre-commit documentation checks passed (minimum score: ${minScore}).`);
}

main();
