/**
 * Scale-Tier Server-Side RBAC Policy Engine for DocKernel Edge Worker.
 * Canonical roles: Admin, Technical Lead, Technical Writer, Reviewer, Client.
 */

export const STRICT_WS_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

/**
 * Validate and normalize workspace/tenant slug to prevent KV key prefix or path traversal.
 */
export function normalizeStrictWsSlug(rawSlug) {
  if (rawSlug === undefined || rawSlug === null || String(rawSlug).trim() === '') {
    return { ok: true, wsSlug: 'default' };
  }
  const slug = String(rawSlug).trim().toLowerCase();
  if (!STRICT_WS_SLUG_RE.test(slug) || slug.includes('..')) {
    return { ok: false, status: 400, code: 'INVALID_WORKSPACE_SLUG', error: 'Workspace slug must match ^[a-z0-9][a-z0-9-]{0,62}$.' };
  }
  return { ok: true, wsSlug: slug };
}

export const CANONICAL_ROLES = [
  'Admin',
  'Technical Lead',
  'Technical Writer',
  'Reviewer',
  'Product Owner',
  'Manager',
  'Client',
];

const ROLE_ALIASES = new Map([
  ['admin', 'Admin'],
  ['owner', 'Admin'],
  ['technical lead', 'Technical Lead'],
  ['tech lead', 'Technical Lead'],
  ['lead', 'Technical Lead'],
  ['technical writer', 'Technical Writer'],
  ['writer', 'Technical Writer'],
  ['editor', 'Technical Writer'],
  ['reviewer', 'Reviewer'],
  ['qa', 'Reviewer'],
  ['product owner', 'Product Owner'],
  ['po', 'Product Owner'],
  ['manager', 'Manager'],
  ['delivery manager', 'Manager'],
  ['client', 'Client'],
  ['viewer', 'Client'],
]);

const FULL_ACCESS_EMAILS = new Set(['ranganathpaveda@gmail.com']);

/**
 * Normalize a role string or alias to one of the 5 canonical roles.
 * Returns null if empty or unrecognized.
 */
export function normalizeRole(rawRole) {
  const key = String(rawRole || '').trim().toLowerCase();
  if (!key) return null;
  return ROLE_ALIASES.get(key) || null;
}

/**
 * Endpoint -> allowed canonical roles map.
 * Returns null for endpoints that do not require role-gated RBAC.
 */
export function getRequiredRolesForEndpoint(pathname, method = 'GET') {
  const m = String(method || 'GET').toUpperCase();

  // Admin-only workspace governance, tokens, SSO, custom domains, invites
  if (
    pathname === '/api/workspace/invite' ||
    pathname === '/api/workspace/invite/revoke' ||
    pathname === '/api/workspace/custom-domain/verify' ||
    (pathname === '/api/workspace/sso' && m === 'POST') ||
    (pathname === '/api/workspace/tokens' && (m === 'POST' || m === 'DELETE')) ||
    (pathname === '/api/workspace/policy' && m === 'POST')
  ) {
    return ['Admin'];
  }

  // Release & deliverable lifecycle governance
  if (
    pathname === '/api/workspace/release' ||
    pathname === '/api/workspace/revoke' ||
    pathname === '/api/workspace/rollback' ||
    pathname === '/api/workspace/deliverable/republish' ||
    pathname === '/api/workspace/deliverable/rollback' ||
    pathname === '/api/workspace/deliverable/revoke'
  ) {
    return ['Admin', 'Technical Lead'];
  }

  // Authoring & workspace state mutation
  if (
    (pathname === '/api/workspace/file' && m === 'POST') ||
    (pathname === '/api/workspace/state' && m === 'POST') ||
    (pathname === '/api/workspace/client-profile' && m === 'POST') ||
    (pathname === '/api/workspace/product-guide/sync' && m === 'POST') ||
    (pathname === '/api/studio/render-4k-visual' && m === 'POST') ||
    (pathname === '/api/studio/generate-visual' && m === 'POST') ||
    (pathname === '/api/studio/inspect-url' && m === 'POST') ||
    (pathname === '/api/studio/generate-pack' && m === 'POST') ||
    pathname === '/api/workspace/generate' ||
    pathname === '/api/workspace/restore' ||
    pathname === '/api/workspace/style' ||
    pathname === '/api/workspace/translate'
  ) {
    return ['Admin', 'Technical Lead', 'Technical Writer'];
  }

  // Review & multi-signer approval
  if (
    (pathname === '/api/workspace/review' && m === 'POST') ||
    pathname === '/api/workspace/approve-chain' ||
    (pathname === '/api/enquiries' && m === 'GET') ||
    (/^\/api\/enquiries\/[^/]+$/.test(pathname) && m === 'PATCH') ||
    /^\/api\/enquiries\/[^/]+\/(?:reply|followup)$/.test(pathname) ||
    pathname === '/api/admin/mailbox' ||
    pathname === '/api/admin/outreach' ||
    pathname === '/api/admin/outreach/send' ||
    pathname === '/api/outreach/suppress'
  ) {
    return ['Admin', 'Technical Lead', 'Reviewer'];
  }

  // Client portal actions & ticket dispatch
  if (
    pathname === '/api/workspace/deliverable/accept' ||
    pathname === '/api/workspace/feedback' ||
    pathname === '/api/workspace/change-request' ||
    pathname === '/api/workspace/client-notes' ||
    pathname === '/api/workspace/translate' ||
    pathname === '/api/workspace/insights/track' ||
    pathname === '/api/workspace/learning/zero-search' ||
    pathname === '/api/workspace/threads' ||
    pathname === '/api/workspace/threads/messages' ||
    pathname === '/api/workspace/audit-ledger' ||
    pathname === '/api/integrations/tickets' ||
    pathname === '/api/workspace/billing/client-invoices/checkout' ||
    pathname === '/api/workspace/billing/client-invoices/pay'
  ) {
    return ['Admin', 'Technical Lead', 'Technical Writer', 'Reviewer', 'Product Owner', 'Manager', 'Client'];
  }

  if (pathname === '/api/workspace/billing/gateway' || pathname === '/api/workspace/billing/client-invoices') {
    return ['Admin', 'Technical Lead', 'Manager'];
  }

  if (
    pathname === '/api/workspace/threads/apply-automation' ||
    pathname === '/api/workspace/learning/style-memory' ||
    pathname === '/api/workspace/learning/draft-faq' ||
    pathname === '/api/workspace/learning/scaffold-telemetry' ||
    pathname === '/api/workspace/watchers' ||
    pathname === '/api/workspace/watchers/run' ||
    pathname === '/api/integrations/pull' ||
    pathname === '/api/integrations/github-pr' ||
    pathname === '/api/workspace/verify-claims' ||
    pathname === '/api/workspace/diff-preview' ||
    pathname === '/api/workspace/webhooks' ||
    pathname === '/api/workspace/export-spec' ||
    pathname === '/api/workspace/output-targets' ||
    pathname === '/api/workspace/output-targets/dispatch' ||
    pathname === '/api/workspace/auto-qa'
  ) {
    if (pathname === '/api/workspace/output-targets' && m === 'GET') {
      return CANONICAL_ROLES;
    }
    return ['Admin', 'Technical Lead', 'Technical Writer', 'Reviewer', 'Product Owner', 'Manager'];
  }

  return null;
}

/**
 * Resolve caller role from explicit header, body, or workspace member map.
 */
export function resolveCallerRole({ request, body = {}, state = {}, members = [] } = {}) {
  const headerRole = request?.headers?.get('x-dockernel-role') || request?.headers?.get('x-workspace-role');
  const explicit = normalizeRole(headerRole || body?.callerRole || body?.actorRole);
  if (explicit) return { role: explicit, source: 'header_or_body' };

  const email = String(
    request?.headers?.get('x-dockernel-email') ||
    request?.headers?.get('x-admin-email') ||
    body?.email ||
    ''
  ).trim().toLowerCase();

  if (email && FULL_ACCESS_EMAILS.has(email)) {
    return { role: 'Admin', source: 'owner_email' };
  }

  if (email && state?.rbac?.roles && typeof state.rbac.roles === 'object') {
    const mapped = normalizeRole(state.rbac.roles[email]);
    if (mapped) return { role: mapped, source: 'ws_state.rbac' };
  }

  if (email && Array.isArray(members)) {
    const member = members.find((m) => String(m?.email || '').trim().toLowerCase() === email && m?.status !== 'revoked');
    const mapped = normalizeRole(member?.role);
    if (mapped) return { role: mapped, source: 'ws_members' };
  }

  return { role: null, source: 'anonymous' };
}

/**
 * Evaluate Scale-tier server-side RBAC for a request.
 * Enforces strictly when:
 * - Workspace plan is `scale` AND (`state.enforceRbac !== false` when caller role/rbac is configured, or `state.enforceRbac === true`), OR
 * - Caller explicitly supplies `x-dockernel-role` / `x-workspace-role` header.
 */
export function evaluateWorkspaceRbac({ pathname, method, request, body = {}, state = {}, members = [] }) {
  const requiredRoles = getRequiredRolesForEndpoint(pathname, method);
  if (!requiredRoles) {
    return { allowed: true, enforced: false, role: null, requiredRoles: null };
  }

  const plan = String(state?.plan || 'trial').toLowerCase();
  const hasExplicitRoleHeader = Boolean(
    request?.headers?.get('x-dockernel-role') || request?.headers?.get('x-workspace-role')
  );
  const rbacConfigured = Boolean(
    state?.enforceRbac === true ||
    (plan === 'scale' && state?.rbac && Object.keys(state.rbac.roles || {}).length > 0)
  );

  if (!hasExplicitRoleHeader && !rbacConfigured) {
    return { allowed: true, enforced: false, role: null, requiredRoles };
  }

  const { role, source } = resolveCallerRole({ request, body, state, members });

  if (!role) {
    return {
      allowed: false,
      enforced: true,
      status: 403,
      code: 'RBAC_ROLE_REQUIRED',
      role: null,
      requiredRoles,
      error: `Scale-tier RBAC requires one of [${requiredRoles.join(', ')}] for ${pathname}.`,
    };
  }

  if (!requiredRoles.includes(role)) {
    return {
      allowed: false,
      enforced: true,
      status: 403,
      code: 'FORBIDDEN_ROLE',
      role,
      source,
      requiredRoles,
      error: `Role "${role}" is not permitted to access ${pathname}. Required: ${requiredRoles.join(', ')}.`,
    };
  }

  return { allowed: true, enforced: true, role, source, requiredRoles };
}

export const ALL_CAPABILITIES = [
  'workspace.read',
  'workspace.write',
  'roles.manage',
  'billing.manage',
  'secrets.manage',
  'guide.edit',
  'guide.sync',
  'verification.run',
  'visual.render',
  'release.signoff',
  'release.publish',
  'enquiry.read',
  'enquiry.reply',
  'client.notes.write',
  'thread.read.internal',
  'thread.write.internal',
  'thread.write.shared',
  'automation.apply',
];

export const ROLE_CAPABILITIES = {
  Admin: new Set(ALL_CAPABILITIES),
  'Technical Lead': new Set([
    'workspace.read', 'workspace.write', 'guide.edit', 'guide.sync',
    'verification.run', 'visual.render', 'release.signoff', 'release.publish',
    'enquiry.read', 'enquiry.reply', 'client.notes.write',
    'thread.read.internal', 'thread.write.internal', 'thread.write.shared', 'automation.apply',
  ]),
  'Technical Writer': new Set([
    'workspace.read', 'workspace.write', 'guide.edit', 'guide.sync',
    'verification.run', 'visual.render', 'client.notes.write',
    'thread.read.internal', 'thread.write.internal', 'thread.write.shared', 'automation.apply',
  ]),
  Reviewer: new Set([
    'workspace.read', 'verification.run', 'release.signoff',
    'enquiry.read', 'enquiry.reply', 'client.notes.write',
    'thread.read.internal', 'thread.write.internal', 'thread.write.shared',
  ]),
  'Product Owner': new Set([
    'workspace.read', 'guide.edit', 'release.signoff', 'client.notes.write',
    'thread.read.internal', 'thread.write.internal', 'thread.write.shared', 'automation.apply',
  ]),
  Manager: new Set([
    'workspace.read', 'billing.manage', 'enquiry.read', 'enquiry.reply', 'release.signoff', 'client.notes.write',
    'thread.read.internal', 'thread.write.internal', 'thread.write.shared', 'automation.apply',
  ]),
  Client: new Set([
    'workspace.read', 'client.notes.write', 'thread.write.shared',
  ]),
};

export const STUDIO_LAYOUT_PRESETS = {
  Admin: { id: 'governance', title: 'Workspace & Governance Studio' },
  'Technical Lead': { id: 'architecture', title: 'Architecture, Verification & Release Studio' },
  'Technical Writer': { id: 'authoring', title: 'Authoring, Multilingual & 4K Visual Studio' },
  Reviewer: { id: 'qa', title: 'QA, Compliance & Sign-Off Studio' },
  'Product Owner': { id: 'product-owner', title: 'Product Requests, Roadmap & Release Scope Studio' },
  Manager: { id: 'manager', title: 'Delivery Milestones, Invoices & Team Threads Studio' },
  Client: { id: 'client-review', title: 'Client-Scoped Review & Studio View' },
};

export function getRoleCapabilities(rawRole = 'Technical Lead') {
  const role = normalizeRole(rawRole) || 'Client';
  const caps = Array.from(ROLE_CAPABILITIES[role] || ROLE_CAPABILITIES.Client);
  return {
    role,
    studioPreset: STUDIO_LAYOUT_PRESETS[role] || STUDIO_LAYOUT_PRESETS.Client,
    capabilities: caps,
  };
}

export function requireRoleCapability(rawRole, capability) {
  const role = normalizeRole(rawRole) || 'Client';
  const allowed = ROLE_CAPABILITIES[role]?.has(capability) === true;
  if (!allowed) {
    return {
      ok: false,
      status: 403,
      error: 'RBAC_FORBIDDEN',
      capability,
      role,
    };
  }
  return { ok: true, role, capability };
}
