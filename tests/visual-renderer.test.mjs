import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

import { renderDeterministic4kSvg } from '../src/engine/visual-renderer.mjs';
import {
  write4kDiagramToDisk,
  renderDiagramTo4k,
  renderAnnotated4kScreenshot,
  renderHardwareCadTo4k,
} from '../src/engine/visual-disk.mjs';
import { crawlUiWalkthrough } from '../src/engine/ui-crawler.mjs';
import { auditEmbeddedAssets, evaluateEditorialRubric } from '../src/shared/editorial-rubric.mjs';
import { redactSensitiveData } from '../src/engine/redactor.mjs';
import { evaluateWorkspaceRbac } from '../cloudflare/routes/rbac.mjs';

test('write4kDiagramToDisk writes 3840x2160 visual and hits SHA-256 cache on second run', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-4k-disk-'));
  try {
    const svg = renderDeterministic4kSvg({ title: 'Edge Architecture', productType: 'hybrid' });
    assert.match(svg, /viewBox="0 0 3840 2160"/);

    const first = await write4kDiagramToDisk({ rootDir: tmpDir, slug: 'edge-arch', svg });
    assert.equal(first.ok, true);
    assert.equal(first.resolution, '3840x2160');
    assert.equal(first.cached, false);
    const stat = await fs.stat(path.join(tmpDir, first.relPath));
    assert.ok(stat.size > 200);

    const second = await write4kDiagramToDisk({ rootDir: tmpDir, slug: 'edge-arch', svg });
    assert.equal(second.cached, true);

    const audit = auditEmbeddedAssets(`![Edge Architecture 4K](${first.relPath})`, { existingAssets: [first.relPath] });
    assert.equal(audit.passed, true);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('crawlUiWalkthrough hd4k mode captures 4K Retina screenshot into docs/assets/4k/', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-4k-crawl-'));
  const srv = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html><head><title>4K Console</title></head><body><h1>Device Status</h1><button id="ok">Verify</button></body></html>');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const res = await crawlUiWalkthrough({
      url: `http://127.0.0.1:${srv.address().port}/`,
      rootDir: tmpDir,
      slug: 'console-4k',
      hd4k: true,
    });
    assert.equal(res.ok, true);
    assert.equal(res.screenshotRel, 'docs/assets/4k/console-4k.png');
    const buf = await fs.readFile(path.join(tmpDir, res.screenshotRel));
    // PNG IHDR width/height at bytes 16..24 -> 3840 x 2160
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.equal(width, 3840);
    assert.equal(height, 2160);
  } finally {
    await new Promise((r) => srv.close(r));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('redactSensitiveData scrubs tokens from AI visual prompts', () => {
  const { redacted, redactionCount } = redactSensitiveData('Architecture for admin@corp.com using Bearer secret_tok_12345678');
  assert.ok(redactionCount >= 2);
  assert.doesNotMatch(redacted, /admin@corp\.com/);
  assert.doesNotMatch(redacted, /secret_tok_12345678/);
});

test('renderDiagramTo4k, renderAnnotated4kScreenshot offline fallback, RBAC, and 100/100 rubric score', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-4k-api-'));
  try {
    const diag = await renderDiagramTo4k('Client -> API -> Store', {
      rootDir: tmpDir,
      slug: 'api-flow',
      title: 'API Flow',
      altText: 'API Flow 4K architecture diagram',
    });
    assert.equal(diag.width, 3840);
    assert.equal(diag.height, 2160);
    assert.equal(diag.altText, 'API Flow 4K architecture diagram');

    const offlineShot = await renderAnnotated4kScreenshot({ rootDir: tmpDir, slug: 'offline-diag' });
    assert.equal(offlineShot.ok, true);
    assert.equal(offlineShot.width, 3840);

    const hwCad = await renderHardwareCadTo4k({ rootDir: tmpDir, slug: 'hw-cad' });
    assert.equal(hwCad.ok, true);
    assert.equal(hwCad.width, 3840);

    const scaleState = {
      plan: 'scale',
      enforceRbac: true,
      rbac: { roles: { 'client@acme.com': 'Client', 'writer@acme.com': 'Technical Writer' } },
    };
    const clientDeny = evaluateWorkspaceRbac({
      pathname: '/api/studio/generate-visual',
      method: 'POST',
      request: new Request('https://techwrittech.com/api/studio/generate-visual', {
        method: 'POST',
        headers: { 'x-dockernel-email': 'client@acme.com' },
      }),
      state: scaleState,
    });
    assert.equal(clientDeny.allowed, false);
    assert.equal(clientDeny.status, 403);

    const mdx = `---\ntitle: "Overview"\nguideId: "01-overview"\nversion: "v2.5.0"\nlastUpdated: "2026-12-16"\n---\n\n## Architecture Overview\n\nDocKernel routes source inputs cleanly.\n\n![${diag.altText}](assets/4k/api-flow.${diag.format})\n\n## System Requirements\n\nRun Node.js LTS.\n\n## Glossary\n\nDocKernel is a local-first engine.\n\n## Stakeholder RACI Matrix\n\nTech Lead owns delivery.\n`;
    const score = evaluateEditorialRubric('docs/01-overview.mdx', mdx, {
      existingAssets: [`assets/4k/api-flow.${diag.format}`],
    });
    assert.equal(score.assetAudit.passed, true);
    assert.equal(score.totalScore, 100);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
