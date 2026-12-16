#!/usr/bin/env node
/**
 * DocKernel Multi-Marketplace Release Helper
 *
 * Syncs versions across `package.json` (npm) and `extensions/vscode-dockernel/package.json`
 * (VS Code Marketplace + Open VSX), runs `npm test`, packages the `.vsix`, and optionally
 * publishes to npm, VS Code Marketplace, Open VSX, and Cloudflare.
 *
 * Usage:
 *   node scripts/release.mjs <version|patch|minor|major> [--dry-run] [--publish] [--tag]
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ROOT_PKG_PATH = path.join(ROOT, 'package.json');
const EXT_DIR = path.join(ROOT, 'extensions', 'vscode-dockernel');
const EXT_PKG_PATH = path.join(EXT_DIR, 'package.json');

function bumpSemver(current, target) {
  if (/^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/.test(target)) {
    return target;
  }
  const [major, minor, patch] = current.split('-')[0].split('.').map(Number);
  if (target === 'major') return `${major + 1}.0.0`;
  if (target === 'minor') return `${major}.${minor + 1}.0`;
  if (target === 'patch') return `${major}.${minor}.${patch + 1}`;
  throw new Error(`Invalid version or bump type: "${target}". Use patch, minor, major, or X.Y.Z.`);
}

function run(cmd, cwd = ROOT, env = {}) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const doPublish = args.includes('--publish');
  const doTag = args.includes('--tag');
  const positional = args.filter((a) => !a.startsWith('--'));

  const rootPkg = JSON.parse(fs.readFileSync(ROOT_PKG_PATH, 'utf8'));
  const extPkg = JSON.parse(fs.readFileSync(EXT_PKG_PATH, 'utf8'));

  const requested = positional[0] || 'patch';
  const nextVersion = bumpSemver(rootPkg.version, requested);

  console.log(`DocKernel Release Plan:`);
  console.log(`  npm (dockernel):             ${rootPkg.version} -> ${nextVersion}`);
  console.log(`  VS Code / Open VSX (vsix):   ${extPkg.version} -> ${nextVersion}`);
  console.log(`  Mode:                        ${dryRun ? 'DRY RUN (no files modified)' : 'LIVE'}`);

  // 1. Always run test gate first
  run('npm test', ROOT);

  if (dryRun) {
    console.log('\n[dry-run] Test gate passed. Skipping file writes, VSIX packaging, and publishing.');
    return;
  }

  // 2. Sync version in both manifests
  rootPkg.version = nextVersion;
  extPkg.version = nextVersion;
  fs.writeFileSync(ROOT_PKG_PATH, JSON.stringify(rootPkg, null, 2) + '\n');
  fs.writeFileSync(EXT_PKG_PATH, JSON.stringify(extPkg, null, 2) + '\n');
  console.log(`\nUpdated package.json & extensions/vscode-dockernel/package.json to ${nextVersion}`);

  // 3. Package VSIX
  const vsixName = `dockernel-vscode-${nextVersion}.vsix`;
  run(`npx --yes @vscode/vsce package --out "${vsixName}"`, EXT_DIR);
  const vsixPath = path.join(EXT_DIR, vsixName);

  if (doPublish) {
    console.log('\nPublishing to configured registries...');
    run('npm publish --access public', ROOT);

    if (process.env.VSCE_PAT) {
      run(`npx --yes @vscode/vsce publish --packagePath "${vsixPath}"`, EXT_DIR);
    } else {
      console.log('Skipping VS Code Marketplace publish (set VSCE_PAT to enable).');
    }

    if (process.env.OVSX_PAT || process.env.OVSX_TOKEN) {
      const token = process.env.OVSX_PAT || process.env.OVSX_TOKEN;
      run(`npx --yes ovsx publish "${vsixPath}" -p "${token}"`, EXT_DIR);
    } else {
      console.log('Skipping Open VSX publish (set OVSX_TOKEN to enable).');
    }

    if (process.env.CLOUDFLARE_API_TOKEN) {
      run('npx --yes wrangler deploy --config cloudflare/wrangler.staging.jsonc', ROOT);
    } else {
      console.log('Skipping Cloudflare Worker deploy (set CLOUDFLARE_API_TOKEN to enable).');
    }
  }

  if (doTag) {
    run(`git add package.json extensions/vscode-dockernel/package.json`, ROOT);
    run(`git commit -m "chore(release): v${nextVersion}"`, ROOT);
    run(`git tag v${nextVersion}`, ROOT);
    run(`git push && git push origin v${nextVersion}`, ROOT);
  }

  console.log(`\nRelease preparation for v${nextVersion} complete!`);
  console.log(`VSIX artifact: ${vsixPath}`);
}

main();
