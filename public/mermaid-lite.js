/**
 * Zero-dependency offline Mermaid flowchart -> SVG renderer for DocKernel Studio.
 * Parses `flowchart LR|TD` edges like `A["Label A"] --> B["Label B"]`.
 */
window.renderMermaidLiteSvg = function renderMermaidLiteSvg(code) {
  const lines = code.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const nodes = new Map();
  const edges = [];

  function registerNode(raw) {
    const m = raw.match(/^([A-Za-z0-9_]+)(?:\[\(?["']?([^"'\])]+)["']?\)?\]|\(["']?([^"')]+)["']?\))?$/);
    if (!m) return null;
    const id = m[1];
    const label = (m[2] || m[3] || id).trim();
    if (!nodes.has(id)) nodes.set(id, { id, label });
    return id;
  }

  for (const line of lines) {
    if (/^(flowchart|graph)\s+/i.test(line)) continue;
    const parts = line.split(/\s*-->\s*/);
    if (parts.length >= 2) {
      for (let i = 0; i < parts.length - 1; i++) {
        const from = registerNode(parts[i]);
        const to = registerNode(parts[i + 1]);
        if (from && to) edges.push({ from, to });
      }
    }
  }

  if (nodes.size === 0) return null;

  const nodeList = Array.from(nodes.values());
  const boxW = 185;
  const boxH = 44;
  const gapX = 48;
  const pad = 16;
  const totalW = pad * 2 + nodeList.length * boxW + Math.max(0, nodeList.length - 1) * gapX;
  const totalH = pad * 2 + boxH + 10;

  const pos = new Map();
  nodeList.forEach((n, idx) => {
    pos.set(n.id, { x: pad + idx * (boxW + gapX), y: pad });
  });

  const edgeSvg = edges
    .map((e) => {
      const a = pos.get(e.from);
      const b = pos.get(e.to);
      if (!a || !b) return '';
      const x1 = a.x + boxW;
      const y1 = a.y + boxH / 2;
      const x2 = b.x;
      const y2 = b.y + boxH / 2;
      return `<line x1="${x1}" y1="${y1}" x2="${x2 - 6}" y2="${y2}" stroke="#6366f1" stroke-width="2" marker-end="url(#dk-arrow)" />`;
    })
    .join('');

  const nodeSvg = nodeList
    .map((n) => {
      const p = pos.get(n.id);
      const safeLabel = n.label.replace(/&/g, '&amp;').replace(/</g, '&lt;').slice(0, 26);
      return `<g transform="translate(${p.x},${p.y})">
        <rect width="${boxW}" height="${boxH}" rx="8" fill="#16203a" stroke="#6366f1" stroke-width="1.5" />
        <text x="${boxW / 2}" y="${boxH / 2 + 4}" text-anchor="middle" fill="#e6ecf8" font-family="system-ui,sans-serif" font-size="11.5" font-weight="600">${safeLabel}</text>
      </g>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${totalW} ${totalH}" width="100%" style="max-width:${totalW}px;display:block;margin:8px 0;background:#0f172a;border-radius:8px;border:1px solid #243154;">
    <defs>
      <marker id="dk-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
        <path d="M0,0 L0,6 L7,3 z" fill="#6366f1" />
      </marker>
    </defs>
    ${edgeSvg}
    ${nodeSvg}
  </svg>`;
};
