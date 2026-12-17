/**
 * Contact Us / Enquiry Queue, Threaded Replies, Follow-Up Scheduler & Outbound Dispatch
 * Shared by Cloudflare Worker (DOCKERNEL_KV) and local Studio server.
 */
import { validateHttpsBaseUrl, verifyPublicDnsResolution } from './tickets.mjs';
import { normalizeStrictWsSlug } from './rbac.mjs';
import { redactSensitiveData } from '../../src/engine/redactor.mjs';
import { autoFormatAndFixDoc } from '../../src/shared/editorial-rubric.mjs';

function stripCrlf(val) {
  return String(val ?? '').replace(/[\r\n]+/g, ' ').trim();
}

const VALID_PRODUCT_TYPES = new Set(['software', 'hardware', 'hybrid', 'general']);
const VALID_STATUSES = new Set(['new', 'in_progress', 'awaiting_reply', 'resolved']);
const VALID_CHANNELS = new Set(['internal_note', 'email', 'email_draft', 'portal_reply']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanStr(val, maxLen = 500) {
  return String(val ?? '').trim().slice(0, maxLen);
}

/**
 * Create a new enquiry from public /portal.html or /studio Contact Us form.
 */
export async function createEnquiry({ body = {}, kvGetJson, kvPutJson, env = {} }) {
  const name = cleanStr(body.name, 120);
  const email = cleanStr(body.email, 160).toLowerCase();
  const organization = cleanStr(body.organization || body.clientName, 140);
  const rawPt = cleanStr(body.productType, 30).toLowerCase();
  const productType = VALID_PRODUCT_TYPES.has(rawPt) ? rawPt : 'general';
  const subject = cleanStr(body.subject, 200);
  const message = cleanStr(body.message, 4000);
  const wsSlug = cleanStr(body.wsSlug || 'default', 80) || 'default';
  const sourcePage = cleanStr(body.sourcePage || '/portal.html', 120);

  if (!name || !email || !subject || !message) {
    return {
      status: 400,
      payload: { ok: false, code: 'MISSING_FIELDS', error: 'Name, email, subject, and message are required.' },
    };
  }
  if (!EMAIL_RE.test(email)) {
    return {
      status: 400,
      payload: { ok: false, code: 'INVALID_EMAIL', error: 'Please provide a valid email address.' },
    };
  }

  const now = new Date().toISOString();
  const id = 'ENQ-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(16).slice(2, 6).toUpperCase();
  const record = {
    id,
    wsSlug,
    sourcePage,
    createdAt: now,
    updatedAt: now,
    unread: true,
    status: 'new',
    productType,
    subject,
    message,
    sender: { name, email, organization },
    replies: [],
    followUps: [],
  };

  const wsKey = `ws_enquiries:${wsSlug}`;
  const wsList = (await kvGetJson(env, wsKey, [])) || [];
  wsList.unshift(record);
  await kvPutJson(env, wsKey, wsList.slice(0, 200));

  const indexList = (await kvGetJson(env, 'enquiries:index', [])) || [];
  indexList.unshift(record);
  await kvPutJson(env, 'enquiries:index', indexList.slice(0, 300));

  // Optional webhook notification if configured; validate HTTPS/SSRF and never fail save
  const intCfg = (await kvGetJson(env, `ws_integrations:${wsSlug}`, {})) || {};
  const webhookUrl = cleanStr(intCfg?.enquiryWebhookUrl || env?.ENQUIRY_WEBHOOK_URL || '', 400);
  if (webhookUrl && typeof fetch === 'function') {
    const urlCheck = validateHttpsBaseUrl(webhookUrl);
    if (urlCheck.ok) {
      try {
        await fetch(urlCheck.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event: 'enquiry.created', id, wsSlug, productType, subject, createdAt: now }),
        });
      } catch {}
    }
  }

  return {
    status: 201,
    payload: { ok: true, enquiryId: id, status: 'new', unread: true, createdAt: now },
  };
}

/**
 * List enquiries for Avana Nanban Admin with filtering & summary counts.
 */
export async function listEnquiries({ wsSlug = '', status = '', productType = '', unreadOnly = false, q = '', kvGetJson, env = {} }) {
  const key = wsSlug && wsSlug !== 'all' ? `ws_enquiries:${wsSlug}` : 'enquiries:index';
  const all = (await kvGetJson(env, key, [])) || [];

  const nowMs = Date.now();
  const hasDueFollowUp = (e) =>
    Array.isArray(e.followUps) &&
    e.followUps.some((f) => !f.completed && (!f.dueAt || Date.parse(f.dueAt) <= nowMs + 86400000));

  const unreadCount = all.filter((e) => e.unread !== false).length;
  const newCount = all.filter((e) => e.status === 'new').length;
  const followUpDueCount = all.filter((e) => e.status !== 'resolved' && hasDueFollowUp(e)).length;
  const resolvedCount = all.filter((e) => e.status === 'resolved').length;

  const summary = {
    total: all.length,
    unreadCount,
    newCount,
    followUpDueCount,
    resolvedCount,
    new: newCount,
    followUpDue: followUpDueCount,
    resolved: resolvedCount,
  };

  let filtered = all;
  if (unreadOnly || status === 'unread') {
    filtered = filtered.filter((e) => e.unread !== false);
  }
  if (status === 'follow_up_due') {
    filtered = filtered.filter((e) => e.status !== 'resolved' && hasDueFollowUp(e));
  } else if (status && status !== 'unread' && VALID_STATUSES.has(status)) {
    filtered = filtered.filter((e) => e.status === status);
  }
  if (productType && VALID_PRODUCT_TYPES.has(productType)) {
    filtered = filtered.filter((e) => e.productType === productType);
  }
  if (q) {
    const term = q.toLowerCase();
    filtered = filtered.filter((e) =>
      [e.id, e.subject, e.message, e.sender?.name, e.sender?.email, e.sender?.organization]
        .some((v) => String(v || '').toLowerCase().includes(term))
    );
  }

  return { status: 200, payload: { ok: true, summary, enquiries: filtered } };
}

async function updateEnquiryInStores({ id, updater, kvGetJson, kvPutJson, env = {} }) {
  const indexList = (await kvGetJson(env, 'enquiries:index', [])) || [];
  let updated = null;
  const nextIndex = indexList.map((e) => {
    if (e.id === id) {
      updated = updater(e);
      return updated;
    }
    return e;
  });
  if (!updated) return null;

  await kvPutJson(env, 'enquiries:index', nextIndex);
  const wsKey = `ws_enquiries:${updated.wsSlug || 'default'}`;
  const wsList = (await kvGetJson(env, wsKey, [])) || [];
  const nextWs = wsList.map((e) => (e.id === id ? updated : e));
  await kvPutJson(env, wsKey, nextWs);
  return updated;
}

/**
 * Mark an enquiry read/unread and/or update its status (PATCH /api/enquiries/:id).
 */
export async function updateEnquiryMeta({ id, body = {}, kvGetJson, kvPutJson, env = {} }) {
  const updated = await updateEnquiryInStores({
    id,
    kvGetJson,
    kvPutJson,
    env,
    updater: (e) => {
      const nextStatus = VALID_STATUSES.has(body.status) ? body.status : e.status;
      const nextUnread = typeof body.unread === 'boolean' ? body.unread : e.unread;
      return {
        ...e,
        unread: nextUnread,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };
    },
  });
  if (!updated) {
    return { status: 404, payload: { ok: false, error: `Enquiry ${id} not found.` } };
  }
  return { status: 200, payload: { ok: true, enquiry: updated } };
}

/**
 * Dispatch outbound email (Resend) or custom HTTPS webhook when channel === 'email'.
 */
async function dispatchOutboundReply({ enquiry, replyBody, kvGetJson, env = {} }) {
  const intCfg = (await kvGetJson(env, `ws_integrations:${enquiry.wsSlug || 'default'}`, {})) || {};
  const resendKey = cleanStr(intCfg?.resendApiKey || env?.RESEND_API_KEY || '', 200);
  const fromEmail = cleanStr(intCfg?.fromEmail || env?.ENQUIRY_FROM_EMAIL || 'support@techwrittech.com', 160);
  const webhookUrl = cleanStr(intCfg?.enquiryWebhookUrl || env?.ENQUIRY_WEBHOOK_URL || '', 400);

  if (resendKey && typeof fetch === 'function') {
    try {
      const cleanTo = stripCrlf(enquiry.sender?.email);
      const cleanFrom = stripCrlf(fromEmail);
      const cleanSubj = stripCrlf(`Re: ${enquiry.subject} [${enquiry.id}]`);
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined,
        body: JSON.stringify({
          from: cleanFrom,
          to: [cleanTo].filter(Boolean),
          subject: cleanSubj,
          text: replyBody,
        }),
      });
      return r.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }

  if (webhookUrl && typeof fetch === 'function') {
    const check = validateHttpsBaseUrl(webhookUrl);
    if (!check.ok) return 'failed';
    const dnsOk = await verifyPublicDnsResolution(check.hostname);
    if (!dnsOk.ok) return 'failed';
    try {
      const r = await fetch(check.baseUrl, {
        method: 'POST',
        redirect: 'manual',
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'enquiry.reply',
          id: enquiry.id,
          to: stripCrlf(enquiry.sender?.email),
          subject: stripCrlf(enquiry.subject),
          body: replyBody,
        }),
      });
      return r.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }

  return 'queued_local';
}

/**
 * Append a threaded reply, mark read, optionally dispatch outbound email/webhook, and update status.
 */
export async function replyToEnquiry({ id, body = {}, kvGetJson, kvPutJson, env = {} }) {
  const replyBody = cleanStr(body.body || body.message, 4000);
  if (!replyBody) {
    return { status: 400, payload: { ok: false, error: 'Reply body is required.' } };
  }
  const channel = VALID_CHANNELS.has(body.channel) ? body.channel : 'portal_reply';
  const nextStatus = VALID_STATUSES.has(body.status) ? body.status : 'awaiting_reply';

  const indexList = (await kvGetJson(env, 'enquiries:index', [])) || [];
  const existing = indexList.find((e) => e.id === id);
  if (!existing) {
    return { status: 404, payload: { ok: false, error: `Enquiry ${id} not found.` } };
  }

  const deliveryStatus = (channel === 'email' || body.dispatchOutbound === true)
    ? await dispatchOutboundReply({ enquiry: existing, replyBody, kvGetJson, env })
    : 'queued_local';

  const reply = {
    id: 'REP-' + Math.random().toString(16).slice(2, 8).toUpperCase(),
    author: cleanStr(body.author || 'Avana Nanban Admin', 100),
    role: cleanStr(body.role || 'Admin', 50),
    channel,
    deliveryStatus,
    body: replyBody,
    sentAt: new Date().toISOString(),
  };

  const updated = await updateEnquiryInStores({
    id,
    kvGetJson,
    kvPutJson,
    env,
    updater: (e) => ({
      ...e,
      unread: false,
      status: nextStatus,
      updatedAt: reply.sentAt,
      replies: [...(e.replies || []), reply],
    }),
  });

  return { status: 200, payload: { ok: true, enquiry: updated, reply } };
}

/**
 * Schedule or toggle a follow-up item on an enquiry.
 */
export async function scheduleEnquiryFollowUp({ id, body = {}, kvGetJson, kvPutJson, env = {} }) {
  const updated = await updateEnquiryInStores({
    id,
    kvGetJson,
    kvPutJson,
    env,
    updater: (e) => {
      const now = new Date().toISOString();
      const followUps = [...(e.followUps || [])];
      if (body.followUpId) {
        for (let i = 0; i < followUps.length; i++) {
          if (followUps[i].id === body.followUpId) {
            followUps[i] = {
              ...followUps[i],
              completed: typeof body.completed === 'boolean' ? body.completed : !followUps[i].completed,
              updatedAt: now,
            };
          }
        }
      } else {
        followUps.push({
          id: 'FU-' + Math.random().toString(16).slice(2, 8).toUpperCase(),
          dueAt: cleanStr(body.dueAt || body.dueDate || now.slice(0, 10), 40),
          note: cleanStr(body.note || body.followUpNote || 'Follow up with client', 500),
          owner: cleanStr(body.owner || 'Avana Nanban Admin', 100),
          completed: Boolean(body.completed),
          createdAt: now,
        });
      }
      const nextStatus = VALID_STATUSES.has(body.status) ? body.status : e.status;
      return { ...e, unread: false, status: nextStatus, updatedAt: now, followUps };
    },
  });

  if (!updated) {
    return { status: 404, payload: { ok: false, error: `Enquiry ${id} not found.` } };
  }
  return { status: 200, payload: { ok: true, enquiry: updated } };
}

/**
 * Save Avana Nanban Admin Mailbox settings (Resend API key, sender email, HTTPS webhook)
 * into ws_integrations:<wsSlug> without echoing raw secrets.
 */
export async function saveAdminMailboxSettings({ wsSlug = 'default', body = {}, kvGetJson, kvPutJson, env = {} }) {
  const key = `ws_integrations:${wsSlug}`;
  const existing = (await kvGetJson(env, key, {})) || {};
  const next = { ...existing };

  if (typeof body.fromEmail === 'string' && body.fromEmail.trim()) {
    next.fromEmail = cleanStr(body.fromEmail, 160);
  }
  if (typeof body.resendApiKey === 'string' && body.resendApiKey.trim()) {
    next.resendApiKey = cleanStr(body.resendApiKey, 200);
  }
  if (typeof body.enquiryWebhookUrl === 'string') {
    const rawUrl = body.enquiryWebhookUrl.trim();
    if (rawUrl) {
      const check = validateHttpsBaseUrl(rawUrl);
      if (!check.ok) {
        return { status: 400, payload: { ok: false, code: 'INVALID_WEBHOOK_URL', error: check.error || 'Invalid HTTPS webhook URL' } };
      }
      next.enquiryWebhookUrl = check.url;
    } else {
      delete next.enquiryWebhookUrl;
    }
  }

  await kvPutJson(env, key, next);
  return {
    status: 200,
    payload: {
      ok: true,
      mailbox: {
        fromEmail: next.fromEmail || env?.ENQUIRY_FROM_EMAIL || 'support@techwrittech.com',
        enquiryWebhookUrl: next.enquiryWebhookUrl || '',
        hasResendKey: Boolean(next.resendApiKey || env?.RESEND_API_KEY),
      },
    },
  };
}

export async function getAdminMailboxSettings({ wsSlug = 'default', kvGetJson, env = {} }) {
  const existing = (await kvGetJson(env, `ws_integrations:${wsSlug}`, {})) || {};
  return {
    status: 200,
    payload: {
      ok: true,
      mailbox: {
        fromEmail: existing.fromEmail || env?.ENQUIRY_FROM_EMAIL || 'support@techwrittech.com',
        enquiryWebhookUrl: existing.enquiryWebhookUrl || '',
        hasResendKey: Boolean(existing.resendApiKey || env?.RESEND_API_KEY),
      },
    },
  };
}

/**
 * Send & log an outbound prospect/cold-outreach email from Avana Nanban Admin Mailbox.
 */
export async function sendOutreachEmail({ wsSlug = 'default', body = {}, kvGetJson, kvPutJson, env = {} }) {
  const toEmail = stripCrlf(cleanStr(body.toEmail, 160)).toLowerCase();
  const company = cleanStr(body.company, 140);
  const firstName = cleanStr(body.firstName || 'there', 80);
  const segment = cleanStr(body.segment || 'api', 40);
  const subject = stripCrlf(cleanStr(body.subject, 200));
  const message = cleanStr(body.message, 4000);

  if (!toEmail || !EMAIL_RE.test(toEmail) || !subject || !message) {
    return { status: 400, payload: { ok: false, code: 'INVALID_OUTREACH', error: 'Valid recipient email, subject, and message are required.' } };
  }

  const dailyLimit = Math.max(1, Number(env?.OUTREACH_DAILY_LIMIT || 50));
  const wsSuppressed = (await kvGetJson(env, `ws_outreach_suppressed:${wsSlug}`, [])) || [];
  const globalSuppressed = (await kvGetJson(env, 'outreach:suppressed', [])) || [];
  const suppressedSet = new Set(
    [...(Array.isArray(wsSuppressed) ? wsSuppressed : []), ...(Array.isArray(globalSuppressed) ? globalSuppressed : [])]
      .map((e) => String(e || '').trim().toLowerCase())
      .filter(Boolean),
  );
  if (suppressedSet.has(toEmail)) {
    return { status: 409, payload: { ok: false, blocked: true, reason: 'RECIPIENT_SUPPRESSED' } };
  }

  const dayKey = `ws_outreach_daily:${wsSlug}:${new Date().toISOString().slice(0, 10)}`;
  const quota = (await kvGetJson(env, dayKey, { count: 0 })) || { count: 0 };
  const currentCount = Number(quota.count || 0);
  if (currentCount >= dailyLimit) {
    return { status: 429, payload: { ok: false, error: 'OUTREACH_DAILY_LIMIT_EXCEEDED', limit: dailyLimit } };
  }

  const deliveryStatus = await dispatchOutboundReply({
    enquiry: {
      id: 'OUTREACH',
      wsSlug,
      subject,
      sender: { email: toEmail },
    },
    replyBody: message,
    kvGetJson,
    env,
  });

  const nextSent = currentCount + 1;
  await kvPutJson(env, dayKey, { count: nextSent }, { expirationTtl: 172800 });

  const rec = {
    id: 'MAIL-' + Date.now().toString(36).toUpperCase(),
    wsSlug,
    toEmail,
    company,
    firstName,
    segment,
    subject,
    message,
    deliveryStatus,
    step: Number(body.step || 1),
    sentAt: new Date().toISOString(),
  };

  const list = (await kvGetJson(env, 'outreach:index', [])) || [];
  list.unshift(rec);
  await kvPutJson(env, 'outreach:index', list.slice(0, 300));
  return { status: 200, payload: { ok: true, mail: rec, dailySent: nextSent, dailyLimit } };
}

export async function suppressOutreachRecipient({ wsSlug = 'default', email, kvGetJson, kvPutJson, env = {} }) {
  const normalized = stripCrlf(cleanStr(email, 160)).toLowerCase();
  if (!normalized || !EMAIL_RE.test(normalized)) {
    return { status: 400, payload: { ok: false, error: 'INVALID_EMAIL' } };
  }
  const key = `ws_outreach_suppressed:${wsSlug}`;
  const existing = (await kvGetJson(env, key, [])) || [];
  const next = Array.from(new Set([...(Array.isArray(existing) ? existing : []), normalized]));
  await kvPutJson(env, key, next);
  return { status: 200, payload: { ok: true, suppressed: normalized, count: next.length } };
}

export async function listOutreachMessages({ kvGetJson, env = {} }) {
  const list = (await kvGetJson(env, 'outreach:index', [])) || [];
  return { status: 200, payload: { ok: true, messages: list } };
}

function decodeHtmlEntities(str) {
  return String(str ?? '')
    .replace(/&amp;/gi, '&')
    .replace(/&ndash;/gi, '\u2013')
    .replace(/&mdash;/gi, '\u2014')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 ? String.fromCodePoint(cp) : '';
    });
}

function escMdCell(val) {
  return String(val ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function truncateAtWordBoundary(val, maxLen = 240) {
  const s = String(val ?? '').trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen - 3);
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = lastSpace > Math.floor(maxLen * 0.5) ? cut.slice(0, lastSpace) : cut;
  return `${trimmed.replace(/[&,:\-;/\s]+$/, '')}...`;
}

/**
 * SSRF-safe URL Policy & Product Catalog Inspector for Block 3 (Catalogs & URL Policies).
 */
export async function inspectProductUrlForPolicies({
  productUrl,
  region = 'all',
  clientName = '',
  legalEntity = '',
  grievanceEmail = '',
  billingModel = '',
} = {}) {
  const check = validateHttpsBaseUrl(productUrl);
  if (!check.ok) {
    return { status: 400, payload: { ok: false, code: 'INVALID_PRODUCT_URL', error: check.error || 'Provide a valid public HTTPS product URL.' } };
  }
  const safeUrl = check.baseUrl;
  const host = check.hostname || new URL(safeUrl).hostname;
  const dnsCheck = await verifyPublicDnsResolution(host);
  if (!dnsCheck.ok) {
    return { status: 400, payload: { ok: false, code: 'INVALID_PRODUCT_URL', error: dnsCheck.error } };
  }
  const brand = cleanStr(clientName || host.replace(/^www\./, '').split('.')[0] || 'Product', 80);
  const reg = String(region || 'all').toLowerCase();

  let pageTitle = `${brand} Product & Platform`;
  let metaDesc = `Official product catalog and compliance documentation for ${brand}.`;
  let signals = { hasAuth: true, hasEmailForm: true, hasPayments: false, hasCookies: true, hasJsonLdProduct: false, hasCreditsModel: false };
  let contactEmails = [];
  let thirdPartyScripts = [];
  let detectedEntity = cleanStr(legalEntity || '', 90);
  let fetched = false;

  try {
    const res = await fetch(safeUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'User-Agent': 'DocKernel-Policy-Inspector/2.5' },
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined,
    });
    if (res.type === 'opaqueredirect' || [301, 302, 303, 307, 308].includes(res.status)) {
      return {
        status: 400,
        payload: {
          ok: false,
          error: 'REDIRECT_NOT_ALLOWED',
          message: 'Upstream redirects are blocked for SSRF protection.',
        },
      };
    }
    if (res?.ok) {
      const rawText = await res.text();
      const html = rawText.slice(0, 512 * 1024); // Bounded 512 KB read
      fetched = true;
      const tMatch = html.match(/<title[^>]*>([^<]{1,200})<\/title>/i);
      if (tMatch?.[1]) pageTitle = cleanStr(decodeHtmlEntities(tMatch[1]).replace(/\s+/g, ' '), 140);
      const dMatch =
        html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,400})["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']{1,400})["'][^>]+name=["']description["']/i) ||
        html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']{1,400})["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']{1,400})["'][^>]+property=["']og:description["']/i);
      if (dMatch?.[1]) metaDesc = truncateAtWordBoundary(decodeHtmlEntities(dMatch[1]).replace(/\s+/g, ' '), 240);
      const mailMatches = Array.from(html.matchAll(/href=["']mailto:([^"'?#\s>]+)/gi))
        .map((m) => cleanStr(m[1], 120).toLowerCase())
        .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
      contactEmails = Array.from(new Set(mailMatches)).slice(0, 10);
      const scriptHosts = [];
      for (const sm of html.matchAll(/<script[^>]+src=["'](https?:\/\/[^"'\s>]+)["']/gi)) {
        try {
          const sh = new URL(sm[1]).hostname.toLowerCase();
          if (sh && sh !== host.toLowerCase()) scriptHosts.push(sh);
        } catch {}
      }
      for (const lm of html.matchAll(/<link[^>]+rel=["'](?:preconnect|dns-prefetch)["'][^>]+href=["'](https?:\/\/[^"'\s>]+)["']/gi)) {
        try {
          const lh = new URL(lm[1]).hostname.toLowerCase();
          if (lh && lh !== host.toLowerCase()) scriptHosts.push(lh);
        } catch {}
      }
      if (/razorpay/i.test(html)) scriptHosts.push('api.razorpay.com');
      if (/stripe/i.test(html)) scriptHosts.push('api.stripe.com');
      if (/clarity\.ms/i.test(html)) scriptHosts.push('clarity.microsoft.com');
      if (/googletagmanager/i.test(html)) scriptHosts.push('www.googletagmanager.com');
      if (/gemini|generativelanguage/i.test(html)) scriptHosts.push('generativelanguage.googleapis.com');
      thirdPartyScripts = Array.from(new Set(scriptHosts)).slice(0, 15);
      if (!detectedEntity) {
        const jsonLdEnt = html.match(/"legalName"\s*:\s*"([^"]{2,90})"/i);
        const entMatch = html.match(/([A-Z][A-Za-z0-9\s&.-]{2,60}\s(?:Private Limited|Pvt\.?\s*Ltd\.?|LLP|LLC|Inc\.))/);
        if (jsonLdEnt?.[1]) detectedEntity = cleanStr(decodeHtmlEntities(jsonLdEnt[1]), 90);
        else if (entMatch?.[1]) detectedEntity = cleanStr(entMatch[1].replace(/\s+/g, ' '), 90);
      }
      signals = {
        hasAuth: /login|sign in|password|oauth|sso/i.test(html),
        hasEmailForm: /type=["']email["']|newsletter|contact|enquiry/i.test(html),
        hasPayments: /stripe|razorpay|checkout|pricing|billing|cart/i.test(html),
        hasCookies: /cookie|consent|analytics|gtag/i.test(html),
        hasJsonLdProduct: /schema\.org\/Product|application\/ld\+json/i.test(html),
        hasCreditsModel: billingModel === 'credits' || (billingModel !== 'subscription' && /credits?|wallet|recharge|top-up|pay-per/i.test(html)),
        viewportZoomBlocked: /<meta[^>]+name=["']viewport["'][^>]+content=["'][^"']*(?:user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?:\.0)?(?:\s*,|\s*["']))/i.test(html),
        hasH1: /<h1[\s>]/i.test(html),
      };
    }
  } catch {
    // Offline or blocked origin falls back cleanly to hostname-seeded policy drafts
  }

  const regionClauses =
    reg === 'dpdp' ? 'India Digital Personal Data Protection (DPDP) Act' :
    reg === 'gdpr' ? 'EU General Data Protection Regulation (GDPR)' :
    reg === 'ccpa' ? 'California Consumer Privacy Act (CCPA/CPRA)' :
    'GDPR, India DPDP Act, and CCPA/CPRA';

  if (billingModel === 'credits') signals.hasCreditsModel = true;
  else if (billingModel === 'subscription') signals.hasCreditsModel = false;

  const today = new Date().toISOString().slice(0, 10);
  const safeTitleCell = escMdCell(pageTitle);
  const safeUrlCell = escMdCell(safeUrl);
  const entityCell = detectedEntity ? `\n| Legal Entity | ${escMdCell(detectedEntity)} |` : '';
  const resolvedGrievance = cleanStr(grievanceEmail || contactEmails.find((e) => /^info@/i.test(e)) || contactEmails[0] || `privacy@${host.replace(/^www\./, '')}`, 120);
  const contactLine = contactEmails.length > 0 ? `\n- **Grievance & Privacy Contact:** ${contactEmails.join(', ')}` : '';
  const scriptLine = thirdPartyScripts.length > 0 ? `\n- **Subprocessors & Scripts:** ${thirdPartyScripts.join(', ')}` : '';
  const dpdpGrievanceSection = reg === 'dpdp'
    ? `\n\n### DPDP Act 2023 Grievance Officer\n\n- **Data Fiduciary:** ${detectedEntity || brand}\n- **Grievance Email:** \`${resolvedGrievance}\`\n- **Response SLA:** Acknowledge DPDP requests promptly.`
    : '';
  const refundBullet = signals.hasCreditsModel
    ? '- **Credits & Refunds:** Unused prepaid credits and failed-generation debits follow the published wallet recharge refund policy via support.'
    : '- **Refunds & Cancellations:** Customers can cancel before renewal and request prorated review via support.';
  const cookieConsentSnippet = `<script src="https://techwrittech.com/cookie-consent.js" data-region="${reg}" data-brand="${brand.replace(/"/g, '&quot;')}" defer></script>`;

  const privacyMdx = `---\ntitle: "${brand} Privacy, Cookie & Data Policy"\nguideId: "06-privacy-data-policy"\nversion: "v2.5.0"\nlastUpdated: "${today}"\naudience: "Customers, Legal & Compliance"\npresets: ["ecommerce", "saas-api"]\n---\n\n## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Product | ${safeTitleCell} |${entityCell}\n| Source URL | ${safeUrlCell} |\n| Frameworks | ${regionClauses} |\n\n## Data Collection & Cookie Consent\n\n${brand} processes only the minimum operational data needed to deliver ${pageTitle}.\n\n- **Account & Contact Forms:** ${signals.hasEmailForm ? 'Email and contact inputs detected on public forms.' : 'Minimal operational contact metadata.'}\n- **Authentication:** ${signals.hasAuth ? 'Session tokens stay encrypted in transit and at rest.' : 'Public read-only catalog access.'}\n- **Cookies & Telemetry:** ${signals.hasCookies ? 'Essential session cookies and opt-in analytics only.' : 'Zero third-party tracking cookies.'}${contactLine}${scriptLine}${dpdpGrievanceSection}\n\n## Retention & User Rights\n\nUsers can request export, correction, or deletion of personal records under ${regionClauses}.\n\n## Compliance\n\n${brand} audits cookie consent and privacy controls under ${regionClauses}.\n\n### Drop-In Cookie Consent Banner (CMP)\n\n\`\`\`html\n${cookieConsentSnippet}\n\`\`\`\n\n## Related Navigation\n\n- [Security, SLA & Refund Policy](./07-security-auth-compliance.mdx)\n- [Product Catalog & User Guide](./08-product-user-guide.mdx)\n- [Terms, DPA & Acceptable Use](./14-terms-dpa-aup.mdx)\n`;

  const securityMdx = `---\ntitle: "${brand} Security, SLA & Refund Policy"\nguideId: "07-security-auth-compliance"\nversion: "v2.5.0"\nlastUpdated: "${today}"\naudience: "Security, Procurement & Customers"\npresets: ["ecommerce", "saas-api"]\n---\n\n## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Product | ${safeTitleCell} |\n| Target URL | ${safeUrl} |\n| Payments Detected | ${signals.hasPayments ? 'Yes (PCI-DSS tokenized)' : 'No direct card storage'} |\n\n## Authentication\n\n${brand} protects user accounts with encrypted sessions and scoped API tokens.\n\n## Access Control\n\nAll traffic to ${safeUrl} enforces TLS 1.2+ transport encryption, role checks, and strict SSRF boundaries.\n\n## Compliance\n\n- **Target Availability:** 99.9% monthly uptime SLA.\n${refundBullet}\n\n## Related Navigation\n\n- [Privacy & Data Policy](./06-privacy-data-policy.mdx)\n- [Terms, DPA & Acceptable Use](./14-terms-dpa-aup.mdx)\n`;

  const catalogMdx = `---\ntitle: "${brand} Product Catalog & Guide"\nguideId: "08-product-user-guide"\nversion: "v2.5.0"\nlastUpdated: "${today}"\naudience: "Customers & Onboarding Teams"\npresets: ["ecommerce", "all-purpose"]\n---\n\n## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Catalog Title | ${safeTitleCell} |\n| Live URL | ${safeUrl} |\n| Schema.org Product | ${signals.hasJsonLdProduct ? 'Detected' : 'Standard Web Catalog'} |\n\n## Getting Started\n\nOpen ${safeUrl} to browse ${brand} plans and start onboarding.\n\n## Key Capabilities\n\n${metaDesc}\n\n## Workflows\n\n1. Open ${safeUrl} to browse ${brand} offerings.\n2. Review [Privacy & Data Policy](./06-privacy-data-policy.mdx) and [Terms, DPA & AUP](./14-terms-dpa-aup.mdx).\n\n## Limits\n\nUsage quotas and API rate limits apply per active plan tier.\n\n## Related Navigation\n\n- [Privacy & Data Policy](./06-privacy-data-policy.mdx)\n`;

  const termsBillingLine = signals.hasCreditsModel
    ? '- **Billing & Digital Credits:** Prepaid credit packs and pay-per-output usage follow published wallet recharge terms; failed-generation debits are reviewed via support.'
    : '- **Subscriptions & Store Channels:** Web checkouts (Stripe/Razorpay) and mobile store subscriptions (Google Play / App Store) renew and cancel per each store’s billing terms; one-time digital downloads are licensed for personal or internal business use.';
  const subprocSummary = thirdPartyScripts.length > 0
    ? ` Authorized subprocessors detected on ${host} include: ${thirdPartyScripts.join(', ')}.`
    : '';
  const wcagWarnings = [];
  if (signals.viewportZoomBlocked) wcagWarnings.push('Viewport meta disables pinch-to-zoom (user-scalable=no or maximum-scale=1); remove to satisfy WCAG 2.1 AA 1.4.4.');
  if (fetched && !signals.hasH1) wcagWarnings.push('No <h1> landmark detected in initial HTML; ensure one descriptive <h1> per guide/page.');
  const wcagAuditLine = wcagWarnings.length > 0
    ? `\n- **Live Audit Findings:** ${wcagWarnings.join(' ')}`
    : '\n- **Live Audit Findings:** Zero viewport zoom-lock or missing-heading blockers detected.';

  const termsDpaMdx = `---\ntitle: "${brand} Terms, DPA, AUP & Accessibility"\nguideId: "14-terms-dpa-aup"\nversion: "v2.5.0"\nlastUpdated: "${today}"\naudience: "Customers, Legal & Procurement"\npresets: ["ecommerce", "saas-api"]\n---\n\n## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Product | ${safeTitleCell} |${entityCell}\n| Source URL | ${safeUrlCell} |\n| Frameworks | ${regionClauses} & WCAG 2.1 AA |\n\n## Terms of Service\n\nUse of ${pageTitle} (${detectedEntity || brand}) follows applicable law and these core service terms:\n\n- **Eligibility & Accounts:** Account holders must provide accurate contact details and keep credentials, API keys, and workspace invites confidential.\n${termsBillingLine}\n- **Intellectual Property:** ${brand} retains ownership of platform templates and digital catalog assets; customers retain full ownership of their own submitted data and documents.\n- **Limitation of Liability:** Services are provided on an "as available" basis to the maximum extent permitted by applicable law.\n\n## Acceptable Use (AUP)\n\nUsers must not run abusive scraping, SSRF probing, credential stuffing, malware distribution, or unauthorized access attempts against ${host}.\n\n## Data Processing Addendum (DPA)\n\n${brand} processes customer data strictly on documented instructions under ${regionClauses}.${subprocSummary} Data export, correction, and deletion requests can be sent to \`${resolvedGrievance}\`.\n\n## Accessibility\n\n${brand} targets **WCAG 2.1 AA** accessibility across public pages, keyboard navigation, screen-reader landmarks, and mobile layouts.\n\n- **Accessibility Support Contact:** Report any barrier to \`${resolvedGrievance}\` for prompt remediation.${wcagAuditLine}\n\n## Related Navigation\n\n- [Privacy & Data Policy](./06-privacy-data-policy.mdx)\n- [Security, SLA & Refund Policy](./07-security-auth-compliance.mdx)\n- [Product Catalog & User Guide](./08-product-user-guide.mdx)\n`;

  return {
    status: 200,
    payload: {
      ok: true,
      url: safeUrl,
      brand,
      pageTitle,
      metaDesc,
      region: reg,
      fetched,
      signals,
      contactEmails,
      thirdPartyScripts,
      detectedEntity,
      cookieConsentSnippet,
      accessibilityAudit: { wcagTarget: 'WCAG 2.1 AA', warnings: wcagWarnings },
      screenshotsCaptured: 0,
      screenshotMode: `run npx dockernel crawl ${safeUrl} locally for PNGs`,
      drafts: {
        'docs/06-privacy-data-policy.mdx': autoFormatAndFixDoc(privacyMdx, { docBlock: 'catalog-policies', clientName: brand, liveUrl: safeUrl }),
        'docs/07-security-auth-compliance.mdx': autoFormatAndFixDoc(securityMdx, { docBlock: 'catalog-policies', clientName: brand, liveUrl: safeUrl }),
        'docs/08-product-user-guide.mdx': autoFormatAndFixDoc(catalogMdx, { docBlock: 'catalog-policies', clientName: brand, liveUrl: safeUrl }),
        'docs/14-terms-dpa-aup.mdx': autoFormatAndFixDoc(termsDpaMdx, { docBlock: 'catalog-policies', clientName: brand, liveUrl: safeUrl }),
      },
    },
  };
}

function sanitizeNoteText(val, maxLen = 1200) {
  const noHtml = String(val ?? '').replace(/<[^>]*>/g, '').trim().slice(0, maxLen);
  return redactSensitiveData(noHtml).redacted;
}

export async function listClientNotes({ wsSlug = 'default', kvGetJson, env = {} }) {
  const wsCheck = normalizeStrictWsSlug(wsSlug);
  if (!wsCheck.ok) return { status: 400, payload: { ok: false, code: wsCheck.code, error: wsCheck.error } };
  const notes = (await kvGetJson(env, `ws_client_notes:${wsCheck.wsSlug}`, [])) || [];
  return { status: 200, payload: { ok: true, wsSlug: wsCheck.wsSlug, notes: Array.isArray(notes) ? notes : [] } };
}

export async function createClientNote({ wsSlug = 'default', body = {}, kvGetJson, kvPutJson, env = {} }) {
  const wsCheck = normalizeStrictWsSlug(wsSlug);
  if (!wsCheck.ok) return { status: 400, payload: { ok: false, code: wsCheck.code, error: wsCheck.error } };
  const noteText = sanitizeNoteText(body.noteText || body.note || '', 1200);
  if (!noteText) {
    return { status: 400, payload: { ok: false, code: 'MISSING_NOTE', error: 'Note text is required.' } };
  }
  const note = {
    id: 'NOTE-' + Date.now().toString(36).toUpperCase(),
    wsSlug: wsCheck.wsSlug,
    guideSlug: sanitizeNoteText(body.guideSlug || '01-overview.mdx', 120),
    sectionTitle: sanitizeNoteText(body.sectionTitle || 'General', 140),
    noteText,
    authorRole: sanitizeNoteText(body.authorRole || 'Client', 60),
    createdAt: new Date().toISOString(),
  };
  const key = `ws_client_notes:${wsCheck.wsSlug}`;
  const existing = (await kvGetJson(env, key, [])) || [];
  const next = [note, ...(Array.isArray(existing) ? existing : [])].slice(0, 200);
  await kvPutJson(env, key, next);
  return { status: 201, payload: { ok: true, note, notes: next } };
}
