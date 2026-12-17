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
    if (u.includes('gitlab.com/api/v4/projects/')) {
      if (u.includes('/repository/tree')) {
        return new Response(JSON.stringify([{ name: 'src' }, { name: 'gitlab-ci.yml' }]), { status: 200 });
      }
      return new Response('# GitLab Service', { status: 200 });
    }
    if (u.includes('api.bitbucket.org/2.0/repositories/')) {
      if (u.endsWith('/src')) {
        return new Response(JSON.stringify({ values: [{ path: 'bitbucket-pipelines.yml' }, { path: 'app.ts' }] }), { status: 200 });
      }
      return new Response('# Bitbucket Service', { status: 200 });
    }
    if (u.includes('api.getpostman.com/collections/')) {
      return new Response(JSON.stringify({
        collection: {
          info: { name: 'Payments API' },
          item: [{ name: 'Create Charge', request: { method: 'POST', url: { raw: 'https://api.acme.com/v1/charges' } } }],
        },
      }), { status: 200 });
    }
    if (u.includes('cad.onshape.com/api/v6/documents/')) {
      if (u.includes('/elements')) {
        return new Response(JSON.stringify([{ id: 'el1', name: 'Chassis Part', elementType: 'PARTSTUDIO' }]), { status: 200 });
      }
      return new Response(JSON.stringify({ name: 'Rover Frame', defaultWorkspace: { id: 'ws1' } }), { status: 200 });
    }
    if (u.includes('api.nexar.com/graphql')) {
      return new Response(JSON.stringify({ data: { desProjectById: { id: 'proj1', name: 'Motor Controller PCB', description: '4-layer BLDC driver' } } }), { status: 200 });
    }
    if (u.includes('cloudflare-dns.com/dns-query')) {
      return new Response(JSON.stringify({ Answer: [{ type: 1, data: '104.18.10.10' }] }), { status: 200 });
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

    const gl = await pullPlatformContent({ provider: 'gitlab', body: { gitlabProject: 'acme/core-api', token: 'glpat_secret_1' } });
    assert.equal(gl.status, 200);
    assert.ok(gl.payload.extractedContent.includes('gitlab-ci.yml'));
    assert.equal(JSON.stringify(gl.payload).includes('glpat_secret_1'), false);

    const bb = await pullPlatformContent({ provider: 'bitbucket', body: { bitbucketRepo: 'acme/billing', token: 'bb_secret_2' } });
    assert.equal(bb.status, 200);
    assert.ok(bb.payload.extractedContent.includes('bitbucket-pipelines.yml'));
    assert.equal(JSON.stringify(bb.payload).includes('bb_secret_2'), false);

    const pm = await pullPlatformContent({ provider: 'postman', body: { collectionId: 'col_12345', token: 'PMAK-secret-3' } });
    assert.equal(pm.status, 200);
    assert.ok(pm.payload.extractedContent.includes('POST https://api.acme.com/v1/charges'));
    assert.equal(pm.payload.scanSignals.routes.length, 1);
    assert.equal(JSON.stringify(pm.payload).includes('PMAK-secret-3'), false);

    const osRes = await pullPlatformContent({ provider: 'onshape', body: { documentId: 'doc_123456', token: 'on_secret_4' } });
    assert.equal(osRes.status, 200);
    assert.ok(osRes.payload.extractedContent.includes('Chassis Part'));
    assert.equal(JSON.stringify(osRes.payload).includes('on_secret_4'), false);

    const alt = await pullPlatformContent({ provider: 'altium', body: { projectId: 'proj1', token: 'alt_secret_5' } });
    assert.equal(alt.status, 200);
    assert.ok(alt.payload.extractedContent.includes('Motor Controller PCB'));
    assert.equal(JSON.stringify(alt.payload).includes('alt_secret_5'), false);

    const badConf = await pullPlatformContent({ provider: 'confluence', body: { baseUrl: 'http://127.0.0.1', pageId: '123', token: 'tok' } });
    assert.equal(badConf.status, 400);
    const badGl = await pullPlatformContent({ provider: 'gitlab', body: { gitlabProject: 'acme/app', baseUrl: 'http://127.0.0.1', token: 'tok' } });
    assert.equal(badGl.status, 400);
    const badAlt = await pullPlatformContent({ provider: 'altium', body: { projectId: 'proj1', baseUrl: 'https://169.254.169.254', token: 'tok' } });
    assert.equal(badAlt.status, 400);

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

test('translateGuideContent localizes headings while preserving USER_CONTENT and fenced code', async () => {
  const { translateGuideContent } = await import('../cloudflare/routes/translate.mjs');
  const src = [
    '# Guide',
    '## Architecture Overview',
    '<!-- USER_CONTENT_START -->',
    'Keep Architecture Overview untouched here.',
    '<!-- USER_CONTENT_END -->',
    '```js',
    'const s = "Table of Contents";',
    '```',
  ].join('\n');
  const res = await translateGuideContent({ content: src, targetLang: 'es' });
  assert.equal(res.status, 200);
  assert.match(res.payload.translatedMdx, /## Resumen de Arquitectura/);
  assert.match(res.payload.translatedMdx, /Keep Architecture Overview untouched here\./);
  assert.match(res.payload.translatedMdx, /const s = "Table of Contents";/);
});

test('GitHub Output Dispatch fetches existing SHA, creates PR branch, pushes multi-file bundle, and opens Pull Request', async () => {
  const { saveWorkspaceOutputTargets, dispatchWorkspaceOutputs } = await import('../cloudflare/routes/output-integrations.mjs');
  const store = new Map();
  const kvGetJson = async (_env, k, fb = null) => (store.has(k) ? JSON.parse(store.get(k)) : fb);
  const kvPutJson = async (_env, k, v) => { store.set(k, JSON.stringify(v)); };

  await saveWorkspaceOutputTargets({
    wsSlug: 'acme-pr',
    body: {
      enabledFormats: ['mdx', 'llms-txt'],
      targets: { github: { enabled: true, destination: 'acme/docs-repo', token: 'ghp_secret_pr', branch: 'main', pathPrefix: 'docs' } },
    },
    kvGetJson,
    kvPutJson,
  });

  const origFetch = globalThis.fetch;
  let sawExistingSha = false;
  let createdBranchName = '';
  let pushedCount = 0;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const m = (init?.method || 'GET').toUpperCase();
    if (u.includes('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base_commit_sha_001' } }), { status: 200 });
    }
    if (u.includes('/git/refs') && m === 'POST') {
      const b = JSON.parse(init.body);
      createdBranchName = b.ref;
      return new Response(JSON.stringify({ ref: b.ref }), { status: 201 });
    }
    if (u.includes('/contents/') && m === 'GET') {
      return new Response(JSON.stringify({ sha: 'existing_sha_123' }), { status: 200 });
    }
    if (u.includes('/contents/') && m === 'PUT') {
      const b = JSON.parse(init.body);
      if (b.sha === 'existing_sha_123') sawExistingSha = true;
      pushedCount += 1;
      return new Response(JSON.stringify({ content: { path: u } }), { status: 200 });
    }
    if (u.includes('/pulls') && m === 'POST') {
      return new Response(JSON.stringify({ number: 42, html_url: 'https://github.com/acme/docs-repo/pull/42' }), { status: 201 });
    }
    return new Response('{}', { status: 404 });
  };
  try {
    const disp = await dispatchWorkspaceOutputs({
      wsSlug: 'acme-pr',
      body: {
        bundle: {
          files: {
            '01-overview.mdx': '# Overview\nUpdated',
            'llms.txt': '# llms.txt\nIndex',
          },
        },
      },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(disp.status, 200);
    const gh = disp.payload.results.find((r) => r.targetId === 'github');
    assert.equal(gh.status, 'pr_opened');
    assert.equal(gh.prNumber, 42);
    assert.equal(gh.prUrl, 'https://github.com/acme/docs-repo/pull/42');
    assert.ok(createdBranchName.startsWith('refs/heads/dockernel/docs-sync-'));
    assert.equal(sawExistingSha, true);
    assert.equal(pushedCount, 2);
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

test('translateGuideContent localizes headings while preserving USER_CONTENT and fenced code', async () => {
  const { translateGuideContent } = await import('../cloudflare/routes/translate.mjs');
  const src = [
    '# Guide',
    '## Architecture Overview',
    '<!-- USER_CONTENT_START -->',
    'Keep Architecture Overview untouched here.',
    '<!-- USER_CONTENT_END -->',
    '```js',
    'const s = "Table of Contents";',
    '```',
  ].join('\n');
  const res = await translateGuideContent({ content: src, targetLang: 'es' });
  assert.equal(res.status, 200);
  assert.match(res.payload.translatedMdx, /## Resumen de Arquitectura/);
  assert.match(res.payload.translatedMdx, /Keep Architecture Overview untouched here\./);
  assert.match(res.payload.translatedMdx, /const s = "Table of Contents";/);
});

test('GitHub Output Dispatch fetches existing SHA, creates PR branch, pushes multi-file bundle, and opens Pull Request', async () => {
  const { saveWorkspaceOutputTargets, dispatchWorkspaceOutputs } = await import('../cloudflare/routes/output-integrations.mjs');
  const store = new Map();
  const kvGetJson = async (_env, k, fb = null) => (store.has(k) ? JSON.parse(store.get(k)) : fb);
  const kvPutJson = async (_env, k, v) => { store.set(k, JSON.stringify(v)); };

  await saveWorkspaceOutputTargets({
    wsSlug: 'acme-pr',
    body: {
      enabledFormats: ['mdx', 'llms-txt'],
      targets: { github: { enabled: true, destination: 'acme/docs-repo', token: 'ghp_secret_pr', branch: 'main', pathPrefix: 'docs' } },
    },
    kvGetJson,
    kvPutJson,
  });

  const origFetch = globalThis.fetch;
  let sawExistingSha = false;
  let createdBranchName = '';
  let pushedCount = 0;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const m = (init?.method || 'GET').toUpperCase();
    if (u.includes('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base_commit_sha_001' } }), { status: 200 });
    }
    if (u.includes('/git/refs') && m === 'POST') {
      const b = JSON.parse(init.body);
      createdBranchName = b.ref;
      return new Response(JSON.stringify({ ref: b.ref }), { status: 201 });
    }
    if (u.includes('/contents/') && m === 'GET') {
      return new Response(JSON.stringify({ sha: 'existing_sha_123' }), { status: 200 });
    }
    if (u.includes('/contents/') && m === 'PUT') {
      const b = JSON.parse(init.body);
      if (b.sha === 'existing_sha_123') sawExistingSha = true;
      pushedCount += 1;
      return new Response(JSON.stringify({ content: { path: u } }), { status: 200 });
    }
    if (u.includes('/pulls') && m === 'POST') {
      return new Response(JSON.stringify({ number: 42, html_url: 'https://github.com/acme/docs-repo/pull/42' }), { status: 201 });
    }
    return new Response('{}', { status: 404 });
  };
  try {
    const disp = await dispatchWorkspaceOutputs({
      wsSlug: 'acme-pr',
      body: {
        bundle: {
          files: {
            '01-overview.mdx': '# Overview\nUpdated',
            'llms.txt': '# llms.txt\nIndex',
          },
        },
      },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(disp.status, 200);
    const gh = disp.payload.results.find((r) => r.targetId === 'github');
    assert.equal(gh.status, 'pr_opened');
    assert.equal(gh.prNumber, 42);
    assert.equal(gh.prUrl, 'https://github.com/acme/docs-repo/pull/42');
    assert.ok(createdBranchName.startsWith('refs/heads/dockernel/docs-sync-'));
    assert.equal(sawExistingSha, true);
    assert.equal(pushedCount, 2);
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

test('Output Destination Matrix saves, masks secrets, blocks SSRF, enforces RBAC, and dispatches all formats', async () => {
  const {
    OUTPUT_FORMAT_CATALOG,
    saveWorkspaceOutputTargets,
    getWorkspaceOutputTargets,
    dispatchWorkspaceOutputs,
  } = await import('../cloudflare/routes/output-integrations.mjs');
  assert.equal(OUTPUT_FORMAT_CATALOG.length, 14);

  const memKv = new Map();
  const kvGetJson = async (_e, k, d = null) => (memKv.has(k) ? memKv.get(k) : d);
  const kvPutJson = async (_e, k, v) => { memKv.set(k, v); };

  const origFetch = globalThis.fetch;
  let capturedSig = '';
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('cloudflare-dns.com/dns-query')) {
      return new Response(JSON.stringify({ Answer: [{ type: 1, data: '104.18.10.10' }] }), { status: 200 });
    }
    if (u.includes('db.acme.example/ingest')) {
      capturedSig = init?.headers?.['X-DocKernel-Signature'] || '';
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (u.includes('api.github.com/repos/acme/docs-repo/contents')) {
      return new Response(JSON.stringify({ content: { path: 'docs/01-overview.mdx' } }), { status: 201 });
    }
    return new Response('{}', { status: 404 });
  };

  try {
    // Reject SSRF custom domain & database webhook
    const badDom = await saveWorkspaceOutputTargets({
      wsSlug: 'acme',
      body: { customDomainUrl: 'http://127.0.0.1:8080' },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(badDom.status, 400);

    // Save valid matrix with GitHub, Custom Domain, and Database Webhook
    const saved = await saveWorkspaceOutputTargets({
      wsSlug: 'acme',
      body: {
        enabledFormats: ['pdf', 'docx', 'llms-txt', 'openapi', 'retrieval-chunks'],
        customDomainUrl: 'https://docs.acme.example',
        targets: {
          github: { enabled: true, destination: 'acme/docs-repo', token: 'ghp_secret_out_99' },
          'custom-domain': { enabled: true, destination: 'https://docs.acme.example' },
          'database-webhook': { enabled: true, destination: 'https://db.acme.example/ingest', token: 'whsec_db_123' },
        },
      },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(saved.status, 200);
    assert.equal(JSON.stringify(saved.payload).includes('ghp_secret_out_99'), false);
    assert.equal(JSON.stringify(saved.payload).includes('whsec_db_123'), false);

    // Client view exposes enabledFormats & customDomainUrl only (never internal targets/tokens)
    const clientRes = await getWorkspaceOutputTargets({ wsSlug: 'acme', kvGetJson, clientView: true });
    assert.equal(clientRes.status, 200);
    assert.equal(clientRes.payload.customDomainUrl, 'https://docs.acme.example');
    assert.equal(clientRes.payload.targets, undefined);

    // Dispatch outputs
    const disp = await dispatchWorkspaceOutputs({
      wsSlug: 'acme',
      body: { bundle: { files: ['01-overview.mdx'] } },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(disp.status, 200);
    assert.ok(disp.payload.results.some((r) => r.targetId === 'client-portal' && r.status === 'synced'));
    assert.ok(disp.payload.results.some((r) => r.targetId === 'github' && r.status === 'pushed_to_github'));
    assert.ok(disp.payload.results.some((r) => r.targetId === 'custom-domain' && r.status === 'bound'));
    assert.ok(disp.payload.results.some((r) => r.targetId === 'database-webhook' && r.status === 'delivered'));
    assert.ok(capturedSig.startsWith('sha256='));

    // RBAC blocks Client from mutating output-targets while allowing GET
    const clientPost = evaluateWorkspaceRbac({
      pathname: '/api/workspace/output-targets',
      method: 'POST',
      request: new Request('https://techwrittech.com/api/workspace/output-targets', {
        method: 'POST',
        headers: { 'x-dockernel-role': 'Client', 'x-dockernel-user': 'client@acme.com' },
      }),
      state: { plan: 'scale', tier: 'scale' },
      members: [{ email: 'client@acme.com', role: 'Client' }],
    });
    assert.equal(clientPost.allowed, false);
    assert.equal(clientPost.status, 403);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('translateGuideContent localizes headings while preserving USER_CONTENT and fenced code', async () => {
  const { translateGuideContent } = await import('../cloudflare/routes/translate.mjs');
  const src = [
    '# Guide',
    '## Architecture Overview',
    '<!-- USER_CONTENT_START -->',
    'Keep Architecture Overview untouched here.',
    '<!-- USER_CONTENT_END -->',
    '```js',
    'const s = "Table of Contents";',
    '```',
  ].join('\n');
  const res = await translateGuideContent({ content: src, targetLang: 'es' });
  assert.equal(res.status, 200);
  assert.match(res.payload.translatedMdx, /## Resumen de Arquitectura/);
  assert.match(res.payload.translatedMdx, /Keep Architecture Overview untouched here\./);
  assert.match(res.payload.translatedMdx, /const s = "Table of Contents";/);
});

test('GitHub Output Dispatch fetches existing SHA, creates PR branch, pushes multi-file bundle, and opens Pull Request', async () => {
  const { saveWorkspaceOutputTargets, dispatchWorkspaceOutputs } = await import('../cloudflare/routes/output-integrations.mjs');
  const store = new Map();
  const kvGetJson = async (_env, k, fb = null) => (store.has(k) ? JSON.parse(store.get(k)) : fb);
  const kvPutJson = async (_env, k, v) => { store.set(k, JSON.stringify(v)); };

  await saveWorkspaceOutputTargets({
    wsSlug: 'acme-pr',
    body: {
      enabledFormats: ['mdx', 'llms-txt'],
      targets: { github: { enabled: true, destination: 'acme/docs-repo', token: 'ghp_secret_pr', branch: 'main', pathPrefix: 'docs' } },
    },
    kvGetJson,
    kvPutJson,
  });

  const origFetch = globalThis.fetch;
  let sawExistingSha = false;
  let createdBranchName = '';
  let pushedCount = 0;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const m = (init?.method || 'GET').toUpperCase();
    if (u.includes('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base_commit_sha_001' } }), { status: 200 });
    }
    if (u.includes('/git/refs') && m === 'POST') {
      const b = JSON.parse(init.body);
      createdBranchName = b.ref;
      return new Response(JSON.stringify({ ref: b.ref }), { status: 201 });
    }
    if (u.includes('/contents/') && m === 'GET') {
      return new Response(JSON.stringify({ sha: 'existing_sha_123' }), { status: 200 });
    }
    if (u.includes('/contents/') && m === 'PUT') {
      const b = JSON.parse(init.body);
      if (b.sha === 'existing_sha_123') sawExistingSha = true;
      pushedCount += 1;
      return new Response(JSON.stringify({ content: { path: u } }), { status: 200 });
    }
    if (u.includes('/pulls') && m === 'POST') {
      return new Response(JSON.stringify({ number: 42, html_url: 'https://github.com/acme/docs-repo/pull/42' }), { status: 201 });
    }
    return new Response('{}', { status: 404 });
  };
  try {
    const disp = await dispatchWorkspaceOutputs({
      wsSlug: 'acme-pr',
      body: {
        bundle: {
          files: {
            '01-overview.mdx': '# Overview\nUpdated',
            'llms.txt': '# llms.txt\nIndex',
          },
        },
      },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(disp.status, 200);
    const gh = disp.payload.results.find((r) => r.targetId === 'github');
    assert.equal(gh.status, 'pr_opened');
    assert.equal(gh.prNumber, 42);
    assert.equal(gh.prUrl, 'https://github.com/acme/docs-repo/pull/42');
    assert.ok(createdBranchName.startsWith('refs/heads/dockernel/docs-sync-'));
    assert.equal(sawExistingSha, true);
    assert.equal(pushedCount, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});
