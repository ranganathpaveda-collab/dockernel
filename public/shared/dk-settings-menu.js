(() => {
  if (window.__dkSettingsMenuLoaded) return;
  window.__dkSettingsMenuLoaded = true;

  const ROLES = [
    'Admin',
    'Technical Lead',
    'Technical Writer',
    'Reviewer',
    'Product Owner',
    'Manager',
    'Client',
  ];

  const ROLE_CAPABILITIES = {
    Admin: 'Full workspace, billing, BYOK gateway, RBAC, and release publishing access.',
    'Technical Lead': 'Approve releases, sync repos, manage output targets, and review docs.',
    'Technical Writer': 'Draft, edit, translate, and run 100/100 rubric + hygiene checks.',
    Reviewer: 'Review drafts, verify cross-guide consistency, and approve/request changes.',
    'Product Owner': 'Manage doc plans, prioritize enquiries, and sign off product guides.',
    Manager: 'Monitor team velocity, client portals, and release readiness.',
    Client: 'View branded portal, highlight text for changes, and pay/download invoices.',
  };

  function getSession() {
    try {
      const raw =
        localStorage.getItem('dockernel_user_session') ||
        localStorage.getItem('dk_session') ||
        localStorage.getItem('dockernel_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (!parsed.expiresAt || Number(parsed.expiresAt) > Date.now())) {
          if (parsed.email || parsed.token || parsed.user || parsed.name) {
            // Sliding 30-day refresh on active use
            const refreshed = { ...parsed, expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000, keepLoggedIn: true };
            try { localStorage.setItem('dockernel_user_session', JSON.stringify(refreshed)); } catch {}
            return refreshed;
          }
        }
      }
    } catch {}
    const email = localStorage.getItem('dk_user_email') || '';
    const token = localStorage.getItem('dk_auth_token') || '';
    return email || token ? { email, token } : null;
  }

  async function hydrateLongSession() {
    if (getSession()) return;
    try {
      const r = await fetch('/api/auth/session');
      const data = await r.json().catch(() => ({}));
      if (data?.authenticated && data.session) {
        try { localStorage.setItem('dockernel_user_session', JSON.stringify(data.session)); } catch {}
        if (data.session.role) setActiveRole(data.session.role);
        renderMenuState();
      }
    } catch {}
  }

  function canSwitchRole(session) {
    const h = window.location.hostname;
    if (h === 'localhost' || h === '127.0.0.1') return true;
    if (!session) return false;
    const email = String(session.email || '').trim().toLowerCase();
    const role = String(session.role || '').trim();
    return role === 'Admin' || email === 'ranganathpaveda@gmail.com';
  }

  function getActiveRole() {
    const session = getSession();
    if (!canSwitchRole(session)) {
      if (session?.role && ROLES.includes(session.role)) return session.role;
      return window.location.pathname.includes('/portal') ? 'Client' : 'Technical Writer';
    }
    const studioSel = document.getElementById('dkStudioRoleSelect');
    const previewSel = document.getElementById('rolePreviewSelect');
    const stored = localStorage.getItem('dk_active_role');
    return (studioSel && studioSel.value) || (previewSel && previewSel.value) || stored || 'Technical Lead';
  }

  function setActiveRole(role) {
    if (!ROLES.includes(role)) return;
    if (!canSwitchRole(getSession())) return;
    localStorage.setItem('dk_active_role', role);
    const studioSel = document.getElementById('dkStudioRoleSelect');
    if (studioSel && studioSel.value !== role) {
      studioSel.value = role;
      studioSel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const previewSel = document.getElementById('rolePreviewSelect');
    if (previewSel && previewSel.value !== role) {
      previewSel.value = role;
      previewSel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const pill = document.getElementById('dkRoleBadgePill');
    if (pill) pill.textContent = `Role: ${role}`;
    window.dispatchEvent(new CustomEvent('dockernel:role-changed', { detail: { role } }));
    renderMenuState();
    hydrateLongSession();
  }

  function getWsSlug() {
    const urlWs = new URLSearchParams(window.location.search).get('ws');
    return urlWs || localStorage.getItem('dk_ws_slug') || 'default';
  }

  function injectStyles() {
    if (document.getElementById('dkSettingsMenuStyles')) return;
    const style = document.createElement('style');
    style.id = 'dkSettingsMenuStyles';
    style.textContent = `
      .dk-settings-wrap { position: relative; display: inline-flex; align-items: center; }
      .dk-settings-trigger {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 6px 11px; border-radius: 10px; cursor: pointer;
        border: 1px solid rgba(56, 189, 248, 0.42);
        background: rgba(15, 23, 42, 0.86); color: #e2e8f0;
        font-size: 12px; font-weight: 600; line-height: 1.2;
        transition: border-color .15s ease, background .15s ease;
      }
      .dk-settings-trigger:hover { border-color: #38bdf8; background: rgba(14, 165, 233, 0.16); }
      .dk-settings-role-chip {
        padding: 2px 6px; border-radius: 999px; font-size: 10px; font-weight: 700;
        background: rgba(16, 185, 129, 0.16); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.35);
      }
      .dk-settings-popover {
        position: absolute; top: calc(100% + 8px); right: 0; z-index: 9999;
        width: min(740px, 94vw); padding: 14px; border-radius: 14px;
        background: #0f172a; border: 1px solid rgba(56, 189, 248, 0.45);
        box-shadow: 0 22px 52px rgba(2, 6, 23, 0.92);
        color: #e2e8f0; font-family: inherit; text-align: left;
      }
      .dk-settings-popover.hidden { display: none !important; }
      .dk-settings-grid {
        display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px;
      }
      @media (max-width: 720px) { .dk-settings-grid { grid-template-columns: 1fr; } }
      .dk-settings-col { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
      .dk-settings-hdr {
        font-size: 10px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;
        color: #38bdf8; padding-bottom: 5px; margin-bottom: 2px;
        border-bottom: 1px solid rgba(51, 65, 85, 0.7);
      }
      .dk-settings-item {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        width: 100%; padding: 7px 9px; border-radius: 8px; text-decoration: none;
        border: 1px solid transparent; background: rgba(30, 41, 59, 0.55);
        color: #e2e8f0; font-size: 12px; font-weight: 500; cursor: pointer; text-align: left;
      }
      .dk-settings-item:hover { border-color: rgba(56, 189, 248, 0.45); background: rgba(14, 165, 233, 0.14); }
      .dk-settings-item-danger { color: #fca5a5; border-color: rgba(239, 68, 68, 0.25); }
      .dk-settings-item-danger:hover { border-color: rgba(239, 68, 68, 0.55); background: rgba(239, 68, 68, 0.14); }
      .dk-settings-meta {
        font-size: 11px; color: #94a3b8; line-height: 1.4; padding: 6px 8px;
        border-radius: 8px; background: rgba(2, 6, 23, 0.55); border: 1px solid rgba(51, 65, 85, 0.5);
      }
      .dk-settings-select {
        width: 100%; padding: 6px 8px; border-radius: 8px; font-size: 12px;
        background: #020617; color: #f8fafc; border: 1px solid #334155;
      }
    `;
    document.head.appendChild(style);
  }

  let wrapEl = null;
  let popEl = null;
  let triggerBtn = null;

  function renderMenuState() {
    if (!popEl || !triggerBtn) return;
    const role = getActiveRole();
    const wsSlug = getWsSlug();
    const session = getSession();
    const isAdminOrLead = role === 'Admin' || role === 'Technical Lead';
    const isClient = role === 'Client';

    const chip = triggerBtn.querySelector('.dk-settings-role-chip');
    if (chip) chip.textContent = role;

    const roleSel = popEl.querySelector('#dkMenuRoleSelect');
    const roleLabel = popEl.querySelector('#dkMenuRoleLabel');
    const allowSwitch = canSwitchRole(session);
    if (roleSel) {
      roleSel.value = role;
      roleSel.disabled = !allowSwitch;
      roleSel.style.opacity = allowSwitch ? '1' : '0.65';
      roleSel.style.cursor = allowSwitch ? 'pointer' : 'not-allowed';
      roleSel.title = allowSwitch ? 'Switch active role preview' : 'Role switching is restricted to Workspace Admins';
    }
    if (roleLabel) {
      roleLabel.textContent = allowSwitch ? 'Active Role View' : '🔒 Assigned Role (Admin-Gated)';
    }
    const studioRoleSel = document.getElementById('dkStudioRoleSelect');
    if (studioRoleSel && !allowSwitch) {
      studioRoleSel.value = role;
      studioRoleSel.disabled = true;
      studioRoleSel.title = 'Role switching is restricted to Workspace Admins';
    }

    const capEl = popEl.querySelector('#dkMenuRoleCap');
    if (capEl) capEl.textContent = ROLE_CAPABILITIES[role] || '';

    const acctEl = popEl.querySelector('#dkMenuAccountStatus');
    if (acctEl) {
      acctEl.innerHTML = session
        ? `Signed in: <strong>${(session.email || 'Workspace User').replace(/</g, '&lt;')}</strong><br>Workspace: <code>${wsSlug.replace(/</g, '&lt;')}</code>`
        : `Guest / Preview Mode<br>Workspace: <code>${wsSlug.replace(/</g, '&lt;')}</code>`;
    }

    const loginBtn = popEl.querySelector('#dkMenuLoginBtn');
    const logoutBtn = popEl.querySelector('#dkMenuLogoutBtn');
    if (loginBtn) loginBtn.style.display = session ? 'none' : 'flex';
    if (logoutBtn) logoutBtn.style.display = session ? 'flex' : 'none';

    const adminLink = popEl.querySelector('#dkMenuAdminLink');
    if (adminLink) adminLink.style.display = isAdminOrLead ? 'flex' : 'none';

    const studioLink = popEl.querySelector('#dkMenuStudioLink');
    if (studioLink) studioLink.style.display = isClient ? 'none' : 'flex';

    const gwLink = popEl.querySelector('#dkMenuGatewayLink');
    if (gwLink) gwLink.style.display = isAdminOrLead ? 'flex' : 'none';
  }

  async function handleLogin() {
    if (popEl) popEl.classList.add('hidden');
    const existingLoginBtn = document.getElementById('studioLoginBtn') || document.getElementById('loginHomeBtn');
    if (existingLoginBtn) {
      existingLoginBtn.click();
      return;
    }
    window.location.href = `/studio?ws=${encodeURIComponent(getWsSlug())}&auth=login`;
  }

  async function handleLogout() {
    if (popEl) popEl.classList.add('hidden');
    try {
      await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    } catch {}
    ['dockernel_user_session', 'dk_session', 'dockernel_session', 'dk_user_email', 'dk_auth_token'].forEach((k) => {
      try { localStorage.removeItem(k); } catch {}
    });
    const existingLogoutBtn = document.getElementById('studioLogoutBtn') || document.getElementById('logoutHomeBtn');
    if (existingLogoutBtn) {
      existingLogoutBtn.click();
    }
    renderMenuState();
    if (window.location.pathname.startsWith('/admin') || window.location.pathname.startsWith('/dashboard')) {
      window.location.href = '/';
    }
  }

  function mount() {
    injectStyles();
    const target =
      document.getElementById('dkGlobalSettingsMount') ||
      document.querySelector('.topbar > div:last-child') ||
      document.querySelector('header .nav-actions') ||
      document.querySelector('header nav') ||
      document.querySelector('header');
    if (!target || document.getElementById('dkGlobalSettingsWrap')) return;

    const wsSlug = getWsSlug();
    wrapEl = document.createElement('div');
    wrapEl.id = 'dkGlobalSettingsWrap';
    wrapEl.className = 'dk-settings-wrap dk-no-print';

    triggerBtn = document.createElement('button');
    triggerBtn.type = 'button';
    triggerBtn.id = 'dkGlobalSettingsBtn';
    triggerBtn.className = 'dk-settings-trigger';
    triggerBtn.setAttribute('aria-expanded', 'false');
    triggerBtn.setAttribute('aria-haspopup', 'true');
    triggerBtn.innerHTML = '<span>&#9881; Settings</span><span class="dk-settings-role-chip"></span><span>&#9662;</span>';

    popEl = document.createElement('div');
    popEl.id = 'dkGlobalSettingsPopover';
    popEl.className = 'dk-settings-popover hidden';
    popEl.setAttribute('role', 'menu');
    popEl.innerHTML = `
      <div class="dk-settings-grid">
        <div class="dk-settings-col">
          <div class="dk-settings-hdr">Account &amp; Role</div>
          <div id="dkMenuAccountStatus" class="dk-settings-meta"></div>
          <label id="dkMenuRoleLabel" for="dkMenuRoleSelect" style="font-size:11px;color:#94a3b8;margin-top:2px;">Active Role View</label>
          <select id="dkMenuRoleSelect" class="dk-settings-select">
            ${ROLES.map((r) => `<option value="${r}">${r}</option>`).join('')}
          </select>
          <div id="dkMenuRoleCap" class="dk-settings-meta"></div>
          <button type="button" id="dkMenuLoginBtn" class="dk-settings-item"><span>Sign In / Switch Account</span><span>&rarr;</span></button>
          <button type="button" id="dkMenuLogoutBtn" class="dk-settings-item dk-settings-item-danger"><span>Logout</span><span>&times;</span></button>
        </div>
        <div class="dk-settings-col">
          <div class="dk-settings-hdr">Workspace &amp; Studio</div>
          <a href="/dashboard?ws=${encodeURIComponent(wsSlug)}" class="dk-settings-item"><span>Workspace Hub (/dashboard)</span><span>&#8599;</span></a>
          <a id="dkMenuStudioLink" href="/studio?ws=${encodeURIComponent(wsSlug)}" class="dk-settings-item"><span>DocKernel Studio (/studio)</span><span>&#8599;</span></a>
          <a href="/portal?ws=${encodeURIComponent(wsSlug)}" class="dk-settings-item"><span>Branded Client Portal (/portal)</span><span>&#8599;</span></a>
          <a id="dkMenuAdminLink" href="/admin" class="dk-settings-item"><span>Admin &amp; Enquiries (/admin)</span><span>&#8599;</span></a>
        </div>
        <div class="dk-settings-col">
          <div class="dk-settings-hdr">Billing &amp; Compliance</div>
          <a href="/pricing?ws=${encodeURIComponent(wsSlug)}" target="_blank" rel="noopener noreferrer" class="dk-settings-item"><span>Pricing Plans &amp; Checkout</span><span>&#8599;</span></a>
          <a href="/dashboard?ws=${encodeURIComponent(wsSlug)}#billing" class="dk-settings-item"><span>Tax Invoices &amp; Receipts</span><span>&#8599;</span></a>
          <a id="dkMenuGatewayLink" href="/dashboard?ws=${encodeURIComponent(wsSlug)}#gateway" class="dk-settings-item"><span>BYOK Client Billing Keys</span><span>&#8599;</span></a>
          <a href="/trust.html" class="dk-settings-item"><span>Trust Center &amp; SSO</span><span>&#8599;</span></a>
          <a href="/privacy.html" class="dk-settings-item"><span>Privacy, Security &amp; Terms</span><span>&#8599;</span></a>
        </div>
      </div>
    `;

    wrapEl.appendChild(triggerBtn);
    wrapEl.appendChild(popEl);
    target.appendChild(wrapEl);

    triggerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = popEl.classList.toggle('hidden') === false;
      triggerBtn.setAttribute('aria-expanded', String(isOpen));
      if (isOpen) renderMenuState();
    });

    popEl.querySelector('#dkMenuRoleSelect')?.addEventListener('change', (e) => {
      setActiveRole(e.target.value);
    });
    popEl.querySelector('#dkMenuLoginBtn')?.addEventListener('click', handleLogin);
    popEl.querySelector('#dkMenuLogoutBtn')?.addEventListener('click', handleLogout);

    document.addEventListener('click', (e) => {
      if (popEl && !popEl.classList.contains('hidden') && !wrapEl.contains(e.target)) {
        popEl.classList.add('hidden');
        triggerBtn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && popEl && !popEl.classList.contains('hidden')) {
        popEl.classList.add('hidden');
        triggerBtn.setAttribute('aria-expanded', 'false');
      }
    });

    renderMenuState();
    hydrateLongSession();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
