/**
 * Contact Us / Enquiry Queue, Threaded Replies, Follow-Up Scheduler & Outbound Dispatch
 * Shared by Cloudflare Worker (DOCKERNEL_KV) and local Studio server.
 */
import { validateHttpsBaseUrl } from './tickets.mjs';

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
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [enquiry.sender?.email].filter(Boolean),
          subject: `Re: ${enquiry.subject} [${enquiry.id}]`,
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
    try {
      const r = await fetch(check.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'enquiry.reply',
          id: enquiry.id,
          to: enquiry.sender?.email,
          subject: enquiry.subject,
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
