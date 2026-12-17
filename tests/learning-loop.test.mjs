import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  mergeStyleRule,
  applyStyleMemory,
  recordZeroSearchQuery,
  buildFaqDraftFromGaps,
  updateScaffoldTelemetry,
  summarizeWatcherSignals,
} from '../src/shared/learning-loop.mjs';
import { buildBlockPackMdx, getBlockPlatforms } from '../src/shared/block-doc-packs.mjs';
import { evaluateWorkspaceRbac } from '../cloudflare/routes/rbac.mjs';
import { generateDocumentation } from '../src/engine/generator.mjs';
import { scanWorkspace } from '../src/engine/scanner.mjs';
import { pullPlatformContent } from '../cloudflare/routes/pull.mjs';
import { verifyDocClaims, detectCrossGuideContradictions, buildSurgicalDiffPreview } from '../src/engine/claim-verifier.mjs';
import { registerWorkspaceWebhook, dispatchSignedWebhook, syncGithubPrReview } from '../cloudflare/routes/webhooks.mjs';
import { buildOpenApi31Spec, buildJsonSchemaBundle, buildRetrievalChunksJsonl, buildFrameworkConfig } from '../src/engine/spec-exporter.mjs';
import { clusterTicketsToFaqDrafts } from '../src/engine/thread-intelligence.mjs';

test('Style memory merges rules, skips frontmatter/code fences, and applies inside buildBlockPackMdx', async () => {
  let rules = mergeStyleRule([], { before: 'client', after: 'workspace partner', blockType: 'software', source: 'edit' });
  rules = mergeStyleRule(rules, { before: 'client', after: 'workspace partner', blockType: 'software', source: 'edit' });
  assert.equal(rules.length, 1);
  assert.equal(rules[0].count, 2);

  const sample = '---\ntitle: "client guide"\n---\n\nThe client signs in.\n\n```js\nconst client = true;\n```\n';
  const styled = applyStyleMemory(sample, rules, { blockType: 'software' });
  assert.ok(styled.includes('title: "client guide"'));
  assert.ok(styled.includes('The workspace partner signs in.'));
  assert.ok(styled.includes('const client = true;'));

  const pack = buildBlockPackMdx({
    docBlock: 'software',
    packId: 'adr',
    mode: 'scratch',
    clientName: 'Acme',
    styleRules: [{ before: 'Acme', after: 'Acme Enterprise', blockType: 'software' }],
  });
  assert.ok(pack.mdx.includes('Acme Enterprise'));

  const srcBytes = (await fs.readFile(path.resolve('src/shared/learning-loop.mjs'), 'utf8')).replace(/\r\n/g, '\n');
  const pubBytes = (await fs.readFile(path.resolve('public/shared/learning-loop.mjs'), 'utf8')).replace(/\r\n/g, '\n');
  assert.equal(srcBytes, pubBytes);
});

test('Zero-result search loop aggregates queries and drafts FAQ MDX', () => {
  let gaps = recordZeroSearchQuery([], { query: 'webhook hmac retry', guideSlug: '02-api-reference.mdx', source: 'portal' });
  gaps = recordZeroSearchQuery(gaps, { query: 'webhook hmac retry', guideSlug: '02-api-reference.mdx', source: 'portal' });
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].count, 2);

  const faq = buildFaqDraftFromGaps(gaps, { clientName: 'Acme', docBlock: 'software' });
  assert.ok(faq.includes('Frequently Asked Questions (From Live Search Gaps)'));
  assert.ok(faq.includes('webhook hmac retry'));
  assert.ok(faq.includes('2 time(s)'));
});

test('Scaffold telemetry tracks retentionPct and avgEditRatio', () => {
  let tel = updateScaffoldTelemetry({}, { guideSlug: '01-overview.mdx', sectionTitle: 'Architecture', keptAsIs: true });
  tel = updateScaffoldTelemetry(tel, { guideSlug: '01-overview.mdx', sectionTitle: 'Architecture', keptAsIs: false, editRatio: 0.5 });
  const entry = tel['01-overview.mdx::Architecture'];
  assert.equal(entry.totalUses, 2);
  assert.equal(entry.keptAsIsCount, 1);
  assert.equal(entry.retentionPct, 50);
  assert.equal(entry.avgEditRatio, 0.25);
});

test('Watcher signal summarizer detects content drift and RBAC gates learning routes', () => {
  const s1 = summarizeWatcherSignals('<html><title>Pricing v1</title><body><p>Starter $39</p></body></html>', 'https://example.com/pricing');
  const s2 = summarizeWatcherSignals('<html><title>Pricing v2</title><body><p>Starter $49</p></body></html>', 'https://example.com/pricing');
  assert.notEqual(s1.fingerprint, s2.fingerprint);
  assert.equal(s1.title, 'Pricing v1');

  const scaleState = { plan: 'scale', rbac: { roles: { 'client@acme.com': 'Client' } } };
  const clientZero = evaluateWorkspaceRbac({
    pathname: '/api/workspace/learning/zero-search',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/workspace/learning/zero-search', {
      method: 'POST',
      headers: { 'x-dockernel-email': 'client@acme.com' },
    }),
    state: scaleState,
  });
  assert.equal(clientZero.allowed, true);

  const clientStyle = evaluateWorkspaceRbac({
    pathname: '/api/workspace/learning/style-memory',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/workspace/learning/style-memory', {
      method: 'POST',
      headers: { 'x-dockernel-email': 'client@acme.com' },
    }),
    state: scaleState,
  });
  assert.equal(clientStyle.allowed, false);
  assert.equal(clientStyle.status, 403);
});

test('generateDocumentation respects selectedGuides and includeImages: false', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dockernel-noimg-'));
  try {
    await fs.writeFile(path.join(tmpDir, 'index.js'), "app.get('/api/ping', (req, res) => res.json({ ok: true }));\n", 'utf8');
    const scan = await scanWorkspace(tmpDir);
    const res = await generateDocumentation(scan, {
      preset: 'saas-api',
      selectedGuides: ['overview', 'api-reference'],
      includeImages: true,
      imageGuides: { overview: true, 'api-reference': false },
    });
    assert.equal(res.generatedFiles.length, 2);
    const ovTxt = await fs.readFile(path.join(tmpDir, 'docs', '01-overview.mdx'), 'utf8');
    const apiTxt = await fs.readFile(path.join(tmpDir, 'docs', '02-api-reference.mdx'), 'utf8');
    assert.equal(ovTxt.includes('```mermaid'), true);
    assert.equal(apiTxt.includes('```mermaid'), false);
    assert.equal(apiTxt.includes('DOCKERNEL_ASSET'), false);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('pullPlatformContent pulls GitHub/Figma and enforces SSRF + RBAC without leaking tokens', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('api.github.com/repos/acme/app/contents')) {
      return new Response(JSON.stringify([{ name: 'package.json' }, { name: 'README.md' }]), { status: 200 });
    }
    if (u.includes('api.github.com/repos/acme/app/readme')) {
      return new Response('# Acme App\nFast API.', { status: 200 });
    }
    if (u.includes('api.figma.com/v1/files/')) {
      return new Response(JSON.stringify({ name: 'Acme UI', document: { children: [{ name: 'Home', children: [{ name: 'Hero', type: 'FRAME' }] }] } }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  try {
    const gh = await pullPlatformContent({ provider: 'github', body: { githubRepo: 'acme/app', token: 'ghp_secret_123' } });
    assert.equal(gh.status, 200);
    assert.ok(gh.payload.extractedContent.includes('package.json'));
    assert.equal(JSON.stringify(gh.payload).includes('ghp_secret_123'), false);

    const fg = await pullPlatformContent({ provider: 'figma', body: { figmaFileKey: 'AbCdEf1234', token: 'figd_secret_456' } });
    assert.equal(fg.status, 200);
    assert.ok(fg.payload.extractedContent.includes('Hero'));
    assert.equal(JSON.stringify(fg.payload).includes('figd_secret_456'), false);

    const badConf = await pullPlatformContent({ provider: 'confluence', body: { baseUrl: 'http://127.0.0.1', pageId: '123', token: 'tok' } });
    assert.equal(badConf.status, 400);

    const scaleState = { plan: 'scale', rbac: { roles: { 'client@acme.com': 'Client' } } };
    const rbacRes = evaluateWorkspaceRbac({
      pathname: '/api/integrations/pull',
      method: 'POST',
      request: new Request('https://techwrittech.com/api/integrations/pull', {
        method: 'POST',
        headers: { 'x-dockernel-email': 'client@acme.com' },
      }),
      state: scaleState,
    });
    assert.equal(rbacRes.allowed, false);
    assert.equal(rbacRes.status, 403);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Phase 2: verifyDocClaims, detectCrossGuideContradictions, and buildSurgicalDiffPreview', () => {
  const docs = {
    'docs/02-api-reference.mdx': 'Call `/api/live` and `/api/stale` using `PORT` and `MISSING_KEY`. Enforce 60 requests per minute.',
    'docs/06-privacy-data-policy.mdx': 'Retain logs for 30 days. Rate limit is 120 requests per minute.',
    'docs/07-security-auth-compliance.mdx': 'Retain logs for 90 days.',
  };
  const claims = verifyDocClaims(docs, { routes: [{ method: 'GET', path: '/api/live' }], envVars: ['PORT'] });
  assert.equal(claims.ok, false);
  assert.ok(claims.findings.some((f) => f.code === 'DRIFT_UNMATCHED_ROUTE' && f.claim === '/api/stale'));
  assert.ok(claims.findings.some((f) => f.code === 'DRIFT_MISSING_ENV' && f.claim === 'MISSING_KEY'));

  const contra = detectCrossGuideContradictions(docs);
  assert.equal(contra.ok, false);
  assert.ok(contra.contradictions.some((c) => c.code === 'CONTRADICTION_RATE_LIMIT'));
  assert.ok(contra.contradictions.some((c) => c.code === 'CONTRADICTION_RETENTION_DAYS'));

  const diff = buildSurgicalDiffPreview(
    '## Overview\nOld\n<!-- USER_CONTENT_START -->\nKeep\n<!-- USER_CONTENT_END -->',
    '## Overview\nNew\n<!-- USER_CONTENT_START -->\nKeep\n<!-- USER_CONTENT_END -->\n\n## Added\nNew section'
  );
  assert.equal(diff.changedCount, 2);
  assert.equal(diff.sections[0].userContentLocked, true);
  assert.equal(diff.sections[1].status, 'added');
});

test('Phase 3: Signed HMAC-SHA256 webhooks & GitHub PR comment sync', async () => {
  const store = new Map();
  const kvGetJson = async (_env, k, fb = null) => (store.has(k) ? JSON.parse(store.get(k)) : fb);
  const kvPutJson = async (_env, k, v) => { store.set(k, JSON.stringify(v)); };

  const badHook = await registerWorkspaceWebhook({ wsSlug: 'acme', url: 'http://127.0.0.1/hook', kvGetJson, kvPutJson });
  assert.equal(badHook.status, 400);

  const okHook = await registerWorkspaceWebhook({ wsSlug: 'acme', url: 'https://hooks.example.com/dk', secret: 'whsec_test', kvGetJson, kvPutJson });
  assert.equal(okHook.status, 200);
  assert.equal('secret' in okHook.payload.webhook, false);

  const origFetch = globalThis.fetch;
  let sigHeader = '';
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('hooks.example.com')) {
      sigHeader = init?.headers?.['X-DocKernel-Signature'] || '';
      return new Response('ok', { status: 200 });
    }
    if (String(url).includes('api.github.com/repos/acme/app/issues/12/comments')) {
      return new Response(JSON.stringify({ id: 99, html_url: 'https://github.com/acme/app/pull/12#issuecomment-99' }), { status: 201 });
    }
    return new Response('{}', { status: 404 });
  };
  try {
    const disp = await dispatchSignedWebhook({ wsSlug: 'acme', eventType: 'doc.published', payload: { version: 'v2.5.0' }, kvGetJson, kvPutJson });
    assert.equal(disp.dispatched, 1);
    assert.ok(sigHeader.startsWith('sha256='));

    const pr = await syncGithubPrReview({ repo: 'acme/app', prNumber: 12, token: 'ghp_tok', summaryMarkdown: '100/100 Passed' });
    assert.equal(pr.status, 200);
    assert.equal(pr.payload.commentId, 99);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Phase 4: OpenAPI 3.1, JSON Schema, retrieval-chunks.jsonl, framework configs, and ticket clustering', () => {
  const scan = { projectName: 'AcmeAPI', routes: [{ method: 'GET', path: '/api/users/:id' }], tables: ['users', 'invoices'] };
  const oas = buildOpenApi31Spec(scan);
  assert.equal(oas.openapi, '3.1.0');
  assert.ok(oas.paths['/api/users/{id}']?.get);

  const js = buildJsonSchemaBundle(scan);
  assert.ok(js.$defs.users && js.$defs.invoices);

  const docs = { 'docs/01-overview.mdx': '## Overview\nHello\n## Limits\n60 rpm' };
  const jsonl = buildRetrievalChunksJsonl(docs);
  assert.equal(jsonl.split('\n').length, 2);

  assert.equal(buildFrameworkConfig(docs, { target: 'mintlify' }).fileName, 'mint.json');
  assert.equal(buildFrameworkConfig(docs, { target: 'mkdocs' }).fileName, 'mkdocs.yml');
  assert.equal(buildFrameworkConfig(docs, { target: 'docusaurus' }).fileName, 'docusaurus-sidebars.json');

  const clustered = clusterTicketsToFaqDrafts([
    { subject: 'Webhook signature mismatch' },
    { comment: 'Webhook retry timeout' },
    { subject: 'Invoice GST number missing' },
  ]);
  assert.equal(clustered.clusterCount, 2);
});

test('getBlockPlatforms returns block-specific platforms and recommendedGuides across all 4 blocks', () => {
  const sw = getBlockPlatforms('software');
  const hw = getBlockPlatforms('hardware');
  const cat = getBlockPlatforms('catalog-policies');
  const cus = getBlockPlatforms('custom');
  assert.ok(sw.some((p) => p.id === 'github' && p.recommendedGuides.includes('api-reference')));
  assert.ok(hw.some((p) => p.id === 'upload-cad' && p.recommendedGuides.includes('hardware-safety')));
  assert.ok(cat.some((p) => p.id === 'url-scan' && p.recommendedGuides.includes('privacy')));
  assert.ok(cus.some((p) => p.id === 'faq-cluster' && p.recommendedGuides.includes('troubleshooting')));
});
