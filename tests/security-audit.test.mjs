import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateHttpsBaseUrl, verifyPublicDnsResolution } from '../cloudflare/routes/tickets.mjs';
import { evaluateWorkspaceRbac, normalizeStrictWsSlug, getRoleCapabilities, requireRoleCapability } from '../cloudflare/routes/rbac.mjs';
import { sanitizeClientProfileForResponse } from '../cloudflare/routes/client-profile.mjs';
import {
  inspectProductUrlForPolicies,
  saveAdminMailboxSettings,
  getAdminMailboxSettings,
  sendOutreachEmail,
  listClientNotes,
  createClientNote,
} from '../cloudflare/routes/enquiries.mjs';
import { redactSensitiveData } from '../src/engine/redactor.mjs';
import { classifyThreadMessage, analyzeThreadContext, buildAutomationProposals } from '../src/engine/thread-intelligence.mjs';
import { insertThreadMessage, listThreadMessages, recordAutomationApply, appendAuditLedger, listAuditLedger } from '../src/engine/d1-ledger.mjs';
import worker from '../cloudflare/staging-worker.mjs';

test('SSRF validator rejects http, loopback, metadata, obfuscated IPs, IPv4-mapped IPv6, and credentials', async () => {
  const badUrls = [
    'http://example.com',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'https://127.0.0.1/admin',
    'https://169.254.169.254/latest/meta-data/',
    'https://metadata.google.internal/computeMetadata/v1/',
    'https://[::ffff:127.0.0.1]/',
    'https://0x7f000001/',
    'https://2130706433/',
    'https://0177.0.0.1/',
    'https://user:pass@example.com/',
  ];

  for (const bad of badUrls) {
    assert.equal(validateHttpsBaseUrl(bad).ok, false, `Expected validateHttpsBaseUrl to reject ${bad}`);
    const res = await inspectProductUrlForPolicies({ productUrl: bad });
    assert.equal(res.status, 400, `Expected inspectProductUrlForPolicies 400 for ${bad}`);
    const mb = await saveAdminMailboxSettings({
      wsSlug: 'default',
      body: { fromEmail: 'ops@techwrittech.com', enquiryWebhookUrl: bad },
      kvGetJson: async (_e, _k, fb) => fb,
      kvPutJson: async () => {},
    });
    assert.equal(mb.status, 400, `Expected saveAdminMailboxSettings 400 for ${bad}`);
  }
});

test('SSRF DNS rebinding and redirect checks block private IP resolution and unsafe 302 targets', async () => {
  const dnsRes = await verifyPublicDnsResolution('rebind.example.com', async () =>
    new Response(JSON.stringify({ Answer: [{ type: 1, data: '127.0.0.1' }] }), { status: 200 }),
  );
  assert.equal(dnsRes.ok, false);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('cloudflare-dns.com')) {
      return new Response(JSON.stringify({ Answer: [{ type: 1, data: '93.184.216.34' }] }), { status: 200 });
    }
    return new Response('', {
      status: 302,
      headers: { Location: 'http://127.0.0.1:8080/internal' },
    });
  };
  try {
    const redirected = await inspectProductUrlForPolicies({ productUrl: 'https://public-redirect.example.com' });
    assert.equal(redirected.status, 400);
    assert.equal(redirected.payload.error, 'REDIRECT_NOT_ALLOWED');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Tenant workspace slug normalization rejects traversal and malformed slugs across Worker', async () => {
  assert.equal(normalizeStrictWsSlug('techright-01').ok, true);
  assert.equal(normalizeStrictWsSlug('../etc/passwd').ok, false);
  assert.equal(normalizeStrictWsSlug('ws/nested').ok, false);
  assert.equal(normalizeStrictWsSlug('BAD_SLUG').ok, false);

  const badReq = new Request('https://techwrittech.com/api/workspace/product-guide?ws=../secret');
  const badRes = await worker.fetch(badReq, {});
  assert.equal(badRes.status, 400);
  const body = await badRes.json();
  assert.equal(body.code, 'INVALID_WORKSPACE_SLUG');
});

test('Fail-closed RBAC blocks Client and anonymous callers on mutating/admin routes', () => {
  const scaleState = {
    plan: 'scale',
    rbac: { roles: { 'client@corp.com': 'Client' } },
  };
  const protectedRoutes = [
    ['POST', '/api/workspace/client-profile'],
    ['PATCH', '/api/enquiries/ENQ-1'],
    ['POST', '/api/workspace/product-guide/sync'],
    ['POST', '/api/studio/generate-visual'],
    ['POST', '/api/studio/inspect-url'],
  ];

  for (const [method, pathname] of protectedRoutes) {
    const clientRes = evaluateWorkspaceRbac({
      method,
      pathname,
      request: { headers: new Headers({ 'x-dockernel-email': 'client@corp.com' }) },
      state: scaleState,
    });
    assert.equal(clientRes.allowed, false, `Expected Client blocked on ${method} ${pathname}`);
    assert.equal(clientRes.status, 403);

    const anonRes = evaluateWorkspaceRbac({
      method,
      pathname,
      request: { headers: new Headers() },
      state: scaleState,
    });
    assert.equal(anonRes.allowed, false, `Expected anonymous blocked on ${method} ${pathname}`);
    assert.equal(anonRes.status, 403);
  }
});

test('Secrets are masked in responses/redactor and outreach enforces daily rate limit', async () => {
  const sanitized = sanitizeClientProfileForResponse(
    { wsSlug: 'acme', productType: 'software' },
    { jiraApiToken: 'secret_jira_tok', linearApiKey: 'lin_api_secret', githubToken: 'ghp_secret123456' },
  );
  const serialized = JSON.stringify(sanitized);
  assert.equal(serialized.includes('secret_jira_tok'), false);
  assert.equal(serialized.includes('lin_api_secret'), false);
  assert.equal(serialized.includes('ghp_secret123456'), false);

  const store = new Map();
  const kvGetJson = async (_e, k, fb) => (store.has(k) ? store.get(k) : fb);
  const kvPutJson = async (_e, k, v) => { store.set(k, v); };
  await saveAdminMailboxSettings({
    wsSlug: 'acme',
    body: { fromEmail: 'ops@techwrittech.com', resendApiKey: 're_super_secret' },
    kvGetJson,
    kvPutJson,
  });
  const mb = await getAdminMailboxSettings({ wsSlug: 'acme', kvGetJson });
  assert.equal(mb.payload.mailbox.hasResendKey, true);
  assert.equal(JSON.stringify(mb.payload).includes('re_super_secret'), false);

  const { redacted } = redactSensitiveData('Bearer ghp_1234567890abcdef1234567890abcdef');
  assert.equal(redacted.includes('ghp_1234567890abcdef'), false);

  // Daily outreach rate limit (2/day cap)
  const r1 = await sendOutreachEmail({
    wsSlug: 'acme',
    body: { toEmail: 'a@b.com', subject: 'Hello\r\nBcc: evil@x.com', message: 'Hi' },
    kvGetJson,
    kvPutJson,
    env: { OUTREACH_DAILY_LIMIT: 1 },
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.payload.mail.subject.includes('\r'), false);
  assert.equal(r1.payload.mail.subject.includes('\n'), false);

  const r2 = await sendOutreachEmail({
    wsSlug: 'acme',
    body: { toEmail: 'c@d.com', subject: 'Second', message: 'Hi' },
    kvGetJson,
    kvPutJson,
    env: { OUTREACH_DAILY_LIMIT: 1 },
  });
  assert.equal(r2.status, 429);
  assert.equal(r2.payload.error, 'OUTREACH_DAILY_LIMIT_EXCEEDED');
});

test('Shared isomorphic modules match byte-for-byte between src/shared and public/shared', () => {
  const norm = (s) => String(s).replace(/\r\n/g, '\n');
  for (const file of ['editorial-rubric.mjs', 'block-doc-packs.mjs']) {
    const src = norm(fs.readFileSync(`src/shared/${file}`, 'utf8'));
    const pub = norm(fs.readFileSync(`public/shared/${file}`, 'utf8'));
    assert.equal(src, pub, `Expected src/shared/${file} and public/shared/${file} to match byte-for-byte`);
  }
});

test('Client notes API sanitizes HTML, redacts tokens, and allows Client RBAC', async () => {
  const store = new Map();
  const kvGetJson = async (_e, k, fb) => (store.has(k) ? store.get(k) : fb);
  const kvPutJson = async (_e, k, v) => { store.set(k, v); };

  const created = await createClientNote({
    wsSlug: 'techright',
    body: {
      guideSlug: '01-overview.mdx',
      sectionTitle: '<b>Auth</b>',
      noteText: '<script>alert(1)</script>Check token ghp_1234567890abcdef1234567890abcdef',
      authorRole: 'Client',
    },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(created.status, 201);
  assert.equal(created.payload.note.noteText.includes('<script>'), false);
  assert.equal(created.payload.note.noteText.includes('ghp_1234567890abcdef'), false);

  const listed = await listClientNotes({ wsSlug: 'techright', kvGetJson });
  assert.equal(listed.status, 200);
  assert.equal(listed.payload.notes.length, 1);

  const rbacClient = evaluateWorkspaceRbac({
    method: 'POST',
    pathname: '/api/workspace/client-notes',
    request: { headers: new Headers({ 'x-dockernel-email': 'client@corp.com' }) },
    state: { plan: 'scale', rbac: { roles: { 'client@corp.com': 'Client' } } },
  });
  assert.equal(rbacClient.allowed, true);
});

test('Role capability matrix & /api/workspace/role-capabilities enforce permissions and strict wsSlug', async () => {
  const adminCaps = getRoleCapabilities('Admin');
  assert.equal(adminCaps.role, 'Admin');
  assert.ok(adminCaps.capabilities.includes('roles.manage'));
  assert.ok(adminCaps.capabilities.includes('billing.manage'));

  const clientCaps = getRoleCapabilities('Client');
  assert.equal(clientCaps.role, 'Client');
  assert.equal(clientCaps.capabilities.includes('roles.manage'), false);
  assert.equal(clientCaps.capabilities.includes('client.notes.write'), true);

  assert.equal(requireRoleCapability('Client', 'billing.manage').status, 403);
  assert.equal(requireRoleCapability('Reviewer', 'secrets.manage').status, 403);
  assert.equal(requireRoleCapability('Technical Writer', 'guide.edit').ok, true);

  const badRes = await worker.fetch(new Request('https://techwrittech.com/api/workspace/role-capabilities?ws=../bad'), {});
  assert.equal(badRes.status, 400);

  const okRes = await worker.fetch(new Request('https://techwrittech.com/api/workspace/role-capabilities?ws=techright&role=Reviewer'), {});
  assert.equal(okRes.status, 200);
  const body = await okRes.json();
  assert.equal(body.role, 'Reviewer');
  assert.equal(body.studioPreset.id, 'qa');
});

test('Product Owner, Manager, and Client thread/automation capabilities + D1 & fallback ledger', async () => {
  const po = getRoleCapabilities('Product Owner');
  assert.equal(po.studioPreset.id, 'product-owner');
  assert.ok(po.capabilities.includes('automation.apply'));
  assert.ok(po.capabilities.includes('thread.write.internal'));

  const mgr = getRoleCapabilities('Manager');
  assert.equal(mgr.studioPreset.id, 'manager');
  assert.ok(mgr.capabilities.includes('billing.manage'));

  assert.equal(requireRoleCapability('Client', 'thread.read.internal').status, 403);
  assert.equal(requireRoleCapability('Client', 'automation.apply').status, 403);
  assert.equal(requireRoleCapability('Client', 'thread.write.shared').ok, true);

  // Thread intelligence & secret redaction
  const cls = classifyThreadMessage('Gap: missing /api/orders 429 docs with token ghp_1234567890abcdef1234567890abcdef');
  assert.equal(cls.intent, 'gap-analysis');
  assert.equal(cls.cleanText.includes('ghp_1234567890abcdef'), false);

  const analysis = analyzeThreadContext([
    { id: '1', body: 'Gap: missing 429 rate limit table in 02-api-reference.mdx', authorRole: 'Reviewer' },
    { id: '2', body: 'Product request: add webhook replay in Q3 roadmap', authorRole: 'Product Owner' },
  ]);
  assert.equal(analysis.openGaps.length, 1);
  assert.equal(analysis.productRequests.length, 1);

  const props = buildAutomationProposals(analysis);
  assert.ok(props.length >= 2);
  assert.equal(props[0].preservesUserContent, true);

  // D1 mock persistence
  const d1Rows = [];
  const mockDb = {
    prepare: (sql) => ({
      bind: (...args) => ({
        run: async () => {
          if (sql.includes('INSERT INTO workspace_threads')) {
            d1Rows.push({ id: args[0], ws_slug: args[1], scope: args[2], intent: args[3], author_name: args[4], author_role: args[5], guide_slug: args[6], section_ref: args[7], version_ref: args[8], asset_slug: args[9], body: args[10], created_at: args[11] });
          }
          return { success: true };
        },
        all: async () => ({ results: d1Rows }),
      }),
    }),
  };
  const d1Ins = await insertThreadMessage({
    message: { wsSlug: 'acme', scope: 'internal', intent: 'gap-analysis', body: 'Missing error table', authorRole: 'Product Owner' },
    env: { DB: mockDb },
  });
  assert.equal(d1Ins.storageBackend, 'd1');
  const d1List = await listThreadMessages({ wsSlug: 'acme', env: { DB: mockDb } });
  assert.equal(d1List.storageBackend, 'd1');
  assert.equal(d1List.messages.length, 1);

  // Memory/KV fallback + Worker RBAC enforcement
  const clientInt = await worker.fetch(new Request('https://techwrittech.com/api/workspace/threads?ws=acme&scope=internal', { headers: { 'x-dockernel-role': 'Client' } }), {});
  assert.equal(clientInt.status, 403);
  const clientAuto = await worker.fetch(new Request('https://techwrittech.com/api/workspace/threads/apply-automation', { method: 'POST', headers: { 'x-dockernel-role': 'Client', 'Content-Type': 'application/json' }, body: '{}' }), {});
  assert.equal(clientAuto.status, 403);

  await recordAutomationApply({ wsSlug: 'acme', proposalId: 'PROP-1', proposalType: 'scaffold-section', targetGuide: '02-api-reference.mdx', appliedByRole: 'Product Owner' });
  await appendAuditLedger({ wsSlug: 'acme', category: 'automation', actorRole: 'Product Owner', action: 'apply:scaffold-section' });
  const aud = await listAuditLedger({ wsSlug: 'acme' });
  assert.ok(aud.entries.length >= 1);
});
