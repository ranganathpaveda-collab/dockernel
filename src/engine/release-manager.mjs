import fs from 'node:fs/promises';
import path from 'node:path';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { scanWorkspace } from './scanner.mjs';
import { generateDocumentation } from './generator.mjs';
import { exportAllFormats } from './exporter.mjs';
import { loadOrgPolicy } from './policy-engine.mjs';
import { getDocsReviewStatus, appendAuditEvent } from './governance.mjs';
import { lintDocumentation } from './compliance-linter.mjs';
import { deliverClientRelease } from './delivery.mjs';

const execAsync = promisify(exec);

async function detectProductVersion(rootDir, explicitVersion) {
  if (explicitVersion) {
    if (/[\\/]|\.\./.test(explicitVersion)) {
      throw new Error('Invalid version tag');
    }
    return explicitVersion;
  }
  try {
    const pkg = JSON.parse(await fs.readFile(path.join(rootDir, 'package.json'), 'utf8'));
    if (pkg.version) return `v${pkg.version.replace(/^v/, '')}`;
  } catch {
    // ignore
  }
  try {
    const { stdout } = await execAsync('git describe --tags --abbrev=0', { cwd: rootDir });
    if (stdout.trim()) return stdout.trim();
  } catch {
    // ignore
  }
  return 'v0.1.0';
}

async function loadReleaseHistory(rootDir) {
  const relPath = path.join(rootDir, '.docos', 'releases.json');
  try {
    return JSON.parse(await fs.readFile(relPath, 'utf8'));
  } catch {
    return { currentVersion: null, releases: [] };
  }
}

/**
 * Run a full version-controlled release cycle:
 * 1. Scan product & compare against previous release snapshot (added/changed/removed files & routes)
 * 2. Regenerate all required guides for the chosen industry preset
 * 3. Generate `docs/07-release-notes.mdx`
 * 4. Snapshot versioned docs into `docs/releases/<version>/`
 * 5. Build client-ready bundle in `docs/client-release/<version>/`
 * @param {string} rootDir
 * @param {{ version?: string, preset?: string, provider?: string, model?: string, apiKey?: string }} [options]
 */
export async function runVersionedRelease(rootDir, options = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const version = await detectProductVersion(resolvedRoot, options.version);
  const preset = options.preset || 'all-purpose';
  const policy = await loadOrgPolicy(resolvedRoot);

  // Organization Release Gate: block if requireReviewBeforeRelease is enabled and docs are unreviewed
  if (policy.requireReviewBeforeRelease && !options.force) {
    const reviewStatus = await getDocsReviewStatus(resolvedRoot);
    const unreviewed = reviewStatus.files.filter((f) => f.status !== 'reviewed').map((f) => f.relPath);
    if (unreviewed.length > 0) {
      throw new Error(`Release blocked by organization policy: ${unreviewed.length} doc(s) require review (${unreviewed.join(', ')})`);
    }
    const lint = await lintDocumentation(resolvedRoot, preset);
    if (!lint.passed) {
      const summary = lint.issues.map((i) => `${i.file}: ${i.message}`).join('; ');
      throw new Error(`Release blocked by compliance linter (score ${lint.score}/100): ${summary}`);
    }
  }

  const history = await loadReleaseHistory(resolvedRoot);
  const prevRelease = history.releases[history.releases.length - 1] || null;

  const scan = await scanWorkspace(resolvedRoot);
  const prevFilesMap = new Map((prevRelease?.fileHashes || []).map((f) => [f.path, f.hash]));
  const prevRoutesSet = new Set(prevRelease?.routes || []);

  const addedFiles = scan.sourceFiles.filter((f) => !prevFilesMap.has(f.path)).map((f) => f.path);
  const modifiedFiles = scan.sourceFiles
    .filter((f) => prevFilesMap.has(f.path) && prevFilesMap.get(f.path) !== f.hash)
    .map((f) => f.path);
  const newRoutes = scan.routes.map((r) => `${r.method} ${r.path}`).filter((r) => !prevRoutesSet.has(r));

  // Generate core + industry guides
  const genRes = await generateDocumentation(scan, {
    preset,
    provider: options.provider || 'deterministic',
    model: options.model,
    apiKey: options.apiKey,
  });

  // Generate 07-release-notes.mdx
  const releaseNotes = `---
title: "${scan.projectName} — Release Notes (${version})"
version: "${version}"
preset: "${preset}"
releasedAt: "${new Date().toISOString()}"
---

# Release Notes — ${version}

> **Previous Release:** ${prevRelease ? prevRelease.version : 'Initial Release'}  
> **Industry Profile:** ${preset}

## What Changed in ${version}

- **New Modules (${addedFiles.length}):** ${addedFiles.slice(0, 15).map((f) => `\`${f}\``).join(', ') || '_None_'}
- **Modified Modules (${modifiedFiles.length}):** ${modifiedFiles.slice(0, 15).map((f) => `\`${f}\``).join(', ') || '_None_'}
- **New API Endpoints (${newRoutes.length}):** ${newRoutes.slice(0, 15).map((r) => `\`${r}\``).join(', ') || '_None_'}

## Included Guides

1. \`01-overview.mdx\` — Architecture & Module Inventory
2. \`02-api-reference.mdx\` — Endpoint Reference
3. \`03-operations-guide.mdx\` — Operations & Data Runbook
4. \`05-troubleshooting.mdx\` — Env, Error Codes & Diagnostics
5. \`06-privacy-data-policy.mdx\` — PII & Outbound Subprocessor Inventory
6. \`07-release-notes.mdx\` — Versioned Release Changelog
`;

  await fs.writeFile(path.join(resolvedRoot, 'docs', '07-release-notes.mdx'), releaseNotes, 'utf8');

  // Export portal, PDF, llms.txt, MCP
  const exportRes = await exportAllFormats(resolvedRoot);

  // Snapshot versioned docs into docs/releases/<version>/ and client bundle into docs/client-release/<version>/
  const versionSnapshotDir = path.join(resolvedRoot, 'docs', 'releases', version);
  const clientBundleDir = path.join(resolvedRoot, 'docs', 'client-release', version);
  await fs.mkdir(versionSnapshotDir, { recursive: true });
  await fs.mkdir(clientBundleDir, { recursive: true });

  const docsEntries = await fs.readdir(path.join(resolvedRoot, 'docs'), { withFileTypes: true });
  for (const entry of docsEntries) {
    if (!entry.isFile()) continue;
    const src = path.join(resolvedRoot, 'docs', entry.name);
    if (/\.(md|mdx)$/i.test(entry.name)) {
      await fs.copyFile(src, path.join(versionSnapshotDir, entry.name));
    }
    if (entry.name === 'export-portal.html') {
      await fs.copyFile(src, path.join(clientBundleDir, 'index.html'));
    } else if (entry.name === 'DocKernel-Manual.pdf') {
      await fs.copyFile(src, path.join(clientBundleDir, `DocKernel-Manual-${version}.pdf`));
    }
  }
  await fs.copyFile(path.join(resolvedRoot, 'llms.txt'), path.join(clientBundleDir, 'llms.txt'));

  const releaseRecord = {
    version,
    preset,
    releasedAt: new Date().toISOString(),
    addedFiles,
    modifiedFiles,
    newRoutes,
    routes: scan.routes.map((r) => `${r.method} ${r.path}`),
    fileHashes: scan.sourceFiles.map((f) => ({ path: f.path, hash: f.hash })),
    clientBundleDir: `docs/client-release/${version}`,
  };

  await fs.writeFile(
    path.join(clientBundleDir, 'release-manifest.json'),
    JSON.stringify({ project: scan.projectName, version, preset, releasedAt: releaseRecord.releasedAt }, null, 2),
    'utf8'
  );

  history.currentVersion = version;
  history.releases.push(releaseRecord);
  await fs.mkdir(path.join(resolvedRoot, '.docos'), { recursive: true });
  await fs.writeFile(path.join(resolvedRoot, '.docos', 'releases.json'), JSON.stringify(history, null, 2), 'utf8');

  await appendAuditEvent(resolvedRoot, {
    action: 'RELEASE_PUBLISHED',
    version,
    preset,
    actor: options.actor || policy.orgName,
  });

  // Auto-deliver to clients if org policy schedule is 'on-release' (or explicit deliver: true)
  let deliveryReceipt = null;
  if (policy.deliverySchedule === 'on-release' || options.deliver) {
    deliveryReceipt = await deliverClientRelease({ rootDir: resolvedRoot, version, actor: options.actor });
  }

  return {
    version,
    preset,
    addedCount: addedFiles.length,
    modifiedCount: modifiedFiles.length,
    newRoutesCount: newRoutes.length,
    generatedFiles: [...genRes.generatedFiles, 'docs/07-release-notes.mdx'],
    exported: exportRes.exported,
    versionSnapshotDir: `docs/releases/${version}`,
    clientBundleDir: `docs/client-release/${version}`,
    deliveryReceipt,
  };
}

/**
 * Rollback `/docs/*.mdx` to a previously snapshotted release version (`docs/releases/<version>/`).
 * @param {string} rootDir
 * @param {string} targetVersion
 * @param {string} [actor]
 */
export async function rollbackRelease(rootDir, targetVersion, actor = 'Org Admin') {
  if (!targetVersion || /[\\/]|\.\./.test(targetVersion)) {
    throw new Error('Invalid targetVersion for rollback');
  }
  const resolvedRoot = path.resolve(rootDir);
  const snapshotDir = path.join(resolvedRoot, 'docs', 'releases', targetVersion);
  const docsDir = path.join(resolvedRoot, 'docs');

  const entries = await fs.readdir(snapshotDir, { withFileTypes: true });
  const restored = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(md|mdx)$/i.test(entry.name)) continue;
    await fs.copyFile(path.join(snapshotDir, entry.name), path.join(docsDir, entry.name));
    restored.push(`docs/${entry.name}`);
  }

  const history = await loadReleaseHistory(resolvedRoot);
  history.currentVersion = targetVersion;
  await fs.writeFile(path.join(resolvedRoot, '.docos', 'releases.json'), JSON.stringify(history, null, 2), 'utf8');

  await appendAuditEvent(resolvedRoot, {
    action: 'RELEASE_ROLLBACK',
    targetVersion,
    actor,
    restoredCount: restored.length,
  });

  return { rolledBackTo: targetVersion, restored };
}
