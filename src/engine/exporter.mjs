import fs from 'node:fs/promises';
import path from 'node:path';
import { loadPlaywright } from './ui-crawler.mjs';
import { loadOrgPolicy } from './policy-engine.mjs';
import { exportDocxManual } from './docx-exporter.mjs';
import { listVideoGuides, generateSignedAttestation } from './video-guides.mjs';
import { buildOpenApi31Spec, buildJsonSchemaBundle, buildRetrievalChunksJsonl, buildFrameworkConfig } from './spec-exporter.mjs';
import { auditCrossGuideConsistency } from './cross-guide-consistency.mjs';

function renderMermaidToSvg(code) {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lines = code.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const isTd = /^flowchart\s+TD/i.test(lines[0] || '');
  const nodes = new Map();
  const edges = [];

  const parseNode = (raw) => {
    const m = raw.trim().match(/^([A-Za-z0-9_]+)(?:\[\("?([^"\]]+)"?\)\]|\["?([^"\]]+)"?\]|\{"?([^"\}]+)"?\}|\("?([^"\)]+)"?\))?$/);
    if (!m) return { id: raw.trim(), label: raw.trim() };
    const id = m[1];
    const label = m[2] || m[3] || m[4] || m[5] || id;
    return { id, label };
  };

  for (const line of lines.slice(1)) {
    const edgeMatch = line.match(/^(.+?)\s+(?:--\s*([^->]+?)\s*-->|-->)\s+(.+)$/);
    if (!edgeMatch) continue;
    const from = parseNode(edgeMatch[1]);
    const edgeLabel = (edgeMatch[2] || '').trim();
    const to = parseNode(edgeMatch[3]);
    if (!nodes.has(from.id)) nodes.set(from.id, from.label);
    if (!nodes.has(to.id)) nodes.set(to.id, to.label);
    edges.push({ from: from.id, to: to.id, label: edgeLabel });
  }

  const nodeList = [...nodes.entries()];
  if (!nodeList.length) return '';

  const boxW = 164;
  const boxH = 44;
  const gap = isTd ? 46 : 48;
  const pad = 20;
  const pos = new Map();

  nodeList.forEach(([id], idx) => {
    const x = isTd ? 180 : pad + idx * (boxW + gap);
    const y = isTd ? pad + idx * (boxH + gap) : 34;
    pos.set(id, { x, y });
  });

  const width = isTd ? 520 : Math.max(520, pad * 2 + nodeList.length * boxW + Math.max(0, nodeList.length - 1) * gap);
  const height = isTd ? Math.max(140, pad * 2 + nodeList.length * boxH + Math.max(0, nodeList.length - 1) * gap) : 114;

  const edgeSvg = edges
    .map((e) => {
      const a = pos.get(e.from);
      const b = pos.get(e.to);
      if (!a || !b) return '';
      const x1 = isTd ? a.x + boxW / 2 : a.x + boxW;
      const y1 = isTd ? a.y + boxH : a.y + boxH / 2;
      const x2 = isTd ? b.x + boxW / 2 : b.x;
      const y2 = isTd ? b.y : b.y + boxH / 2;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const lbl = e.label ? `<rect x="${mx - 18}" y="${my - 9}" width="36" height="16" rx="4" fill="#eef2ff" stroke="#c7d2fe"/><text x="${mx}" y="${my + 3}" text-anchor="middle" font-size="9" font-weight="600" fill="#3730a3">${esc(e.label)}</text>` : '';
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#6366f1" stroke-width="2" marker-end="url(#dk-arrow)"/>${lbl}`;
    })
    .join('');

  const nodeSvg = nodeList
    .map(([id, label]) => {
      const p = pos.get(id);
      const short = label.length > 26 ? label.slice(0, 24) + '...' : label;
      return `<rect x="${p.x}" y="${p.y}" width="${boxW}" height="${boxH}" rx="8" fill="#f8fafc" stroke="#4f46e5" stroke-width="1.5"/><text x="${p.x + boxW / 2}" y="${p.y + boxH / 2 + 4}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="600" fill="#0f172a">${esc(short)}</text>`;
    })
    .join('');

  return `<div class="diagram-svg" style="margin:10px 0;padding:10px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;overflow-x:auto;page-break-inside:avoid;">
    <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-height:260px;display:block;" xmlns="http://www.w3.org/2000/svg">
      <defs><marker id="dk-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#6366f1"/></marker></defs>
      ${edgeSvg}${nodeSvg}
    </svg>
  </div>`;
}

function renderStaticMarkdownToHtml(md) {
  const stripped = md.replace(/^---\s*\r?\n[\s\S]*?\r?\n---\s*\r?\n/, '');
  const lines = stripped.split(/\r?\n/);
  const out = [];
  let inCode = false;
  let codeLang = '';
  let codeLines = [];
  let inList = false;
  let tableRows = [];

  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fmt = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  const flushList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  const flushTable = () => {
    if (!tableRows.length) return;
    const parseCells = (r) => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    const header = parseCells(tableRows[0]);
    const isSep = tableRows[1] && /^[\s|:-]+$/.test(tableRows[1].replace(/\|/g, ''));
    const bodyRows = tableRows.slice(isSep ? 2 : 1);
    out.push('<table><thead><tr>' + header.map((h) => `<th>${fmt(h)}</th>`).join('') + '</tr></thead><tbody>');
    for (const row of bodyRows) {
      const cells = parseCells(row);
      out.push('<tr>' + cells.map((c) => `<td>${fmt(c)}</td>`).join('') + '</tr>');
    }
    out.push('</tbody></table>');
    tableRows = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      flushList();
      flushTable();
      if (!inCode) {
        inCode = true;
        codeLang = line.trim().slice(3).trim();
        codeLines = [];
      } else {
        if (codeLang.toLowerCase() === 'mermaid') {
          const svg = renderMermaidToSvg(codeLines.join('\n'));
          if (svg) {
            out.push(svg);
            inCode = false;
            codeLang = '';
            continue;
          }
        }
        const badge = codeLang ? `<div class="code-lang">${esc(codeLang.toUpperCase())}</div>` : '';
        out.push(`<div class="code-wrap">${badge}<pre><code>${esc(codeLines.join('\n'))}</code></pre></div>`);
        inCode = false;
        codeLang = '';
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }
    if (/^\s*<!--[\s\S]*?-->\s*$/.test(line)) continue;

    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      flushList();
      tableRows.push(line);
      continue;
    }
    flushTable();

    if (line.startsWith('### ')) {
      flushList();
      out.push(`<h3>${fmt(line.slice(4))}</h3>`);
    } else if (line.startsWith('## ')) {
      flushList();
      const subText = line.slice(3).trim();
      const subId = 'sec-' + subText.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      out.push(`<h2 id="${subId}">${fmt(subText)}</h2>`);
    } else if (line.startsWith('# ')) {
      flushList();
      out.push(`<h1>${fmt(line.slice(2))}</h1>`);
    } else if (line.startsWith('> ')) {
      flushList();
      const body = line.slice(2);
      const adm = body.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
      if (adm) {
        const kind = adm[1].toLowerCase();
        const rest = adm[2] ? fmt(adm[2]) : '';
        out.push(`<blockquote class="admonition adm-${kind}"><strong>${adm[1].toUpperCase()}:</strong> ${rest}</blockquote>`);
      } else {
        const cls = /VERIFIED/.test(line) ? ' class="verified"' : '';
        out.push(`<blockquote${cls}>${fmt(body)}</blockquote>`);
      }
    } else if (line.startsWith('- ')) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${fmt(line.slice(2))}</li>`);
    } else if (line.trim() === '') {
      flushList();
      out.push('');
    } else {
      flushList();
      out.push(`<p>${fmt(line)}</p>`);
    }
  }
  flushList();
  flushTable();
  return out.join('\n');
}

async function collectReleaseVersions(resolvedRoot, currentNavLinks, currentHtmlSections) {
  const releasesDir = path.join(resolvedRoot, 'docs', 'releases');
  let manifest = { currentVersion: null, releases: [] };
  try {
    manifest = JSON.parse(await fs.readFile(path.join(resolvedRoot, '.docos', 'releases.json'), 'utf8'));
  } catch {}

  let versionDirs = [];
  try {
    const entries = await fs.readdir(releasesDir, { withFileTypes: true });
    versionDirs = entries.filter((e) => e.isDirectory()).map((e) => e.name).sort().reverse();
  } catch {}

  if (versionDirs.length === 0 && (!manifest.releases || manifest.releases.length === 0)) {
    return null;
  }

  const versions = [];
  const currentVer = manifest.currentVersion || versionDirs[0] || 'latest';
  versions.push({
    version: currentVer,
    status: 'published',
    navLinks: currentNavLinks,
    htmlSections: currentHtmlSections,
  });

  for (const ver of versionDirs) {
    if (ver === currentVer) continue;
    const verDir = path.join(releasesDir, ver);
    try {
      const files = (await fs.readdir(verDir, { withFileTypes: true }))
        .filter((e) => e.isFile() && /\.(md|mdx)$/i.test(e.name))
        .map((e) => e.name)
        .sort();
      if (files.length === 0) continue;
      const verNav = [];
      const verSections = [];
      for (const f of files) {
        const md = await fs.readFile(path.join(verDir, f), 'utf8');
        const anchorId = `${ver}-${f}`.replace(/[^a-z0-9]/gi, '-').toLowerCase();
        verNav.push(`<a href="#${anchorId}">${f}</a>`);
        verSections.push(`<section id="${anchorId}" class="doc-section">${renderStaticMarkdownToHtml(md)}</section>`);
      }
      versions.push({ version: ver, status: 'archived', navLinks: verNav, htmlSections: verSections });
    } catch {}
  }

  return versions.length > 0 ? { currentVersion: currentVer, versions } : null;
}

export function buildPortalHtml({ projectName, orgDisplayName, orgLogoSrc, orgName, navLinks, htmlSections, videoSectionHtml, accessCode, versionSnapshots }) {
  const versionList = Array.isArray(versionSnapshots?.versions) ? versionSnapshots.versions : [];
  const hasVersions = versionList.length > 0;
  const safeVersionJson = hasVersions
    ? JSON.stringify(versionSnapshots).replace(/<\/script/gi, '<\\/script')
    : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${projectName} — DocKernel Interactive Portal</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; color: #f1f5f9; background: #070b18; display: flex; min-height: 100vh; }
    aside { width: 270px; background: rgba(15, 23, 42, 0.9); border-right: 1px solid #243154; color: #e2e8f0; padding: 1.5rem 1rem; position: sticky; top: 0; height: 100vh; overflow-y: auto; }
    .brand-row { display: flex; align-items: center; gap: 10px; margin-bottom: 0.4rem; }
    aside h1 { font-size: 1rem; margin: 0; color: #fff; }
    aside .sub { font-size: 0.75rem; color: #10b981; margin-bottom: 1rem; font-weight: 600; }
    aside input { width: 100%; padding: 0.5rem 0.65rem; border-radius: 8px; border: 1px solid #243154; background: #070b18; color: #fff; margin-bottom: 1rem; }
    aside a { display: block; color: #94a3b8; text-decoration: none; padding: 0.45rem 0.6rem; border-radius: 6px; font-size: 0.875rem; }
    aside a:hover { background: #16203a; color: #fff; }
    main { flex: 1; max-width: 980px; padding: 2rem 2.5rem; }
    .try-it { background: rgba(15, 23, 42, 0.85); border: 1px solid #243154; border-radius: 12px; padding: 1rem 1.25rem; margin-bottom: 1.5rem; }
    .try-it-row { display: flex; gap: 8px; margin-top: 8px; }
    .try-it input, .try-it select { padding: 7px 10px; border: 1px solid #243154; background: #070b18; color: #f1f5f9; border-radius: 6px; font-size: 0.85rem; }
    .try-it input { flex: 1; }
    .try-it button { background: #6366f1; color: #fff; border: none; border-radius: 6px; padding: 7px 16px; cursor: pointer; font-weight: 600; }
    .doc-section { background: rgba(15, 23, 42, 0.78); border: 1px solid #243154; border-radius: 12px; padding: 1.5rem; margin-bottom: 1.5rem; line-height: 1.65; }
    .doc-section pre { background: #070b18; border: 1px solid #243154; color: #e2e8f0; padding: 0.9rem; border-radius: 8px; overflow-x: auto; font-size: 0.85rem; }
    .doc-section code { background: #16203a; color: #c7d2fe; padding: 2px 6px; border-radius: 4px; font-size: 0.85rem; }
    .doc-section pre code { background: transparent; padding: 0; }
    .doc-section blockquote { margin: 0.75rem 0; padding: 0.65rem 1rem; border-left: 3px solid #6366f1; background: #16203a; border-radius: 0 8px 8px 0; }
    .doc-section blockquote.verified { border-left-color: #10b981; background: rgba(16, 185, 129, 0.12); }
    .doc-section table { width: 100%; border-collapse: collapse; margin: 1rem 0; font-size: 0.875rem; }
    .doc-section th, .doc-section td { border: 1px solid #243154; padding: 0.55rem 0.75rem; text-align: left; }
    .doc-section th { background: #16203a; color: #e2e8f0; font-weight: 600; }
    .code-wrap { margin: 0.85rem 0; border: 1px solid #243154; border-radius: 8px; overflow: hidden; }
    .code-wrap .code-lang { background: #16203a; color: #94a3b8; font-size: 0.7rem; font-weight: 700; padding: 4px 10px; letter-spacing: 0.05em; }
    .code-wrap pre { margin: 0; border: none; border-radius: 0; }
    @media print {
      @page { size: A4; margin: 18mm 16mm; }
      aside, .try-it, button, select { display: none !important; }
      body { display: block; background: #fff; color: #0f172a; }
      main { max-width: 100%; padding: 0; }
      .doc-section { background: #fff; color: #0f172a; border: none; page-break-after: always; }
      .doc-section th { background: #f1f5f9; color: #0f172a; }
      .doc-section th, .doc-section td { border-color: #cbd5e1; }
      .doc-section pre { background: #f8fafc; color: #0f172a; border-color: #cbd5e1; }
    }
  </style>
</head>
<body>
  <aside>
    <div class="brand-row">
      ${orgLogoSrc
        ? `<img src="${orgLogoSrc}" alt="${orgDisplayName} Logo" style="width:32px;height:32px;border-radius:8px;object-fit:cover;" />`
        : `<svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#16203a" stroke="#6366f1"/><path d="M9 16l5 5 9-10" fill="none" stroke="#10b981" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`}
      <h1>${orgDisplayName}</h1>
    </div>
    <div class="sub">Powered by DocKernel &bull; ${orgName}</div>
    ${hasVersions ? `<div style="margin-bottom:0.85rem;"><label for="portalVersionSelect" style="display:block;font-size:0.7rem;color:#94a3b8;margin-bottom:4px;">Documentation Version</label><select id="portalVersionSelect" onchange="switchPortalVersion(this.value)" style="width:100%;padding:0.45rem 0.6rem;border-radius:8px;border:1px solid #243154;background:#070b18;color:#fff;font-size:0.82rem;">${versionList.map((v, i) => `<option value="${String(v.version).replace(/"/g, '&quot;')}">${String(v.version)}${i === 0 ? ' (Latest)' : ''}</option>`).join('')}</select></div>` : ''}
    <input id="filter" type="search" placeholder="Filter sections..." oninput="filterSections(this.value)" />
    <nav id="portalNav">${navLinks.join('')}</nav>
  </aside>
  <main>
    <div class="try-it">
      <strong>Interactive API Explorer ("Try It")</strong>
      <div class="try-it-row">
        <select id="tryMethod"><option>GET</option><option>POST</option><option>PUT</option><option>DELETE</option></select>
        <input id="tryUrl" type="text" placeholder="http://127.0.0.1:4321/api/health" />
        <button onclick="runTryIt()">Send Request</button>
      </div>
      <pre id="tryOut" style="display:none;background:#0f172a;color:#e2e8f0;padding:10px;border-radius:6px;margin-top:8px;font-size:12px;"></pre>
    </div>
    <div id="portalSectionsContainer">
    ${htmlSections.join('\n    ')}
    </div>
    ${videoSectionHtml}
    <div class="doc-section" id="feedbackBox">
      <strong>Was this guide helpful?</strong>
      <div style="margin-top:8px;display:flex;gap:8px;align-items:center;">
        <button type="button" onclick="sendFeedback('yes')" style="background:#10b981;color:#fff;border:none;border-radius:6px;padding:6px 12px;cursor:pointer;">Yes, helpful</button>
        <button type="button" onclick="sendFeedback('no')" style="background:#334155;color:#fff;border:none;border-radius:6px;padding:6px 12px;cursor:pointer;">Needs improvement</button>
        <span id="fbStatus" style="font-size:12px;color:#94a3b8;"></span>
      </div>
    </div>
  </main>
  ${accessCode ? `<div id="authGate" style="position:fixed;inset:0;background:#070b18;z-index:9999;display:flex;align-items:center;justify-content:center;">
    <div style="background:#0f172a;border:1px solid #243154;border-radius:12px;padding:24px;width:340px;text-align:center;">
      <h2 style="margin:0 0 8px;font-size:18px;color:#fff;">Protected Client Portal</h2>
      <p style="font-size:13px;color:#94a3b8;margin:0 0 14px;">Enter your organization access code for ${projectName}</p>
      <input id="gateCode" type="password" placeholder="Access code..." style="width:100%;padding:8px 10px;border-radius:6px;border:1px solid #243154;background:#070b18;color:#fff;margin-bottom:10px;" />
      <button type="button" onclick="unlockPortal()" style="width:100%;background:#6366f1;color:#fff;border:none;border-radius:6px;padding:8px;font-weight:600;cursor:pointer;">Unlock Portal</button>
      <div id="gateErr" style="color:#ef4444;font-size:12px;margin-top:8px;"></div>
    </div>
  </div>` : ''}
  <script>
    function unlockPortal() {
      const val = document.getElementById('gateCode')?.value || '';
      if (val === ${JSON.stringify(accessCode)}) {
        document.getElementById('authGate').style.display = 'none';
      } else {
        document.getElementById('gateErr').textContent = 'Invalid access code';
      }
    }
    function sendFeedback(vote) {
      localStorage.setItem('dockernel_portal_feedback', vote);
      document.getElementById('fbStatus').textContent = vote === 'yes' ? 'Thanks for your feedback!' : 'Feedback recorded for the doc team.';
    }
    function filterSections(q) {
      const term = q.toLowerCase();
      document.querySelectorAll('.doc-section').forEach(el => {
        el.style.display = el.textContent.toLowerCase().includes(term) ? '' : 'none';
      });
    }
    async function runTryIt() {
      const out = document.getElementById('tryOut');
      out.style.display = 'block';
      out.textContent = 'Running...';
      try {
        const res = await fetch(document.getElementById('tryUrl').value, { method: document.getElementById('tryMethod').value });
        const txt = await res.text();
        out.textContent = 'HTTP ' + res.status + '\\n\\n' + txt.slice(0, 1500);
      } catch (e) {
        out.textContent = 'Error: ' + e.message;
      }
    }
  </script>
  ${hasVersions ? `<script id="dk-version-data" type="application/json">${safeVersionJson}</script>
  <script>
    function switchPortalVersion(ver) {
      try {
        var raw = document.getElementById('dk-version-data');
        if (!raw) return;
        var data = JSON.parse(raw.textContent || '{}');
        var match = (data.versions || []).find(function (v) { return v.version === ver; });
        if (!match) return;
        var navEl = document.getElementById('portalNav');
        var container = document.getElementById('portalSectionsContainer');
        if (navEl && Array.isArray(match.navLinks)) navEl.innerHTML = match.navLinks.join('');
        if (container && Array.isArray(match.htmlSections)) container.innerHTML = match.htmlSections.join('\\n');
      } catch (e) {}
    }
  </script>` : ''}
</body>
</html>`;
}

export async function buildPdfManualHtml({ docsDir, mdFiles, projectName, orgDisplayName, orgLogoSrc, attestation, escHtml }) {
  const generatedAtIso = new Date().toISOString();
  const tocItems = [];
  const pdfChapters = [];

  for (let i = 0; i < mdFiles.length; i++) {
    const fileName = mdFiles[i];
    const content = await fs.readFile(path.join(docsDir, fileName), 'utf8');
    const anchorId = fileName.replace(/[^a-z0-9]/gi, '-').toLowerCase();
    const fmTitle = content.match(/^title:\s*"?([^"\r\n]+)"?/m)?.[1]?.trim();
    const h1Title = content.match(/^#\s+(.+)$/m)?.[1]?.trim();
    const chapterTitle = fmTitle || h1Title || fileName;
    const subHeadings = [...content.matchAll(/^##\s+(.+)$/gm)].map((m) => {
      const label = m[1].trim();
      const subId = `${anchorId}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
      return { label, subId };
    });

    tocItems.push({ num: String(i + 1).padStart(2, '0'), fileName, chapterTitle, anchorId, subHeadings });

    let chapterBodyHtml = renderStaticMarkdownToHtml(content);
    for (const sub of subHeadings) {
      const oldId = 'sec-' + sub.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      chapterBodyHtml = chapterBodyHtml.replace(`id="${oldId}"`, `id="${sub.subId}"`);
    }

    pdfChapters.push(`
      <section id="${anchorId}" class="chapter-page">
        <div class="chapter-meta">
          <span class="chapter-pill">CHAPTER ${String(i + 1).padStart(2, '0')}</span>
          <span class="chapter-file">docs/${escHtml(fileName)}</span>
        </div>
        ${chapterBodyHtml}
      </section>
    `);
  }

  const attestRows = (attestation?.docs || [])
    .map((d) => `<tr><td><code>${escHtml(d.file)}</code></td><td><code>${escHtml(d.sha256)}</code></td><td>${d.liveProofCount ?? 0}</td></tr>`)
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escHtml(projectName)} — Official Technical Manual</title>
  <style>
    @page { size: A4; margin: 20mm 16mm 20mm 16mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; color: #0f172a; background: #fff; font-size: 10.5pt; line-height: 1.55; }
    a { color: #1d4ed8; text-decoration: none; }
    .cover-page { page-break-after: always; min-height: 245mm; display: flex; flex-direction: column; justify-content: space-between; border: 1.5px solid #e2e8f0; border-radius: 12px; padding: 26mm 20mm; background: linear-gradient(160deg, #f8fafc 0%, #eef2ff 55%, #ecfdf5 100%); }
    .cover-brand { display: flex; align-items: center; gap: 12px; font-size: 13pt; font-weight: 700; color: #0f172a; }
    .cover-badge { display: inline-block; background: #1e293b; color: #34d399; font-size: 8.5pt; font-weight: 700; letter-spacing: 0.08em; padding: 5px 12px; border-radius: 999px; margin-bottom: 14px; }
    .cover-title { font-size: 28pt; line-height: 1.15; margin: 0 0 10px; color: #0f172a; font-weight: 800; }
    .cover-sub { font-size: 12.5pt; color: #334155; margin: 0 0 24px; max-width: 140mm; }
    .cover-meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 18px; background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px 18px; }
    .cover-meta-label { font-size: 8pt; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; font-weight: 700; }
    .cover-meta-val { font-size: 10.5pt; color: #0f172a; font-weight: 600; margin-top: 2px; }
    .cover-footer { border-top: 1px solid #cbd5e1; padding-top: 12px; font-size: 9pt; color: #475569; display: flex; justify-content: space-between; }
    .toc-page { page-break-after: always; }
    .toc-title { font-size: 20pt; font-weight: 800; color: #0f172a; border-bottom: 2px solid #4f46e5; padding-bottom: 8px; margin: 0 0 14px; }
    .toc-hint { font-size: 9pt; color: #475569; margin: 0 0 14px; }
    .toc-item { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-bottom: 10px; background: #f8fafc; page-break-inside: avoid; }
    .toc-main { display: flex; justify-content: space-between; align-items: baseline; font-size: 11pt; font-weight: 700; }
    .toc-num { color: #4f46e5; margin-right: 8px; }
    .toc-file { font-size: 8.5pt; color: #64748b; font-family: ui-monospace, monospace; }
    .toc-subs { margin: 6px 0 0 24px; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 6px 14px; }
    .toc-subs li a { font-size: 9pt; color: #334155; }
    .chapter-page { page-break-after: always; }
    .chapter-meta { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; margin-bottom: 14px; }
    .chapter-pill { background: #eef2ff; color: #3730a3; border: 1px solid #c7d2fe; font-size: 8pt; font-weight: 700; padding: 3px 9px; border-radius: 999px; letter-spacing: 0.06em; }
    .chapter-file { font-size: 8.5pt; color: #64748b; font-family: ui-monospace, monospace; }
    h1 { font-size: 18pt; color: #0f172a; margin: 6px 0 12px; }
    h2 { font-size: 13pt; color: #1e293b; margin: 16px 0 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; page-break-after: avoid; }
    h3 { font-size: 11pt; color: #334155; margin: 12px 0 6px; page-break-after: avoid; }
    p, li { color: #1e293b; }
    ul { margin: 6px 0 10px 18px; padding: 0; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0 16px; font-size: 9.5pt; page-break-inside: avoid; break-inside: avoid; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; vertical-align: top; overflow-wrap: break-word; word-break: normal; }
    th { background: #eef2ff; color: #0f172a; font-weight: 700; }
    tbody tr:nth-child(even) td { background: #f8fafc; }
    img, svg, figure { display: block; max-width: 100%; height: auto; margin: 12px auto; border-radius: 8px; page-break-inside: avoid; break-inside: avoid; }
    img { border: 1px solid #cbd5e1; }
    code { background: #f1f5f9; color: #1e293b; padding: 1px 5px; border-radius: 4px; font-family: ui-monospace, monospace; font-size: 9pt; }
    .code-wrap { border: 1px solid #cbd5e1; border-radius: 7px; margin: 10px 0; overflow: hidden; page-break-inside: avoid; }
    .code-wrap .code-lang { background: #e2e8f0; color: #334155; font-size: 7.5pt; font-weight: 700; padding: 3px 9px; letter-spacing: 0.05em; }
    .code-wrap pre { margin: 0; padding: 10px 12px; background: #f8fafc; color: #0f172a; font-size: 8.5pt; white-space: pre-wrap; word-break: break-word; }
    .code-wrap pre code { background: transparent; padding: 0; }
    blockquote { margin: 10px 0; padding: 8px 12px; border-left: 3.5px solid #4f46e5; background: #eef2ff; border-radius: 0 6px 6px 0; page-break-inside: avoid; break-inside: avoid; }
    blockquote.verified, blockquote.adm-tip { border-left-color: #059669; background: #ecfdf5; }
    blockquote.adm-warning, blockquote.adm-caution { border-left-color: #dc2626; background: #fef2f2; color: #7f1d1d; }
    blockquote.adm-important { border-left-color: #d97706; background: #fffbeb; color: #78350f; }
    blockquote.adm-note { border-left-color: #2563eb; background: #eff6ff; color: #1e3a8a; }
    .appendix-page { page-break-before: auto; }
    .back-toc { font-size: 8.5pt; display: inline-block; margin-top: 8px; color: #4f46e5; }
  </style>
</head>
<body>
  <section class="cover-page">
    <div>
      <div class="cover-brand">
        ${orgLogoSrc
          ? `<img src="${orgLogoSrc}" alt="${escHtml(orgDisplayName)}" style="width:36px;height:36px;border-radius:8px;object-fit:cover;" />`
          : `<svg width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0f172a"/><path d="M9 16l5 5 9-10" fill="none" stroke="#10b981" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`}
        <span>${escHtml(orgDisplayName)}</span>
      </div>
    </div>
    <div>
      <div class="cover-badge">DOCKERNEL • OFFICIAL TECHNICAL MANUAL</div>
      <h1 class="cover-title">${escHtml(projectName)}</h1>
      <p class="cover-sub">Complete code-grounded architecture, API reference, operations, installation, troubleshooting, security governance, and cryptographic attestation manual.</p>
      <div class="cover-meta-grid">
        <div><div class="cover-meta-label">Organization</div><div class="cover-meta-val">${escHtml(orgDisplayName)}</div></div>
        <div><div class="cover-meta-label">Documentation Chapters</div><div class="cover-meta-val">${mdFiles.length} Verified Guides + Appendix</div></div>
        <div><div class="cover-meta-label">Generated At (UTC)</div><div class="cover-meta-val">${escHtml(generatedAtIso)}</div></div>
        <div><div class="cover-meta-label">Attestation Schema</div><div class="cover-meta-val">dockernel.attestation/v1 (SHA-256)</div></div>
      </div>
    </div>
    <div class="cover-footer">
      <span>Secret Exclusion Enforced (.env, .pem, .key)</span>
      <span>Powered by DocKernel • TechWritTech</span>
    </div>
  </section>

  <section id="toc-index" class="toc-page">
    <h1 class="toc-title">Table of Contents (Clickable Index)</h1>
    <p class="toc-hint">Click any chapter or section title below to jump directly to its page in this PDF manual.</p>
    ${tocItems.map((t) => `<div class="toc-item"><div class="toc-main"><a href="#${t.anchorId}"><span class="toc-num">${t.num}.</span>${escHtml(t.chapterTitle)}</a><span class="toc-file">docs/${escHtml(t.fileName)}</span></div>${t.subHeadings.length ? `<ul class="toc-subs">${t.subHeadings.map((s) => `<li><a href="#${s.subId}">&rsaquo; ${escHtml(s.label)}</a></li>`).join('')}</ul>` : ''}</div>`).join('')}
    <div class="toc-item"><div class="toc-main"><a href="#appendix-references"><span class="toc-num">A1.</span>References, Deliverables &amp; Cryptographic Attestation</a><span class="toc-file">docs/attestation.json</span></div></div>
  </section>

  ${pdfChapters.join('\n')}

  <section id="appendix-references" class="appendix-page">
    <div class="chapter-meta"><span class="chapter-pill">APPENDIX A1</span><span class="chapter-file">docs/attestation.json</span></div>
    <h1>References, Deliverables &amp; Cryptographic Attestation</h1>
    <p>Every guide in this manual was generated locally from scanned source code and verified against DocKernel compliance rules. Below are the SHA-256 integrity digests and companion machine-readable artifacts.</p>
    <h2>1. SHA-256 Document Attestation Ledger</h2>
    <table><thead><tr><th>Guide File</th><th>SHA-256 Digest</th><th>Live Proofs</th></tr></thead><tbody>${attestRows || '<tr><td colspan="3">No attestation entries found.</td></tr>'}</tbody></table>
    <h2>2. Companion Deliverables &amp; AI Endpoints</h2>
    <table><thead><tr><th>Artifact</th><th>Purpose</th><th>Path</th></tr></thead><tbody><tr><td>AI Context Index</td><td>LLM-friendly documentation index</td><td><code>./llms.txt</code></td></tr><tr><td>Full AI Bundle</td><td>Complete concatenated MDX context</td><td><code>./llms-full.txt</code></td></tr><tr><td>MCP Manifest</td><td>Model Context Protocol resource registry</td><td><code>./docs/mcp-manifest.json</code></td></tr><tr><td>Interactive Portal</td><td>HTML portal with Try-It API explorer</td><td><code>./docs/export-portal.html</code></td></tr><tr><td>Word Manual</td><td>Editable DOCX deliverable</td><td><code>./docs/DocKernel-Manual.docx</code></td></tr></tbody></table>
    <h2>3. Security &amp; Secret Exclusion Guarantee</h2>
    <ul><li><strong>Excluded Secret Files:</strong> <code>.env</code>, <code>.env.*</code>, <code>*.pem</code>, and <code>*.key</code> are excluded during workspace scanning.</li><li><strong>Audit Trail:</strong> Compliance lint and release sign-off events are recorded in <code>.docos/audit-log.jsonl</code>.</li></ul>
    <a class="back-toc" href="#toc-index">&uarr; Back to Clickable Index</a>
  </section>
</body>
</html>`;
}

/**
 * Export local docs into AI-ready (llms.txt, llms-full.txt, mcp-manifest.json),
 * Mintlify/ReadMe-class interactive HTML portal (with Try-It API Console), and branded PDF.
 * @param {string} rootDir
 */
export async function exportAllFormats(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const docsDir = path.join(resolvedRoot, 'docs');
  await fs.mkdir(docsDir, { recursive: true });

  const entries = await fs.readdir(docsDir, { withFileTypes: true });
  const mdFiles = entries
    .filter((e) => e.isFile() && /\.(md|mdx)$/i.test(e.name))
    .map((e) => e.name)
    .sort();

  const projectName = path.basename(resolvedRoot);
  const policy = await loadOrgPolicy(resolvedRoot);
  const accessCode = String(policy.clientAccessCode || '').trim();
  let portalCfg = {};
  try {
    portalCfg = JSON.parse(await fs.readFile(path.join(resolvedRoot, '.docos', 'portal-config.json'), 'utf8'));
  } catch {}
  const orgLogoSrc = portalCfg.logoDataUrl || '';
  const orgDisplayName = portalCfg.orgName || policy.orgName || projectName;
  const videoGuides = await listVideoGuides(resolvedRoot);
  const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const videoSectionHtml = videoGuides.length
    ? `<div class="doc-section"><h2>Product Video Walkthroughs</h2>${videoGuides
        .map(
          (v) => `<div style="margin-bottom:16px;"><h3>${escHtml(v.title)}</h3>${
            v.videoDataUrl ? `<video controls style="width:100%;max-height:360px;border-radius:8px;background:#000;" src="${escHtml(v.videoDataUrl)}"></video>` : `<p>Video asset: <code>${escHtml(v.relAsset)}</code></p>`
          }${v.chapters?.length ? `<ul>${v.chapters.map((c) => `<li><strong>${escHtml(c.time)}</strong> — ${escHtml(c.label)}</li>`).join('')}</ul>` : ''}</div>`
        )
        .join('')}</div>`
    : '';
  let gallery4kHtml = '';
  try {
    const dir4k = path.join(docsDir, 'assets', '4k');
    const files4k = (await fs.readdir(dir4k, { withFileTypes: true }))
      .filter((e) => e.isFile() && /\.(png|svg|jpe?g|webp)$/i.test(e.name))
      .map((e) => e.name)
      .sort();
    if (files4k.length > 0) {
      gallery4kHtml = `<div class="doc-section"><h2>4K Visuals &amp; Architecture Blueprints (3840&times;2160)</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;">${files4k
        .map((f) => `<figure style="margin:0;border:1px solid #243154;border-radius:8px;padding:8px;background:#070b18;"><img src="./assets/4k/${escHtml(f)}" alt="${escHtml(f)} 4K visual" data-resolution="3840x2160" style="width:100%;height:auto;border-radius:6px;" /><figcaption style="font-size:11px;color:#94a3b8;margin-top:6px;">${escHtml(f)} (3840&times;2160)</figcaption></figure>`)
        .join('')}</div></div>`;
    }
  } catch {}

  const llmsLines = [
    `# ${projectName}`,
    '',
    '> Generated locally by DocKernel.',
    '',
    '## Documentation Files',
    '',
  ];
  const llmsFullChunks = [`# ${projectName} — Complete Documentation Bundle\n`];
  const navLinks = [];
  const htmlSections = [];
  const mcpResources = [];

  for (const fileName of mdFiles) {
    const fullPath = path.join(docsDir, fileName);
    const content = await fs.readFile(fullPath, 'utf8');
    const anchorId = fileName.replace(/[^a-z0-9]/gi, '-').toLowerCase();

    llmsLines.push(`- [${fileName}](./docs/${fileName})`);
    llmsFullChunks.push(`\n---\n\n<!-- SOURCE: docs/${fileName} -->\n\n${content}`);
    mcpResources.push({
      uri: `file://${fullPath.replace(/\\/g, '/')}`,
      name: fileName,
      mimeType: 'text/markdown',
    });

    navLinks.push(`<a href="#${anchorId}">${fileName}</a>`);
    htmlSections.push(`<section id="${anchorId}" class="doc-section">${renderStaticMarkdownToHtml(content)}</section>`);
  }

  await fs.writeFile(path.join(resolvedRoot, 'llms.txt'), llmsLines.join('\n') + '\n', 'utf8');
  await fs.writeFile(path.join(resolvedRoot, 'llms-full.txt'), llmsFullChunks.join('\n') + '\n', 'utf8');

  await fs.writeFile(
    path.join(docsDir, 'mcp-manifest.json'),
    JSON.stringify(
      {
        name: `${projectName}-docs`,
        generatedBy: 'DocKernel',
        generatedAt: new Date().toISOString(),
        resources: mcpResources,
      },
      null,
      2
    ),
    'utf8'
  );

  const versionSnapshots = await collectReleaseVersions(resolvedRoot, navLinks, htmlSections);

  const portalHtml = buildPortalHtml({
    projectName,
    orgDisplayName,
    orgLogoSrc,
    orgName: policy.orgName,
    navLinks,
    htmlSections,
    videoSectionHtml: `${videoSectionHtml}${gallery4kHtml}`,
    accessCode,
    versionSnapshots,
  });

  const portalPath = path.join(docsDir, 'export-portal.html');
  await fs.writeFile(portalPath, portalHtml, 'utf8');

  const docsMap = {};
  for (const f of mdFiles) {
    docsMap[`docs/${f}`] = await fs.readFile(path.join(docsDir, f), 'utf8').catch(() => '');
  }
  let scanSnap = {};
  try {
    scanSnap = JSON.parse(await fs.readFile(path.join(resolvedRoot, '.docos', 'scan-cache.json'), 'utf8'));
  } catch {}
  await fs.writeFile(path.join(docsDir, 'openapi.json'), JSON.stringify(buildOpenApi31Spec({ projectName, ...scanSnap }), null, 2), 'utf8');
  await fs.writeFile(path.join(docsDir, 'json-schema.json'), JSON.stringify(buildJsonSchemaBundle({ projectName, ...scanSnap }), null, 2), 'utf8');
  await fs.writeFile(path.join(docsDir, 'retrieval-chunks.jsonl'), buildRetrievalChunksJsonl(docsMap), 'utf8');
  const fwCfg = buildFrameworkConfig(docsMap, { target: 'docusaurus', projectName });
  await fs.writeFile(path.join(docsDir, fwCfg.fileName), fwCfg.content, 'utf8');

  const exported = [
    'llms.txt',
    'llms-full.txt',
    'docs/mcp-manifest.json',
    'docs/export-portal.html',
    'docs/openapi.json',
    'docs/json-schema.json',
    'docs/retrieval-chunks.jsonl',
    `docs/${fwCfg.fileName}`,
  ];
  const consistencyReport = auditCrossGuideConsistency(docsMap);
  const attestation = await generateSignedAttestation(resolvedRoot);
  exported.push('docs/attestation.json');

  const pw = await loadPlaywright();
  const diagramsByFile = {};
  if (pw) {
    const pdfPath = path.join(docsDir, 'DocKernel-Manual.pdf');
    const pdfManualHtml = await buildPdfManualHtml({
      docsDir,
      mdFiles,
      projectName,
      orgDisplayName,
      orgLogoSrc,
      attestation,
      escHtml,
    });

    const browser = await pw.chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
      await page.setContent(pdfManualHtml, { waitUntil: 'load' });
      const chapters = page.locator('section.chapter-page');
      const chapCount = await chapters.count();
      for (let ci = 0; ci < chapCount; ci++) {
        const chap = chapters.nth(ci);
        const fileLabel = (await chap.locator('.chapter-file').textContent().catch(() => ''))?.replace(/^docs\//, '').trim();
        const diags = chap.locator('.diagram-svg');
        const dCount = await diags.count();
        if (fileLabel && dCount > 0) {
          diagramsByFile[fileLabel] = [];
          for (let di = 0; di < dCount; di++) {
            const buf = await diags.nth(di).screenshot({ type: 'png' }).catch(() => null);
            if (buf) diagramsByFile[fileLabel].push(buf);
          }
        }
      }
      await page.pdf({
        path: pdfPath,
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: `<div style="width:100%;font-size:8px;color:#64748b;padding:0 16mm;display:flex;justify-content:space-between;"><span>${escHtml(orgDisplayName)} — ${escHtml(projectName)}</span><span>DocKernel Technical Manual</span></div>`,
        footerTemplate: `<div style="width:100%;font-size:8px;color:#64748b;padding:0 16mm;display:flex;justify-content:space-between;"><span>SHA-256 Attested • Secret Exclusion Verified</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
        margin: { top: '20mm', bottom: '20mm', left: '14mm', right: '14mm' },
      });
      exported.push('docs/DocKernel-Manual.pdf');
    } finally {
      await browser.close();
    }
  }

  const docxRel = await exportDocxManual(resolvedRoot, { diagramsByFile });
  exported.push(docxRel);

  return {
    exported,
    docCount: mdFiles.length,
    consistencyReport,
    gatePassed: consistencyReport.gatePassed,
  };
}
