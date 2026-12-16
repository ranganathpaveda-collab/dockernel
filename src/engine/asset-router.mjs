/**
 * Deterministic Asset & Diagram Intent Router for DocKernel.
 * Maps visual, diagram, CAD, and protocol artifacts to canonical guides (01-13)
 * using <!-- DOCKERNEL_ASSET:<slug> --> markers while preserving USER_CONTENT blocks.
 */

export function classifyAssetIntent(assetPath = '', meta = {}) {
  const lower = String(assetPath || '').toLowerCase();
  const base = lower.split(/[\\/]/).pop() || '';
  const type = String(meta.diagramType || meta.format || '').toLowerCase();

  if (/^pinout[-_.]|kicad|bom|schematic|pcb/.test(base) || type === 'kicad') {
    return 'hardware-pinout';
  }
  if (/^ui[-_.]|figma|screen|flow|wireframe/.test(base)) {
    return 'ui-screen-flow';
  }
  if (/^erd[-_.]|schema|database|prisma/.test(base) || type === 'erdiagram') {
    return 'erd-data-model';
  }
  if (/^deploy[-_.]|infra|network|wrangler|terraform|compose/.test(base)) {
    return 'deployment-graph';
  }
  return 'architecture-topology';
}

export function getRouteTargetForIntent(intent) {
  switch (intent) {
    case 'hardware-pinout':
      return { guides: ['hardware-safety', 'operations'], heading: '## Schematic & BOM Component Reference' };
    case 'ui-screen-flow':
      return { guides: ['product-guide', 'quickstart'], heading: '## Visual Walkthrough & Screen Flows' };
    case 'erd-data-model':
      return { guides: ['api-reference', 'privacy'], heading: '## Schema Models & Relations' };
    case 'deployment-graph':
      return { guides: ['operations', 'security'], heading: '## Infrastructure & Cloud Bindings Topology' };
    case 'architecture-topology':
    default:
      return { guides: ['architecture-rfc', 'overview'], heading: '## Ingested Architecture Diagrams' };
  }
}

export function renderAssetMarkerBlock({ path: assetPath, altText, intent, body }) {
  const slug = String(assetPath || 'asset').replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
  const safeAlt = String(altText || `Architecture diagram for ${assetPath}`).trim();
  const isImageAsset = /\.(png|jpe?g|svg|webp)$/i.test(String(assetPath || ''));
  const figureLine = isImageAsset ? `\n![${safeAlt}](./${String(assetPath).replace(/^\.?\//, '')})\n` : '';
  return `<!-- DOCKERNEL_ASSET:${slug} intent="${intent}" -->\n### Asset: \`${assetPath}\` (${intent})\n${figureLine}\n${body}\n<!-- /DOCKERNEL_ASSET:${slug} -->`;
}
