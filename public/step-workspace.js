(function () {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const STEP_DEFS = {
    1: {
      title: 'Step 1: Sync & Import',
      icon: '/assets/crystal-sandbox.jpg',
      subtitle: 'Connect local code, GitHub PRs, or legacy docs and run initial secret-safe scan.',
      subs: [
        { id: '1a', title: '1a. Connect Source (Local / GitHub / OpenAPI)', role: 'Developer / Lead', desc: 'Connect a GitHub repo in 1 click or scan your local workspace path.', customType: 'githubConnect', actionLabel: 'Run Code Scan', actionFn: () => document.getElementById('scanBtn')?.click() },
        { id: '1b', title: '1b. Upload Legacy Doc / Product Roadmap', role: 'Technical Writer', desc: 'Import existing docs or roadmap to detect gaps and contradictions.', actionLabel: 'Open Doc Plan', actionFn: () => document.querySelector('.runner-tabs .tab-btn[data-tab="plan"]')?.click() },
        { id: '1c', title: '1c. Verify .env / .pem Secret Exclusion', role: 'Reviewer / Security', desc: 'Confirm zero secrets or private keys are included in generated bundle.', actionLabel: 'Verify Exclusion', actionFn: () => document.getElementById('scanBtn')?.click() },
      ],
    },
    2: {
      title: 'Step 2: Industry Plan',
      icon: '/assets/crystal-views.jpg',
      subtitle: 'Lock industry preset, regional compliance framework, and required guides (01–08).',
      subs: [
        { id: '2a', title: '2a. Select Industry & Compliance Region', role: 'Technical Lead', desc: 'Choose FinTech, HealthTech, SaaS, or Regulated SOP preset.', actionLabel: 'Focus Preset', actionFn: () => document.getElementById('presetSelect')?.focus() },
        { id: '2b', title: '2b. Run Gap & Contradiction Audit', role: 'Technical Writer', desc: 'Compare scanned routes/code against promised documentation.', actionLabel: 'Open Gap Audit', actionFn: () => document.querySelector('.rail-btn[data-rail-tab="gap"]')?.click() },
        { id: '2c', title: '2c. Lock Required Guides (01–08)', role: 'Technical Lead', desc: 'Finalize required architecture, API, install, and troubleshooting guides.', actionLabel: 'Open Doc Plan', actionFn: () => document.querySelector('.runner-tabs .tab-btn[data-tab="plan"]')?.click() },
      ],
    },
    3: {
      title: 'Step 3: Style, Template & Client Assignment',
      icon: '/assets/crystal-twin.jpg',
      subtitle: 'Assign the target Client Workspace for delivery, writing style, and branding.',
      subs: [
        { id: '3a', title: '3a. Choose Writing Style & Template', role: 'Technical Writer', desc: 'Select Developer-First, Executive, End-User Visual, or Compliance.', actionLabel: 'Focus Style', actionFn: () => document.getElementById('writingStyleSelect')?.focus() },
        { id: '3b', title: '3b. Configure Org Logo & Branding', role: 'Organization Admin', desc: 'Upload custom organization logo in Profile & Branding.', actionLabel: 'Open Profile & Logo', actionFn: () => document.getElementById('profileBtn')?.click() },
        { id: '3c', title: '3c. Select Target Client for Delivery', role: 'Technical Lead / Manager', desc: 'Choose which client workspace receives this documentation release.', customType: 'clientSelect' },
        { id: '3d', title: '3d. Configure Output Formats', role: 'Technical Writer', desc: 'Enable MDX, Branded A4 PDF, Try-It Portal, llms.txt & MCP.', actionLabel: 'Test Export', actionFn: () => document.getElementById('exportBtn')?.click() },
      ],
    },
    4: {
      title: 'Step 4: Generate, Assign Roles & Translate',
      icon: '/assets/unique-icon-os.jpg',
      subtitle: 'Assign Working Author, Reviewer, and Lead/Approver roles, then generate & verify.',
      subs: [
        { id: '4a', title: '4a. Assign Working, Reviewer & Lead/Approver Roles', role: 'Technical Lead / Manager', desc: 'Assign who writes/syncs, who verifies, and who approves this release.', customType: 'roleAssign' },
        { id: '4b', title: '4b. Generate Full Guides & 4K Diagrams', role: 'Working / Author', desc: 'Compile full industry guides and 4K architecture diagrams.', actionLabel: 'Generate Docs', actionFn: () => document.getElementById('generateBtn')?.click() },
        { id: '4c', title: '4c. Live API / CLI Proof Verification', role: 'Working / Reviewer', desc: 'Execute live endpoints and embed [VERIFIED LIVE] proofs.', actionLabel: 'Open API Runner', actionFn: () => document.querySelector('.runner-tabs .tab-btn[data-tab="api"]')?.click() },
        { id: '4d', title: '4d. Translate Selected Languages', role: 'Working / Author', desc: 'Translate guides into selected regional languages (8+ incl. RTL Urdu).', actionLabel: 'Focus Language', actionFn: () => document.getElementById('docLangSelect')?.focus() },
      ],
    },
    5: {
      title: 'Step 5: Review & Release',
      icon: '/assets/crystal-compliance.jpg',
      subtitle: 'Run compliance linter, send to assigned reviewer/lead, and complete 2/2 sign-off.',
      subs: [
        { id: '5a', title: '5a. Run Compliance & SOP Linter', role: 'Reviewer / QA', desc: 'Ensure 100/100 compliance score with zero TODOs or broken links.', actionLabel: 'Run Lint', actionFn: () => document.getElementById('lintBtn')?.click() },
        { id: '5b', title: '5b. Send for Peer / Reviewer / Lead Review', role: 'Working / Author', desc: 'Notify assigned Reviewer and Lead across Studio & Slack/Teams.', actionLabel: 'Send for Review', actionFn: () => document.getElementById('btnPipelineSendReview')?.click() },
        { id: '5c', title: '5c. Complete 2/2 Multi-Signer Approval', role: 'Lead / Approver', desc: 'Lock cryptographic 2/2 approval before release.', actionLabel: 'Open Dashboard Queue', actionFn: () => window.open('/dashboard', '_blank', 'noopener') },
      ],
    },
    6: {
      title: 'Step 6: Finalize',
      icon: '/assets/crystal-attest.jpg',
      subtitle: 'Generate SHA-256 attestation & immutable release snapshot.',
      subs: [
        { id: '6a', title: '6a. Snapshot Versioned Release & Attestation', role: 'Lead / Approver', desc: 'Create immutable release bundle with SHA-256 attestation.json.', actionLabel: 'Create Release', actionFn: () => document.getElementById('releaseBtn')?.click() },
        { id: '6b', title: '6b. Verify Pre-Delivery Checklist', role: 'Reviewer / Lead', desc: 'Confirm watermark rules, tier gates, and audit log.', actionLabel: 'Sync Platforms', actionFn: () => document.getElementById('btnPipelineSyncAll')?.click() },
      ],
    },
    7: {
      title: 'Step 7: Client Portal Delivery',
      icon: '/assets/crystal-published.jpg',
      subtitle: 'Deliver to the assigned Client Portal and collect acceptance sign-off.',
      subs: [
        { id: '7a', title: '7a. Open Branded Client Portal', role: 'Lead / Client', desc: 'Launch the target client portal in a dedicated screen.', actionLabel: 'Open Client Portal', actionFn: () => window.open(`/w/${encodeURIComponent(getTargetClientSlug())}/portal?view=fullscreen`, '_blank', 'noopener') },
        { id: '7b', title: '7b. Verify Client Acceptance / Sandbox', role: 'Client', desc: 'Client inspects live API sandbox and clicks Accept Deliverable.', actionLabel: 'Check Portal Status', actionFn: () => window.open(`/w/${encodeURIComponent(getTargetClientSlug())}/portal`, '_blank', 'noopener') },
      ],
    },
    8: {
      title: 'Step 8: Publish & Invoice',
      icon: '/assets/crystal-views.jpg',
      subtitle: 'Publish final bundle, GST invoice, and notify client stakeholders.',
      subs: [
        { id: '8a', title: '8a. Publish Final Bundle & GST Invoice', role: 'Organization / Lead', desc: 'Confirm live release and GST invoice in Dashboard.', actionLabel: 'Open Dashboard', actionFn: () => window.open(`/dashboard?ws=${encodeURIComponent(getTargetClientSlug())}`, '_blank', 'noopener') },
        { id: '8b', title: '8b. Trigger Platform Release Notification', role: 'Lead / Manager', desc: 'Broadcast release summary to Slack / MS Teams / Webhooks.', actionLabel: 'Sync All Platforms', actionFn: () => document.getElementById('btnPipelineSyncAll')?.click() },
      ],
    },
    9: {
      title: 'Step 9: Client Review, Fix & Republish',
      icon: '/assets/crystal-org.jpg',
      subtitle: 'Handle post-publish client requests, changes, or corrections role-wise.',
      subs: [
        { id: '9a', title: '9a. Fix (Technical Writer / Developer)', role: 'Working / Author', desc: 'Resolve client change or correction request in MDX & code.', actionLabel: 'Open Client Requests', actionFn: () => document.getElementById('clientCyclePanel')?.classList.remove('hidden') },
        { id: '9b', title: '9b. Verify (Reviewer / QA)', role: 'Reviewer / QA', desc: 'Verify fixed guide and re-run live proof checks.', actionLabel: 'Mark Verify', actionFn: () => document.querySelector('#clientCycleStages button[data-cstage="verify"]')?.click() },
        { id: '9c', title: '9c. Approve (Manager / Technical Lead)', role: 'Lead / Approver', desc: 'Approve verified fix for client republish.', actionLabel: 'Mark Approve', actionFn: () => document.querySelector('#clientCycleStages button[data-cstage="approve"]')?.click() },
        { id: '9d', title: '9d. Release & Republish', role: 'Lead / Owner', desc: 'Republish updated bundle and resolve open client requests.', actionLabel: 'Release & Republish', actionFn: () => document.querySelector('#clientCycleStages button[data-cstage="republish"]')?.click() },
      ],
    },
    10: {
      title: 'Step 10: vNext Increment',
      icon: '/assets/crystal-agency.jpg',
      subtitle: 'Audit Promised vs Delivered and prepare the next version increment.',
      subs: [
        { id: '10a', title: '10a. Run Promised vs Delivered Gap Audit', role: 'Technical Lead', desc: 'Verify all roadmap & SOW deliverables against published docs.', actionLabel: 'Run Gap Audit', actionFn: () => document.getElementById('btnPromisedVsDelivered')?.click() },
        { id: '10b', title: '10b. Increment Version for vNext', role: 'Technical Lead', desc: 'Prepare next release branch and PR drift monitoring.', actionLabel: 'Bump Patch Version', actionFn: () => {
          const inp = document.getElementById('pipelineVerInput');
          if (inp) inp.value = 'v2.4.2';
        } },
      ],
    },
  };

  let workspacesList = [{ id: 'ws-default', name: 'Primary Organization', slug: 'default', industry: 'saas-api' }];
  let stepState = {
    stepProgress: {},
    targetClient: 'default',
    step4Assignments: { author: 'Technical Writer', reviewer: 'Reviewer', approver: 'Technical Lead' },
  };
  let currentStepView = 1;

  function getActiveWsSlug() {
    const sess = (() => { try { return JSON.parse(localStorage.getItem('dockernel_user_session') || '{}'); } catch { return {}; } })();
    return new URLSearchParams(window.location.search).get('ws') || sess.wsSlug || 'default';
  }
  function getTargetClientSlug() {
    return stepState.targetClient || getActiveWsSlug();
  }

  async function saveStepState() {
    const wsSlug = getActiveWsSlug();
    localStorage.setItem(`dockernel_step_state:${wsSlug}`, JSON.stringify(stepState));
    if (['localhost', '127.0.0.1'].includes(window.location.hostname)) return;
    await fetch(`/api/workspace/step-progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wsSlug, ...stepState }),
    }).catch(() => {});
  }

  function syncPipelineDoneBadges() {
    document.querySelectorAll('.p-step-btn').forEach((btn) => {
      const n = Number(btn.getAttribute('data-pstep'));
      const def = STEP_DEFS[n];
      const doneList = stepState.stepProgress?.[n] || [];
      const allDone = def && doneList.length >= def.subs.length;
      if (allDone) btn.classList.add('done');
    });
  }

  function renderClientWsDropdowns() {
    const activeWs = getActiveWsSlug();
    const topSel = document.getElementById('studioClientWsSelect');
    if (topSel) {
      topSel.innerHTML = workspacesList.map((w) => `<option value="${esc(w.slug)}">WS: ${esc(w.name)}</option>`).join('');
      if (workspacesList.some((w) => w.slug === activeWs)) topSel.value = activeWs;
    }
    const step3Sel = document.getElementById('step3TargetClientSelect');
    if (step3Sel) {
      step3Sel.innerHTML = workspacesList.map((w) => `<option value="${esc(w.slug)}">${esc(w.name)} (${esc(w.slug)})</option>`).join('');
      step3Sel.value = stepState.targetClient || activeWs;
    }
    const navPortal = document.getElementById('navClientPortalLink');
    if (navPortal) navPortal.href = `/w/${encodeURIComponent(getTargetClientSlug())}/portal`;
  }

  function triggerCrystalPulse(card) {
    if (!card) return;
    card.classList.remove('is-animating');
    void card.offsetWidth;
    card.classList.add('is-animating');
  }

  function renderCrystalCardGrid(cards, gridClass = 'dk-mode-grid') {
    return `<div class="${gridClass}">${cards.map((c) => `
      <div class="dk-mode-card ${c.accent} ${c.active ? 'active' : ''}" ${c.attrName}="${esc(c.attrVal)}" role="button" tabindex="0">
        <img class="dk-mode-crystal" src="${esc(c.icon)}" alt="${esc(c.title)}" />
        <span class="dk-mode-badge">${esc(c.badge)}${c.active ? ' · Active ✓' : ''}</span>
        <strong style="font-size:${gridClass === 'dk-mode-grid-4' ? '13.5px' : '14px'};color:#fff;">${c.title}</strong>
        ${c.desc ? `<p style="font-size:11.5px;color:#cbd5e1;margin:6px 0 10px;">${c.desc}</p>` : ''}
        ${c.bullets ? `<ul class="dk-mode-list">${c.bullets.map((b) => `<li>&bull; ${b}</li>`).join('')}</ul>` : ''}
        <button type="button" class="dk-mode-cta">${c.cta}</button>
      </div>`).join('')}</div>`;
  }

  function renderStep2SubScreen(tab, { curPreset, curRegion, lockedGuides }) {
    const host = document.getElementById('step2SubScreenHost');
    if (!host) return;
    if (tab === '2a') {
      const presets = [
        ['saas-api', 'SaaS & Developer APIs'], ['fintech', 'FinTech & Payments'],
        ['healthtech', 'HealthTech & Clinical'], ['manufacturing-iot', 'Manufacturing & IoT'],
        ['ecommerce', 'E-Commerce & Retail'], ['enterprise-it', 'Enterprise IT'],
        ['regulated-sop', 'Regulated / ISO / SOC2'], ['all-purpose', 'All-Purpose'],
      ];
      const regions = [
        ['IN', 'India (DPDP Act 2023 + GST)'], ['US', 'United States (SOC2 / HIPAA)'],
        ['EU', 'European Union (GDPR)'], ['UK', 'UK / UAE / Singapore'],
      ];
      host.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;">
          <div>
            <strong style="font-size:12.5px;color:#fff;">Select Industry Preset (8 Supported)</strong>
            <div class="dk-pill-grid">${presets.map(([k, lbl]) => `<button type="button" class="dk-crystal-pill ${curPreset === k ? 'active' : ''}" data-preset="${k}"><span>${lbl}</span><span>${curPreset === k ? '✓' : ''}</span></button>`).join('')}</div>
          </div>
          <div>
            <strong style="font-size:12.5px;color:#fff;">Select Compliance Region</strong>
            <div class="dk-pill-grid">${regions.map(([k, lbl]) => `<button type="button" class="dk-crystal-pill ${curRegion === k ? 'active' : ''}" data-region="${k}"><span>${lbl}</span><span>${curRegion === k ? '✓' : ''}</span></button>`).join('')}</div>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;margin-top:12px;">
          <button type="button" id="btnLock2aNext" class="btn btn-sm btn-emerald">Lock 2a &amp; Continue to 2b &rarr;</button>
        </div>`;
      host.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
        const sel = document.getElementById('presetSelect');
        if (sel) sel.value = b.dataset.preset;
        stepState.industryScope = b.dataset.preset;
        saveStepState();
        renderStepWorkspace(2);
      }));
      host.querySelectorAll('[data-region]').forEach((b) => b.addEventListener('click', () => {
        stepState.complianceRegion = b.dataset.region;
        saveStepState();
        renderStepWorkspace(2);
      }));
      document.getElementById('btnLock2aNext')?.addEventListener('click', () => {
        toggleSubDone(2, '2a', true);
        stepState.step2SubTab = '2b';
        saveStepState();
        renderStepWorkspace(2);
      });
    } else if (tab === '2b') {
      host.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <strong style="font-size:12.5px;color:#fff;">Promised vs Delivered Gap &amp; Contradiction Audit</strong>
          <div style="display:flex;gap:8px;">
            <button type="button" id="btnRun2bAudit" class="btn btn-sm btn-primary">Run Live Gap Audit</button>
            <button type="button" id="btnLock2bNext" class="btn btn-sm btn-emerald">Approve 2b &amp; Continue to 2c &rarr;</button>
          </div>
        </div>
        <div style="font-size:12px;color:#cbd5e1;display:flex;flex-direction:column;gap:6px;">
          <div>&#10003; API Routes &amp; OpenAPI Endpoints: <strong style="color:#34d399;">Synced &amp; Verified</strong></div>
          <div>&#10003; Secret Exclusion (.env / .pem / .key): <strong style="color:#34d399;">Enforced</strong></div>
          <div>&#9888; Roadmap / Legacy Doc Drift: <span id="step2bAuditStatus">Click "Run Live Gap Audit" or open Gap Audit rail to auto-patch.</span></div>
        </div>`;
      document.getElementById('btnRun2bAudit')?.addEventListener('click', () => {
        document.querySelector('.rail-btn[data-rail-tab="gap"]')?.click();
        const st = document.getElementById('step2bAuditStatus');
        if (st) st.innerHTML = '<strong style="color:#34d399;">Gap Audit Opened &amp; Synced ✓</strong>';
      });
      document.getElementById('btnLock2bNext')?.addEventListener('click', () => {
        toggleSubDone(2, '2b', true);
        stepState.step2SubTab = '2c';
        saveStepState();
        renderStepWorkspace(2);
      });
    } else {
      const all10 = ['01-overview.mdx','02-api-reference.mdx','03-operations-guide.mdx','04-installation-guide.mdx','05-troubleshooting.mdx','06-privacy-data-policy.mdx','07-security-auth-compliance.mdx','08-product-user-guide.mdx','09-quickstart-sdk-examples.mdx','10-changelog-migration.mdx'];
      host.innerHTML = `
        <strong style="font-size:12.5px;color:#fff;">Lock Required Guides (01–10)</strong>
        <div class="dk-pill-grid">${all10.map((g) => {
          const on = lockedGuides.includes(g);
          return `<button type="button" class="dk-crystal-pill ${on ? 'active' : ''}" data-lockguide="${g}"><span>docs/${g}</span><span>${on ? '✓' : '+'}</span></button>`;
        }).join('')}</div>
        <div style="display:flex;justify-content:flex-end;justify-content:space-between;align-items:center;margin-top:12px;">
          <span style="font-size:12px;color:#34d399;font-weight:600;">${lockedGuides.length} / 10 Guides Locked for Generation</span>
          <button type="button" id="btnLock2cProceed" class="btn btn-sm btn-emerald">Lock Plan &amp; Proceed to Step 3 &rarr;</button>
        </div>`;
      host.querySelectorAll('[data-lockguide]').forEach((b) => b.addEventListener('click', () => {
        const g = b.dataset.lockguide;
        const next = lockedGuides.includes(g) ? lockedGuides.filter((x) => x !== g) : [...lockedGuides, g];
        stepState.lockedGuides = next;
        saveStepState();
        renderStepWorkspace(2);
      }));
      document.getElementById('btnLock2cProceed')?.addEventListener('click', () => {
        toggleSubDone(2, '2c', true);
        renderStepWorkspace(3);
      });
    }
  }

  function renderStepWorkspace(stepNum) {
    currentStepView = Math.max(1, Math.min(10, Number(stepNum) || 1));
    const def = STEP_DEFS[currentStepView];
    if (!def) return;
    const panel = document.getElementById('stepWorkspaceView');
    if (!panel) return;
    panel.classList.remove('hidden');

    document.getElementById('stepWsIcon').src = def.icon;
    document.getElementById('stepWsTitle').textContent = def.title;
    document.getElementById('stepWsSubtitle').textContent = def.subtitle;

    const doneSubs = Array.isArray(stepState.stepProgress?.[currentStepView]) ? stepState.stepProgress[currentStepView] : [];
    document.getElementById('stepWsProgressPill').textContent = `${doneSubs.length} / ${def.subs.length} Completed`;

    const existingModeWrap = document.getElementById('step1ModeSelectorWrap');
    if (existingModeWrap) existingModeWrap.remove();
    const listEl = document.getElementById('stepWsSubList');

    if (currentStepView === 1) {
      const activeMode = stepState.creationMode || 'code-sync';
      const modeWrap = document.createElement('div');
      modeWrap.id = 'step1ModeSelectorWrap';
      modeWrap.innerHTML = `
        <div style="margin-top:14px;">
          <div style="font-size:13px;font-weight:700;color:#f8fafc;">Choose Your Documentation Starting Mode</div>
          <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">Select how your organization wants to create, enhance, or sync your 10-guide manual.</div>
          ${renderCrystalCardGrid([
            { accent: 'mode-scratch', active: activeMode === 'scratch', attrName: 'data-mode', attrVal: 'scratch', icon: '/assets/crystal-mode-scratch.jpg', badge: 'Guided Authoring', title: '1. Start from Scratch', bullets: ['Blank 10-guide skeleton (01–10)', 'Industry preset section prompts', 'Live MDX + AI Copilot editor'], cta: 'Start from Scratch &rarr;' },
            { accent: 'mode-import', active: activeMode === 'existing-docs', attrName: 'data-mode', attrVal: 'existing-docs', icon: '/assets/crystal-mode-import.jpg', badge: 'Import & Enhance', title: '2. Build from Previous Docs', bullets: ['Upload .docx, .pdf, .md, Confluence', 'Preserves 100% of existing prose', 'Auto-maps gaps &amp; restyles cleanly'], cta: 'Import Existing Docs &rarr;' },
            { accent: 'mode-sync', active: activeMode === 'code-sync', attrName: 'data-mode', attrVal: 'code-sync', icon: '/assets/crystal-mode-sync.jpg', badge: 'Repo & OpenAPI', title: '3. Code-Grounded Sync', bullets: ['Scan local repo, OpenAPI, Prisma', 'Attach [VERIFIED LIVE] API proofs', 'Surgical merge without overwrites'], cta: 'Sync Code &amp; APIs &rarr;' },
          ])}
          <div class="dk-mode-safetybar">
            <button type="button" id="btnResetBlankScratch" class="btn btn-sm">&#8634; Reset to Blank Scratch (Auto-saves rollback snapshot)</button>
            <span style="color:#34d399;font-weight:600;">&#9679; Safe Mode: .env / .pem / .key excluded</span>
          </div>
        </div>
      `;
      listEl.parentNode.insertBefore(modeWrap, listEl);

      modeWrap.querySelectorAll('.dk-mode-card').forEach((card) => {
        card.addEventListener('click', async () => {
          const mode = card.dataset.mode;
          triggerCrystalPulse(card);
          modeWrap.querySelectorAll('.dk-mode-card').forEach((c) => c.classList.remove('active'));
          card.classList.add('active');
          stepState.creationMode = mode;
          await saveStepState();

          if (mode === 'scratch') {
            const preset = document.getElementById('presetSelect')?.value || 'saas-api';
            await fetch(`/api/workspace/generate?ws=${encodeURIComponent(getActiveWsSlug())}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ creationMode: 'scratch', preset }),
            }).catch(() => {});
            toggleSubDone(1, '1a', true);
            document.getElementById('generateBtn')?.click();
          } else if (mode === 'existing-docs') {
            document.querySelector('.runner-tabs .tab-btn[data-tab="plan"]')?.click();
            toggleSubDone(1, '1b', true);
          } else if (mode === 'code-sync') {
            document.getElementById('step1GithubRepo')?.focus();
            document.getElementById('scanBtn')?.click();
            toggleSubDone(1, '1a', true);
          }
          setTimeout(() => { if (currentStepView === 1) renderStepWorkspace(1); }, 520);
        });
      });

      document.getElementById('btnResetBlankScratch')?.addEventListener('click', async () => {
        const ws = getActiveWsSlug();
        try {
          const snapKey = `dockernel_snapshot_${ws}_${Date.now()}`;
          localStorage.setItem(snapKey, JSON.stringify({ savedAt: new Date().toISOString(), stepState }));
        } catch {}
        stepState.creationMode = 'scratch';
        stepState.stepProgress = {};
        await saveStepState();
        const preset = document.getElementById('presetSelect')?.value || 'saas-api';
        await fetch(`/api/workspace/generate?ws=${encodeURIComponent(ws)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ creationMode: 'scratch', preset, reset: true }),
        }).catch(() => {});
        syncPipelineDoneBadges();
        renderStepWorkspace(1);
      });
    } else if (currentStepView === 2) {
      const activeScope = stepState.industryScope || 'saas-api';
      const activeSubTab = stepState.step2SubTab || '2a';
      const curPreset = document.getElementById('presetSelect')?.value || 'saas-api';
      const curRegion = stepState.complianceRegion || 'IN';
      const lockedGuides = Array.isArray(stepState.lockedGuides) && stepState.lockedGuides.length
        ? stepState.lockedGuides
        : ['01-overview.mdx','02-api-reference.mdx','03-operations-guide.mdx','04-installation-guide.mdx','05-troubleshooting.mdx','06-privacy-data-policy.mdx','07-security-auth-compliance.mdx','08-product-user-guide.mdx','09-quickstart-sdk-examples.mdx','10-changelog-migration.mdx'];

      const wrap = document.createElement('div');
      wrap.id = 'step1ModeSelectorWrap';
      wrap.innerHTML = `
        <div style="margin-top:14px;">
          <div style="font-size:13px;font-weight:700;color:#f8fafc;">Select Industry Scope &amp; Compliance Plan</div>
          <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">Lock your industry preset, regional compliance, and required 10-guide suite (01–10).</div>
          ${renderCrystalCardGrid([
            { accent: 'mode-scratch', active: activeScope === 'saas-api', attrName: 'data-scope', attrVal: 'saas-api', icon: '/assets/crystal-views.jpg', badge: 'API & SDK Suite', title: '1. SaaS &amp; Developer APIs', bullets: ['10-guide SaaS + Quickstart SDKs', 'OpenAPI &amp; live endpoint proofs', 'llms.txt &amp; MCP AI manifest'], cta: 'Select SaaS Preset &rarr;' },
            { accent: 'mode-import', active: activeScope === 'fintech', attrName: 'data-scope', attrVal: 'fintech', icon: '/assets/crystal-compliance.jpg', badge: 'Compliance Lock', title: '2. Regulated (FinTech / Health / ISO)', bullets: ['PCI-DSS, HIPAA PHI, ISO 27001', 'IN DPDP / US SOC2 / EU GDPR', '2/2 multi-signer audit trail'], cta: 'Select Regulated &rarr;' },
            { accent: 'mode-sync', active: activeScope === 'enterprise-it', attrName: 'data-scope', attrVal: 'enterprise-it', icon: '/assets/crystal-twin.jpg', badge: 'Ops & Runbooks', title: '3. Enterprise IT / IoT / E-Com', bullets: ['LOTO safety &amp; gateway SOPs', 'Order/webhook recovery runbook', 'RPO/RTO &amp; SRE escalation'], cta: 'Select Enterprise &rarr;' },
          ])}
          <div class="dk-substep-tabs">
            <button type="button" class="dk-substep-tab ${activeSubTab === '2a' ? 'active' : ''}" data-subtab="2a">2a. Lock Preset &amp; Region</button>
            <button type="button" class="dk-substep-tab ${activeSubTab === '2b' ? 'active' : ''}" data-subtab="2b">2b. Gap &amp; Contradiction Audit</button>
            <button type="button" class="dk-substep-tab ${activeSubTab === '2c' ? 'active' : ''}" data-subtab="2c">2c. Lock Required Guides (01–10)</button>
          </div>
          <div id="step2SubScreenHost" class="dk-subpanel"></div>
        </div>
      `;
      listEl.parentNode.insertBefore(wrap, listEl);

      renderStep2SubScreen(activeSubTab, { curPreset, curRegion, lockedGuides });

      wrap.querySelectorAll('.dk-mode-card').forEach((card) => card.addEventListener('click', () => {
        triggerCrystalPulse(card);
        const scope = card.dataset.scope;
        stepState.industryScope = scope;
        const sel = document.getElementById('presetSelect');
        if (sel) sel.value = scope;
        toggleSubDone(2, '2a', true);
        saveStepState();
        setTimeout(() => { if (currentStepView === 2) renderStepWorkspace(2); }, 460);
      }));
      wrap.querySelectorAll('.dk-substep-tab').forEach((t) => t.addEventListener('click', () => {
        stepState.step2SubTab = t.dataset.subtab;
        saveStepState();
        renderStepWorkspace(2);
      }));
    } else if (currentStepView === 3) {
      const curStyle = document.getElementById('writingStyleSelect')?.value || 'developer-first';
      const wrap = document.createElement('div');
      wrap.id = 'step1ModeSelectorWrap';
      wrap.innerHTML = `
        <div style="margin-top:14px;">
          <div style="font-size:13px;font-weight:700;color:#f8fafc;">Choose Writing Style &amp; Target Client</div>
          <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">Restyle presentation without altering your prose, assign branding, and select client workspace.</div>
          ${renderCrystalCardGrid([
            { accent: 'mode-scratch', active: curStyle === 'developer-first', attrName: 'data-style', attrVal: 'developer-first', icon: '/assets/crystal-sandbox.jpg', badge: 'Technical Precision', title: '1. Developer-First', bullets: ['Code-heavy, cURL &amp; schemas', 'Architecture SVG flowcharts', 'Zero-fluff API walkthroughs'], cta: 'Apply Developer Style &rarr;' },
            { accent: 'mode-import', active: curStyle === 'executive-brief', attrName: 'data-style', attrVal: 'executive-brief', icon: '/assets/crystal-org.jpg', badge: 'Stakeholder Ready', title: '2. Executive &amp; Client', bullets: ['Business impact &amp; SLA summary', 'Clean A4 PDF + Cover &amp; Index', 'Preserves user-written prose'], cta: 'Apply Executive Style &rarr;' },
            { accent: 'mode-sync', active: curStyle === 'step-by-step', attrName: 'data-style', attrVal: 'step-by-step', icon: '/assets/crystal-video.jpg', badge: 'Guided & Audited', title: '3. End-User Visual &amp; Compliance', bullets: ['Step-by-step UI screenshots', 'Glossary &amp; FAQ checklists', 'GDPR / DPDP / SOC2 framing'], cta: 'Apply Visual Style &rarr;' },
          ])}
        </div>
      `;
      listEl.parentNode.insertBefore(wrap, listEl);
      wrap.querySelectorAll('.dk-mode-card').forEach((card) => card.addEventListener('click', () => {
        triggerCrystalPulse(card);
        const st = card.dataset.style;
        const sel = document.getElementById('writingStyleSelect');
        if (sel) { sel.value = st; sel.dispatchEvent(new Event('change')); }
        toggleSubDone(3, '3a', true);
        setTimeout(() => { if (currentStepView === 3) renderStepWorkspace(3); }, 460);
      }));
    } else if (currentStepView === 8) {
      const wrap = document.createElement('div');
      wrap.id = 'step1ModeSelectorWrap';
      wrap.innerHTML = `
        <div style="margin-top:14px;">
          <div style="font-size:13px;font-weight:700;color:#f8fafc;">Choose Delivery &amp; Publication Channels</div>
          <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">Deliver final branded portal, executive PDF/DOCX manual, AI endpoints, and GST invoice.</div>
          ${renderCrystalCardGrid([
            { accent: 'mode-scratch', active: false, attrName: 'data-deliver', attrVal: 'portal', icon: '/assets/crystal-published.jpg', badge: 'Live Hosted', title: '1. Branded Client Portal', bullets: ['Custom domain SSL portal', 'Interactive Try-It API explorer', 'Role-wise client review controls'], cta: 'Publish Portal &#8599;' },
            { accent: 'mode-import', active: false, attrName: 'data-deliver', attrVal: 'bundle', icon: '/assets/crystal-attest.jpg', badge: 'Print & Offline', title: '2. PDF &amp; DOCX Executive Bundle', bullets: ['Cover Page + Clickable PDF Index', 'Inline SVG diagrams &amp; tables', 'SHA-256 Appendix + GST Invoice'], cta: 'Download Bundle &rarr;' },
            { accent: 'mode-sync', active: false, attrName: 'data-deliver', attrVal: 'ai', icon: '/assets/unique-icon-os.jpg', badge: 'Agent Ready', title: '3. AI Endpoints (llms.txt + MCP)', bullets: ['llms.txt &amp; llms-full.txt', 'mcp-manifest.json resource feed', 'Slack / Teams release webhook'], cta: 'Publish AI Feed &rarr;' },
          ])}
        </div>
      `;
      listEl.parentNode.insertBefore(wrap, listEl);
      wrap.querySelectorAll('.dk-mode-card').forEach((card) => card.addEventListener('click', () => {
        triggerCrystalPulse(card);
        const ch = card.dataset.deliver;
        if (ch === 'portal') window.open(`/w/${encodeURIComponent(getActiveWsSlug())}/portal`, '_blank', 'noopener');
        else if (ch === 'bundle') document.getElementById('exportBtn')?.click();
        else if (ch === 'ai') window.open('/llms.txt', '_blank', 'noopener');
        toggleSubDone(8, '8a', true);
      }));
    } else if (currentStepView === 9) {
      const wrap = document.createElement('div');
      wrap.id = 'step1ModeSelectorWrap';
      wrap.innerHTML = `
        <div style="margin-top:14px;">
          <div style="font-size:13px;font-weight:700;color:#f8fafc;">Client Change Request &amp; Role-Wise Resolution Flow</div>
          ${renderCrystalCardGrid([
            { accent: 'mode-scratch', active: false, attrName: 'data-stage', attrVal: '9a', icon: '/assets/crystal-mode-scratch.jpg', badge: 'Writer / Dev', title: '9a. Fix', desc: 'Apply code/doc patch in Full-Screen Editor', cta: 'Mark Fixed &rarr;' },
            { accent: 'mode-import', active: false, attrName: 'data-stage', attrVal: '9b', icon: '/assets/crystal-views.jpg', badge: 'Reviewer / QA', title: '9b. Verify', desc: 'Re-run lint (100/100) &amp; live API proof', cta: 'Verify Fix &rarr;' },
            { accent: 'mode-sync', active: false, attrName: 'data-stage', attrVal: '9c', icon: '/assets/crystal-compliance.jpg', badge: 'Technical Lead', title: '9c. Approve', desc: 'Sign off patch &amp; bump release version', cta: 'Approve Patch &rarr;' },
            { accent: 'mode-import', active: false, attrName: 'data-stage', attrVal: '9d', icon: '/assets/crystal-published.jpg', badge: 'Owner / Lead', title: '9d. Republish', desc: 'Push live &amp; resolve client request', cta: 'Republish Now &rarr;' },
          ], 'dk-mode-grid-4')}
        </div>
      `;
      listEl.parentNode.insertBefore(wrap, listEl);
      wrap.querySelectorAll('.dk-mode-card').forEach((card) => card.addEventListener('click', () => {
        triggerCrystalPulse(card);
        toggleSubDone(9, card.dataset.stage, true);
        if (card.dataset.stage === '9a') document.getElementById('btnFullEdit')?.click();
        else if (card.dataset.stage === '9b') document.getElementById('lintBtn')?.click();
        else if (card.dataset.stage === '9d') window.open(`/w/${encodeURIComponent(getActiveWsSlug())}/portal`, '_blank', 'noopener');
      }));
    }

    listEl.innerHTML = def.subs.map((sub) => {
      const isDone = doneSubs.includes(sub.id);
      let extraHtml = '';
      if (sub.customType === 'githubConnect') {
        extraHtml = `
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;">
            <div style="display:flex;gap:6px;">
              <input id="step1GhOwner" type="text" placeholder="GitHub user/org or PAT" style="flex:1;padding:5px 8px;font-size:11.5px;" />
              <button type="button" id="btnStep1LoadRepos" class="btn btn-sm">Load Repos</button>
            </div>
            <select id="step1GhRepoPicker" class="hidden" style="padding:5px 8px;font-size:11.5px;"></select>
            <div style="display:flex;gap:6px;">
              <input id="step1GithubRepo" type="text" placeholder="owner/repo (e.g. expressjs/express)" style="flex:1;padding:5px 8px;font-size:11.5px;" />
              <input id="step1GithubBranch" type="text" value="main" placeholder="branch" style="width:76px;padding:5px 8px;font-size:11.5px;" />
            </div>
            <div style="display:flex;gap:6px;align-items:center;">
              <button type="button" id="btnStep1ConnectGh" class="btn btn-sm btn-emerald">Connect GitHub Repo</button>
              <span id="step1GhStatus" style="font-size:11px;color:var(--ok);">${stepState.githubConn ? esc(`Connected ${stepState.githubConn.repo} (${stepState.githubConn.fileCount} files) ✓`) : ''}</span>
            </div>
          </div>`;
      } else if (sub.customType === 'clientSelect') {
        extraHtml = `
          <div style="display:flex;gap:6px;margin-top:8px;align-items:center;">
            <select id="step3TargetClientSelect" style="flex:1;padding:5px 8px;font-size:12px;"></select>
            <button type="button" id="step3NewClientBtn" class="btn btn-sm">+ New Client</button>
          </div>`;
      } else if (sub.customType === 'roleAssign') {
        const a = stepState.step4Assignments || {};
        const opts = (selVal) => ['Technical Writer', 'Developer', 'Reviewer', 'Manager', 'Technical Lead']
          .map((r) => `<option value="${r}" ${selVal === r ? 'selected' : ''}>${r}</option>`).join('');
        extraHtml = `
          <div style="display:grid;grid-template-columns:1fr;gap:6px;margin-top:8px;font-size:11px;">
            <label>Working / Author: <select id="step4AuthorRole" style="width:100%;margin-top:2px;">${opts(a.author || 'Technical Writer')}</select></label>
            <label>Reviewer / QA: <select id="step4ReviewerRole" style="width:100%;margin-top:2px;">${opts(a.reviewer || 'Reviewer')}</select></label>
            <label>Lead / Approver: <select id="step4ApproverRole" style="width:100%;margin-top:2px;">${opts(a.approver || 'Technical Lead')}</select></label>
          </div>`;
      }
      return `
        <div style="padding:12px;border-radius:12px;border:1px solid ${isDone ? 'var(--ok,#10b981)' : 'var(--border)'};background:var(--panel-alt);display:flex;flex-direction:column;gap:6px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
            <strong style="font-size:13px;">${esc(sub.title)}</strong>
            <span class="pill" style="font-size:10px;">${esc(sub.role)}</span>
          </div>
          <p style="margin:0;font-size:12px;color:var(--muted);line-height:1.4;">${esc(sub.desc)}</p>
          ${extraHtml}
          <div style="display:flex;gap:6px;margin-top:auto;padding-top:8px;">
            ${sub.actionLabel ? `<button type="button" class="btn btn-sm btn-primary btn-sub-action" data-subid="${esc(sub.id)}">${esc(sub.actionLabel)}</button>` : ''}
            <button type="button" class="btn btn-sm ${isDone ? 'btn-emerald' : ''} btn-sub-done" data-subid="${esc(sub.id)}">${isDone ? '✓ Completed' : 'Mark Done'}</button>
          </div>
        </div>`;
    }).join('');

    renderClientWsDropdowns();

    listEl.querySelectorAll('.btn-sub-action').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sub = def.subs.find((s) => s.id === btn.dataset.subid);
        if (sub?.actionFn) sub.actionFn();
        toggleSubDone(currentStepView, sub.id, true);
      });
    });
    listEl.querySelectorAll('.btn-sub-done').forEach((btn) => {
      btn.addEventListener('click', () => toggleSubDone(currentStepView, btn.dataset.subid));
    });

    document.getElementById('btnStep1LoadRepos')?.addEventListener('click', async () => {
      const raw = document.getElementById('step1GhOwner')?.value.trim() || 'expressjs';
      const isToken = raw.startsWith('ghp_') || raw.startsWith('github_pat_');
      const r = await fetch('/api/integrations/github/repos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isToken ? { token: raw } : { owner: raw }),
      }).then((res) => res.json()).catch(() => ({ repos: [] }));
      const sel = document.getElementById('step1GhRepoPicker');
      if (sel && Array.isArray(r.repos) && r.repos.length) {
        sel.innerHTML = r.repos.map((rp) => `<option value="${esc(rp.fullName)}" data-branch="${esc(rp.defaultBranch)}">${esc(rp.fullName)} (${rp.private ? 'Private' : 'Public'})</option>`).join('');
        sel.classList.remove('hidden');
        document.getElementById('step1GithubRepo').value = r.repos[0].fullName;
        document.getElementById('step1GithubBranch').value = r.repos[0].defaultBranch;
      }
    });
    document.getElementById('step1GhRepoPicker')?.addEventListener('change', (e) => {
      const opt = e.target.selectedOptions?.[0];
      if (document.getElementById('step1GithubRepo')) document.getElementById('step1GithubRepo').value = e.target.value;
      if (document.getElementById('step1GithubBranch') && opt?.dataset?.branch) document.getElementById('step1GithubBranch').value = opt.dataset.branch;
    });

    document.getElementById('btnStep1ConnectGh')?.addEventListener('click', async () => {
      const repo = document.getElementById('step1GithubRepo')?.value.trim();
      const branch = document.getElementById('step1GithubBranch')?.value.trim() || 'main';
      const statusEl = document.getElementById('step1GhStatus');
      if (!repo) { if (statusEl) statusEl.textContent = 'Enter owner/repo'; return; }
      if (statusEl) statusEl.textContent = 'Connecting...';
      const r = await fetch('/api/integrations/github/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wsSlug: getActiveWsSlug(), repo, branch }),
      }).then((res) => res.json()).catch(() => ({ ok: false }));
      if (r?.ok) {
        stepState.githubConn = { repo: r.repo, fileCount: r.fileCount, branch: r.branch };
        if (statusEl) statusEl.textContent = `Connected ${r.repo} (${r.fileCount} files) ✓`;
        toggleSubDone(1, '1a', true);
      } else if (statusEl) {
        statusEl.textContent = r?.error || 'Check repo format';
      }
    });

    document.getElementById('step3TargetClientSelect')?.addEventListener('change', (e) => {
      stepState.targetClient = e.target.value;
      renderClientWsDropdowns();
      toggleSubDone(3, '3c', true);
    });
    document.getElementById('step3NewClientBtn')?.addEventListener('click', () => {
      document.getElementById('newClientWsModal')?.classList.remove('hidden');
    });

    ['step4AuthorRole', 'step4ReviewerRole', 'step4ApproverRole'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', () => {
        stepState.step4Assignments = {
          author: document.getElementById('step4AuthorRole')?.value || 'Technical Writer',
          reviewer: document.getElementById('step4ReviewerRole')?.value || 'Reviewer',
          approver: document.getElementById('step4ApproverRole')?.value || 'Technical Lead',
        };
        toggleSubDone(4, '4a', true);
      });
    });
  }

  function toggleSubDone(stepNum, subId, forceTrue = null) {
    const arr = Array.isArray(stepState.stepProgress[stepNum]) ? [...stepState.stepProgress[stepNum]] : [];
    const idx = arr.indexOf(subId);
    if (forceTrue === true) {
      if (idx === -1) arr.push(subId);
    } else if (idx === -1) {
      arr.push(subId);
    } else {
      arr.splice(idx, 1);
    }
    stepState.stepProgress[stepNum] = arr;
    saveStepState();
    syncPipelineDoneBadges();
    renderStepWorkspace(stepNum);
  }

  // Wire topbar client workspace switcher & modal
  document.getElementById('studioClientWsSelect')?.addEventListener('change', (e) => {
    const nextWs = e.target.value || 'default';
    const url = new URL(window.location.href);
    url.searchParams.set('ws', nextWs);
    window.location.href = url.toString();
  });
  document.getElementById('studioNewClientWsBtn')?.addEventListener('click', () => document.getElementById('newClientWsModal')?.classList.remove('hidden'));
  document.getElementById('closeNewClientWsBtn')?.addEventListener('click', () => document.getElementById('newClientWsModal')?.classList.add('hidden'));
  document.getElementById('cancelNewClientWsBtn')?.addEventListener('click', () => document.getElementById('newClientWsModal')?.classList.add('hidden'));
  document.getElementById('newClientProductType')?.addEventListener('change', (e) => {
    const pt = e.target.value;
    const indSel = document.getElementById('newClientWsIndustry');
    if (indSel) {
      indSel.value = (pt === 'hardware' || pt === 'hybrid') ? 'manufacturing-iot' : 'saas-api';
    }
    const defaults = pt === 'hardware'
      ? ['embedded-mcu', 'edge-iot']
      : pt === 'hybrid'
        ? ['edge-iot', 'web-api']
        : ['web-api', 'cloud-saas'];
    document.querySelectorAll('#newClientPlatforms input[type="checkbox"]').forEach((cb) => {
      cb.checked = defaults.includes(cb.value);
    });
  });

  document.getElementById('saveNewClientWsBtn')?.addEventListener('click', async () => {
    const name = document.getElementById('newClientWsName')?.value.trim();
    if (!name) return;
    const productType = document.getElementById('newClientProductType')?.value || 'software';
    const industry = document.getElementById('newClientWsIndustry')?.value || 'saas-api';
    const platforms = [...document.querySelectorAll('#newClientPlatforms input[type="checkbox"]:checked')].map((cb) => cb.value);
    const sess = (() => { try { return JSON.parse(localStorage.getItem('dockernel_user_session') || '{}'); } catch { return {}; } })();
    const r = await fetch('/api/workspace/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email: sess.email || '', industry, productType, platforms }),
    });
    const rec = await r.json();
    if (rec?.slug) {
      const orgId = (sess.orgName || 'default-org').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      try {
        localStorage.setItem(`dk_client_profile:${orgId}:${rec.slug}`, JSON.stringify({
          wsSlug: rec.slug,
          clientId: rec.slug,
          orgId,
          productType,
          platforms,
          primaryPlatform: platforms[0] || 'web-api',
          preset: industry,
        }));
      } catch {}
      workspacesList.push(rec);
      stepState.targetClient = rec.slug;
      await saveStepState();
      document.getElementById('newClientWsModal')?.classList.add('hidden');
      const url = new URL(window.location.href);
      url.searchParams.set('ws', rec.slug);
      window.location.href = url.toString();
    }
  });

  document.getElementById('btnBackToStudio')?.addEventListener('click', () => {
    document.getElementById('stepWorkspaceView')?.classList.add('hidden');
  });
  document.getElementById('btnCompleteStepAndNext')?.addEventListener('click', () => {
    const def = STEP_DEFS[currentStepView];
    if (def) {
      stepState.stepProgress[currentStepView] = def.subs.map((s) => s.id);
      saveStepState();
      syncPipelineDoneBadges();
    }
    const next = currentStepView >= 10 ? 1 : currentStepView + 1;
    renderStepWorkspace(next);
  });

  document.querySelectorAll('.p-step-btn').forEach((btn) => {
    btn.addEventListener('click', () => renderStepWorkspace(Number(btn.getAttribute('data-pstep'))));
  });

  (async function initStepWorkspace() {
    const wsSlug = getActiveWsSlug();
    const sess = (() => { try { return JSON.parse(localStorage.getItem('dockernel_user_session') || '{}'); } catch { return {}; } })();
    try {
      const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);
      const [dashRes, progRes] = isLocal ? [{}, {}] : await Promise.all([
        fetch(`/api/workspace/dashboard?ws=${encodeURIComponent(wsSlug)}&email=${encodeURIComponent(sess.email || '')}`).then((r) => r.json()).catch(() => ({})),
        fetch(`/api/workspace/step-progress?ws=${encodeURIComponent(wsSlug)}`).then((r) => r.json()).catch(() => ({})),
      ]);
      if (Array.isArray(dashRes?.workspaces) && dashRes.workspaces.length) workspacesList = dashRes.workspaces;
      const localSaved = (() => { try { return JSON.parse(localStorage.getItem(`dockernel_step_state:${wsSlug}`) || 'null'); } catch { return null; } })();
      stepState = {
        stepProgress: progRes?.stepProgress || localSaved?.stepProgress || {},
        targetClient: progRes?.targetClient || localSaved?.targetClient || wsSlug,
        step4Assignments: progRes?.step4Assignments || localSaved?.step4Assignments || { author: 'Technical Writer', reviewer: 'Reviewer', approver: 'Technical Lead' },
      };
    } catch {}
    renderClientWsDropdowns();
    syncPipelineDoneBadges();
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'step' && params.get('step')) {
      renderStepWorkspace(Number(params.get('step')));
    }

    async function syncCollabPresence(withPatch = false) {
      if (['localhost', '127.0.0.1'].includes(window.location.hostname)) return;
      const editor = document.getElementById('editor');
      const relPath = document.getElementById('activeFileLabel')?.textContent || 'docs/01-overview.mdx';
      const payload = {
        wsSlug: getActiveWsSlug(),
        userName: sess.name || sess.email || 'Workspace Member',
        role: sess.role || 'Technical Lead',
        relPath,
        cursorLine: 1,
      };
      if (withPatch && editor?.value) payload.contentPatch = editor.value;
      const r = await fetch('/api/workspace/collab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).then((res) => res.json()).catch(() => null);
      const pill = document.getElementById('collabPresencePill');
      if (pill && Array.isArray(r?.collaborators)) {
        pill.textContent = `Live: ${r.collaborators.length} Editor${r.collaborators.length === 1 ? '' : 's'}`;
        pill.title = r.collaborators.map((c) => `${c.userName} (${c.role})`).join(', ');
      }
    }
    syncCollabPresence(false);
    setInterval(() => syncCollabPresence(false), 15000);
    document.getElementById('btnSyncCollabDraft')?.addEventListener('click', () => syncCollabPresence(true));
    if (!['localhost', '127.0.0.1'].includes(window.location.hostname) && typeof WebSocket !== 'undefined') {
      try {
        const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const sock = new WebSocket(`${wsProto}//${window.location.host}/api/workspace/collab/ws?ws=${encodeURIComponent(wsSlug)}`);
        sock.addEventListener('message', (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            const pill = document.getElementById('collabPresencePill');
            if (pill && msg.type === 'presence') {
              pill.textContent = `Live WS: ${msg.activeCount} Editor${msg.activeCount === 1 ? '' : 's'}`;
            }
          } catch {}
        });
      } catch {}
    }
  })();
})();
