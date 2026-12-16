import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { scanWorkspace } from './scanner.mjs';

const execAsync = promisify(exec);

/**
 * Inspect git status/diff in the local workspace and correlate with doc drift.
 * @param {string} rootDir
 */
export async function getGitDriftReport(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  let isGitRepo = false;
  let changedFiles = [];

  try {
    await execAsync('git rev-parse --is-inside-work-tree', { cwd: resolvedRoot });
    isGitRepo = true;
    const { stdout } = await execAsync('git status --porcelain', { cwd: resolvedRoot });
    changedFiles = stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => line.slice(3).trim().replace(/\\/g, '/'));
  } catch {
    isGitRepo = false;
  }

  const scan = await scanWorkspace(resolvedRoot);
  const driftedFiles = scan.sourceFiles.filter((f) => f.status === 'drifted').map((f) => f.path);
  const undocumentedFiles = scan.sourceFiles.filter((f) => f.status === 'undocumented').map((f) => f.path);

  return {
    isGitRepo,
    changedFiles,
    driftedFiles,
    undocumentedFiles,
    passed: driftedFiles.length === 0,
    summary: scan.summary,
  };
}

/**
 * Write a ready-to-use GitHub Actions CI drift gate workflow into the target workspace.
 * @param {string} rootDir
 */
export async function generateCiWorkflow(rootDir) {
  const wfDir = path.join(path.resolve(rootDir), '.github', 'workflows');
  await fs.mkdir(wfDir, { recursive: true });
  const wfPath = path.join(wfDir, 'docos-drift-check.yml');

  const yaml = `name: Technical Documentation OS — Drift Gate

on:
  pull_request:
  push:
    branches: [main]

jobs:
  doc-drift-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - name: Run Technical Documentation OS CI Drift Gate
        run: npx tech-doc-os ci-check .
`;
  await fs.writeFile(wfPath, yaml, 'utf8');
  return '.github/workflows/docos-drift-check.yml';
}
