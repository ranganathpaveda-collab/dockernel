import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEnquiry,
  listEnquiries,
  updateEnquiryMeta,
  replyToEnquiry,
  scheduleEnquiryFollowUp,
  saveAdminMailboxSettings,
  getAdminMailboxSettings,
  sendOutreachEmail,
  listOutreachMessages,
  suppressOutreachRecipient,
  inspectProductUrlForPolicies,
} from '../cloudflare/routes/enquiries.mjs';
import { evaluateWorkspaceRbac } from '../cloudflare/routes/rbac.mjs';
import { BLOCK_DOC_PACKS, buildBlockPackMdx } from '../src/shared/block-doc-packs.mjs';
import { evaluateEditorialRubric } from '../src/shared/editorial-rubric.mjs';

function makeMockKv() {
  const store = new Map();
  return {
    kvGetJson: async (_env, key, fallback) => (store.has(key) ? store.get(key) : fallback),
    kvPutJson: async (_env, key, val) => { store.set(key, val); },
  };
}

test('Enquiry intake validates required fields and email format', async () => {
  const { kvGetJson, kvPutJson } = makeMockKv();

  const missing = await createEnquiry({ body: { name: 'Priya' }, kvGetJson, kvPutJson });
  assert.equal(missing.status, 400);
  assert.equal(missing.payload.code, 'MISSING_FIELDS');

  const badEmail = await createEnquiry({
    body: { name: 'Priya', email: 'not-an-email', subject: 'API Docs', message: 'Need help' },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(badEmail.status, 400);
  assert.equal(badEmail.payload.code, 'INVALID_EMAIL');

  const created = await createEnquiry({
    body: {
      name: 'Priya',
      email: 'priya@acme.com',
      organization: 'Acme Corp',
      productType: 'hybrid',
      subject: 'IoT Gateway Docs',
      message: 'Please share calibration SOP details.',
      wsSlug: 'acme-iot',
    },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(created.status, 201);
  assert.equal(created.payload.ok, true);
  assert.equal(created.payload.status, 'new');
  assert.match(created.payload.enquiryId, /^ENQ-/);
});

test('Enquiry reply, follow-up scheduling, and list filtering work end-to-end', async () => {
  const { kvGetJson, kvPutJson } = makeMockKv();
  const created = await createEnquiry({
    body: {
      name: 'Arjun',
      email: 'arjun@fintech.io',
      productType: 'software',
      subject: 'SSO Setup',
      message: 'How do we configure Okta?',
      wsSlug: 'default',
    },
    kvGetJson,
    kvPutJson,
  });
  const id = created.payload.enquiryId;

  const rep = await replyToEnquiry({
    id,
    body: { author: 'Avana Admin', body: 'Shared Okta ACS URL instructions.', channel: 'portal_reply', status: 'awaiting_reply' },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(rep.status, 200);
  assert.equal(rep.payload.enquiry.status, 'awaiting_reply');
  assert.equal(rep.payload.enquiry.replies.length, 1);

  const fu = await scheduleEnquiryFollowUp({
    id,
    body: { dueAt: '2026-12-20', note: 'Confirm Okta metadata upload' },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(fu.status, 200);
  assert.equal(fu.payload.enquiry.followUps.length, 1);

  const listed = await listEnquiries({ status: 'awaiting_reply', kvGetJson });
  assert.equal(listed.status, 200);
  assert.equal(listed.payload.enquiries.length, 1);
  assert.equal(listed.payload.enquiries[0].id, id);
});

test('Enquiry admin routes enforce Scale-tier RBAC while POST /api/enquiries stays public', () => {
  const scaleState = {
    plan: 'scale',
    enforceRbac: true,
    rbac: { roles: { 'client@acme.com': 'Client', 'lead@acme.com': 'Technical Lead' } },
  };

  const clientRead = evaluateWorkspaceRbac({
    pathname: '/api/enquiries',
    method: 'GET',
    request: new Request('https://techwrittech.com/api/enquiries', {
      method: 'GET',
      headers: { 'x-dockernel-email': 'client@acme.com' },
    }),
    state: scaleState,
  });
  assert.equal(clientRead.allowed, false);
  assert.equal(clientRead.status, 403);

  const clientReply = evaluateWorkspaceRbac({
    pathname: '/api/enquiries/ENQ-1/reply',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/enquiries/ENQ-1/reply', {
      method: 'POST',
      headers: { 'x-dockernel-email': 'client@acme.com' },
    }),
    state: scaleState,
  });
  assert.equal(clientReply.allowed, false);

  const leadReply = evaluateWorkspaceRbac({
    pathname: '/api/enquiries/ENQ-1/reply',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/enquiries/ENQ-1/reply', {
      method: 'POST',
      headers: { 'x-dockernel-email': 'lead@acme.com' },
    }),
    state: scaleState,
  });
  assert.equal(leadReply.allowed, true);

  const publicSubmit = evaluateWorkspaceRbac({
    pathname: '/api/enquiries',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/enquiries', { method: 'POST' }),
    state: scaleState,
  });
  assert.equal(publicSubmit.allowed, true);

  const clientPatch = evaluateWorkspaceRbac({
    pathname: '/api/enquiries/ENQ-1',
    method: 'PATCH',
    request: new Request('https://techwrittech.com/api/enquiries/ENQ-1', {
      method: 'PATCH',
      headers: { 'x-dockernel-email': 'client@acme.com' },
    }),
    state: scaleState,
  });
  assert.equal(clientPatch.allowed, false);
  assert.equal(clientPatch.status, 403);
});

test('PATCH read toggle and outbound Resend/webhook dispatch with SSRF protection', async () => {
  const { kvGetJson, kvPutJson } = makeMockKv();
  const created = await createEnquiry({
    body: {
      name: 'Neha',
      email: 'neha@corp.io',
      subject: 'Security Audit',
      message: 'Need SOC2 report.',
      wsSlug: 'corp-ws',
    },
    kvGetJson,
    kvPutJson,
  });
  const id = created.payload.enquiryId;
  assert.equal(created.payload.unread, true);

  const before = await listEnquiries({ kvGetJson });
  assert.equal(before.payload.summary.unreadCount, 1);

  const patched = await updateEnquiryMeta({
    id,
    body: { unread: false, status: 'in_progress' },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.payload.enquiry.unread, false);
  assert.equal(patched.payload.enquiry.status, 'in_progress');

  // Mock fetch for Resend outbound email dispatch
  const origFetch = globalThis.fetch;
  let capturedAuth = '';
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('api.resend.com')) {
      capturedAuth = init?.headers?.Authorization || '';
      return new Response(JSON.stringify({ id: 'email_123' }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  };
  try {
    const sentRes = await replyToEnquiry({
      id,
      body: { body: 'Attached SOC2 summary.', channel: 'email' },
      kvGetJson,
      kvPutJson,
      env: { RESEND_API_KEY: 're_test_secret_key', ENQUIRY_FROM_EMAIL: 'docs@techwrittech.com' },
    });
    assert.equal(sentRes.status, 200);
    assert.equal(sentRes.payload.reply.deliveryStatus, 'sent');
    assert.equal(capturedAuth, 'Bearer re_test_secret_key');

    // SSRF custom webhook URL (http://localhost) must fail closed
    const ssrfRes = await replyToEnquiry({
      id,
      body: { body: 'Test', channel: 'email' },
      kvGetJson,
      kvPutJson,
      env: { ENQUIRY_WEBHOOK_URL: 'http://localhost:8080/hook' },
    });
    assert.equal(ssrfRes.payload.reply.deliveryStatus, 'failed');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Admin mailbox settings enforce SSRF protection and mask resendApiKey', async () => {
  const { kvGetJson, kvPutJson } = makeMockKv();

  const ssrf = await saveAdminMailboxSettings({
    wsSlug: 'default',
    body: {
      fromEmail: 'founder@techwrittech.com',
      resendApiKey: 're_secret_123',
      enquiryWebhookUrl: 'http://localhost:8080/hook',
    },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(ssrf.status, 400);

  const saved = await saveAdminMailboxSettings({
    wsSlug: 'default',
    body: {
      fromEmail: 'founder@techwrittech.com',
      resendApiKey: 're_secret_123',
      enquiryWebhookUrl: 'https://hooks.techwrittech.com/outreach',
    },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.payload.ok, true);
  assert.equal(saved.payload.mailbox.fromEmail, 'founder@techwrittech.com');
  assert.equal(saved.payload.mailbox.hasResendKey, true);
  assert.equal('resendApiKey' in saved.payload.mailbox, false);

  const fetched = await getAdminMailboxSettings({ wsSlug: 'default', kvGetJson });
  assert.equal(fetched.status, 200);
  assert.equal(fetched.payload.mailbox.hasResendKey, true);
  assert.equal('resendApiKey' in fetched.payload.mailbox, false);
});

test('Outreach email validates inputs, dispatches via Resend, and enforces RBAC', async () => {
  const { kvGetJson, kvPutJson } = makeMockKv();

  const bad = await sendOutreachEmail({
    wsSlug: 'default',
    body: { toEmail: 'not-an-email', subject: 'Hi', message: 'Body' },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(bad.status, 400);

  await saveAdminMailboxSettings({
    wsSlug: 'default',
    body: { fromEmail: 'founder@techwrittech.com', resendApiKey: 're_outreach_key' },
    kvGetJson,
    kvPutJson,
  });

  const origFetch = globalThis.fetch;
  let capturedAuth = '';
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('api.resend.com')) {
      capturedAuth = init?.headers?.Authorization || '';
      return new Response(JSON.stringify({ id: 'out_456' }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  };
  try {
    const sent = await sendOutreachEmail({
      wsSlug: 'default',
      body: {
        toEmail: 'cto@startup.dev',
        company: 'StartupDev',
        firstName: 'Alex',
        segment: 'api-fintech',
        step: 'day1',
        subject: 'Quick note on StartupDev docs',
        message: 'Hi Alex, your API docs can stay synced locally.',
      },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(sent.status, 200);
    assert.equal(sent.payload.ok, true);
    assert.equal(sent.payload.mail.deliveryStatus, 'sent');
    assert.equal(capturedAuth, 'Bearer re_outreach_key');

    const listed = await listOutreachMessages({ kvGetJson });
    assert.equal(listed.status, 200);
    assert.equal(listed.payload.messages.length, 1);
    assert.equal(listed.payload.messages[0].toEmail, 'cto@startup.dev');
  } finally {
    globalThis.fetch = origFetch;
  }

  const scaleState = {
    plan: 'scale',
    rbac: {
      roles: {
        'client@corp.com': 'Client',
        'admin@techwrittech.com': 'Admin',
      },
    },
  };
  const clientMailbox = evaluateWorkspaceRbac({
    method: 'GET',
    pathname: '/api/admin/mailbox',
    request: { headers: new Headers({ 'x-dockernel-email': 'client@corp.com' }) },
    state: scaleState,
  });
  assert.equal(clientMailbox.allowed, false);
  assert.equal(clientMailbox.status, 403);

  const clientOutreach = evaluateWorkspaceRbac({
    method: 'POST',
    pathname: '/api/admin/outreach/send',
    request: { headers: new Headers({ 'x-dockernel-email': 'client@corp.com' }) },
    state: scaleState,
  });
  assert.equal(clientOutreach.allowed, false);
  assert.equal(clientOutreach.status, 403);

  const adminOutreach = evaluateWorkspaceRbac({
    method: 'POST',
    pathname: '/api/admin/outreach/send',
    request: { headers: new Headers({ 'x-dockernel-email': 'admin@techwrittech.com' }) },
    state: scaleState,
  });
  assert.equal(adminOutreach.allowed, true);
});

test('inspectProductUrlForPolicies enforces SSRF, extracts metadata, and requires Writer+ RBAC', async () => {
  const ssrf = await inspectProductUrlForPolicies({ productUrl: 'http://localhost:8080/admin' });
  assert.equal(ssrf.status, 400);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      '<html><head><title>TechRight Cloud</title><meta name="description" content="API platform"></head><body><form><input type="email"/></form></body></html>',
      { status: 200 },
    );
  try {
    const ok = await inspectProductUrlForPolicies({
      productUrl: 'https://techright.example.com',
      region: 'dpdp',
      clientName: 'TechRight',
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.payload.ok, true);
    assert.equal(ok.payload.pageTitle, 'TechRight Cloud');
    assert.ok(ok.payload.drafts['docs/06-privacy-data-policy.mdx'].includes('DPDP'));
    assert.ok(ok.payload.drafts['docs/07-security-auth-compliance.mdx'].includes('TechRight'));
    assert.ok(ok.payload.drafts['docs/08-product-user-guide.mdx'].includes('TechRight Cloud'));
  } finally {
    globalThis.fetch = origFetch;
  }

  const clientInspect = evaluateWorkspaceRbac({
    method: 'POST',
    pathname: '/api/studio/inspect-url',
    request: { headers: new Headers({ 'x-dockernel-email': 'client@corp.com' }) },
    state: { plan: 'scale', rbac: { roles: { 'client@corp.com': 'Client' } } },
  });
  assert.equal(clientInspect.allowed, false);
  assert.equal(clientInspect.status, 403);
});

test('buildBlockPackMdx generates all 4 blocks across scratch and upload CSV/MD modes + RBAC', () => {
  const sw = buildBlockPackMdx({ docBlock: 'software', packId: 'adr', mode: 'scratch', industry: 'saas-api', clientName: 'TechRight' });
  assert.equal(sw.ok, true);
  assert.ok(sw.mdx.includes('Architecture Decision Record'));

  const hw = buildBlockPackMdx({ docBlock: 'hardware', packId: 'fat-sat', mode: 'scratch', industry: 'manufacturing-iot', clientName: 'RoboCorp' });
  assert.ok(hw.mdx.includes('Factory & Site Acceptance Test'));

  const csvUpload = buildBlockPackMdx({
    docBlock: 'catalog-policies',
    packId: 'sku-catalog',
    mode: 'upload',
    uploadedContent: 'sku,name,price,description\nDK-1,DocKernel Pro,$99,Local-first studio',
  });
  assert.ok(csvUpload.mdx.includes('`DK-1`'));
  assert.ok(csvUpload.mdx.includes('DocKernel Pro'));

  const mdUpload = buildBlockPackMdx({
    docBlock: 'custom',
    packId: 'incident-rca',
    mode: 'upload',
    uploadedContent: 'In order to recover, data is automatically generated.',
  });
  assert.ok(mdUpload.mdx.includes('<!-- USER_CONTENT_START -->'));
  assert.ok(mdUpload.mdx.includes('generates automatically'));

  const clientPack = evaluateWorkspaceRbac({
    method: 'POST',
    pathname: '/api/studio/generate-pack',
    request: { headers: new Headers({ 'x-dockernel-email': 'client@corp.com' }) },
    state: { plan: 'scale', rbac: { roles: { 'client@corp.com': 'Client' } } },
  });
  assert.equal(clientPack.allowed, false);
  assert.equal(clientPack.status, 403);
});

test('Outreach suppression list and OUTREACH_DAILY_LIMIT guardrails block opt-outs and excess sends', async () => {
  const store = new Map();
  const kvGetJson = async (_e, k, fb) => (store.has(k) ? store.get(k) : fb);
  const kvPutJson = async (_e, k, v) => { store.set(k, v); };

  await suppressOutreachRecipient({ wsSlug: 'acme', email: 'optout@startup.io', kvGetJson, kvPutJson });
  let fetchCalled = false;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return new Response('{}', { status: 200 });
  };
  try {
    const blocked = await sendOutreachEmail({
      wsSlug: 'acme',
      body: { toEmail: 'optout@startup.io', subject: 'Hello', message: 'Hi' },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.payload.reason, 'RECIPIENT_SUPPRESSED');
    assert.equal(fetchCalled, false);

    const s1 = await sendOutreachEmail({
      wsSlug: 'acme',
      body: { toEmail: 'a@startup.io', subject: 'Hello 1', message: 'Hi' },
      kvGetJson,
      kvPutJson,
      env: { OUTREACH_DAILY_LIMIT: '2' },
    });
    assert.equal(s1.status, 200);
    assert.equal(s1.payload.dailySent, 1);
    assert.equal(s1.payload.dailyLimit, 2);

    const s2 = await sendOutreachEmail({
      wsSlug: 'acme',
      body: { toEmail: 'b@startup.io', subject: 'Hello 2', message: 'Hi' },
      kvGetJson,
      kvPutJson,
      env: { OUTREACH_DAILY_LIMIT: '2' },
    });
    assert.equal(s2.status, 200);
    assert.equal(s2.payload.dailySent, 2);

    const s3 = await sendOutreachEmail({
      wsSlug: 'acme',
      body: { toEmail: 'c@startup.io', subject: 'Hello 3', message: 'Hi' },
      kvGetJson,
      kvPutJson,
      env: { OUTREACH_DAILY_LIMIT: '2' },
    });
    assert.equal(s3.status, 429);
    assert.equal(s3.payload.error, 'OUTREACH_DAILY_LIMIT_EXCEEDED');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('All 15 BLOCK_DOC_PACKS and 4 inspectProductUrlForPolicies drafts score 100/100 under evaluateEditorialRubric', async () => {
  for (const [docBlock, packs] of Object.entries(BLOCK_DOC_PACKS)) {
    for (const pack of packs) {
      const draft = buildBlockPackMdx({
        docBlock,
        packId: pack.id,
        industry: 'saas-api',
        clientName: 'Acme Corp',
      });
      assert.equal(draft.ok, true);
      const score = evaluateEditorialRubric(`${draft.guideId}.mdx`, draft.mdx);
      assert.equal(
        score.totalScore,
        100,
        `Expected 100/100 for ${docBlock}/${pack.id} (${draft.guideId}), got ${score.totalScore} (missing: ${score.missingSections.join(', ')})`
      );
      assert.deepEqual(score.missingSections, []);
    }
  }

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const s = String(url);
    if (s.includes('cloudflare-dns.com/dns-query')) {
      return new Response(JSON.stringify({ Status: 0, Answer: [{ type: 1, data: '93.184.216.34' }] }), {
        status: 200,
        headers: { 'content-type': 'application/dns-json' },
      });
    }
    return new Response(
      '<html><head><title>Acme Cloud</title><meta name="description" content="Acme Cloud helps teams ship APIs faster."></head><body><form><input type="email"></form></body></html>',
      { status: 200, headers: { 'content-type': 'text/html' } }
    );
  };
  try {
    const inspected = await inspectProductUrlForPolicies({
      productUrl: 'https://example.com',
      region: 'all',
      clientName: 'Acme Cloud',
    });
    assert.equal(inspected.status, 200);
    assert.equal(inspected.payload.ok, true);
    const entries = Object.entries(inspected.payload.drafts);
    assert.equal(entries.length, 4);
    for (const [fileName, mdx] of entries) {
      const score = evaluateEditorialRubric(fileName, mdx);
      assert.equal(
        score.totalScore,
        100,
        `Expected 100/100 for URL draft ${fileName}, got ${score.totalScore} (missing: ${score.missingSections.join(', ')})`
      );
      assert.deepEqual(score.missingSections, []);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('inspectProductUrlForPolicies decodes HTML entities, parses reversed meta/og:description, and extracts mailto & script hosts', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const s = String(url);
    if (s.includes('cloudflare-dns.com/dns-query')) {
      return new Response(JSON.stringify({ Status: 0, Answer: [{ type: 1, data: '93.184.216.34' }] }), {
        status: 200,
        headers: { 'content-type': 'application/dns-json' },
      });
    }
    return new Response(
      `<html><head>
        <title>Acme &amp; Co | Cloud &#39;OS&#39;</title>
        <meta content="Fast API &amp; Billing Platform with Universal Credit Wallet." name="description">
        <script src="https://cdn.jsdelivr.net/npm/app.js"></script>
        <script src="https://example.com/local.js"></script>
      </head><body>
        <footer>Acme Technologies Private Limited</footer>
        <a href="mailto:privacy@acme.test">Privacy</a>
      </body></html>`,
      { status: 200, headers: { 'content-type': 'text/html' } }
    );
  };
  try {
    const out = await inspectProductUrlForPolicies({
      productUrl: 'https://example.com',
      region: 'dpdp',
      clientName: 'Acme',
    });
    assert.equal(out.status, 200);
    assert.equal(out.payload.pageTitle, "Acme & Co | Cloud 'OS'");
    assert.equal(out.payload.metaDesc, 'Fast API & Billing Platform with Universal Credit Wallet.');
    assert.deepEqual(out.payload.contactEmails, ['privacy@acme.test']);
    assert.deepEqual(out.payload.thirdPartyScripts, ['cdn.jsdelivr.net']);
    assert.match(out.payload.drafts['docs/06-privacy-data-policy.mdx'], /Acme & Co \\\| Cloud 'OS'/);
    assert.match(out.payload.drafts['docs/06-privacy-data-policy.mdx'], /Acme Technologies Private Limited/);
    assert.match(out.payload.drafts['docs/06-privacy-data-policy.mdx'], /privacy@acme\.test/);
    assert.match(out.payload.drafts['docs/06-privacy-data-policy.mdx'], /cdn\.jsdelivr\.net/);
    assert.match(out.payload.drafts['docs/07-security-auth-compliance.mdx'], /Credits & Refunds/);
    const score = evaluateEditorialRubric('docs/06-privacy-data-policy.mdx', out.payload.drafts['docs/06-privacy-data-policy.mdx']);
    assert.equal(score.totalScore, 100);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('inspectProductUrlForPolicies trims at word boundary, emits DPDP Grievance Officer, detects preconnect/SDKs, and supports billingModel', async () => {
  const origFetch = globalThis.fetch;
  const longDesc = 'Avana Nanban provides 36-State Conveyancing, GST Compliance, Audit Books, Avana Books OS, Engineering Workflows, Enterprise Contracts, Automated Statutory Filing, Document Verification, and Multi-Jurisdiction Legal Templates for teams across India.';
  globalThis.fetch = async (url) => {
    if (String(url).includes('cloudflare-dns.com')) {
      return new Response(JSON.stringify({ Answer: [{ type: 1, data: '93.184.216.34' }] }), { status: 200 });
    }
    return new Response(
      `<html><head>
        <title>Avana | 10-Studio OS</title>
        <meta name="description" content="${longDesc}">
        <link rel="preconnect" href="https://fonts.gstatic.com">
        <script src="https://www.googletagmanager.com/gtag/js?id=G-123"></script>
      </head><body>
        <script>window.__pay = "razorpay"; window.__ms = "clarity.ms";</script>
        <script type="application/ld+json">{"@type":"Organization","legalName":"Touch N Feel E-Commerce Private Limited"}</script>
        <a href="mailto:info@touch-n-feel.com">Info</a>
      </body></html>`,
      { status: 200, headers: { 'content-type': 'text/html' } }
    );
  };
  try {
    const dpdpOut = await inspectProductUrlForPolicies({
      productUrl: 'https://example.com',
      region: 'dpdp',
      clientName: 'Avana Nanban',
      billingModel: 'credits',
    });
    assert.equal(dpdpOut.status, 200);
    // Word-boundary trim: ends cleanly with '...' after a full word, never mid-word
    assert.ok(dpdpOut.payload.metaDesc.endsWith('...'));
    assert.ok(!dpdpOut.payload.metaDesc.endsWith('Engi...'));
    assert.ok(dpdpOut.payload.thirdPartyScripts.includes('fonts.gstatic.com'));
    assert.ok(dpdpOut.payload.thirdPartyScripts.includes('api.razorpay.com'));
    assert.ok(dpdpOut.payload.thirdPartyScripts.includes('clarity.microsoft.com'));
    assert.ok(dpdpOut.payload.thirdPartyScripts.includes('www.googletagmanager.com'));
    assert.match(dpdpOut.payload.drafts['docs/06-privacy-data-policy.mdx'], /### DPDP Act 2023 Grievance Officer/);
    assert.match(dpdpOut.payload.drafts['docs/06-privacy-data-policy.mdx'], /Touch N Feel E-Commerce Private Limited/);
    assert.match(dpdpOut.payload.drafts['docs/06-privacy-data-policy.mdx'], /info@touch-n-feel\.com/);
    assert.match(dpdpOut.payload.cookieConsentSnippet, /cookie-consent\.js/);
    assert.match(dpdpOut.payload.cookieConsentSnippet, /data-region="dpdp"/);
    assert.match(dpdpOut.payload.drafts['docs/06-privacy-data-policy.mdx'], /Drop-In Cookie Consent Banner \(CMP\)/);
    assert.match(dpdpOut.payload.drafts['docs/07-security-auth-compliance.mdx'], /Credits & Refunds/);
    assert.match(dpdpOut.payload.drafts['docs/14-terms-dpa-aup.mdx'], /Eligibility & Accounts/);
    assert.match(dpdpOut.payload.drafts['docs/14-terms-dpa-aup.mdx'], /Accessibility Support Contact/);
    assert.ok(dpdpOut.payload.accessibilityAudit.warnings.some((w) => /<h1>/i.test(w)));

    const subOut = await inspectProductUrlForPolicies({
      productUrl: 'https://example.com',
      region: 'gdpr',
      clientName: 'Avana Nanban',
      billingModel: 'subscription',
    });
    assert.match(subOut.payload.drafts['docs/07-security-auth-compliance.mdx'], /Refunds & Cancellations/);
    assert.match(subOut.payload.drafts['docs/14-terms-dpa-aup.mdx'], /Subscriptions & Store Channels/);
  } finally {
    globalThis.fetch = origFetch;
  }
});
