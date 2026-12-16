import test from 'node:test';
import {
  getDefaultClientProfile,
  mergeClientProfileUpdate,
  sanitizeClientProfileForResponse,
} from '../cloudflare/routes/client-profile.mjs';
import { buildFullProductGuide } from '../src/engine/product-guide-builder.mjs';
import { scanWorkspace } from '../src/engine/scanner.mjs';
import { generateDocumentation, patchDriftedDocs } from '../src/engine/generator.mjs';
import { exportAllFormats } from '../src/engine/exporter.mjs';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createDocOsEngine,
  createDocosInspector,
  probeInspector,
  generateCiWorkflow,
  createStudioServer,
  handleMcpRequest,
  redactSensitiveData,
  getDashboardState,
  createInviteLink,
  listInvites,
  revokeRelease,
  recordPortalView,
  INVITE_ROLES,
  configurePublishSchedule,
  getOrgBillingAndGst,
  saveGstProfile,
  listClientInvoices,
  createClientInvoice,
  markClientInvoicePaid,
  addSignerApproval,
  requestDocChanges,
  getDiffPreview,
  revokeInvite,
  acceptInviteToken,
  savePortalConfig,
  acceptClientDeliverable,
  submitClientFeedback,
  recordDocEngagement,
  generateGstTaxInvoiceHtml,
  createClientRetainer,
  sendRetainerReminder,
  createWorkspace,
  saveOrgLogo,
  imbibeOrgLogoInDocs,
  getRegionalComplianceProfile,
  getRequiredSignersForDoc,
  lintDocumentation,
  saveProductVideoGuide,
  generateSignedAttestation,
  recordWorkPattern,
  runAutoUpgradeAndLearn,
  maybeRunBackgroundAutoUpgrade,
} from '../src/index.mjs';

test('DocKernel Full Suite: YAML OpenAPI, search, surgical drift patch, multi-step UI crawl, PDF export, Confluence/Notion sync, lint, SDK', async () => {
  const tempProject = await fs.mkdtemp(path.join(os.tmpdir(), 'dockernel-full-'));

  try {
    await fs.mkdir(path.join(tempProject, 'src'), { recursive: true });
    await fs.writeFile(
      path.join(tempProject, 'src', 'routes.js'),
      `export function registerRoutes(app) {\n  const key = process.env.STRIPE_KEY;\n  app.get('/api/users', (req, res) => { if (!key) throw new Error('Payment timeout'); });\n  app.post('/api/pay', (req, res) => res.status(429).send('https://api.stripe.com/v1/charges'));\n}\n`,
      'utf8'
    );
    await fs.writeFile(
      path.join(tempProject, 'openapi.yaml'),
      `openapi: 3.0.0\npaths:\n  /api/billing:\n    post:\n      summary: Create invoice\n`,
      'utf8'
    );
    await fs.writeFile(
      path.join(tempProject, 'src', 'schema.sql'),
      `CREATE TABLE users (id INT PRIMARY KEY, email VARCHAR(255), phone VARCHAR(32));\n`,
      'utf8'
    );
    await fs.mkdir(path.join(tempProject, 'sops'), { recursive: true });
    await fs.writeFile(path.join(tempProject, 'sops', 'safety-sop.txt'), 'Lockout tagout procedure step 1: shutoff valve.', 'utf8');
    await fs.writeFile(path.join(tempProject, '.env'), 'SECRET_KEY=do_not_read\n', 'utf8');

    const engine = createDocOsEngine(tempProject);

    // 1. Scan (YAML OpenAPI + JS + SQL + legacy SOP + secret exclusion)
    const scan1 = await engine.scan();
    assert.equal(scan1.summary.totalSourceFiles, 3);
    assert.equal(scan1.summary.sopFileCount, 1);
    assert.equal(scan1.summary.routeCount, 3); // 2 from routes.js + 1 from openapi.yaml
    assert.ok(!scan1.sourceFiles.some((f) => f.path.includes('.env')));

    // 2. Recommend & Generate (all 10 intelligent guides including 04-installation, 07-security, 08-product-user-guide, 09-quickstart, 10-changelog)
    const rec = await engine.recommend();
    assert.ok(rec.guides.some((g) => g.id === 'installation'));
    assert.ok(rec.guides.some((g) => g.id === 'troubleshooting'));
    const genRes = await engine.generate({ preset: 'regulated-sop', provider: 'deterministic' });
    assert.equal(genRes.generatedFiles.length, 13);
    assert.ok(genRes.generatedFiles.includes('docs/11-editorial-style-guide.mdx'));
    assert.ok(genRes.generatedFiles.includes('docs/12-architecture-rfc.mdx'));
    assert.ok(genRes.generatedFiles.includes('docs/13-hardware-safety-sop.mdx'));
    const installDoc = await fs.readFile(path.join(tempProject, 'docs', '04-installation-guide.mdx'), 'utf8');
    assert.match(installDoc, /STRIPE_KEY=your_value_here/);
    const troubleDoc = await fs.readFile(path.join(tempProject, 'docs', '05-troubleshooting.mdx'), 'utf8');
    assert.match(troubleDoc, /STRIPE_KEY/);
    assert.match(troubleDoc, /Payment timeout/);
    const privacyDoc = await fs.readFile(path.join(tempProject, 'docs', '06-privacy-data-policy.mdx'), 'utf8');
    assert.match(privacyDoc, /email/);
    assert.match(privacyDoc, /api\.stripe\.com/);
    const searchHits = await engine.search('billing');
    assert.ok(searchHits.length > 0);
    const sopHits = await engine.search('lockout');
    assert.ok(sopHits.length > 0, 'Legacy SOP should be indexed and searchable');

    // 3. Add manual note, modify source, and test surgical patchDrift preserving manual note
    const overviewPath = path.join(tempProject, 'docs', '01-overview.mdx');
    await fs.appendFile(overviewPath, '\n<!-- MANUAL_NOTE_PRESERVED -->\n', 'utf8');
    await fs.appendFile(path.join(tempProject, 'src', 'routes.js'), '// updated\n', 'utf8');

    const driftReport = await engine.gitDrift();
    assert.equal(driftReport.passed, false);
    assert.equal(driftReport.driftedFiles.length, 1);

    const patchRes = await engine.patchDrift({ preset: 'regulated-sop' });
    assert.equal(patchRes.patchedCount, 1);
    const patchedOverview = await fs.readFile(overviewPath, 'utf8');
    assert.match(patchedOverview, /MANUAL_NOTE_PRESERVED/);
    assert.match(patchedOverview, /Drift Patch/);

    const wfRel = await generateCiWorkflow(tempProject);
    assert.equal(wfRel, '.github/workflows/docos-drift-check.yml');

    // 4. CLI Runner
    const cliRes = await engine.runCli('node --version');
    assert.equal(cliRes.ok, true);

    // 5. Studio Server + API Verify + Multi-Step Playwright UI Crawl
    const server = createStudioServer(tempProject);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const apiVerify = await engine.verifyApi({ url: `${baseUrl}/api/health`, method: 'GET' });
      assert.equal(apiVerify.ok, true);

      const homeRes = await fetch(`${baseUrl}/`);
      assert.equal(homeRes.status, 200);
      assert.match(await homeRes.text(), /Docs that <span>prove<\/span> they work/);

      const crawlRes = await engine.crawlUi({
        url: `${baseUrl}/studio`,
        slug: 'studio-flow',
        steps: [{ action: 'click', selector: '#scanBtn', label: 'Click Scan Button' }],
      });
      assert.equal(crawlRes.ok, true, `Crawl failed: ${crawlRes.error}`);
      assert.equal(crawlRes.stepCount, 1);
      const stepPng = await fs.stat(path.join(tempProject, 'docs', 'assets', 'studio-flow-step-1.png'));
      assert.ok(stepPng.size > 1000);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }

    // 6. Export (including Branded PDF) & Team Sync Payloads
    const exp = await engine.exportAll();
    assert.ok(exp.exported.includes('llms.txt'));
    assert.ok(exp.exported.includes('llms-full.txt'));
    assert.ok(exp.exported.includes('docs/DocKernel-Manual.pdf'));
    const pdfStat = await fs.stat(path.join(tempProject, 'docs', 'DocKernel-Manual.pdf'));
    assert.ok(pdfStat.size > 1000, 'Generated PDF should be non-empty');

    const syncRes = await engine.buildSyncPayloads();
    assert.equal(syncRes.outputs.length, 2);

    const portalHtml = await fs.readFile(path.join(tempProject, 'docs', 'export-portal.html'), 'utf8');
    assert.match(portalHtml, /Interactive API Explorer/);

    // 7. Compliance Linter + Swimm-style broken code-ref detection
    const cleanLint = await engine.lint('regulated-sop');
    assert.equal(cleanLint.passed, true, JSON.stringify(cleanLint.issues));

    await fs.appendFile(overviewPath, '\nSee `src/missing-file.js` for details.\n', 'utf8');
    const brokenRefLint = await engine.lint('regulated-sop');
    assert.equal(brokenRefLint.passed, false);
    assert.ok(brokenRefLint.issues.some((i) => i.rule === 'broken-code-ref'));

    // 9. Versioned Release & Client Publish (v1.0.0 -> v1.1.0)
    const rel1 = await engine.release({ version: 'v1.0.0', preset: 'saas-api' });
    assert.equal(rel1.version, 'v1.0.0');
    await fs.appendFile(path.join(tempProject, 'src', 'routes.js'), `\n// v1.1.0\n`, 'utf8');
    const rel2 = await engine.release({ version: 'v1.1.0', preset: 'saas-api' });
    assert.equal(rel2.version, 'v1.1.0');
    assert.equal(rel2.modifiedCount, 1);
    const notes = await fs.readFile(path.join(tempProject, 'docs', '07-release-notes.mdx'), 'utf8');
    assert.match(notes, /Previous Release:\*\* v1\.0\.0/);
    const clientIndex = await fs.stat(path.join(tempProject, 'docs', 'client-release', 'v1.1.0', 'index.html'));
    assert.ok(clientIndex.size > 500);
    const clientPdf = await fs.stat(path.join(tempProject, 'docs', 'client-release', 'v1.1.0', 'DocKernel-Manual-v1.1.0.pdf'));
    assert.ok(clientPdf.size > 1000);

    // 8. Inspector SDK
    const inspector = createDocosInspector({ appName: 'DocKernel Probe', roles: ['admin'] });
    const appSrv = http.createServer((req, res) => {
      if (inspector(req, res)) return;
      res.writeHead(404);
      res.end();
    });
    await new Promise((resolve) => appSrv.listen(0, '127.0.0.1', resolve));
    try {
      const manifest = await probeInspector(`http://127.0.0.1:${appSrv.address().port}`);
      assert.equal(manifest.appName, 'DocKernel Probe');

      // 10. Authenticated Push (Confluence & Notion) against mock HTTP server
      const confRes = await engine.pushConfluence({
        baseUrl: `http://127.0.0.1:${appSrv.address().port}`,
        spaceKey: 'ENG',
        email: 'bot@example.com',
        apiToken: 'tok',
      });
      assert.equal(confRes.target, 'confluence');
      assert.ok(confRes.results.length >= 5);

      const notionRes = await engine.pushNotion({
        apiBase: `http://127.0.0.1:${appSrv.address().port}`,
        parentPageId: 'page-123',
        apiToken: 'tok',
      });
      assert.equal(notionRes.target, 'notion');
      assert.ok(notionRes.results.length >= 5);
    } finally {
      await new Promise((resolve) => appSrv.close(resolve));
    }

    // 11. Verify Python & Go Inspector SDK files exist
    const pySdk = await fs.readFile(path.resolve('src/sdk/python/docos_inspector.py'), 'utf8');
    assert.match(pySdk, /\/__docos\/manifest/);
    const goSdk = await fs.readFile(path.resolve('src/sdk/go/docos_inspector.go'), 'utf8');
    assert.match(goSdk, /\/__docos\/manifest/);

    // 12. Hybrid Vector RAG index & MCP Server JSON-RPC 2.0
    const vecIndexStat = await fs.stat(path.join(tempProject, '.docos', 'vector-index.json'));
    assert.ok(vecIndexStat.size > 100);
    const mcpInit = await handleMcpRequest(tempProject, { id: 1, method: 'initialize' });
    assert.equal(mcpInit.result.serverInfo.name, 'dockernel-mcp');
    const mcpTools = await handleMcpRequest(tempProject, { id: 2, method: 'tools/list' });
    assert.ok(mcpTools.result.tools.some((t) => t.name === 'search_docs'));
    const mcpSearch = await handleMcpRequest(tempProject, {
      id: 3,
      method: 'tools/call',
      params: { name: 'search_docs', arguments: { query: 'billing' } },
    });
    assert.match(mcpSearch.result.content[0].text, /billing/);

    // 13. Org Policy, Forbidden Term Linting, Mark Reviewed, Release Gate, Rollback, & Auto-Delivery
    const webhookServer = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ received: true }));
    });
    await new Promise((resolve) => webhookServer.listen(0, '127.0.0.1', resolve));
    const webhookUrl = `http://127.0.0.1:${webhookServer.address().port}/hook`;

    try {
      await engine.setPolicy({
        orgName: 'Acme FinTech',
        tone: 'formal',
        forbiddenTerms: ['TODO', 'legacy-project-xyz'],
        requiredDisclaimer: 'Authorized Acme Clients Only.',
        productRules: ['Always verify ledger balance before closing.'],
        requireReviewBeforeRelease: true,
        clientAccessCode: 'ACME-2026',
        deliverySchedule: 'on-release',
        deliveryWebhookUrl: webhookUrl,
      });

      // Regenerate with org policy injected
      await engine.generate({ preset: 'fintech', provider: 'deterministic' });
      const ovWithPolicy = await fs.readFile(path.join(tempProject, 'docs', '01-overview.mdx'), 'utf8');
      assert.match(ovWithPolicy, /Authorized Acme Clients Only/);

      // Forbidden term check
      await fs.appendFile(path.join(tempProject, 'docs', '01-overview.mdx'), '\nlegacy-project-xyz\n', 'utf8');
      const policyLint = await engine.lint('fintech');
      assert.equal(policyLint.passed, false);
      assert.ok(policyLint.issues.some((i) => i.rule === 'org-forbidden-term'));

      // Clean up & test Release Gate blocking unreviewed docs
      await engine.generate({ preset: 'fintech', provider: 'deterministic' });
      await assert.rejects(
        () => engine.release({ version: 'v2.0.0', preset: 'fintech' }),
        /Release blocked by organization policy/
      );

      // Mark all docs Reviewed
      const revStatus = await engine.reviewStatus();
      for (const f of revStatus.files) {
        await engine.markReviewed({ relPath: f.relPath, reviewer: 'Anitha' });
      }
      const afterRev = await engine.reviewStatus();
      assert.equal(afterRev.allReviewed, true);

      // Now Release v2.0.0 passes gate & auto-delivers to webhook + creates passcode-protected portal
      const rel20 = await engine.release({ version: 'v2.0.0', preset: 'fintech' });
      assert.equal(rel20.version, 'v2.0.0');
      assert.equal(rel20.deliveryReceipt?.webhookDelivered, true);

      const gatedPortal = await fs.readFile(path.join(tempProject, 'docs', 'client-release', 'v2.0.0', 'index.html'), 'utf8');
      assert.match(gatedPortal, /Protected Client Portal/);
      assert.match(gatedPortal, /Was this guide helpful\?/);

      // Test Rollback to v1.0.0 and Audit Log
      const rb = await engine.rollback('v1.0.0', 'Anitha');
      assert.equal(rb.rolledBackTo, 'v1.0.0');
      const audit = await engine.auditLog();
      assert.ok(audit.some((e) => e.action === 'DOC_REVIEWED'));
      assert.ok(audit.some((e) => e.action === 'RELEASE_PUBLISHED'));
      assert.ok(audit.some((e) => e.action === 'CLIENT_DELIVERY'));
      assert.ok(audit.some((e) => e.action === 'RELEASE_ROLLBACK'));

      // 14. .docx Word Export + .docx Binary Ingestion + Multi-Language Translation
      const docxRel = await engine.exportDocx();
      assert.equal(docxRel, 'docs/DocKernel-Manual.docx');
      const docxBuf = await fs.readFile(path.join(tempProject, docxRel));
      assert.ok(docxBuf.length > 500);
      await fs.copyFile(path.join(tempProject, docxRel), path.join(tempProject, 'sops', 'imported-manual.docx'));
      const sopScan = await engine.scan();
      assert.ok(sopScan.sopFiles.includes('sops/imported-manual.docx'));
      const docxHits = await engine.search('Technical Documentation Manual');
      assert.ok(docxHits.length > 0, 'Ingested .docx text should be searchable');

      const tr = await engine.translate(['ta', 'ur', 'es', 'de']);
      assert.equal(tr.languages.length, 4);
      const taPortal = await fs.readFile(path.join(tempProject, 'docs', 'i18n', 'ta', 'portal.html'), 'utf8');
      assert.match(taPortal, /Tamil/);
      const urPortal = await fs.readFile(path.join(tempProject, 'docs', 'i18n', 'ur', 'portal.html'), 'utf8');
      assert.match(urPortal, /dir="rtl"/);

      // 15. Auto-PII Redaction, Auto-Heal, PR Diff-to-Doc Agent & AI Copilot
      const red = redactSensitiveData('user@acme.com Bearer secret_token_12345 sk-live1234567890');
      assert.match(red.redacted, /\[REDACTED_EMAIL\]/);
      assert.match(red.redacted, /\[REDACTED_TOKEN\]/);
      assert.match(red.redacted, /\[REDACTED_KEY\]/);

      const prRes = await engine.prSync({ preset: 'fintech' });
      assert.equal(prRes.lintPassed, true);

      const cop = engine.copilot({ question: 'How to troubleshoot?', preset: 'fintech' });
      assert.match(cop.suggestedMdx, /Common Failure Modes/);

      // 16. Organization Dashboard: KPIs, 5-Role Invite Links, Portal Views & Release Revocation
      for (const role of INVITE_ROLES) {
        const inv = await createInviteLink({
          rootDir: tempProject,
          role,
          email: `${role.toLowerCase().replace(/\s+/g, '')}@acme.test`,
          expiresDays: 7,
          baseUrl: 'https://studio.techwrittech.com',
        });
        assert.match(inv.inviteUrl, /\/invite\?token=dk_inv_/);
        assert.equal(inv.role, role);
      }
      const allInvites = await listInvites(tempProject);
      assert.equal(allInvites.length, 5);

      await recordPortalView(tempProject, 'v2.0.0', 'client-acme');
      const revRes = await revokeRelease(tempProject, 'v2.0.0', 'Org Admin');
      assert.equal(revRes.ok, true);
      assert.equal(revRes.release.status, 'revoked');

      const dash = await getDashboardState(tempProject);
      assert.equal(dash.kpis.clientViews, 1);
      assert.ok(dash.workingDocs.some((d) => d.studioUrl.startsWith('/studio?doc=')));
      assert.ok(dash.releases.some((r) => r.version === 'v2.0.0' && r.status === 'revoked'));
      assert.ok(dash.auditLog.some((e) => e.action === 'RELEASE_REVOKED'));
      assert.ok(dash.auditLog.some((e) => e.action === 'INVITE_CREATED'));

      // 17. Auto-Approve & Schedule Publish, GST Claims & Client Billing
      const schedRes = await configurePublishSchedule(tempProject, {
        autoApproveReady: true,
        autoPublishOnApprove: true,
        scheduledVersion: 'v2.1.0',
        selectedDocs: ['docs/01-overview.mdx'],
        executeNow: true,
        publishNow: true,
      });
      assert.equal(schedRes.ok, true);
      assert.equal(schedRes.publishedRelease.version, 'v2.1.0');

      await saveGstProfile(tempProject, { gstin: '33AAACD1234E1Z5', legalName: 'Acme India Pvt Ltd', state: 'Tamil Nadu (33)' });
      const gstData = await getOrgBillingAndGst(tempProject);
      assert.equal(gstData.gstProfile.gstin, '33AAACD1234E1Z5');
      assert.ok(gstData.purchases.length >= 1);

      const cliInv = await createClientInvoice(tempProject, {
        clientName: 'Client Co',
        clientEmail: 'ap@client.co',
        title: 'API Docs v2.1.0',
        amount: 10000,
        currency: 'INR',
        gstRate: 18,
      });
      assert.equal(cliInv.total, 11800);
      await markClientInvoicePaid(tempProject, cliInv.id, 'Client Co');
      const cliList = await listClientInvoices(tempProject, 'ap@client.co');
      assert.equal(cliList[0].status, 'Paid');

      // 18. Enterprise Suite: Multi-Signer Chain, Change Requests, Diff Preview, Invite Revoke, Portal, Tax Invoice PDF, Retainers, Workspaces
      const s1 = await addSignerApproval({ rootDir: tempProject, relPath: 'docs/01-overview.mdx', signer: 'Lead A', role: 'Technical Lead', requiredSigners: 2 });
      assert.equal(s1.approvalProgress, '1/2 Approved');
      const s2 = await addSignerApproval({ rootDir: tempProject, relPath: 'docs/01-overview.mdx', signer: 'Reviewer B', role: 'Reviewer', requiredSigners: 2 });
      assert.equal(s2.approvalProgress, '2/2 Approved');

      const cr = await requestDocChanges({ rootDir: tempProject, relPath: 'docs/02-api-reference.mdx', reviewer: 'Reviewer B', note: 'Add 429 retry header' });
      assert.match(cr.id, /^CR-/);

      const diff = await getDiffPreview(tempProject);
      assert.ok(diff.summary.includes('since'));

      const firstInv = allInvites[0];
      const accInv = await acceptInviteToken(tempProject, firstInv.token);
      assert.equal(accInv.valid, true);
      await revokeInvite(tempProject, firstInv.token, 'Admin');
      const revCheck = await acceptInviteToken(tempProject, firstInv.token);
      assert.equal(revCheck.valid, false);

      await savePortalConfig(tempProject, { orgName: 'Acme Branded Portal', customDomain: 'docs.acme.io' });
      const accDel = await acceptClientDeliverable({ rootDir: tempProject, version: 'v2.1.0', clientName: 'Acme', milestoneAmount: 5000 });
      assert.equal(accDel.ok, true);
      assert.equal(accDel.triggeredInvoice.total, 5900);

      await submitClientFeedback({ rootDir: tempProject, relPath: 'docs/01-overview.mdx', type: 'helpful', comment: 'Clear!' });
      await recordDocEngagement(tempProject, { relPath: 'docs/01-overview.mdx', readSeconds: 120, searchQuery: 'hmac', zeroResult: true });

      const taxHtml = await generateGstTaxInvoiceHtml(tempProject, { invoiceNo: 'DK-INV-99', subtotal: 10000, currency: 'INR' });
      assert.match(taxHtml, /SAC Code: 998314/);
      assert.match(taxHtml, /CGST @ 9%/);

      const ret = await createClientRetainer(tempProject, { clientName: 'Acme', monthlyAmount: 20000 });
      const rem = await sendRetainerReminder(tempProject, ret.id);
      assert.equal(rem.retainer.remindersSent, 1);

      const ws = await createWorkspace(tempProject, { name: 'Client B Workspace' });
      assert.equal(ws.slug, 'client-b-workspace');

      // 19. Org Logo Upload, Doc Imbibing & Client Release Export Branding
      const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const logoRes = await saveOrgLogo(tempProject, { dataUrl: samplePng, orgName: 'Acme Corp' });
      assert.equal(logoRes.ok, true);
      assert.ok(logoRes.updatedDocs.includes('docs/01-overview.mdx'));
      const docWithLogo = await fs.readFile(path.join(tempProject, 'docs', '01-overview.mdx'), 'utf8');
      assert.match(docWithLogo, /dockernel-org-logo:start/);
      assert.match(docWithLogo, /!\[Acme Corp Logo\]\(\.\/assets\/org-logo\.png\)/);

      await engine.exportAll();
      const portalHtml = await fs.readFile(path.join(tempProject, 'docs', 'export-portal.html'), 'utf8');
      assert.match(portalHtml, /data:image\/png;base64,/);

      // 20. Regional Compliance Auto-Defaults & Location-Aware Tax Invoices
      const inProfile = getRegionalComplianceProfile('IN');
      assert.equal(inProfile.currency, 'INR');
      assert.match(inProfile.frameworkLabel, /DPDP Act 2023/);
      const euProfile = getRegionalComplianceProfile('DE');
      assert.equal(euProfile.currency, 'EUR');
      assert.match(euProfile.frameworkLabel, /EU GDPR/);

      await engine.generate({ preset: 'fintech', country: 'IN' });
      const regPrivacy = await fs.readFile(path.join(tempProject, 'docs', '06-privacy-data-policy.mdx'), 'utf8');
      assert.match(regPrivacy, /Regional Compliance Profile \(India — IN\)/);

      const intlReceipt = await generateGstTaxInvoiceHtml(tempProject, { invoiceNo: 'DK-INTL-1', subtotal: 99, currency: 'USD' });
      assert.match(intlReceipt, /INTERNATIONAL COMMERCIAL INVOICE \/ VAT RECEIPT/);

      // 21. Audit-Grade Compliance Hardening: Data Inventory Table, Regulated Controls, Runtime Proof Gate, 2-Signer Lock, Broken Link Gate
      assert.match(regPrivacy, /Verified Data Inventory, Encryption & Retention/);
      assert.match(regPrivacy, /Authentication & RBAC/);
      const fintechLint = await lintDocumentation(tempProject, 'fintech');
      assert.equal(fintechLint.passed, true);

      const strictProofLint = await lintDocumentation(tempProject, 'fintech', { requireLiveProof: true });
      assert.equal(strictProofLint.passed, false);
      assert.ok(strictProofLint.issues.some((i) => i.rule === 'missing-runtime-proof'));

      assert.equal(getRequiredSignersForDoc('docs/06-privacy-data-policy.mdx'), 2);
      assert.equal(getRequiredSignersForDoc('docs/04-installation-guide.mdx'), 1);

      await fs.writeFile(path.join(tempProject, 'docs', 'broken-link-test.md'), '---\ntitle: "Broken"\n---\nSee [missing](./does-not-exist.png).\n', 'utf8');
      const linkLint = await lintDocumentation(tempProject, 'all-purpose');
      assert.ok(linkLint.issues.some((i) => i.rule === 'broken-doc-link'));

      // 22. Product Video Guide Upload & Signed Agent Attestation
      const sampleMp4 = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDE=';
      const vidRes = await saveProductVideoGuide(tempProject, {
        title: 'API Quickstart Video',
        relPath: 'docs/08-product-user-guide.mdx',
        dataUrl: sampleMp4,
        chapters: [{ time: '00:05', label: 'Auth Setup' }],
      });
      assert.equal(vidRes.ok, true);
      const docWithVid = await fs.readFile(path.join(tempProject, 'docs', '08-product-user-guide.mdx'), 'utf8');
      assert.match(docWithVid, /dockernel-video-guide:start/);
      assert.match(docWithVid, /00:05/);

      const att = await generateSignedAttestation(tempProject);
      assert.equal(att.schema, 'dockernel.attestation/v1');
      assert.ok(att.totalDocs >= 1);

      // 23. Self-Learning & Auto-Upgrade Engine
      const learnSum = await recordWorkPattern(tempProject, {
        preset: 'fintech',
        country: 'IN',
        changeRequestNote: 'Include idempotency key header',
        copilotQuestion: 'How to rotate webhooks?',
      });
      assert.equal(learnSum.recommendations.preferredPreset, 'fintech');
      assert.equal(learnSum.recommendations.preferredCountry, 'IN');
      const upgRes = await runAutoUpgradeAndLearn(tempProject);
      assert.equal(upgRes.ok, true);
      assert.equal(upgRes.presetUsed, 'fintech');

      await recordWorkPattern(tempProject, { autoUpgradeEnabled: false });
      const offRes = await maybeRunBackgroundAutoUpgrade(tempProject, { summary: { driftedCount: 1 } });
      assert.equal(offRes.autoUpgraded, false);
      assert.equal(offRes.hasDrift, true);

      await recordWorkPattern(tempProject, { autoUpgradeEnabled: true });
      const onRes = await maybeRunBackgroundAutoUpgrade(tempProject, { summary: { driftedCount: 1 } });
      assert.equal(onRes.autoUpgraded, true);

      // 24. Security Hardening: SVG script injection blocked & Tax Invoice XSS escaped
      const badSvg = 'data:image/svg+xml;base64,' + Buffer.from('<svg><script>alert(1)</script></svg>').toString('base64');
      await assert.rejects(() => saveOrgLogo(tempProject, { dataUrl: badSvg }), /Unsafe SVG payload blocked/);
      const xssInv = await generateGstTaxInvoiceHtml(tempProject, { clientName: '<script>alert(1)</script>', currency: 'USD', subtotal: 50 });
      assert.equal(xssInv.includes('<script>alert(1)</script>'), false);

      // 25. Incremental SHA-256 Scan Cache & Multi-Framework Route Extraction (NestJS / Go / Chained Express)
      await fs.writeFile(
        path.join(tempProject, 'nest-controller.ts'),
        `@Controller('v2/invoices')\nexport class InvoiceCtrl {\n  @Get('list')\n  list() {}\n  @Post('create')\n  create() {}\n}\n`,
        'utf8'
      );
      await fs.writeFile(
        path.join(tempProject, 'main.go'),
        `package main\nfunc main() {\n  r.GET("/go/health", ok)\n}\n`,
        'utf8'
      );
      const firstCachedScan = await engine.scan();
      assert.ok(firstCachedScan.routes.some((r) => r.method === 'GET' && r.path === '/v2/invoices/list'));
      assert.ok(firstCachedScan.routes.some((r) => r.method === 'POST' && r.path === '/v2/invoices/create'));
      assert.ok(firstCachedScan.routes.some((r) => r.method === 'GET' && r.path === '/go/health'));

      const secondCachedScan = await engine.scan();
      assert.ok(secondCachedScan.summary.cacheHits > 0, 'Expected incremental scan cacheHits > 0 on unchanged files');
    } finally {
      await new Promise((resolve) => webhookServer.close(resolve));
    }
  } finally {
    await fs.rm(tempProject, { recursive: true, force: true });
  }
});

test('Hardware/IoT vs Software detection and 13-hardware-safety-sop generation', async () => {
  const hwRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-hw-repo-'));
  const swRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-sw-repo-'));
  try {
    await fs.mkdir(path.join(hwRepo, 'firmware'), { recursive: true });
    await fs.writeFile(path.join(hwRepo, 'platformio.ini'), '[env:esp32]\nplatform = espressif32\n', 'utf8');
    await fs.writeFile(
      path.join(hwRepo, 'firmware', 'pins.h'),
      '#define RELAY_PIN GPIO12\n// MQTT + RS485 telemetry bus at 24VDC\n',
      'utf8'
    );

    const hwEngine = createDocOsEngine(hwRepo);
    const hwScan = await hwEngine.scan();
    assert.equal(hwScan.hardwareSignals.isHardwareRepo, true);
    assert.ok(hwScan.hardwareSignals.pinouts.some((p) => p.name === 'RELAY_PIN' && p.value === 'GPIO12'));
    assert.ok(hwScan.hardwareSignals.protocols.includes('MQTT'));

    const hwGen = await hwEngine.generate({ preset: 'manufacturing-iot' });
    assert.ok(hwGen.generatedFiles.includes('docs/13-hardware-safety-sop.mdx'));
    const hwMdx = await fs.readFile(path.join(hwRepo, 'docs', '13-hardware-safety-sop.mdx'), 'utf8');
    assert.match(hwMdx, /RELAY_PIN/);
    assert.match(hwMdx, /Lockout\/Tagout/);
    assert.match(hwMdx, /Field Calibration/);

    await fs.writeFile(path.join(swRepo, 'server.js'), 'app.get("/api/orders", (req, res) => res.json([]));\n', 'utf8');
    const swEngine = createDocOsEngine(swRepo);
    const swScan = await swEngine.scan();
    assert.equal(swScan.hardwareSignals.isHardwareRepo, false);
    const swGen = await swEngine.generate({ preset: 'saas-api' });
    assert.equal(swGen.generatedFiles.includes('docs/13-hardware-safety-sop.mdx'), false);
    const swOps = await fs.readFile(path.join(swRepo, 'docs', '03-operations-guide.mdx'), 'utf8');
    assert.doesNotMatch(swOps, /Device Telemetry & OTA Operations/);
  } finally {
    await fs.rm(hwRepo, { recursive: true, force: true });
    await fs.rm(swRepo, { recursive: true, force: true });
  }
});

test('Multimodal Diagram, CAD, IaC, and Schema ingestion with section routing and USER_CONTENT preservation', async () => {
  const mmRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-multimodal-'));
  try {
    await fs.writeFile(
      path.join(mmRepo, 'arch.mmd'),
      'flowchart LR\n  Gateway["API Gateway"] --> Worker["Edge Worker"]\n  Worker --> KV["KV Store"]\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(mmRepo, 'topology.excalidraw'),
      JSON.stringify({
        type: 'excalidraw',
        elements: [
          { id: 'r1', type: 'rectangle', isDeleted: false },
          { id: 't1', type: 'text', containerId: 'r1', text: 'Client App', isDeleted: false },
          { id: 'r2', type: 'rectangle', isDeleted: false },
          { id: 't2', type: 'text', containerId: 'r2', text: 'Auth Service', isDeleted: false },
          { id: 'a1', type: 'arrow', startBinding: { elementId: 'r1' }, endBinding: { elementId: 'r2' }, isDeleted: false },
        ],
      }),
      'utf8'
    );
    await fs.writeFile(
      path.join(mmRepo, 'infra.drawio'),
      '<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="n1" value="Ingress" vertex="1"/><mxCell id="n2" value="Database" vertex="1"/><mxCell id="e1" value="TLS" edge="1" source="n1" target="n2"/></root></mxGraphModel></diagram></mxfile>',
      'utf8'
    );
    await fs.writeFile(
      path.join(mmRepo, 'board.kicad_sch'),
      '(kicad_sch\n  (symbol (property "Reference" "U1") (property "Value" "ESP32-S3") (property "Footprint" "QFN-56"))\n  (net 1 "VCC_3V3")\n)\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(mmRepo, 'bom.csv'),
      'Reference,Value,Footprint\nR1,10k,0603\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(mmRepo, 'wrangler.jsonc'),
      '{\n  // Worker config\n  "name": "edge-app",\n  "kv_namespaces": [{ "binding": "CACHE_KV", "id": "abc" }],\n  "vars": { "LOG_LEVEL": "info" }\n}\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(mmRepo, 'main.tf'),
      'resource "aws_s3_bucket" "docs_bucket" {\n  bucket = "docs"\n}\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(mmRepo, 'schema.prisma'),
      'model Customer {\n  id Int @id\n  email String\n  aadhaar String\n  orders Order[] @relation("CustOrders")\n}\n',
      'utf8'
    );

    const engine = createDocOsEngine(mmRepo);
    const scan = await engine.scan();

    assert.equal(scan.diagrams.length, 3);
    assert.ok(scan.diagrams.some((d) => d.format === 'mermaid' && d.nodes.length >= 3));
    assert.ok(scan.diagrams.some((d) => d.format === 'excalidraw' && d.edges.length >= 1));
    assert.ok(scan.diagrams.some((d) => d.format === 'drawio' && d.edges[0]?.from === 'Ingress'));
    assert.ok(scan.cadAssets.length >= 2);
    assert.ok(scan.iacConfigs.some((c) => c.provider === 'cloudflare-wrangler' && c.bindings.includes('KV:CACHE_KV')));
    assert.ok(scan.iacConfigs.some((c) => c.provider === 'terraform' && c.resources.includes('aws_s3_bucket.docs_bucket')));
    assert.ok(scan.schemaModels.some((m) => m.name === 'Customer' && m.fields.includes('email')));
    assert.ok(scan.piiFields.includes('Customer.aadhaar'));

    await engine.generate({ preset: 'manufacturing-iot' });

    const rfcPath = path.join(mmRepo, 'docs', '12-architecture-rfc.mdx');
    const rfc = await fs.readFile(rfcPath, 'utf8');
    assert.match(rfc, /DOCKERNEL_ASSET:/);
    assert.match(rfc, /Client App/);
    assert.match(rfc, /Ingress/);

    const hwMdx = await fs.readFile(path.join(mmRepo, 'docs', '13-hardware-safety-sop.mdx'), 'utf8');
    assert.match(hwMdx, /DOCKERNEL_SECTION:kicad-bom/);
    assert.match(hwMdx, /ESP32-S3/);

    const opsMdx = await fs.readFile(path.join(mmRepo, 'docs', '03-operations-guide.mdx'), 'utf8');
    assert.match(opsMdx, /DOCKERNEL_SECTION:iac-topology/);
    assert.match(opsMdx, /CACHE_KV/);

    const apiMdx = await fs.readFile(path.join(mmRepo, 'docs', '02-api-reference.mdx'), 'utf8');
    assert.match(apiMdx, /DOCKERNEL_SECTION:schema-models/);
    assert.match(apiMdx, /Customer/);

    // Verify USER_CONTENT preservation across re-generation
    const customBlock = '\n<!-- USER_CONTENT_START -->\n## Engineer Notes\n\nKeep this custom note intact.\n<!-- USER_CONTENT_END -->\n';
    await fs.writeFile(rfcPath, rfc + customBlock, 'utf8');
    await engine.generate({ preset: 'manufacturing-iot' });
    const rfcAfter = await fs.readFile(rfcPath, 'utf8');
    assert.match(rfcAfter, /Keep this custom note intact\./);
  } finally {
    await fs.rm(mmRepo, { recursive: true, force: true });
  }
});

test('Per-client product profile isolation and secret-safe integrations redaction', () => {
  const hwBase = getDefaultClientProfile('acme-iot', { productType: 'hardware' });
  const swBase = getDefaultClientProfile('acme-saas', { productType: 'software' });

  assert.equal(hwBase.productType, 'hardware');
  assert.equal(hwBase.preset, 'manufacturing-iot');
  assert.ok(hwBase.platforms.includes('embedded-mcu'));

  assert.equal(swBase.productType, 'software');
  assert.equal(swBase.preset, 'saas-api');
  assert.ok(swBase.platforms.includes('web-api'));

  const { nextProfile, nextSecrets } = mergeClientProfileUpdate(hwBase, {}, {
    wsSlug: 'acme-iot',
    productType: 'hybrid',
    platforms: ['edge-iot', 'web-api'],
    integrations: {
      trackers: {
        jiraBaseUrl: 'https://acme.atlassian.net',
        jiraEmail: 'lead@acme.com',
        jiraProjectKey: 'IOT',
        jiraApiToken: 'ATATT3x_secret_token',
        linearApiKey: 'lin_api_secret_123',
      },
      designCad: {
        cadBomPath: 'hardware/bom.csv',
      },
    },
  });

  assert.equal(nextProfile.productType, 'hybrid');
  assert.equal(nextProfile.integrations.trackers.jiraApiToken, undefined);
  assert.equal(nextProfile.integrations.trackers.linearApiKey, undefined);
  assert.equal(nextSecrets.jira.apiToken, 'ATATT3x_secret_token');
  assert.equal(nextSecrets.linear.apiKey, 'lin_api_secret_123');

  const sanitized = sanitizeClientProfileForResponse(nextProfile, nextSecrets);
    assert.equal(sanitized.secretsStatus.hasJiraToken, true);
  assert.equal(sanitized.secretsStatus.hasLinearKey, true);
  assert.equal(JSON.stringify(sanitized).includes('ATATT3x_secret_token'), false);
  assert.equal(JSON.stringify(sanitized).includes('lin_api_secret_123'), false);
});

test('PlantUML, D2, GraphQL, Protobuf ingestion and DOCKERNEL_ASSET intent routing', async () => {
  const protoRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-proto-d2-'));
  try {
    await fs.writeFile(
      path.join(protoRepo, 'flow.puml'),
      '@startuml\nClient -> Gateway : Auth Request\nGateway -> Service : Forward\n@enduml\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(protoRepo, 'arch-mesh.d2'),
      'edge -> worker: Dispatch\nworker -> kv: Persist\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(protoRepo, 'schema.graphql'),
      'type Query {\n  getOrder(id: ID!): Order\n}\ntype Order {\n  id: ID!\n}\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(protoRepo, 'billing.proto'),
      'service BillingService {\n  rpc CreateInvoice (InvoiceReq) returns (InvoiceRes);\n}\nmessage InvoiceReq { string id = 1; }\n',
      'utf8'
    );

    const engine = createDocOsEngine(protoRepo);
    const scan = await engine.scan();
    assert.ok(scan.diagrams.some((d) => d.format === 'plantuml' && d.edges.length >= 2));
    assert.ok(scan.diagrams.some((d) => d.format === 'd2' && d.edges.length >= 2));
    assert.ok(scan.protocolOperations.some((op) => op.protocol === 'GraphQL' && op.name === 'getOrder'));
    assert.ok(scan.protocolOperations.some((op) => op.protocol === 'gRPC' && op.name === 'CreateInvoice'));

    await engine.generate({ preset: 'saas-api' });
    const apiMdx = await fs.readFile(path.join(protoRepo, 'docs', '02-api-reference.mdx'), 'utf8');
    assert.match(apiMdx, /DOCKERNEL_SECTION:protocol-contracts/);
    assert.match(apiMdx, /CreateInvoice/);
    assert.match(apiMdx, /getOrder/);

    const rfcMdx = await fs.readFile(path.join(protoRepo, 'docs', '12-architecture-rfc.mdx'), 'utf8');
    assert.match(rfcMdx, /DOCKERNEL_ASSET:/);
    assert.match(rfcMdx, /architecture-topology/);
  } finally {
    await fs.rm(protoRepo, { recursive: true, force: true });
  }
});

test('buildFullProductGuide produces all 5 sections with 3840x2160 4K visuals for software and hardware', () => {
  const swGuide = buildFullProductGuide({ wsSlug: 'acme-saas', orgName: 'Acme SaaS', productType: 'software' });
  assert.equal(swGuide.guideUrl, '/guides/acme-saas');
  assert.equal(swGuide.rubricScore, 100);
  assert.ok(swGuide.sections.features.length >= 5);
  assert.ok(swGuide.sections.workflows.length === 5);
  assert.ok(swGuide.sections.steps.length >= 4);
  assert.ok(swGuide.sections.troubleshooting.length >= 3);
  assert.ok(swGuide.sections.faqs.length >= 4);
  for (const f of swGuide.sections.features) {
    assert.equal(f.visual.resolution, '3840x2160');
    assert.ok(f.visual.alt.length > 5);
    assert.match(f.visual.dataUrl, /^data:image\/svg\+xml/);
  }

  const hwGuide = buildFullProductGuide({ wsSlug: 'acme-iot', orgName: 'Acme IoT', productType: 'hardware', primaryPlatform: 'embedded-mcu', preset: 'manufacturing-iot' });
  assert.ok(hwGuide.sections.features.some((f) => f.id === 'feat-hardware'));
  assert.ok(hwGuide.sections.troubleshooting.some((t) => t.id === 'ts-hardware'));
});

test('scanWorkspace readOnly/cacheDir, patchDriftedDocs route-delta with USER_CONTENT preservation, and exportAllFormats manifest/attestation', async () => {
  const roSrc = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-ro-src-'));
  const cacheOut = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-ro-cache-'));
  const genOut = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-ro-gen-'));
  try {
    await fs.mkdir(path.join(roSrc, 'src'), { recursive: true });
    await fs.writeFile(
      path.join(roSrc, 'src', 'routes.js'),
      "export function register(app) { app.get('/api/ping', () => ({ ok: true })); }\n",
      'utf8'
    );

    // 1. readOnly: true without cacheDir leaves roSrc/.docos completely absent
    const scan1 = await scanWorkspace(roSrc, { readOnly: true });
    assert.equal(scan1.summary.totalSourceFiles, 1);
    await assert.rejects(fs.access(path.join(roSrc, '.docos')));

    // 2. readOnly: true with cacheDir writes cache/index to cacheDir only
    await scanWorkspace(roSrc, { readOnly: true, cacheDir: cacheOut });
    await assert.rejects(fs.access(path.join(roSrc, '.docos')));
    await fs.access(path.join(cacheOut, '.docos', 'scan-cache.json'));

    // 3. Generate into genOut, inject USER_CONTENT, then simulate new-route delta without hash drift
    const scratchScan = { ...scan1, rootDir: genOut, projectName: 'ro-demo' };
    await generateDocumentation(scratchScan, { preset: 'saas-api' });
    const overviewPath = path.join(genOut, 'docs', '01-overview.mdx');
    const origOverview = await fs.readFile(overviewPath, 'utf8');
    const customNote = 'PRESERVED_HUMAN_NOTE_ROUTE_DELTA';
    const withNote = origOverview.includes('<!-- USER_CONTENT_START -->')
      ? origOverview.replace('<!-- USER_CONTENT_START -->', `<!-- USER_CONTENT_START -->\n${customNote}`)
      : `${origOverview}\n<!-- USER_CONTENT_START -->\n${customNote}\n<!-- USER_CONTENT_END -->\n`;
    await fs.writeFile(overviewPath, withNote, 'utf8');

    const deltaScan = {
      ...scratchScan,
      sourceFiles: scratchScan.sourceFiles.map((sf) => ({ ...sf, status: 'verified' })),
      routes: [...scratchScan.routes, { method: 'POST', path: '/api/v2/deed-verify', source: 'src/routes.js' }],
    };
    const patchRes = await patchDriftedDocs(deltaScan);
    assert.ok(patchRes.patchedCount >= 1);
    assert.ok(patchRes.addedRoutes.includes('POST /api/v2/deed-verify'));
    assert.ok(patchRes.updatedFiles.includes('docs/02-api-reference.mdx'));
    const updatedOverview = await fs.readFile(overviewPath, 'utf8');
    assert.ok(updatedOverview.includes(customNote));

    // 4. exportAllFormats emits llms.txt, llms-full.txt, docs/mcp-manifest.json, docs/attestation.json
    const exp = await exportAllFormats(genOut);
    assert.ok(exp.exported.includes('llms.txt'));
    assert.ok(exp.exported.includes('llms-full.txt'));
    assert.ok(exp.exported.includes('docs/mcp-manifest.json'));
    assert.ok(exp.exported.includes('docs/attestation.json'));
    await fs.access(path.join(genOut, 'docs', 'mcp-manifest.json'));
    await fs.access(path.join(genOut, 'docs', 'attestation.json'));
  } finally {
    await fs.rm(roSrc, { recursive: true, force: true });
    await fs.rm(cacheOut, { recursive: true, force: true });
    await fs.rm(genOut, { recursive: true, force: true });
  }
});

test('Generator uses projectName in 08-product-user-guide, unifies 01-overview counts/groups, and filters subprocessors + maps KYC in 06-privacy', async () => {
  const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-gen-quality-'));
  try {
    const fakeScan = {
      rootDir: outDir,
      projectName: 'avana-nanban',
      languages: ['TypeScript'],
      summary: { totalSourceFiles: 4, routeCount: 99, tableCount: 99, driftedCount: 0, undocumentedCount: 4 },
      sourceFiles: [
        { path: 'app/(legal)/payment/layout.tsx', exports: ['Layout'], routes: [], status: 'undocumented' },
        { path: 'app/workspace/writer/page.tsx', exports: ['WriterPage'], routes: [], status: 'undocumented' },
        { path: 'app/api/deeds/route.ts', exports: ['POST'], routes: ['POST /api/deeds'], status: 'undocumented' },
        { path: 'shared/billing.ts', exports: ['calcGst'], routes: [], status: 'undocumented' },
      ],
      docFiles: [],
      specFiles: [],
      routes: [
        { method: 'GET', path: '/.well-known/openai-apps-challenge', source: 'app/.well-known/route.ts' },
        { method: 'GET', path: '/api/admin/logs', source: 'app/api/admin/logs/route.ts' },
        { method: 'POST', path: '/api/deeds', source: 'app/api/deeds/route.ts' },
      ],
      tables: ['deeds', 'users'],
      envVars: [],
      errorSignals: [],
      piiFields: ['aadhaar', 'dob', 'address', 'email'],
      outboundDomains: ['api.razorpay.com', 'www.reddit.com', 'wa.me', 'avanananban.com'],
      hardwareSignals: { isHardwareRepo: false, firmwareFiles: [], pinouts: [], protocols: [], voltageSpecs: [] },
      diagrams: [],
      cadAssets: [],
      iacConfigs: [],
      schemaModels: [],
      protocolOperations: [],
    };
    await generateDocumentation(fakeScan, { preset: 'saas-api' });

    const overview = await fs.readFile(path.join(outDir, 'docs', '01-overview.mdx'), 'utf8');
    assert.match(overview, /API Layer \(3 routes\)/);
    assert.match(overview, /Discovered API Routes \| 3 \|/);
    assert.match(overview, /Database Tables \/ Models \| 2 \|/);
    assert.match(overview, /app\/workspace\//);

    const privacy = await fs.readFile(path.join(outDir, 'docs', '06-privacy-data-policy.mdx'), 'utf8');
    assert.match(privacy, /`aadhaar` \| KYC & Statutory Identity/);
    assert.match(privacy, /`dob` \| KYC & Statutory Identity/);
    assert.match(privacy, /api\.razorpay\.com/);
    assert.equal(privacy.includes('www.reddit.com'), false);
    assert.equal(privacy.includes('wa.me'), false);

    const product = await fs.readFile(path.join(outDir, 'docs', '08-product-user-guide.mdx'), 'utf8');
    assert.match(product, /avana-nanban/);
    assert.equal(product.includes('npx dockernel studio'), false);
    assert.equal(product.includes('layout.tsx'), false);
    assert.match(product, /app\/workspace\/writer\/page\.tsx/);
    assert.match(product, /POST `\/api\/deeds`/);
    assert.equal(product.includes('openai-apps-challenge'), false);
  } finally {
    await fs.rm(outDir, { recursive: true, force: true });
  }
});
