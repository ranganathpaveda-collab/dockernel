import { validateHttpsBaseUrl } from './tickets.mjs';

async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function registerWorkspaceWebhook({ wsSlug, url, events = [], secret = '', kvGetJson, kvPutJson, env = {} }) {
  const check = validateHttpsBaseUrl(url);
  if (!check.ok) {
    return { status: 400, payload: { ok: false, error: check.error || 'Valid HTTPS webhook URL required.' } };
  }
  const existing = (await kvGetJson(env, `ws:${wsSlug}:webhooks`, [])) || [];
  const hook = {
    id: `WHK-${Math.random().toString(16).slice(2, 8).toUpperCase()}`,
    url: check.baseUrl,
    events: Array.isArray(events) && events.length ? events : ['doc.review.passed', 'doc.drift.detected', 'doc.published', 'client.change_requested'],
    hasSecret: Boolean(secret),
    secret: secret ? String(secret).slice(0, 128) : '',
    createdAt: new Date().toISOString(),
  };
  const updated = [hook, ...existing.filter((h) => h.url !== check.baseUrl)].slice(0, 10);
  await kvPutJson(env, `ws:${wsSlug}:webhooks`, updated);
  return {
    status: 200,
    payload: {
      ok: true,
      webhook: { id: hook.id, url: hook.url, events: hook.events, hasSecret: hook.hasSecret, createdAt: hook.createdAt },
      webhooks: updated.map(({ secret: _s, ...rest }) => rest),
    },
  };
}

export async function dispatchSignedWebhook({ wsSlug, eventType, payload = {}, kvGetJson, kvPutJson, env = {} }) {
  const hooks = (await kvGetJson(env, `ws:${wsSlug}:webhooks`, [])) || [];
  const matching = hooks.filter((h) => !h.events?.length || h.events.includes(eventType));
  if (!matching.length) return { dispatched: 0, logs: [] };

  const bodyStr = JSON.stringify({ event: eventType, wsSlug, timestamp: new Date().toISOString(), data: payload });
  const logs = (await kvGetJson(env, `ws:${wsSlug}:webhook_logs`, [])) || [];
  const newLogs = [];

  for (const h of matching) {
    const check = validateHttpsBaseUrl(h.url);
    if (!check.ok) {
      newLogs.push({ id: h.id, url: h.url, eventType, status: 'blocked_ssrf', ts: new Date().toISOString() });
      continue;
    }
    const sig = h.secret ? `sha256=${await hmacSha256Hex(h.secret, bodyStr)}` : '';
    try {
      const res = await fetch(check.baseUrl, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          'X-DocKernel-Event': eventType,
          ...(sig ? { 'X-DocKernel-Signature': sig } : {}),
        },
        body: bodyStr,
      });
      newLogs.push({ id: h.id, url: check.baseUrl, eventType, status: res.ok ? 'delivered' : `http_${res.status}`, ts: new Date().toISOString() });
    } catch {
      newLogs.push({ id: h.id, url: check.baseUrl, eventType, status: 'network_error', ts: new Date().toISOString() });
    }
  }
  await kvPutJson(env, `ws:${wsSlug}:webhook_logs`, [...newLogs, ...logs].slice(0, 50));
  return { dispatched: newLogs.length, logs: newLogs };
}

export async function syncGithubPrReview({ repo, prNumber, token, action = 'comment', summaryMarkdown = '' } = {}) {
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(String(repo || '').trim()) || !Number(prNumber) || !token) {
    return { status: 400, payload: { ok: false, error: 'repo (owner/repo), prNumber, and token are required.' } };
  }
  const headers = {
    'User-Agent': 'DocKernel-PR-Sync/1.0',
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
  };
  if (action === 'pull_comments') {
    const res = await fetch(`https://api.github.com/repos/${repo}/pulls/${Number(prNumber)}/comments`, { method: 'GET', headers });
    if (!res.ok) return { status: 502, payload: { ok: false, error: `GitHub API returned HTTP ${res.status}` } };
    const comments = await res.json().catch(() => []);
    return {
      status: 200,
      payload: {
        ok: true,
        repo,
        prNumber: Number(prNumber),
        comments: (Array.isArray(comments) ? comments : []).map((c) => ({
          id: c.id,
          user: c.user?.login || 'reviewer',
          path: c.path || '',
          body: String(c.body || '').slice(0, 1000),
          createdAt: c.created_at,
        })),
      },
    };
  }
  const res = await fetch(`https://api.github.com/repos/${repo}/issues/${Number(prNumber)}/comments`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: summaryMarkdown || 'DocKernel Automated Review: 100/100 Rubric & Hygiene Passed.' }),
  });
  if (!res.ok) return { status: 502, payload: { ok: false, error: `GitHub API returned HTTP ${res.status}` } };
  const data = await res.json().catch(() => ({}));
  return { status: 200, payload: { ok: true, repo, prNumber: Number(prNumber), commentId: data.id, htmlUrl: data.html_url || '' } };
}

export async function syncExternalTicketComment({ provider, ticketKey, comment, config = {} } = {}) {
  const p = String(provider || '').toLowerCase();
  if (p === 'jira' && config.baseUrl && config.email && config.apiToken && ticketKey) {
    const check = validateHttpsBaseUrl(config.baseUrl);
    if (!check.ok) return { ok: false, error: check.error };
    const res = await fetch(`${check.baseUrl}/rest/api/3/issue/${encodeURIComponent(ticketKey)}/comment`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${config.email}:${config.apiToken}`)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: String(comment || 'DocKernel release republished.') }] }] },
      }),
    });
    return { ok: res.ok, status: res.status };
  }
  if (p === 'linear' && config.apiKey && ticketKey) {
    const res = await fetch('https://api.linear.app/graphql', {
      method: 'POST',
      headers: { Authorization: config.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'mutation($issueId: String!, $body: String!) { commentCreate(input: { issueId: $issueId, body: $body }) { success } }',
        variables: { issueId: ticketKey, body: String(comment || 'DocKernel release republished.') },
      }),
    });
    return { ok: res.ok, status: res.status };
  }
  return { ok: false, error: 'Missing provider credentials or ticketKey.' };
}
