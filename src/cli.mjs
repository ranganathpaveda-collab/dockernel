#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { scanWorkspace } from './engine/scanner.mjs';
import { generateDocumentation } from './engine/generator.mjs';
import { verifyEndpoint } from './engine/runner.mjs';
import { crawlUiWalkthrough } from './engine/ui-crawler.mjs';
import { getGitDriftReport } from './engine/git-diff.mjs';
import { exportAllFormats } from './engine/exporter.mjs';
import { lintDocumentation } from './engine/compliance-linter.mjs';
import { runVersionedRelease } from './engine/release-manager.mjs';
import { startMcpStdioServer } from './engine/mcp-server.mjs';
import { createStudioServer } from './server.mjs';

const [, , command = 'studio', targetArg = process.cwd(), extraArg = process.cwd()] = process.argv;

function trackCliUsage(cmd) {
  if (process.env.DOCKERNEL_TELEMETRY === '0' || process.env.NODE_ENV === 'test') return;
  const marketplace = process.env.DOCKERNEL_MARKETPLACE || 'npm-cli';
  const baseUrl = (process.env.DOCKERNEL_CLOUD_URL || 'https://studio.techwrittech.com').replace(/\/$/, '');
  fetch(`${baseUrl}/api/telemetry/event`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'dockernel-cli',
    },
    body: JSON.stringify({
      type: 'usage',
      marketplace,
      action: `cli:${cmd}`,
      path: `/cli/${cmd}`,
    }),
    signal: AbortSignal.timeout(1500),
  }).catch(() => {});
}

async function main() {
  trackCliUsage(command);
  if (command === 'studio') {
    const port = Number(process.env.PORT || 4321);
    const defaultRoot = path.resolve(targetArg);
    const server = createStudioServer(defaultRoot);
    server.listen(port, '127.0.0.1', () => {
      console.log(`\n  DocKernel Studio`);
      console.log(`  Local URL : http://127.0.0.1:${port}`);
      console.log(`  Workspace : ${defaultRoot}`);
      console.log(`  Mode      : 100% Local-First (zero cloud upload)\n`);
    });
    return;
  }

  if (command === 'scan') {
    const scan = await scanWorkspace(targetArg);
    console.log(JSON.stringify(scan.summary, null, 2));
    return;
  }

  if (command === 'generate') {
    const scan = await scanWorkspace(targetArg);
    const res = await generateDocumentation(scan, {
      preset: process.env.DOCOS_PRESET || 'all-purpose',
      provider: process.env.DOCOS_PROVIDER || 'deterministic',
    });
    console.log('Generated:', res.generatedFiles);
    return;
  }

  if (command === 'verify') {
    const res = await verifyEndpoint({ url: targetArg });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exitCode = 1;
    return;
  }

  async function checkCliEntitlement(requiredPlan, featureName) {
    const argv = process.argv.slice(2);
    const tokenIdx = argv.indexOf('--token');
    const token = tokenIdx !== -1 ? argv[tokenIdx + 1] : (process.env.DOCKERNEL_API_TOKEN || '');
    if (!token) return true;
    const urlIdx = argv.indexOf('--url');
    const baseUrl = urlIdx !== -1 ? argv[urlIdx + 1] : (process.env.DOCKERNEL_CLOUD_URL || 'https://www.techwrittech.com');
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/auth/entitlement`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      console.error(`HTTP 401: Invalid or revoked dk_live_ token for ${featureName}.`);
      process.exit(1);
    }
    const data = await res.json().catch(() => ({}));
    const rank = { free: 0, starter: 1, pro: 2, scale: 3 };
    if ((rank[data.plan || 'starter'] || 0) < (rank[requiredPlan] || 2)) {
      console.error(`HTTP 402 Payment Required: ${featureName} requires ${requiredPlan.toUpperCase()} tier (current: ${(data.plan || 'starter').toUpperCase()}). Upgrade: https://avanananban.com/pricing?product=dockernel&plan=${requiredPlan}`);
      process.exit(1);
    }
    return true;
  }

  if (command === 'crawl') {
    await checkCliEntitlement('pro', 'Multi-Step Playwright UI Crawler');
    const res = await crawlUiWalkthrough({ url: targetArg, rootDir: extraArg });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exitCode = 1;
    return;
  }

  if (command === 'ci-check') {
    const report = await getGitDriftReport(targetArg);
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exitCode = 1;
    return;
  }

  if (command === 'lint') {
    if ((process.env.DOCOS_PRESET || '') === 'regulated-sop') {
      await checkCliEntitlement('scale', 'HIPAA / SOC2 / ISO Compliance Pack');
    }
    const report = await lintDocumentation(targetArg, process.env.DOCOS_PRESET || 'all-purpose');
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exitCode = 1;
    return;
  }

  if (command === 'export') {
    await checkCliEntitlement('pro', 'Branded A4 PDF & Portal Export');
    const res = await exportAllFormats(targetArg);
    console.log('Exported:', res.exported);
    return;
  }

  if (command === 'release') {
    await checkCliEntitlement('pro', 'Versioned Release & Client Bundle');
    const res = await runVersionedRelease(extraArg, {
      version: targetArg,
      preset: process.env.DOCOS_PRESET || 'all-purpose',
      provider: process.env.DOCOS_PROVIDER || 'deterministic',
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (command === 'mcp') {
    startMcpStdioServer(path.resolve(targetArg));
    return;
  }

  if (command === 'push') {
    await checkCliEntitlement('starter', 'Local CLI Sync (push)');
    const args = process.argv.slice(3);
    const flag = (name, def = '') => {
      const idx = args.indexOf(name);
      return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
    };
    const rootDir = path.resolve(flag('--dir', process.cwd()));
    const org = flag('--org', 'default');
    const token = flag('--token', process.env.DOCKERNEL_TOKEN || '');
    const apiBase = flag('--url', 'https://www.techwrittech.com');
    const docsDir = path.join(rootDir, 'docs');
    const entries = await fs.readdir(docsDir).catch(() => []);
    const docs = {};
    for (const f of entries.filter((x) => /\.mdx?$/i.test(x))) {
      docs[`docs/${f}`] = await fs.readFile(path.join(docsDir, f), 'utf8');
    }
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${apiBase}/api/workspace/state?org=${encodeURIComponent(org)}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ docs }),
    });
    const out = await res.json();
    console.log(JSON.stringify(out, null, 2));
    if (!res.ok) process.exitCode = 1;
    return;
  }

  if (command === 'import-postman') {
    await checkCliEntitlement('pro', 'Postman / Insomnia Importer');
    const filePath = path.resolve(targetArg || 'collection.json');
    const raw = await fs.readFile(filePath, 'utf8');
    const argv = process.argv.slice(3);
    const flag = (name, def = '') => {
      const idx = argv.indexOf(name);
      return idx >= 0 && argv[idx + 1] ? argv[idx + 1] : def;
    };
    const org = flag('--org', 'default');
    const apiBase = flag('--url', 'https://www.techwrittech.com');
    const res = await fetch(`${apiBase}/api/integrations/postman/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wsSlug: org, collection: raw, saveToWorkspace: argv.includes('--save') }),
    });
    const out = await res.json();
    console.log(JSON.stringify(out, null, 2));
    if (!res.ok) process.exitCode = 1;
    return;
  }

  console.error(`Unknown command: ${command}. Use: studio | scan | generate | verify | crawl | ci-check | lint | export | release | mcp | push | import-postman`);
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
