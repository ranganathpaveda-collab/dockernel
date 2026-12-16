import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchIntegrationTicket, validateHttpsBaseUrl } from '../cloudflare/routes/tickets.mjs';

function makeMockKv() {
  const store = new Map();
  return {
    store,
    kvGetJson: async (_env, key, fallback = null) => (store.has(key) ? JSON.parse(store.get(key)) : fallback),
    kvPutJson: async (_env, key, val) => { store.set(key, JSON.stringify(val)); },
  };
}

test('Jira Cloud BYOK dispatch sends Basic auth + ADF description and redacts apiToken', async () => {
  const kv = makeMockKv();
  const originalFetch = globalThis.fetch;
  let capturedCall = null;

  globalThis.fetch = async (url, init) => {
    capturedCall = { url, init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ id: '10442', key: 'PROJ-142' }), { status: 201 });
  };

  try {
    const req = new Request('https://techwrittech.com/api/integrations/tickets', { method: 'POST' });
    const res = await dispatchIntegrationTicket({
      body: {
        provider: 'jira',
        summary: 'Update Rate Limits table',
        description: 'Client reported missing 429 Retry-After header.',
        guide: 'docs/02-api-reference.mdx',
        section: 'Rate Limits',
        score: 92,
        jira: {
          baseUrl: 'https://acme.atlassian.net/',
          email: 'docs@acme.com',
          apiToken: 'jira_secret_tok_999',
          projectKey: 'PROJ',
        },
      },
      request: req,
      env: {},
      wsSlug: 'acme-ws',
      kvGetJson: kv.kvGetJson,
      kvPutJson: kv.kvPutJson,
    });

    assert.equal(res.status, 200);
    assert.equal(res.payload.ok, true);
    assert.equal(res.payload.ticket.ticketKey, 'PROJ-142');
    assert.equal(res.payload.ticket.issueUrl, 'https://acme.atlassian.net/browse/PROJ-142');
    assert.equal(capturedCall.url, 'https://acme.atlassian.net/rest/api/3/issue');
    assert.equal(capturedCall.init.headers.Authorization, `Basic ${btoa('docs@acme.com:jira_secret_tok_999')}`);
    assert.equal(capturedCall.body.fields.description.type, 'doc');
    assert.equal(capturedCall.body.fields.project.key, 'PROJ');
    assert.deepEqual(capturedCall.body.fields.labels, ['dockernel', 'docs-feedback']);

    const responseText = JSON.stringify(res.payload);
    const kvText = kv.store.get('ws_tickets:acme-ws') || '';
    assert.equal(responseText.includes('jira_secret_tok_999'), false);
    assert.equal(kvText.includes('jira_secret_tok_999'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Linear GraphQL BYOK dispatch sends issueCreate mutation and redacts apiKey', async () => {
  const kv = makeMockKv();
  const originalFetch = globalThis.fetch;
  let capturedCall = null;

  globalThis.fetch = async (url, init) => {
    capturedCall = { url, init, body: JSON.parse(init.body) };
    return new Response(
      JSON.stringify({
        data: {
          issueCreate: {
            success: true,
            issue: {
              id: 'lin_id_218',
              identifier: 'ENG-218',
              title: 'Clarify webhook HMAC rotation',
              url: 'https://linear.app/acme/issue/ENG-218',
              state: { name: 'Todo' },
            },
          },
        },
      }),
      { status: 200 }
    );
  };

  try {
    const req = new Request('https://techwrittech.com/api/integrations/tickets', { method: 'POST' });
    const res = await dispatchIntegrationTicket({
      body: {
        provider: 'linear',
        summary: 'Clarify webhook HMAC rotation',
        description: 'Need 5-minute replay window example.',
        guide: 'docs/07-security-auth-compliance.mdx',
        section: 'Webhook HMAC',
        linear: {
          apiKey: 'Bearer lin_api_secret_abc123',
          teamId: 'team-eng-1',
        },
      },
      request: req,
      env: {},
      wsSlug: 'acme-ws',
      kvGetJson: kv.kvGetJson,
      kvPutJson: kv.kvPutJson,
    });

    assert.equal(res.status, 200);
    assert.equal(res.payload.ticket.ticketKey, 'ENG-218');
    assert.equal(res.payload.ticket.issueUrl, 'https://linear.app/acme/issue/ENG-218');
    assert.equal(capturedCall.url, 'https://api.linear.app/graphql');
    assert.equal(capturedCall.init.headers.Authorization, 'lin_api_secret_abc123');
    assert.equal(capturedCall.body.variables.input.teamId, 'team-eng-1');
    assert.match(capturedCall.body.variables.input.description, /docs\/07-security-auth-compliance\.mdx/);
    assert.equal(JSON.stringify(res.payload).includes('lin_api_secret_abc123'), false);
    assert.equal((kv.store.get('ws_tickets:acme-ws') || '').includes('lin_api_secret_abc123'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Validation rejects missing BYOK fields and SSRF URLs (400), and sanitizes upstream errors (502)', async () => {
  const kv = makeMockKv();
  const originalFetch = globalThis.fetch;

  // SSRF / non-HTTPS checks
  assert.equal(validateHttpsBaseUrl('http://acme.atlassian.net').ok, false);
  assert.equal(validateHttpsBaseUrl('https://127.0.0.1').ok, false);
  assert.equal(validateHttpsBaseUrl('https://169.254.169.254').ok, false);
  assert.equal(validateHttpsBaseUrl('https://localhost').ok, false);

  const req = new Request('https://techwrittech.com/api/integrations/tickets', { method: 'POST' });
  const badUrlRes = await dispatchIntegrationTicket({
    body: { provider: 'jira', jira: { baseUrl: 'http://127.0.0.1', email: 'a@b.com', apiToken: 'tok', projectKey: 'P' } },
    request: req,
    env: {},
    wsSlug: 'acme-ws',
    kvGetJson: kv.kvGetJson,
    kvPutJson: kv.kvPutJson,
  });
  assert.equal(badUrlRes.status, 400);

  const missingLinearRes = await dispatchIntegrationTicket({
    body: { provider: 'linear', linear: { teamId: 't1' } },
    request: req,
    env: {},
    wsSlug: 'acme-ws',
    kvGetJson: kv.kvGetJson,
    kvPutJson: kv.kvPutJson,
  });
  assert.equal(missingLinearRes.status, 400);

  globalThis.fetch = async () => new Response('Unauthorized: Bearer lin_api_leak123', { status: 401 });
  try {
    const upstreamErrRes = await dispatchIntegrationTicket({
      body: { provider: 'linear', linear: { apiKey: 'lin_api_leak123', teamId: 't1' } },
      request: req,
      env: {},
      wsSlug: 'acme-ws',
      kvGetJson: kv.kvGetJson,
      kvPutJson: kv.kvPutJson,
    });
    assert.equal(upstreamErrRes.status, 502);
    assert.equal(JSON.stringify(upstreamErrRes.payload).includes('lin_api_leak123'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
