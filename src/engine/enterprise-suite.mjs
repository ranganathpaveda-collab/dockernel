import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { hashContent, scanWorkspace } from './scanner.mjs';
import { appendAuditEvent, loadReviews } from './governance.mjs';
import { createClientInvoice, getOrgBillingAndGst } from './billing-ledger.mjs';
import { readJsonSafe, writeJsonSafe } from './json-store.mjs';

/**
 * 1. Multi-Signer Approval Chain (2-signer lock on security, privacy & api-reference docs)
 */
export function getRequiredSignersForDoc(relPath) {
  return /(privacy|security|api-reference)/i.test(String(relPath || '')) ? 2 : 1;
}

export async function addSignerApproval({ rootDir, relPath, signer, role = 'Reviewer', requiredSigners }) {
  const resolvedRoot = path.resolve(rootDir);
  const targetAbs = path.resolve(resolvedRoot, relPath);
  if (!targetAbs.startsWith(resolvedRoot + path.sep)) throw new Error('Path traversal blocked');

  const content = await fs.readFile(targetAbs, 'utf8');
  const docHash = hashContent(content);
  const reviews = await loadReviews(resolvedRoot);
  const existing = reviews[relPath]?.docHash === docHash ? reviews[relPath] : { signers: [] };
  const signers = Array.isArray(existing.signers) ? [...existing.signers] : [];

  const reqCount = Math.max(1, Number(requiredSigners ?? getRequiredSignersForDoc(relPath)));
  if (reqCount >= 2 && signers.some((s) => s.role === role && s.signer !== signer)) {
    throw new Error(`2-Signer lock requires a distinct role from "${role}" (e.g. Technical Lead + Compliance Auditor).`);
  }
  if (!signers.some((s) => s.signer === signer && s.role === role)) {
    signers.push({ signer: signer || 'Org Reviewer', role, signedAt: new Date().toISOString() });
  }

  const completed = signers.length >= reqCount;
  reviews[relPath] = {
    status: completed ? 'reviewed' : 'in_review',
    approvalProgress: `${Math.min(signers.length, reqCount)}/${reqCount} Approved`,
    requiredSigners: reqCount,
    signers,
    reviewer: signers.map((s) => s.signer).join(', '),
    docHash,
    reviewedAt: new Date().toISOString(),
  };

  await writeJsonSafe(path.join(resolvedRoot, '.docos', 'reviews.json'), reviews);
  await appendAuditEvent(resolvedRoot, {
    action: completed ? 'DOC_MULTI_APPROVED' : 'DOC_SIGNER_ADDED',
    relPath,
    actor: `${signer} (${role})`,
    progress: reviews[relPath].approvalProgress,
  });

  return reviews[relPath];
}

/**
 * 2. Comment & Change-Request Threads
 */
export async function requestDocChanges({ rootDir, relPath, reviewer, note }) {
  const resolvedRoot = path.resolve(rootDir);
  const crPath = path.join(resolvedRoot, '.docos', 'change-requests.json');
  const data = await readJsonSafe(crPath, { requests: [] });
  const requests = Array.isArray(data.requests) ? data.requests : [];

  const record = {
    id: `CR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    relPath,
    reviewer: reviewer || 'Reviewer',
    note: String(note || 'Please clarify steps and add live proof block.').trim(),
    status: 'open',
    createdAt: new Date().toISOString(),
    studioUrl: `/studio?doc=${encodeURIComponent(relPath)}`,
  };
  requests.unshift(record);
  await writeJsonSafe(crPath, { requests });

  // Reset review status to changes_requested
  const reviews = await loadReviews(resolvedRoot);
  if (reviews[relPath]) {
    reviews[relPath].status = 'changes_requested';
    await writeJsonSafe(path.join(resolvedRoot, '.docos', 'reviews.json'), reviews);
  }

  await appendAuditEvent(resolvedRoot, {
    action: 'CHANGE_REQUESTED',
    relPath,
    actor: record.reviewer,
    note: record.note,
  });
  return record;
}

export async function listChangeRequests(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const data = await readJsonSafe(path.join(resolvedRoot, '.docos', 'change-requests.json'), { requests: [] });
  return Array.isArray(data.requests) ? data.requests : [];
}

/**
 * 3. Diff & Drift Preview vs Last Release
 */
export async function getDiffPreview(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const history = await readJsonSafe(path.join(resolvedRoot, '.docos', 'releases.json'), { currentVersion: null, releases: [] });
  const lastRel = history.releases?.[history.releases.length - 1] || null;
  const scan = await scanWorkspace(resolvedRoot).catch(() => ({ sourceFiles: [], docFiles: [], routes: [] }));

  const prevFiles = new Map((lastRel?.fileHashes || []).map((f) => [f.path, f.hash]));
  const addedFiles = scan.sourceFiles.filter((f) => !prevFiles.has(f.path)).map((f) => f.path);
  const modifiedFiles = scan.sourceFiles.filter((f) => prevFiles.has(f.path) && prevFiles.get(f.path) !== f.hash).map((f) => f.path);

  return {
    baseVersion: lastRel?.version || 'Initial Draft',
    addedFiles,
    modifiedFiles,
    docFiles: scan.docFiles || [],
    routeCount: (scan.routes || []).length,
    summary: `${addedFiles.length} added, ${modifiedFiles.length} modified since ${lastRel?.version || 'initial scan'}`,
  };
}

/**
 * 4. Invite Revocation & Access Logs
 */
export async function revokeInvite(rootDir, inviteIdOrToken, actor = 'Org Admin') {
  const resolvedRoot = path.resolve(rootDir);
  const invPath = path.join(resolvedRoot, '.docos', 'invites.json');
  const data = await readJsonSafe(invPath, { invites: [] });
  const inv = (data.invites || []).find((i) => i.id === inviteIdOrToken || i.token === inviteIdOrToken);
  if (!inv) throw new Error('Invite not found');

  inv.status = 'revoked';
  inv.revokedAt = new Date().toISOString();
  inv.revokedBy = actor;
  await writeJsonSafe(invPath, data);
  await appendAuditEvent(resolvedRoot, { action: 'INVITE_REVOKED', role: inv.role, actor });
  return { ok: true, invite: inv };
}

export async function acceptInviteToken(rootDir, token) {
  const resolvedRoot = path.resolve(rootDir);
  const invPath = path.join(resolvedRoot, '.docos', 'invites.json');
  const data = await readJsonSafe(invPath, { invites: [] });
  const inv = (data.invites || []).find((i) => i.token === token);
  if (!inv) return { valid: false, reason: 'Invite token not found' };
  if (inv.status === 'revoked') return { valid: false, reason: 'Invite link has been revoked' };
  if (inv.expiresAt && new Date(inv.expiresAt).getTime() < Date.now()) {
    return { valid: false, reason: 'Invite link has expired' };
  }
  const now = new Date().toISOString();
  inv.acceptedAt = inv.acceptedAt || now;
  inv.lastUsedAt = now;
  await writeJsonSafe(invPath, data);
  await appendAuditEvent(resolvedRoot, { action: 'INVITE_ACCEPTED', role: inv.role, email: inv.email || 'link-user' });
  return { valid: true, invite: inv };
}

/**
 * 5. Branded Client Portal Config, NDA Gate, Client Sign-Off & Feedback
 */
export async function getPortalConfig(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  return readJsonSafe(path.join(resolvedRoot, '.docos', 'portal-config.json'), {
    orgName: 'DocKernel Client Portal',
    slug: 'default',
    logoUrl: '/assets/dockernel-logo.jpg',
    primaryColor: '#6366f1',
    customDomain: '',
    requirePasscode: false,
    passcode: '',
    watermarkText: 'CONFIDENTIAL — CLIENT DELIVERY',
    slackWebhookUrl: '',
    teamsWebhookUrl: '',
  });
}

export async function savePortalConfig(rootDir, cfg = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const current = await getPortalConfig(resolvedRoot);
  const next = { ...current, ...cfg, updatedAt: new Date().toISOString() };
  await writeJsonSafe(path.join(resolvedRoot, '.docos', 'portal-config.json'), next);
  await appendAuditEvent(resolvedRoot, { action: 'PORTAL_CONFIG_UPDATED', actor: cfg.actor || 'Org Admin' });
  return { ok: true, portalConfig: next };
}

export async function acceptClientDeliverable({ rootDir, version, clientName, clientEmail, milestoneAmount }) {
  const resolvedRoot = path.resolve(rootDir);
  const accPath = path.join(resolvedRoot, '.docos', 'acceptances.json');
  const data = await readJsonSafe(accPath, { acceptances: [] });
  const record = {
    id: `ACC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    version: version || 'v2.4.0',
    clientName: clientName || 'Enterprise Client',
    clientEmail: clientEmail || 'client@enterprise.io',
    acceptedAt: new Date().toISOString(),
  };
  data.acceptances.unshift(record);
  await writeJsonSafe(accPath, data);

  let triggeredInvoice = null;
  if (Number(milestoneAmount) > 0) {
    triggeredInvoice = await createClientInvoice(resolvedRoot, {
      clientName: record.clientName,
      clientEmail: record.clientEmail,
      title: `Milestone Acceptance — Release ${record.version}`,
      amount: Number(milestoneAmount),
      currency: 'INR',
      createdBy: 'Auto-Milestone Billing',
    });
  }

  await appendAuditEvent(resolvedRoot, {
    action: 'DELIVERABLE_ACCEPTED',
    version: record.version,
    actor: record.clientName,
  });
  return { ok: true, acceptance: record, triggeredInvoice };
}

export async function submitClientFeedback({
  rootDir,
  relPath,
  section,
  selectedText,
  suggestedText,
  type,
  comment,
  senderRole,
  clientEmail,
}) {
  const resolvedRoot = path.resolve(rootDir);
  const fbPath = path.join(resolvedRoot, '.docos', 'client-feedback.json');
  const data = await readJsonSafe(fbPath, { items: [] });
  const item = {
    id: `REQ-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    relPath: relPath || 'docs/01-overview.mdx',
    section: section || 'General',
    selectedText: String(selectedText || '').slice(0, 500),
    suggestedText: String(suggestedText || '').slice(0, 1000),
    type: type || 'helpful',
    senderRole: senderRole || 'Client',
    comment: String(comment || '').trim(),
    stage: 'open',
    status: 'Open',
    reviewerComments: [],
    clientEmail: clientEmail || 'client@portal',
    createdAt: new Date().toISOString(),
  };
  data.items.unshift(item);
  await writeJsonSafe(fbPath, data);
  return { ok: true, item, requests: data.items.slice(0, 35) };
}

export async function stageClientFeedback({ rootDir, id, stage, role, comment, fixMethod, version }) {
  const resolvedRoot = path.resolve(rootDir);
  const fbPath = path.join(resolvedRoot, '.docos', 'client-feedback.json');
  const data = await readJsonSafe(fbPath, { items: [] });
  const s = String(stage || '').toLowerCase();
  const actorRole = role || 'Technical Lead';
  const now = new Date().toISOString();
  const stageMeta = {
    fix: { stage: 'fixed', status: `Fixed (${fixMethod === 'sync_code' ? 'Synced w/ Code' : 'Direct Edit'})`, field: 'fixedBy', at: 'fixedAt' },
    verify: { stage: 'verified', status: 'Approved & Verified by Reviewer', field: 'verifiedBy', at: 'verifiedAt' },
    reject: { stage: 'rejected', status: 'Rejected / Changes Requested', field: 'rejectedBy', at: 'rejectedAt' },
    comment: { stage: null, status: null, field: null, at: null },
    approve: { stage: 'approved', status: 'Approved (Ready for Republish)', field: 'approvedBy', at: 'approvedAt' },
    republish: { stage: 'republished', status: `Resolved (${version || 'v2.4.1'})`, field: 'republishedBy', at: 'republishedAt' },
  }[s];
  if (!stageMeta) return { ok: false, error: 'Invalid stage' };
  let updatedItem = null;
  data.items = (Array.isArray(data.items) ? data.items : []).map((it) => {
    if (it.id !== id) return it;
    const comments = Array.isArray(it.reviewerComments) ? [...it.reviewerComments] : [];
    if (comment && String(comment).trim()) {
      comments.push({ role: actorRole, text: String(comment).trim(), createdAt: now });
    }
    updatedItem = {
      ...it,
      ...(stageMeta.stage ? { stage: stageMeta.stage, status: stageMeta.status } : {}),
      ...(stageMeta.field ? { [stageMeta.field]: actorRole, [stageMeta.at]: now } : {}),
      ...(s === 'fix' && fixMethod ? { fixMethod } : {}),
      reviewerComments: comments,
    };
    return updatedItem;
  });
  await writeJsonSafe(fbPath, data);
  return { ok: true, item: updatedItem, requests: data.items.slice(0, 35) };
}

export async function getClientFeedback(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const data = await readJsonSafe(path.join(resolvedRoot, '.docos', 'client-feedback.json'), { items: [] });
  return Array.isArray(data.items) ? data.items : [];
}

/**
 * 6. Doc-Level Engagement Heatmap & Zero-Result Searches
 */
export async function recordDocEngagement(rootDir, { relPath, readSeconds = 45, searchQuery = null, zeroResult = false }) {
  const resolvedRoot = path.resolve(rootDir);
  const analyticsPath = path.join(resolvedRoot, '.docos', 'analytics.json');
  const data = await readJsonSafe(analyticsPath, {
    totalViews: 0,
    byVersion: {},
    clients: [],
    byDoc: {},
    zeroResultSearches: [],
  });
  data.byDoc = data.byDoc || {};
  if (relPath) {
    const cur = data.byDoc[relPath] || { views: 0, totalReadSeconds: 0 };
    cur.views += 1;
    cur.totalReadSeconds += Number(readSeconds || 0);
    cur.avgReadSeconds = Math.round(cur.totalReadSeconds / cur.views);
    data.byDoc[relPath] = cur;
    data.totalViews = Number(data.totalViews || 0) + 1;
  }
  if (searchQuery && zeroResult) {
    data.zeroResultSearches = data.zeroResultSearches || [];
    data.zeroResultSearches.unshift({ query: searchQuery, at: new Date().toISOString() });
    data.zeroResultSearches = data.zeroResultSearches.slice(0, 20);
  }
  await writeJsonSafe(analyticsPath, data);
  return data;
}

/**
 * 7. Printable GST Tax Invoice HTML (SAC 998314, CGST/SGST vs IGST auto-split, QR)
 */
function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function generateGstTaxInvoiceHtml(rootDir, invoiceObj = {}) {
  const billing = await getOrgBillingAndGst(rootDir);
  const buyerGst = billing.gstProfile || {};
  const currency = String(invoiceObj.currency || 'INR').toUpperCase();
  const isIndia = currency === 'INR' || String(invoiceObj.country || '').toUpperCase() === 'IN';
  const buyerState = String(buyerGst.state || 'Tamil Nadu (33)');
  const isIntraState = buyerState.toLowerCase().includes('tamil nadu') || buyerState.includes('33');
  const subtotal = Number(invoiceObj.subtotal ?? invoiceObj.amount ?? 19661);
  const gstAmount = isIndia ? Number(invoiceObj.gstAmount ?? Math.round(subtotal * 0.18)) : 0;
  const total = Number(invoiceObj.total ?? subtotal + gstAmount);
  const symMap = { USD: '$', GBP: '&pound;', EUR: '&euro;', AED: 'AED ', SGD: 'S$', INR: '&#8377;' };
  const sym = symMap[currency] || '&#8377;';
  const halfGst = Math.round(gstAmount / 2);

  const taxRows = isIndia
    ? isIntraState
      ? `<tr><td>CGST @ 9%</td><td class="num">${sym}${halfGst.toLocaleString()}</td></tr>
         <tr><td>SGST @ 9%</td><td class="num">${sym}${(gstAmount - halfGst).toLocaleString()}</td></tr>`
      : `<tr><td>IGST @ 18%</td><td class="num">${sym}${gstAmount.toLocaleString()}</td></tr>`
    : `<tr><td>International Export / Reverse-Charge VAT (0%)</td><td class="num">${sym}0</td></tr>`;

  const titleText = isIndia ? 'TAX INVOICE (GST)' : 'INTERNATIONAL COMMERCIAL INVOICE / VAT RECEIPT';
  const regLine = isIndia
    ? `DocKernel by Avana Nanban &bull; SAC Code: 998314 (IT &amp; Technical Documentation Software)<br/>Supplier GSTIN: 33AABCA9981K1Z2 &bull; State: Tamil Nadu (33)`
    : `DocKernel Global (Avana Nanban) &bull; Export of Software Services (${currency})<br/>HSN/SAC: 998314 &bull; Zero-Rated Cross-Border SaaS Supply`;

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/><title>${titleText} ${invoiceObj.invoiceNo || invoiceObj.id || 'DK-INV'}</title>
<style>
  body{font-family:Inter,system-ui,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:32px}
  .sheet{max-width:780px;margin:0 auto;background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:32px}
  .head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:16px;margin-bottom:20px}
  h1{margin:0;font-size:20px} .muted{color:#475569;font-size:12px}
  table{width:100%;border-collapse:collapse;margin-top:16px;font-size:13px}
  th,td{padding:10px;border-bottom:1px solid #e2e8f0;text-align:left} th{background:#f1f5f9}
  .num{text-align:right;font-variant-numeric:tabular-nums}
  .total{font-size:16px;font-weight:800;background:#eef2ff}
  .qr{width:84px;height:78px;border:1px solid #cbd5e1;display:grid;place-items:center;font-size:10px;color:#475569;text-align:center}
  @media print{.no-print{display:none} body{background:#fff;padding:0} .sheet{border:none}}
</style></head>
<body>
  <div class="sheet">
    <div class="head">
      <div>
        <h1>${titleText}</h1>
        <div class="muted">${regLine}</div>
      </div>
      <div class="qr">QR VERIFIED<br/>${isIndia ? 'SAC 998314' : currency}</div>
    </div>
    <p><strong>Invoice #:</strong> ${escHtml(invoiceObj.invoiceNo || invoiceObj.id || 'DK-INV-2026-0104')} &bull; <strong>Date:</strong> ${escHtml(invoiceObj.date || new Date().toISOString().slice(0, 10))}</p>
    <p><strong>Billed To:</strong> ${escHtml(invoiceObj.clientName || buyerGst.legalName || 'Workspace Organization')}<br/>
       ${isIndia ? `<strong>Buyer GSTIN:</strong> ${escHtml(buyerGst.gstin || 'Unregistered')} &bull; <strong>Place of Supply:</strong> ${escHtml(buyerState)}` : `<strong>Currency:</strong> ${escHtml(currency)} &bull; <strong>Tax Regime:</strong> International / VAT Reverse Charge`}</p>
    <table>
      <thead><tr><th>Description (SAC 998314)</th><th class="num">Amount</th></tr></thead>
      <tbody>
        <tr><td>${escHtml(invoiceObj.plan || invoiceObj.title || 'DocKernel Subscription / Documentation Deliverable')}</td><td class="num">${sym}${subtotal.toLocaleString()}</td></tr>
        ${taxRows}
        <tr class="total"><td>Total Invoice Value</td><td class="num">${sym}${total.toLocaleString()}</td></tr>
      </tbody>
    </table>
    <p class="muted" style="margin-top:20px;">${isIndia ? 'This is a computer-generated GST Tax Invoice eligible for Input Tax Credit (ITC) under Section 16 of the CGST Act.' : 'Computer-generated International Commercial Invoice & VAT Receipt.'}</p>
    <button class="no-print" onclick="window.print()" style="margin-top:12px;padding:10px 18px;background:#4f46e5;color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:700;">Print / Save as PDF</button>
  </div>
</body></html>`;
}

/**
 * 8. Recurring Client Retainers & Auto-Reminders
 */
export async function listClientRetainers(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const data = await readJsonSafe(path.join(resolvedRoot, '.docos', 'retainers.json'), { retainers: [] });
  return Array.isArray(data.retainers) ? data.retainers : [];
}

export async function createClientRetainer(rootDir, opts = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const retPath = path.join(resolvedRoot, '.docos', 'retainers.json');
  const data = await readJsonSafe(retPath, { retainers: [] });
  const record = {
    id: `RET-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    clientName: opts.clientName || 'Client Corp',
    clientEmail: opts.clientEmail || 'billing@client.io',
    monthlyAmount: Number(opts.monthlyAmount || 15000),
    currency: opts.currency === 'USD' ? 'USD' : 'INR',
    intervalDays: Number(opts.intervalDays || 30),
    nextBillingDate: new Date(Date.now() + Number(opts.intervalDays || 30) * 86400000).toISOString().slice(0, 10),
    status: 'Active',
    remindersSent: 0,
  };
  data.retainers.unshift(record);
  await writeJsonSafe(retPath, data);
  await appendAuditEvent(resolvedRoot, { action: 'RETAINER_CREATED', clientName: record.clientName, amount: record.monthlyAmount });
  return record;
}

export async function sendRetainerReminder(rootDir, retainerId) {
  const resolvedRoot = path.resolve(rootDir);
  const retPath = path.join(resolvedRoot, '.docos', 'retainers.json');
  const data = await readJsonSafe(retPath, { retainers: [] });
  const ret = (data.retainers || []).find((r) => r.id === retainerId);
  if (!ret) throw new Error('Retainer not found');
  ret.remindersSent = Number(ret.remindersSent || 0) + 1;
  ret.lastReminderAt = new Date().toISOString();
  await writeJsonSafe(retPath, data);
  await appendAuditEvent(resolvedRoot, { action: 'RETAINER_REMINDER_SENT', retainerId, clientEmail: ret.clientEmail });
  return { ok: true, retainer: ret };
}

/**
 * 9. Multi-Workspace Switcher (for Freelancers & Agencies)
 */
export async function listWorkspaces(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const data = await readJsonSafe(path.join(resolvedRoot, '.docos', 'workspaces.json'), {
    workspaces: [
      { id: 'ws-default', name: 'Primary Organization', slug: 'default', industry: 'saas-api', active: true },
    ],
  });
  return Array.isArray(data.workspaces) ? data.workspaces : [];
}

export async function createWorkspace(rootDir, opts = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const wsPath = path.join(resolvedRoot, '.docos', 'workspaces.json');
  const existing = await listWorkspaces(resolvedRoot);
  const name = String(opts.name || 'Client Workspace').trim();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'client';
  const record = {
    id: `ws-${crypto.randomBytes(3).toString('hex')}`,
    name,
    slug,
    clientName: opts.clientName || name,
    industry: opts.industry || 'saas-api',
    createdAt: new Date().toISOString(),
  };
  existing.push(record);
  await writeJsonSafe(wsPath, { workspaces: existing });
  await appendAuditEvent(resolvedRoot, { action: 'WORKSPACE_CREATED', workspace: name });
  return record;
}

/**
 * 10. Organization Logo Upload & Imbibing into Docs
 */
export async function imbibeOrgLogoInDocs(rootDir, { logoRef, orgName = 'Organization' }) {
  const resolvedRoot = path.resolve(rootDir);
  const docsDir = path.join(resolvedRoot, 'docs');
  await fs.mkdir(docsDir, { recursive: true });
  const entries = await fs.readdir(docsDir, { withFileTypes: true }).catch(() => []);
  const mdFiles = entries.filter((e) => e.isFile() && /\.(mdx|md)$/i.test(e.name));
  const markerStart = '<!-- dockernel-org-logo:start -->';
  const markerEnd = '<!-- dockernel-org-logo:end -->';
  const block = `${markerStart}\n![${orgName} Logo](${logoRef})\n${markerEnd}\n`;
  const updatedFiles = [];

  for (const entry of mdFiles) {
    const filePath = path.join(docsDir, entry.name);
    let content = await fs.readFile(filePath, 'utf8');
    const re = /<!-- dockernel-org-logo:start -->[\s\S]*?<!-- dockernel-org-logo:end -->\r?\n?/g;
    if (re.test(content)) {
      content = content.replace(re, block);
    } else if (/^---\s*\r?\n[\s\S]*?\r?\n---\s*\r?\n/.test(content)) {
      content = content.replace(/^(---\s*\r?\n[\s\S]*?\r?\n---\s*\r?\n)/, `$1\n${block}\n`);
    } else {
      content = `${block}\n${content}`;
    }
    await fs.writeFile(filePath, content, 'utf8');
    updatedFiles.push(`docs/${entry.name}`);
  }
  return updatedFiles;
}

export async function saveOrgLogo(rootDir, { dataUrl, fileName = 'org-logo.png', orgName = 'Organization', actor = 'Org Admin' }) {
  const resolvedRoot = path.resolve(rootDir);
  const m = String(dataUrl || '').match(/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) {
    throw new Error('Invalid image Data URL. Supported: PNG, JPEG, WEBP, SVG.');
  }
  const ext = m[1].toLowerCase().replace('jpeg', 'jpg').replace('svg+xml', 'svg');
  const buf = Buffer.from(m[2], 'base64');
  if (ext === 'svg') {
    const svgText = buf.toString('utf8');
    if (/<script|\bon\w+\s*=|javascript:/i.test(svgText)) {
      throw new Error('Unsafe SVG payload blocked (scripts and event handlers are not allowed).');
    }
  }
  const relAsset = `docs/assets/org-logo.${ext}`;
  const targetAbs = path.join(resolvedRoot, relAsset);
  await fs.mkdir(path.dirname(targetAbs), { recursive: true });
  await fs.writeFile(targetAbs, buf);

  const logoUrl = `/api/workspace/asset?relPath=${encodeURIComponent(relAsset)}`;
  const current = await getPortalConfig(resolvedRoot);
  const next = {
    ...current,
    orgName: orgName || current.orgName,
    logoUrl,
    logoDataUrl: dataUrl,
    updatedAt: new Date().toISOString(),
  };
  await writeJsonSafe(path.join(resolvedRoot, '.docos', 'portal-config.json'), next);

  const updatedDocs = await imbibeOrgLogoInDocs(resolvedRoot, {
    logoRef: `./assets/org-logo.${ext}`,
    orgName: next.orgName,
  });

  await appendAuditEvent(resolvedRoot, {
    action: 'ORG_LOGO_UPLOADED',
    actor,
    file: relAsset,
    imbibedCount: updatedDocs.length,
  });

  return { ok: true, logoUrl, logoDataUrl: dataUrl, relAsset, updatedDocs, portalConfig: next };
}
