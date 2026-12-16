/**
 * Transactional D1 Persistence + KV/Memory Fallback for Threads, Snapshots, Automations & Audit Ledger.
 */
import { redactSensitiveData } from './redactor.mjs';

const MEM_STORE = new Map();

async function fallbackGet(env, kvGetJson, key, fallback) {
  if (typeof kvGetJson === 'function') {
    const val = await kvGetJson(env, key, null);
    if (val !== null && val !== undefined) return val;
  }
  return MEM_STORE.has(key) ? MEM_STORE.get(key) : fallback;
}

async function fallbackPut(env, kvPutJson, key, value) {
  MEM_STORE.set(key, value);
  if (typeof kvPutJson === 'function') {
    await kvPutJson(env, key, value);
  }
}

export async function appendAuditLedger({ wsSlug, category, actorRole, action, details = {}, env = {}, kvGetJson, kvPutJson }) {
  const id = 'AUD-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(16).slice(2, 6).toUpperCase();
  const createdAt = new Date().toISOString();
  const safeJson = redactSensitiveData(JSON.stringify(details || {})).redacted;

  if (env?.DB && typeof env.DB.prepare === 'function') {
    await env.DB
      .prepare('INSERT INTO workspace_audit_ledger (id, ws_slug, category, actor_role, action, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, wsSlug, String(category || 'general'), String(actorRole || 'System'), String(action || 'event'), safeJson, createdAt)
      .run();
    return { id, wsSlug, category, actorRole, action, details: JSON.parse(safeJson), createdAt, storageBackend: 'd1' };
  }

  const key = `ws_audit_ledger:${wsSlug}`;
  const list = (await fallbackGet(env, kvGetJson, key, [])) || [];
  const entry = { id, wsSlug, category, actorRole, action, details: JSON.parse(safeJson), createdAt };
  const next = [entry, ...(Array.isArray(list) ? list : [])].slice(0, 200);
  await fallbackPut(env, kvPutJson, key, next);
  return { ...entry, storageBackend: typeof kvPutJson === 'function' && env?.DOCKERNEL_KV ? 'kv' : 'memory' };
}

export async function listAuditLedger({ wsSlug, limit = 50, env = {}, kvGetJson }) {
  if (env?.DB && typeof env.DB.prepare === 'function') {
    const res = await env.DB
      .prepare('SELECT id, ws_slug, category, actor_role, action, details_json, created_at FROM workspace_audit_ledger WHERE ws_slug = ? ORDER BY created_at DESC LIMIT ?')
      .bind(wsSlug, Math.min(200, Number(limit) || 50))
      .all();
    const rows = (res?.results || []).map((r) => ({
      id: r.id,
      wsSlug: r.ws_slug,
      category: r.category,
      actorRole: r.actor_role,
      action: r.action,
      details: (() => { try { return JSON.parse(r.details_json || '{}'); } catch { return {}; } })(),
      createdAt: r.created_at,
    }));
    return { entries: rows, storageBackend: 'd1' };
  }
  const key = `ws_audit_ledger:${wsSlug}`;
  const list = (await fallbackGet(env, kvGetJson, key, [])) || [];
  return {
    entries: (Array.isArray(list) ? list : []).slice(0, limit),
    storageBackend: typeof kvGetJson === 'function' && env?.DOCKERNEL_KV ? 'kv' : 'memory',
  };
}

export async function insertThreadMessage({ message, env = {}, kvGetJson, kvPutJson }) {
  const safeBody = redactSensitiveData(String(message.body || '')).redacted;
  const rec = {
    id: message.id || ('MSG-' + Date.now().toString(36).toUpperCase()),
    wsSlug: message.wsSlug || 'default',
    scope: message.scope === 'internal' ? 'internal' : 'client_shared',
    intent: message.intent || 'discussion',
    authorName: message.authorName || 'Team Member',
    authorRole: message.authorRole || 'Technical Lead',
    guideSlug: message.guideSlug || '01-overview.mdx',
    sectionRef: message.sectionRef || '',
    versionRef: message.versionRef || '',
    assetSlug: message.assetSlug || '',
    body: safeBody,
    createdAt: message.createdAt || new Date().toISOString(),
  };

  if (env?.DB && typeof env.DB.prepare === 'function') {
    await env.DB
      .prepare('INSERT INTO workspace_threads (id, ws_slug, scope, intent, author_name, author_role, guide_slug, section_ref, version_ref, asset_slug, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(rec.id, rec.wsSlug, rec.scope, rec.intent, rec.authorName, rec.authorRole, rec.guideSlug, rec.sectionRef, rec.versionRef, rec.assetSlug, rec.body, rec.createdAt)
      .run();
    return { message: rec, storageBackend: 'd1' };
  }

  const key = `ws_threads:${rec.wsSlug}`;
  const existing = (await fallbackGet(env, kvGetJson, key, [])) || [];
  const next = [rec, ...(Array.isArray(existing) ? existing : [])].slice(0, 300);
  await fallbackPut(env, kvPutJson, key, next);
  return { message: rec, storageBackend: typeof kvPutJson === 'function' && env?.DOCKERNEL_KV ? 'kv' : 'memory' };
}

export async function listThreadMessages({ wsSlug, scope = 'all', guideSlug = '', env = {}, kvGetJson }) {
  if (env?.DB && typeof env.DB.prepare === 'function') {
    const res = await env.DB
      .prepare('SELECT id, ws_slug, scope, intent, author_name, author_role, guide_slug, section_ref, version_ref, asset_slug, body, created_at FROM workspace_threads WHERE ws_slug = ? ORDER BY created_at DESC LIMIT 200')
      .bind(wsSlug)
      .all();
    let rows = (res?.results || []).map((r) => ({
      id: r.id,
      wsSlug: r.ws_slug,
      scope: r.scope,
      intent: r.intent,
      authorName: r.author_name,
      authorRole: r.author_role,
      guideSlug: r.guide_slug,
      sectionRef: r.section_ref,
      versionRef: r.version_ref,
      assetSlug: r.asset_slug,
      body: r.body,
      createdAt: r.created_at,
    }));
    if (scope && scope !== 'all') rows = rows.filter((m) => m.scope === scope);
    if (guideSlug) rows = rows.filter((m) => m.guideSlug === guideSlug);
    return { messages: rows, storageBackend: 'd1' };
  }

  const key = `ws_threads:${wsSlug}`;
  let list = (await fallbackGet(env, kvGetJson, key, [])) || [];
  if (!Array.isArray(list)) list = [];
  if (scope && scope !== 'all') list = list.filter((m) => m.scope === scope);
  if (guideSlug) list = list.filter((m) => m.guideSlug === guideSlug);
  return {
    messages: list,
    storageBackend: typeof kvGetJson === 'function' && env?.DOCKERNEL_KV ? 'kv' : 'memory',
  };
}

export async function saveThreadSnapshot({ wsSlug, scope = 'all', analysis, env = {}, kvPutJson }) {
  const updatedAt = new Date().toISOString();
  const safeJson = redactSensitiveData(JSON.stringify(analysis || {})).redacted;
  if (env?.DB && typeof env.DB.prepare === 'function') {
    await env.DB
      .prepare('INSERT OR REPLACE INTO workspace_thread_snapshots (ws_slug, scope, summary_json, updated_at) VALUES (?, ?, ?, ?)')
      .bind(wsSlug, scope, safeJson, updatedAt)
      .run();
    return { storageBackend: 'd1' };
  }
  await fallbackPut(env, kvPutJson, `ws_thread_snapshot:${wsSlug}:${scope}`, { summary: JSON.parse(safeJson), updatedAt });
  return { storageBackend: typeof kvPutJson === 'function' && env?.DOCKERNEL_KV ? 'kv' : 'memory' };
}

export async function recordAutomationApply({ wsSlug, proposalId, proposalType, targetGuide, appliedByRole, payload = {}, env = {}, kvGetJson, kvPutJson }) {
  const id = 'AUTO-' + Date.now().toString(36).toUpperCase();
  const createdAt = new Date().toISOString();
  const safeJson = redactSensitiveData(JSON.stringify(payload || {})).redacted;
  if (env?.DB && typeof env.DB.prepare === 'function') {
    await env.DB
      .prepare('INSERT INTO workspace_automation_log (id, ws_slug, proposal_id, proposal_type, target_guide, status, applied_by_role, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, wsSlug, proposalId, proposalType, targetGuide, 'applied', appliedByRole, safeJson, createdAt)
      .run();
    return { entry: { id, wsSlug, proposalId, proposalType, targetGuide, status: 'applied', appliedByRole, createdAt }, storageBackend: 'd1' };
  }
  const key = `ws_automation_log:${wsSlug}`;
  const list = (await fallbackGet(env, kvGetJson, key, [])) || [];
  const entry = { id, wsSlug, proposalId, proposalType, targetGuide, status: 'applied', appliedByRole, payload: JSON.parse(safeJson), createdAt };
  await fallbackPut(env, kvPutJson, key, [entry, ...(Array.isArray(list) ? list : [])].slice(0, 200));
  return { entry, storageBackend: typeof kvPutJson === 'function' && env?.DOCKERNEL_KV ? 'kv' : 'memory' };
}
