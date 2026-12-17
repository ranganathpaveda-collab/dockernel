import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanWorkspace } from './engine/scanner.mjs';
import { hybridSearchWorkspace } from './engine/vector-rag.mjs';
import { generateDocumentation, patchDriftedDocs, getIndustryPresets, GUIDE_CATALOG } from './engine/generator.mjs';
import { verifyEndpoint } from './engine/runner.mjs';
import { crawlUiWalkthrough } from './engine/ui-crawler.mjs';
import { runCliVerification } from './engine/cli-runner.mjs';
import { getGitDriftReport, generateCiWorkflow } from './engine/git-diff.mjs';
import { exportAllFormats } from './engine/exporter.mjs';
import { buildPortalSyncPayloads, pushToConfluence, pushToNotion } from './engine/publisher.mjs';
import { lintDocumentation } from './engine/compliance-linter.mjs';
import { runVersionedRelease, rollbackRelease } from './engine/release-manager.mjs';
import { recommendGuides } from './engine/guide-advisor.mjs';
import { loadOrgPolicy, saveOrgPolicy } from './engine/policy-engine.mjs';
import { markDocReviewed, getDocsReviewStatus, getAuditLog } from './engine/governance.mjs';
import { deliverClientRelease } from './engine/delivery.mjs';
import { translateDocumentation } from './engine/translator.mjs';
import { runDocCopilot } from './engine/copilot.mjs';
import { autoHealEndpoint } from './engine/auto-heal.mjs';
import { runPrDiffToDocAgent } from './engine/pr-agent.mjs';
import { probeInspector } from './sdk/docos-inspector.mjs';
import { redactSensitiveData } from './engine/redactor.mjs';
import { validateHttpsBaseUrl } from '../cloudflare/routes/tickets.mjs';
import { pullPlatformContent } from '../cloudflare/routes/pull.mjs';
import { getWorkspaceOutputTargets, saveWorkspaceOutputTargets, dispatchWorkspaceOutputs } from '../cloudflare/routes/output-integrations.mjs';
import { autoFormatAndFixDoc, auditDocumentHygiene, evaluateEditorialRubric } from './shared/editorial-rubric.mjs';
import { translateGuideContent } from '../cloudflare/routes/translate.mjs';
import { sanitizeGatewayForResponse, saveOrgPaymentGateway, createOrgClientCheckout } from '../cloudflare/routes/client-billing-byok.mjs';
import { verifyDocClaims, detectCrossGuideContradictions, buildSurgicalDiffPreview } from './engine/claim-verifier.mjs';
import { buildOpenApi31Spec, buildJsonSchemaBundle, buildRetrievalChunksJsonl, buildFrameworkConfig } from './engine/spec-exporter.mjs';
import {
  mergeStyleRule,
  recordZeroSearchQuery,
  buildFaqDraftFromGaps,
  updateScaffoldTelemetry,
  summarizeWatcherSignals,
} from './shared/learning-loop.mjs';
import {
  getDefaultClientProfile,
  sanitizeClientProfileForResponse,
  mergeClientProfileUpdate,
} from '../cloudflare/routes/client-profile.mjs';
import {
  createEnquiry,
  listEnquiries,
  updateEnquiryMeta,
  replyToEnquiry,
  scheduleEnquiryFollowUp,
  saveAdminMailboxSettings,
  getAdminMailboxSettings,
  sendOutreachEmail,
  listOutreachMessages,
  inspectProductUrlForPolicies,
  listClientNotes,
  createClientNote,
} from '../cloudflare/routes/enquiries.mjs';
import { buildFullProductGuide } from './engine/product-guide-builder.mjs';
import { build4kVisualArtifact } from './engine/visual-renderer.mjs';
import { buildBlockPackMdx } from './shared/block-doc-packs.mjs';
import { normalizeStrictWsSlug, getRoleCapabilities, requireRoleCapability, normalizeRole } from '../cloudflare/routes/rbac.mjs';
import { classifyThreadMessage, analyzeThreadContext, buildAutomationProposals } from './engine/thread-intelligence.mjs';
import { insertThreadMessage, listThreadMessages, saveThreadSnapshot, recordAutomationApply, appendAuditLedger, listAuditLedger } from './engine/d1-ledger.mjs';
import { write4kDiagramToDisk } from './engine/visual-disk.mjs';
import {
  createCheckoutSession,
  verifyRazorpayWebhook,
  verifyStripeWebhook,
  getBillingStatus,
  resolveGeoTaxSuggestion,
  getWorkspaceReceiptHtml,
} from '../cloudflare/routes/billing.mjs';
import {
  getDashboardState,
  createInviteLink,
  listInvites,
  revokeRelease,
  recordPortalView,
  INVITE_ROLES,
} from './engine/dashboard.mjs';
import {
  configurePublishSchedule,
  getOrgBillingAndGst,
  saveGstProfile,
  listClientInvoices,
  createClientInvoice,
  markClientInvoicePaid,
} from './engine/billing-ledger.mjs';
import {
  addSignerApproval,
  requestDocChanges,
  listChangeRequests,
  getDiffPreview,
  revokeInvite,
  acceptInviteToken,
  getPortalConfig,
  savePortalConfig,
  acceptClientDeliverable,
  submitClientFeedback,
  stageClientFeedback,
  getClientFeedback,
  recordDocEngagement,
  generateGstTaxInvoiceHtml,
  listClientRetainers,
  createClientRetainer,
  sendRetainerReminder,
  listWorkspaces,
  createWorkspace,
  saveOrgLogo,
} from './engine/enterprise-suite.mjs';
import { getRegionalComplianceProfile } from './engine/regional-compliance.mjs';
import { listVideoGuides, saveProductVideoGuide, generateSignedAttestation } from './engine/video-guides.mjs';
import { getLearningProfile, recordWorkPattern, summarizeLearning, runAutoUpgradeAndLearn, maybeRunBackgroundAutoUpgrade } from './engine/learning-engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS });
  res.end(JSON.stringify(data));
}

const MAX_BODY_BYTES = 15 * 1024 * 1024;

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error('Payload too large (max 15MB)');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function resolveSafePath(rootDir, relPath) {
  const root = path.resolve(rootDir);
  const target = path.resolve(root, relPath);
  if (!target.startsWith(root + path.sep) && target !== root) {
    throw new Error('Path traversal blocked');
  }
  return target;
}

export function createStudioServer(rootOrOpts = process.cwd()) {
  const defaultRootDir = typeof rootOrOpts === 'string' ? rootOrOpts : (rootOrOpts?.defaultRootDir || process.cwd());
  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;

    try {
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, service: 'DocKernel', defaultRootDir });
      }

      if (pathname === '/api/geo' && req.method === 'GET') {
        const override = reqUrl.searchParams.get('country');
        const country = (override || req.headers['cf-ipcountry'] || 'US').toUpperCase().slice(0, 2);
        return sendJson(res, 200, getRegionalComplianceProfile(country));
      }

      if (pathname === '/api/auth/session' && req.method === 'GET') {
        const cookieHeader = String(req.headers.cookie || '');
        const match = cookieHeader.match(/(?:^|;\s*)dk_session=([^;]+)/);
        if (!match) return sendJson(res, 200, { ok: true, authenticated: false, ttlDays: 30 });
        try {
          const decoded = JSON.parse(Buffer.from(decodeURIComponent(match[1]), 'base64url').toString('utf8'));
          if (decoded?.email && (!decoded.expiresAt || Number(decoded.expiresAt) > Date.now())) {
            const nextExp = Date.now() + 30 * 24 * 60 * 60 * 1000;
            const refreshed = { ...decoded, expiresAt: nextExp, keepLoggedIn: true };
            res.setHeader('Set-Cookie', `dk_session=${encodeURIComponent(Buffer.from(JSON.stringify(refreshed)).toString('base64url'))}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax`);
            return sendJson(res, 200, { ok: true, authenticated: true, ttlDays: 30, expiresAt: nextExp, session: refreshed });
          }
        } catch {}
        return sendJson(res, 200, { ok: true, authenticated: false, ttlDays: 30 });
      }

      if (pathname === '/api/auth/profile' && req.method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({}));
        const email = String(body.email || '').trim().toLowerCase();
        if (!email) return sendJson(res, 400, { ok: false, error: 'Email required' });
        const nextExp = Date.now() + 30 * 24 * 60 * 60 * 1000;
        const sess = {
          email,
          name: body.name || email.split('@')[0],
          orgName: body.org || 'Organization',
          wsSlug: body.wsSlug || 'default',
          role: body.role || 'Technical Lead',
          expiresAt: nextExp,
          keepLoggedIn: true,
        };
        res.setHeader('Set-Cookie', `dk_session=${encodeURIComponent(Buffer.from(JSON.stringify(sess)).toString('base64url'))}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax`);
        return sendJson(res, 200, { ok: true, profile: sess, expiresAt: nextExp, ttlDays: 30 });
      }

      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        res.setHeader('Set-Cookie', 'dk_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
        return sendJson(res, 200, { ok: true, loggedOut: true });
      }

      if (pathname === '/api/admin/telemetry' && req.method === 'POST') {
        return sendJson(res, 200, { ok: true, local: true });
      }

      if (pathname === '/api/presets' && req.method === 'GET') {
        return sendJson(res, 200, { presets: getIndustryPresets() });
      }

      if (pathname === '/api/workspace/catalog' && req.method === 'GET') {
        return sendJson(res, 200, { catalog: GUIDE_CATALOG });
      }

      if (pathname === '/api/workspace/scan' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetDir = body.rootDir || defaultRootDir;
        const scan = await scanWorkspace(targetDir);
        const recommendation = await recommendGuides(scan, body.preset || 'all-purpose');
        const autoUpgradeStatus = await maybeRunBackgroundAutoUpgrade(targetDir, scan).catch(() => ({ autoUpgraded: false }));
        const finalScan = autoUpgradeStatus?.autoUpgraded ? await scanWorkspace(targetDir) : scan;
        return sendJson(res, 200, { ...finalScan, recommendation, autoUpgradeStatus, guideCatalog: GUIDE_CATALOG });
      }

      if (pathname === '/api/workspace/recommend' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const scan = await scanWorkspace(body.rootDir || defaultRootDir);
        const recommendation = await recommendGuides(scan, body.preset || 'all-purpose');
        return sendJson(res, 200, recommendation);
      }

      if (pathname === '/api/workspace/search' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const results = await hybridSearchWorkspace(body.rootDir || defaultRootDir, body.query || '');
        return sendJson(res, 200, { results });
      }

      if (pathname === '/api/workspace/generate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetDir = body.rootDir || defaultRootDir;
        const scan = await scanWorkspace(targetDir);
        const result = await generateDocumentation(scan, {
          preset: body.preset,
          provider: body.provider,
          model: body.model,
          apiKey: body.apiKey,
          selectedGuides: body.selectedGuides,
          includeImages: body.includeImages !== false,
          imageGuides: body.imageGuides && typeof body.imageGuides === 'object' ? body.imageGuides : undefined,
          country: body.country || req.headers['cf-ipcountry'] || 'US',
        });
        const updatedScan = await scanWorkspace(targetDir);
        await recordWorkPattern(targetDir, { preset: body.preset, country: body.country }).catch(() => {});
        return sendJson(res, 200, { ...result, scan: updatedScan });
      }

      if (pathname === '/api/workspace/patch-drift' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetDir = body.rootDir || defaultRootDir;
        const scan = await scanWorkspace(targetDir);
        const result = await patchDriftedDocs(scan, {
          preset: body.preset,
          provider: body.provider,
          model: body.model,
          apiKey: body.apiKey,
        });
        const updatedScan = await scanWorkspace(targetDir);
        await recordWorkPattern(targetDir, { preset: body.preset, country: body.country }).catch(() => {});
        return sendJson(res, 200, { ...result, scan: updatedScan });
      }

      if (pathname === '/api/workspace/verify' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.url) return sendJson(res, 400, { error: 'url is required' });
        const result = await verifyEndpoint({
          url: body.url,
          method: body.method,
          headers: body.headers,
          body: body.body,
          rootDir: body.rootDir || defaultRootDir,
        });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/workspace/crawl-ui' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.url) return sendJson(res, 400, { error: 'url is required' });
        const result = await crawlUiWalkthrough({
          url: body.url,
          rootDir: body.rootDir || defaultRootDir,
          slug: body.slug,
          steps: body.steps,
        });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/workspace/run-cli' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.command) return sendJson(res, 400, { error: 'command is required' });
        const result = await runCliVerification({
          command: body.command,
          cwd: body.rootDir || defaultRootDir,
        });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/workspace/git-drift' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetDir = body.rootDir || defaultRootDir;
        const report = await getGitDriftReport(targetDir);
        if (body.writeCiWorkflow) {
          report.ciWorkflowPath = await generateCiWorkflow(targetDir);
        }
        return sendJson(res, 200, report);
      }

      if (pathname === '/api/workspace/lint' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await lintDocumentation(body.rootDir || defaultRootDir, body.preset || 'all-purpose');
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/workspace/probe-inspector' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.url) return sendJson(res, 400, { error: 'url is required' });
        const manifest = await probeInspector(body.url);
        return sendJson(res, 200, manifest);
      }

      if (pathname === '/api/workspace/export' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetDir = body.rootDir || defaultRootDir;
        const result = await exportAllFormats(targetDir);
        const sync = await buildPortalSyncPayloads(targetDir);
        return sendJson(res, 200, { ...result, sync });
      }

      if (pathname === '/api/workspace/publish' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetDir = body.rootDir || defaultRootDir;
        if (body.target === 'confluence') {
          const resPush = await pushToConfluence({ ...body, rootDir: targetDir });
          return sendJson(res, 200, resPush);
        }
        if (body.target === 'notion') {
          const resPush = await pushToNotion({ ...body, rootDir: targetDir });
          return sendJson(res, 200, resPush);
        }
        return sendJson(res, 400, { error: 'target must be confluence or notion' });
      }

      if (pathname === '/api/workspace/release' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetDir = body.rootDir || defaultRootDir;
        const result = await runVersionedRelease(targetDir, {
          version: body.version,
          preset: body.preset,
          provider: body.provider,
          model: body.model,
          apiKey: body.apiKey,
          force: body.force,
          deliver: body.deliver,
        });
        const scan = await scanWorkspace(targetDir);
        return sendJson(res, 200, { ...result, scan });
      }

      if (pathname === '/api/workspace/policy' && req.method === 'GET') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        return sendJson(res, 200, await loadOrgPolicy(rootDir));
      }

      if (pathname === '/api/workspace/policy' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetDir = body.rootDir || defaultRootDir;
        const saved = await saveOrgPolicy(targetDir, body.policy || {});
        let autoUpgradeStatus = { autoUpgraded: false };
        try {
          const docsExists = await fs.stat(path.join(targetDir, 'docs')).then(() => true).catch(() => false);
          if (docsExists && body.autoSync !== false) {
            autoUpgradeStatus = { autoUpgraded: true, ...(await runAutoUpgradeAndLearn(targetDir, { preset: body.preset })) };
          }
        } catch {}
        return sendJson(res, 200, { ...saved, autoUpgradeStatus });
      }

      if (pathname === '/api/workspace/review' && req.method === 'GET') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        return sendJson(res, 200, await getDocsReviewStatus(rootDir));
      }

      if (pathname === '/api/workspace/review' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const rec = await markDocReviewed({
          rootDir: body.rootDir || defaultRootDir,
          relPath: body.relPath,
          reviewer: body.reviewer || 'Org Reviewer',
          notes: body.notes || '',
        });
        return sendJson(res, 200, rec);
      }

      if (pathname === '/api/workspace/rollback' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const resRb = await rollbackRelease(body.rootDir || defaultRootDir, body.version, body.actor);
        return sendJson(res, 200, resRb);
      }

      if (pathname === '/api/workspace/deliver' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const resDel = await deliverClientRelease({
          rootDir: body.rootDir || defaultRootDir,
          version: body.version,
          webhookUrl: body.webhookUrl,
          schedule: body.schedule,
          selectedDocs: body.selectedDocs,
          strictConsistency: Boolean(body.strictConsistency),
          overrideConsistency: Boolean(body.overrideConsistency),
          actorRole: req.headers['x-dockernel-role'] || body.role || '',
        });
        return sendJson(res, resDel.blocked ? 409 : 200, resDel);
      }

      if (pathname === '/api/workspace/audit' && req.method === 'GET') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        return sendJson(res, 200, { events: await getAuditLog(rootDir) });
      }

      if (pathname === '/api/workspace/dashboard' && req.method === 'GET') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        return sendJson(res, 200, await getDashboardState(rootDir));
      }

      if (pathname === '/api/workspace/invite' && req.method === 'GET') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        return sendJson(res, 200, { invites: await listInvites(rootDir), roles: INVITE_ROLES });
      }

      if (pathname === '/api/workspace/invite' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const rec = await createInviteLink({
          rootDir: body.rootDir || defaultRootDir,
          role: body.role,
          email: body.email,
          expiresDays: body.expiresDays,
          baseUrl: body.baseUrl,
          createdBy: body.createdBy,
        });
        return sendJson(res, 200, rec);
      }

      if (pathname === '/api/workspace/revoke' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const resRev = await revokeRelease(body.rootDir || defaultRootDir, body.version, body.actor);
        return sendJson(res, 200, resRev);
      }

      if (pathname === '/api/workspace/track-view' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const resView = await recordPortalView(body.rootDir || defaultRootDir, body.version, body.clientId);
        return sendJson(res, 200, resView);
      }

      if (pathname === '/api/workspace/schedule-publish' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const resSched = await configurePublishSchedule(body.rootDir || defaultRootDir, body);
        return sendJson(res, 200, resSched);
      }

      if (pathname === '/api/workspace/billing/gst' && req.method === 'GET') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        return sendJson(res, 200, await getOrgBillingAndGst(rootDir));
      }

      if (pathname === '/api/workspace/billing/gst' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await saveGstProfile(body.rootDir || defaultRootDir, body));
      }

      if (pathname === '/api/workspace/billing/gateway') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        const gwPath = path.join(rootDir, '.docos', 'payment-gateway.json');
        await fs.mkdir(path.dirname(gwPath), { recursive: true });
        const kvGetJson = async (_e, _k, fb = {}) => {
          try { return JSON.parse(await fs.readFile(gwPath, 'utf8')); } catch { return fb; }
        };
        const kvPutJson = async (_e, _k, v) => {
          await fs.writeFile(gwPath, JSON.stringify(v, null, 2), 'utf8');
        };
        if (req.method === 'GET') {
          const ints = await kvGetJson(null, '', {});
          return sendJson(res, 200, { ok: true, gateway: sanitizeGatewayForResponse(ints.paymentGateway || {}) });
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const out = await saveOrgPaymentGateway({ wsSlug: body.wsSlug || 'default', body, kvGetJson, kvPutJson });
          return sendJson(res, out.status, out.payload);
        }
      }

      if (pathname === '/api/workspace/billing/client-invoices/checkout' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const rootDir = body.rootDir || defaultRootDir;
        const gwPath = path.join(rootDir, '.docos', 'payment-gateway.json');
        const invs = await listClientInvoices(rootDir, null);
        const kvGetJson = async (_e, k, fb = null) => {
          if (String(k).includes('client_invoices')) return invs;
          try { return JSON.parse(await fs.readFile(gwPath, 'utf8')); } catch { return fb; }
        };
        const out = await createOrgClientCheckout({ wsSlug: body.wsSlug || 'default', invoiceId: body.invoiceId, kvGetJson });
        return sendJson(res, out.status, out.payload);
      }

      if (pathname === '/api/workspace/billing/client-invoices' && req.method === 'GET') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        const email = reqUrl.searchParams.get('email') || null;
        return sendJson(res, 200, { invoices: await listClientInvoices(rootDir, email) });
      }

      if (pathname === '/api/workspace/billing/client-invoices' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const inv = await createClientInvoice(body.rootDir || defaultRootDir, body);
        return sendJson(res, 200, inv);
      }

      if (pathname === '/api/workspace/billing/client-invoices/pay' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await markClientInvoicePaid(body.rootDir || defaultRootDir, body.invoiceId, body.actor));
      }

      if (pathname === '/api/workspace/approve-chain' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await addSignerApproval({ rootDir: body.rootDir || defaultRootDir, ...body }));
      }

      if (pathname === '/api/workspace/change-request' && req.method === 'GET') {
        return sendJson(res, 200, { requests: await listChangeRequests(reqUrl.searchParams.get('root') || defaultRootDir) });
      }

      if (pathname === '/api/workspace/change-request' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const cr = await requestDocChanges({ rootDir: body.rootDir || defaultRootDir, ...body });
        await recordWorkPattern(body.rootDir || defaultRootDir, { changeRequestNote: body.note }).catch(() => {});
        return sendJson(res, 200, cr);
      }

      if (pathname === '/api/workspace/workspaces' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const name = body.name || 'New Client Workspace';
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'client';
        const productType = body.productType || ((body.industry === 'manufacturing-iot' || body.industry === 'regulated-sop') ? 'hardware' : 'software');
        const rec = { id: 'ws-' + Math.random().toString(16).slice(2, 6), name, slug, industry: body.industry || 'saas-api', productType, guideUrl: `/guides/${slug}` };
        const profilesPath = path.join(defaultRootDir, '.docos', 'client-profiles.json');
        let store = {};
        try { store = JSON.parse(await fs.readFile(profilesPath, 'utf8')); } catch {}
        const initProf = getDefaultClientProfile(slug, { wsSlug: slug, clientId: slug, productType, platforms: body.platforms, preset: body.industry || body.preset });
        store[slug] = { profile: initProf, secrets: {} };
        await fs.mkdir(path.dirname(profilesPath), { recursive: true });
        await fs.writeFile(profilesPath, JSON.stringify(store, null, 2), 'utf8');

        const guidesPath = path.join(defaultRootDir, '.docos', 'product-guides.json');
        let gStore = {};
        try { gStore = JSON.parse(await fs.readFile(guidesPath, 'utf8')); } catch {}
        gStore[slug] = buildFullProductGuide({
          wsSlug: slug,
          orgName: name,
          productType,
          primaryPlatform: initProf.primaryPlatform,
          preset: initProf.preset,
        });
        await fs.writeFile(guidesPath, JSON.stringify(gStore, null, 2), 'utf8');
        return sendJson(res, 200, rec);
      }

      if (pathname === '/api/billing/status' && req.method === 'GET') {
        const wsSlug = reqUrl.searchParams.get('ws') || 'default';
        const billingFile = path.join(defaultRootDir, '.docos', 'local-billing-kv.json');
        const kvGetJson = async (_e, k, fb) => {
          try { const d = JSON.parse(await fs.readFile(billingFile, 'utf8')); return k in d ? d[k] : fb; } catch { return fb; }
        };
        const out = await getBillingStatus({ wsSlug, userEmail: String(req.headers['x-dockernel-email'] || ''), env: process.env, kvGetJson });
        return sendJson(res, out.status, out.payload);
      }

      if (pathname === '/api/billing/geo' && req.method === 'GET') {
        const cfCountry = req.headers['cf-ipcountry'] || '';
        return sendJson(res, 200, resolveGeoTaxSuggestion(cfCountry));
      }

      if (pathname === '/api/billing/receipt' && req.method === 'GET') {
        const wsSlug = reqUrl.searchParams.get('ws') || 'default';
        const invoiceId = reqUrl.searchParams.get('invoiceId') || reqUrl.searchParams.get('invoiceNo') || '';
        const autoPrint = reqUrl.searchParams.get('print') === '1' || reqUrl.searchParams.get('format') === 'pdf';
        const billingFile = path.join(defaultRootDir, '.docos', 'local-billing-kv.json');
        const kvGetJson = async (_e, k, fb) => {
          try { const d = JSON.parse(await fs.readFile(billingFile, 'utf8')); return k in d ? d[k] : fb; } catch { return fb; }
        };
        const out = await getWorkspaceReceiptHtml({ wsSlug, invoiceId, autoPrint, kvGetJson, env: process.env });
        res.writeHead(out.status, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(out.html);
      }

      if (pathname === '/api/billing/invoices' && req.method === 'GET') {
        const wsSlug = reqUrl.searchParams.get('ws') || 'default';
        const billingFile = path.join(defaultRootDir, '.docos', 'local-billing-kv.json');
        const kvGetJson = async (_e, k, fb) => {
          try { const d = JSON.parse(await fs.readFile(billingFile, 'utf8')); return k in d ? d[k] : fb; } catch { return fb; }
        };
        const billing = (await kvGetJson(process.env, `ws_billing:${wsSlug}`, { invoices: [] })) || { invoices: [] };
        const clientInvoices = (await kvGetJson(process.env, `ws:${wsSlug}:client_invoices`, [])) || [];
        return sendJson(res, 200, {
          ok: true,
          wsSlug,
          invoices: [...(Array.isArray(billing.invoices) ? billing.invoices : []), ...(Array.isArray(clientInvoices) ? clientInvoices : [])],
        });
      }

      if (pathname === '/api/billing/checkout' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const billingFile = path.join(defaultRootDir, '.docos', 'local-billing-kv.json');
        const kvGetJson = async (_e, k, fb) => {
          try { const d = JSON.parse(await fs.readFile(billingFile, 'utf8')); return k in d ? d[k] : fb; } catch { return fb; }
        };
        const kvPutJson = async (_e, k, v) => {
          let d = {};
          try { d = JSON.parse(await fs.readFile(billingFile, 'utf8')); } catch {}
          d[k] = v;
          await fs.mkdir(path.dirname(billingFile), { recursive: true });
          await fs.writeFile(billingFile, JSON.stringify(d, null, 2), 'utf8');
        };
        const out = await createCheckoutSession({ body, env: process.env, kvGetJson, kvPutJson });
        return sendJson(res, out.status, out.payload);
      }

      if ((pathname === '/api/billing/webhook/razorpay' || pathname === '/api/billing/webhook/stripe') && req.method === 'POST') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const rawBody = Buffer.concat(chunks).toString('utf8');
        const billingFile = path.join(defaultRootDir, '.docos', 'local-billing-kv.json');
        const kvGetJson = async (_e, k, fb) => {
          try { const d = JSON.parse(await fs.readFile(billingFile, 'utf8')); return k in d ? d[k] : fb; } catch { return fb; }
        };
        const kvPutJson = async (_e, k, v) => {
          let d = {};
          try { d = JSON.parse(await fs.readFile(billingFile, 'utf8')); } catch {}
          d[k] = v;
          await fs.mkdir(path.dirname(billingFile), { recursive: true });
          await fs.writeFile(billingFile, JSON.stringify(d, null, 2), 'utf8');
        };
        const out = pathname.endsWith('/razorpay')
          ? await verifyRazorpayWebhook({ rawBody, signatureHeader: String(req.headers['x-razorpay-signature'] || ''), env: process.env, kvGetJson, kvPutJson })
          : await verifyStripeWebhook({ rawBody, signatureHeader: String(req.headers['stripe-signature'] || ''), env: process.env, kvGetJson, kvPutJson });
        return sendJson(res, out.status, out.payload);
      }

      if (pathname === '/api/workspace/product-guide' && req.method === 'GET') {
        const wsSlug = reqUrl.searchParams.get('ws') || 'default';
        const guidesPath = path.join(defaultRootDir, '.docos', 'product-guides.json');
        let gStore = {};
        try { gStore = JSON.parse(await fs.readFile(guidesPath, 'utf8')); } catch {}
        if (!gStore[wsSlug]) {
          gStore[wsSlug] = buildFullProductGuide({ wsSlug, orgName: wsSlug === 'default' ? 'DocKernel Workspace' : wsSlug });
          await fs.mkdir(path.dirname(guidesPath), { recursive: true });
          await fs.writeFile(guidesPath, JSON.stringify(gStore, null, 2), 'utf8');
        }
        return sendJson(res, 200, { ok: true, guide: gStore[wsSlug] });
      }

      if (pathname === '/api/workspace/product-guide/sync' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const wsSlug = String(body.wsSlug || reqUrl.searchParams.get('ws') || 'default');
        const guidesPath = path.join(defaultRootDir, '.docos', 'product-guides.json');
        let gStore = {};
        try { gStore = JSON.parse(await fs.readFile(guidesPath, 'utf8')); } catch {}
        gStore[wsSlug] = buildFullProductGuide({
          wsSlug,
          orgName: body.orgName || (wsSlug === 'default' ? 'DocKernel Workspace' : wsSlug),
          productType: body.productType || 'software',
          primaryPlatform: body.primaryPlatform || 'web-api',
          preset: body.preset || 'saas-api',
        });
        await fs.mkdir(path.dirname(guidesPath), { recursive: true });
        await fs.writeFile(guidesPath, JSON.stringify(gStore, null, 2), 'utf8');
        return sendJson(res, 200, { ok: true, guide: gStore[wsSlug] });
      }

      if (pathname === '/api/studio/generate-pack' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, buildBlockPackMdx(body));
      }

      if (pathname === '/api/studio/inspect-url' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const out = await inspectProductUrlForPolicies({
          productUrl: body.productUrl || body.url || '',
          region: body.region || 'all',
          clientName: body.clientName || '',
        });
        return sendJson(res, out.status, out.payload);
      }

      if ((pathname === '/api/studio/render-4k-visual' || pathname === '/api/studio/generate-visual') && req.method === 'POST') {
        const body = await readJsonBody(req);
        const rawPrompt = String(body.prompt || body.title || 'Technical product architecture').slice(0, 400);
        const { redacted: cleanPrompt } = redactSensitiveData(rawPrompt);
        const { redacted: altText } = redactSensitiveData(String(body.altText || body.title || cleanPrompt || 'DocKernel 4K Visual').trim());
        const visual = build4kVisualArtifact({
          title: body.title || cleanPrompt || 'DocKernel 4K Architecture',
          subtitle: body.subtitle || 'Deterministic 3840x2160 Blueprint',
          productType: body.productType || 'software',
          nodes: body.nodes,
          kind: body.kind || 'architecture',
          alt: altText,
        });
        let assetPath = `assets/4k/${(body.slug || 'studio-4k-visual').replace(/[^a-z0-9_-]/gi, '-')}.svg`;
        if (body.saveToDisk) {
          const disk = await write4kDiagramToDisk({
            rootDir: body.rootDir || defaultRootDir,
            slug: body.slug || 'studio-4k-visual',
            svg: visual.svg,
          });
          visual.relPath = disk.relPath;
          assetPath = disk.relPath.replace(/^docs\//, '');
        }
        return sendJson(res, 200, {
          ok: true,
          mode: 'deterministic-4k',
          provider: 'dockernel-svg-4k',
          resolution: '3840x2160',
          mimeType: 'image/svg+xml',
          dataUrl: visual.dataUrl,
          assetPath,
          altText,
          visual,
        });
      }

      if (pathname === '/api/enquiries' || /^\/api\/enquiries\/[^/]+(?:\/(?:reply|followup))?$/.test(pathname) || pathname.startsWith('/api/admin/')) {
        const enqPath = path.join(defaultRootDir, '.docos', 'enquiries.json');
        const kvGetJson = async (_env, key, fallback) => {
          try {
            const store = JSON.parse(await fs.readFile(enqPath, 'utf8'));
            return key in store ? store[key] : fallback;
          } catch {
            return fallback;
          }
        };
        const kvPutJson = async (_env, key, val) => {
          let store = {};
          try { store = JSON.parse(await fs.readFile(enqPath, 'utf8')); } catch {}
          store[key] = val;
          await fs.mkdir(path.dirname(enqPath), { recursive: true });
          await fs.writeFile(enqPath, JSON.stringify(store, null, 2), 'utf8');
        };
        if (pathname === '/api/enquiries' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = await createEnquiry({ body, kvGetJson, kvPutJson });
          return sendJson(res, result.status, result.payload);
        }
        if (pathname === '/api/enquiries' && req.method === 'GET') {
          const result = await listEnquiries({
            wsSlug: reqUrl.searchParams.get('ws') || '',
            status: reqUrl.searchParams.get('status') || '',
            productType: reqUrl.searchParams.get('productType') || '',
            unreadOnly: reqUrl.searchParams.get('unreadOnly') === 'true',
            q: reqUrl.searchParams.get('q') || '',
            kvGetJson,
          });
          return sendJson(res, result.status, result.payload);
        }
        const patchM = pathname.match(/^\/api\/enquiries\/([^/]+)$/);
        if (patchM && req.method === 'PATCH') {
          const body = await readJsonBody(req);
          const result = await updateEnquiryMeta({ id: decodeURIComponent(patchM[1]), body, kvGetJson, kvPutJson });
          return sendJson(res, result.status, result.payload);
        }
        const m = pathname.match(/^\/api\/enquiries\/([^/]+)\/(reply|followup)$/);
        if (m && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = m[2] === 'reply'
            ? await replyToEnquiry({ id: decodeURIComponent(m[1]), body, kvGetJson, kvPutJson })
            : await scheduleEnquiryFollowUp({ id: decodeURIComponent(m[1]), body, kvGetJson, kvPutJson });
          return sendJson(res, result.status, result.payload);
        }
        if (pathname === '/api/admin/mailbox') {
          const wsSlug = reqUrl.searchParams.get('ws') || 'default';
          if (req.method === 'POST') {
            const body = await readJsonBody(req);
            const result = await saveAdminMailboxSettings({ wsSlug: body.wsSlug || wsSlug, body, kvGetJson, kvPutJson });
            return sendJson(res, result.status, result.payload);
          }
          const result = await getAdminMailboxSettings({ wsSlug, kvGetJson });
          return sendJson(res, result.status, result.payload);
        }
        if (pathname === '/api/admin/outreach' && req.method === 'GET') {
          const result = await listOutreachMessages({ kvGetJson });
          return sendJson(res, result.status, result.payload);
        }
        if (pathname === '/api/admin/outreach/send' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = await sendOutreachEmail({ wsSlug: body.wsSlug || 'default', body, kvGetJson, kvPutJson });
          return sendJson(res, result.status, result.payload);
        }
      }

      if (pathname === '/api/workspace/portal-bundle' && req.method === 'GET') {
        const wsSlug = reqUrl.searchParams.get('ws') || 'default';
        const requestedVer = (reqUrl.searchParams.get('version') || '').trim();
        if (requestedVer && /[\\/]|\.\./.test(requestedVer)) {
          return sendJson(res, 400, { ok: false, code: 'INVALID_VERSION', error: 'Invalid release version tag.' });
        }
        const defaultReleases = [
          { version: 'v2.4.0', status: 'published', releasedAt: new Date(Date.now() - 86400000).toISOString(), notes: 'Latest verified release' },
          { version: 'v2.3.1', status: 'published', releasedAt: new Date(Date.now() - 604800000).toISOString(), notes: 'Security & Compliance Pack' },
          { version: 'v2.2.0', status: 'archived', releasedAt: new Date(Date.now() - 1209600000).toISOString(), notes: 'Archived initial release' },
        ];
        const docsContent = {};
        const docsDir = path.join(defaultRootDir, 'docs');
        const targetDir = requestedVer ? path.join(docsDir, 'releases', requestedVer) : docsDir;
        try {
          const entries = await fs.readdir(targetDir, { withFileTypes: true });
          for (const e of entries) {
            if (e.isFile() && /\.(md|mdx)$/i.test(e.name)) {
              docsContent[`docs/${e.name}`] = await fs.readFile(path.join(targetDir, e.name), 'utf8');
            }
          }
        } catch {}
        if (Object.keys(docsContent).length === 0) {
          try {
            const entries = await fs.readdir(docsDir, { withFileTypes: true });
            for (const e of entries) {
              if (e.isFile() && /\.(md|mdx)$/i.test(e.name)) {
                docsContent[`docs/${e.name}`] = await fs.readFile(path.join(docsDir, e.name), 'utf8');
              }
            }
          } catch {}
        }
        const relMeta = requestedVer ? defaultReleases.find((r) => r.version === requestedVer) : null;
        if (requestedVer && !relMeta && Object.keys(docsContent).length === 0) {
          return sendJson(res, 404, { ok: false, code: 'VERSION_NOT_FOUND', error: `Release ${requestedVer} not found.` });
        }
        const activeVersion = requestedVer || defaultReleases[0].version;
        const workingDocs = Object.keys(docsContent).map((relPath) => ({
          relPath,
          title: relPath.replace(/^docs\/\d+-/, '').replace(/\.mdx?$/, '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          status: relMeta?.status || 'published',
          version: activeVersion,
        }));
        return sendJson(res, 200, {
          ok: true,
          wsSlug,
          currentVersion: activeVersion,
          releases: defaultReleases,
          workingDocs,
          docsContent,
        });
      }

      if (pathname === '/api/workspace/role-capabilities' && req.method === 'GET') {
        const wsCheck = normalizeStrictWsSlug(reqUrl.searchParams.get('ws') || 'default');
        if (!wsCheck.ok) return sendJson(res, 400, { ok: false, code: wsCheck.code, error: wsCheck.error });
        const rawRole = reqUrl.searchParams.get('role') || req.headers['x-dockernel-role'] || 'Technical Lead';
        return sendJson(res, 200, { ok: true, wsSlug: wsCheck.wsSlug, ...getRoleCapabilities(rawRole) });
      }

      if (pathname === '/api/workspace/threads' && req.method === 'GET') {
        const wsCheck = normalizeStrictWsSlug(reqUrl.searchParams.get('ws') || 'default');
        if (!wsCheck.ok) return sendJson(res, 400, { ok: false, code: wsCheck.code, error: wsCheck.error });
        const rawScope = String(reqUrl.searchParams.get('scope') || 'all').toLowerCase();
        const guideSlug = String(reqUrl.searchParams.get('guide') || '');
        const callerRole = normalizeRole(req.headers['x-dockernel-role'] || reqUrl.searchParams.get('role') || 'Technical Lead') || 'Client';
        if (rawScope === 'internal') {
          const cap = requireRoleCapability(callerRole, 'thread.read.internal');
          if (!cap.ok) return sendJson(res, 403, { ok: false, error: cap.error, capability: cap.capability, role: cap.role });
        }
        const effectiveScope = callerRole === 'Client' ? 'client_shared' : rawScope;
        const { messages, storageBackend } = await listThreadMessages({ wsSlug: wsCheck.wsSlug, scope: effectiveScope, guideSlug });
        const analysis = analyzeThreadContext(messages, { activeGuide: guideSlug || '01-overview.mdx' });
        const proposals = buildAutomationProposals(analysis, { activeGuide: guideSlug || '01-overview.mdx' });
        return sendJson(res, 200, { ok: true, wsSlug: wsCheck.wsSlug, scope: effectiveScope, messages, analysis, proposals, storageBackend });
      }

      if (pathname === '/api/workspace/threads/messages' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const wsCheck = normalizeStrictWsSlug(body.wsSlug || reqUrl.searchParams.get('ws') || 'default');
        if (!wsCheck.ok) return sendJson(res, 400, { ok: false, code: wsCheck.code, error: wsCheck.error });
        const callerRole = normalizeRole(req.headers['x-dockernel-role'] || body.authorRole || 'Technical Lead') || 'Client';
        const scope = body.scope === 'internal' ? 'internal' : 'client_shared';
        const reqCap = scope === 'internal' ? 'thread.write.internal' : 'thread.write.shared';
        const cap = requireRoleCapability(callerRole, reqCap);
        if (!cap.ok) return sendJson(res, 403, { ok: false, error: cap.error, capability: cap.capability, role: cap.role });
        const cls = classifyThreadMessage(body.body || body.message || '', { intent: body.intent, guideSlug: body.guideSlug });
        if (!cls.cleanText) return sendJson(res, 400, { ok: false, error: 'Message body is required.' });
        const inserted = await insertThreadMessage({
          message: {
            wsSlug: wsCheck.wsSlug,
            scope,
            intent: cls.intent,
            authorName: body.authorName || callerRole,
            authorRole: callerRole,
            guideSlug: body.guideSlug || cls.referencedGuides[0] || '01-overview.mdx',
            sectionRef: body.sectionRef || '',
            versionRef: body.versionRef || '',
            assetSlug: body.assetSlug || '',
            body: cls.cleanText,
          },
        });
        const { messages } = await listThreadMessages({ wsSlug: wsCheck.wsSlug, scope: callerRole === 'Client' ? 'client_shared' : 'all' });
        const analysis = analyzeThreadContext(messages, { activeGuide: body.guideSlug || '01-overview.mdx' });
        const proposals = buildAutomationProposals(analysis, { activeGuide: body.guideSlug || '01-overview.mdx' });
        await saveThreadSnapshot({ wsSlug: wsCheck.wsSlug, scope: 'all', analysis });
        await appendAuditLedger({ wsSlug: wsCheck.wsSlug, category: 'thread', actorRole: callerRole, action: `post:${cls.intent}`, details: { guideSlug: inserted.message.guideSlug, scope } });
        return sendJson(res, 201, { ok: true, message: inserted.message, analysis, proposals, storageBackend: inserted.storageBackend });
      }

      if (pathname === '/api/workspace/threads/apply-automation' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const wsCheck = normalizeStrictWsSlug(body.wsSlug || reqUrl.searchParams.get('ws') || 'default');
        if (!wsCheck.ok) return sendJson(res, 400, { ok: false, code: wsCheck.code, error: wsCheck.error });
        const callerRole = normalizeRole(req.headers['x-dockernel-role'] || body.authorRole || 'Technical Lead') || 'Client';
        const cap = requireRoleCapability(callerRole, 'automation.apply');
        if (!cap.ok) return sendJson(res, 403, { ok: false, error: cap.error, capability: cap.capability, role: cap.role });
        const applied = await recordAutomationApply({
          wsSlug: wsCheck.wsSlug,
          proposalId: String(body.proposalId || 'PROP-CUSTOM'),
          proposalType: String(body.proposalType || 'scaffold-section'),
          targetGuide: String(body.targetGuide || '01-overview.mdx'),
          appliedByRole: callerRole,
          payload: { title: body.title || '', previewPatch: body.previewPatch || '', preservesUserContent: true },
        });
        await appendAuditLedger({ wsSlug: wsCheck.wsSlug, category: 'automation', actorRole: callerRole, action: `apply:${applied.entry.proposalType}`, details: { proposalId: applied.entry.proposalId, targetGuide: applied.entry.targetGuide } });
        return sendJson(res, 200, { ok: true, automation: applied.entry, storageBackend: applied.storageBackend });
      }

      if (pathname === '/api/workspace/audit-ledger' && req.method === 'GET') {
        const wsCheck = normalizeStrictWsSlug(reqUrl.searchParams.get('ws') || 'default');
        if (!wsCheck.ok) return sendJson(res, 400, { ok: false, code: wsCheck.code, error: wsCheck.error });
        const out = await listAuditLedger({ wsSlug: wsCheck.wsSlug });
        return sendJson(res, 200, { ok: true, wsSlug: wsCheck.wsSlug, ...out });
      }

      if (pathname === '/api/workspace/client-notes') {
        const wsSlug = reqUrl.searchParams.get('ws') || 'default';
        const notesPath = path.join(defaultRootDir, '.docos', 'client-notes.json');
        const kvGetJson = async (_e, k, fb) => {
          try {
            const s = JSON.parse(await fs.readFile(notesPath, 'utf8'));
            return Object.prototype.hasOwnProperty.call(s, k) ? s[k] : fb;
          } catch { return fb; }
        };
        const kvPutJson = async (_e, k, v) => {
          let s = {};
          try { s = JSON.parse(await fs.readFile(notesPath, 'utf8')); } catch {}
          s[k] = v;
          await fs.mkdir(path.dirname(notesPath), { recursive: true });
          await fs.writeFile(notesPath, JSON.stringify(s, null, 2), 'utf8');
        };
        if (req.method === 'GET') {
          const out = await listClientNotes({ wsSlug, kvGetJson });
          return sendJson(res, out.status, out.payload);
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const out = await createClientNote({ wsSlug: body.wsSlug || wsSlug, body, kvGetJson, kvPutJson });
          return sendJson(res, out.status, out.payload);
        }
      }

      if (pathname === '/api/workspace/client-profile') {
        const wsSlug = reqUrl.searchParams.get('ws') || 'default';
        const profilesPath = path.join(defaultRootDir, '.docos', 'client-profiles.json');
        let store = {};
        try {
          store = JSON.parse(await fs.readFile(profilesPath, 'utf8'));
        } catch {}
        if (req.method === 'GET') {
          const entry = store[wsSlug] || { profile: getDefaultClientProfile(wsSlug), secrets: {} };
          return sendJson(res, 200, { ok: true, profile: sanitizeClientProfileForResponse(entry.profile, entry.secrets) });
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const targetWs = body.wsSlug || wsSlug;
          const prev = store[targetWs] || { profile: null, secrets: {} };
          const { nextProfile, nextSecrets } = mergeClientProfileUpdate(prev.profile, prev.secrets, { ...body, wsSlug: targetWs });
          store[targetWs] = { profile: nextProfile, secrets: nextSecrets };
          await fs.mkdir(path.dirname(profilesPath), { recursive: true });
          await fs.writeFile(profilesPath, JSON.stringify(store, null, 2), 'utf8');
          return sendJson(res, 200, { ok: true, profile: sanitizeClientProfileForResponse(nextProfile, nextSecrets) });
        }
      }

      if (pathname === '/api/workspace/diff-preview' && req.method === 'GET') {
        return sendJson(res, 200, await getDiffPreview(reqUrl.searchParams.get('root') || defaultRootDir));
      }

      if (pathname === '/api/workspace/invite/revoke' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await revokeInvite(body.rootDir || defaultRootDir, body.inviteId || body.token, body.actor));
      }

      if (pathname === '/api/workspace/invite/accept' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await acceptInviteToken(body.rootDir || defaultRootDir, body.token));
      }

      if (pathname === '/api/workspace/portal-config' && req.method === 'GET') {
        return sendJson(res, 200, await getPortalConfig(reqUrl.searchParams.get('root') || defaultRootDir));
      }

      if (pathname === '/api/workspace/portal-config' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await savePortalConfig(body.rootDir || defaultRootDir, body));
      }

      if (pathname === '/api/workspace/deliverable/accept' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await acceptClientDeliverable({ rootDir: body.rootDir || defaultRootDir, ...body }));
      }

      if (pathname === '/api/workspace/feedback' && req.method === 'GET') {
        const items = await getClientFeedback(reqUrl.searchParams.get('root') || defaultRootDir);
        return sendJson(res, 200, { ok: true, items, requests: items });
      }

      if ((pathname === '/api/workspace/feedback' || pathname === '/api/workspace/change-request') && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await submitClientFeedback({ rootDir: body.rootDir || defaultRootDir, ...body }));
      }

      if (pathname === '/api/workspace/feedback/stage' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const out = await stageClientFeedback({ rootDir: body.rootDir || defaultRootDir, ...body });
        return sendJson(res, out.ok ? 200 : 400, out);
      }

      if (pathname === '/api/workspace/insights/track' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await recordDocEngagement(body.rootDir || defaultRootDir, body));
      }

      if (pathname === '/api/integrations/pull' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const out = await pullPlatformContent({ provider: body.provider, body });
        return sendJson(res, out.status, out.payload);
      }

      if (pathname === '/api/workspace/output-targets' && req.method === 'GET') {
        const wsSlug = String(reqUrl.searchParams.get('ws') || 'default');
        const memStore = (globalThis.__dkLocalOutputTargets ||= new Map());
        const out = await getWorkspaceOutputTargets({
          wsSlug,
          kvGetJson: async (_e, k, d) => memStore.get(k) ?? d,
          clientView: reqUrl.searchParams.get('clientView') === '1',
        });
        return sendJson(res, out.status, out.payload);
      }

      if (pathname === '/api/workspace/output-targets' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const wsSlug = String(body.wsSlug || reqUrl.searchParams.get('ws') || 'default');
        const memStore = (globalThis.__dkLocalOutputTargets ||= new Map());
        const out = await saveWorkspaceOutputTargets({
          wsSlug,
          body,
          kvGetJson: async (_e, k, d) => memStore.get(k) ?? d,
          kvPutJson: async (_e, k, v) => { memStore.set(k, v); },
        });
        return sendJson(res, out.status, out.payload);
      }

      if (pathname === '/api/workspace/output-targets/dispatch' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const wsSlug = String(body.wsSlug || reqUrl.searchParams.get('ws') || 'default');
        const memStore = (globalThis.__dkLocalOutputTargets ||= new Map());
        const out = await dispatchWorkspaceOutputs({
          wsSlug,
          body,
          kvGetJson: async (_e, k, d) => memStore.get(k) ?? d,
          kvPutJson: async (_e, k, v) => { memStore.set(k, v); },
        });
        return sendJson(res, out.status, out.payload);
      }

      if (pathname === '/api/workspace/auto-qa' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const file = String(body.file || 'docs/01-overview.mdx');
        const fixedMdx = autoFormatAndFixDoc(String(body.content || ''), {
          docBlock: body.docBlock || 'software',
          clientName: body.clientName || '',
          liveUrl: body.liveUrl || '',
        });
        const hygiene = auditDocumentHygiene(fixedMdx);
        const rubric = evaluateEditorialRubric(file, fixedMdx);
        return sendJson(res, 200, {
          ok: true,
          file,
          fixedMdx,
          hygiene,
          rubric: { totalScore: rubric.totalScore, status: rubric.status, missingSections: rubric.missingSections, fkGrade: rubric.fkGrade },
        });
      }

      if (pathname === '/api/workspace/translate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const out = await translateGuideContent({ content: body.content || '', targetLang: body.targetLang || 'en' });
        return sendJson(res, out.status, out.payload);
      }

      if (pathname === '/api/workspace/verify-claims' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const scan = await scanWorkspace(body.rootDir || defaultRootDir);
        const docsDir = path.join(body.rootDir || defaultRootDir, 'docs');
        const docsMap = {};
        try {
          for (const f of await fs.readdir(docsDir)) {
            if (/\.mdx?$/i.test(f)) docsMap[`docs/${f}`] = await fs.readFile(path.join(docsDir, f), 'utf8');
          }
        } catch {}
        const claims = verifyDocClaims(body.docs || docsMap, scan);
        const contradictions = detectCrossGuideContradictions(body.docs || docsMap);
        return sendJson(res, 200, { ok: claims.ok && contradictions.ok, claims, contradictions });
      }

      if (pathname === '/api/workspace/diff-preview' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, { ok: true, ...buildSurgicalDiffPreview(body.beforeMdx || '', body.afterMdx || '') });
      }

      if (pathname === '/api/workspace/capture-screenshots' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const check = validateHttpsBaseUrl(body.url || '');
        if (!check.ok) return sendJson(res, 400, { ok: false, error: check.error || 'Valid HTTPS URL required.' });
        const out = await crawlUiWalkthrough({ url: check.baseUrl, rootDir: body.rootDir || defaultRootDir, hd4k: true });
        return sendJson(res, 200, { ok: true, mode: 'local-playwright-4k', url: check.baseUrl, ...out });
      }

      if (pathname === '/api/workspace/export-spec' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const scan = await scanWorkspace(body.rootDir || defaultRootDir);
        const docsDir = path.join(body.rootDir || defaultRootDir, 'docs');
        const docsMap = {};
        try {
          for (const f of await fs.readdir(docsDir)) {
            if (/\.mdx?$/i.test(f)) docsMap[`docs/${f}`] = await fs.readFile(path.join(docsDir, f), 'utf8');
          }
        } catch {}
        return sendJson(res, 200, {
          ok: true,
          openapi: buildOpenApi31Spec(scan),
          jsonSchema: buildJsonSchemaBundle(scan),
          retrievalChunksJsonl: buildRetrievalChunksJsonl(docsMap),
          framework: buildFrameworkConfig(docsMap, { target: body.target || 'docusaurus', projectName: scan.projectName }),
        });
      }

      if (pathname === '/api/workspace/learning/style-memory') {
        const p = path.join(defaultRootDir, '.docos', 'style-memory.json');
        await fs.mkdir(path.dirname(p), { recursive: true });
        let cur = { rules: [] };
        try { cur = JSON.parse(await fs.readFile(p, 'utf8')); } catch {}
        if (req.method === 'GET') return sendJson(res, 200, { ok: true, rules: cur.rules || [] });
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const rules = mergeStyleRule(cur.rules || [], body);
          await fs.writeFile(p, JSON.stringify({ rules }, null, 2), 'utf8');
          return sendJson(res, 200, { ok: true, rules });
        }
      }

      if (pathname === '/api/workspace/learning/zero-search') {
        const p = path.join(defaultRootDir, '.docos', 'zero-searches.json');
        await fs.mkdir(path.dirname(p), { recursive: true });
        let cur = { gaps: [] };
        try { cur = JSON.parse(await fs.readFile(p, 'utf8')); } catch {}
        if (req.method === 'GET') return sendJson(res, 200, { ok: true, gaps: cur.gaps || [] });
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const gaps = recordZeroSearchQuery(cur.gaps || [], body);
          await fs.writeFile(p, JSON.stringify({ gaps }, null, 2), 'utf8');
          return sendJson(res, 200, { ok: true, gaps });
        }
      }

      if (pathname === '/api/workspace/learning/draft-faq' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const p = path.join(defaultRootDir, '.docos', 'zero-searches.json');
        await fs.mkdir(path.dirname(p), { recursive: true });
        let cur = { gaps: [] };
        try { cur = JSON.parse(await fs.readFile(p, 'utf8')); } catch {}
        const faqMdx = buildFaqDraftFromGaps(cur.gaps || [], { clientName: body.clientName || 'Workspace', docBlock: body.docBlock || 'software' });
        const gaps = (cur.gaps || []).map((g, i) => (i < 6 ? { ...g, drafted: true } : g));
        await fs.writeFile(p, JSON.stringify({ gaps }, null, 2), 'utf8');
        return sendJson(res, 200, { ok: true, faqMdx, gaps });
      }

      if (pathname === '/api/workspace/learning/scaffold-telemetry') {
        const p = path.join(defaultRootDir, '.docos', 'scaffold-telemetry.json');
        await fs.mkdir(path.dirname(p), { recursive: true });
        let cur = {};
        try { cur = JSON.parse(await fs.readFile(p, 'utf8')); } catch {}
        if (req.method === 'GET') return sendJson(res, 200, { ok: true, telemetry: Object.values(cur) });
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const next = updateScaffoldTelemetry(cur, body);
          await fs.writeFile(p, JSON.stringify(next, null, 2), 'utf8');
          return sendJson(res, 200, { ok: true, telemetry: Object.values(next) });
        }
      }

      if (pathname === '/api/workspace/watchers') {
        const p = path.join(defaultRootDir, '.docos', 'watchers.json');
        await fs.mkdir(path.dirname(p), { recursive: true });
        let cur = { watchers: [] };
        try { cur = JSON.parse(await fs.readFile(p, 'utf8')); } catch {}
        if (req.method === 'GET') return sendJson(res, 200, { ok: true, watchers: cur.watchers || [] });
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          let cleanUrl = '';
          try {
            cleanUrl = validateHttpsBaseUrl(body.url);
          } catch (err) {
            return sendJson(res, 400, { ok: false, error: err.message || 'Valid https:// URL required' });
          }
          const entry = {
            id: body.id || `WCH-${Math.random().toString(16).slice(2, 8).toUpperCase()}`,
            url: cleanUrl,
            kind: body.kind || (/openapi|swagger|\.json|\.ya?ml/i.test(cleanUrl) ? 'spec' : 'policy-url'),
            label: String(body.label || cleanUrl).slice(0, 120),
            lastFingerprint: null,
            driftDetected: false,
            lastCheckedAt: null,
            lastSummary: null,
          };
          const watchers = [entry, ...(cur.watchers || []).filter((w) => w.url !== cleanUrl)].slice(0, 20);
          await fs.writeFile(p, JSON.stringify({ watchers }, null, 2), 'utf8');
          return sendJson(res, 200, { ok: true, watcher: entry, watchers });
        }
      }

      if (pathname === '/api/workspace/watchers/run' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const p = path.join(defaultRootDir, '.docos', 'watchers.json');
        await fs.mkdir(path.dirname(p), { recursive: true });
        let cur = { watchers: [] };
        try { cur = JSON.parse(await fs.readFile(p, 'utf8')); } catch {}
        const now = new Date().toISOString();
        const updated = [];
        for (const w of cur.watchers || []) {
          if (body.id && w.id !== body.id) { updated.push(w); continue; }
          try {
            const clean = validateHttpsBaseUrl(w.url);
            const r = await fetch(clean, { method: 'GET', redirect: 'manual' });
            const txt = await r.text();
            const summary = summarizeWatcherSignals(txt.slice(0, 250000), clean);
            updated.push({
              ...w,
              lastCheckedAt: now,
              lastStatus: r.status,
              lastFingerprint: summary.fingerprint,
              driftDetected: Boolean(w.lastFingerprint && w.lastFingerprint !== summary.fingerprint),
              lastSummary: summary,
              error: null,
            });
          } catch (err) {
            updated.push({ ...w, lastCheckedAt: now, error: err.message || 'Fetch failed' });
          }
        }
        await fs.writeFile(p, JSON.stringify({ watchers: updated }, null, 2), 'utf8');
        return sendJson(res, 200, { ok: true, watchers: updated });
      }

      if (pathname === '/api/workspace/billing/tax-invoice' && req.method === 'GET') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        const html = await generateGstTaxInvoiceHtml(rootDir, {
          invoiceNo: reqUrl.searchParams.get('invoiceNo') || 'DK-INV-2026-0104',
          plan: reqUrl.searchParams.get('plan') || undefined,
          subtotal: reqUrl.searchParams.get('subtotal') || undefined,
          currency: reqUrl.searchParams.get('currency') || 'INR',
          country: reqUrl.searchParams.get('country') || undefined,
          clientName: reqUrl.searchParams.get('clientName') || undefined,
        });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(html);
      }

      if (pathname === '/api/workspace/billing/retainers' && req.method === 'GET') {
        return sendJson(res, 200, { retainers: await listClientRetainers(reqUrl.searchParams.get('root') || defaultRootDir) });
      }

      if (pathname === '/api/workspace/billing/retainers' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await createClientRetainer(body.rootDir || defaultRootDir, body));
      }

      if (pathname === '/api/workspace/billing/retainers/remind' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await sendRetainerReminder(body.rootDir || defaultRootDir, body.retainerId));
      }

      if (pathname === '/api/workspace/workspaces' && req.method === 'GET') {
        return sendJson(res, 200, { workspaces: await listWorkspaces(reqUrl.searchParams.get('root') || defaultRootDir) });
      }

      if (pathname === '/api/workspace/workspaces' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await createWorkspace(body.rootDir || defaultRootDir, body));
      }

      if (pathname === '/api/workspace/org-logo' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await saveOrgLogo(body.rootDir || defaultRootDir, body));
      }

      if (pathname === '/api/workspace/video-guide' && req.method === 'GET') {
        return sendJson(res, 200, { videos: await listVideoGuides(reqUrl.searchParams.get('root') || defaultRootDir) });
      }

      if (pathname === '/api/workspace/video-guide' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await saveProductVideoGuide(body.rootDir || defaultRootDir, body));
      }

      if (pathname === '/api/workspace/attestation' && req.method === 'GET') {
        return sendJson(res, 200, await generateSignedAttestation(reqUrl.searchParams.get('root') || defaultRootDir));
      }

      if (pathname === '/api/workspace/learning' && req.method === 'GET') {
        return sendJson(res, 200, summarizeLearning(await getLearningProfile(reqUrl.searchParams.get('root') || defaultRootDir)));
      }

      if (pathname === '/api/workspace/learning' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await recordWorkPattern(body.rootDir || defaultRootDir, body));
      }

      if (pathname === '/api/workspace/auto-upgrade' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await runAutoUpgradeAndLearn(body.rootDir || defaultRootDir, body));
      }

      if (pathname === '/api/workspace/translate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const resTr = await translateDocumentation({
          rootDir: body.rootDir || defaultRootDir,
          languages: body.languages || ['ta', 'es'],
        });
        return sendJson(res, 200, resTr);
      }

      if (pathname === '/api/workspace/copilot' && req.method === 'POST') {
        const body = await readJsonBody(req);
        let scan = null;
        try { scan = await scanWorkspace(body.rootDir || defaultRootDir); } catch { scan = null; }
        const result = runDocCopilot({
          question: body.question || '',
          preset: body.preset || 'all-purpose',
          activeDoc: body.activeDoc || '',
          scan,
        });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/workspace/auto-heal' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const resHeal = await autoHealEndpoint({
          rootDir: body.rootDir || defaultRootDir,
          baseUrl: body.baseUrl,
          failedPath: body.failedPath,
          method: body.method,
        });
        return sendJson(res, 200, resHeal);
      }

      if (pathname === '/api/workspace/pr-sync' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const resPr = await runPrDiffToDocAgent(body.rootDir || defaultRootDir, { preset: body.preset });
        return sendJson(res, 200, resPr);
      }

      if (pathname === '/api/workspace/file' && req.method === 'GET') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        const relPath = reqUrl.searchParams.get('relPath') || '';
        const target = resolveSafePath(rootDir, relPath);
        const content = await fs.readFile(target, 'utf8');
        return sendJson(res, 200, { relPath, content });
      }

      if (pathname === '/api/workspace/file' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const rootDir = body.rootDir || defaultRootDir;
        const target = resolveSafePath(rootDir, body.relPath);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, body.content ?? '', 'utf8');
        return sendJson(res, 200, { saved: true, relPath: body.relPath });
      }

      if (pathname === '/api/workspace/asset' && req.method === 'GET') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        const relPath = reqUrl.searchParams.get('relPath') || '';
        const target = resolveSafePath(rootDir, relPath);
        const buf = await fs.readFile(target);
        const ext = path.extname(target).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream', ...SECURITY_HEADERS });
        return res.end(buf);
      }

      if (pathname === '/api/telemetry/event' && req.method === 'POST') {
        await readJsonBody(req).catch(() => ({}));
        return sendJson(res, 200, { ok: true, local: true });
      }

      if (pathname === '/api/enquiries' || /^\/api\/enquiries\/[^/]+(?:\/(?:reply|followup))?$/.test(pathname) || pathname.startsWith('/api/admin/')) {
        const enqPath = path.join(defaultRootDir, '.docos', 'enquiries.json');
        const kvGetJson = async (_env, key, fallback) => {
          try {
            const store = JSON.parse(await fs.readFile(enqPath, 'utf8'));
            return key in store ? store[key] : fallback;
          } catch {
            return fallback;
          }
        };
        const kvPutJson = async (_env, key, val) => {
          let store = {};
          try { store = JSON.parse(await fs.readFile(enqPath, 'utf8')); } catch {}
          store[key] = val;
          await fs.mkdir(path.dirname(enqPath), { recursive: true });
          await fs.writeFile(enqPath, JSON.stringify(store, null, 2), 'utf8');
        };
        if (pathname === '/api/enquiries' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = await createEnquiry({ body, kvGetJson, kvPutJson });
          return sendJson(res, result.status, result.payload);
        }
        if (pathname === '/api/enquiries' && req.method === 'GET') {
          const result = await listEnquiries({
            wsSlug: reqUrl.searchParams.get('ws') || '',
            status: reqUrl.searchParams.get('status') || '',
            productType: reqUrl.searchParams.get('productType') || '',
            unreadOnly: reqUrl.searchParams.get('unreadOnly') === 'true',
            q: reqUrl.searchParams.get('q') || '',
            kvGetJson,
          });
          return sendJson(res, result.status, result.payload);
        }
        const patchM = pathname.match(/^\/api\/enquiries\/([^/]+)$/);
        if (patchM && req.method === 'PATCH') {
          const body = await readJsonBody(req);
          const result = await updateEnquiryMeta({ id: decodeURIComponent(patchM[1]), body, kvGetJson, kvPutJson });
          return sendJson(res, result.status, result.payload);
        }
        const m = pathname.match(/^\/api\/enquiries\/([^/]+)\/(reply|followup)$/);
        if (m && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = m[2] === 'reply'
            ? await replyToEnquiry({ id: decodeURIComponent(m[1]), body, kvGetJson, kvPutJson })
            : await scheduleEnquiryFollowUp({ id: decodeURIComponent(m[1]), body, kvGetJson, kvPutJson });
          return sendJson(res, result.status, result.payload);
        }
        if (pathname === '/api/admin/mailbox') {
          const wsSlug = reqUrl.searchParams.get('ws') || 'default';
          if (req.method === 'POST') {
            const body = await readJsonBody(req);
            const result = await saveAdminMailboxSettings({ wsSlug: body.wsSlug || wsSlug, body, kvGetJson, kvPutJson });
            return sendJson(res, result.status, result.payload);
          }
          const result = await getAdminMailboxSettings({ wsSlug, kvGetJson });
          return sendJson(res, result.status, result.payload);
        }
        if (pathname === '/api/admin/outreach' && req.method === 'GET') {
          const result = await listOutreachMessages({ kvGetJson });
          return sendJson(res, result.status, result.payload);
        }
        if (pathname === '/api/admin/outreach/send' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = await sendOutreachEmail({ wsSlug: body.wsSlug || 'default', body, kvGetJson, kvPutJson });
          return sendJson(res, result.status, result.payload);
        }
      }

      if (pathname === '/api/workspace/portal-bundle' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, local: true, workingDocs: [], releases: [], requests: [] });
      }

      if (pathname === '/api/workspace/history' && req.method === 'GET') {
        const rootDir = reqUrl.searchParams.get('root') || defaultRootDir;
        const audit = await getAuditLogs(rootDir).catch(() => ({ events: [] }));
        const relRoot = path.join(rootDir, 'docs', 'releases');
        const relDirs = await fs.readdir(relRoot).catch(() => []);
        const snapshots = relDirs.map((v) => ({
          id: v,
          savedAt: new Date().toISOString(),
          reason: `Release ${v}`,
          docCount: 10,
          sizeBytes: 0,
        }));
        const workflowLogs = (audit.events || []).slice(0, 30).map((e, i) => ({
          id: `LOG-${i + 1}`,
          action: e.action || 'EVENT',
          detail: e.preset || e.version || e.relPath || '',
          timestamp: e.timestamp || new Date().toISOString(),
        }));
        return sendJson(res, 200, { ok: true, zeroRawCodeStored: true, snapshots, workflowLogs });
      }

      if (pathname === '/api/workspace/restore' && req.method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({}));
        const rootDir = body.rootDir || defaultRootDir;
        const rb = await rollbackToRelease(rootDir, body.snapshotId, body.actor || 'Studio User');
        return sendJson(res, 200, { ok: true, ...rb });
      }

      if (pathname === '/api/workspace/plan-from-doc' && req.method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({}));
        const targetDir = body.rootDir || defaultRootDir;
        const text = String(body.content || '');
        const rawName = String(body.fileName || 'product-spec.md').replace(/[^a-zA-Z0-9._-]/g, '-');
        const fileName = rawName.endsWith('.md') || rawName.endsWith('.mdx') || rawName.endsWith('.txt') ? rawName : `${rawName}.md`;
        if (text.trim()) {
          await fs.mkdir(path.join(targetDir, 'sops'), { recursive: true });
          await fs.writeFile(path.join(targetDir, 'sops', fileName), text, 'utf8');
          await recordWorkPattern(targetDir, {
            preset: body.preset,
            changeRequestNote: `Synced product specification: ${fileName}`,
          }).catch(() => {});
        }
        const plan = [
          { guide: 'docs/01-overview.mdx', title: 'Architecture & Roadmap Overview', priority: 'P0', status: 'Update from Roadmap', reason: `Extracted from ${fileName}` },
          { guide: 'docs/02-api-reference.mdx', title: 'API & Webhook Reference', priority: /api|route|webhook/i.test(text) ? 'P0' : 'P1', status: 'Required', reason: 'API surface coverage' },
          { guide: 'docs/04-installation-guide.mdx', title: 'Installation & Setup Guide', priority: 'P0', status: 'Update Prerequisites', reason: 'Environment & CLI setup' },
          { guide: 'docs/05-troubleshooting.mdx', title: 'Troubleshooting & Runbook', priority: 'P0', status: 'Add Live Proof', reason: 'Error recovery & screenshots' },
          { guide: 'docs/06-privacy-data-policy.mdx', title: 'Privacy & Compliance', priority: 'P0', status: '2-Signer Lock Required', reason: 'PII & security review' },
          { guide: 'docs/08-product-user-guide.mdx', title: 'Product User Guide', priority: 'P1', status: 'Generate Walkthrough', reason: 'Client onboarding' },
        ];
        let autoUpgradeStatus = { autoUpgraded: false };
        if (text.trim() && body.autoSync !== false) {
          autoUpgradeStatus = { autoUpgraded: true, ...(await runAutoUpgradeAndLearn(targetDir, { preset: body.preset }).catch(() => ({ ok: false }))) };
        }
        return sendJson(res, 200, { ok: true, fileName, extractedChars: text.length, plan, autoUpgradeStatus });
      }

      // Static UI files: / -> home.html (product showcase), /studio -> index.html (3-pane Studio)
      let safeUiPath = pathname;
      const wsMatch = pathname.match(/^\/w\/([a-z0-9-]+)\/(dashboard|studio|portal|invite)$/);
      if (wsMatch) {
        const sub = wsMatch[2];
        safeUiPath = sub === 'studio' ? '/index.html' : sub === 'portal' ? '/portal.html' : '/dashboard.html';
      } else if (pathname === '/' || pathname === '/home') safeUiPath = '/home.html';
      else if (pathname === '/studio') safeUiPath = '/index.html';
      else if (pathname === '/dashboard' || pathname === '/invite') safeUiPath = '/dashboard.html';
      else if (pathname === '/guide') safeUiPath = '/guide.html';
      else if (pathname === '/favicon.ico') safeUiPath = '/assets/dockernel-logo.jpg';
      else if (pathname === '/portal' || pathname.startsWith('/portal/')) safeUiPath = '/portal.html';
      else if (pathname === '/admin' || pathname.startsWith('/admin/')) safeUiPath = '/admin.html';
      else if (pathname.startsWith('/guides/') || pathname === '/guide-view.html') safeUiPath = '/guide-view.html';
      else if (pathname === '/privacy') safeUiPath = '/privacy.html';
      else if (pathname === '/terms') safeUiPath = '/terms.html';
      else if (pathname === '/security') safeUiPath = '/security.html';
      else if (pathname === '/trust') safeUiPath = '/trust.html';
      else if (pathname === '/pricing') safeUiPath = '/pricing.html';
      const uiFile = path.resolve(PUBLIC_DIR, '.' + safeUiPath);
      if (!uiFile.startsWith(PUBLIC_DIR)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }

      const content = await fs.readFile(uiFile);
      const ext = path.extname(uiFile);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream', ...SECURITY_HEADERS });
      res.end(content);
    } catch (err) {
      if (err?.code === 'ENOENT') return sendJson(res, 404, { error: 'Not found' });
      sendJson(res, 500, { error: err.message });
    }
  });

  return server;
}
