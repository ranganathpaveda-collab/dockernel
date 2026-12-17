(() => {
  const SESSION_KEY = 'dockernel_user_session';
  let selectedRole = 'Technical Writer';
  let selectedObType = 'Organization';
  let selectedObRole = 'Technical Lead';
  let latestDashData = null;

  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(window.__dkToastTimer);
    window.__dkToastTimer = setTimeout(() => t.classList.add('hidden'), 3200);
  }

  function getActiveWorkspaceSlug() {
    const m = window.location.pathname.match(/^\/w\/([a-z0-9-]+)\//);
    return m ? m[1] : 'default';
  }

  function isLocalHost() {
    const h = window.location.hostname;
    return h === '127.0.0.1' || h === 'localhost';
  }

  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
  }

  function setSession(session) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    renderSession();
  }

  async function handleInviteQuery() {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('invite') || params.get('token');
    const role = params.get('role');
    if (token && role) {
      try {
        const resp = await fetch('/api/workspace/invite/accept', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, role }),
        });
        const check = await resp.json().catch(() => ({ valid: true }));
        if (resp.status === 403 || check.valid === false) {
          showToast(check.reason || 'Invite link has been revoked or expired');
          localStorage.removeItem(SESSION_KEY);
          renderSession();
          return false;
        }
      } catch {}

      const wsSlug = getActiveWorkspaceSlug();
      setSession({
        name: `Invited ${role}`,
        org: wsSlug === 'default' ? 'Invited Organization' : wsSlug,
        role,
        accountType: role,
        workspaceSlug: wsSlug,
        onboarded: true,
        inviteToken: token,
        signedInAt: new Date().toISOString(),
      });
      const banner = $('inviteBanner');
      if (banner) {
        banner.classList.remove('hidden');
        $('inviteBannerRole').textContent = role;
        $('inviteBannerToken').textContent = `(${token.slice(0, 14)}...)`;
      }
      if (['Client', 'Technical Writer', 'Reviewer'].includes(role) && $('rolePreviewSelect')) {
        $('rolePreviewSelect').disabled = true;
      }
      return true;
    }
    return false;
  }

  function switchTab(tabId) {
    document.querySelectorAll('.dk-nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
    document.querySelectorAll('.dk-tab-panel').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${tabId}`));
    const showOverviewOnly = tabId === 'overview';
    document.querySelector('.dk-kpi-grid')?.classList.toggle('hidden', !showOverviewOnly);
    document.querySelector('.dk-crystal-hub')?.classList.toggle('hidden', !showOverviewOnly);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function applyRoleWorkspace(role) {
    const map = latestDashData?.roleWorkspaces || {};
    const info = map[role] || { label: role, focus: 'Organization Documentation & Release Governance' };
    if ($('roleFocusTitle')) $('roleFocusTitle').textContent = `${info.label} Workspace`;
    if ($('roleFocusDesc')) $('roleFocusDesc').textContent = info.focus;
    if ($('roleWorkspaceBadge')) $('roleWorkspaceBadge').textContent = String(role).toUpperCase();
    if ($('rolePreviewSelect') && $('rolePreviewSelect').value !== role) $('rolePreviewSelect').value = role;

    // Strict Per-Role UI Isolation
    const isClient = role === 'Client';
    const isWriter = role === 'Technical Writer';
    const isReviewerOnly = role === 'Reviewer' || role === 'Compliance Auditor';
    const canManage = ['Technical Lead', 'Manager', 'Freelancer', 'Agency'].includes(role);

    const overviewTab = document.querySelector('.dk-nav-tab[data-tab="overview"]');
    const clientTab = document.querySelector('.dk-nav-tab[data-tab="client-portal"]');
    const gstTab = document.querySelector('.dk-nav-tab[data-tab="gst"]');

    if (overviewTab) overviewTab.classList.toggle('hidden', isClient);
    if (clientTab) clientTab.classList.toggle('hidden', isWriter || isReviewerOnly);
    if (gstTab) gstTab.classList.toggle('hidden', !canManage);

    $('navStudioLink')?.classList.toggle('hidden', isClient);
    $('btnHeaderStudio')?.classList.toggle('hidden', isClient);
    $('inviteBannerStudio')?.classList.toggle('hidden', isClient);
    $('heroReleaseActions')?.classList.toggle('hidden', isClient || isWriter || isReviewerOnly);
    $('scheduleBar')?.classList.toggle('hidden', !canManage);
    $('releasesSection')?.classList.toggle('hidden', !canManage);
    $('invitePanelWrap')?.classList.toggle('hidden', !canManage);
    $('clientBillingAside')?.classList.toggle('hidden', isClient);
    $('wsSwitcherWrap')?.classList.toggle('hidden', isClient || isWriter);

    if (isClient) switchTab('client-portal');
    else if (isWriter || isReviewerOnly) switchTab('overview');
  }

  function renderSession() {
    const session = getSession();
    const authModal = $('authGateModal');
    const obModal = $('onboardingModal');
    const userChip = $('userChip');
    const btnOpenAuth = $('btnOpenAuth');

    if (session) {
      if (userChip) userChip.classList.remove('hidden');
      if (btnOpenAuth) btnOpenAuth.classList.add('hidden');
      if ($('userName')) $('userName').textContent = session.name || 'Workspace Member';
      if ($('userRole')) $('userRole').textContent = session.role || 'Technical Lead';
      if ($('userAvatar')) {
        const initials = String(session.name || 'DK').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
        $('userAvatar').textContent = initials || 'DK';
      }
      if (authModal) authModal.classList.add('hidden');
      if (obModal && !session.onboarded) obModal.classList.remove('hidden');
      else if (obModal) obModal.classList.add('hidden');
      applyRoleWorkspace(session.role || 'Technical Lead');
    } else {
      if (userChip) userChip.classList.add('hidden');
      if (btnOpenAuth) btnOpenAuth.classList.remove('hidden');
      if (!isLocalHost() && authModal) authModal.classList.remove('hidden');
    }
  }

  async function apiJson(url, opts = {}) {
    const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  async function loadDashboard() {
    try {
      const wsSlug = getActiveWorkspaceSlug();
      if (wsSlug !== 'default') {
        if ($('navStudioLink')) $('navStudioLink').href = `/w/${wsSlug}/studio`;
        if ($('btnHeaderStudio')) $('btnHeaderStudio').href = `/w/${wsSlug}/studio`;
        if ($('navPortalLink')) $('navPortalLink').href = `/w/${wsSlug}/portal`;
      }
      let sessEmail = '';
      try { sessEmail = JSON.parse(localStorage.getItem('dockernel_user_session') || '{}').email || ''; } catch {}
      const data = await apiJson(`/api/workspace/dashboard?ws=${encodeURIComponent(wsSlug)}&email=${encodeURIComponent(sessEmail)}`);
      latestDashData = data;
      const k = data.kpis || {};
      $('kpiPending').textContent = k.pendingApprovalCount ?? 0;
      $('kpiPendingSub').textContent = `${k.approvedCount ?? 0} of ${k.totalDocsCount ?? 0} approved`;
      $('kpiPublished').textContent = k.publishedReleasesCount ?? 0;
      $('kpiCurrentVer').textContent = `Latest: ${k.currentVersion || 'None'}`;
      $('kpiViews').textContent = Number(k.clientViews ?? 0).toLocaleString();
      $('kpiClients').textContent = `${k.uniqueClients ?? 0} Active Clients`;
      $('kpiCompliance').textContent = `${k.complianceScore ?? 100}/100`;
      $('kpiComplianceSub').textContent = k.compliancePassed ? 'All Gates Passed' : 'Needs Attention';
      $('docsCountPill').textContent = `${(data.workingDocs || []).length} docs`;

      if (data.publishSchedule) {
        $('chkAutoApprove').checked = Boolean(data.publishSchedule.autoApproveReady);
        if (data.publishSchedule.scheduledAt) {
          $('scheduleDateTime').value = data.publishSchedule.scheduledAt.slice(0, 16);
          $('scheduleCountdownBanner')?.classList.remove('hidden');
          $('countdownText').textContent = `Release ${data.publishSchedule.scheduledVersion || 'v2.4.1'} scheduled for ${data.publishSchedule.scheduledAt.replace('T', ' ')}`;
        }
      }

      renderWorkspaces(data.workspaces || []);
      renderWorkingDocs(data.workingDocs || []);
      renderHeatmap(data.analytics || {});
      renderReleases(data.releases || []);
      renderInvites(data.invites || []);
      let portalReqs = [];
      try {
        const pb = await apiJson(`/api/workspace/portal-bundle?ws=${encodeURIComponent(wsSlug)}`);
        portalReqs = Array.isArray(pb?.requests) ? pb.requests : [];
      } catch {}
      renderChangeRequests([...portalReqs, ...(data.changeRequests || [])]);
      renderAudit(data.auditLog || []);
      renderClientPortalReleases(data.releases || []);
      renderClientInvoices(data.clientInvoices || []);
      renderRetainers(data.retainers || []);
      renderOrgPurchasesAndGst(data.orgBilling || {});
      renderPortalConfig(data.portalConfig || {});
      renderVideoGuides(data.videoGuides || []);
      renderLearningProfile(data.learningProfile || {});
    } catch (err) {
      showToast(`Dashboard load error: ${err.message}`);
    }
  }

  function renderWorkspaces(workspaces) {
    const sel = $('workspaceSwitcher');
    if (!sel || !workspaces.length) return;
    const activeSlug = getActiveWorkspaceSlug();
    sel.innerHTML = workspaces.map((w) => `<option value="${esc(w.slug)}">${esc(w.name)}</option>`).join('');
    if (workspaces.some((w) => w.slug === activeSlug)) sel.value = activeSlug;
  }

  function renderWorkingDocs(docs) {
    const tbody = $('workingDocsBody');
    if (!docs.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="dk-empty">No working docs found. Scan &amp; generate in Studio first.</td></tr>';
      return;
    }
    const role = getSession()?.role || $('rolePreviewSelect')?.value || 'Technical Lead';
    const canApprove = ['Reviewer', 'Technical Lead', 'Manager', 'Freelancer', 'Agency', 'Compliance Auditor'].includes(role);
    tbody.innerHTML = docs.map((d) => {
      const isRev = d.status === 'reviewed';
      const pill = isRev ? `<span class="dk-pill-reviewed">2/2 Approved</span>` : `<span class="dk-pill-pending">Pending (0/2)</span>`;
      return `
        <tr>
          <td><input type="checkbox" class="chk-doc-row" value="${esc(d.relPath)}" /></td>
          <td><span class="dk-doc-title">${esc(d.title)}</span><span class="dk-doc-path">${esc(d.relPath)}</span></td>
          <td><span class="dk-pill-muted">${esc(d.version)}</span></td>
          <td>${pill}</td>
          <td class="dk-actions-cell">
            <a href="${esc(d.studioUrl)}" class="dk-btn-accent-sm">Open in Studio</a>
            ${canApprove && !isRev ? `<button type="button" class="dk-btn-ok-sm btn-approve-doc" data-path="${esc(d.relPath)}">Approve</button>` : ''}
            ${canApprove ? `<button type="button" class="dk-btn-ghost-sm btn-req-changes" data-path="${esc(d.relPath)}">Request Changes</button>` : ''}
          </td>
        </tr>`;
    }).join('');
  }

  function renderHeatmap(analytics) {
    const el = $('heatmapBox');
    const byDoc = analytics.byDoc || {};
    const entries = Object.entries(byDoc);
    if (!entries.length) {
      el.innerHTML = '<div class="dk-empty">No doc-level read telemetry yet.</div>';
    } else {
      el.innerHTML = entries.map(([docPath, stats]) => `
        <div class="dk-invite-item">
          <div><strong>${esc(docPath)}</strong><div class="dk-doc-path">Avg read: ${esc(stats.avgReadSeconds || 60)}s</div></div>
          <span class="dk-pill-reviewed">${esc(stats.views)} views</span>
        </div>`).join('');
    }
    const zero = analytics.zeroResultSearches || [];
    $('zeroSearchBox').textContent = zero.length
      ? `Zero-Result Client Searches: ${zero.map((z) => `"${z.query}"`).join(', ')}`
      : 'Zero-Result Client Searches: None detected';
  }

  function renderReleases(releases) {
    const tbody = $('releasesBody');
    if (!releases.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="dk-empty">No versioned releases published yet.</td></tr>';
      return;
    }
    tbody.innerHTML = releases.map((r) => {
      const revoked = r.status === 'revoked';
      const pill = revoked ? `<span class="dk-pill-revoked">Revoked</span>` : `<span class="dk-pill-reviewed">Published</span>`;
      return `
        <tr>
          <td><strong>${esc(r.version)}</strong></td>
          <td>${pill}</td>
          <td>${esc(r.docCount ?? '-')}</td>
          <td class="dk-actions-cell">
            ${revoked ? '' : `<button type="button" class="dk-btn-danger-sm btn-revoke-rel" data-version="${esc(r.version)}">Revoke</button>`}
            <button type="button" class="dk-btn-ghost-sm btn-rollback-rel" data-version="${esc(r.version)}">Rollback</button>
          </td>
        </tr>`;
    }).join('');
  }

  function renderInvites(invites) {
    const el = $('invitesList');
    if (!invites.length) { el.innerHTML = '<div class="dk-empty">No active invites yet.</div>'; return; }
    el.innerHTML = invites.slice(0, 8).map((inv) => `
      <div class="dk-invite-item">
        <div>
          <span class="dk-pill-role">${esc(inv.role)}</span>
          ${inv.status === 'revoked' ? '<span class="dk-pill-revoked">Revoked</span>' : ''}
          <div class="dk-doc-path">${esc(inv.email || 'Anyone with link')} ${inv.lastUsedAt ? '&bull; Used' : ''}</div>
        </div>
        <div class="dk-actions-cell">
          <button type="button" class="dk-btn-ghost-sm btn-copy-invite" data-url="${esc(inv.inviteUrl)}">Copy</button>
          ${inv.status === 'revoked' ? '' : `<button type="button" class="dk-btn-danger-sm btn-revoke-invite" data-id="${esc(inv.id || inv.token)}">Revoke</button>`}
        </div>
      </div>`).join('');
  }

  function renderChangeRequests(requests) {
    const el = $('changeRequestsList');
    if (!requests.length) { el.innerHTML = '<div class="dk-empty">No open change requests.</div>'; return; }
    const STAGE_RANK = { open: 0, fixed: 1, verified: 2, approved: 3, republished: 4 };
    el.innerHTML = requests.slice(0, 8).map((r) => {
      const rank = STAGE_RANK[r.stage || 'open'] || 0;
      const reqId = r.id || '';
      const stageBtn = (key, n, label) => reqId
        ? `<button type="button" class="btn-dash-cstage ${rank >= n ? 'dk-btn-ok-sm' : 'dk-btn-ghost-sm'}" data-id="${esc(reqId)}" data-cstage="${key}">${rank >= n ? '&#10003; ' : ''}${label}</button>`
        : '';
      const trail = [
        r.fixedBy ? `Fixed: ${esc(r.fixedBy)}` : '',
        r.verifiedBy ? `Verified: ${esc(r.verifiedBy)}` : '',
        r.approvedBy ? `Approved: ${esc(r.approvedBy)}` : '',
        r.republishedBy ? `Republished: ${esc(r.republishedBy)}` : '',
      ].filter(Boolean).join(' &rarr; ');
      return `<div class="dk-invite-item" style="flex-direction:column;align-items:stretch;gap:6px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <strong>${esc(r.type || 'change_request')} &bull; ${esc(r.relPath || r.section || 'Workspace')}</strong>
            <div class="dk-doc-path">${esc(r.comment || r.note || '')} (${esc(r.senderRole || r.reviewer || 'Client')})</div>
          </div>
          <a href="${esc(r.studioUrl || `/studio?ws=${encodeURIComponent(getActiveWorkspaceSlug())}`)}" class="dk-btn-accent-sm">Studio</a>
        </div>
        ${trail ? `<div class="dk-doc-path" style="color:#6ee7b7;">${trail}</div>` : ''}
        ${reqId ? `<div style="display:flex;gap:4px;flex-wrap:wrap;">
          ${stageBtn('fix', 1, '1. Fix')}
          ${stageBtn('verify', 2, '2. Verify')}
          ${stageBtn('approve', 3, '3. Approve')}
          ${stageBtn('republish', 4, '4. Release & Republish')}
        </div>` : ''}
      </div>`;
    }).join('');

    el.querySelectorAll('.btn-dash-cstage').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const stage = btn.getAttribute('data-cstage');
        const sess = (() => { try { return JSON.parse(localStorage.getItem('dockernel_user_session') || '{}'); } catch { return {}; } })();
        const actorRole = sess.role || sess.accountType || 'Technical Lead';
        if (actorRole === 'Client') {
          showToast('Client role cannot execute internal Fix/Verify/Approve stages.');
          return;
        }
        const res = await apiJson('/api/workspace/feedback/stage', {
          method: 'POST',
          body: JSON.stringify({ wsSlug: getActiveWorkspaceSlug(), id, stage, role: actorRole, version: 'v2.4.1' }),
        });
        if (res?.requests) renderChangeRequests(res.requests);
        showToast(`Request ${id}: ${stage.toUpperCase()} completed by ${actorRole}`);
      });
    });
  }

  function renderAudit(events) {
    const el = $('auditList');
    if (!events.length) { el.innerHTML = '<div class="dk-empty">No audit events recorded yet.</div>'; return; }
    el.innerHTML = events.slice(0, 8).map((ev) => `
      <div class="dk-audit-item">
        <div><strong>${esc(ev.action)}</strong><div class="dk-doc-path">${esc(ev.relPath || ev.version || ev.role || ev.invoiceId || '')}</div></div>
        <span class="dk-muted">${esc(ev.actor || '')}</span>
      </div>`).join('');
  }

  function renderClientPortalReleases(releases) {
    const el = $('clientPortalReleases');
    const active = releases.filter((r) => r.status !== 'revoked');
    if (!active.length) { el.innerHTML = '<div class="dk-empty">No active client releases published yet.</div>'; return; }
    el.innerHTML = active.map((r) => `
      <div class="dk-invite-item">
        <div><strong>Release ${esc(r.version)}</strong><div class="dk-doc-path">${esc(r.docCount ?? 4)} verified guides &bull; Ready for Client</div></div>
        <div class="dk-actions-cell">
          <a href="/portal?version=${encodeURIComponent(r.version)}" target="_blank" class="dk-btn-accent-sm">View Portal</a>
          <button type="button" class="dk-btn-ok-sm btn-accept-deliverable" data-version="${esc(r.version)}">Accept Deliverable</button>
        </div>
      </div>`).join('');
  }

  function renderClientInvoices(invoices) {
    const tbody = $('clientInvoicesBody');
    if (!invoices.length) { tbody.innerHTML = '<tr><td colspan="6" class="dk-empty">No client invoices yet.</td></tr>'; return; }
    tbody.innerHTML = invoices.map((inv) => {
      const paid = inv.status === 'Paid';
      const sym = inv.currency === 'USD' ? '$' : '\u20B9';
      const taxUrl = `/api/workspace/billing/tax-invoice?invoiceNo=${encodeURIComponent(inv.id)}&subtotal=${encodeURIComponent(inv.subtotal || 0)}&currency=${encodeURIComponent(inv.currency || 'INR')}&clientName=${encodeURIComponent(inv.clientName || '')}&plan=${encodeURIComponent(inv.title || '')}`;
      return `
        <tr>
          <td><strong>${esc(inv.id)}</strong></td>
          <td><div>${esc(inv.clientName)}</div><div class="dk-doc-path">${esc(inv.clientEmail)}</div></td>
          <td>${esc(inv.title)}</td>
          <td>${sym}${Number(inv.total || 0).toLocaleString()}</td>
          <td>${paid ? '<span class="dk-pill-reviewed">Paid</span>' : '<span class="dk-pill-pending">Pending</span>'}</td>
          <td class="dk-actions-cell">
            <a href="${taxUrl}" target="_blank" class="dk-btn-ghost-sm">GST PDF</a>
            ${paid ? '' : `<button type="button" class="dk-btn-ok-sm btn-pay-client-inv" data-id="${esc(inv.id)}">Mark Paid</button>`}
            <button type="button" class="dk-btn-ghost-sm btn-copy-invite" data-url="${esc(inv.paymentUrl)}">Pay Link</button>
          </td>
        </tr>`;
    }).join('');
  }

  function renderRetainers(retainers) {
    const el = $('retainersList');
    if (!el) return;
    if (!retainers.length) { el.innerHTML = '<div class="dk-empty">No recurring retainers yet.</div>'; return; }
    el.innerHTML = retainers.map((r) => `
      <div class="dk-invite-item">
        <div><strong>${esc(r.clientName)}</strong><div class="dk-doc-path">${esc(r.currency)} ${Number(r.monthlyAmount).toLocaleString()}/mo &bull; Next: ${esc(r.nextBillingDate)}</div></div>
        <button type="button" class="dk-btn-ghost-sm btn-remind-retainer" data-id="${esc(r.id)}">Send Reminder (${r.remindersSent || 0})</button>
      </div>`).join('');
  }

  function renderOrgPurchasesAndGst(orgBilling) {
    const gst = orgBilling.gstProfile || {};
    if (gst.gstin) $('gstinInput').value = gst.gstin;
    if (gst.legalName) $('gstLegalInput').value = gst.legalName;
    if (gst.state) $('gstStateInput').value = gst.state;

    const purchases = orgBilling.purchases || [];
    const tbody = $('purchasesBody');
    if (!purchases.length) { tbody.innerHTML = '<tr><td colspan="7" class="dk-empty">No purchases yet.</td></tr>'; return; }
    tbody.innerHTML = purchases.map((p) => {
      const sym = p.currency === 'USD' ? '$' : '\u20B9';
      const ws = encodeURIComponent(window.__dkActiveWsSlug || 'default');
      const invId = encodeURIComponent(p.invoiceNo || p.id || '');
      const htmlUrl = `/api/billing/receipt?ws=${ws}&invoiceId=${invId}`;
      const pdfUrl = `${htmlUrl}&print=1`;
      return `
        <tr>
          <td><strong>${esc(p.invoiceNo)}</strong></td>
          <td>${esc(p.date)}</td>
          <td>${esc(p.plan)}</td>
          <td>${sym}${Number(p.subtotal).toLocaleString()}</td>
          <td>${sym}${Number(p.gstAmount).toLocaleString()}</td>
          <td><strong>${sym}${Number(p.total).toLocaleString()}</strong></td>
          <td style="display:flex;gap:6px;flex-wrap:wrap;"><a href="${htmlUrl}" target="_blank" rel="noopener noreferrer" class="dk-btn-ghost-sm">View HTML</a><a href="${pdfUrl}" target="_blank" rel="noopener noreferrer" class="dk-btn-accent-sm">Download PDF</a></td>
        </tr>`;
    }).join('');
  }

  function renderPortalConfig(cfg) {
    if (cfg.orgName && $('pcOrgName')) $('pcOrgName').value = cfg.orgName;
    if (cfg.customDomain && $('pcDomain')) $('pcDomain').value = cfg.customDomain;
    if (cfg.watermarkText && $('pcWatermark')) $('pcWatermark').value = cfg.watermarkText;
    if ($('pcRequirePasscode')) $('pcRequirePasscode').checked = Boolean(cfg.requirePasscode);
    const logoSrc = cfg.logoDataUrl || cfg.logoUrl;
    if (logoSrc && $('orgLogoPreview')) $('orgLogoPreview').src = logoSrc;
  }

  function renderVideoGuides(videos) {
    const el = $('videoGuidesList');
    if (!el) return;
    if (!videos.length) { el.innerHTML = '<div class="dk-empty">No product videos uploaded yet.</div>'; return; }
    el.innerHTML = videos.map((v) => `
      <div class="dk-invite-item">
        <div><strong>${esc(v.title)}</strong><div class="dk-doc-path">${esc(v.relPath)} &bull; ${(v.chapters || []).length} chapters</div></div>
        <span class="dk-pill-reviewed">Embedded</span>
      </div>`).join('');
  }

  // Nav Tabs & Role Switcher
  document.querySelectorAll('.dk-nav-tab').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  $('rolePreviewSelect')?.addEventListener('change', (e) => applyRoleWorkspace(e.target.value));
  $('workspaceSwitcher')?.addEventListener('change', (e) => {
    const slug = e.target.value || 'default';
    window.location.href = slug === 'default' ? '/dashboard' : `/w/${encodeURIComponent(slug)}/dashboard`;
  });

  $('btnNewWorkspace')?.addEventListener('click', async () => {
    const name = window.prompt('New Client / Product Workspace Name:');
    if (!name) return;
    let sessEmail = '';
    try { sessEmail = JSON.parse(localStorage.getItem('dockernel_user_session') || '{}').email || ''; } catch {}
    await apiJson('/api/workspace/workspaces', { method: 'POST', body: JSON.stringify({ name, email: sessEmail }) });
    showToast(`Workspace "${name}" created!`);
    loadDashboard();
  });

  $('btnViewDiff')?.addEventListener('click', async () => {
    const diff = latestDashData?.diffPreview || await apiJson('/api/workspace/diff-preview');
    $('diffBaseVer').textContent = diff.baseVersion || 'v2.4.0';
    $('diffSummaryText').textContent = diff.summary || 'No changes detected.';
    $('diffFilesList').textContent = [...(diff.addedFiles || []).map((f) => `+ ${f}`), ...(diff.modifiedFiles || []).map((f) => `~ ${f}`)].join('  |  ') || 'All files synced.';
    $('diffPreviewBox').classList.remove('hidden');
  });
  $('btnCloseDiff')?.addEventListener('click', () => $('diffPreviewBox').classList.add('hidden'));

  $('chkSelectAllDocs')?.addEventListener('change', (e) => {
    document.querySelectorAll('.chk-doc-row').forEach((c) => { c.checked = e.target.checked; });
  });

  $('btnSaveSchedule')?.addEventListener('click', async () => {
    const selectedDocs = Array.from(document.querySelectorAll('.chk-doc-row:checked')).map((c) => c.value);
    await apiJson('/api/workspace/schedule-publish', {
      method: 'POST',
      body: JSON.stringify({
        autoApproveReady: $('chkAutoApprove').checked,
        scheduledAt: $('scheduleDateTime').value || null,
        scheduledVersion: $('releaseVersionInput').value.trim() || 'v2.4.1',
        selectedDocs,
        executeNow: false,
      }),
    });
    showToast('Auto-publish schedule saved!');
    loadDashboard();
  });

  $('btnAutoApprovePublish')?.addEventListener('click', async () => {
    let selectedDocs = Array.from(document.querySelectorAll('.chk-doc-row:checked')).map((c) => c.value);
    if (!selectedDocs.length) selectedDocs = Array.from(document.querySelectorAll('.chk-doc-row')).map((c) => c.value);
    const version = $('releaseVersionInput').value.trim() || 'v2.4.1';
    await apiJson('/api/workspace/schedule-publish', {
      method: 'POST',
      body: JSON.stringify({
        autoApproveReady: true, autoPublishOnApprove: true, scheduledVersion: version,
        selectedDocs, executeNow: true, publishNow: true,
      }),
    });
    showToast(`Auto-approved ${selectedDocs.length} doc(s) & published ${version}!`);
    loadDashboard();
  });

  $('clientInvoiceForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await apiJson('/api/workspace/billing/client-invoices', {
      method: 'POST',
      body: JSON.stringify({
        wsSlug: getActiveWorkspaceSlug(),
        clientName: $('cliName').value.trim(),
        clientEmail: $('cliEmail').value.trim(),
        title: $('cliTitle').value.trim(),
        amount: Number($('cliAmount').value),
        currency: $('cliCurrency').value,
      }),
    });
    showToast(res.gatewayError ? `Invoice ${res.id} created (Gateway warning: ${res.gatewayError})` : `Client invoice ${res.id} created!`);
    $('clientInvoiceForm').reset();
    if (latestDashData) {
      latestDashData.clientInvoices = [res, ...(latestDashData.clientInvoices || [])];
      renderClientInvoices(latestDashData.clientInvoices);
    }
  });

  function syncGatewayFields() {
    const p = $('gwProvider')?.value || 'razorpay';
    $('gwRazorpayFields')?.classList.toggle('hidden', p !== 'razorpay');
    $('gwStripeFields')?.classList.toggle('hidden', p !== 'stripe');
    $('gwCustomFields')?.classList.toggle('hidden', p !== 'custom_link');
  }
  $('gwProvider')?.addEventListener('change', syncGatewayFields);

  async function loadOrgGateway() {
    try {
      const data = await apiJson(`/api/workspace/billing/gateway?ws=${encodeURIComponent(getActiveWorkspaceSlug())}`);
      const gw = data?.gateway;
      if (!gw) return;
      if ($('gwProvider') && gw.provider && gw.provider !== 'none') $('gwProvider').value = gw.provider;
      if ($('gwRazorpayKeyId') && gw.razorpayKeyId) $('gwRazorpayKeyId').value = gw.razorpayKeyId;
      if ($('gwCustomUrl') && gw.customPaymentUrl) $('gwCustomUrl').value = gw.customPaymentUrl;
      if ($('gwStatusPill')) {
        $('gwStatusPill').textContent = gw.configured ? `Connected (${gw.provider.toUpperCase()})` : 'Not Connected';
      }
      syncGatewayFields();
    } catch {}
  }
  loadOrgGateway();

  $('orgGatewayForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await apiJson('/api/workspace/billing/gateway', {
      method: 'POST',
      body: JSON.stringify({
        wsSlug: getActiveWorkspaceSlug(),
        provider: $('gwProvider')?.value || 'razorpay',
        razorpayKeyId: $('gwRazorpayKeyId')?.value.trim() || undefined,
        razorpayKeySecret: $('gwRazorpaySecret')?.value.trim() || undefined,
        stripeSecretKey: $('gwStripeSecret')?.value.trim() || undefined,
        customPaymentUrl: $('gwCustomUrl')?.value.trim() || undefined,
      }),
    });
    if (res?.ok && $('gwStatusPill')) {
      $('gwStatusPill').textContent = res.gateway?.configured ? `Connected (${res.gateway.provider.toUpperCase()})` : 'Saved';
    }
    if ($('gwRazorpaySecret')) $('gwRazorpaySecret').value = '';
    if ($('gwStripeSecret')) $('gwStripeSecret').value = '';
    showToast('Organization payment gateway saved!');
  });

  function renderLearningProfile(lp) {
    if (!lp) return;
    if ($('learnVerBadge')) $('learnVerBadge').textContent = `v${lp.engineVersion || '2.5.0'}`;
    if ($('chkAutoUpgrade')) $('chkAutoUpgrade').checked = lp.autoUpgradeEnabled !== false;
    const rec = lp.recommendations || {};
    const pending = lp.pendingUpgrades || [];
    if ($('learnSummaryText')) {
      $('learnSummaryText').textContent = pending.length && lp.autoUpgradeEnabled === false
        ? `Pending: ${pending[0]} (Auto-Upgrade is OFF)`
        : `Preferred: ${rec.preferredPreset || 'all-purpose'} (${rec.preferredCountry || 'US'}) · ${rec.suggestedChecklistCount || 0} learned rule(s)`;
    }
    if (lp.autoUpgradeEnabled && pending.length && !window.__dkBgUpgradedOnce) {
      window.__dkBgUpgradedOnce = true;
      fetch('/api/workspace/auto-upgrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceSlug: getActiveWorkspaceSlug() }),
      })
        .then((r) => r.json())
        .then((res) => {
          if (res?.ok) showToast(`Auto-upgraded ${res.patchedCount || 1} doc(s) via learned rules`);
        })
        .catch(() => {});
    }
  }

  $('btnApplyAutoUpgrade')?.addEventListener('click', async () => {
    const res = await apiJson('/api/workspace/auto-upgrade', { method: 'POST', body: JSON.stringify({}) });
    showToast(`Engine v${res.engineVersion} upgraded & patched ${res.patchedCount} doc(s)!`);
    loadDashboard();
  });

  $('chkAutoUpgrade')?.addEventListener('change', async (e) => {
    await apiJson('/api/workspace/learning', {
      method: 'POST',
      body: JSON.stringify({ workspaceSlug: getActiveWorkspaceSlug(), autoUpgradeEnabled: e.target.checked }),
    });
    showToast(e.target.checked ? 'Auto-Upgrade ON (runs automatically)' : 'Auto-Upgrade OFF (manual approval mode)');
    loadDashboard();
  });

  $('btnUploadVideoGuide')?.addEventListener('click', async () => {
    const file = $('videoFileInput')?.files?.[0];
    if (!file) { showToast('Choose an .mp4 or .webm video file'); return; }
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read video'));
      reader.readAsDataURL(file);
    });
    const rawChapters = ($('videoChaptersInput')?.value || '').split(',').map((s) => s.trim()).filter(Boolean);
    const chapters = rawChapters.map((item) => {
      const m = item.match(/^(\d{1,2}:\d{2})\s+(.+)$/);
      return m ? { time: m[1], label: m[2] } : { time: '00:00', label: item };
    });
    const res = await apiJson('/api/workspace/video-guide', {
      method: 'POST',
      body: JSON.stringify({
        workspaceSlug: getActiveWorkspaceSlug(),
        title: $('videoTitleInput')?.value.trim() || file.name,
        dataUrl,
        chapters,
      }),
    });
    showToast(`Video "${res.video?.title}" uploaded & embedded!`);
    loadDashboard();
  });

  $('btnUploadOrgLogo')?.addEventListener('click', async () => {
    const file = $('orgLogoFileInput')?.files?.[0];
    if (!file) { showToast('Please choose a logo image (PNG, JPG, SVG, WEBP)'); return; }
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.readAsDataURL(file);
    });
    const res = await apiJson('/api/workspace/org-logo', {
      method: 'POST',
      body: JSON.stringify({
        workspaceSlug: getActiveWorkspaceSlug(),
        dataUrl,
        fileName: file.name,
        orgName: $('pcOrgName')?.value.trim() || getSession()?.org || 'Organization',
      }),
    });
    if ($('orgLogoPreview')) $('orgLogoPreview').src = res.logoDataUrl || dataUrl;
    showToast(`Logo uploaded & imbibed into ${(res.updatedDocs || []).length} doc(s)!`);
    loadDashboard();
  });

  $('portalConfigForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await apiJson('/api/workspace/portal-config', {
      method: 'POST',
      body: JSON.stringify({
        workspaceSlug: getActiveWorkspaceSlug(),
        orgName: $('pcOrgName').value.trim(),
        customDomain: $('pcDomain').value.trim(),
        watermarkText: $('pcWatermark').value.trim(),
        requirePasscode: $('pcRequirePasscode').checked,
        passcode: $('pcPasscode').value.trim(),
      }),
    });
    showToast('Portal branding & NDA settings saved!');
  });

  $('btnVerifyCustomDomain')?.addEventListener('click', async () => {
    const customDomain = $('pcDomain')?.value.trim();
    if (!customDomain) return showToast('Enter a custom domain (e.g. docs.acme.io)');
    const statusEl = $('pcDomainStatus');
    if (statusEl) statusEl.textContent = 'Checking DNS CNAME & Edge TLS...';
    const res = await apiJson('/api/workspace/custom-domain/verify', {
      method: 'POST',
      body: JSON.stringify({ wsSlug: getActiveWorkspaceSlug(), customDomain, email: getSession()?.email || '' }),
    });
    if (statusEl) {
      statusEl.style.color = res.verified ? '#6ee7b7' : '#fcd34d';
      statusEl.textContent = `${res.customDomain} → CNAME ${res.cnameTarget} • ${res.sslStatus}`;
    }
    showToast(res.verified ? `Custom domain ${res.customDomain} verified & SSL active!` : `Mapped ${res.customDomain} — add CNAME to ${res.cnameTarget}`);
  });

  $('btnSaveSsoConfig')?.addEventListener('click', async () => {
    const provider = $('ssoProvider')?.value || 'okta';
    const entityId = $('ssoEntityId')?.value.trim();
    const ssoUrl = $('ssoLoginUrl')?.value.trim();
    const res = await apiJson('/api/workspace/sso', {
      method: 'POST',
      body: JSON.stringify({
        wsSlug: getActiveWorkspaceSlug(),
        enabled: Boolean(entityId && ssoUrl),
        provider,
        entityId,
        ssoUrl,
        email: getSession()?.email || '',
      }),
    });
    if ($('ssoStatusOut') && res?.sso) {
      $('ssoStatusOut').style.color = '#6ee7b7';
      $('ssoStatusOut').textContent = `Saved ${res.sso.provider.toUpperCase()} SSO (${res.sso.enabled ? 'Active' : 'Draft'})`;
    }
    showToast(`Saved ${provider.toUpperCase()} Enterprise SSO configuration!`);
  });

  $('gstProfileForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await apiJson('/api/workspace/billing/gst', {
      method: 'POST',
      body: JSON.stringify({
        gstin: $('gstinInput').value.trim(),
        legalName: $('gstLegalInput').value.trim(),
        state: $('gstStateInput').value.trim(),
      }),
    });
    showToast('GSTIN & tax claim profile saved!');
    loadDashboard();
  });

  $('roleChips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.dk-role-chip');
    if (!btn) return;
    document.querySelectorAll('.dk-role-chip').forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    selectedRole = btn.dataset.role;
  });

  $('inviteForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const session = getSession();
    const res = await apiJson('/api/workspace/invite', {
      method: 'POST',
      body: JSON.stringify({
        role: selectedRole,
        workspaceSlug: getActiveWorkspaceSlug(),
        email: $('inviteEmail').value.trim() || null,
        expiresDays: Number($('inviteExpires').value),
        baseUrl: window.location.origin,
        createdBy: session?.name || 'Org Admin',
      }),
    });
    $('inviteResultUrl').value = res.inviteUrl;
    $('inviteResultBox').classList.remove('hidden');
    navigator.clipboard?.writeText(res.inviteUrl).catch(() => {});
    showToast(`${selectedRole} invite link generated & copied!`);
    loadDashboard();
  });

  document.addEventListener('click', async (e) => {
    const approveBtn = e.target.closest('.btn-approve-doc');
    if (approveBtn) {
      const session = getSession();
      await apiJson('/api/workspace/review', {
        method: 'POST',
        body: JSON.stringify({ relPath: approveBtn.dataset.path, reviewer: session?.name || 'Org Reviewer' }),
      });
      showToast(`Approved ${approveBtn.dataset.path}`);
      return loadDashboard();
    }
    const crBtn = e.target.closest('.btn-req-changes');
    if (crBtn) {
      const note = window.prompt('Enter change request note for Technical Writer:', 'Please add verified API response example.');
      if (!note) return;
      await apiJson('/api/workspace/change-request', {
        method: 'POST',
        body: JSON.stringify({ relPath: crBtn.dataset.path, note, reviewer: getSession()?.name || 'Reviewer' }),
      });
      showToast(`Change request sent for ${crBtn.dataset.path}`);
      return loadDashboard();
    }
    const revokeInvBtn = e.target.closest('.btn-revoke-invite');
    if (revokeInvBtn) {
      await apiJson('/api/workspace/invite/revoke', {
        method: 'POST',
        body: JSON.stringify({ inviteId: revokeInvBtn.dataset.id, workspaceSlug: getActiveWorkspaceSlug() }),
      });
      showToast('Invite link revoked');
      return loadDashboard();
    }
    const acceptDelBtn = e.target.closest('.btn-accept-deliverable');
    if (acceptDelBtn) {
      await apiJson('/api/workspace/deliverable/accept', {
        method: 'POST',
        body: JSON.stringify({ version: acceptDelBtn.dataset.version, clientName: getSession()?.name || 'Enterprise Client' }),
      });
      showToast(`Deliverable ${acceptDelBtn.dataset.version} accepted!`);
      return loadDashboard();
    }
    const remindBtn = e.target.closest('.btn-remind-retainer');
    if (remindBtn) {
      await apiJson('/api/workspace/billing/retainers/remind', { method: 'POST', body: JSON.stringify({ retainerId: remindBtn.dataset.id }) });
      showToast('Payment reminder sent!');
      return loadDashboard();
    }
    const revokeBtn = e.target.closest('.btn-revoke-rel');
    if (revokeBtn) {
      await apiJson('/api/workspace/revoke', { method: 'POST', body: JSON.stringify({ version: revokeBtn.dataset.version }) });
      showToast(`Revoked release ${revokeBtn.dataset.version}`);
      return loadDashboard();
    }
    const rbBtn = e.target.closest('.btn-rollback-rel');
    if (rbBtn) {
      await apiJson('/api/workspace/rollback', { method: 'POST', body: JSON.stringify({ version: rbBtn.dataset.version }) });
      showToast(`Rolled back to ${rbBtn.dataset.version}`);
      return loadDashboard();
    }
    const payBtn = e.target.closest('.btn-pay-client-inv');
    if (payBtn) {
      await apiJson('/api/workspace/billing/client-invoices/pay', { method: 'POST', body: JSON.stringify({ invoiceId: payBtn.dataset.id }) });
      showToast(`Invoice ${payBtn.dataset.id} marked Paid`);
      return loadDashboard();
    }
    const copyBtn = e.target.closest('.btn-copy-invite');
    if (copyBtn) {
      navigator.clipboard?.writeText(copyBtn.dataset.url).catch(() => {});
      showToast('Link copied to clipboard');
    }
  });

  $('btnPublishRelease')?.addEventListener('click', async () => {
    const version = $('releaseVersionInput').value.trim() || 'v2.4.1';
    await apiJson('/api/workspace/release', { method: 'POST', body: JSON.stringify({ version, force: true }) });
    showToast(`Published release ${version}`);
    loadDashboard();
  });

  $('btnRefreshDash')?.addEventListener('click', loadDashboard);
  $('btnOpenAuth')?.addEventListener('click', () => $('authGateModal').classList.remove('hidden'));
  $('btnReopenOnboard')?.addEventListener('click', () => {
    $('obStep1')?.classList.remove('hidden');
    $('obStep2')?.classList.add('hidden');
    $('onboardingModal')?.classList.remove('hidden');
  });
  $('btnOpenClientsRoles')?.addEventListener('click', () => {
    $('obStep1')?.classList.add('hidden');
    $('obStep2')?.classList.remove('hidden');
    $('onboardingModal')?.classList.remove('hidden');
  });
  $('btnSignOut')?.addEventListener('click', () => { localStorage.removeItem(SESSION_KEY); renderSession(); showToast('Signed out'); });

  $('obTypeCards')?.addEventListener('click', (e) => {
    const card = e.target.closest('.dk-ob-card');
    if (!card) return;
    document.querySelectorAll('.dk-ob-card').forEach((c) => c.classList.remove('active'));
    card.classList.add('active');
    selectedObType = card.dataset.type;
    selectedObRole = card.dataset.role;
  });

  $('localSignInForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('authEmail').value.trim().toLowerCase();
    let saved = null;
    try {
      const pr = await fetch(`/api/auth/profile?email=${encodeURIComponent(email)}`);
      const pd = await pr.json().catch(() => ({}));
      if (pd.onboarded && pd.profile) saved = pd.profile;
    } catch {}
    let localMap = {};
    try { localMap = JSON.parse(localStorage.getItem('dockernel_onboarded_profiles') || '{}'); } catch {}
    saved = saved || localMap[email] || null;
    const isOnboarded = Boolean(saved?.onboarded || email === 'ranganathpaveda@gmail.com');
    setSession({
      name: saved?.name || $('authName').value.trim(),
      email,
      org: saved?.org || $('authOrg').value.trim(),
      orgName: saved?.org || $('authOrg').value.trim(),
      wsSlug: saved?.wsSlug || 'default',
      accountType: saved?.accountType || 'organization',
      role: saved?.role || 'Technical Lead',
      onboarded: isOnboarded,
      signedInAt: new Date().toISOString(),
    });
    if ($('obWorkspaceName')) $('obWorkspaceName').value = $('authOrg').value.trim();
  });

  $('onboardingForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cur = getSession() || { name: 'Workspace Admin', email: 'admin@dockernel.local' };
    const wsName = $('obWorkspaceName').value.trim() || cur.org || selectedObType;
    const gstin = $('obGstin').value.trim();
    if (gstin) {
      await apiJson('/api/workspace/billing/gst', { method: 'POST', body: JSON.stringify({ gstin, legalName: wsName }) }).catch(() => {});
    }
    const wsSlug = wsName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'default';
    const nextSess = { ...cur, org: wsName, orgName: wsName, wsSlug, accountType: selectedObType, role: selectedObRole, onboarded: true };
    setSession(nextSess);
    try {
      const localMap = JSON.parse(localStorage.getItem('dockernel_onboarded_profiles') || '{}');
      if (cur.email) localMap[cur.email.toLowerCase()] = nextSess;
      localStorage.setItem('dockernel_onboarded_profiles', JSON.stringify(localMap));
    } catch {}
    await apiJson('/api/auth/profile', { method: 'POST', body: JSON.stringify(nextSess) }).catch(() => {});
    if (window.dkTrackAccount) window.dkTrackAccount({ ...cur, org: wsName, role: selectedObRole });
    $('obStep1')?.classList.add('hidden');
    $('obStep2')?.classList.remove('hidden');
    showToast(`Workspace "${wsName}" saved! Add clients & team roles or finish.`);
  });

  $('btnObBackStep1')?.addEventListener('click', () => {
    $('obStep2')?.classList.add('hidden');
    $('obStep1')?.classList.remove('hidden');
  });

  $('btnObFinishStep2')?.addEventListener('click', () => {
    $('onboardingModal')?.classList.add('hidden');
    showToast('Onboarding & Clients/Roles saved');
    loadDashboard();
  });

  $('btnObAddClient')?.addEventListener('click', async () => {
    const name = $('obNewClientName')?.value.trim();
    if (!name) return showToast('Enter a client name first');
    const industry = $('obNewClientIndustry')?.value || 'saas-api';
    const cur = getSession() || {};
    const rec = await apiJson('/api/workspace/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name, email: cur.email || '', industry }),
    });
    if ($('obNewClientName')) $('obNewClientName').value = '';
    const box = $('obAddedClientsList');
    if (box) box.innerHTML += `<div>&#10003; Client Workspace: <strong>${esc(rec.name)}</strong> (<code>${esc(rec.slug)}</code>)</div>`;
    showToast(`Added client workspace "${rec.name}"`);
    loadDashboard();
  });

  $('btnObAddRole')?.addEventListener('click', async () => {
    const role = $('obNewRoleName')?.value || 'Technical Writer';
    const email = $('obNewRoleEmail')?.value.trim() || null;
    const cur = getSession() || {};
    const res = await apiJson('/api/workspace/invite', {
      method: 'POST',
      body: JSON.stringify({
        role,
        workspaceSlug: getActiveWorkspaceSlug(),
        email,
        expiresDays: 30,
        baseUrl: window.location.origin,
        createdBy: cur.name || 'Org Admin',
      }),
    });
    if ($('obNewRoleEmail')) $('obNewRoleEmail').value = '';
    const box = $('obAddedRolesList');
    if (box) box.innerHTML += `<div>&#10003; Added Role: <strong>${esc(role)}</strong>${email ? ` (${esc(email)})` : ''}</div>`;
    showToast(`Added role "${role}" & invite link`);
    loadDashboard();
  });

  handleInviteQuery().then(() => {
    renderSession();
    loadDashboard();
  });
})();
