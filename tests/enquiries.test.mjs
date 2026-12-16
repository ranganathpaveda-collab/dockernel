import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEnquiry,
  listEnquiries,
  replyToEnquiry,
  scheduleEnquiryFollowUp,
} from '../cloudflare/routes/enquiries.mjs';
import { evaluateWorkspaceRbac } from '../cloudflare/routes/rbac.mjs';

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
});
