/**
 * Deterministic 4K (3840x2160) Vector SVG & Optional PNG Visual Renderer
 * Works identically in Node.js (with optional @resvg/resvg-js / sharp) and Cloudflare Workers.
 */

function escXml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const ACCENTS = {
  software: { primary: '#6366f1', secondary: '#38bdf8', badge: 'SOFTWARE • 4K' },
  hardware: { primary: '#10b981', secondary: '#f59e0b', badge: 'HARDWARE / IOT • 4K' },
  hybrid: { primary: '#06b6d4', secondary: '#8b5cf6', badge: 'HYBRID EDGE+CLOUD • 4K' },
};

/**
 * Render a crisp 3840x2160 (4K UHD) vector SVG diagram for a guide section.
 */
export function renderDeterministic4kSvg({
  title = 'DocKernel Architecture',
  subtitle = 'Verified 4K Visual Blueprint',
  productType = 'software',
  nodes = ['Local Scanner', '13-Guide Engine', '100/100 Rubric', '4K Export Portal'],
  kind = 'architecture',
} = {}) {
  const theme = ACCENTS[productType] || ACCENTS.software;
  const safeNodes = (Array.isArray(nodes) && nodes.length ? nodes : ['Input', 'Process', 'Verify', 'Deliver']).slice(0, 5);
  const count = safeNodes.length;
  const startX = 240;
  const totalW = 3360;
  const gap = 120;
  const boxW = Math.floor((totalW - gap * (count - 1)) / count);
  const boxY = 820;
  const boxH = 440;

  const boxes = safeNodes.map((label, idx) => {
    const x = startX + idx * (boxW + gap);
    const arrow = idx < count - 1
      ? `<line x1="${x + boxW}" y1="${boxY + boxH / 2}" x2="${x + boxW + gap - 18}" y2="${boxY + boxH / 2}" stroke="${theme.secondary}" stroke-width="10" stroke-linecap="round"/><polygon points="${x + boxW + gap},${boxY + boxH / 2} ${x + boxW + gap - 32},${boxY + boxH / 2 - 20} ${x + boxW + gap - 32},${boxY + boxH / 2 + 20}" fill="${theme.secondary}"/>`
      : '';
    return `
      <g>
        <rect x="${x}" y="${boxY}" width="${boxW}" height="${boxH}" rx="36" fill="rgba(15,23,42,0.92)" stroke="${idx % 2 === 0 ? theme.primary : theme.secondary}" stroke-width="6"/>
        <circle cx="${x + 74}" cy="${boxY + 84}" r="30" fill="${theme.primary}" opacity="0.24"/>
        <text x="${x + 74}" y="${boxY + 96}" text-anchor="middle" fill="#e2e8f0" font-family="system-ui,-apple-system,sans-serif" font-size="34" font-weight="700">${idx + 1}</text>
        <text x="${x + boxW / 2}" y="${boxY + 250}" text-anchor="middle" fill="#f8fafc" font-family="system-ui,-apple-system,sans-serif" font-size="44" font-weight="700">${escXml(label).slice(0, 26)}</text>
        <text x="${x + boxW / 2}" y="${boxY + 330}" text-anchor="middle" fill="#94a3b8" font-family="system-ui,-apple-system,sans-serif" font-size="30">${escXml(kind.toUpperCase())} STAGE</text>
      </g>${arrow}`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3840 2160" width="3840" height="2160" role="img" aria-label="${escXml(title)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050814"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect width="3840" height="2160" fill="url(#bg)"/>
  <g stroke="rgba(148,163,184,0.08)" stroke-width="2">
    <line x1="0" y1="540" x2="3840" y2="540"/><line x1="0" y1="1080" x2="3840" y2="1080"/><line x1="0" y1="1620" x2="3840" y2="1620"/>
    <line x1="960" y1="0" x2="960" y2="2160"/><line x1="1920" y1="0" x2="1920" y2="2160"/><line x1="2880" y1="0" x2="2880" y2="2160"/>
  </g>
  <rect x="180" y="160" width="3480" height="1840" rx="56" fill="none" stroke="rgba(99,102,241,0.32)" stroke-width="4"/>
  <rect x="240" y="240" width="540" height="72" rx="36" fill="rgba(99,102,241,0.18)" stroke="${theme.primary}" stroke-width="3"/>
  <text x="510" y="288" text-anchor="middle" fill="#c7d2fe" font-family="system-ui,-apple-system,sans-serif" font-size="30" font-weight="700">${escXml(theme.badge)}</text>
  <text x="240" y="420" fill="#ffffff" font-family="system-ui,-apple-system,sans-serif" font-size="88" font-weight="800">${escXml(title).slice(0, 56)}</text>
  <text x="240" y="510" fill="#94a3b8" font-family="system-ui,-apple-system,sans-serif" font-size="42">${escXml(subtitle).slice(0, 90)}</text>
  ${boxes}
  <text x="240" y="1860" fill="#64748b" font-family="system-ui,-apple-system,sans-serif" font-size="32">DocKernel OS • 3840×2160 4K UHD Deterministic Blueprint • Zero-Custody Local Pipeline</text>
</svg>`;
}

export function svgToDataUri(svg) {
  const encoded = encodeURIComponent(String(svg || ''))
    .replace(/'/g, '%27')
    .replace(/"/g, '%22');
  return `data:image/svg+xml;charset=utf-8,${encoded}`;
}

export function build4kVisualArtifact(opts = {}) {
  const svg = renderDeterministic4kSvg(opts);
  return {
    id: opts.id || 'vis-' + Math.random().toString(16).slice(2, 8),
    title: opts.title || 'DocKernel 4K Visual',
    alt: opts.alt || `${opts.title || 'DocKernel Visual'} (3840x2160 4K diagram)`,
    caption: opts.caption || opts.subtitle || 'Rendered at 3840x2160 UHD',
    resolution: '3840x2160',
    format: 'svg',
    dataUrl: svgToDataUri(svg),
    svg,
  };
}
