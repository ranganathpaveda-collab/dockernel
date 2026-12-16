/**
 * Contact Us / Enquiry Queue, Threaded Replies & Follow-Up Scheduler
 * Shared by Cloudflare Worker (DOCKERNEL_KV) and local Studio server.
 */

const VALID_PRODUCT_TYPES = new Set(['software', 'hardware', 'hybrid', 'general']);
const VALID_STATUSES = new Set(['new', 'in_progress', 'awaiting_reply', 'resolved']);
const VALID_CHANNELS = new Set(['internal_note', 'email_draft', 'portal_reply']);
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

  const globalList = (await kvGetJson(env, 'enquiries:global', [])) || [];
  globalList.unshift(record);
  await kvPutJson(env, 'enquiries:global', globalList.slice(0, 300));

  // Optional webhook notification if configured; never fail enquiry persistence
  if (env?.ENQUIRY_WEBHOOK_URL && typeof fetch === 'function') {
    try {
      await fetch(env.ENQUIRY_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'enquiry.created', id, wsSlug, productType, subject, createdAt: now }),
      });
    } catch {}
  }

  return {
    status: 201,
    payload: { ok: true, enquiryId: id, status: 'new', createdAt: now },
  };
}

/**
 * List enquiries for Avana Nanban Admin with filtering & summary counts.
 */
export async function listEnquiries({ wsSlug = '', status = '', productType = '', q = '', kvGetJson, env = {} }) {
  const key = wsSlug && wsSlug !== 'all' ? `ws_enquiries:${wsSlug}` : 'enquiries:global';
  const all = (await kvGetJson(env, key, [])) || [];

  const nowMs = Date.now();
  const hasDueFollowUp = (e) =>
    Array.isArray(e.followUps) &&
    e.followUps.some((f) => !f.completed && (!f.dueAt || Date.parse(f.dueAt) <= nowMs + 86400000));

  const summary = {
    total: all.length,
    new: all.filter((e) => e.status === 'new').length,
    followUpDue: all.filter((e) => e.status !== 'resolved' && hasDueFollowUp(e)).length,
    resolved: all.filter((e) => e.status === 'resolved').length,
  };

  let filtered = all;
  if (status === 'follow_up_due') {
    filtered = filtered.filter((e) => e.status !== 'resolved' && hasDueFollowUp(e));
  } else if (status && VALID_STATUSES.has(status)) {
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
  const globalList = (await kvGetJson(env, 'enquiries:global', [])) || [];
  let updated = null;
  const nextGlobal = globalList.map((e) => {
    if (e.id === id) {
      updated = updater(e);
      return updated;
    }
    return e;
  });
  if (!updated) return null;

  await kvPutJson(env, 'enquiries:global', nextGlobal);
  const wsKey = `ws_enquiries:${updated.wsSlug || 'default'}`;
  const wsList = (await kvGetJson(env, wsKey, [])) || [];
  const nextWs = wsList.map((e) => (e.id === id ? updated : e));
  await kvPutJson(env, wsKey, nextWs);
  return updated;
}

/**
 * Append a threaded reply and update enquiry status.
 */
export async function replyToEnquiry({ id, body = {}, kvGetJson, kvPutJson, env = {} }) {
  const replyBody = cleanStr(body.body || body.message, 4000);
  if (!replyBody) {
    return { status: 400, payload: { ok: false, error: 'Reply body is required.' } };
  }
  const channel = VALID_CHANNELS.has(body.channel) ? body.channel : 'portal_reply';
  const nextStatus = VALID_STATUSES.has(body.status) ? body.status : 'awaiting_reply';
  const reply = {
    id: 'REP-' + Math.random().toString(16).slice(2, 8).toUpperCase(),
    author: cleanStr(body.author || 'Avana Nanban Admin', 100),
    role: cleanStr(body.role || 'Admin', 50),
    channel,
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
      status: nextStatus,
      updatedAt: reply.sentAt,
      replies: [...(e.replies || []), reply],
    }),
  });

  if (!updated) {
    return { status: 404, payload: { ok: false, error: `Enquiry ${id} not found.` } };
  }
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
      return { ...e, status: nextStatus, updatedAt: now, followUps };
    },
  });

  if (!updated) {
    return { status: 404, payload: { ok: false, error: `Enquiry ${id} not found.` } };
  }
  return { status: 200, payload: { ok: true, enquiry: updated } };
}
