import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createStudioServer } from '../src/index.mjs';

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  pw = require('c:/avana-family-recovery-v3/node_modules/playwright');
}

test('DocKernel Complete Browser E2E: Home Page, Studio Workflows, Release, Export Portal', async () => {
  const tempProject = await fs.mkdtemp(path.join(os.tmpdir(), 'dockernel-e2e-'));
  await fs.mkdir(path.join(tempProject, 'src'), { recursive: true });
  await fs.mkdir(path.join(tempProject, 'sops'), { recursive: true });

  await fs.writeFile(
    path.join(tempProject, 'package.json'),
    JSON.stringify({ name: 'e2e-sample-app', version: '1.2.0' }, null, 2),
    'utf8'
  );
  await fs.writeFile(
    path.join(tempProject, 'src', 'app.js'),
    `export function init(app) {\n  const secret = process.env.API_TOKEN;\n  app.get('/api/billing', () => { if (!secret) throw new Error('Missing token'); });\n}\n`,
    'utf8'
  );
  await fs.writeFile(
    path.join(tempProject, 'src', 'schema.sql'),
    `CREATE TABLE customers (id INT PRIMARY KEY, email VARCHAR(255));\n`,
    'utf8'
  );
  await fs.writeFile(
    path.join(tempProject, 'sops', 'runbook.txt'),
    'Emergency billing rollback procedure step 1.',
    'utf8'
  );

  const server = createStudioServer(tempProject);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const browser = await pw.chromium.launch({ headless: true });
  const consoleErrors = [];
  const pageErrors = [];

  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('dialog', async (dialog) => {
      await dialog.accept('v1.2.0');
    });

    // 1. Home Page E2E
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    const homeImagesOk = await page.evaluate(() =>
      Array.from(document.images).every((img) => img.complete && img.naturalWidth > 0)
    );
    assert.equal(homeImagesOk, true, 'All Home Page images must load');

    // Test Monthly / Yearly pricing toggle
    assert.match(await page.locator('#pricing').innerText(), /\$99/);
    await page.click('#billYearly');
    assert.match(await page.locator('#pricing').innerText(), /\$950/);

    // Navigate from Home -> Dashboard -> Studio
    await Promise.all([
      page.waitForURL(`${baseUrl}/dashboard`, { waitUntil: 'domcontentloaded' }),
      page.click('a[href="/dashboard"].btn-primary'),
    ]);
    await page.waitForSelector('#kpiPending');
    await Promise.all([
      page.waitForURL(`${baseUrl}/studio`, { waitUntil: 'domcontentloaded' }),
      page.click('a[href="/studio"].dk-btn-accent-sm'),
    ]);
    await page.waitForSelector('#metricsGrid .metric-card');
    await page.waitForSelector('#recommendedList li');

    // 2. Generate Docs + Verify SVG Mermaid Diagram
    await page.click('#generateBtn');
    await page.waitForFunction(() =>
      document.getElementById('activeFileLabel')?.textContent?.includes('01-overview.mdx')
    );
    const svgCount = await page.locator('#previewPane svg').count();
    assert.ok(svgCount >= 1, 'Offline Mermaid SVG diagram should render in preview');

    // Verify 5D Crystal Live Editorial Scorecard Badge & Breakdown Drawer
    await page.waitForFunction(() =>
      /Score:\s*\d+\/100/.test(document.getElementById('dk-score-label')?.textContent || '')
    );
    const scoreText = await page.locator('#dk-score-label').textContent();
    assert.match(scoreText || '', /Score:\s*(9\d|100)\/100/);
    assert.equal(await page.locator('#dk-score-panel').isVisible(), false);
    await page.click('#dk-score-badge');
    assert.equal(await page.locator('#dk-score-panel').isVisible(), true);
    assert.equal(await page.locator('#dk-score-badge').getAttribute('aria-expanded'), 'true');
    const checklistCount = await page.locator('#dk-section-checklist li').count();
    assert.ok(checklistCount >= 3, 'Section checklist should render required headings');
    const rubricParity = await page.evaluate(() => {
      const mdx = document.getElementById('editorArea')?.value || '';
      const file = document.getElementById('activeFileLabel')?.textContent || '';
      const preset = document.getElementById('presetSelect')?.value || 'all-purpose';
      const shared = window.DocKernelRubric?.evaluateEditorialRubric?.(file, mdx, { preset });
      const label = document.getElementById('dk-score-label')?.textContent || '';
      return { hasShared: Boolean(shared), sharedTotal: shared?.totalScore ?? null, label };
    });
    assert.equal(rubricParity.hasShared, true, 'window.DocKernelRubric must load in /studio');
    assert.match(rubricParity.label, new RegExp(`Score:\\s*${rubricParity.sharedTotal}\\/100`));
    await page.click('#dk-score-badge');
    assert.equal(await page.locator('#dk-score-panel').isVisible(), false);

    // 3. Search Bar
    await page.fill('#searchInput', 'billing');
    await page.waitForSelector('#searchResults:not(.hidden) li');
    const searchCount = await page.locator('#searchResults li').count();
    assert.ok(searchCount >= 1, 'Search should return matching results');

    // 4. Live API Runner + Insert Proof + Save to Disk
    await page.click('#verifyBtn');
    await page.waitForSelector('#insertProofBtn:not(.hidden)');
    await page.click('#insertProofBtn');
    const previewHtml = await page.locator('#previewPane').innerHTML();
    assert.match(previewHtml, /VERIFIED LIVE/);
    await page.click('#saveFileBtn');
    await page.waitForFunction(() =>
      document.getElementById('dirtyIndicator')?.classList.contains('hidden')
    );

    // 5. CLI Runner Tab
    await page.click('button[data-tab="cli"]');
    await page.click('#cliBtn');
    await page.waitForFunction(() =>
      document.getElementById('verifyResult')?.textContent?.includes('Exit 0')
    );

    // 6. Compliance Linter
    await page.click('#lintBtn');
    await page.waitForFunction(() =>
      document.getElementById('verifyResult')?.textContent?.includes('100/100')
    );

    // 7. Theme Toggle & Per-Client Settings / Integrations Hub Modal
    await page.click('#themeBtn');
    assert.equal(await page.getAttribute('html', 'data-theme'), 'light');
    await page.click('#settingsBtn');
    await page.waitForSelector('#settingsModal:not(.hidden)');
    await page.selectOption('#cfgProductType', 'hardware');
    await page.fill('#ollamaModelInput', 'qwen2.5-coder:14b');
    await page.click('.dk-settings-tab[data-settings-tab="integrations"]');
    await page.waitForSelector('#intCadHwBadge:not(.hidden)');
    await page.fill('#intJiraBaseUrl', 'https://acme.atlassian.net');
    await page.fill('#intJiraToken', 'secret_jira_tok_e2e');
    await page.click('#saveSettingsBtn');
    await page.waitForFunction(() =>
      document.getElementById('settingsModal')?.classList.contains('hidden') &&
      (document.getElementById('dkClientContextPill')?.textContent || '').includes('Hardware/IoT')
    );

    // Re-open settings: verify token is masked (Saved badge visible, input cleared) and other client remains isolated
    await page.click('#settingsBtn');
    await page.waitForSelector('#intJiraTokenBadge:not(.hidden)');
    assert.equal(await page.locator('#intJiraToken').inputValue(), '');
    const otherProfile = await page.evaluate(async () => {
      const r = await fetch('/api/workspace/client-profile?ws=other-client');
      return r.json();
    });
    assert.equal(otherProfile.profile.productType, 'software');
    assert.equal(otherProfile.profile.secretsStatus.hasJiraToken, false);
    await page.click('#closeSettingsBtn');
    await page.waitForFunction(() =>
      document.getElementById('settingsModal')?.classList.contains('hidden')
    );

    // 8. Export Readiness Modal + Multi-Step Click-to-Jump & LIFO Undo + Versioned Release
    await page.selectOption('#presetSelect', 'fintech');
    const originalOverview = await page.locator('#editorArea').inputValue();
    const twoMissing = originalOverview
      .replace(/##\s*4\.\s*Glossary & Key Concepts[\s\S]*?(?=##\s*5\.)/i, '')
      .replace(/##\s*6\.\s*Stakeholder RACI Matrix[\s\S]*?(?=##\s*7\.)/i, '');
    await page.fill('#editorArea', twoMissing);

    // Insert 1st missing scaffold (Glossary)
    await page.click('#exportBtn');
    await page.waitForFunction(() =>
      !document.getElementById('exportReadinessModal')?.classList.contains('hidden')
    );
    const exportScoreText = await page.locator('#exportScoreLabel').textContent();
    assert.match(exportScoreText || '', /Score:\s*\d+\/100/);
    const exportChecklistCount = await page.locator('#exportMissingSections li').count();
    assert.ok(exportChecklistCount >= 3, 'Export modal should list required sections');
    await page.waitForSelector('.dk-export-jump-btn');
    await page.click('.dk-export-jump-btn');
    await page.waitForFunction(() =>
      document.getElementById('exportReadinessModal')?.classList.contains('hidden') &&
      (document.getElementById('editorArea')?.value || '').includes('## Glossary')
    );

    // Insert 2nd missing scaffold (Stakeholder RACI Matrix)
    await page.click('#exportBtn');
    await page.waitForSelector('.dk-export-jump-btn');
    await page.click('.dk-export-jump-btn');
    await page.waitForFunction(() =>
      document.getElementById('exportReadinessModal')?.classList.contains('hidden') &&
      (document.getElementById('editorArea')?.value || '').includes('## Stakeholder RACI Matrix')
    );
    const bothInsertedVal = await page.locator('#editorArea').inputValue();
    assert.match(bothInsertedVal, /## Glossary/);
    assert.match(bothInsertedVal, /## Stakeholder RACI Matrix/);
    assert.match(bothInsertedVal, /\*\*fintech\*\*/);
    await page.waitForFunction(() =>
      /Score:\s*(9\d|100)\/100/.test(document.getElementById('dk-score-label')?.textContent || '')
    );

    // Verify stack depth indicator (2) and reverse-order LIFO undo
    assert.equal(await page.locator('#dk-undo-scaffold-btn').isVisible(), true);
    assert.match((await page.locator('#dk-undo-scaffold-btn').textContent()) || '', /\(2\)/);

    // 1st undo pops RACI, keeps Glossary
    await page.click('#dk-undo-scaffold-btn');
    const afterFirstUndo = await page.locator('#editorArea').inputValue();
    assert.doesNotMatch(afterFirstUndo, /## Stakeholder RACI Matrix/);
    assert.match(afterFirstUndo, /## Glossary/);
    assert.equal(await page.locator('#dk-undo-scaffold-btn').isVisible(), true);
    assert.doesNotMatch((await page.locator('#dk-undo-scaffold-btn').textContent()) || '', /\(2\)/);

    // 2nd undo pops Glossary, hides button
    await page.click('#dk-undo-scaffold-btn');
    const afterSecondUndo = await page.locator('#editorArea').inputValue();
    assert.doesNotMatch(afterSecondUndo, /## Glossary/);
    assert.equal(await page.locator('#dk-undo-scaffold-btn').isVisible(), false);
    await page.fill('#editorArea', originalOverview);

    // 8b. Verify manufacturing-iot preset + 13-hardware-safety-sop.mdx starter scaffolding
    await page.selectOption('#presetSelect', 'manufacturing-iot');
    await page.evaluate(() => {
      const label = document.getElementById('activeFileLabel');
      if (label) label.textContent = 'docs/13-hardware-safety-sop.mdx';
    });
    await page.fill('#editorArea', '---\ntitle: "Safety SOP"\nguideId: "13-hardware-safety-sop"\nversion: "v2.5.0"\nlastUpdated: "2026-12-16"\n---\n\n# Hardware Safety SOP\n\n## Required PPE & Lockout/Tagout (LOTO)\n\nWear ESD straps.\n\n## Field Calibration & Verification\n\nRun bench check.\n\n## Firmware Recovery & Fail-Safe Rollback\n\nHold recovery pin.\n');
    await page.click('#exportBtn');
    await page.waitForSelector('.dk-export-jump-btn');
    await page.click('.dk-export-jump-btn');
    await page.waitForFunction(() =>
      document.getElementById('exportReadinessModal')?.classList.contains('hidden') &&
      (document.getElementById('editorArea')?.value || '').includes('## Safety Hazard Definitions')
    );
    const hwInsertedVal = await page.locator('#editorArea').inputValue();
    assert.match(hwInsertedVal, /\*\*manufacturing-iot\*\*/);
    assert.match(hwInsertedVal, /DANGER/);
    await page.waitForFunction(() =>
      /Score:\s*(9\d|100)\/100/.test(document.getElementById('dk-score-label')?.textContent || '')
    );
    await page.click('#dk-undo-scaffold-btn');
    await page.selectOption('#presetSelect', 'fintech');
    await page.evaluate(() => {
      const label = document.getElementById('activeFileLabel');
      if (label) label.textContent = 'docs/01-overview.mdx';
    });
    await page.fill('#editorArea', originalOverview);

    await page.click('#releaseBtn');
    await page.waitForFunction(() =>
      document.getElementById('activeFileLabel')?.textContent?.includes('07-release-notes.mdx')
    );
    const clientPortalPath = path.join(tempProject, 'docs', 'client-release', 'v1.2.0', 'index.html');
    const clientPortalHtml = await fs.readFile(clientPortalPath, 'utf8');
    assert.match(clientPortalHtml, /Interactive API Explorer/);

    // 9. Open Exported Portal HTML in browser & test filter
    await page.setContent(clientPortalHtml, { waitUntil: 'load' });
    await page.fill('#filter', 'Release Notes');
    const visibleSections = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.doc-section')).filter((el) => el.style.display !== 'none').length
    );
    assert.ok(visibleSections >= 1, 'Portal section filter should match Release Notes');

    // 10. Organization Dashboard, 5-Role Invites, Revoke & Open in Studio flow
    await page.goto(`${baseUrl}/dashboard`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#kpiPending');
    const roleChipsCount = await page.locator('.dk-role-chip').count();
    assert.equal(roleChipsCount, 5, 'Dashboard should display all 5 invite role chips');

    await page.click('.dk-role-chip[data-role="Client"]');
    await page.fill('#inviteEmail', 'client@enterprise.io');
    await page.click('#btnCreateInvite');
    await page.waitForSelector('#inviteResultBox:not(.hidden)');
    const inviteUrlVal = await page.inputValue('#inviteResultUrl');
    assert.match(inviteUrlVal, /\/invite\?token=dk_inv_.*role=Client/);

    // Revoke v1.2.0 release from Releases & Portal tab
    await page.click('.dk-nav-tab[data-tab="client-portal"]');
    const revokeBtn = page.locator('.btn-revoke-rel[data-version="v1.2.0"]');
    if ((await revokeBtn.count()) > 0) {
      await revokeBtn.first().click();
      await page.waitForFunction(() => document.body.innerText.includes('Revoked'));
    }
    await page.click('.dk-nav-tab[data-tab="overview"]');

    // Open in Studio directly from Working Docs table
    const openStudioLink = page.locator('#workingDocsBody a:has-text("Open in Studio")').first();
    await Promise.all([
      page.waitForURL(/\/studio\?doc=/, { waitUntil: 'domcontentloaded' }),
      openStudioLink.click(),
    ]);
    await page.waitForSelector('#activeFileLabel');

    // Invite link landing sets invite session & shows invite banner
    await page.goto(inviteUrlVal, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#inviteBanner:not(.hidden)');
    const bannerRole = await page.textContent('#inviteBannerRole');
    assert.equal(bannerRole?.trim(), 'Client');

    // Strict Role Isolation: Client hides Overview & GST tabs
    const clientOverviewHidden = await page.evaluate(() =>
      document.querySelector('.dk-nav-tab[data-tab="overview"]')?.classList.contains('hidden')
    );
    assert.equal(clientOverviewHidden, true, 'Client role must hide Overview & Approvals tab');

    // Switch back to Admin / Technical Lead session for governance, billing & GST tests
    await page.evaluate(() => localStorage.removeItem('dockernel_user_session'));
    await page.goto(`${baseUrl}/dashboard`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#rolePreviewSelect:not([disabled])');
    await page.selectOption('#rolePreviewSelect', 'Technical Lead');

    // 11. Test Auto-Approve & Publish, Client Billing Tab, and GST Claim Tab
    await page.click('.dk-nav-tab[data-tab="overview"]');
    await page.click('#btnAutoApprovePublish');
    await page.waitForFunction(() => document.body.innerText.includes('Auto-approved'));

    await page.click('.dk-nav-tab[data-tab="client-portal"]');
    await page.fill('#cliName', 'Beta Corp');
    await page.fill('#cliEmail', 'beta@corp.io');
    await page.fill('#cliTitle', 'SDK Manual');
    await page.fill('#cliAmount', '15000');
    await page.click('#btnCreateClientInvoice');
    await page.waitForFunction(() => document.getElementById('clientInvoicesBody')?.innerText.includes('Beta Corp'));

    await page.click('.dk-nav-tab[data-tab="gst"]');
    await page.fill('#gstinInput', '33AAACD1234E1Z5');
    await page.fill('#gstLegalInput', 'Acme India Pvt Ltd');
    await page.click('#btnSaveGst');
    await page.waitForFunction(() => document.body.innerText.includes('GSTIN & tax claim profile saved!'));

    // 12. White-Label Client Portal (/portal) + Portal Version Switcher
    await page.goto(`${baseUrl}/portal`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#portalOrgTitle');
    await page.waitForFunction(() => (document.getElementById('portalVersionSelect')?.options.length || 0) >= 2);
    await page.selectOption('#portalVersionSelect', 'v2.2.0');
    await page.waitForSelector('#portalArchivedBanner:not(.hidden)');
    assert.match((await page.locator('#portalArchivedText').textContent()) || '', /archived release v2\.2\.0/i);
    await page.click('#btnSwitchLatestVersion');
    await page.waitForFunction(() =>
      document.getElementById('portalArchivedBanner')?.classList.contains('hidden') &&
      document.getElementById('portalVersionSelect')?.value === 'v2.4.0'
    );
    const badVerRes = await fetch(`${baseUrl}/api/workspace/portal-bundle?ws=default&version=../bad`);
    assert.equal(badVerRes.status, 400);
    await page.click('#btnAcceptPortal');
    await page.waitForFunction(() => document.body.innerText.includes('accepted!'));

    // 13. Contact Us / Enquiry submission on /portal -> Avana Nanban Admin Reply & Follow-Up on /studio
    await page.click('#dk-open-enquiry-btn');
    await page.waitForSelector('#dk-enquiry-modal:not(.hidden)');
    await page.fill('#enqName', 'Karthik Rao');
    await page.fill('#enqEmail', 'karthik@acme-iot.com');
    await page.fill('#enqOrg', 'Acme IoT');
    await page.selectOption('#enqProductType', 'hybrid');
    await page.fill('#enqSubject', 'Hardware LOTO & API Enquiry');
    await page.fill('#enqMessage', 'Need onboarding walkthrough for hybrid gateway.');
    await page.click('#enqSubmitBtn');
    await page.waitForSelector('#enqConfirmBox:not(.hidden)');
    assert.match((await page.locator('#enqConfirmBox').textContent()) || '', /Enquiry submitted \(ENQ-/);
    await page.click('#dk-close-enquiry-btn');

    await page.goto(`${baseUrl}/studio`, { waitUntil: 'domcontentloaded' });
    await page.click('#studioEnquiriesBtn');
    await page.waitForSelector('#adminEnquiriesModal:not(.hidden)');
    await page.waitForFunction(() =>
      (document.getElementById('adminEnquiriesList')?.textContent || '').includes('Hardware LOTO & API Enquiry')
    );
    await page.fill('#enqReplyBody', 'Scheduled onboarding session and shared LOTO guide.');
    await page.click('#btnSendEnqReply');
    await page.waitForFunction(() =>
      (document.getElementById('adminEnquiryDetail')?.textContent || '').includes('Scheduled onboarding session and shared LOTO guide.')
    );
    await page.fill('#enqFollowUpNote', 'Send calibration checklist');
    await page.click('#btnAddEnqFollowUp');
    await page.waitForFunction(() =>
      (document.getElementById('adminEnquiryDetail')?.textContent || '').includes('Send calibration checklist')
    );
    await page.click('#closeAdminEnquiriesBtn');

    // Verify dedicated /admin route renders unread badge, read toggle, and thread
    await page.goto(`${baseUrl}/admin`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#dk-admin-unread-badge');
    await page.waitForFunction(() =>
      (document.getElementById('adminInboxList')?.textContent || '').includes('Hardware LOTO & API Enquiry')
    );
    await page.click('.adm-item-btn');
    await page.waitForFunction(() =>
      (document.getElementById('dk-admin-unread-badge')?.textContent || '').includes('0 unread')
    );

    // 14. Embedded Studio Interactive HTML Guide Card & /guides/:slug 4K Interactive Page
    await page.goto(`${baseUrl}/studio`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#dkOpenHtmlGuideLink');
    const guideHref = await page.locator('#dkOpenHtmlGuideLink').getAttribute('href');
    assert.match(guideHref || '', /^\/guides\//);
    await page.click('#dkSyncHtmlGuideBtn');
    // 14b. 4K Drawings Tab -> Generate & Insert DOCKERNEL_ASSET with Alt Text into MDX
    await page.click('.runner-tabs .tab-btn[data-tab="drawings"]');
    await page.fill('#drawingAltInput', 'Custom 4K Architecture Blueprint');
    await page.click('#btnGenDrawing');
    await page.click('#btnInsertDrawingMdx');
    const insertedMdx = await page.locator('#editorArea').inputValue();
    assert.match(insertedMdx, /<!-- DOCKERNEL_ASSET:studio-/);
    assert.match(insertedMdx, /!\[Custom 4K Architecture Blueprint\]\(assets\/4k\//);
    await page.goto(`${baseUrl}${guideHref}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#gvSlideNextBtn');
    await page.click('#gvSlideNextBtn');
    assert.match((await page.locator('#gvSlideCounter').textContent()) || '', /^Slide 2 \/ 5/);
    await page.click('#gvSlidePlayBtn');
    assert.match((await page.locator('#gvSlidePlayBtn').textContent()) || '', /Play Slideshow/);
    await page.waitForSelector('#gvFeaturesGrid .gv-card');
    assert.ok((await page.locator('#gvFeaturesGrid .gv-card').count()) >= 5);
    await page.click('.gv-step-cb');
    assert.match((await page.locator('#gvProgressLabel').textContent()) || '', /^1 \//);
    await page.click('#gvTroubleList details.gv-acc summary');
    await page.fill('#guideSearchInput', 'RBAC');
    await page.fill('#guideSearchInput', '');
    await page.click('.gv-4k-wrap');
    await page.waitForSelector('#dk4kLightbox:not(.hidden)');
    assert.match((await page.locator('#gvLightboxTitle').textContent()) || '', /3840×2160 4K/);
    await page.click('#gvLightboxClose');
    await page.click('#gvQrBtn');
    await page.waitForSelector('#dkQrModal:not(.hidden)');
    await page.click('#gvQrCloseBtn');
    const gvOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert.equal(gvOverflow, true);

    // 15. Avana Nanban Admin (/admin) Mailbox Settings & Outbound Outreach Workflow
    await page.goto(`${baseUrl}/admin`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#adminMailSettingsBtn');
    await page.click('#adminMailSettingsBtn');
    await page.waitForSelector('#adminMailboxModal:not(.hidden)');
    await page.fill('#mbFromEmail', 'founders@techwrittech.com');
    await page.click('#saveAdminMailboxBtn');
    await page.waitForSelector('#adminMailboxModal.hidden', { state: 'attached' });
    await page.click('#tabOutreachBtn');
    await page.waitForSelector('#adminOutreachSection:not(.hidden)');
    await page.fill('#outCompany', 'Acme API');
    await page.fill('#outFirstName', 'Maya');
    await page.fill('#outToEmail', 'maya@acme.dev');
    await page.click('#btnApplyOutreachTpl');
    await page.click('#btnSendOutreachMail');
    await page.waitForFunction(() => {
      const el = document.getElementById('adminSentMailboxList');
      return el && el.textContent && el.textContent.includes('maya@acme.dev');
    });

    // 16. /dashboard Client Onboarding, Client-Wise Cards & 4-Block Selector -> Universal Studio
    await page.goto(`${baseUrl}/dashboard`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#dkDocTypeGrid .dk-4block-card');
    assert.equal(await page.locator('#dkDocTypeGrid .dk-4block-card').count(), 4);
    await page.click('#dkBtnQuickAddClient');
    await page.waitForSelector('#obStep2:not(.hidden)');
    await page.fill('#obNewClientName', 'TechRight');
    await page.fill('#obNewClientTaxId', '29ABCDE1234F1Z5');
    await page.fill('#obNewClientUrl', 'https://techright.example.com');
    await page.selectOption('#obNewClientDocBlock', 'software');
    await page.click('#btnObAddClient');
    await page.click('#btnObFinishStep2');
    await page.waitForFunction(() => {
      const el = document.getElementById('dkClientCardsRow');
      return el && el.textContent && el.textContent.includes('TechRight');
    });
    await page.fill('#dkCatalogUrlInput', 'https://techright.example.com');
    await page.click('#dkBtnGenPolicies');
    await page.waitForSelector('#dkStudioContextBar:not(.hidden)');
    await page.waitForSelector('#dkStudioUrlScanner:not(.hidden)');
    await page.click('#dkBtnInspectProductUrl');
    await page.waitForFunction(() => {
      const ed = document.getElementById('editorArea');
      return ed && ed.value && ed.value.includes('Privacy, Cookie & Data Policy');
    });
    await page.click('.dk-draft-load[data-key="docs/08-product-user-guide.mdx"]');
    await page.waitForFunction(() => {
      const ed = document.getElementById('editorArea');
      return ed && ed.value && ed.value.includes('Product Catalog & Guide');
    });
    await page.click('.dk-draft-load[data-key="docs/14-terms-dpa-aup.mdx"]');
    await page.waitForFunction(() => {
      const ed = document.getElementById('editorArea');
      return ed && ed.value && ed.value.includes('Acceptable Use');
    });
    await page.click('#dkBtnGenBlockPack');
    await page.waitForFunction(() => {
      const ed = document.getElementById('editorArea');
      return ed && ed.value && ed.value.includes('essential session cookies only');
    });

    // 17. Client-Scoped Studio Mode on /portal.html
    await page.goto(`${baseUrl}/portal.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#btnToggleClientStudio');
    await page.click('#btnToggleClientStudio');
    await page.waitForSelector('#dkClientStudioPanel:not(.hidden)');
    await page.click('.dk-cstudio-tab[data-ctab="clientTabStudioNotes"]');
    await page.waitForSelector('#clientTabStudioNotes:not(.hidden)');
    await page.fill('#dkNoteSectionInput', 'API Auth');
    await page.fill('#dkNoteTextInput', 'Please clarify token rotation.');
    await page.click('#dkSubmitNoteBtn');
    await page.waitForFunction(() => {
      const el = document.getElementById('dkClientNotesList');
      return el && el.textContent && el.textContent.includes('Please clarify token rotation.');
    });
    await page.click('.dk-portal-cb[data-ck="auth"]');
    assert.equal((await page.locator('#dkPortalCheckProgress').textContent())?.trim(), '1 / 4');
    await page.click('.dk-cstudio-tab[data-ctab="clientTabVisuals"]');
    await page.click('.dk-portal-4k-card');
    await page.waitForSelector('#dkPortal4kLightbox:not(.hidden)');
    await page.click('#dkPortalLbClose');
    const portalOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert.equal(portalOverflow, true);

    // 17b. Client-only controls on /portal.html + Full Deed + Highlight & Suggest Change
    const roleText = (await page.locator('#portalRoleText').textContent())?.trim();
    assert.equal(roleText, 'Client Portal');
    assert.equal(await page.locator('#portalOrgControls').count(), 0);
    await page.click('#btnPortalFullDeed');
    await page.waitForSelector('body.portal-fullscreen-reader');
    await page.click('#btnPortalSuggestHighlight');
    await page.waitForSelector('#portalHighlightModal:not(.hidden)');
    await page.fill('#hlSuggestedText', 'Clarified token rotation window (24h).');
    await page.fill('#hlCommentInput', 'Highlight suggestion: please clarify rotation window.');
    await page.click('#portalHighlightForm button[type="submit"]');
    await page.waitForFunction(() => {
      const log = document.getElementById('portalRequestLog');
      return log && log.textContent && log.textContent.includes('Highlight suggestion: please clarify rotation window.');
    });
    await page.click('#btnFullPortalDoc');

    // 18. Role-Specific Work Studio (/studio) across Technical Writer, Reviewer, and Client
    await page.goto(`${baseUrl}/studio`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#dkRoleStudioBar');
    await page.selectOption('#dkStudioRoleSelect', 'Technical Writer');
    await page.waitForFunction(() => {
      const b = document.getElementById('dkActiveRoleBadge');
      return b && b.textContent && b.textContent.includes('Technical Writer');
    });
    await page.click('#dkRoleCapsBtn');
    await page.waitForSelector('#dkRoleCapsDrawer:not(.hidden)');
    await page.selectOption('#dkStudioRoleSelect', 'Client');
    await page.waitForFunction(() => {
      const b = document.getElementById('dkActiveRoleBadge');
      const scanBtn = document.getElementById('scanBtn');
      return b && b.textContent && b.textContent.includes('Client') && scanBtn && scanBtn.disabled === true;
    });

    // 19. Product Owner Role & Context-Aware Thread Panel + Automation Apply
    await page.selectOption('#dkStudioRoleSelect', 'Product Owner');
    await page.waitForFunction(() => {
      const b = document.getElementById('dkActiveRoleBadge');
      return b && b.textContent && b.textContent.includes('Product Owner');
    });
    await page.click('#dkToggleThreadPanelBtn');
    await page.waitForSelector('#dkThreadPanel:not(.hidden)');
    await page.fill('#dkThreadBody', 'Gap: missing 429 rate limit table in 02-api-reference.mdx');
    await page.click('#dkBtnPostThread');
    await page.waitForFunction(() => {
      const p = document.getElementById('dkThreadProposals');
      return p && p.querySelector('.dk-apply-auto-btn');
    });
    await page.click('.dk-apply-auto-btn');
    await page.waitForFunction(() => {
      const ed = document.getElementById('editorArea');
      return ed && ed.value && ed.value.includes('Resolved Gap Note');
    });

    assert.deepEqual(consoleErrors, [], `Console errors found: ${consoleErrors.join('; ')}`);
    assert.deepEqual(pageErrors, [], `Page errors found: ${pageErrors.join('; ')}`);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempProject, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }).catch(() => {});
  }
});

test('Responsive Layout & Scroll Hygiene across Mobile (390x844), Tablet (768x1024), and Desktop (1440x900)', async () => {
  const tempProject = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-responsive-e2e-'));
  const server = createStudioServer({ defaultRootDir: tempProject });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const browser = await pw.chromium.launch({ headless: true });

  try {
    const viewports = [
      { name: 'mobile', width: 390, height: 844 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'desktop', width: 1440, height: 900 },
    ];

    for (const vp of viewports) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      for (const route of ['/', '/dashboard', '/studio', '/portal', '/admin', '/guides/default']) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(250);
        const layout = await page.evaluate(() => {
          const navRight = document.querySelector('.dk-nav-right');
          return {
            scrollW: document.documentElement.scrollWidth,
            innerW: window.innerWidth,
            navRightOk: !navRight || navRight.getBoundingClientRect().right <= window.innerWidth + 1,
          };
        });
        assert.ok(
          layout.scrollW <= layout.innerW,
          `Horizontal overflow on ${vp.name} ${route}: scrollWidth=${layout.scrollW} > innerWidth=${layout.innerW}`
        );
        assert.equal(layout.navRightOk, true, `.dk-nav-right overflows viewport on ${vp.name} ${route}`);
      }

      // Verify #settingsModal and #fsCopilotProof label on /studio
      await page.goto(`${baseUrl}/studio`, { waitUntil: 'domcontentloaded' });
      const proofText = await page.locator('#fsCopilotProof').textContent();
      assert.match(proofText || '', /Verify & Attach Proof/);
      await page.click('#settingsBtn');
      await page.waitForSelector('#settingsModal:not(.hidden)');
      const modalFits = await page.evaluate(() => {
        const card = document.querySelector('#settingsModal .modal-card');
        if (!card) return false;
        return card.getBoundingClientRect().width <= window.innerWidth;
      });
      assert.equal(modalFits, true, `Settings modal overflows viewport on ${vp.name}`);
      await page.click('#closeSettingsBtn');

      if (vp.name === 'mobile' || vp.name === 'desktop') {
        await page.evaluate(() => window.openDkUpgradeModal({ plan: 'pro', reason: 'E2E Upgrade Test' }));
        await page.waitForSelector('#dkUpgradeModal:not(.hidden)');
        await page.selectOption('#dkUpCurrency', 'INR');
        await page.fill('#dkUpSeats', '2');
        await page.dispatchEvent('#dkUpSeats', 'input');
        const gstText = await page.locator('#dkUpGst').textContent();
        assert.match(gstText || '', /₹/);
        await page.click('#dkUpCheckoutBtn');
        await page.waitForFunction(() => {
          const st = document.getElementById('dkUpStatus');
          return st && st.textContent && st.textContent.includes('RAZORPAY');
        });
        const upFits = await page.evaluate(() => {
          const card = document.querySelector('#dkUpgradeModal .modal-card');
          return card ? card.getBoundingClientRect().width <= window.innerWidth : false;
        });
        assert.equal(upFits, true, `Upgrade modal overflows viewport on ${vp.name}`);
        await page.click('#dkUpgradeCloseBtn');
      }

      await page.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempProject, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }).catch(() => {});
  }
});
