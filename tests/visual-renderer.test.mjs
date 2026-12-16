import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

import { renderDeterministic4kSvg } from '../src/engine/visual-renderer.mjs';
import { write4kDiagramToDisk } from '../src/engine/visual-disk.mjs';
import { crawlUiWalkthrough } from '../src/engine/ui-crawler.mjs';
import { auditEmbeddedAssets } from '../src/shared/editorial-rubric.mjs';
import { redactSensitiveData } from '../src/engine/redactor.mjs';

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
