import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { appendAuditEvent, markDocReviewed } from './governance.mjs';
import { runVersionedRelease } from './release-manager.mjs';
import { readJsonSafe, writeJsonSafe } from './json-store.mjs';

export const ROLE_WORKSPACES = {
  'Technical Writer': {
    label: 'Technical Writer',
    focus: 'Drafting, MDX editing, AI Copilot & Live API/UI Proof',
    tabs: ['overview', 'studio'],
    canApprove: false,
    canPublish: false,
    canManageBilling: false,
    canInvite: false,
  },
  'Reviewer': {
    label: 'Reviewer',
    focus: 'Compliance Linting, Diff Review & Sign-Off Queue',
    tabs: ['overview'],
    canApprove: true,
    canPublish: false,
    canManageBilling: false,
    canInvite: false,
  },
  'Technical Lead': {
    label: 'Technical Lead',
    focus: 'Architecture Sign-Off, Auto-Approve & Versioned Releases',
    tabs: ['overview', 'billing', 'gst'],
    canApprove: true,
    canPublish: true,
    canManageBilling: true,
    canInvite: true,
  },
  'Manager': {
    label: 'Manager / Org Admin',
    focus: 'Release Governance, Team Invites, Client Billing & GST Claims',
    tabs: ['overview', 'billing', 'gst'],
    canApprove: true,
    canPublish: true,
    canManageBilling: true,
    canInvite: true,
  },
  'Freelancer': {
    label: 'Freelancer / Consultant',
    focus: 'Multi-Client Docs, Direct Client Invoicing & GST Input Credit',
    tabs: ['overview', 'billing', 'gst'],
    canApprove: true,
    canPublish: true,
    canManageBilling: true,
    canInvite: true,
  },
  'Agency': {
    label: 'Agency / Multi-Client',
    focus: 'White-Label Portals, Client Retainers & Team Delegation',
    tabs: ['overview', 'billing', 'gst'],
    canApprove: true,
    canPublish: true,
    canManageBilling: true,
    canInvite: true,
  },
  'Compliance Auditor': {
    label: 'Security / Compliance Auditor',
    focus: 'Read-Only Immutable Audit Trail, Rule 55A/HIPAA/SOC2 Checks',
    tabs: ['overview'],
    canApprove: true,
    canPublish: false,
    canManageBilling: false,
    canInvite: false,
  },
  'Client': {
    label: 'Client Portal',
    focus: 'Published Manuals, PDF/DOCX Downloads & Pending Invoices',
    tabs: ['client-portal', 'billing'],
    canApprove: false,
    canPublish: false,
    canManageBilling: false,
    canInvite: false,
  },
};

/**
 * Save or execute auto-approve, auto-publish, and scheduled release settings.
 */
export async function configurePublishSchedule(rootDir, opts = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const schedPath = path.join(resolvedRoot, '.docos', 'publish-schedule.json');
  const current = await readJsonSafe(schedPath, {
    autoApproveReady: false,
    autoPublishOnApprove: false,
    scheduledAt: null,
    scheduledVersion: null,
    selectedDocs: [],
    lastRunAt: null,
  });

  const next = {
    ...current,
    autoApproveReady: opts.autoApproveReady !== undefined ? Boolean(opts.autoApproveReady) : current.autoApproveReady,
    autoPublishOnApprove: opts.autoPublishOnApprove !== undefined ? Boolean(opts.autoPublishOnApprove) : current.autoPublishOnApprove,
    scheduledAt: opts.scheduledAt !== undefined ? opts.scheduledAt : current.scheduledAt,
    scheduledVersion: opts.scheduledVersion || current.scheduledVersion || 'v2.4.1',
    selectedDocs: Array.isArray(opts.selectedDocs) ? opts.selectedDocs : current.selectedDocs,
    updatedAt: new Date().toISOString(),
  };

  const approvedDocs = [];
  if (opts.executeNow && next.selectedDocs.length > 0) {
    for (const relPath of next.selectedDocs) {
      await markDocReviewed({
        rootDir: resolvedRoot,
        relPath,
        reviewer: opts.actor || 'Auto-Approve Engine',
        notes: 'Batch auto-approved for release',
      });
      approvedDocs.push(relPath);
    }
  }

  let publishedRelease = null;
  if (opts.executeNow && (opts.publishNow || next.autoPublishOnApprove)) {
    publishedRelease = await runVersionedRelease(resolvedRoot, {
      version: next.scheduledVersion,
      force: true,
    });
    next.lastRunAt = new Date().toISOString();
  }

  await writeJsonSafe(schedPath, next);
  await appendAuditEvent(resolvedRoot, {
    action: opts.executeNow ? 'AUTO_APPROVE_PUBLISH' : 'PUBLISH_SCHEDULE_UPDATED',
    actor: opts.actor || 'Org Admin',
    approvedCount: approvedDocs.length,
    scheduledAt: next.scheduledAt,
    version: publishedRelease?.version || next.scheduledVersion,
  });

  return { ok: true, schedule: next, approvedDocs, publishedRelease };
}

/**
 * Load DocKernel subscription purchases & GST profile.
 */
export async function getOrgBillingAndGst(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const gstPath = path.join(resolvedRoot, '.docos', 'gst-profile.json');
  const purchasesPath = path.join(resolvedRoot, '.docos', 'purchases.json');

  const gstProfile = await readJsonSafe(gstPath, {
    gstin: '',
    legalName: '',
    state: 'Tamil Nadu (33)',
    address: '',
    claimGstCredit: true,
  });

  const defaultPurchases = [
    {
      invoiceNo: 'DK-INV-2026-0104',
      date: '2026-12-01',
      plan: 'DocKernel Pro / Team (Annual)',
      seats: 3,
      currency: 'INR',
      subtotal: 19661,
      gstRate: 18,
      gstAmount: 3539,
      total: 23200,
      status: 'Paid',
      paymentMethod: 'Razorpay UPI / Card',
      gstClaimable: true,
    },
  ];
  const purchasesData = await readJsonSafe(purchasesPath, { purchases: defaultPurchases });
  return {
    gstProfile,
    purchases: Array.isArray(purchasesData.purchases) ? purchasesData.purchases : defaultPurchases,
  };
}

/**
 * Save Organization/Freelancer GSTIN profile for tax invoice claims.
 */
export async function saveGstProfile(rootDir, profile = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const gstPath = path.join(resolvedRoot, '.docos', 'gst-profile.json');
  const gstin = String(profile.gstin || '').trim().toUpperCase();
  const next = {
    gstin,
    legalName: String(profile.legalName || '').trim(),
    state: String(profile.state || 'Tamil Nadu (33)').trim(),
    address: String(profile.address || '').trim(),
    claimGstCredit: profile.claimGstCredit !== false,
    updatedAt: new Date().toISOString(),
  };
  await writeJsonSafe(gstPath, next);
  await appendAuditEvent(resolvedRoot, {
    action: 'GST_PROFILE_UPDATED',
    gstin: gstin || 'UNREGISTERED',
    actor: profile.actor || 'Org Admin',
  });
  return { ok: true, gstProfile: next };
}

/**
 * List client invoices created by Org / Freelancer / Agency.
 */
export async function listClientInvoices(rootDir, clientEmail = null) {
  const resolvedRoot = path.resolve(rootDir);
  const invPath = path.join(resolvedRoot, '.docos', 'client-invoices.json');
  const data = await readJsonSafe(invPath, { invoices: [] });
  const list = Array.isArray(data.invoices) ? data.invoices : [];
  if (clientEmail) {
    return list.filter((i) => String(i.clientEmail || '').toLowerCase() === String(clientEmail).toLowerCase());
  }
  return list;
}

/**
 * Create a client-facing invoice (Org / Freelancer / Agency -> Client).
 */
export async function createClientInvoice(rootDir, opts = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const invPath = path.join(resolvedRoot, '.docos', 'client-invoices.json');
  const data = await readJsonSafe(invPath, { invoices: [] });
  const invoices = Array.isArray(data.invoices) ? data.invoices : [];

  const subtotal = Math.max(0, Number(opts.amount || 0));
  const gstRate = Number(opts.gstRate ?? 18);
  const gstAmount = Math.round((subtotal * gstRate) / 100);
  const total = subtotal + gstAmount;
  const currency = opts.currency === 'USD' ? 'USD' : 'INR';
  const id = `CLI-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const record = {
    id,
    clientName: String(opts.clientName || 'Client Organization').trim(),
    clientEmail: String(opts.clientEmail || '').trim(),
    title: String(opts.title || 'Technical Documentation & Portal Delivery').trim(),
    currency,
    subtotal,
    gstRate,
    gstAmount,
    total,
    dueDate: opts.dueDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    status: 'Pending',
    paymentUrl: opts.paymentUrl || `https://avanananban.com/pricing?product=dockernel&invoice=${encodeURIComponent(id)}`,
    createdAt: new Date().toISOString(),
    createdBy: opts.createdBy || 'Org Admin',
  };

  invoices.unshift(record);
  await writeJsonSafe(invPath, { invoices });
  await appendAuditEvent(resolvedRoot, {
    action: 'CLIENT_INVOICE_CREATED',
    invoiceId: id,
    clientEmail: record.clientEmail,
    total: `${currency} ${total}`,
    actor: record.createdBy,
  });

  return record;
}

/**
 * Mark a client invoice as paid.
 */
export async function markClientInvoicePaid(rootDir, invoiceId, actor = 'Client') {
  const resolvedRoot = path.resolve(rootDir);
  const invPath = path.join(resolvedRoot, '.docos', 'client-invoices.json');
  const data = await readJsonSafe(invPath, { invoices: [] });
  const invoices = Array.isArray(data.invoices) ? data.invoices : [];
  const inv = invoices.find((i) => i.id === invoiceId);
  if (!inv) {
    throw new Error(`Client invoice "${invoiceId}" not found`);
  }
  inv.status = 'Paid';
  inv.paidAt = new Date().toISOString();
  await writeJsonSafe(invPath, { invoices });
  await appendAuditEvent(resolvedRoot, {
    action: 'CLIENT_INVOICE_PAID',
    invoiceId,
    actor,
  });
  return { ok: true, invoice: inv };
}
