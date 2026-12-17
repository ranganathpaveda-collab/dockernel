const els = {
  rootDirInput: document.getElementById('rootDirInput'),
  presetSelect: document.getElementById('presetSelect'),
  providerSelect: document.getElementById('providerSelect'),
  settingsBtn: document.getElementById('settingsBtn'),
  policyBtn: document.getElementById('policyBtn'),
  themeBtn: document.getElementById('themeBtn'),
  scanBtn: document.getElementById('scanBtn'),
  generateBtn: document.getElementById('generateBtn'),
  lintBtn: document.getElementById('lintBtn'),
  releaseBtn: document.getElementById('releaseBtn'),
  exportBtn: document.getElementById('exportBtn'),
  statusPill: document.getElementById('statusPill'),
  searchInput: document.getElementById('searchInput'),
  searchResults: document.getElementById('searchResults'),
  driftBanner: document.getElementById('driftBanner'),
  driftText: document.getElementById('driftText'),
  patchDriftBtn: document.getElementById('patchDriftBtn'),
  metricsGrid: document.getElementById('metricsGrid'),
  productTypeLabel: document.getElementById('productTypeLabel'),
  recommendedList: document.getElementById('recommendedList'),
  docList: document.getElementById('docList'),
  routeList: document.getElementById('routeList'),
  sourceList: document.getElementById('sourceList'),
  activeFileLabel: document.getElementById('activeFileLabel'),
  reviewStatusBadge: document.getElementById('reviewStatusBadge'),
  markReviewedBtn: document.getElementById('markReviewedBtn'),
  dirtyIndicator: document.getElementById('dirtyIndicator'),
  saveFileBtn: document.getElementById('saveFileBtn'),
  editorArea: document.getElementById('editorArea'),
  previewPane: document.getElementById('previewPane'),
  verifyMethod: document.getElementById('verifyMethod'),
  verifyUrl: document.getElementById('verifyUrl'),
  verifyBtn: document.getElementById('verifyBtn'),
  crawlUrl: document.getElementById('crawlUrl'),
  crawlSteps: document.getElementById('crawlSteps'),
  crawlBtn: document.getElementById('crawlBtn'),
  cliCmd: document.getElementById('cliCmd'),
  cliBtn: document.getElementById('cliBtn'),
  sdkUrl: document.getElementById('sdkUrl'),
  sdkBtn: document.getElementById('sdkBtn'),
  studioCopilotInput: document.getElementById('studioCopilotInput'),
  studioCopilotBtn: document.getElementById('studioCopilotBtn'),
  verifyResult: document.getElementById('verifyResult'),
  insertProofBtn: document.getElementById('insertProofBtn'),
  settingsModal: document.getElementById('settingsModal'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),
  ollamaModelInput: document.getElementById('ollamaModelInput'),
  apiKeyInput: document.getElementById('apiKeyInput'),
  policyModal: document.getElementById('policyModal'),
  closePolicyBtn: document.getElementById('closePolicyBtn'),
  savePolicyBtn: document.getElementById('savePolicyBtn'),
  policyOrgInput: document.getElementById('policyOrgInput'),
  policyToneSelect: document.getElementById('policyToneSelect'),
  policyForbiddenInput: document.getElementById('policyForbiddenInput'),
  policyDisclaimerInput: document.getElementById('policyDisclaimerInput'),
  policyRulesInput: document.getElementById('policyRulesInput'),
  policyAccessCodeInput: document.getElementById('policyAccessCodeInput'),
  policyScheduleSelect: document.getElementById('policyScheduleSelect'),
  policyWebhookInput: document.getElementById('policyWebhookInput'),
  policyGateCheck: document.getElementById('policyGateCheck'),
  studioUserBadge: document.getElementById('studioUserBadge'),
  studioAuthBtn: document.getElementById('studioAuthBtn'),
  studioLogoutBtn: document.getElementById('studioLogoutBtn'),
  toast: document.getElementById('toast'),
};

let activeRelPath = null;
let lastProofBlock = '';

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => els.toast.classList.add('hidden'), 2600);
}

function showUpgradeModal(data) {
  let modal = document.getElementById('dkUpgradeModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'dkUpgradeModal';
    modal.className = 'modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    document.body.appendChild(modal);
  }
  const plan = String(data?.requiredPlan || 'pro').toUpperCase();
  const url = data?.upgradeUrl || `https://avanananban.com/pricing?product=dockernel&plan=${encodeURIComponent(data?.requiredPlan || 'pro')}`;
  modal.innerHTML = `
    <div class="modal-card" style="max-width:460px;">
      <div class="modal-header">
        <h3 style="margin:0;">Upgrade to ${plan}</h3>
        <button type="button" id="closeDkUpgradeBtn" class="btn btn-sm">Close</button>
      </div>
      <div class="modal-body" style="font-size:13px;line-height:1.55;">
        <p style="margin:0 0 10px;">${escapeHtml(data?.error || 'This feature requires an active paid tier.')}</p>
        <div style="padding:10px;border-radius:8px;background:rgba(99,102,241,0.08);border:1px solid rgba(99,102,241,0.25);font-size:12px;">
          <strong>Flexible Per-Seat Pricing (Monthly or 20% Off Yearly):</strong><br/>
          Starter: $39/seat &bull; Pro: $99/seat &bull; Scale: $249/seat<br/>
          <em>Paid plans support unlimited seats billed per seat.</em>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" id="cancelDkUpgradeBtn" class="btn">Later</button>
        <a href="${escapeHtml(url)}" target="_blank" rel="noopener" class="btn btn-primary" style="text-decoration:none;">Upgrade Now &rarr;</a>
      </div>
    </div>`;
  modal.classList.remove('hidden');
  document.getElementById('closeDkUpgradeBtn')?.addEventListener('click', () => modal.classList.add('hidden'));
  document.getElementById('cancelDkUpgradeBtn')?.addEventListener('click', () => modal.classList.add('hidden'));
}

async function api(url, opts = {}) {
  let userEmail = '';
  try {
    userEmail = JSON.parse(localStorage.getItem('dockernel_user_session') || '{}').email || '';
  } catch {}
  const res = await fetch(url, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(userEmail ? { 'x-dockernel-email': userEmail } : {}),
      ...(opts.headers || {}),
    },
  });
  const data = await res.json();
  if (res.status === 402) showUpgradeModal(data);
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function setStatus(text) {
  els.statusPill.textContent = text;
}

function renderMarkdown(md) {
  const root = encodeURIComponent(els.rootDirInput.value.trim());
  const stripped = md.replace(/^---\s*\n[\s\S]*?\n---\s*\n/, '');
  const lines = stripped.split(/\r?\n/);
  const out = [];
  let inCode = false;
  let codeLang = '';
  let codeLines = [];
  let inTable = false;
  let tableRows = [];

  const flushTable = () => {
    if (!inTable || tableRows.length === 0) return;
    const header = tableRows[0];
    const body = tableRows.slice(2); // skip separator row
    let html = '<table><thead><tr>' + header.map((c) => `<th>${inlineFmt(c)}</th>`).join('') + '</tr></thead><tbody>';
    for (const r of body) {
      html += '<tr>' + r.map((c) => `<td>${inlineFmt(c)}</td>`).join('') + '</tr>';
    }
    html += '</tbody></table>';
    out.push(html);
    inTable = false;
    tableRows = [];
  };

  function inlineFmt(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/!\[([^\]]*)\]\(\.\/(assets\/[^)]+)\)/g, `<img alt="$1" src="/api/workspace/asset?root=${root}&relPath=docs/$2" />`)
      .replace(/`([^`]+)`/g, '<code class="inline">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }

  const tocItems = [];
  const makeCodeHtml = (rawCode) => `<div class="dk-code-wrap"><button type="button" class="dk-copy-code-btn" aria-label="Copy code snippet">Copy</button><pre><code>${rawCode.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></pre></div>`;

  for (const line of lines) {
    if (/^\s*<!--[\s\S]*?-->\s*$/.test(line)) continue;
    if (line.trim().startsWith('```')) {
      flushTable();
      if (!inCode) {
        inCode = true;
        codeLang = line.trim().slice(3).trim().toLowerCase();
        codeLines = [];
      } else {
        const rawCode = codeLines.join('\n');
        if (codeLang === 'mermaid' && typeof window.renderMermaidLiteSvg === 'function') {
          const svg = window.renderMermaidLiteSvg(rawCode);
          if (svg) {
            out.push(svg);
          } else {
            out.push(makeCodeHtml(rawCode));
          }
        } else {
          out.push(makeCodeHtml(rawCode));
        }
        inCode = false;
        codeLang = '';
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }

    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      inTable = true;
      const cells = line.trim().slice(1, -1).split('|').map((c) => c.trim());
      tableRows.push(cells);
      continue;
    } else {
      flushTable();
    }

    if (line.startsWith('### ')) {
      const txt = line.slice(4);
      const id = 'sec-' + tocItems.length;
      tocItems.push({ level: 3, id, text: txt });
      out.push(`<h3 id="${id}">${inlineFmt(txt)}</h3>`);
    } else if (line.startsWith('## ')) {
      const txt = line.slice(3);
      const id = 'sec-' + tocItems.length;
      tocItems.push({ level: 2, id, text: txt });
      out.push(`<h2 id="${id}">${inlineFmt(txt)}</h2>`);
    } else if (line.startsWith('# ')) out.push(`<h1>${inlineFmt(line.slice(2))}</h1>`);
    else if (line.startsWith('> ')) {
      const body = line.slice(2);
      let cls = '';
      if (/VERIFIED/.test(line)) cls = ' class="verified-proof"';
      else if (/^\[!WARNING\]/i.test(body)) cls = ' class="dk-callout dk-callout-warning"';
      else if (/^\[!IMPORTANT\]/i.test(body)) cls = ' class="dk-callout dk-callout-important"';
      else if (/^\[!(NOTE|TIP)\]/i.test(body)) cls = ' class="dk-callout dk-callout-note"';
      out.push(`<blockquote${cls}>${inlineFmt(body.replace(/^\[!(NOTE|TIP|WARNING|IMPORTANT)\]\s*/i, '<strong>$1:</strong> '))}</blockquote>`);
    } else if (line.startsWith('- ')) out.push(`<div>&bull; ${inlineFmt(line.slice(2))}</div>`);
    else if (line.trim() === '') out.push('<div style="height:6px"></div>');
    else out.push(`<p style="margin:4px 0">${inlineFmt(line)}</p>`);
  }
  flushTable();
  const tocHtml = tocItems.length >= 2
    ? `<nav class="dk-toc" aria-label="On This Page"><div class="dk-toc-title">On This Page</div><div class="dk-toc-links">${tocItems.map((t) => `<a href="#${t.id}" class="dk-toc-l${t.level}">${inlineFmt(t.text)}</a>`).join('')}</div></nav>`
    : '';
  els.previewPane.innerHTML = `<div class="dk-preview-grid"><div class="dk-preview-main">${out.join('\n')}</div>${tocHtml}</div>`;
  els.previewPane.querySelectorAll('.dk-copy-code-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const code = btn.nextElementSibling?.textContent || '';
      try { await navigator.clipboard.writeText(code); } catch {}
      btn.textContent = 'Copied ✓';
      setTimeout(() => { btn.textContent = 'Copy'; }, 1600);
    });
  });
  updateLiveEditorialScorecard(els.activeFileLabel?.textContent || '', md);
}

function renderScan(scan) {
  if (!scan || typeof scan !== 'object') return;
  window.__dkLastScan = scan;
  const s = scan.summary || { totalSourceFiles: 0, routeCount: 0, verifiedCount: 0, driftedCount: 0 };
  els.metricsGrid.innerHTML = `
    <div class="metric-card"><div class="metric-val">${s.totalSourceFiles}</div><div class="metric-lbl">Source Files</div></div>
    <div class="metric-card"><div class="metric-val">${s.routeCount}</div><div class="metric-lbl">API Routes</div></div>
    <div class="metric-card"><div class="metric-val">${s.verifiedCount}</div><div class="metric-lbl">Verified</div></div>
    <div class="metric-card"><div class="metric-val">${s.driftedCount}</div><div class="metric-lbl">Drifted</div></div>
  `;

  if (s.driftedCount > 0) {
    els.driftBanner.classList.remove('hidden');
    els.driftText.textContent = `${s.driftedCount} drifted file(s) detected`;
  } else {
    els.driftBanner.classList.add('hidden');
  }

  if (scan.recommendation && els.recommendedList) {
    els.productTypeLabel.textContent = scan.recommendation.productType;
    els.recommendedList.innerHTML = '';
    for (const g of scan.recommendation.guides) {
      const li = document.createElement('li');
      li.title = g.reason;
      li.innerHTML = `<span>${g.title}</span><span class="pill ${g.priority === 'required' ? 'verified' : ''}">${g.priority}</span>`;
      li.onclick = () => openFile(g.fileName).catch(() => showToast('Click Generate Docs to create this guide'));
      els.recommendedList.appendChild(li);
    }
  }

  els.docList.innerHTML = '';
  for (const doc of scan.docFiles) {
    const li = document.createElement('li');
    li.textContent = doc;
    if (doc === activeRelPath) li.classList.add('active');
    li.onclick = () => openFile(doc);
    els.docList.appendChild(li);
  }

  els.routeList.innerHTML = '';
  for (const r of scan.routes.slice(0, 30)) {
    const li = document.createElement('li');
    li.innerHTML = `<span>${r.method} ${r.path}</span><span class="pill">Route</span>`;
    li.onclick = () => {
      els.verifyMethod.value = r.method;
      els.verifyUrl.value = `http://127.0.0.1:4321${r.path.startsWith('/') ? r.path : '/' + r.path}`;
    };
    els.routeList.appendChild(li);
  }

  els.sourceList.innerHTML = '';
  for (const f of scan.sourceFiles.slice(0, 50)) {
    const li = document.createElement('li');
    li.innerHTML = `<span>${f.path}</span><span class="pill ${f.status}">${f.status}</span>`;
    els.sourceList.appendChild(li);
  }
}

async function openFile(relPath) {
  setStatus('Loading...');
  const root = encodeURIComponent(els.rootDirInput.value.trim());
  const rel = encodeURIComponent(relPath);
  const data = await api(`/api/workspace/file?root=${root}&relPath=${rel}`);
  if (typeof clearLastScaffoldSnapshot === 'function' && activeRelPath !== relPath) {
    clearLastScaffoldSnapshot();
  }
  activeRelPath = relPath;
  els.activeFileLabel.textContent = relPath;
  els.editorArea.value = data.content;
  els.saveFileBtn.disabled = false;
  els.markReviewedBtn.disabled = !relPath.startsWith('docs/');
  els.dirtyIndicator.classList.add('hidden');
  renderMarkdown(data.content);
  await refreshReviewBadge(relPath);
  setStatus('Loaded');
}

async function refreshReviewBadge(relPath) {
  if (!relPath || !relPath.startsWith('docs/')) {
    els.reviewStatusBadge.classList.add('hidden');
    return;
  }
  const root = encodeURIComponent(els.rootDirInput.value.trim());
  const rev = await api(`/api/workspace/review?root=${root}`);
  const match = (rev.files || []).find((f) => f.relPath === relPath);
  els.reviewStatusBadge.classList.remove('hidden', 'verified', 'drifted');
  if (match?.status === 'reviewed') {
    els.reviewStatusBadge.textContent = `Reviewed (${match.reviewer})`;
    els.reviewStatusBadge.classList.add('verified');
  } else {
    els.reviewStatusBadge.textContent = 'Needs Review';
    els.reviewStatusBadge.classList.add('drifted');
  }
}

async function markActiveReviewed() {
  if (!activeRelPath) return;
  const reviewer = window.prompt('Reviewer name:', 'Lead Reviewer') || 'Lead Reviewer';
  await api('/api/workspace/review', {
    method: 'POST',
    body: JSON.stringify({ rootDir: els.rootDirInput.value.trim(), relPath: activeRelPath, reviewer }),
  });
  await refreshReviewBadge(activeRelPath);
  showToast(`Marked ${activeRelPath} as Reviewed`);
}

async function runScan() {
  setStatus('Scanning...');
  const scan = await api('/api/workspace/scan', {
    method: 'POST',
    body: JSON.stringify({ rootDir: els.rootDirInput.value.trim(), preset: els.presetSelect.value }),
  });
  renderScan(scan);
  setStatus('Scanned');
}

function getAiPayload() {
  return {
    rootDir: els.rootDirInput.value.trim(),
    preset: els.presetSelect.value,
    provider: els.providerSelect.value,
    model: localStorage.getItem('dockernel_ollama_model') || '',
    apiKey: localStorage.getItem('dockernel_openai_key') || '',
  };
}

async function runGenerate() {
  setStatus('Generating...');
  const selectedGuides = Array.from(document.querySelectorAll('.dk-sel-doc-cb:checked')).map((c) => c.dataset.guideId).filter(Boolean);
  const includeImages = document.getElementById('dkIncludeImagesChk')?.checked !== false;
  const imageGuides = {};
  document.querySelectorAll('.dk-sel-doc-img-cb').forEach((cb) => {
    if (cb.dataset.guideId) imageGuides[cb.dataset.guideId] = cb.checked;
  });
  const data = await api('/api/workspace/generate', {
    method: 'POST',
    body: JSON.stringify({
      ...getAiPayload(),
      ...(selectedGuides.length ? { selectedGuides } : {}),
      includeImages,
      ...(Object.keys(imageGuides).length ? { imageGuides } : {}),
      country: window.__dkGeo?.country || 'US',
    }),
  });
  renderScan(data.scan);
  if (data.generatedFiles?.length) await openFile(data.generatedFiles[0]);
  setStatus(`Generated (${data.generatedFiles.length})`);
  showToast(`Generated ${data.generatedFiles.length} doc files locally (${includeImages ? 'with images' : 'without images'})`);
}

async function runPatchDrift() {
  setStatus('Patching...');
  const data = await api('/api/workspace/patch-drift', {
    method: 'POST',
    body: JSON.stringify(getAiPayload()),
  });
  renderScan(data.scan);
  if (activeRelPath) await openFile(activeRelPath);
  setStatus('Drift Patched');
  showToast(`Patched ${data.patchedCount} drifted file(s)`);
}

async function runLint() {
  setStatus('Linting...');
  const res = await api('/api/workspace/lint', {
    method: 'POST',
    body: JSON.stringify({ rootDir: els.rootDirInput.value.trim(), preset: els.presetSelect.value }),
  });
  els.verifyResult.classList.remove('hidden');
  els.insertProofBtn.classList.add('hidden');
  els.verifyResult.textContent = `Compliance Score: ${res.score}/100 (${res.passed ? 'PASSED' : 'FAILED'})\n` +
    (res.issues.length ? res.issues.map((i) => `- [${i.severity}] ${i.file}: ${i.message}`).join('\n') : 'Zero issues found.');
  setStatus(`Lint: ${res.score}/100`);
  showToast(`Compliance score: ${res.score}/100`);
}

async function runExport() {
  setStatus('Exporting...');
  const sess = (() => { try { return JSON.parse(localStorage.getItem('dockernel_user_session') || '{}'); } catch { return {}; } })();
  const wsSlug = new URLSearchParams(window.location.search).get('ws') || sess.wsSlug || 'default';
  const res = await api('/api/workspace/export', {
    method: 'POST',
    body: JSON.stringify({ wsSlug, rootDir: els.rootDirInput.value.trim() }),
  });
  if (res.docOnlyHtml) {
    const blob = new Blob([res.docOnlyHtml], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = res.fileName || 'dockernel-documentation.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  setStatus(`Exported (${res.exported.length})`);
  showToast(`Downloaded ${res.fileName || 'documentation bundle'} (docs only)`);
}

async function runRelease() {
  const version = window.prompt('Release version tag (leave blank to auto-detect from package.json / git):', '') ?? '';
  setStatus('Releasing...');
  try {
    const selectedDocs = Array.from(document.querySelectorAll('.dk-sel-doc-cb:checked')).map((c) => c.value).filter(Boolean);
    const res = await api('/api/workspace/release', {
      method: 'POST',
      body: JSON.stringify({ ...getAiPayload(), ...(selectedDocs.length ? { selectedDocs } : {}), version: version.trim() || undefined }),
    });
    renderScan(res.scan);
    await openFile('docs/07-release-notes.mdx');
    setStatus(`Released ${res.version}`);
    showToast(`Published ${res.version} to ${res.clientBundleDir}`);
  } catch (err) {
    setStatus('Release Blocked');
    showToast(err.message);
  }
}

async function saveActiveFile() {
  if (!activeRelPath) return;
  setStatus('Saving...');
  const sess = (() => { try { return JSON.parse(localStorage.getItem('dockernel_user_session') || '{}'); } catch { return {}; } })();
  const wsSlug = new URLSearchParams(window.location.search).get('ws') || sess.wsSlug || 'default';
  await api('/api/workspace/file', {
    method: 'POST',
    body: JSON.stringify({
      wsSlug,
      rootDir: els.rootDirInput.value.trim(),
      relPath: activeRelPath,
      content: els.editorArea.value,
    }),
  });
  els.dirtyIndicator.classList.add('hidden');
  setStatus('Saved');
  showToast(`Saved ${activeRelPath}`);
}

async function runVerify() {
  setStatus('Verifying API...');
  const res = await api('/api/workspace/verify', {
    method: 'POST',
    body: JSON.stringify({
      rootDir: els.rootDirInput.value.trim(),
      method: els.verifyMethod.value,
      url: els.verifyUrl.value.trim(),
    }),
  });
  lastProofBlock = res.mdxProofBlock;
  els.verifyResult.classList.remove('hidden');
  els.insertProofBtn.classList.remove('hidden');
  els.verifyResult.textContent = `${res.ok ? 'PASS' : 'FAIL'} HTTP ${res.status} (${res.latencyMs}ms)\n\n${res.responseBody || res.error || ''}`;
  setStatus(res.ok ? 'Verified' : 'Verify Failed');
}

async function runCrawlUi() {
  setStatus('Crawling UI...');
  let steps = [];
  const rawSteps = els.crawlSteps?.value?.trim();
  if (rawSteps) {
    try {
      steps = JSON.parse(rawSteps);
    } catch {
      showToast('Invalid Flow Steps JSON');
      setStatus('Error');
      return;
    }
  }
  const res = await api('/api/workspace/crawl-ui', {
    method: 'POST',
    body: JSON.stringify({
      rootDir: els.rootDirInput.value.trim(),
      url: els.crawlUrl.value.trim(),
      slug: 'captured-ui',
      steps,
    }),
  });
  els.verifyResult.classList.remove('hidden');
  els.insertProofBtn.classList.add('hidden');
  if (res.ok) {
    els.verifyResult.textContent = `UI Captured: ${res.screenshotRel}\nDoc generated: ${res.docRel}`;
    await runScan();
    await openFile(res.docRel);
    setStatus('UI Captured');
    showToast('UI screenshot captured & walkthrough generated');
  } else {
    els.verifyResult.textContent = `UI Crawl Error: ${res.error}`;
    setStatus('Crawl Failed');
  }
}

async function runCli() {
  setStatus('Running CLI...');
  const res = await api('/api/workspace/run-cli', {
    method: 'POST',
    body: JSON.stringify({ rootDir: els.rootDirInput.value.trim(), command: els.cliCmd.value.trim() }),
  });
  lastProofBlock = res.mdxProofBlock;
  els.verifyResult.classList.remove('hidden');
  els.insertProofBtn.classList.remove('hidden');
  els.verifyResult.textContent = `Exit ${res.exitCode} (${res.latencyMs}ms)\n\n${res.output}`;
  setStatus(res.ok ? 'CLI Verified' : 'CLI Failed');
}

async function runSdkProbe() {
  setStatus('Probing SDK...');
  try {
    const manifest = await api('/api/workspace/probe-inspector', {
      method: 'POST',
      body: JSON.stringify({ url: els.sdkUrl.value.trim() }),
    });
    els.verifyResult.classList.remove('hidden');
    els.insertProofBtn.classList.add('hidden');
    els.verifyResult.textContent = JSON.stringify(manifest, null, 2);
    setStatus('SDK Probed');
  } catch (err) {
    els.verifyResult.classList.remove('hidden');
    els.verifyResult.textContent = `Probe failed: ${err.message}`;
    setStatus('Probe Failed');
  }
}

let searchTimer = null;
els.searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const q = els.searchInput.value.trim();
  if (!q) {
    els.searchResults.classList.add('hidden');
    return;
  }
  searchTimer = setTimeout(async () => {
    const res = await api('/api/workspace/search', {
      method: 'POST',
      body: JSON.stringify({ rootDir: els.rootDirInput.value.trim(), query: q }),
    });
    els.searchResults.innerHTML = '';
    els.searchResults.classList.remove('hidden');
    for (const item of res.results) {
      const li = document.createElement('li');
      li.innerHTML = `<span>${item.path}</span><span class="pill">${item.score}</span>`;
      if (item.type === 'doc') li.onclick = () => openFile(item.path);
      els.searchResults.appendChild(li);
    }
  }, 200);
});

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.remove('hidden');
  });
});

els.editorArea.addEventListener('input', () => {
  if (activeRelPath) els.dirtyIndicator.classList.remove('hidden');
  renderMarkdown(els.editorArea.value);
});

function applyStudioTheme(theme) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', t);
  localStorage.setItem('dockernel_theme', t);
  if (els.themeBtn) els.themeBtn.innerHTML = t === 'dark' ? '&#9728;&#65039; White' : '&#127769; Dark';
  const sbTheme = document.getElementById('statusBarTheme');
  if (sbTheme) sbTheme.textContent = `Theme: ${t === 'dark' ? 'Dark' : 'White'}`;
}

els.themeBtn.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  applyStudioTheme(next);
});

// Crystal Rail navigation
document.querySelectorAll('.rail-btn[data-rail-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tabName = btn.getAttribute('data-rail-tab');
    document.querySelectorAll('.rail-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const tabBtn = document.querySelector(`.runner-tabs .tab-btn[data-tab="${tabName}"]`);
    tabBtn?.click();
  });
});
document.querySelectorAll('.rail-btn[data-rail-action]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const act = btn.getAttribute('data-rail-action');
    document.querySelectorAll('.rail-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    if (act === 'files') els.searchInput?.focus();
    if (act === 'policy') els.policyBtn?.click();
  });
});

document.getElementById('railSettingsBtn')?.addEventListener('click', () => els.settingsBtn?.click());

// 10-Step Interactive Pipeline Stepper
let activePipelineStep = 1;
const STAGE_ORDER = { open: 0, fixed: 1, verified: 2, approved: 3, republished: 4 };
let clientCycleRequests = [];

function renderClientCycleStages() {
  const sel = document.getElementById('clientCycleReqSelect');
  const id = sel?.value;
  const req = clientCycleRequests.find((r) => r.id === id) || clientCycleRequests[0];
  const rank = STAGE_ORDER[req?.stage || 'open'] || 0;
  const mapBtn = { fix: 1, verify: 2, approve: 3, republish: 4 };
  document.querySelectorAll('#clientCycleStages button[data-cstage]').forEach((btn) => {
    const key = btn.getAttribute('data-cstage');
    const stepRank = mapBtn[key] || 1;
    btn.classList.toggle('btn-emerald', rank >= stepRank);
    btn.classList.toggle('btn-primary', rank + 1 === stepRank);
  });
  const trailEl = document.getElementById('clientCycleAuditTrail');
  if (trailEl && req) {
    const parts = [
      req.fixedBy ? `1. Fixed by ${req.fixedBy}` : '',
      req.verifiedBy ? `2. Verified by ${req.verifiedBy}` : '',
      req.approvedBy ? `3. Approved by ${req.approvedBy}` : '',
      req.republishedBy ? `4. Republished by ${req.republishedBy}` : '',
    ].filter(Boolean);
    trailEl.textContent = parts.length ? `Stage Audit: ${parts.join('  →  ')}` : 'Stage Audit: Awaiting 1. Fix (Writer/Dev)';
  }
}

async function loadClientCycleRequests() {
  const wsSlug = getStudioWsSlug();
  const sel = document.getElementById('clientCycleReqSelect');
  try {
    const bundle = await api(`/api/workspace/portal-bundle?ws=${encodeURIComponent(wsSlug)}`);
    clientCycleRequests = Array.isArray(bundle?.requests) ? bundle.requests : [];
  } catch {
    clientCycleRequests = [];
  }
  if (!clientCycleRequests.length) {
    clientCycleRequests = [{
      id: 'REQ-DEMO',
      type: 'change_request',
      comment: 'Client Review: Add webhook retry examples & regional tax note',
      stage: 'open',
      status: 'Open',
    }];
  }
  if (sel) {
    const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    sel.innerHTML = clientCycleRequests
      .map((r) => `<option value="${esc(r.id)}">[${esc(r.id)}] ${esc(r.status || 'Open')} — ${esc((r.comment || r.type || 'Request').slice(0, 52))}</option>`)
      .join('');
  }
  renderClientCycleStages();
  renderStudioReviewInbox();
}

function activatePipelineStep(stepNum) {
  activePipelineStep = Math.max(1, Math.min(10, Number(stepNum) || 1));
  document.querySelectorAll('.p-step-btn').forEach((btn) => {
    const s = Number(btn.getAttribute('data-pstep'));
    btn.classList.toggle('active', s === activePipelineStep);
    btn.classList.toggle('done', s < activePipelineStep);
  });
  const fillEl = document.getElementById('dkPipelineProgressFill');
  if (fillEl) fillEl.style.width = `${Math.round((activePipelineStep / 10) * 100)}%`;
  const wsSlug = getStudioWsSlug();
  const cyclePanel = document.getElementById('clientCyclePanel');
  if (activePipelineStep === 1) {
    runScan();
  } else if (activePipelineStep === 2) {
    document.querySelector('.runner-tabs .tab-btn[data-tab="plan"]')?.click();
  } else if (activePipelineStep === 3) {
    document.getElementById('writingStyleSelect')?.focus();
  } else if (activePipelineStep === 4) {
    runGenerate();
  } else if (activePipelineStep === 5) {
    runLint();
  } else if (activePipelineStep === 6) {
    if (requireStudioTier('pro', 'Finalize & Release Snapshot')) runRelease();
  } else if (activePipelineStep === 7) {
    window.open(`/w/${encodeURIComponent(wsSlug)}/portal?view=fullscreen`, '_blank', 'noopener');
  } else if (activePipelineStep === 8) {
    window.open(`/dashboard?ws=${encodeURIComponent(wsSlug)}`, '_blank', 'noopener');
    cyclePanel?.classList.remove('hidden');
    loadClientCycleRequests();
  } else if (activePipelineStep === 9) {
    cyclePanel?.classList.remove('hidden');
    loadClientCycleRequests();
  } else if (activePipelineStep === 10) {
    document.querySelector('.runner-tabs .tab-btn[data-tab="plan"]')?.click();
    document.getElementById('btnPromisedVsDelivered')?.click();
  }
}

document.querySelectorAll('.p-step-btn').forEach((btn) => {
  btn.addEventListener('click', () => activatePipelineStep(Number(btn.getAttribute('data-pstep'))));
});
document.getElementById('btnNextPipelineStep')?.addEventListener('click', () => {
  const next = activePipelineStep >= 10 ? 1 : activePipelineStep + 1;
  activatePipelineStep(next);
});

document.getElementById('btnToggleClientCycle')?.addEventListener('click', () => {
  const panel = document.getElementById('clientCyclePanel');
  if (!panel) return;
  const opening = panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !opening);
  if (opening) loadClientCycleRequests();
});

document.getElementById('clientCycleReqSelect')?.addEventListener('change', renderClientCycleStages);

document.getElementById('btnLogClientChange')?.addEventListener('click', async () => {
  const note = window.prompt('Enter client change / correction / review request:', 'Update API error codes & add troubleshooting screenshot');
  if (!note || !note.trim()) return;
  const wsSlug = getStudioWsSlug();
  await api('/api/workspace/feedback', {
    method: 'POST',
    body: JSON.stringify({
      wsSlug,
      relPath: activeRelPath || 'docs/01-overview.mdx',
      type: 'change_request',
      senderRole: 'Client',
      comment: note.trim(),
    }),
  }).catch(() => {});
  await loadClientCycleRequests();
  showToast('Client change request logged for role-wise resolution');
});

document.querySelectorAll('#clientCycleStages button[data-cstage]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const stage = btn.getAttribute('data-cstage');
    if (stage === 'republish' && !requireStudioTier('pro', 'Release & Republish')) return;
    const wsSlug = getStudioWsSlug();
    const reqId = document.getElementById('clientCycleReqSelect')?.value || 'REQ-DEMO';
    const ver = document.getElementById('pipelineVerInput')?.value.trim() || 'v2.4.1';
    const activeRole = document.getElementById('studioRoleLabel')?.textContent?.replace(/^Role:\s*/i, '') || 'Technical Lead';
    if (activeRole === 'Client') {
      showToast('Client role can submit requests; internal Writer/Reviewer/Lead resolves stages.');
      return;
    }
    if (reqId !== 'REQ-DEMO') {
      await api('/api/workspace/feedback/stage', {
        method: 'POST',
        body: JSON.stringify({ wsSlug, id: reqId, stage, role: activeRole, version: ver }),
      }).catch(() => {});
    }
    const nextStageMap = { fix: 'fixed', verify: 'verified', approve: 'approved', republish: 'republished' };
    const item = clientCycleRequests.find((r) => r.id === reqId);
    if (item) {
      item.stage = nextStageMap[stage] || 'open';
      item.status = stage === 'republish' ? `Resolved (${ver})` : `${item.stage.toUpperCase()} by ${activeRole}`;
      if (stage === 'fix') item.fixedBy = activeRole;
      if (stage === 'verify') item.verifiedBy = activeRole;
      if (stage === 'approve') item.approvedBy = activeRole;
      if (stage === 'republish') item.republishedBy = activeRole;
    }
    renderClientCycleStages();
    const statusEl = document.getElementById('pipelineSyncStatus');
    if (statusEl) statusEl.textContent = `${reqId}: ${stage.toUpperCase()} (${activeRole}) ✓`;
    showToast(`Stage "${stage.toUpperCase()}" completed by ${activeRole}`);
    if (stage === 'republish') {
      activatePipelineStep(10);
    }
  });
});

// Reviewer & Writer Closed-Loop Inbox
function renderStudioReviewInbox() {
  const listEl = document.getElementById('studioReviewInboxList');
  if (!listEl) return;
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const activeRole = document.getElementById('dkStudioRoleSelect')?.value || document.getElementById('studioRoleLabel')?.textContent?.replace(/^Role:\s*/i, '') || 'Technical Lead';
  const isReviewer = /review|lead|admin/i.test(activeRole);
  const isWriter = /writer|lead|admin/i.test(activeRole);
  const hint = document.getElementById('studioReviewRoleHint');
  if (hint) hint.textContent = `Active Role: ${activeRole} — ${isReviewer ? 'Reviewer controls enabled' : ''}${isReviewer && isWriter ? ' • ' : ''}${isWriter ? 'Writer Direct Edit & Sync-with-Code enabled' : ''}`;

  if (!clientCycleRequests.length) {
    listEl.innerHTML = '<div style="font-size:12px;color:#94a3b8;">No client change requests or review items yet.</div>';
    return;
  }
  listEl.innerHTML = clientCycleRequests.map((r) => {
    const quote = r.selectedText ? `<div style="margin:4px 0;padding:5px 8px;border-left:2px solid #f59e0b;background:rgba(245,158,11,0.1);font-size:11px;color:#fde68a;">"${esc(r.selectedText)}"</div>` : '';
    const sug = r.suggestedText ? `<div style="margin:4px 0;padding:5px 8px;border-left:2px solid #10b981;background:rgba(16,185,129,0.1);font-size:11px;color:#a7f3d0;"><strong>Suggested:</strong> ${esc(r.suggestedText)}</div>` : '';
    const revComments = Array.isArray(r.reviewerComments) && r.reviewerComments.length
      ? `<div style="margin-top:4px;font-size:11px;color:#a5f3fc;">${r.reviewerComments.map((c) => `<div><strong>${esc(c.role)}:</strong> ${esc(c.text)}</div>`).join('')}</div>`
      : '';
    return `<div class="dk-review-card" data-req-id="${esc(r.id)}" style="padding:10px;border-radius:10px;border:1px solid rgba(56,189,248,0.28);background:rgba(15,23,42,0.85);display:flex;flex-direction:column;gap:6px;font-size:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <strong style="color:#e0f2fe;">[${esc(r.id)}] ${esc(r.relPath || 'docs/01-overview.mdx')} &bull; ${esc(r.section || 'General')}</strong>
        <span class="pill" style="font-size:10px;">${esc(r.status || 'Open')}</span>
      </div>
      ${quote}
      <div style="color:#cbd5e1;">${esc(r.comment || '')}</div>
      ${sug}
      ${revComments}
      <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:4px;">
        ${isReviewer ? `<button type="button" class="btn btn-sm btn-ri-action" data-ri-act="comment" data-req="${esc(r.id)}">&#128172; Comment</button>
          <button type="button" class="btn btn-sm btn-emerald btn-ri-action" data-ri-act="verify" data-req="${esc(r.id)}">&#10003; Approve</button>
          <button type="button" class="btn btn-sm btn-warn btn-ri-action" data-ri-act="reject" data-req="${esc(r.id)}">&#10005; Reject</button>` : ''}
        ${isWriter ? `<button type="button" class="btn btn-sm btn-primary btn-ri-action" data-ri-act="direct-edit" data-req="${esc(r.id)}">&#9998; Direct Edit</button>
          <button type="button" class="btn btn-sm btn-ri-action" data-ri-act="sync-code" data-req="${esc(r.id)}">&#8635; Sync w/ Code</button>
          <button type="button" class="btn btn-sm btn-emerald btn-ri-action" data-ri-act="mark-fixed" data-req="${esc(r.id)}">&#10003; Mark Fixed</button>` : ''}
      </div>
    </div>`;
  }).join('');
}
window.renderStudioReviewInbox = renderStudioReviewInbox;

// Self-Learning, Zero-Result Search Gaps, Scaffold Telemetry & URL/Spec Watchers
async function loadStudioLearningPanel() {
  const wsSlug = getStudioWsSlug();
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const [stRes, gapRes, telRes, wchRes] = await Promise.all([
    api(`/api/workspace/learning/style-memory?ws=${encodeURIComponent(wsSlug)}`).catch(() => ({ rules: [] })),
    api(`/api/workspace/learning/zero-search?ws=${encodeURIComponent(wsSlug)}`).catch(() => ({ gaps: [] })),
    api(`/api/workspace/learning/scaffold-telemetry?ws=${encodeURIComponent(wsSlug)}`).catch(() => ({ telemetry: [] })),
    api(`/api/workspace/watchers?ws=${encodeURIComponent(wsSlug)}`).catch(() => ({ watchers: [] })),
  ]);
  const stEl = document.getElementById('dkStyleMemoryList');
  if (stEl) {
    const rules = stRes?.rules || [];
    stEl.innerHTML = rules.length
      ? rules.map((r) => `<div><code>${esc(r.before)}</code> &rarr; <strong style="color:#a7f3d0;">${esc(r.after)}</strong> <span style="color:#94a3b8;">(${r.count || 1}x)</span></div>`).join('')
      : '<div style="color:#94a3b8;">No terminology rules learned yet.</div>';
  }
  const gapEl = document.getElementById('dkZeroSearchList');
  if (gapEl) {
    const gaps = gapRes?.gaps || [];
    gapEl.innerHTML = gaps.length
      ? gaps.map((g) => `<div>&bull; <strong>"${esc(g.query)}"</strong> (${g.count || 1}x)${g.drafted ? ' <span style="color:#6ee7b7;">&#10003; Drafted</span>' : ''}</div>`).join('')
      : '<div style="color:#94a3b8;">No unanswered portal searches logged yet.</div>';
  }
  const telEl = document.getElementById('dkScaffoldTelemetryList');
  if (telEl) {
    const items = telRes?.telemetry || [];
    telEl.innerHTML = items.length
      ? items.map((t) => `<div><strong>${esc(t.guideSlug)}</strong> &bull; ${esc(t.sectionTitle)}: <span style="color:#6ee7b7;">${t.retentionPct}% kept</span> (${t.totalUses} runs)</div>`).join('')
      : '<div style="color:#94a3b8;">No scaffold retention telemetry yet.</div>';
  }
  const wchEl = document.getElementById('dkWatchersList');
  if (wchEl) {
    const watchers = wchRes?.watchers || [];
    wchEl.innerHTML = watchers.length
      ? watchers.map((w) => `<div><strong>${esc(w.label || w.url)}</strong> &bull; <span style="color:${w.driftDetected ? '#fca5a5' : '#6ee7b7'};">${w.driftDetected ? 'DRIFT DETECTED' : w.lastCheckedAt ? 'Up to Date' : 'Pending Check'}</span></div>`).join('')
      : '<div style="color:#94a3b8;">No URL or OpenAPI watchers registered yet.</div>';
  }
}

document.getElementById('dkToggleLearningBtn')?.addEventListener('click', () => {
  const panel = document.getElementById('studioLearningPanel');
  if (!panel) return;
  const opening = panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !opening);
  if (opening) loadStudioLearningPanel();
});

document.getElementById('dkBtnAddStyleRule')?.addEventListener('click', async () => {
  const before = document.getElementById('dkStyleBeforeInput')?.value.trim();
  const after = document.getElementById('dkStyleAfterInput')?.value.trim();
  if (!before || !after) return;
  const wsSlug = getStudioWsSlug();
  await api('/api/workspace/learning/style-memory', {
    method: 'POST',
    body: JSON.stringify({ wsSlug, before, after, source: 'studio_glossary', guideSlug: activeRelPath || '' }),
  }).catch(() => {});
  if (document.getElementById('dkStyleBeforeInput')) document.getElementById('dkStyleBeforeInput').value = '';
  if (document.getElementById('dkStyleAfterInput')) document.getElementById('dkStyleAfterInput').value = '';
  await loadStudioLearningPanel();
  showToast(`Saved terminology rule: "${before}" -> "${after}"`);
});

document.getElementById('dkBtnDraftFaqFromGaps')?.addEventListener('click', async () => {
  const wsSlug = getStudioWsSlug();
  const res = await api('/api/workspace/learning/draft-faq', {
    method: 'POST',
    body: JSON.stringify({ wsSlug, clientName: wsSlug }),
  }).catch(() => null);
  const ed = document.getElementById('editorArea');
  if (ed && res?.faqMdx) {
    ed.value = `${ed.value.trimEnd()}\n\n${res.faqMdx}\n`;
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    showToast('Inserted FAQ / Troubleshooting draft from unanswered searches');
  }
  await loadStudioLearningPanel();
});

document.getElementById('dkBtnAddWatcher')?.addEventListener('click', async () => {
  const urlVal = document.getElementById('dkWatcherUrlInput')?.value.trim();
  if (!urlVal) return;
  const wsSlug = getStudioWsSlug();
  await api('/api/workspace/watchers', {
    method: 'POST',
    body: JSON.stringify({ wsSlug, url: urlVal }),
  }).catch(() => {});
  if (document.getElementById('dkWatcherUrlInput')) document.getElementById('dkWatcherUrlInput').value = '';
  await loadStudioLearningPanel();
  showToast(`Watching ${urlVal}`);
});

document.getElementById('dkBtnRunWatchers')?.addEventListener('click', async () => {
  const wsSlug = getStudioWsSlug();
  await api('/api/workspace/watchers/run', {
    method: 'POST',
    body: JSON.stringify({ wsSlug }),
  }).catch(() => {});
  await loadStudioLearningPanel();
  showToast('Completed URL & Spec Watcher check');
});

document.getElementById('dk-undo-scaffold-btn')?.addEventListener('click', () => {
  const wsSlug = getStudioWsSlug();
  api('/api/workspace/learning/scaffold-telemetry', {
    method: 'POST',
    body: JSON.stringify({ wsSlug, guideSlug: activeRelPath || '01-overview.mdx', sectionTitle: 'Scaffold', keptAsIs: false, editRatio: 1 }),
  }).catch(() => {});
});

// Selective Generate / Publish Docs Picker & Custom Doc Creator
const SELECTABLE_GUIDES = [
  { id: 'overview', rel: 'docs/01-overview.mdx', label: '01 Overview' },
  { id: 'api-reference', rel: 'docs/02-api-reference.mdx', label: '02 API Reference' },
  { id: 'operations', rel: 'docs/03-operations-guide.mdx', label: '03 Operations' },
  { id: 'installation', rel: 'docs/04-installation-guide.mdx', label: '04 Installation' },
  { id: 'troubleshooting', rel: 'docs/05-troubleshooting.mdx', label: '05 Troubleshooting' },
  { id: 'privacy', rel: 'docs/06-privacy-data-policy.mdx', label: '06 Privacy' },
  { id: 'security', rel: 'docs/07-security-auth-compliance.mdx', label: '07 Security' },
  { id: 'product-guide', rel: 'docs/08-product-user-guide.mdx', label: '08 User Guide' },
  { id: 'quickstart', rel: 'docs/09-quickstart-sdk-examples.mdx', label: '09 Quickstart' },
  { id: 'changelog', rel: 'docs/10-changelog-migration.mdx', label: '10 Changelog' },
  { id: 'editorial-style', rel: 'docs/11-editorial-style-guide.mdx', label: '11 Style Guide' },
  { id: 'architecture-rfc', rel: 'docs/12-architecture-rfc.mdx', label: '12 Architecture RFC' },
  { id: 'hardware-safety', rel: 'docs/13-hardware-safety-sop.mdx', label: '13 Hardware Safety' },
];

function renderSelectDocsGrid() {
  const grid = document.getElementById('dkSelectDocsGrid');
  if (!grid || grid.children.length > 0) return;
  grid.innerHTML = SELECTABLE_GUIDES.map((g) => `
    <span style="display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:6px;background:#0f172a;border:1px solid #334155;">
      <label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;">
        <input type="checkbox" class="dk-sel-doc-cb" value="${g.rel}" data-guide-id="${g.id}" checked /> ${g.label}
      </label>
      <label style="display:inline-flex;align-items:center;gap:3px;font-size:10px;color:#6ee7b7;cursor:pointer;border-left:1px solid #334155;padding-left:6px;" title="Include Images for ${g.label}">
        <input type="checkbox" class="dk-sel-doc-img-cb" data-guide-id="${g.id}" checked /> Img
      </label>
    </span>
  `).join('');
}
renderSelectDocsGrid();

document.getElementById('dkIncludeImagesChk')?.addEventListener('change', (e) => {
  const on = Boolean(e.target.checked);
  document.querySelectorAll('.dk-sel-doc-img-cb').forEach((c) => { c.checked = on; });
});

document.getElementById('dkBtnCaptureScreenshots')?.addEventListener('click', async () => {
  const targetUrl = window.prompt('Public HTTPS URL to capture 4K live screenshots:', 'https://techwrittech.com');
  if (!targetUrl || !targetUrl.trim()) return;
  const wsSlug = getStudioWsSlug();
  try {
    const res = await api('/api/workspace/capture-screenshots', {
      method: 'POST',
      body: JSON.stringify({ wsSlug, url: targetUrl.trim(), rootDir: els.rootDirInput?.value.trim() }),
    });
    if (res.cliCommand) {
      showToast(`CLI Hook: ${res.cliCommand}`);
    } else {
      showToast(`Captured live 4K screenshots for ${res.url || targetUrl}`);
    }
  } catch (err) {
    showToast(err.message || 'Screenshot capture failed');
  }
});

document.getElementById('dkToggleSelectDocsBtn')?.addEventListener('click', () => {
  renderSelectDocsGrid();
  document.getElementById('dkSelectDocsPanel')?.classList.toggle('hidden');
});
document.getElementById('dkCloseSelectDocsBtn')?.addEventListener('click', () => {
  document.getElementById('dkSelectDocsPanel')?.classList.add('hidden');
});
document.getElementById('dkSelectAllDocsBtn')?.addEventListener('click', () => {
  document.querySelectorAll('.dk-sel-doc-cb').forEach((c) => { c.checked = true; });
});
document.getElementById('dkClearAllDocsBtn')?.addEventListener('click', () => {
  document.querySelectorAll('.dk-sel-doc-cb').forEach((c) => { c.checked = false; });
});

document.getElementById('dkNewCustomDocBtn')?.addEventListener('click', async () => {
  const rawSlug = window.prompt('New custom document filename (e.g. custom-runbook.mdx):', 'custom-runbook.mdx');
  if (!rawSlug || !rawSlug.trim()) return;
  const cleanName = rawSlug.trim().replace(/[^a-zA-Z0-9._-]/g, '-').replace(/\.mdx?$/i, '') + '.mdx';
  const relPath = cleanName.startsWith('docs/') ? cleanName : `docs/${cleanName}`;
  const title = cleanName.replace(/\.mdx$/, '').replace(/[-_]/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
  const starter = `---\ntitle: "${title}"\nguideId: "custom"\nversion: "v2.5.0"\nlastUpdated: "${new Date().toISOString().slice(0, 10)}"\n---\n\n# ${title}\n\n## Overview\n\nWrite your custom ${title} overview here.\n\n## Usage\n\n<!-- USER_CONTENT_START -->\n1. Add step-by-step instructions for your team or client.\n<!-- USER_CONTENT_END -->\n\n## Related Navigation\n\n- [Overview](./01-overview.mdx)\n`;
  const wsSlug = getStudioWsSlug();
  await api('/api/workspace/file', {
    method: 'POST',
    body: JSON.stringify({ wsSlug, rootDir: els.rootDirInput?.value.trim(), relPath, content: starter }),
  }).catch(() => {});
  if (typeof openFile === 'function') await openFile(relPath);
  showToast(`Created custom doc ${relPath}`);
});

document.getElementById('dkToggleReviewInboxBtn')?.addEventListener('click', () => {
  const panel = document.getElementById('studioReviewInboxPanel');
  if (!panel) return;
  const opening = panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !opening);
  if (opening) loadClientCycleRequests();
});
document.getElementById('btnCloseReviewInbox')?.addEventListener('click', () => {
  document.getElementById('studioReviewInboxPanel')?.classList.add('hidden');
});
document.getElementById('btnRefreshReviewInbox')?.addEventListener('click', loadClientCycleRequests);

document.getElementById('studioReviewInboxList')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('.btn-ri-action');
  if (!btn) return;
  const act = btn.getAttribute('data-ri-act');
  const reqId = btn.getAttribute('data-req');
  const item = clientCycleRequests.find((r) => r.id === reqId);
  if (!item) return;
  const wsSlug = getStudioWsSlug();
  const activeRole = document.getElementById('dkStudioRoleSelect')?.value || 'Technical Lead';

  if (act === 'direct-edit') {
    const targetRel = item.relPath || 'docs/01-overview.mdx';
    if (typeof openFile === 'function') await openFile(targetRel);
    const ed = document.getElementById('editorArea');
    if (ed) {
      const needle = item.selectedText || item.section || '';
      const idx = needle ? ed.value.indexOf(needle) : -1;
      if (idx >= 0) {
        ed.focus();
        ed.setSelectionRange(idx, idx + needle.length);
      } else {
        ed.focus();
      }
      if (item.suggestedText && idx >= 0 && window.confirm(`Apply client suggested text in ${targetRel}?`)) {
        ed.value = ed.value.slice(0, idx) + item.suggestedText + ed.value.slice(idx + needle.length);
        ed.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    showToast(`Opened ${targetRel} in Direct Editor for [${reqId}]`);
    return;
  }

  if (act === 'sync-code') {
    const targetRel = item.relPath || 'docs/01-overview.mdx';
    if (typeof openFile === 'function') await openFile(targetRel);
    document.getElementById('fsCopilotSync')?.click();
    await api('/api/workspace/feedback/stage', {
      method: 'POST',
      body: JSON.stringify({ wsSlug, id: reqId, stage: 'fix', fixMethod: 'sync_code', role: activeRole, comment: `Synced ${targetRel} with live codebase.` }),
    }).catch(() => {});
    await loadClientCycleRequests();
    showToast(`Synced ${targetRel} with code & marked [${reqId}] fixed`);
    return;
  }

  if (act === 'mark-fixed') {
    await api('/api/workspace/feedback/stage', {
      method: 'POST',
      body: JSON.stringify({ wsSlug, id: reqId, stage: 'fix', fixMethod: 'direct_edit', role: activeRole, comment: 'Updated via Direct Studio Edit.' }),
    }).catch(() => {});
    await loadClientCycleRequests();
    showToast(`Marked [${reqId}] Fixed (Direct Edit)`);
    return;
  }

  if (act === 'verify' || act === 'reject' || act === 'comment') {
    const promptMsg = act === 'reject'
      ? 'Enter rejection / required changes reason for Writer:'
      : act === 'comment'
        ? 'Enter Reviewer comment:'
        : 'Optional Reviewer approval note:';
    const comment = window.prompt(promptMsg, act === 'verify' ? 'Verified against live code and 100/100 rubric.' : '');
    if (comment === null && act !== 'verify') return;
    await api('/api/workspace/feedback/stage', {
      method: 'POST',
      body: JSON.stringify({ wsSlug, id: reqId, stage: act, role: activeRole, comment: comment || '' }),
    }).catch(() => {});
    await loadClientCycleRequests();
    showToast(`Reviewer action [${act.toUpperCase()}] recorded on [${reqId}]`);
  }
});

// Live Review, Platform Sync & Version/Release Controls
function getStudioWsSlug() {
  const sess = (() => { try { return JSON.parse(localStorage.getItem('dockernel_user_session') || '{}'); } catch { return {}; } })();
  return new URLSearchParams(window.location.search).get('ws') || sess.wsSlug || 'default';
}

document.getElementById('btnPipelineSendReview')?.addEventListener('click', async () => {
  const targetRole = document.getElementById('pipelineReviewRoleSelect')?.value || 'Reviewer';
  const wsSlug = getStudioWsSlug();
  const ver = document.getElementById('pipelineVerInput')?.value.trim() || 'v2.4.1';
  const statusEl = document.getElementById('pipelineSyncStatus');
  if (statusEl) statusEl.textContent = `Sending to ${targetRole}...`;
  await api('/api/workspace/feedback', {
    method: 'POST',
    body: JSON.stringify({
      wsSlug,
      relPath: activeRelPath || 'docs/01-overview.mdx',
      section: activeRelPath || 'Workspace Release',
      type: 'resend_review',
      senderRole: document.getElementById('studioRoleLabel')?.textContent || 'Technical Lead',
      comment: `Review requested from ${targetRole} for ${ver}.`,
    }),
  });
  await api('/api/integrations/notify', {
    method: 'POST',
    body: JSON.stringify({ wsSlug, channel: 'slack', eventTitle: `Review Requested (${targetRole})`, message: `${activeRelPath || 'Docs'} (${ver}) sent to ${targetRole}.` }),
  }).catch(() => {});
  if (statusEl) statusEl.textContent = `Sent to ${targetRole} ✓`;
  showToast(`Review request sent to ${targetRole} & synced`);
});

document.getElementById('btnPipelineSyncAll')?.addEventListener('click', async () => {
  const wsSlug = getStudioWsSlug();
  const ver = document.getElementById('pipelineVerInput')?.value.trim() || 'v2.4.1';
  const statusEl = document.getElementById('pipelineSyncStatus');
  if (statusEl) statusEl.textContent = 'Syncing all platforms...';
  await Promise.all([
    api(`/api/workspace/state?org=${encodeURIComponent(wsSlug)}`),
    api('/api/integrations/notify', {
      method: 'POST',
      body: JSON.stringify({ wsSlug, channel: 'slack', eventTitle: `Live Platform Sync (${ver})`, message: `Workspace ${wsSlug} synced across Studio, Portal & CI.` }),
    }).catch(() => ({})),
  ]);
  if (statusEl) statusEl.textContent = `All Platforms Synced (${ver}) ✓`;
  showToast(`Synced ${wsSlug} across Studio, Client Portal & CI/CD`);
});

document.getElementById('btnPipelineRepublish')?.addEventListener('click', async () => {
  if (!requireStudioTier('pro', 'Republish Release')) return;
  const wsSlug = getStudioWsSlug();
  const ver = document.getElementById('pipelineVerInput')?.value.trim() || 'v2.4.1';
  const selectedDocs = Array.from(document.querySelectorAll('.dk-sel-doc-cb:checked')).map((c) => c.value).filter(Boolean);
  const r = await api('/api/workspace/deliverable/republish', {
    method: 'POST',
    body: JSON.stringify({ wsSlug, version: ver, ...(selectedDocs.length ? { selectedDocs } : {}) }),
  });
  const statusEl = document.getElementById('pipelineSyncStatus');
  if (statusEl) statusEl.textContent = `Republished ${r.version || ver} ✓`;
  showToast(`Republished ${r.version || ver} (${selectedDocs.length ? `${selectedDocs.length} selected doc(s)` : 'all docs'}, ${r.resolvedCount || 0} request(s) resolved)`);
});

document.getElementById('btnPipelineRollback')?.addEventListener('click', async () => {
  if (!requireStudioTier('pro', 'Version Rollback')) return;
  const wsSlug = getStudioWsSlug();
  const ver = document.getElementById('pipelineVerInput')?.value.trim() || 'v2.4.0';
  await api('/api/workspace/deliverable/rollback', { method: 'POST', body: JSON.stringify({ wsSlug, version: ver }) });
  const statusEl = document.getElementById('pipelineSyncStatus');
  if (statusEl) statusEl.textContent = `Rolled back to ${ver}`;
  showToast(`Rolled back release to ${ver}`);
});

document.getElementById('btnPipelineRevoke')?.addEventListener('click', async () => {
  if (!requireStudioTier('pro', 'Revoke Release')) return;
  const wsSlug = getStudioWsSlug();
  const ver = document.getElementById('pipelineVerInput')?.value.trim() || 'v2.4.0';
  await api('/api/workspace/deliverable/revoke', { method: 'POST', body: JSON.stringify({ wsSlug, version: ver }) });
  const statusEl = document.getElementById('pipelineSyncStatus');
  if (statusEl) statusEl.textContent = `Revoked ${ver}`;
  showToast(`Release ${ver} revoked from Client Portal`);
});

// Full-Screen Edit & Preview Toggles + Pop-out Reader
function togglePaneFullscreen(paneSelector, btnEl, exitLabel, enterLabel) {
  const pane = document.querySelector(paneSelector);
  if (!pane) return;
  const active = pane.classList.toggle('pane-fullscreen');
  if (btnEl) btnEl.innerHTML = active ? exitLabel : enterLabel;
}
document.getElementById('btnFullEdit')?.addEventListener('click', (e) => {
  togglePaneFullscreen('.pane-center', e.currentTarget, '&#10005; Exit Full Screen', '&#9974; Full Screen');
});
document.getElementById('btnSplitEdit')?.addEventListener('click', () => {
  const center = document.querySelector('.pane-center');
  if (!center) return;
  if (!center.classList.contains('pane-fullscreen')) {
    togglePaneFullscreen('.pane-center', document.getElementById('btnFullEdit'), '&#10005; Exit Full Screen', '&#9974; Full Screen');
  }
  center.classList.toggle('split-50');
});
document.getElementById('btnSyncCollabDraft')?.addEventListener('click', async () => {
  const ed = els.editorArea || document.getElementById('editorArea');
  if (!ed) return;
  try {
    if (typeof saveActiveFile === 'function' && activeRelPath) {
      await saveActiveFile();
    }
    showToast(`Synced draft (${ed.value.length} chars)`);
  } catch (e) {
    showToast(`Sync failed: ${e.message}`, 'error');
  }
});

document.getElementById('fsCopilotWrite')?.addEventListener('click', () => {
  const ed = els.editorArea || document.getElementById('editorArea');
  if (!ed) return;
  const activeFile = els.activeFileLabel?.textContent?.trim() || 'docs/01-overview.mdx';
  const preset = els.presetSelect?.value || 'all-purpose';
  const evalRes = evaluateEditorialScore(activeFile, ed.value || '', preset);
  const firstMissing = (evalRes.sectionResults || []).find((s) => !s.present);
  if (firstMissing) {
    scrollEditorToSectionTarget(firstMissing.name, { insertStarter: true, guideSlug: activeFile, preset });
    showToast(`Inserted missing "${firstMissing.name}" section`);
  } else {
    ed.value += `\n\n<!-- USER_CONTENT_START -->\n## New Custom Section\n\nDescribe the workflow, edge cases, and expected outputs here.\n<!-- USER_CONTENT_END -->\n`;
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    showToast('Inserted protected USER_CONTENT section');
  }
});

document.getElementById('fsCopilotGrammar')?.addEventListener('click', async () => {
  const ed = els.editorArea || document.getElementById('editorArea');
  if (!ed) return;
  let text = ed.value || '';
  let fixes = 0;
  const replacements = [
    [/\bin order to\b/gi, 'to'],
    [/\bdue to the fact that\b/gi, 'because'],
    [/\bat this point in time\b/gi, 'now'],
    [/\bprior to\b/gi, 'before'],
    [/\bin the event that\b/gi, 'if'],
    [/\bcan be found\b/gi, 'appears'],
    [/\bis automatically generated\b/gi, 'generates automatically'],
    [/\bare preserved\b/gi, 'stay preserved'],
  ];
  for (const [pattern, rep] of replacements) {
    const matches = text.match(pattern);
    if (matches) {
      fixes += matches.length;
      text = text.replace(pattern, rep);
    }
  }
  if (fixes > 0) {
    ed.value = text;
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    ed.dispatchEvent(new Event('change', { bubbles: true }));
  }
  await runLint().catch(() => {});
  showToast(fixes > 0 ? `Fixed ${fixes} grammar/wordiness issue(s) & ran lint` : 'Grammar & compliance check passed (0 passive/wordy flags)');
});

document.getElementById('fsCopilotSync')?.addEventListener('click', async () => {
  setStatus('Syncing with Code...');
  try {
    await runScan();
    autoInsertAllMissingInEditor();
    showToast('Synced workspace & auto-inserted missing sections');
  } catch (e) {
    showToast(`Sync failed: ${e.message}`, 'error');
  }
});

document.getElementById('fsCopilotTranslate')?.addEventListener('click', async () => {
  const ed = els.editorArea || document.getElementById('editorArea');
  const langSel = document.getElementById('docLangSelect');
  let targetLang = langSel?.value || 'ta';
  if (targetLang === 'en') targetLang = 'ta';
  setStatus(`Translating to ${targetLang}...`);
  try {
    const res = await api('/api/workspace/translate', {
      method: 'POST',
      body: JSON.stringify({
        rootDir: els.rootDirInput.value.trim(),
        relPath: activeRelPath || 'docs/01-overview.mdx',
        content: ed?.value || '',
        targetLang,
      }),
    });
    if (ed && res.translated) {
      ed.value = res.translated;
      ed.dispatchEvent(new Event('input', { bubbles: true }));
      showToast(`Translated to ${targetLang.toUpperCase()}`);
    } else {
      showToast(`Translation ready (${targetLang})`);
    }
  } catch (e) {
    showToast(`Translate failed: ${e.message}`, 'error');
  }
  setStatus('Ready');
});

document.getElementById('fsCopilotProof')?.addEventListener('click', async () => {
  const ed = els.editorArea || document.getElementById('editorArea');
  const urlInput = document.getElementById('verifyUrl');
  const targetUrl = (urlInput?.value || '').trim() || `${window.location.origin}/api/health`;
  setStatus('Verifying live endpoint...');
  try {
    const res = await api('/api/workspace/verify', {
      method: 'POST',
      body: JSON.stringify({
        rootDir: els.rootDirInput.value.trim(),
        method: document.getElementById('verifyMethod')?.value || 'GET',
        url: targetUrl,
      }),
    });
    if (ed && res.mdxBlock) {
      ed.value = `${(ed.value || '').trimEnd()}\n\n${res.mdxBlock}\n`;
      ed.dispatchEvent(new Event('input', { bubbles: true }));
      showToast(`Verified & attached live proof: HTTP ${res.status} (${res.latencyMs}ms)`);
    } else {
      showToast(`Verified HTTP ${res.status || 200}`);
    }
  } catch (e) {
    showToast(`Verify failed: ${e.message}`, 'error');
  }
  setStatus('Ready');
});
document.getElementById('fsCopilotSaveLint')?.addEventListener('click', () => {
  document.getElementById('saveFileBtn')?.click();
  document.getElementById('lintBtn')?.click();
});
document.getElementById('btnFullPreview')?.addEventListener('click', (e) => {
  togglePaneFullscreen('.pane-right', e.currentTarget, '&#10005; Exit Full Screen', '&#9974; Full Screen');
});
document.getElementById('btnPopoutPreview')?.addEventListener('click', () => {
  const sess = (() => { try { return JSON.parse(localStorage.getItem('dockernel_user_session') || '{}'); } catch { return {}; } })();
  const wsSlug = new URLSearchParams(window.location.search).get('ws') || sess.wsSlug || 'default';
  const docParam = encodeURIComponent(activeRelPath || 'docs/01-overview.mdx');
  const styleParam = encodeURIComponent(document.getElementById('writingStyleSelect')?.value || 'developer-first');
  const langParam = encodeURIComponent(document.getElementById('studioLangSelect')?.value || 'en');
  window.open(`/w/${encodeURIComponent(wsSlug)}/portal?doc=${docParam}&style=${styleParam}&lang=${langParam}&view=fullscreen`, '_blank', 'noopener');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.pane.pane-fullscreen').forEach((p) => p.classList.remove('pane-fullscreen'));
    const fe = document.getElementById('btnFullEdit');
    const fp = document.getElementById('btnFullPreview');
    if (fe) fe.innerHTML = '&#9974; Full Screen';
    if (fp) fp.innerHTML = '&#9974; Full Screen';
  }
});

// Role-Wise Intelligent Controls & 5D Crystal Role Pill
function applyRoleWiseStudioControls(roleStr) {
  const r = String(roleStr || 'lead').toLowerCase();
  const pillLbl = document.getElementById('studioRoleLabel');
  const pillIcon = document.getElementById('studioRoleIcon');
  const ROLE_ASSETS = {
    writer: { label: 'Role: Technical Writer', icon: '/assets/crystal-published.jpg' },
    reviewer: { label: 'Role: Reviewer', icon: '/assets/crystal-views.jpg' },
    lead: { label: 'Role: Technical Lead', icon: '/assets/crystal-org.jpg' },
    manager: { label: 'Role: Manager', icon: '/assets/crystal-compliance.jpg' },
    agency: { label: 'Role: Agency', icon: '/assets/crystal-agency.jpg' },
    freelancer: { label: 'Role: Freelancer', icon: '/assets/crystal-freelancer.jpg' },
  };
  const key = r.includes('writer') ? 'writer' : r.includes('review') ? 'reviewer' : r.includes('manager') ? 'manager' : r.includes('agency') ? 'agency' : r.includes('free') ? 'freelancer' : 'lead';
  if (pillLbl) pillLbl.textContent = ROLE_ASSETS[key].label;
  if (pillIcon) pillIcon.src = ROLE_ASSETS[key].icon;
  if (key === 'writer') {
    els.releaseBtn?.classList.add('hidden');
  } else if (key === 'reviewer') {
    els.generateBtn?.classList.add('hidden');
    els.releaseBtn?.classList.add('hidden');
    document.querySelector('.pane-right')?.classList.remove('hidden');
  }
}

// 1-Click Language Translator (Zero-Cost Deterministic + RTL Urdu + Tier Gate)
document.getElementById('studioLangSelect')?.addEventListener('change', async (e) => {
  const lang = e.target.value;
  if (!els.editorArea || !els.editorArea.value.trim()) {
    showToast('Select or generate a document first to translate');
    return;
  }
  const reqTier = (lang === 'ur' || lang === 'ja') ? 'scale' : (lang === 'es' || lang === 'de' || lang === 'fr') ? 'pro' : (lang === 'en' ? 'free' : 'starter');
  if (reqTier !== 'free' && !['localhost', '127.0.0.1'].includes(location.hostname) && !requireStudioTier(reqTier, `${lang.toUpperCase()} Translation`)) {
    e.target.value = 'en';
    return;
  }
  setStatus(`Translating (${lang.toUpperCase()})...`);
  try {
    const res = await api('/api/workspace/translate', {
      method: 'POST',
      body: JSON.stringify({ lang, content: els.editorArea.value }),
    });
    if (res.translatedMdx) {
      els.editorArea.value = res.translatedMdx;
      els.dirtyIndicator?.classList.remove('hidden');
      if (els.saveFileBtn) els.saveFileBtn.disabled = false;
      if (els.previewPane) els.previewPane.setAttribute('dir', res.dir === 'rtl' ? 'rtl' : 'ltr');
      syncEditorGutter();
      renderMarkdown(els.editorArea.value);
      showToast(`Localized to ${res.name || lang}`);
    }
    setStatus('Ready');
  } catch (err) {
    showToast(`Translation failed: ${err.message}`);
    setStatus('Ready');
  }
});

// Writing Style Presentation Switcher (preserves 100% of user content)
document.getElementById('writingStyleSelect')?.addEventListener('change', async (e) => {
  const style = e.target.value;
  if (style === 'regulated-audit' && !['localhost', '127.0.0.1'].includes(location.hostname)) {
    if (!requireStudioTier('scale', 'Regulated Audit Writing Style')) {
      e.target.value = 'developer-first';
      return;
    }
  } else if (!['localhost', '127.0.0.1'].includes(location.hostname) && !requireStudioTier('starter', 'Writing Style Switcher')) {
    e.target.value = 'developer-first';
    return;
  }
  if (!els.editorArea || !els.editorArea.value.trim()) {
    showToast('Select or generate a document first to apply writing style');
    return;
  }
  setStatus(`Applying ${style} style...`);
  try {
    const res = await api('/api/workspace/style', {
      method: 'POST',
      body: JSON.stringify({ style, content: els.editorArea.value }),
    });
    if (res.styledMdx) {
      els.editorArea.value = res.styledMdx;
      els.dirtyIndicator?.classList.remove('hidden');
      if (els.saveFileBtn) els.saveFileBtn.disabled = false;
      syncEditorGutter();
      renderMarkdown(els.editorArea.value);
      showToast(`Applied ${res.label || style} — all content preserved`);
    }
    setStatus('Ready');
  } catch (err) {
    showToast(`Style switch failed: ${err.message}`);
    setStatus('Ready');
  }
});

// Editor line-number gutter sync
function syncEditorGutter() {
  const gutter = document.getElementById('editorGutter');
  if (!gutter || !els.editorArea) return;
  const lines = (els.editorArea.value || '').split('\n').length;
  gutter.innerHTML = Array.from({ length: Math.max(1, lines) }, (_, i) => i + 1).join('<br/>');
}
els.editorArea?.addEventListener('input', syncEditorGutter);
els.editorArea?.addEventListener('scroll', () => {
  const gutter = document.getElementById('editorGutter');
  if (gutter) gutter.scrollTop = els.editorArea.scrollTop;
});
setTimeout(syncEditorGutter, 300);

// Bento Live API Sandbox button
document.getElementById('bentoRunHealthBtn')?.addEventListener('click', async () => {
  const out = document.getElementById('bentoSandboxOut');
  if (out) out.textContent = 'Running GET /api/health...';
  try {
    const t0 = performance.now();
    const r = await fetch('/api/health');
    const d = await r.json();
    const ms = Math.round(performance.now() - t0);
    if (out) out.innerHTML = `<span style="color:var(--ok);font-weight:700;">${r.status} OK (${ms}ms)</span> &bull; <code>${d.service || 'DocKernel'}</code>`;
  } catch {
    if (out) out.textContent = 'Offline / Local Mode';
  }
});

// Tier Entitlement & Upgrade Gate
let studioCurrentPlan = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'scale' : 'starter';
let studioTrialExpired = false;
let studioTrialDaysLeft = null;
const TIER_RANK = { free: 0, trial: 1, starter: 1, pro: 2, scale: 3 };

function syncTierUi(plan, trialExpired = false, daysLeft = null) {
  studioCurrentPlan = (plan || 'starter').toLowerCase();
  studioTrialExpired = Boolean(trialExpired);
  studioTrialDaysLeft = daysLeft;
  const badge = document.getElementById('studioTierBadge');
  const sbTier = document.getElementById('statusBarTier');
  let label = `TIER: ${studioCurrentPlan.toUpperCase()}`;
  if (studioCurrentPlan === 'trial' || studioCurrentPlan === 'free') {
    label = studioTrialExpired ? 'TRIAL EXPIRED' : `TRIAL: ${daysLeft ?? 15}d left`;
  }
  if (badge) {
    badge.textContent = label;
    badge.classList.toggle('locked', studioTrialExpired || (TIER_RANK[studioCurrentPlan] || 0) < 2);
  }
  if (sbTier) sbTier.textContent = studioTrialExpired ? 'Plan: TRIAL EXPIRED' : `Plan: ${studioCurrentPlan.toUpperCase()}${daysLeft != null ? ` (${daysLeft}d left)` : ''}`;
}

function openUpgradeGate(requiredPlan, featureName) {
  const modal = document.getElementById('upgradeGateModal');
  const title = document.getElementById('upgradeGateTitle');
  const desc = document.getElementById('upgradeGateDesc');
  const label = document.getElementById('upgradeGatePlanLabel');
  const cta = document.getElementById('upgradeGateCta');
  if (!modal) return;
  const isManage = requiredPlan === 'manage';
  const isScale = requiredPlan === 'scale';
  if (title) {
    title.textContent = isManage
      ? 'Manage Subscription Tier (Upgrade / Downgrade)'
      : `Unlock ${featureName}`;
  }
  if (desc) {
    desc.textContent = isManage
      ? `Your workspace is currently on ${studioCurrentPlan.toUpperCase()}. Upgrade or downgrade anytime — changes sync across Studio, Client Portal, and dk_live_ CLI tokens.`
      : `${featureName} requires the ${isScale ? 'Scale & Compliance' : 'Pro / Team'} plan. Your current workspace plan is ${studioCurrentPlan.toUpperCase()}.`;
  }
  if (label) {
    label.textContent = isManage
      ? `Current Plan: ${studioCurrentPlan.toUpperCase()}`
      : (isScale ? 'Recommended: Scale & Compliance ($249 / seat / mo)' : 'Recommended: Pro / Team ($99 / seat / mo)');
  }
  if (cta) cta.href = `https://avanananban.com/pricing?product=dockernel&plan=${isScale ? 'scale' : 'pro'}`;
  let userEmail = '';
  try { userEmail = (JSON.parse(localStorage.getItem('dockernel_user_session') || 'null')?.email || '').toLowerCase(); } catch {}
  const allowQaSwitch = userEmail === 'ranganathpaveda@gmail.com' || ['localhost', '127.0.0.1'].includes(location.hostname);
  modal.querySelectorAll('.qa-tier-switch-btn').forEach((btn) => {
    btn.classList.toggle('hidden', !allowQaSwitch);
  });
  modal.classList.remove('hidden');
}

function requireStudioTier(requiredPlan, featureName) {
  if (studioTrialExpired) {
    openUpgradeGate(requiredPlan, `${featureName} (15-Day Trial Ended)`);
    return false;
  }
  if ((TIER_RANK[studioCurrentPlan] || 0) >= (TIER_RANK[requiredPlan] || 0)) return true;
  openUpgradeGate(requiredPlan, featureName);
  return false;
}

document.getElementById('closeUpgradeGateBtn')?.addEventListener('click', () => document.getElementById('upgradeGateModal')?.classList.add('hidden'));
document.getElementById('cancelUpgradeGateBtn')?.addEventListener('click', () => document.getElementById('upgradeGateModal')?.classList.add('hidden'));
document.getElementById('studioTierBadge')?.addEventListener('click', () => openUpgradeGate('manage', 'Subscription Tier'));
document.querySelectorAll('.qa-tier-switch-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextTier = btn.getAttribute('data-tier-switch') || 'scale';
    syncTierUi(nextTier, false, null);
    document.getElementById('upgradeGateModal')?.classList.add('hidden');
    showToast(`QA Preview switched to ${nextTier.toUpperCase()} tier`);
  });
});

function applyBrandLogo(logoUrl) {
  const src = logoUrl || '/assets/dockernel-logo.jpg';
  document.querySelectorAll('.brand-logo').forEach((img) => { img.src = src; });
  const preview = document.getElementById('profLogoPreview');
  if (preview) preview.src = src;
}

(function wireProfileModal() {
  const profileBtn = document.getElementById('profileBtn');
  const modal = document.getElementById('profileModal');
  const closeBtn = document.getElementById('closeProfileBtn');
  const cancelBtn = document.getElementById('cancelProfileBtn');
  const saveBtn = document.getElementById('saveProfileBtn');
  const orgInput = document.getElementById('profOrgName');
  const fileInput = document.getElementById('profLogoFile');
  const resetBtn = document.getElementById('profLogoResetBtn');
  const manageTierBtn = document.getElementById('profManageTierBtn');
  const tierText = document.getElementById('profCurrentTierText');
  let pendingLogoDataUrl = localStorage.getItem('dockernel_org_logo') || '';

  applyBrandLogo(pendingLogoDataUrl);

  profileBtn?.addEventListener('click', () => {
    let user = null;
    try { user = JSON.parse(localStorage.getItem('dockernel_user_session') || 'null'); } catch {}
    if (orgInput) orgInput.value = user?.orgName || localStorage.getItem('dockernel_org_name') || 'DocKernel Organization';
    pendingLogoDataUrl = localStorage.getItem('dockernel_org_logo') || '';
    applyBrandLogo(pendingLogoDataUrl);
    if (tierText) {
      const price = studioCurrentPlan === 'scale' ? '$249' : studioCurrentPlan === 'pro' ? '$99' : '$39';
      tierText.textContent = `${studioCurrentPlan.toUpperCase()} (${price} / seat / mo)`;
    }
    modal?.classList.remove('hidden');
  });

  closeBtn?.addEventListener('click', () => modal?.classList.add('hidden'));
  cancelBtn?.addEventListener('click', () => modal?.classList.add('hidden'));
  manageTierBtn?.addEventListener('click', () => {
    modal?.classList.add('hidden');
    openUpgradeGate('manage', 'Subscription Tier');
  });

  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      pendingLogoDataUrl = String(reader.result || '');
      applyBrandLogo(pendingLogoDataUrl);
    };
    reader.readAsDataURL(file);
  });

  resetBtn?.addEventListener('click', () => {
    pendingLogoDataUrl = '';
    if (fileInput) fileInput.value = '';
    applyBrandLogo('');
  });

  saveBtn?.addEventListener('click', async () => {
    const orgName = (orgInput?.value || '').trim() || 'DocKernel Organization';
    localStorage.setItem('dockernel_org_name', orgName);
    if (pendingLogoDataUrl) localStorage.setItem('dockernel_org_logo', pendingLogoDataUrl);
    else localStorage.removeItem('dockernel_org_logo');
    applyBrandLogo(pendingLogoDataUrl);
    try {
      const user = JSON.parse(localStorage.getItem('dockernel_user_session') || 'null');
      if (user) {
        user.orgName = orgName;
        localStorage.setItem('dockernel_user_session', JSON.stringify(user));
        if (typeof window.__syncStudioAuth === 'function') window.__syncStudioAuth();
      }
    } catch {}
    await api('/api/workspace/portal-config', {
      method: 'POST',
      body: JSON.stringify({
        workspaceSlug: getStudioWsSlug(),
        orgName,
        logoDataUrl: pendingLogoDataUrl || '/assets/dockernel-logo.jpg',
      }),
    }).catch(() => {});
    modal?.classList.add('hidden');
    showToast('Organization profile & logo updated');
  });
})();

function getActiveClientWsSlug() {
  const qp = new URLSearchParams(window.location.search).get('ws');
  const sel = document.getElementById('studioClientWsSelect')?.value;
  return (qp || sel || 'default').trim() || 'default';
}

function getActiveOrgId() {
  try {
    const sess = JSON.parse(localStorage.getItem('dockernel_user_session') || '{}');
    return (sess.orgName || 'default-org').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  } catch {
    return 'default-org';
  }
}

let activeClientProfile = null;

function applyClientProductContext(profile) {
  if (!profile) return;
  activeClientProfile = profile;
  const pt = profile.productType || 'software';
  const primaryPlat = profile.primaryPlatform || (profile.platforms && profile.platforms[0]) || 'web-api';
  const pill = document.getElementById('dkClientContextPill');
  if (pill) {
    const ptLabel = pt === 'hardware' ? 'Hardware/IoT' : pt === 'hybrid' ? 'Hybrid' : 'Software';
    pill.textContent = `${ptLabel} \u2022 ${primaryPlat}`;
  }

  const presetEl = document.getElementById('presetSelect');
  if (presetEl && profile.preset && [...presetEl.options].some((o) => o.value === profile.preset)) {
    presetEl.value = profile.preset;
  }

  const cadBadge = document.getElementById('intCadHwBadge');
  if (cadBadge) {
    cadBadge.classList.toggle('hidden', pt === 'software');
  }

  const cliInput = document.getElementById('cliCmdInput');
  if (cliInput && profile.integrations?.runtime?.deviceCliCmd) {
    cliInput.placeholder = profile.integrations.runtime.deviceCliCmd;
  }

  const apiUrlInput = document.getElementById('verifyUrl');
  if (apiUrlInput && profile.integrations?.runtime?.apiBaseUrl && !apiUrlInput.value) {
    apiUrlInput.value = profile.integrations.runtime.apiBaseUrl;
  }

  // Emphasize context-relevant guides in the Recommended Guides list if rendered
  const recBox = document.getElementById('recommendedGuides');
  if (recBox) {
    const hwPriority = ['13-hardware-safety-sop', '03-operations-guide', '05-troubleshooting'];
    const swPriority = ['02-api-reference', '07-security-auth-compliance', '09-quickstart-sdk-examples', '12-architecture-rfc'];
    const prioritySet = pt === 'hardware' ? hwPriority : pt === 'hybrid' ? [...hwPriority, ...swPriority] : swPriority;
    recBox.querySelectorAll('[data-guide], .rec-guide-item').forEach((el) => {
      const slug = el.getAttribute('data-guide') || el.textContent || '';
      const isEmphasized = prioritySet.some((k) => slug.includes(k));
      el.classList.toggle('dk-context-emphasized', isEmphasized);
    });
  }

  window.DocKernelClientContext = profile;
}

async function loadClientProductProfile(wsSlug = getActiveClientWsSlug()) {
  const orgId = getActiveOrgId();
  const storageKey = `dk_client_profile:${orgId}:${wsSlug}`;
  try {
    const cached = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (cached) applyClientProductContext(cached);
  } catch {}

  try {
    const res = await api(`/api/workspace/client-profile?ws=${encodeURIComponent(wsSlug)}`);
    if (res?.profile) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(res.profile));
      } catch {}
      applyClientProductContext(res.profile);
      return res.profile;
    }
  } catch {}
  return activeClientProfile;
}

function populateSettingsModalFromProfile(profile) {
  if (!profile) return;
  const ptEl = document.getElementById('cfgProductType');
  const prEl = document.getElementById('cfgClientPreset');
  if (ptEl) ptEl.value = profile.productType || 'software';
  if (prEl && profile.preset) prEl.value = profile.preset;

  const plats = new Set(profile.platforms || []);
  document.querySelectorAll('#cfgPlatformChecks input[type="checkbox"]').forEach((cb) => {
    cb.checked = plats.has(cb.value);
  });

  const comps = new Set(profile.complianceFrameworks || []);
  document.querySelectorAll('#cfgComplianceChecks input[type="checkbox"]').forEach((cb) => {
    cb.checked = comps.has(cb.value);
  });

  const ints = profile.integrations || {};
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
  setVal('intGithubRepo', ints.source?.githubRepo);
  setVal('intGitlabRepo', ints.source?.gitlabRepo);
  setVal('intBitbucketRepo', ints.source?.bitbucketRepo);
  setVal('intPostmanCollectionId', ints.source?.postmanCollectionId);
  setVal('intNotionPageId', ints.docs?.notionPageId);
  setVal('intConfluenceBaseUrl', ints.docs?.confluenceBaseUrl);
  setVal('intJiraBaseUrl', ints.trackers?.jiraBaseUrl);
  setVal('intJiraEmail', ints.trackers?.jiraEmail);
  setVal('intJiraProjectKey', ints.trackers?.jiraProjectKey);
  setVal('intLinearTeamId', ints.trackers?.linearTeamId);
  setVal('intFigmaKey', ints.designCad?.figmaFileKey);
  setVal('intOnshapeDocId', ints.designCad?.onshapeDocId);
  setVal('intAltiumProjectId', ints.designCad?.altiumProjectId);
  setVal('intDiagramPath', ints.designCad?.diagramPath);
  setVal('intCadBomPath', ints.designCad?.cadBomPath);
  setVal('intApiBaseUrl', ints.runtime?.apiBaseUrl);
  setVal('intDeviceCliCmd', ints.runtime?.deviceCliCmd);

  // Never echo raw tokens back; clear password inputs and show Saved pills
  setVal('intJiraToken', '');
  setVal('intLinearKey', '');
  document.getElementById('intJiraTokenBadge')?.classList.toggle('hidden', !profile.secretsStatus?.hasJiraToken);
  document.getElementById('intLinearKeyBadge')?.classList.toggle('hidden', !profile.secretsStatus?.hasLinearKey);
  document.getElementById('intCadHwBadge')?.classList.toggle('hidden', (profile.productType || 'software') === 'software');
}

document.querySelectorAll('.dk-settings-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.getAttribute('data-settings-tab');
    document.querySelectorAll('.dk-settings-tab').forEach((b) => {
      const isAct = b === btn;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
    document.getElementById('settingsTabProfile')?.classList.toggle('hidden', tab !== 'profile');
    document.getElementById('settingsTabIntegrations')?.classList.toggle('hidden', tab !== 'integrations');
  });
});

document.getElementById('cfgProductType')?.addEventListener('change', (e) => {
  const pt = e.target.value;
  const prEl = document.getElementById('cfgClientPreset');
  if (prEl) prEl.value = (pt === 'hardware' || pt === 'hybrid') ? 'manufacturing-iot' : 'saas-api';
  document.getElementById('intCadHwBadge')?.classList.toggle('hidden', pt === 'software');
});

els.settingsBtn.addEventListener('click', async () => {
  const wsSlug = getActiveClientWsSlug();
  const scopeEl = document.getElementById('settingsClientScopeLabel');
  if (scopeEl) scopeEl.textContent = `Scoped to: ${wsSlug}`;
  els.ollamaModelInput.value = localStorage.getItem('dockernel_ollama_model') || 'qwen2.5-coder:7b';
  els.apiKeyInput.value = localStorage.getItem('dockernel_openai_key') || '';
  const profile = await loadClientProductProfile(wsSlug);
  populateSettingsModalFromProfile(profile);
  els.settingsModal.classList.remove('hidden');
});
els.closeSettingsBtn.addEventListener('click', () => els.settingsModal.classList.add('hidden'));
els.saveSettingsBtn.addEventListener('click', async () => {
  localStorage.setItem('dockernel_ollama_model', els.ollamaModelInput.value.trim());
  localStorage.setItem('dockernel_openai_key', els.apiKeyInput.value.trim());

  const wsSlug = getActiveClientWsSlug();
  const orgId = getActiveOrgId();
  const productType = document.getElementById('cfgProductType')?.value || 'software';
  const preset = document.getElementById('cfgClientPreset')?.value || 'saas-api';
  const platforms = [...document.querySelectorAll('#cfgPlatformChecks input[type="checkbox"]:checked')].map((cb) => cb.value);
  const complianceFrameworks = [...document.querySelectorAll('#cfgComplianceChecks input[type="checkbox"]:checked')].map((cb) => cb.value);

  const getVal = (id) => (document.getElementById(id)?.value || '').trim();
  const payload = {
    wsSlug,
    clientId: wsSlug,
    orgId,
    productType,
    platforms,
    primaryPlatform: platforms[0] || 'web-api',
    preset,
    complianceFrameworks,
    integrations: {
      source: {
        githubRepo: getVal('intGithubRepo'),
        gitlabRepo: getVal('intGitlabRepo'),
        bitbucketRepo: getVal('intBitbucketRepo'),
        postmanCollectionId: getVal('intPostmanCollectionId'),
      },
      docs: {
        notionPageId: getVal('intNotionPageId'),
        confluenceBaseUrl: getVal('intConfluenceBaseUrl'),
      },
      trackers: {
        jiraBaseUrl: getVal('intJiraBaseUrl'),
        jiraEmail: getVal('intJiraEmail'),
        jiraProjectKey: getVal('intJiraProjectKey'),
        ...(getVal('intJiraToken') ? { jiraApiToken: getVal('intJiraToken') } : {}),
        linearTeamId: getVal('intLinearTeamId'),
        ...(getVal('intLinearKey') ? { linearApiKey: getVal('intLinearKey') } : {}),
      },
      designCad: {
        figmaFileKey: getVal('intFigmaKey'),
        onshapeDocId: getVal('intOnshapeDocId'),
        altiumProjectId: getVal('intAltiumProjectId'),
        diagramPath: getVal('intDiagramPath'),
        cadBomPath: getVal('intCadBomPath'),
      },
      runtime: {
        apiBaseUrl: getVal('intApiBaseUrl'),
        deviceCliCmd: getVal('intDeviceCliCmd'),
      },
    },
  };

  try {
    const res = await api('/api/workspace/client-profile', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res?.profile) {
      try {
        localStorage.setItem(`dk_client_profile:${orgId}:${wsSlug}`, JSON.stringify(res.profile));
      } catch {}
      applyClientProductContext(res.profile);
    }
    showToast(`Saved settings & integrations for ${wsSlug}`);
  } catch (e) {
    showToast(`Local settings saved (${e.message})`, 'warn');
  }
  els.settingsModal.classList.add('hidden');
});

loadClientProductProfile().catch(() => {});

els.policyBtn.addEventListener('click', async () => {
  const root = encodeURIComponent(els.rootDirInput.value.trim());
  const p = await api(`/api/workspace/policy?root=${root}`);
  els.policyOrgInput.value = p.orgName || '';
  els.policyToneSelect.value = p.tone || 'developer-first';
  els.policyForbiddenInput.value = (p.forbiddenTerms || []).join(', ');
  els.policyDisclaimerInput.value = p.requiredDisclaimer || '';
  els.policyRulesInput.value = (p.productRules || []).join('\n');
  els.policyAccessCodeInput.value = p.clientAccessCode || '';
  els.policyScheduleSelect.value = p.deliverySchedule || 'manual';
  els.policyWebhookInput.value = p.deliveryWebhookUrl || '';
  els.policyGateCheck.checked = Boolean(p.requireReviewBeforeRelease);
  els.policyModal.classList.remove('hidden');
});
els.closePolicyBtn.addEventListener('click', () => els.policyModal.classList.add('hidden'));
els.savePolicyBtn.addEventListener('click', async () => {
  const policy = {
    orgName: els.policyOrgInput.value.trim() || 'My Organization',
    tone: els.policyToneSelect.value,
    forbiddenTerms: els.policyForbiddenInput.value.split(',').map((s) => s.trim()).filter(Boolean),
    requiredDisclaimer: els.policyDisclaimerInput.value.trim(),
    productRules: els.policyRulesInput.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
    clientAccessCode: els.policyAccessCodeInput.value.trim(),
    deliverySchedule: els.policyScheduleSelect.value,
    deliveryWebhookUrl: els.policyWebhookInput.value.trim(),
    requireReviewBeforeRelease: els.policyGateCheck.checked,
  };
  try {
    await api('/api/workspace/policy', {
      method: 'POST',
      body: JSON.stringify({ rootDir: els.rootDirInput.value.trim(), policy }),
    });
    els.policyModal.classList.add('hidden');
    showToast('Organization policy saved');
  } catch (err) {
    showToast(`Failed to save policy: ${err.message || 'Server error'}`);
  }
});
els.markReviewedBtn.addEventListener('click', markActiveReviewed);

els.presetSelect.addEventListener('change', () => {
  if (els.presetSelect.value === 'regulated-sop' && !['localhost', '127.0.0.1'].includes(location.hostname)) {
    if (!requireStudioTier('scale', 'HIPAA / SOC2 / ISO Regulated SOP Pack')) {
      els.presetSelect.value = 'all-purpose';
      return;
    }
  }
  runScan();
});
els.scanBtn.addEventListener('click', runScan);
els.generateBtn.addEventListener('click', () => {
  if (studioTrialExpired) { openUpgradeGate('starter', 'Generate Docs (15-Day Trial Ended)'); return; }
  runGenerate();
});
els.patchDriftBtn.addEventListener('click', runPatchDrift);
els.lintBtn.addEventListener('click', runLint);
els.releaseBtn.addEventListener('click', () => {
  if (!requireStudioTier('pro', 'Versioned Releases & Client Delivery')) return;
  runRelease();
});
els.exportBtn.addEventListener('click', () => {
  if (!requireStudioTier('pro', 'Branded PDF & Portal Export')) return;
  openExportReadinessModal();
});
els.saveFileBtn.addEventListener('click', saveActiveFile);
els.verifyBtn.addEventListener('click', runVerify);
els.crawlBtn.addEventListener('click', () => {
  if (!requireStudioTier('pro', 'Multi-Step Playwright UI Crawler')) return;
  runCrawlUi();
});
els.cliBtn.addEventListener('click', runCli);
async function runStudioCopilot() {
  const q = els.studioCopilotInput.value.trim();
  if (!q) return;
  setStatus('Copilot thinking...');
  const res = await api('/api/workspace/copilot', {
    method: 'POST',
    body: JSON.stringify({
      rootDir: els.rootDirInput.value.trim(),
      preset: els.presetSelect.value,
      question: q,
      activeDoc: els.editorArea.value.slice(0, 1000),
    }),
  });
  lastProofBlock = res.suggestedMdx || '';
  els.verifyResult.classList.remove('hidden');
  els.insertProofBtn.classList.toggle('hidden', !lastProofBlock);
  els.verifyResult.textContent = `${res.reply}\n\nSuggested MDX:\n${lastProofBlock}`;
  setStatus('Copilot Ready');
}

els.studioCopilotBtn.addEventListener('click', runStudioCopilot);
els.sdkBtn.addEventListener('click', runSdkProbe);
els.insertProofBtn.addEventListener('click', () => {
  if (!lastProofBlock) return;
  els.editorArea.value += `\n\n${lastProofBlock}\n`;
  els.dirtyIndicator.classList.remove('hidden');
  renderMarkdown(els.editorArea.value);
});

(async function init() {
  const savedTheme = localStorage.getItem('dockernel_theme') || 'dark';
  applyStudioTheme(savedTheme);

  const urlParams = new URLSearchParams(window.location.search);
  const wsSlugParam = urlParams.get('ws') || 'default';
  const portalNavLink = document.getElementById('navClientPortalLink');
  if (portalNavLink && wsSlugParam && wsSlugParam !== 'default') {
    portalNavLink.href = `/w/${encodeURIComponent(wsSlugParam)}/portal`;
  }
  try {
    const sess = JSON.parse(localStorage.getItem('dockernel_user_session') || '{}');
    const sEmail = String(sess.email || '').trim().toLowerCase();
    const isReviewerAdmin = sEmail === 'ranganathpaveda@gmail.com' || ['localhost', '127.0.0.1'].includes(location.hostname);
    const sRole = String(sess.role || sess.accountType || '').toLowerCase();
    if (!isReviewerAdmin) {
      if (sRole === 'client') {
        location.replace(`/w/${encodeURIComponent(sess.wsSlug || 'default')}/portal`);
        return;
      }
      if (sess.wsSlug && wsSlugParam !== 'default' && wsSlugParam !== sess.wsSlug) {
        location.replace(`/studio?ws=${encodeURIComponent(sess.wsSlug)}`);
        return;
      }
    }
    if (sess.role || sess.accountType) applyRoleWiseStudioControls(sess.role || sess.accountType);
    if (sess.plan) syncTierUi(sess.plan);
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) {
      const entRes = await fetch(`/api/auth/entitlement?email=${encodeURIComponent(sess.email || '')}&ws=${encodeURIComponent(wsSlugParam)}${urlParams.get('simulateTrialDay') ? `&simulateTrialDay=${encodeURIComponent(urlParams.get('simulateTrialDay'))}` : ''}`);
      const ent = await entRes.json().catch(() => ({}));
      if (ent.plan) syncTierUi(ent.plan, ent.trialExpired, ent.daysLeft);
    } else {
      syncTierUi('scale');
    }
  } catch {}
  const invToken = urlParams.get('invite') || urlParams.get('token');
  const invRole = urlParams.get('role');
  if (invToken && invRole) {
    localStorage.setItem('dockernel_user_session', JSON.stringify({
      name: `Invited ${invRole}`,
      accountType: invRole,
      orgName: 'Invited Organization',
      email: 'invited@dockernel.local',
      inviteToken: invToken,
      signedInAt: new Date().toISOString(),
    }));
  }

  function isLocalStudioHost() {
    const h = window.location.hostname;
    return h === '127.0.0.1' || h === 'localhost';
  }

  function syncStudioAuth() {
    let user = null;
    try { user = JSON.parse(localStorage.getItem('dockernel_user_session') || 'null'); } catch {}
    const gate = document.getElementById('studioAuthGate');
    if (user && (user.email || user.name || user.org)) {
      const effectiveRole = user.role || user.accountType || '';
      if (effectiveRole === 'Client') {
        const wsMatch = window.location.pathname.match(/^\/w\/([a-z0-9-]+)\//);
        window.location.href = wsMatch ? `/w/${wsMatch[1]}/portal` : '/portal';
        return;
      }
      if (effectiveRole === 'Technical Writer' && els.releaseBtn) {
        els.releaseBtn.classList.add('hidden');
      }
      const label = user.accountType ? `${user.accountType}: ${user.orgName || user.email}` : `${user.role || 'Member'}: ${user.name || user.org}`;
      els.studioUserBadge.textContent = label;
      els.studioUserBadge.classList.remove('hidden');
      els.studioLogoutBtn.classList.remove('hidden');
      els.studioAuthBtn.classList.add('hidden');
      if (gate) gate.classList.add('hidden');
    } else {
      els.studioUserBadge.classList.add('hidden');
      els.studioLogoutBtn.classList.add('hidden');
      els.studioAuthBtn.classList.remove('hidden');
      if (gate && !isLocalStudioHost()) gate.classList.remove('hidden');
    }
  }
  const gateSubmit = document.getElementById('studioGateSubmitBtn');
  if (gateSubmit) {
    gateSubmit.addEventListener('click', () => {
      const name = (document.getElementById('studioGateName')?.value || '').trim() || 'Workspace Member';
      const org = (document.getElementById('studioGateOrg')?.value || '').trim() || 'Organization';
      const email = `${name.toLowerCase().replace(/\s+/g, '.')}@dockernel.local`;
      const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
      localStorage.setItem('dockernel_user_session', JSON.stringify({
        name,
        accountType: 'Organization',
        orgName: org,
        email,
        signedInAt: new Date().toISOString(),
        expiresAt,
        keepLoggedIn: true,
      }));
      fetch('/api/auth/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name, org, wsSlug: wsSlugParam, role: 'Technical Lead', onboarded: true }),
      }).catch(() => {});
      syncStudioAuth();
      showToast('Signed in to DocKernel Studio');
    });
  }
  els.studioAuthBtn.addEventListener('click', () => {
    const gate = document.getElementById('studioAuthGate');
    if (gate) gate.classList.remove('hidden');
    else window.location.href = '/dashboard';
  });
  els.studioLogoutBtn.addEventListener('click', () => {
    localStorage.removeItem('dockernel_user_session');
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    syncStudioAuth();
    showToast('Logged out');
  });
  syncStudioAuth();
  window.__syncStudioAuth = syncStudioAuth;

  const health = await api('/api/health');
  els.rootDirInput.value = health.defaultRootDir || 'cloud-demo://sample-workspace';
  els.verifyUrl.value = `${window.location.origin}/api/health`;
  els.crawlUrl.value = `${window.location.origin}/studio`;
  els.cliCmd.value = 'node --version';
  els.sdkUrl.value = window.location.origin;
  try {
    const qCountry = urlParams.get('country');
    const geo = await api('/api/geo' + (qCountry ? `?country=${encodeURIComponent(qCountry)}` : ''));
    window.__dkGeo = geo;
    if (geo?.frameworkLabel) {
      setStatus(`Region ${geo.country} (${geo.currency}) · ${geo.frameworkLabel}`);
    }
  } catch {}
  await runScan();
  const docParam = urlParams.get('doc');
  if (docParam) {
    await openFile(docParam).catch(() => {});
  }

  // Version History & Workflow Logs Drawer
  const historyBtn = document.getElementById('historyBtn');
  const historyModal = document.getElementById('historyLogsModal');
  const closeHistoryBtn = document.getElementById('closeHistoryLogsBtn');
  const refreshHistoryBtn = document.getElementById('refreshHistoryLogsBtn');
  const snapshotsListEl = document.getElementById('historySnapshotsList');
  const logsListEl = document.getElementById('historyWorkflowLogsList');

  async function loadHistoryAndLogs() {
    if (!snapshotsListEl || !logsListEl) return;
    const ws = document.getElementById('studioClientWsSelect')?.value || 'default';
    snapshotsListEl.textContent = 'Loading snapshots...';
    logsListEl.textContent = 'Loading logs...';
    try {
      const res = await api(`/api/workspace/history?ws=${encodeURIComponent(ws)}&root=${encodeURIComponent(els.rootDirInput.value || '')}`);
      const snaps = res.snapshots || [];
      snapshotsListEl.innerHTML = snaps.length
        ? snaps.map((s) => `
          <div style="padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--panel-2, rgba(255,255,255,0.03));display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div>
              <div style="font-weight:700;">${escapeHtml(s.reason || s.id)}</div>
              <div style="font-size:11px;opacity:0.7;">${escapeHtml(s.id)} &bull; ${s.docCount || 0} docs &bull; ${((s.sizeBytes || 0) / 1024).toFixed(1)} KB</div>
              <div style="font-size:10px;opacity:0.6;">${new Date(s.savedAt).toLocaleString()}</div>
            </div>
            <button type="button" class="btn btn-sm btn-primary dk-restore-snap-btn" data-snap-id="${escapeHtml(s.id)}">Restore</button>
          </div>`).join('')
        : '<div style="opacity:0.65;padding:10px;">No version snapshots yet. Edit or reset docs to create one automatically.</div>';

      snapshotsListEl.querySelectorAll('.dk-restore-snap-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const snapshotId = btn.getAttribute('data-snap-id');
          btn.disabled = true;
          btn.textContent = 'Restoring...';
          try {
            await api('/api/workspace/restore', {
              method: 'POST',
              body: JSON.stringify({ wsSlug: ws, rootDir: els.rootDirInput.value || '', snapshotId }),
            });
            showToast(`Restored version ${snapshotId}`);
            await runScan();
            await loadHistoryAndLogs();
          } catch (e) {
            showToast(e.message || 'Restore failed');
            btn.disabled = false;
            btn.textContent = 'Restore';
          }
        });
      });

      const logs = res.workflowLogs || [];
      logsListEl.innerHTML = logs.length
        ? logs.map((l) => `
          <div style="padding:8px 10px;border-radius:8px;border:1px solid var(--border);font-size:11px;">
            <strong>${escapeHtml(l.action)}</strong> &mdash; ${escapeHtml(l.detail || '')}
            <div style="font-size:10px;opacity:0.6;">${new Date(l.timestamp).toLocaleString()}</div>
          </div>`).join('')
        : '<div style="opacity:0.65;padding:10px;">No workflow logs recorded yet.</div>';
    } catch (e) {
      snapshotsListEl.textContent = e.message || 'Failed to load history';
    }
  }

  historyBtn?.addEventListener('click', () => {
    historyModal?.classList.remove('hidden');
    loadHistoryAndLogs();
  });
  closeHistoryBtn?.addEventListener('click', () => historyModal?.classList.add('hidden'));
  refreshHistoryBtn?.addEventListener('click', loadHistoryAndLogs);
})();

const DK_DEFAULT_CATALOG = [
  { id: 'overview', fileName: 'docs/01-overview.mdx', title: 'Architecture Overview', audience: 'Developers, Architects, Leads', presets: ['all'], requiredSections: ['Architecture Overview', 'System Requirements', 'Glossary', 'RACI'] },
  { id: 'api-reference', fileName: 'docs/02-api-reference.mdx', title: 'API Reference', audience: 'Backend & Integration Developers', presets: ['all'], requiredSections: ['Authentication', 'Endpoint', 'Error Code', 'Rate Limit'] },
  { id: 'operations', fileName: 'docs/03-operations-guide.mdx', title: 'Operations & Runbook', audience: 'SRE, DevOps, Operations', presets: ['all'], requiredSections: ['Standard Operating', 'Backup', 'Monitoring', 'On-Call'] },
  { id: 'installation', fileName: 'docs/04-installation-guide.mdx', title: 'Installation Guide', audience: 'Developers, DevOps Engineers', presets: ['all'], requiredSections: ['Prerequisites', 'Install', 'Verification', 'Rollback'] },
  { id: 'troubleshooting', fileName: 'docs/05-troubleshooting.mdx', title: 'Troubleshooting Guide', audience: 'Support, SRE, Developers', presets: ['all'], requiredSections: ['Error Code', 'Diagnostic', 'FAQ'] },
  { id: 'privacy', fileName: 'docs/06-privacy-data-policy.mdx', title: 'Privacy & Data Governance Policy', audience: 'Legal, Compliance, DPO', presets: ['all'], requiredSections: ['Data', 'Retention', 'Compliance'] },
  { id: 'security', fileName: 'docs/07-security-auth-compliance.mdx', title: 'Security, Auth & Compliance', audience: 'Security Auditors, Architects', presets: ['all'], requiredSections: ['Authentication', 'Access Control', 'Compliance'] },
  { id: 'product-guide', fileName: 'docs/08-product-user-guide.mdx', title: 'Product & End-User Guide', audience: 'End Users, Clients, Product Managers', presets: ['all'], requiredSections: ['Getting Started', 'Capabilities', 'Workflows', 'Limits'] },
  { id: 'quickstart', fileName: 'docs/09-quickstart-sdk-examples.mdx', title: '5-Minute Quickstart & SDKs', audience: 'New Developers', presets: ['all'], requiredSections: ['Token', 'Quickstart', 'Verification'] },
  { id: 'changelog', fileName: 'docs/10-changelog-migration.mdx', title: 'Release Notes & Migration', audience: 'All Consumers', presets: ['all'], requiredSections: ['Release', 'Breaking Changes', 'Checklist'] },
  { id: 'editorial-style', fileName: 'docs/11-editorial-style-guide.mdx', title: 'Editorial & Terminology Style Guide', audience: 'Technical Writers, Reviewers', presets: ['all'], requiredSections: ['Voice', 'Terminology', 'Capitalization', 'Accessibility'] },
  { id: 'architecture-rfc', fileName: 'docs/12-architecture-rfc.mdx', title: 'Architecture RFC & Design Spec', audience: 'Staff Engineers, Architects', presets: ['all'], requiredSections: ['Context', 'Decision', 'Requirements', 'Alternatives', 'Rollback'] },
  { id: 'hardware-safety', fileName: 'docs/13-hardware-safety-sop.mdx', aliases: ['docs/11-hardware-safety-sop.mdx', '11-hardware-safety-sop'], title: 'Hardware Safety & Field SOP', audience: 'Field Engineers, Safety Officers', presets: ['manufacturing-iot', 'regulated-sop'], genre: 'ops-guide', maxFkGrade: 11.5, requiredSections: ['Safety Hazard', 'PPE', 'Calibration', 'Firmware Recovery'] },
  { id: 'terms-dpa-aup', fileName: 'docs/14-terms-dpa-aup.mdx', title: 'Terms, DPA, AUP & Accessibility', audience: 'Customers, Legal & Procurement', presets: ['all'], genre: 'tech-spec', maxFkGrade: 12.5, requiredSections: ['Terms', 'Acceptable Use', 'Data Processing', 'Accessibility'] },
];

let dkGuideCatalog = DK_DEFAULT_CATALOG;
const DK_REQUIRED_FM_KEYS = ['title', 'guideId', 'version', 'lastUpdated'];

function countWordSyllables(word) {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return groups ? Math.max(1, groups.length) : 1;
}

function findCatalogEntry(guideSlug, activePreset) {
  const normalized = String(guideSlug || '').replace(/^docs\//, '').replace(/\.(md|mdx)$/i, '');
  const matches = dkGuideCatalog.filter((g) => {
    const base = String(g.fileName || '').replace(/^docs\//, '').replace(/\.(md|mdx)$/i, '');
    return base === normalized || g.id === normalized;
  });
  if (!matches.length) return null;
  if (activePreset) {
    const presetMatch = matches.find((g) => Array.isArray(g.presets) && g.presets.includes(activePreset));
    if (presetMatch) return presetMatch;
  }
  return matches[0];
}

function evaluateEditorialScore(guideSlug, rawMdx, activePreset) {
  const preset = activePreset || els.presetSelect?.value || 'all-purpose';
  if (typeof window !== 'undefined' && window.DocKernelRubric?.evaluateEditorialRubric) {
    const r = window.DocKernelRubric.evaluateEditorialRubric(guideSlug, rawMdx, {
      catalog: dkGuideCatalog,
      preset,
    });
    return {
      total: r.totalScore,
      preset,
      styleScore: r.styleScore,
      passiveCount: r.valeSummary.warnings,
      wordyCount: r.valeSummary.suggestions,
      readabilityScore: r.readabilityScore,
      fkGrade: r.fkGrade,
      avgSentenceLen: r.avgSentenceLen,
      sectionScore: r.sectionScore,
      sectionResults: r.sectionResults,
      metaScore: r.complianceScore,
      hasFrontmatter: r.hasFrontmatter,
      missingFrontmatter: r.missingFrontmatter,
      placeholderCount: r.valeSummary.errors,
    };
  }
  const content = String(rawMdx || '');
  const catalogEntry = findCatalogEntry(guideSlug, preset);
  const required = (catalogEntry && catalogEntry.requiredSections) || ['Overview', 'Usage'];

  // 1. Metadata & placeholder tokens (aligned with scripts/score-docs.mjs)
  const fmMatch = content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/m);
  const fmBlock = fmMatch ? fmMatch[1] : '';
  const hasFrontmatter = /^---\s*\r?\n[\s\S]*?\ntitle:/m.test(content);
  const matchedFm = DK_REQUIRED_FM_KEYS.filter((k) => new RegExp(`^${k}:`, 'm').test(fmBlock));

  const bodyWithoutCode = content
    .replace(/^---[\s\S]*?---\s*/m, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]+`/g, ' ');

  const placeholderMatches = bodyWithoutCode.match(/\b(?:TODO|FIXME|TBD)\b|coming soon|lorem ipsum|\{\{[^}]+\}\}/gi) || [];
  const passiveMatches =
    bodyWithoutCode.match(/\b(?:is|are|was|were|be|been)\s+(?:automatically\s+)?(?:generated|preserved|configured|stored|enforced|updated|created|validated|deployed)\b|\bcan be found\b/gi) || [];
  const wordyMatches =
    bodyWithoutCode.match(/\b(?:in order to|due to the fact that|at this point in time|prior to|in the event that)\b/gi) || [];

  const styleDeductions = placeholderMatches.length * 10 + passiveMatches.length * 2 + wordyMatches.length * 1;
  const styleScore = Math.max(0, 35 - styleDeductions);
  const metaScore = placeholderMatches.length === 0 && hasFrontmatter ? 10 : placeholderMatches.length === 0 ? 5 : 0;

  // 2. Readability (aligned with scripts/score-docs.mjs)
  const prose = bodyWithoutCode
    .replace(/^#+\s+.*$/gm, ' ')
    .replace(/[*_>#-]/g, ' ')
    .trim();

  const sentences = prose.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const words = prose.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w));
  const syllables = words.reduce((sum, w) => sum + countWordSyllables(w), 0);

  const avgSentenceLen = sentences.length ? words.length / sentences.length : 0;
  const fkGrade =
    sentences.length && words.length
      ? 0.39 * (words.length / sentences.length) + 11.8 * (syllables / words.length) - 15.59
      : 0;

  let readabilityScore = 30;
  if (avgSentenceLen > 22) readabilityScore -= 8;
  else if (avgSentenceLen > 18) readabilityScore -= 4;
  if (fkGrade > 13 || fkGrade < 6) readabilityScore -= 10;
  else if (fkGrade > 11) readabilityScore -= 4;
  readabilityScore = Math.max(0, readabilityScore);

  // 3. Section & Frontmatter Completeness (20 pts sections + 5 pts frontmatter = 25 pts)
  const headings = [...content.matchAll(/^#{1,4}\s+(.+)$/gm)].map((m) => m[1].trim());
  const sectionResults = required.map((req) => ({
    name: req,
    present: headings.some((h) => h.toLowerCase().includes(req.toLowerCase())),
  }));
  const presentCount = sectionResults.filter((s) => s.present).length;
  const sectionPts = Math.round((presentCount / required.length) * 20);
  const fmPts = Math.round((matchedFm.length / DK_REQUIRED_FM_KEYS.length) * 5);
  const sectionScore = sectionPts + fmPts;

  const total = Math.min(100, styleScore + readabilityScore + sectionScore + metaScore);
  return {
    total,
    preset,
    styleScore,
    passiveCount: passiveMatches.length,
    wordyCount: wordyMatches.length,
    readabilityScore,
    fkGrade: Number(fkGrade.toFixed(1)),
    avgSentenceLen: Number(avgSentenceLen.toFixed(1)),
    sectionScore,
    sectionResults,
    metaScore,
    hasFrontmatter,
    missingFrontmatter: DK_REQUIRED_FM_KEYS.filter((k) => !matchedFm.includes(k)),
    placeholderCount: placeholderMatches.length,
  };
}

function updateLiveEditorialScorecard(guideSlug, rawMdx, activePreset) {
  const badge = document.getElementById('dk-score-badge');
  const panel = document.getElementById('dk-score-panel');
  if (!badge || !panel) return;

  const res = evaluateEditorialScore(guideSlug, rawMdx, activePreset);
  const statusClass = res.total >= 90 ? 'dk-score-pass' : res.total >= 75 ? 'dk-score-warn' : 'dk-score-fail';
  const statusTag = res.total >= 90 ? 'PASS' : res.total >= 75 ? 'WARN' : 'FAIL';

  badge.classList.remove('dk-score-pass', 'dk-score-warn', 'dk-score-fail');
  badge.classList.add(statusClass);
  document.getElementById('dk-score-label').textContent = `Score: ${res.total}/100 · ${statusTag}`;

  document.getElementById('dk-m-style').textContent = `${res.styleScore}/35`;
  document.getElementById('dk-b-style').style.width = `${(res.styleScore / 35) * 100}%`;
  document.getElementById('dk-d-style').textContent =
    res.passiveCount + res.wordyCount === 0
      ? 'Active voice & concise phrasing'
      : `${res.passiveCount} passive, ${res.wordyCount} wordy phrase(s)`;

  document.getElementById('dk-m-readability').textContent = `${res.readabilityScore}/30`;
  document.getElementById('dk-b-readability').style.width = `${(res.readabilityScore / 30) * 100}%`;
  document.getElementById('dk-d-readability').textContent =
    `FK Grade ${res.fkGrade} · ${res.avgSentenceLen} words/sentence`;

  document.getElementById('dk-m-sections').textContent = `${res.sectionScore}/25`;
  document.getElementById('dk-b-sections').style.width = `${(res.sectionScore / 25) * 100}%`;
  const missingCount = res.sectionResults.filter((s) => !s.present).length;
  document.getElementById('dk-d-sections').textContent =
    missingCount === 0 ? `All required headings present (${res.preset})` : `${missingCount} required section(s) missing`;

  document.getElementById('dk-m-meta').textContent = `${res.metaScore}/10`;
  document.getElementById('dk-b-meta').style.width = `${(res.metaScore / 10) * 100}%`;
  document.getElementById('dk-d-meta').textContent =
    res.missingFrontmatter.length === 0 && res.placeholderCount === 0
      ? 'Frontmatter & tokens clean'
      : `${res.missingFrontmatter.length ? 'Missing: ' + res.missingFrontmatter.join(', ') : 'Frontmatter OK'} · ${res.placeholderCount} token(s)`;

  const list = document.getElementById('dk-section-checklist');
  list.innerHTML = res.sectionResults
    .map((s) =>
      s.present
        ? `<li class="is-ok">✓ ${s.name}</li>`
        : `<li><button type="button" class="dk-section-pill-btn is-missing" data-section="${s.name.replace(/"/g, '&quot;')}" title="Click to insert ${s.name}">✕ ${s.name} &bull; + Insert</button></li>`
    )
    .join('');

  const autoBtn = document.getElementById('dk-auto-insert-missing-btn');
  if (autoBtn) {
    const missingFmCount = (res.missingFrontmatter || []).length;
    if (missingCount > 0 || missingFmCount > 0) {
      autoBtn.textContent = `+ Auto-Insert Missing (${missingCount + (missingFmCount > 0 ? 1 : 0)})`;
      autoBtn.removeAttribute('hidden');
    } else {
      autoBtn.setAttribute('hidden', '');
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  fetch('/api/workspace/catalog')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && Array.isArray(data.catalog) && data.catalog.length) {
        dkGuideCatalog = data.catalog;
        if (els.editorArea?.value) {
          updateLiveEditorialScorecard(els.activeFileLabel?.textContent || '', els.editorArea.value);
        }
      }
    })
    .catch(() => {});

  els.presetSelect?.addEventListener('change', () => {
    if (els.editorArea?.value) {
      updateLiveEditorialScorecard(els.activeFileLabel?.textContent || '', els.editorArea.value, els.presetSelect.value);
    }
  });

  const badge = document.getElementById('dk-score-badge');
  const panel = document.getElementById('dk-score-panel');
  const chevron = document.getElementById('dk-score-chevron');
  if (badge && panel) {
    badge.addEventListener('click', () => {
      const isOpen = !panel.hasAttribute('hidden');
      if (isOpen) {
        panel.setAttribute('hidden', '');
        badge.setAttribute('aria-expanded', 'false');
        if (chevron) chevron.textContent = '▾';
      } else {
        panel.removeAttribute('hidden');
        badge.setAttribute('aria-expanded', 'true');
        if (chevron) chevron.textContent = '▴';
      }
    });
  }

  document.getElementById('dk-undo-scaffold-btn')?.addEventListener('click', () => {
    undoLastInsertedScaffold();
  });

  document.getElementById('dk-section-checklist')?.addEventListener('click', (event) => {
    const pill = event.target.closest('.dk-section-pill-btn');
    if (!pill) return;
    const secName = pill.getAttribute('data-section') || '';
    if (secName) {
      scrollEditorToSectionTarget(secName, { insertStarter: true });
    }
  });

  document.getElementById('dk-auto-insert-missing-btn')?.addEventListener('click', () => {
    autoInsertAllMissingInEditor();
  });

  (els.editorArea || document.getElementById('editorArea'))?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && DK_LAST_SCAFFOLD_SNAPSHOT.active) {
      e.preventDefault();
      undoLastInsertedScaffold();
    }
  });

  const closeExport = () => document.getElementById('exportReadinessModal')?.classList.add('hidden');
  document.getElementById('closeExportModalBtn')?.addEventListener('click', closeExport);
  document.getElementById('cancelExportBtn')?.addEventListener('click', closeExport);
  document.getElementById('confirmExportBtn')?.addEventListener('click', () => {
    closeExport();
    runExport();
  });
});

function autoInsertAllMissingInEditor() {
  const editor = els.editorArea || document.getElementById('editorArea');
  if (!editor) return;

  const activeFile = els.activeFileLabel?.textContent?.trim() || '01-overview.mdx';
  const preset = els.presetSelect?.value || 'all-purpose';
  let text = editor.value || '';
  const evalRes = evaluateEditorialScore(activeFile, text, preset);

  // 1. Ensure YAML frontmatter exists if missing
  if ((evalRes.missingFrontmatter || []).length > 0 && !/^---\s*\r?\n[\s\S]*?\r?\n---/.test(text)) {
    const baseId = normalizeGuideKeyForStarter(activeFile);
    const today = new Date().toISOString().slice(0, 10);
    const fm = `---\ntitle: "${baseId} — Documentation"\nguideId: "${baseId}"\nversion: "v2.5.0"\nlastUpdated: "${today}"\naudience: "Developers, Technical Teams"\npresets: ["${preset}"]\n---\n\n`;
    text = fm + text;
    editor.value = text;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // 2. Insert each missing required section sequentially (pushed to LIFO undo stack)
  const missingSections = (evalRes.sectionResults || []).filter((s) => !s.present).map((s) => s.name);
  for (const sec of missingSections) {
    scrollEditorToSectionTarget(sec, { insertStarter: true, guideSlug: activeFile, preset });
  }
}

function openExportReadinessModal() {
  const modal = document.getElementById('exportReadinessModal');
  if (!modal) return runExport();

  const fileSlug = els.activeFileLabel?.textContent || 'docs/01-overview.mdx';
  const rawMdx = els.editorArea?.value || '';
  const preset = els.presetSelect?.value || 'all-purpose';
  const res = evaluateEditorialScore(fileSlug, rawMdx, preset);

  const badge = document.getElementById('exportScoreBadge');
  const statusClass = res.total >= 90 ? 'dk-score-pass' : res.total >= 75 ? 'dk-score-warn' : 'dk-score-fail';
  const statusTag = res.total >= 90 ? 'PASS' : res.total >= 75 ? 'WARN' : 'FAIL';
  if (badge) {
    badge.classList.remove('dk-score-pass', 'dk-score-warn', 'dk-score-fail');
    badge.classList.add(statusClass);
  }
  document.getElementById('exportScoreLabel').textContent = `Score: ${res.total}/100 · ${statusTag}`;
  document.getElementById('exportPresetTag').textContent = `Preset: ${res.preset}`;
  document.getElementById('exportReadinessSub').textContent = `${fileSlug} · Pre-flight editorial & compliance check`;

  document.getElementById('exp-m-style').textContent = `${res.styleScore}/35`;
  document.getElementById('exp-d-style').textContent =
    res.passiveCount + res.wordyCount === 0
      ? 'Active voice & concise phrasing'
      : `${res.passiveCount} passive, ${res.wordyCount} wordy phrase(s)`;

  document.getElementById('exp-m-readability').textContent = `${res.readabilityScore}/30`;
  document.getElementById('exp-d-readability').textContent =
    `FK Grade ${res.fkGrade} · ${res.avgSentenceLen} words/sentence`;

  document.getElementById('exp-m-sections').textContent = `${res.sectionScore}/25`;
  const missing = res.sectionResults.filter((s) => !s.present).map((s) => s.name);
  document.getElementById('exp-d-sections').textContent =
    missing.length === 0 ? 'All required headings present' : `${missing.length} missing: ${missing.join(', ')}`;

  document.getElementById('exp-m-meta').textContent = `${res.metaScore}/10`;
  document.getElementById('exp-d-meta').textContent =
    res.missingFrontmatter.length === 0 && res.placeholderCount === 0
      ? 'Frontmatter & tokens clean'
      : `${res.missingFrontmatter.length ? 'Missing: ' + res.missingFrontmatter.join(', ') : 'Frontmatter OK'} · ${res.placeholderCount} token(s)`;

  const warnEl = document.getElementById('exportReadinessWarning');
  const warnings = [];
  if (missing.length > 0) warnings.push(`Missing ${missing.length} required section(s): ${missing.join(', ')}.`);
  if (res.placeholderCount > 0) warnings.push(`Detected ${res.placeholderCount} leftover placeholder token(s) (TODO/FIXME/TBD/{{...}}).`);
  if (res.total < 90) warnings.push(`Score (${res.total}/100) is below the 90/100 main-branch release bar.`);
  if (warnings.length > 0) {
    warnEl.textContent = warnings.join(' ');
    warnEl.classList.remove('hidden');
  } else {
    warnEl.textContent = '';
    warnEl.classList.add('hidden');
  }

  document.getElementById('exportMissingTitle').textContent =
    missing.length > 0 ? `Missing Sections (${missing.length}):` : 'Required Sections (All Present):';
  document.getElementById('exportMissingSections').innerHTML = res.sectionResults
    .map((s) => `<li class="${s.present ? 'is-ok' : 'is-missing'}">${s.present ? '✓' : '✕'} ${s.name}</li>`)
    .join('');

  renderExportModalReadiness({ [fileSlug]: rawMdx }, preset);
  modal.classList.remove('hidden');
}

let dkLastBundleFiles = {};

function closeExportModalIfOpen() {
  const modal =
    document.getElementById('exportReadinessModal') ||
    document.getElementById('exportModal') ||
    document.getElementById('dk-export-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('is-open', 'open', 'active');
  document.body.classList.remove('modal-open');
}

function openGuideInStudioEditor(fileName, content) {
  if (els.activeFileLabel) {
    els.activeFileLabel.textContent = fileName;
  }
  const editor = els.editorArea || document.getElementById('editorArea');
  if (editor && typeof content === 'string') {
    editor.value = content;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (typeof openFile === 'function' && fileName) {
    openFile(fileName);
  }
}

const DK_GUIDE_STARTER_SCAFFOLDS = {
  '01-overview': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-01-OVERVIEW |\n| Version | 1.0.0 |\n| Status | Draft |\n',
    'raci':
      '## Stakeholder RACI Matrix\n\n| Workstream | Responsible | Accountable | Consulted | Informed |\n| :--- | :--- | :--- | :--- | :--- |\n| Architecture & Scope | Tech Lead | Product Lead | Engineering, QA | Stakeholders |\n',
    'architecture overview':
      '## Architecture Overview\n\nDocKernel routes source inputs through deterministic validation, scoring, and multi-target export stages.\n',
    'glossary':
      '## Glossary\n\n- **Guide Catalog:** Canonical specification of required sections, audiences, and domain presets.\n',
    'system requirements':
      '## System Requirements\n\n- **Runtime:** Node.js LTS and modern Chromium/Firefox/Safari browsers.\n- **Quality Gate:** Editorial score >= 90 before release promotion.\n',
  },
  '02-api-reference': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-02-API-REF |\n| Version | 1.0.0 |\n| Status | Draft |\n',
    'authentication':
      '## Authentication\n\nAuthenticate requests using bearer tokens or scoped API keys passed in the `Authorization` header.\n',
    'endpoint':
      '## Endpoint Inventory\n\n| Method | Path | Summary |\n| :--- | :--- | :--- |\n| GET | `/v1/status` | Return service health and version metadata |\n',
    'error code':
      '## Error Catalog\n\n| Code | HTTP Status | Resolution |\n| :--- | :---: | :--- |\n| `INVALID_PAYLOAD` | 400 | Validate required fields and retry with corrected parameters |\n',
    'rate limit':
      '## Rate Limits\n\nEnforce per-tenant burst and sustained request quotas with `Retry-After` guidance on HTTP `429` responses.\n',
  },
  '03-operations-guide': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-03-OPS |\n| Version | 1.0.0 |\n| Status | Draft |\n',
    'standard operating':
      '## Standard Operating Procedures\n\n1. Verify health metrics and queue depth before starting maintenance.\n2. Execute the documented change step and confirm post-change checks.\n',
    'backup':
      '## Backup & Recovery\n\nRun automated snapshots on a defined schedule and verify restore drills against recovery point and recovery time targets.\n',
    'monitoring':
      '## Monitoring & Alerting\n\nTrack error rates, latency percentiles, and saturation metrics with actionable alert thresholds.\n',
    'on-call':
      '## On-Call Runbook & Escalation\n\nPage the primary on-call engineer for P1 outages and escalate after 15 minutes if unacknowledged.\n',
  },
  '04-installation-guide': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-04-INSTALL |\n| Version | 1.0.0 |\n| Status | Draft |\n',
  },
  '05-troubleshooting': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-05-TROUBLESHOOT |\n| Version | 1.0.0 |\n| Status | Draft |\n',
  },
  '06-privacy-data-policy': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-06-PRIVACY |\n| Version | 1.0.0 |\n| Status | Draft |\n',
    'compliance':
      '## 5. Regional Compliance & Regulatory Alignment\n\nAlign data handling, consent, and retention controls with applicable regional frameworks (such as GDPR, DPDP, and CCPA/SOC 2).\n',
  },
  '07-security-auth-compliance': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-07-SECURITY |\n| Version | 1.0.0 |\n| Status | Draft |\n',
  },
  '08-product-user-guide': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-08-USER-GUIDE |\n| Version | 1.0.0 |\n| Status | Draft |\n',
  },
  '09-quickstart-sdk-examples': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-09-QUICKSTART |\n| Version | 1.0.0 |\n| Status | Draft |\n',
  },
  '10-changelog-migration': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-10-CHANGELOG |\n| Version | 1.0.0 |\n| Status | Draft |\n',
  },
  '11-editorial-style-guide': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-11-STYLE-GUIDE |\n| Version | 1.0.0 |\n| Status | Draft |\n',
    'voice':
      '## Voice, Tone & Grammar\n\nWrite in clear, active voice with concise sentences and consistent terminology across every guide.\n',
    'terminology':
      '## Terminology & Approved Glossary\n\nUse canonical product and domain terms defined in the project glossary and avoid ambiguous synonyms.\n',
    'capitalization':
      '## Capitalization & Mechanics\n\nUse sentence-style capitalization for headings and preserve exact casing for CLI flags and API identifiers.\n',
    'accessibility':
      '## Visual, Diagram & Accessibility Standards\n\nProvide descriptive alt text for diagrams and maintain clear heading hierarchy.\n',
  },
  '13-hardware-safety-sop': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-13-SAFETY-SOP |\n| Version | v2.5.0 |\n| Status | Active |\n',
    'safety hazard':
      '## Safety Hazard Definitions\n\nClassify electrical, thermal, and mechanical hazards clearly using **DANGER**, **WARNING**, and **CAUTION** tiers.\n\n| Tier | Trigger Condition | Required Action |\n| :--- | :--- | :--- |\n| **DANGER** | Live high-voltage DC bus | De-energize and lock out power before access |\n| **WARNING** | Hot heatsink (> 40 C) | Allow enclosure to cool before servicing |\n',
    'ppe':
      '## Required PPE & Lockout/Tagout (LOTO)\n\nDe-energize power sources, apply lockout/tagout devices, verify zero-energy state, and wear ESD wrist straps and safety glasses before servicing.\n',
    'calibration':
      '## Field Calibration & Verification\n\n1. Connect the reference meter to the sensor test header.\n2. Run `dockernel verify` to log bench readings.\n3. Confirm zero drift outside tolerance before deployment.\n',
    'firmware recovery':
      '## Firmware Recovery & Fail-Safe Rollback\n\n1. Verify SHA-256 checksums before flashing updates.\n2. Hold the recovery pin for 5 seconds to restore the golden factory image if boot fails.\n',
  },
  '12-architecture-rfc': {
    'document control':
      '## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document ID | DOC-12-RFC |\n| Version | 1.0.0 |\n| Status | Draft |\n',
    'context':
      '## Context\n\nDescribe the current system behavior, problem statement, and constraints motivating this architecture change.\n',
    'decision':
      '## Proposed Decision\n\nState the selected technical approach, component boundaries, and operational trade-offs clearly.\n',
    'requirements':
      '## Functional & Non-Functional Requirements\n\nSpecify functional outcomes, latency targets, and security/compliance invariants.\n',
    'alternatives':
      '## Alternatives & Trade-Offs\n\nCompare evaluated options against performance, maintainability, security, and operational complexity.\n',
    'rollback':
      '## Rollout, Testing & Rollback Plan\n\nDefine staged rollout gates, verification tests, and exact rollback steps if regressions occur.\n',
  },
};

function normalizeGuideKeyForStarter(guideSlugOrName = '') {
  const base = String(guideSlugOrName || '')
    .split('/')
    .pop()
    .replace(/\.(md|mdx)$/i, '')
    .trim()
    .toLowerCase();
  if (base === '11-hardware-safety-sop') return '13-hardware-safety-sop';
  return base || '01-overview';
}

function getPresetStarterNote(sectionName = '', activePreset = 'all-purpose') {
  const preset = String(activePreset || 'all-purpose').trim().toLowerCase();
  const label = String(sectionName || 'this section').trim();

  if (preset === 'fintech') {
    return `Include ledger integrity, audit trail, idempotency, and regulatory controls for **${preset}** in ${label}.\n`;
  }
  if (preset === 'healthtech') {
    return `Include PHI/PII safeguards, access auditability, and clinical/operational verification for **${preset}** in ${label}.\n`;
  }
  if (preset === 'manufacturing-iot' || preset === 'regulated-sop') {
    return `Include device/equipment safety checks, traceable sign-off steps, and **${preset}** compliance criteria in ${label}.\n`;
  }
  if (preset === 'saas-api') {
    return `Include API contracts, auth/rate-limit behavior, and **${preset}** integration notes in ${label}.\n`;
  }
  if (preset === 'ecommerce') {
    return `Include checkout, inventory sync, webhook reliability, and **${preset}** operational notes in ${label}.\n`;
  }
  if (preset === 'enterprise-it') {
    return `Include identity, RBAC, change control, and **${preset}** rollout standards in ${label}.\n`;
  }
  return `Document the required details, procedures, and verification checks for ${label}.\n`;
}

function buildMissingSectionStarterBlock(sectionName = '', guideSlugOrName = '', activePreset = 'all-purpose') {
  const cleanTitle = String(sectionName || '').trim() || 'Additional Details';
  const headingTitle = /^#{1,6}\s+/.test(cleanTitle) ? cleanTitle : `## ${cleanTitle}`;
  const guideKey = normalizeGuideKeyForStarter(guideSlugOrName);
  const normalizedSection = cleanTitle.replace(/^#+\s*/, '').trim().toLowerCase();

  const guideMap = DK_GUIDE_STARTER_SCAFFOLDS[guideKey] || {};
  const matchedKey = Object.keys(guideMap).find(
    (k) => normalizedSection === k || normalizedSection.includes(k) || k.includes(normalizedSection)
  );

  let baseBlock = matchedKey
    ? guideMap[matchedKey]
    : `${headingTitle}\n\nDocument the key requirements, procedures, and verification checks for ${cleanTitle.replace(/^#+\s*/, '')} here.\n`;

  const presetLine = getPresetStarterNote(cleanTitle, activePreset);
  if (!baseBlock.toLowerCase().includes(String(activePreset || '').toLowerCase())) {
    baseBlock = `${baseBlock.trimEnd()}\n\n${presetLine}`;
  }

  return `${baseBlock.trimEnd()}\n`;
}

const DK_SCAFFOLD_UNDO_MAX = 10;
const DK_SCAFFOLD_UNDO_STACK = [];

let DK_LAST_SCAFFOLD_SNAPSHOT = {
  active: false,
  fileName: '',
  previousValue: '',
  insertedStart: 0,
  insertedEnd: 0,
  selectionStart: 0,
  selectionEnd: 0,
  scrollTop: 0,
  sectionName: '',
};

function syncSnapshotAlias() {
  const top = DK_SCAFFOLD_UNDO_STACK[DK_SCAFFOLD_UNDO_STACK.length - 1];
  if (!top) {
    DK_LAST_SCAFFOLD_SNAPSHOT = {
      active: false,
      fileName: '',
      previousValue: '',
      insertedStart: 0,
      insertedEnd: 0,
      selectionStart: 0,
      selectionEnd: 0,
      scrollTop: 0,
      sectionName: '',
    };
    return;
  }

  DK_LAST_SCAFFOLD_SNAPSHOT = {
    active: true,
    ...top,
  };
}

function pushScaffoldUndoSnapshot(snapshot) {
  DK_SCAFFOLD_UNDO_STACK.push({
    fileName: snapshot.fileName || '',
    previousValue: snapshot.previousValue || '',
    insertedStart: snapshot.insertedStart || 0,
    insertedEnd: snapshot.insertedEnd || 0,
    selectionStart: snapshot.selectionStart || 0,
    selectionEnd: snapshot.selectionEnd || 0,
    scrollTop: snapshot.scrollTop || 0,
    sectionName: snapshot.sectionName || '',
  });

  while (DK_SCAFFOLD_UNDO_STACK.length > DK_SCAFFOLD_UNDO_MAX) {
    DK_SCAFFOLD_UNDO_STACK.shift();
  }

  syncSnapshotAlias();
}

function syncUndoScaffoldButton(labelText = '') {
  const btn = document.getElementById('dk-undo-scaffold-btn');
  if (!btn) return;

  const stackLen = DK_SCAFFOLD_UNDO_STACK.length;
  if (stackLen === 0) {
    btn.setAttribute('hidden', '');
    btn.textContent = 'Undo last scaffold';
    btn.removeAttribute('title');
    return;
  }

  const top = DK_SCAFFOLD_UNDO_STACK[stackLen - 1];
  const sectionLabel = labelText || top.sectionName;
  const countSuffix = stackLen > 1 ? ` (${stackLen})` : '';

  btn.textContent = sectionLabel
    ? `Undo "${sectionLabel}" scaffold${countSuffix}`
    : `Undo last scaffold${countSuffix}`;
  btn.title =
    stackLen > 1
      ? `${stackLen} scaffold insertions in undo stack (oldest beyond ${DK_SCAFFOLD_UNDO_MAX} evicted)`
      : 'Undo last inserted section scaffold';
  btn.removeAttribute('hidden');
}

function clearLastScaffoldSnapshot() {
  DK_SCAFFOLD_UNDO_STACK.length = 0;
  syncSnapshotAlias();
  syncUndoScaffoldButton();
}

function undoLastInsertedScaffold() {
  const editor = els.editorArea || document.getElementById('editorArea');
  if (!editor || DK_SCAFFOLD_UNDO_STACK.length === 0) return false;

  const snap = DK_SCAFFOLD_UNDO_STACK.pop();
  syncSnapshotAlias();

  const currentVal = editor.value || '';
  const insertedLen = Math.max(0, snap.insertedEnd - snap.insertedStart);
  const insertedSlice = currentVal.slice(snap.insertedStart, snap.insertedEnd);

  if (
    insertedLen > 0 &&
    snap.insertedStart >= 0 &&
    snap.insertedEnd <= currentVal.length &&
    currentVal.length === snap.previousValue.length + insertedLen &&
    insertedSlice.length === insertedLen
  ) {
    editor.value = currentVal.slice(0, snap.insertedStart) + currentVal.slice(snap.insertedEnd);
  } else {
    editor.value = snap.previousValue;
  }

  editor.dispatchEvent(new Event('input', { bubbles: true }));
  editor.dispatchEvent(new Event('change', { bubbles: true }));

  const restorePos = Math.min(editor.value.length, snap.selectionStart);
  editor.focus({ preventScroll: true });
  if (typeof editor.setSelectionRange === 'function') {
    editor.setSelectionRange(restorePos, restorePos);
  }
  editor.scrollTop = snap.scrollTop;

  syncUndoScaffoldButton();

  if (typeof updateLiveEditorialScorecard === 'function') {
    const activeFile = els.activeFileLabel?.textContent?.trim() || snap.fileName;
    updateLiveEditorialScorecard(activeFile, editor.value);
  }

  return true;
}

function scrollEditorToSectionTarget(missingSectionName = '', options = {}) {
  const editor = els.editorArea || document.getElementById('editorArea');
  if (!editor) return;

  const { insertStarter = true } = options;
  let text = editor.value || '';
  const normalizedTarget = String(missingSectionName || '').trim().toLowerCase();

  let targetIndex = -1;
  let matchedHeading = false;
  if (normalizedTarget) {
    const lines = text.split('\n');
    let offset = 0;
    for (const line of lines) {
      if (/^#{1,4}\s+/.test(line) && line.toLowerCase().includes(normalizedTarget)) {
        targetIndex = offset;
        matchedHeading = true;
        break;
      }
      offset += line.length + 1;
    }
  }

  if (targetIndex === -1) {
    const relNavMatch = text.match(/^##\s+Related Navigation\b/im);
    targetIndex = relNavMatch && typeof relNavMatch.index === 'number' ? relNavMatch.index : text.length;
  }

  let insertedLength = 0;
  if (insertStarter && normalizedTarget && !matchedHeading) {
    const preInsertValue = text;
    const preSelectionStart = typeof editor.selectionStart === 'number' ? editor.selectionStart : targetIndex;
    const preSelectionEnd = typeof editor.selectionEnd === 'number' ? editor.selectionEnd : targetIndex;
    const preScrollTop = editor.scrollTop || 0;
    const activeFile = els.activeFileLabel?.textContent?.trim() || '';

    const activeGuideSlug =
      options.guideSlug ||
      activeFile ||
      '01-overview';
    const activePreset =
      options.preset ||
      els.presetSelect?.value ||
      'all-purpose';
    const starterBlock = buildMissingSectionStarterBlock(
      missingSectionName,
      activeGuideSlug,
      activePreset
    );
    const before = text.slice(0, targetIndex);
    const after = text.slice(targetIndex);

    const needsLeadingBlank = before.length > 0 && !before.endsWith('\n\n');
    const prefix = before.endsWith('\n') ? (needsLeadingBlank ? '\n' : '') : '\n\n';
    const suffix = after.length > 0 && !after.startsWith('\n\n') ? (after.startsWith('\n') ? '\n' : '\n\n') : '';
    const payload = `${prefix}${starterBlock}${suffix}`;

    text = `${before}${payload}${after}`;
    editor.value = text;
    insertedLength = payload.length;

    pushScaffoldUndoSnapshot({
      fileName: activeFile,
      previousValue: preInsertValue,
      insertedStart: targetIndex,
      insertedEnd: targetIndex + payload.length,
      selectionStart: preSelectionStart,
      selectionEnd: preSelectionEnd,
      scrollTop: preScrollTop,
      sectionName: String(missingSectionName || '').trim(),
    });

    syncUndoScaffoldButton(DK_LAST_SCAFFOLD_SNAPSHOT.sectionName);

    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const cursorPos = Math.min(text.length, targetIndex + insertedLength);
  editor.focus({ preventScroll: true });
  if (typeof editor.setSelectionRange === 'function') {
    editor.setSelectionRange(cursorPos, cursorPos);
  }

  const linesBeforeCursor = text.slice(0, cursorPos).split('\n').length;
  const totalLines = Math.max(1, text.split('\n').length);
  const maxScroll = Math.max(0, editor.scrollHeight - editor.clientHeight);
  editor.scrollTop = Math.round(maxScroll * (linesBeforeCursor / totalLines));

  const preview = els.previewPane || document.getElementById('previewPane');
  if (preview && normalizedTarget) {
    const headingEl = [...preview.querySelectorAll('h1, h2, h3, h4')].find((el) =>
      (el.textContent || '').toLowerCase().includes(normalizedTarget)
    );
    if (headingEl) {
      headingEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
}

function jumpToGuideMissingSection(fileName, missingSections = [], bundleFiles = {}, options = {}) {
  const fileContent =
    bundleFiles && Object.prototype.hasOwnProperty.call(bundleFiles, fileName)
      ? bundleFiles[fileName]
      : undefined;

  closeExportModalIfOpen();
  openGuideInStudioEditor(fileName, fileContent);

  const firstMissing = Array.isArray(missingSections) && missingSections.length > 0 ? missingSections[0] : '';
  requestAnimationFrame(() => {
    scrollEditorToSectionTarget(firstMissing, options);
  });
}

function renderExportModalReadiness(bundleFiles, activePreset = 'all-purpose') {
  dkLastBundleFiles = bundleFiles || {};
  const container = document.getElementById('dk-export-readiness');
  const summaryEl = document.getElementById('dk-export-score-summary');
  const countEl = document.getElementById('dk-export-guide-count');
  const noteEl = document.getElementById('dk-export-readiness-note');
  const missingListEl = document.getElementById('dk-export-missing-list');
  if (!container || !summaryEl || !countEl || !noteEl || !missingListEl) return;

  const entries = Object.entries(dkLastBundleFiles).filter(([name]) => /\.(md|mdx)$/i.test(name));
  if (entries.length === 0) {
    const activeSlug = els.activeFileLabel?.textContent?.trim() || '01-overview.mdx';
    const activeRaw = els.editorArea?.value || '';
    entries.push([activeSlug, activeRaw]);
  }

  const results = entries.map(([fileName, content]) => {
    const evalRes = evaluateEditorialScore(fileName, content, activePreset);
    const missing = (evalRes.sectionResults || [])
      .filter((s) => !s.present)
      .map((s) => s.name);
    return {
      fileName,
      total: evalRes.total,
      missing,
      placeholderCount: evalRes.placeholderCount || 0,
    };
  });

  const minScore = Math.min(...results.map((r) => r.total));
  const avgScore = Math.round(results.reduce((sum, r) => sum + r.total, 0) / results.length);
  const displayScore = results.length === 1 ? results[0].total : avgScore;

  const statusClass =
    minScore >= 90 ? 'dk-score-pass' : minScore >= 75 ? 'dk-score-warn' : 'dk-score-fail';
  const statusTag = minScore >= 90 ? 'PASS' : minScore >= 75 ? 'WARN' : 'FAIL';

  container.classList.remove('dk-score-pass', 'dk-score-warn', 'dk-score-fail');
  container.classList.add(statusClass);

  summaryEl.textContent =
    results.length === 1
      ? `Editorial Readiness: ${displayScore}/100 · ${statusTag}`
      : `Bundle Readiness: ${avgScore}/100 avg (min ${minScore}/100) · ${statusTag}`;
  countEl.textContent = `${results.length} ${results.length === 1 ? 'guide' : 'guides'}`;

  const issues = results.filter((r) => r.missing.length > 0 || r.placeholderCount > 0 || r.total < 90);
  if (issues.length === 0) {
    noteEl.textContent = 'All required sections, frontmatter metadata, and active-voice checks pass.';
    missingListEl.setAttribute('hidden', '');
    missingListEl.innerHTML = '';
    return;
  }

  const totalMissingSections = results.reduce((sum, r) => sum + r.missing.length, 0);
  noteEl.textContent =
    totalMissingSections > 0
      ? `Click a flagged guide below to close this modal, open the guide, and jump to where ${totalMissingSections} missing required section(s) belong.`
      : `Click a flagged guide below to close this modal and inspect its ${issues.length} readability or style issue(s).`;

  missingListEl.removeAttribute('hidden');
  missingListEl.innerHTML = issues
    .map((item) => {
      const parts = [];
      if (item.missing.length > 0) parts.push(`Missing: ${item.missing.join(', ')}`);
      if (item.placeholderCount > 0) parts.push(`${item.placeholderCount} placeholder token(s)`);
      if (parts.length === 0) parts.push(`Score ${item.total}/100`);

      const encodedMissing = encodeURIComponent(JSON.stringify(item.missing));
      return `<li>
        <button
          type="button"
          class="dk-export-jump-btn"
          data-file="${item.fileName.replace(/"/g, '&quot;')}"
          data-missing="${encodedMissing}"
        >
          <strong>${item.fileName}</strong> (${item.total}/100) — ${parts.join(' · ')}
        </button>
      </li>`;
    })
    .join('');

  if (!missingListEl.dataset.jumpBound) {
    missingListEl.dataset.jumpBound = 'true';
    missingListEl.addEventListener('click', (event) => {
      const btn = event.target.closest('.dk-export-jump-btn');
      if (!btn) return;
      const targetFile = btn.getAttribute('data-file') || '';
      let parsedMissing = [];
      try {
        parsedMissing = JSON.parse(decodeURIComponent(btn.getAttribute('data-missing') || '[]'));
      } catch {
        parsedMissing = [];
      }
      jumpToGuideMissingSection(targetFile, parsedMissing, dkLastBundleFiles);
    });
  }
}

// Avana Nanban Admin — Enquiries Inbox, Threaded Replies & Follow-Up Scheduler
(function initAdminEnquiriesUi() {
  const modal = document.getElementById('adminEnquiriesModal');
  const listEl = document.getElementById('adminEnquiriesList');
  const detailEl = document.getElementById('adminEnquiryDetail');
  const summaryEl = document.getElementById('adminEnquiriesSummary');
  let activeStatusFilter = '';
  let cachedEnquiries = [];
  let selectedEnqId = '';

  const escHtml = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  function renderDetail(enq) {
    if (!detailEl) return;
    if (!enq) {
      detailEl.innerHTML = '<div style="color:var(--muted);font-size:12px;">Select an enquiry to view its thread, send a reply, or schedule a follow-up.</div>';
      return;
    }
    const repliesHtml = (enq.replies || []).length
      ? enq.replies.map((r) => `
          <div style="padding:8px;border-radius:8px;border:1px solid var(--border);background:var(--panel);font-size:12px;">
            <div style="display:flex;justify-content:space-between;color:var(--muted);font-size:11px;margin-bottom:4px;">
              <strong>${escHtml(r.author)} (${escHtml(r.channel)})</strong>
              <span>${escHtml(r.deliveryStatus || 'queued_local')} &bull; ${escHtml((r.sentAt || '').slice(0, 16).replace('T', ' '))}</span>
            </div>
            <div>${escHtml(r.body)}</div>
          </div>
        `).join('')
      : '<div style="color:var(--muted);font-size:11px;">No replies sent yet.</div>';

    const followUpsHtml = (enq.followUps || []).length
      ? enq.followUps.map((f) => `
          <label style="display:flex;align-items:center;gap:8px;font-size:12px;padding:6px 8px;border-radius:6px;border:1px solid var(--border);background:var(--panel);">
            <input type="checkbox" class="enq-fu-toggle" data-fu-id="${escHtml(f.id)}" ${f.completed ? 'checked' : ''} />
            <span style="${f.completed ? 'text-decoration:line-through;opacity:0.65;' : ''}"><strong>${escHtml(f.dueAt)}</strong> &mdash; ${escHtml(f.note)}</span>
          </label>
        `).join('')
      : '<div style="color:var(--muted);font-size:11px;">No follow-ups scheduled.</div>';

    detailEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
        <div>
          <strong style="font-size:14px;">${escHtml(enq.subject)}</strong>
          <div style="font-size:11px;color:var(--muted);">${escHtml(enq.sender?.name)} &lt;${escHtml(enq.sender?.email)}&gt; ${enq.sender?.organization ? '· ' + escHtml(enq.sender.organization) : ''}</div>
        </div>
        <span class="pill">${escHtml(enq.productType)} &bull; ${escHtml(enq.status)}</span>
      </div>
      <div style="padding:10px;border-radius:8px;border:1px solid var(--border);background:var(--panel);font-size:12px;white-space:pre-wrap;">${escHtml(enq.message)}</div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        <strong style="font-size:12px;">Thread Replies</strong>
        ${repliesHtml}
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;padding-top:6px;border-top:1px solid var(--border);">
        <strong style="font-size:12px;">Send Reply</strong>
        <textarea id="enqReplyBody" rows="2" placeholder="Write reply to client..." style="width:100%;"></textarea>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <select id="enqReplyChannel" style="font-size:12px;">
            <option value="portal_reply">Portal Reply</option>
            <option value="email">Outbound Email / Webhook</option>
            <option value="internal_note">Internal Note</option>
          </select>
          <select id="enqReplyStatus" style="font-size:12px;">
            <option value="awaiting_reply">Status: Awaiting Reply</option>
            <option value="in_progress">Status: In Progress</option>
            <option value="resolved">Status: Resolved</option>
          </select>
          <button type="button" id="btnSendEnqReply" class="btn btn-sm btn-primary">Send Reply</button>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;padding-top:6px;border-top:1px solid var(--border);">
        <strong style="font-size:12px;">Follow-Up Schedule</strong>
        ${followUpsHtml}
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <input id="enqFollowUpDate" type="date" value="${new Date().toISOString().slice(0, 10)}" style="font-size:12px;" />
          <input id="enqFollowUpNote" type="text" placeholder="Follow-up action note..." style="flex:1;min-width:140px;font-size:12px;" />
          <button type="button" id="btnAddEnqFollowUp" class="btn btn-sm">Schedule Follow-Up</button>
        </div>
      </div>
    `;

    document.getElementById('btnSendEnqReply')?.addEventListener('click', async () => {
      const bodyTxt = (document.getElementById('enqReplyBody')?.value || '').trim();
      if (!bodyTxt) return;
      const channel = document.getElementById('enqReplyChannel')?.value || 'portal_reply';
      const status = document.getElementById('enqReplyStatus')?.value || 'awaiting_reply';
      const res = await api(`/api/enquiries/${encodeURIComponent(enq.id)}/reply`, {
        method: 'POST',
        body: JSON.stringify({ body: bodyTxt, channel, status, wsSlug: enq.wsSlug }),
      });
      if (res?.enquiry) {
        showToast(`Reply sent on ${enq.id}`);
        await loadAdminEnquiries();
      }
    });

    document.getElementById('btnAddEnqFollowUp')?.addEventListener('click', async () => {
      const dueAt = document.getElementById('enqFollowUpDate')?.value || new Date().toISOString().slice(0, 10);
      const note = (document.getElementById('enqFollowUpNote')?.value || '').trim() || 'Follow up with client';
      const res = await api(`/api/enquiries/${encodeURIComponent(enq.id)}/followup`, {
        method: 'POST',
        body: JSON.stringify({ dueAt, note, wsSlug: enq.wsSlug }),
      });
      if (res?.enquiry) {
        showToast(`Follow-up scheduled for ${dueAt}`);
        await loadAdminEnquiries();
      }
    });

    detailEl.querySelectorAll('.enq-fu-toggle').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const fuId = cb.getAttribute('data-fu-id');
        await api(`/api/enquiries/${encodeURIComponent(enq.id)}/followup`, {
          method: 'POST',
          body: JSON.stringify({ followUpId: fuId, completed: cb.checked, wsSlug: enq.wsSlug }),
        });
        await loadAdminEnquiries();
      });
    });
  }

  async function loadAdminEnquiries() {
    const q = encodeURIComponent((document.getElementById('enqSearchInput')?.value || '').trim());
    const status = encodeURIComponent(activeStatusFilter);
    const res = await api(`/api/enquiries?status=${status}&q=${q}`);
    cachedEnquiries = res.enquiries || [];
    const badge = document.getElementById('dk-admin-unread-badge');
    if (badge && res.summary) {
      const uc = res.summary.unreadCount ?? 0;
      badge.textContent = String(uc);
      badge.classList.toggle('hidden', uc === 0);
    }
    if (summaryEl && res.summary) {
      summaryEl.textContent = `${res.summary.total} total \u2022 ${res.summary.unreadCount ?? 0} unread \u2022 ${res.summary.new} new \u2022 ${res.summary.followUpDue} follow-up due \u2022 ${res.summary.resolved} resolved`;
    }
    if (listEl) {
      listEl.innerHTML = cachedEnquiries.length
        ? cachedEnquiries.map((e) => `
            <button type="button" class="btn btn-sm enq-item-btn" data-enq-id="${escHtml(e.id)}" style="text-align:left;justify-content:flex-start;flex-direction:column;align-items:flex-start;gap:3px;padding:8px;${e.id === selectedEnqId ? 'border-color:var(--accent,#6366f1);' : ''}">
              <div style="display:flex;width:100%;justify-content:space-between;font-size:11px;color:var(--muted);">
                <span>${escHtml(e.id)}</span>
                <span>${escHtml(e.status)}</span>
              </div>
              <strong style="font-size:12px;">${escHtml(e.subject)}</strong>
              <span style="font-size:11px;color:var(--muted);">${escHtml(e.sender?.name)} &bull; ${escHtml(e.productType)}</span>
            </button>
          `).join('')
        : '<div style="color:var(--muted);font-size:12px;padding:8px;">No enquiries match the current filter.</div>';

      listEl.querySelectorAll('.enq-item-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          selectedEnqId = btn.getAttribute('data-enq-id') || '';
          const found = cachedEnquiries.find((x) => x.id === selectedEnqId);
          if (found && found.unread !== false) {
            await api(`/api/enquiries/${encodeURIComponent(found.id)}`, {
              method: 'PATCH',
              body: JSON.stringify({ unread: false, wsSlug: found.wsSlug }),
            }).catch(() => {});
            found.unread = false;
            await loadAdminEnquiries();
            return;
          }
          renderDetail(found || null);
        });
      });
    }
    const active = cachedEnquiries.find((x) => x.id === selectedEnqId) || cachedEnquiries[0] || null;
    if (active) {
      selectedEnqId = active.id;
      renderDetail(active);
    } else {
      renderDetail(null);
    }
  }

  document.getElementById('studioEnquiriesBtn')?.addEventListener('click', async () => {
    modal?.classList.remove('hidden');
    await loadAdminEnquiries();
  });
  document.getElementById('closeAdminEnquiriesBtn')?.addEventListener('click', () => modal?.classList.add('hidden'));
  document.querySelectorAll('.enq-filter-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      activeStatusFilter = btn.getAttribute('data-enq-status') || '';
      document.querySelectorAll('.enq-filter-btn').forEach((b) => {
        const act = b === btn;
        b.classList.toggle('btn-primary', act);
        b.classList.toggle('active', act);
      });
      await loadAdminEnquiries();
    });
  });
  document.getElementById('enqSearchInput')?.addEventListener('input', () => {
    loadAdminEnquiries().catch(() => {});
  });
  api('/api/enquiries').then((res) => {
    const badge = document.getElementById('dk-admin-unread-badge');
    const uc = res?.summary?.unreadCount ?? 0;
    if (badge) {
      badge.textContent = String(uc);
      badge.classList.toggle('hidden', uc === 0);
    }
  }).catch(() => {});
})();

// Interactive HTML Product Guide Card & 4K Sync inside /studio
(function initStudioGuideCard() {
  function syncStudioGuideLink(wsSlug = getActiveClientWsSlug()) {
    const link = document.getElementById('dkOpenHtmlGuideLink');
    const urlPath = `/guides/${encodeURIComponent(wsSlug || 'default')}`;
    if (link) {
      link.href = urlPath;
      link.textContent = `Open ${urlPath} \u2192`;
    }
  }

  document.getElementById('dkCopyHtmlGuideBtn')?.addEventListener('click', async () => {
    const wsSlug = getActiveClientWsSlug();
    const fullUrl = `${window.location.origin}/guides/${encodeURIComponent(wsSlug || 'default')}`;
    try { await navigator.clipboard.writeText(fullUrl); } catch {}
    showToast(`Copied guide link: ${fullUrl}`);
  });

  document.getElementById('dkSyncHtmlGuideBtn')?.addEventListener('click', async () => {
    const wsSlug = getActiveClientWsSlug();
    const pt = activeClientProfile?.productType || 'software';
    const plat = activeClientProfile?.primaryPlatform || 'web-api';
    const preset = document.getElementById('presetSelect')?.value || activeClientProfile?.preset || 'saas-api';
    try {
      const res = await api('/api/workspace/product-guide/sync', {
        method: 'POST',
        body: JSON.stringify({ wsSlug, productType: pt, primaryPlatform: plat, preset }),
      });
      if (res?.guide) {
        syncStudioGuideLink(wsSlug);
        showToast(`Synced 4K Product Guide (${res.guide.guideUrl})`);
      }
    } catch (e) {
      showToast(`Guide sync failed: ${e.message}`, 'error');
    }
  });

  syncStudioGuideLink();
})();
