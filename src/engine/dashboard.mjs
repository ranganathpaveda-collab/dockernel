import path from 'node:path';
import crypto from 'node:crypto';
import { getDocsReviewStatus, getAuditLog, appendAuditEvent } from './governance.mjs';
import { lintDocumentation } from './compliance-linter.mjs';
import { loadOrgPolicy } from './policy-engine.mjs';
import { getOrgBillingAndGst, listClientInvoices, ROLE_WORKSPACES } from './billing-ledger.mjs';
import {
  listChangeRequests,
  getDiffPreview,
  getPortalConfig,
  getClientFeedback,
  listClientRetainers,
  listWorkspaces,
} from './enterprise-suite.mjs';
import { listVideoGuides } from './video-guides.mjs';
import { getLearningProfile, summarizeLearning } from './learning-engine.mjs';

import { readJsonSafe, writeJsonSafe } from './json-store.mjs';

export const INVITE_ROLES = [
  'Technical Writer',
  'Reviewer',
  'Technical Lead',
  'Manager',
  'Client',
];

/**
 * List all generated team/client invites from `.docos/invites.json`.
 * @param {string} rootDir
 */
export async function listInvites(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const invitesPath = path.join(resolvedRoot, '.docos', 'invites.json');
  const data = await readJsonSafe(invitesPath, { invites: [] });
  return Array.isArray(data.invites) ? data.invites : [];
}

/**
 * Create a role-scoped invite link for Technical Writers, Reviewers, Technical Leads, Managers, or Clients.
 * @param {{ rootDir: string, role: string, email?: string, expiresDays?: number|null, baseUrl?: string, createdBy?: string }} opts
 */
export async function createInviteLink(opts) {
  const resolvedRoot = path.resolve(opts.rootDir);
  const role = INVITE_ROLES.includes(opts.role) ? opts.role : null;
  if (!role) {
    throw new Error(`Invalid invite role "${opts.role}". Must be one of: ${INVITE_ROLES.join(', ')}`);
  }

  const token = `dk_inv_${crypto.randomBytes(12).toString('hex')}`;
  const now = new Date();
  const expiresDays = opts.expiresDays === null || opts.expiresDays === 0 ? null : Number(opts.expiresDays || 7);
  const expiresAt = expiresDays ? new Date(now.getTime() + expiresDays * 86400 * 1000).toISOString() : null;
  const baseUrl = (opts.baseUrl || 'https://studio.techwrittech.com').replace(/\/+$/, '');
  const inviteUrl = `${baseUrl}/invite?token=${encodeURIComponent(token)}&role=${encodeURIComponent(role)}`;

  const record = {
    id: crypto.randomBytes(6).toString('hex'),
    token,
    role,
    email: opts.email ? String(opts.email).trim() : null,
    expiresDays,
    expiresAt,
    createdAt: now.toISOString(),
    createdBy: opts.createdBy || 'Org Admin',
    status: 'active',
    inviteUrl,
  };

  const invitesPath = path.join(resolvedRoot, '.docos', 'invites.json');
  const data = await readJsonSafe(invitesPath, { invites: [] });
  const invites = Array.isArray(data.invites) ? data.invites : [];
  invites.unshift(record);
  await writeJsonSafe(invitesPath, { invites });

  await appendAuditEvent(resolvedRoot, {
    action: 'INVITE_CREATED',
    role,
    email: record.email,
    actor: record.createdBy,
    tokenPrefix: token.slice(0, 12),
  });

  return record;
}

/**
 * Revoke a published release version in `.docos/releases.json` and log an immutable audit event.
 * @param {string} rootDir
 * @param {string} version
 * @param {string} [actor]
 */
export async function revokeRelease(rootDir, version, actor = 'Org Admin') {
  const resolvedRoot = path.resolve(rootDir);
  if (!version || /[\\/]|\.\./.test(version)) {
    throw new Error('Invalid version tag');
  }
  const relPath = path.join(resolvedRoot, '.docos', 'releases.json');
  const history = await readJsonSafe(relPath, { currentVersion: null, releases: [] });
  const target = (history.releases || []).find((r) => r.version === version);
  if (!target) {
    throw new Error(`Release version "${version}" not found`);
  }

  target.status = 'revoked';
  target.revokedAt = new Date().toISOString();
  target.revokedBy = actor;

  if (history.currentVersion === version) {
    const active = (history.releases || []).filter((r) => r.status !== 'revoked');
    history.currentVersion = active.length ? active[active.length - 1].version : null;
  }

  await writeJsonSafe(relPath, history);
  await appendAuditEvent(resolvedRoot, {
    action: 'RELEASE_REVOKED',
    version,
    actor,
    currentVersion: history.currentVersion,
  });

  return {
    ok: true,
    version,
    currentVersion: history.currentVersion,
    release: target,
  };
}

/**
 * Record a client portal view for analytics in `.docos/analytics.json`.
 * @param {string} rootDir
 * @param {string} [version]
 * @param {string} [clientId]
 */
export async function recordPortalView(rootDir, version = 'latest', clientId = 'anonymous') {
  const resolvedRoot = path.resolve(rootDir);
  const analyticsPath = path.join(resolvedRoot, '.docos', 'analytics.json');
  const data = await readJsonSafe(analyticsPath, {
    totalViews: 0,
    byVersion: {},
    clients: [],
    lastViewedAt: null,
  });

  data.totalViews = Number(data.totalViews || 0) + 1;
  data.byVersion = data.byVersion || {};
  data.byVersion[version] = Number(data.byVersion[version] || 0) + 1;
  data.clients = Array.isArray(data.clients) ? data.clients : [];
  if (clientId && !data.clients.includes(clientId)) {
    data.clients.push(clientId);
  }
  data.lastViewedAt = new Date().toISOString();

  await writeJsonSafe(analyticsPath, data);
  return data;
}

/**
 * Aggregate complete organization dashboard state: KPIs, working docs, release governance,
 * invites, client analytics, and audit trail.
 * @param {string} rootDir
 */
export async function getDashboardState(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const [
    reviewStatus, lint, policy, history, invites, analytics, auditLog,
    orgBilling, clientInvoices, publishSchedule,
    changeRequests, diffPreview, portalConfig, feedback, retainers, workspaces, videoGuides, learningRaw,
  ] = await Promise.all([
    getDocsReviewStatus(resolvedRoot),
    lintDocumentation(resolvedRoot, 'all-purpose').catch(() => ({ score: 100, passed: true, issues: [] })),
    loadOrgPolicy(resolvedRoot),
    readJsonSafe(path.join(resolvedRoot, '.docos', 'releases.json'), { currentVersion: null, releases: [] }),
    listInvites(resolvedRoot),
    readJsonSafe(path.join(resolvedRoot, '.docos', 'analytics.json'), {
      totalViews: 0,
      byVersion: {},
      clients: [],
      byDoc: {},
      zeroResultSearches: [],
      lastViewedAt: null,
    }),
    getAuditLog(resolvedRoot),
    getOrgBillingAndGst(resolvedRoot),
    listClientInvoices(resolvedRoot),
    readJsonSafe(path.join(resolvedRoot, '.docos', 'publish-schedule.json'), {
      autoApproveReady: false,
      autoPublishOnApprove: false,
      scheduledAt: null,
      scheduledVersion: 'v2.4.1',
      selectedDocs: [],
    }),
    listChangeRequests(resolvedRoot),
    getDiffPreview(resolvedRoot),
    getPortalConfig(resolvedRoot),
    getClientFeedback(resolvedRoot),
    listClientRetainers(resolvedRoot),
    listWorkspaces(resolvedRoot),
    listVideoGuides(resolvedRoot),
    getLearningProfile(resolvedRoot),
  ]);

  const files = reviewStatus.files || [];
  const pendingApprovalCount = files.filter((f) => f.status !== 'reviewed').length;
  const approvedCount = files.filter((f) => f.status === 'reviewed').length;
  const releases = (history.releases || []).map((r) => ({
    ...r,
    status: r.status || 'published',
  }));
  const publishedReleasesCount = releases.filter((r) => r.status !== 'revoked').length;
  const activeClientInvites = invites.filter((i) => i.role === 'Client' && i.status === 'active').length;

  const workingDocs = files.map((f) => {
    const baseName = path.basename(f.relPath).replace(/\.(mdx|md)$/i, '');
    const title = baseName
      .replace(/^\d+-/, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    return {
      relPath: f.relPath,
      title,
      status: f.status,
      reviewer: f.reviewer || null,
      reviewedAt: f.reviewedAt || null,
      docHash: f.docHash || null,
      version: history.currentVersion || 'v0.1.0-draft',
      studioUrl: `/studio?doc=${encodeURIComponent(f.relPath)}`,
    };
  });

  return {
    ok: true,
    workspace: resolvedRoot,
    policy,
    kpis: {
      pendingApprovalCount,
      approvedCount,
      totalDocsCount: files.length,
      publishedReleasesCount,
      currentVersion: history.currentVersion || 'No release yet',
      clientViews: Number(analytics.totalViews || 0),
      uniqueClients: Math.max(
        Array.isArray(analytics.clients) ? analytics.clients.length : 0,
        activeClientInvites,
      ),
      complianceScore: Number(lint.score ?? 100),
      compliancePassed: Boolean(lint.passed ?? true),
    },
    workingDocs,
    releases: releases.slice().reverse(),
    invites,
    inviteRoles: INVITE_ROLES,
    analytics,
    auditLog: (auditLog || []).slice(-20).reverse(),
    publishSchedule,
    orgBilling,
    clientInvoices,
    roleWorkspaces: ROLE_WORKSPACES,
    changeRequests,
    diffPreview,
    portalConfig,
    feedback,
    retainers,
    workspaces,
    videoGuides,
    learningProfile: summarizeLearning(learningRaw),
  };
}
