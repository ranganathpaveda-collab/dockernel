/**
 * DocKernel Customer-Facing "Ask Docs" Crystal Widget
 * Usage: <script src="https://www.techwrittech.com/widget.js" data-org="acme"></script>
 */
(function () {
  if (window.__dockernelWidgetLoaded) return;
  window.__dockernelWidgetLoaded = true;

  const scriptEl = document.currentScript;
  const org = scriptEl?.getAttribute('data-org') || new URLSearchParams(window.location.search).get('ws') || 'default';
  const apiBase = scriptEl?.src ? new URL(scriptEl.src).origin : window.location.origin;
  let activeRole = scriptEl?.getAttribute('data-role')
    || (window.location.pathname.includes('/portal') ? 'client'
      : window.location.pathname.includes('/dashboard') ? 'reviewer'
      : 'developer');

  const ROLE_CHIPS = {
    developer: ['API auth & endpoints', 'SDK quickstart', 'Webhook HMAC verify'],
    reviewer: ['Compliance & PII gaps', 'Release gate checklist', 'Drifted routes'],
    client: ['5-min setup guide', 'Troubleshooting errors', 'Download PDF manual'],
  };

  const style = document.createElement('style');
  style.textContent = `
    .dk-w-btn {
      position: fixed; right: 22px; bottom: 22px; z-index: 9998;
      display: inline-flex; align-items: center; gap: 8px; padding: 11px 18px;
      border-radius: 999px; cursor: pointer; font-family: system-ui, sans-serif;
      font-size: 13px; font-weight: 700; color: #ecfeff;
      background: linear-gradient(135deg, #0f172a, #1e1b4b);
      border: 1px solid rgba(165,243,252,0.45);
      box-shadow: 0 12px 32px rgba(0,0,0,0.45), 0 0 22px rgba(56,189,248,0.35);
    }
    .dk-w-panel {
      position: fixed; right: 22px; bottom: 76px; z-index: 9999;
      width: 340px; max-width: calc(100vw - 32px); border-radius: 16px;
      background: linear-gradient(145deg, rgba(15,23,42,0.97), rgba(7,11,24,0.99));
      border: 1px solid rgba(165,243,252,0.35); color: #f1f5f9;
      box-shadow: 0 24px 60px rgba(0,0,0,0.65); padding: 14px; display: none;
      font-family: system-ui, sans-serif;
    }
    .dk-w-panel.open { display: block; }
    .dk-w-out {
      margin-top: 10px; padding: 10px; border-radius: 10px; background: #040711;
      border: 1px solid #1e293b; font-size: 12px; color: #cbd5e1; max-height: 180px; overflow: auto;
    }
  `;
  document.head.appendChild(style);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'dkAskWidgetBtn';
  btn.className = 'dk-w-btn';
  btn.innerHTML = `<span style="width:10px;height:10px;border-radius:50%;background:#10b981;box-shadow:0 0 10px #10b981;"></span> Ask Docs`;

  const panel = document.createElement('div');
  panel.id = 'dkAskWidgetPanel';
  panel.className = 'dk-w-panel';
  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <strong style="font-size:13px;color:#ecfeff;">DocKernel Verified Assistant</strong>
      <span style="font-size:10px;padding:2px 8px;border-radius:999px;background:rgba(16,185,129,0.16);border:1px solid rgba(16,189,129,0.4);color:#6ee7b7;">ATTESTED</span>
    </div>
    <div id="dkRoleTabs" style="display:flex;gap:4px;margin-bottom:8px;">
      ${['developer', 'reviewer', 'client'].map((r) => `<button type="button" data-dk-role="${r}" style="flex:1;padding:4px 6px;border-radius:6px;border:1px solid ${r === activeRole ? '#38bdf8' : '#1e293b'};background:${r === activeRole ? 'rgba(56,189,248,0.18)' : '#070b18'};color:${r === activeRole ? '#ecfeff' : '#94a3b8'};font-size:11px;font-weight:700;cursor:pointer;text-transform:capitalize;">${r}</button>`).join('')}
    </div>
    <div id="dkQuickChips" style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px;"></div>
    <div style="display:flex;gap:6px;">
      <input id="dkWidgetInput" type="text" placeholder="Ask about APIs, compliance, setup..." style="flex:1;padding:7px 10px;border-radius:8px;border:1px solid #243154;background:#070b18;color:#fff;font-size:12px;" />
      <button id="dkWidgetSend" type="button" style="padding:7px 12px;border-radius:8px;border:none;background:#6366f1;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">Ask</button>
    </div>
    <div id="dkWidgetOut" class="dk-w-out">Powered by verified <code>llms-full.txt</code> &amp; Citation RAG.</div>
  `;

  document.body.appendChild(btn);
  document.body.appendChild(panel);

  const inputEl = panel.querySelector('#dkWidgetInput');
  const outEl = panel.querySelector('#dkWidgetOut');
  const chipsEl = panel.querySelector('#dkQuickChips');

  function renderChips() {
    if (!chipsEl) return;
    chipsEl.innerHTML = (ROLE_CHIPS[activeRole] || ROLE_CHIPS.developer)
      .map((c) => `<button type="button" data-dk-q="${c}" style="padding:3px 8px;border-radius:999px;border:1px solid #243154;background:#0b1224;color:#cbd5e1;font-size:10px;cursor:pointer;">${c}</button>`)
      .join('');
    chipsEl.querySelectorAll('[data-dk-q]').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (inputEl) inputEl.value = chip.getAttribute('data-dk-q') || '';
        askQuestion();
      });
    });
  }

  panel.querySelectorAll('[data-dk-role]').forEach((rBtn) => {
    rBtn.addEventListener('click', () => {
      activeRole = rBtn.getAttribute('data-dk-role') || 'developer';
      panel.querySelectorAll('[data-dk-role]').forEach((b) => {
        const on = b.getAttribute('data-dk-role') === activeRole;
        b.style.borderColor = on ? '#38bdf8' : '#1e293b';
        b.style.background = on ? 'rgba(56,189,248,0.18)' : '#070b18';
        b.style.color = on ? '#ecfeff' : '#94a3b8';
      });
      renderChips();
    });
  });
  renderChips();

  async function askQuestion() {
    const q = (inputEl?.value || '').trim();
    if (!q) return;
    outEl.textContent = 'Checking verified docs...';
    try {
      let r = await fetch(`${apiBase}/api/widget/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ org, role: activeRole, question: q }),
      });
      if (r.status === 404) {
        r = await fetch(`${apiBase}/api/workspace/copilot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: `[${activeRole}] ${q}` }),
        });
      }
      const d = await r.json();
      const replyText = d.reply || d.answer || 'No matching verified section found.';
      const cites = Array.isArray(d.citations) && d.citations.length
        ? `<div style="margin-top:8px;display:flex;flex-direction:column;gap:4px;">${d.citations.map((c) => `<a href="${apiBase}${c.url}" target="_blank" rel="noopener" style="font-size:11px;color:#7dd3fc;text-decoration:none;background:rgba(56,189,248,0.1);padding:4px 7px;border-radius:6px;border:1px solid rgba(56,189,248,0.25);">&#128196; ${c.file} &mdash; ${c.heading}</a>`).join('')}</div>`
        : '';
      outEl.innerHTML = `<div style="color:${d.verified !== false ? '#6ee7b7' : '#fbbf24'};font-weight:700;margin-bottom:4px;">${d.verified !== false ? '[VERIFIED LIVE]' : '[SEARCH GAP LOGGED]'} &bull; ${activeRole.toUpperCase()}</div><div>${replyText}</div>${cites}`;
    } catch {
      outEl.textContent = 'Unable to reach DocKernel attestation service.';
    }
  }

  btn.addEventListener('click', () => panel.classList.toggle('open'));
  panel.querySelector('#dkWidgetSend').addEventListener('click', askQuestion);
  inputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') askQuestion();
  });
})();
