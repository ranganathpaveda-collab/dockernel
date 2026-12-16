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
  resolution = '4k',
} = {}) {
  const theme = ACCENTS[productType] || ACCENTS.software;
  const is5k = String(resolution || '').toLowerCase() === '5k';
  const outW = is5k ? 5120 : 3840;
  const outH = is5k ? 2880 : 2160;
  const safeNodes = (Array.isArray(nodes) && nodes.length ? nodes : ['Input', 'Process', 'Verify', 'Deliver']).slice(0, 5);
  const count = safeNodes.length;
  const startX = 240;
  const totalW = 3360;
  const gap = 120;
  const boxW = Math.floor((totalW - gap * (count - 1)) / count);
  const boxY = 780;
  const boxH = 540;

  const boxes = safeNodes.map((label, idx) => {
    const x = startX + idx * (boxW + gap);
    const cx = x + boxW / 2;
    const gemY = boxY + 135;
    const arrow = idx < count - 1
      ? `<line x1="${x + boxW}" y1="${boxY + boxH / 2}" x2="${x + boxW + gap - 18}" y2="${boxY + boxH / 2}" stroke="url(#crystalBeam)" stroke-width="10" stroke-linecap="round"/><polygon points="${x + boxW + gap},${boxY + boxH / 2} ${x + boxW + gap - 34},${boxY + boxH / 2 - 20} ${x + boxW + gap - 34},${boxY + boxH / 2 + 20}" fill="${theme.secondary}"/>`
      : '';
    return `
      <g>
        <rect x="${x}" y="${boxY}" width="${boxW}" height="${boxH}" rx="42" fill="url(#glassCard)" stroke="url(#crystalRim)" stroke-width="5"/>
        <polygon points="${x + 28},${boxY + 28} ${x + boxW - 28},${boxY + 28} ${x + boxW - 60},${boxY + 110} ${x + 60},${boxY + 110}" fill="rgba(255,255,255,0.04)"/>
        <g transform="translate(${cx}, ${gemY})">
          <polygon points="0,-68 58,-22 38,56 -38,56 -58,-22" fill="url(#gemFill)" stroke="#e0f2fe" stroke-width="3.5"/>
          <polygon points="0,-68 58,-22 0,8 -58,-22" fill="rgba(255,255,255,0.22)"/>
          <text x="0" y="16" text-anchor="middle" fill="#ffffff" font-family="system-ui,-apple-system,sans-serif" font-size="36" font-weight="800">${idx + 1}</text>
        </g>
        <text x="${cx}" y="${boxY + 315}" text-anchor="middle" fill="#f8fafc" font-family="system-ui,-apple-system,sans-serif" font-size="44" font-weight="800">${escXml(label).slice(0, 26)}</text>
        <text x="${cx}" y="${boxY + 390}" text-anchor="middle" fill="#94a3b8" font-family="system-ui,-apple-system,sans-serif" font-size="28" letter-spacing="3">${escXml(kind.toUpperCase())} &#8226; 5D CRYSTAL</text>
      </g>${arrow}`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3840 2160" width="${outW}" height="${outH}" role="img" aria-label="${escXml(title)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#030612"/>
      <stop offset="50%" stop-color="#0a1229"/>
      <stop offset="100%" stop-color="#050814"/>
    </linearGradient>
    <radialGradient id="caustic1" cx="25%" cy="22%" r="48%">
      <stop offset="0%" stop-color="${theme.primary}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#050814" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="caustic2" cx="78%" cy="74%" r="45%">
      <stop offset="0%" stop-color="${theme.secondary}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#050814" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="glassCard" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="rgba(30,41,82,0.78)"/>
      <stop offset="100%" stop-color="rgba(9,14,32,0.92)"/>
    </linearGradient>
    <linearGradient id="crystalRim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#a5f3fc" stop-opacity="0.75"/>
      <stop offset="50%" stop-color="${theme.primary}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="${theme.secondary}" stop-opacity="0.8"/>
    </linearGradient>
    <linearGradient id="crystalBeam" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${theme.primary}"/>
      <stop offset="100%" stop-color="${theme.secondary}"/>
    </linearGradient>
    <linearGradient id="gemFill" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${theme.secondary}" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="${theme.primary}" stop-opacity="0.9"/>
    </linearGradient>
  </defs>
  <rect width="3840" height="2160" fill="url(#bg)"/>
  <rect width="3840" height="2160" fill="url(#caustic1)"/>
  <rect width="3840" height="2160" fill="url(#caustic2)"/>
  <g stroke="rgba(165,243,252,0.06)" stroke-width="2">
    <line x1="0" y1="540" x2="3840" y2="540"/><line x1="0" y1="1080" x2="3840" y2="1080"/><line x1="0" y1="1620" x2="3840" y2="1620"/>
    <line x1="960" y1="0" x2="960" y2="2160"/><line x1="1920" y1="0" x2="1920" y2="2160"/><line x1="2880" y1="0" x2="2880" y2="2160"/>
  </g>
  <rect x="160" y="140" width="3520" height="1880" rx="64" fill="rgba(7,11,24,0.36)" stroke="url(#crystalRim)" stroke-width="4"/>
  <rect x="240" y="230" width="600" height="76" rx="38" fill="rgba(99,102,241,0.2)" stroke="#a5f3fc" stroke-width="3"/>
  <text x="540" y="280" text-anchor="middle" fill="#e0f2fe" font-family="system-ui,-apple-system,sans-serif" font-size="30" font-weight="800">${escXml(is5k ? theme.badge.replace('4K', '5K CRYSTAL') : theme.badge)}</text>
  <text x="240" y="420" fill="#ffffff" font-family="system-ui,-apple-system,sans-serif" font-size="88" font-weight="800">${escXml(title).slice(0, 56)}</text>
  <text x="240" y="510" fill="#cbd5e1" font-family="system-ui,-apple-system,sans-serif" font-size="42">${escXml(subtitle).slice(0, 90)}</text>
  ${boxes}
  <text x="240" y="1880" fill="#94a3b8" font-family="system-ui,-apple-system,sans-serif" font-size="32">DocKernel OS • ${outW}×${outH} ${is5k ? '5K' : '4K'} 5D Crystal Blueprint • Zero-Custody Local Pipeline</text>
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
