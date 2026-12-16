(() => {
  if (window.__dkMercuryLoaderInit) return;
  window.__dkMercuryLoaderInit = true;

  const style = document.createElement('style');
  style.textContent = `
    @keyframes dkMercSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    @keyframes dkMercSweep {
      0% { transform: translateX(-130%) skewX(-22deg); opacity: 0; }
      30% { opacity: 0.85; }
      70% { opacity: 0.85; }
      100% { transform: translateX(230%) skewX(-22deg); opacity: 0; }
    }
    @keyframes dkMercPulse {
      0%, 100% { transform: scale(1); filter: drop-shadow(0 0 18px rgba(165, 243, 252, 0.55)); }
      50% { transform: scale(1.08); filter: drop-shadow(0 0 38px rgba(16, 185, 129, 0.85)); }
    }
    @keyframes dkMercBar { 0% { width: 10%; } 65% { width: 82%; } 100% { width: 100%; } }
    #dkMercuryGlobalLoader {
      display: none; position: fixed; inset: 0; z-index: 99999;
      background: radial-gradient(circle at center, rgba(18, 28, 56, 0.86), rgba(4, 7, 17, 0.92));
      backdrop-filter: blur(14px);
      align-items: center; justify-content: center; flex-direction: column; gap: 20px;
    }
    .dk-merc-orb {
      position: relative; width: 172px; height: 172px; border-radius: 38px;
      display: grid; place-items: center; overflow: hidden;
      background: linear-gradient(145deg, rgba(226,232,240,0.16), rgba(99,102,241,0.18));
      border: 1.5px solid rgba(226, 232, 240, 0.55);
      box-shadow: 0 0 55px rgba(99, 102, 241, 0.55), inset 0 0 32px rgba(226, 232, 240, 0.32);
    }
    .dk-merc-rays {
      position: absolute; inset: -45%;
      background: conic-gradient(from 0deg, transparent 0deg, rgba(226,232,240,0.7) 25deg, rgba(165,243,252,0.65) 55deg, transparent 90deg, rgba(16,185,129,0.55) 160deg, transparent 210deg, rgba(129,140,248,0.65) 280deg, transparent 340deg);
      animation: dkMercSpin 2s linear infinite;
    }
    .dk-merc-sweep {
      position: absolute; inset: 0; z-index: 3; pointer-events: none;
      background: linear-gradient(105deg, transparent 25%, rgba(255,255,255,0.45) 48%, rgba(165,243,252,0.35) 54%, transparent 75%);
      animation: dkMercSweep 1.6s ease-in-out infinite;
    }
    .dk-merc-orb img {
      position: relative; z-index: 2; width: 120px; height: 120px; border-radius: 26px;
      object-fit: cover; animation: dkMercPulse 1.5s ease-in-out infinite;
      border: 1px solid rgba(255,255,255,0.45);
    }
    .dk-merc-label { font-size: 15px; font-weight: 700; color: #f1f5f9; letter-spacing: 0.02em; }
    .dk-merc-bar { width: 260px; height: 5px; background: rgba(148,163,184,0.22); border-radius: 999px; overflow: hidden; }
    .dk-merc-fill { height: 100%; background: linear-gradient(90deg, #e2e8f0, #6366f1, #10b981, #a5f3fc); animation: dkMercBar 0.8s ease-out infinite; }
  `;
  document.head.appendChild(style);

  const el = document.createElement('div');
  el.id = 'dkMercuryGlobalLoader';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = `
    <div class="dk-merc-orb">
      <div class="dk-merc-rays"></div>
      <div class="dk-merc-sweep"></div>
      <img src="/assets/dockernel-logo.jpg" alt="DocKernel Crystal Mercury Loader" />
    </div>
    <div id="dkMercuryLoaderText" class="dk-merc-label">DocKernel Thinking...</div>
    <div class="dk-merc-bar"><div class="dk-merc-fill"></div></div>
  `;
  document.body.appendChild(el);

  let activeCount = 0;
  window.dkShowMercuryLoader = (msg = 'Processing with DocKernel...') => {
    activeCount++;
    const txt = document.getElementById('dkMercuryLoaderText');
    if (txt) txt.textContent = msg;
    el.style.display = 'flex';
  };
  window.dkHideMercuryLoader = () => {
    activeCount = Math.max(0, activeCount - 1);
    if (activeCount === 0) el.style.display = 'none';
  };

  // Auto-animate on long AI / Generate / Upgrade / Scan fetch requests
  const origFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : (input?.url || '');
    const showFor = /\/api\/workspace\/(generate|copilot|auto-upgrade|release|schedule-publish|video-guide|org-logo)/.test(url);
    if (!showFor) return origFetch(input, init);
    const label = url.includes('copilot')
      ? 'DocKernel AI Copilot Thinking...'
      : url.includes('auto-upgrade')
        ? 'Applying Self-Learning Upgrades...'
        : url.includes('generate')
          ? 'Generating Verified Documentation...'
          : 'Syncing Crystal Workspace...';
    window.dkShowMercuryLoader(label);
    try {
      return await origFetch(input, init);
    } finally {
      window.dkHideMercuryLoader();
    }
  };

  // Automatic Page Visit & Error Telemetry to DocKernel Edge Collector
  function sendTelemetry(payload) {
    try {
      const body = JSON.stringify({ path: window.location.pathname, ...payload });
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/telemetry/event', new Blob([body], { type: 'application/json' }));
      } else {
        origFetch('/api/telemetry/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
      }
    } catch {}
  }

  let sess = null;
  try { sess = JSON.parse(localStorage.getItem('dockernel_user_session') || 'null'); } catch {}
  sendTelemetry({ type: 'page_visit', email: sess?.email || null, role: sess?.role || null });

  window.addEventListener('error', (ev) => {
    sendTelemetry({ type: 'error', errorMessage: ev?.message || 'Unhandled window error' });
  });
  window.dkTrackAccount = (u) => {
    sendTelemetry({ type: 'account_created', email: u?.email, name: u?.name, org: u?.org, role: u?.role || u?.accountType });
  };
})();
