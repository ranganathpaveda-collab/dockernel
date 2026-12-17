/**
 * Context-Aware Thread Intelligence, Gap Analysis & Automation Engine
 * Zero external paid dependencies; all text scrubbed via redactSensitiveData().
 */
import { redactSensitiveData } from './redactor.mjs';

const GUIDE_RE = /\b(0[1-9]|1[0-4])(?:-[a-z0-9-]+)?\b/gi;
const ENDPOINT_RE = /\/api\/[a-z0-9_./-]+/gi;

export function classifyThreadMessage(message = '', context = {}) {
  const raw = String(message || '').trim();
  const cleanText = redactSensitiveData(raw.replace(/<[^>]*>/g, '')).redacted;
  const lower = cleanText.toLowerCase();

  let intent = String(context.intent || '').trim().toLowerCase();
  if (!intent || intent === 'auto') {
    if (/\b(change request|cr\b|fix|broken|incorrect|outdated|mismatch|bug|update section)\b/i.test(lower)) {
      intent = 'change-request';
    } else if (/\b(product request|feature request|rfe\b|prd\b|add support|new feature|enhancement)\b/i.test(lower)) {
      intent = 'product-request';
    } else if (/\b(roadmap|q[1-4]|milestone|vnext|upcoming|sprint|phase)\b/i.test(lower)) {
      intent = 'roadmap';
    } else if (/\b(gap|missing|undocumented|not covered|need section|lack|lacks)\b/i.test(lower)) {
      intent = 'gap-analysis';
    } else if (/\b(decided|decision|approved|agreed|sign-off|confirmed)\b/i.test(lower)) {
      intent = 'decision';
    } else {
      intent = 'discussion';
    }
  }

  let priority = 'low';
  if (/\b(urgent|blocker|critical|p0|security|403|ssrf|compliance|outage|broken)\b/i.test(lower)) {
    priority = 'high';
  } else if (intent === 'change-request' || intent === 'gap-analysis' || /\b(soon|p1|needed|important)\b/i.test(lower)) {
    priority = 'medium';
  }

  const guideMatches = Array.from(new Set((cleanText.match(GUIDE_RE) || []).map((g) => g.toLowerCase())));
  if (context.guideSlug && !guideMatches.includes(context.guideSlug)) {
    guideMatches.unshift(String(context.guideSlug));
  }
  const endpoints = Array.from(new Set(cleanText.match(ENDPOINT_RE) || []));

  return {
    intent,
    priority,
    cleanText,
    referencedGuides: guideMatches.slice(0, 6),
    endpoints: endpoints.slice(0, 6),
  };
}

export function analyzeThreadContext(messages = [], workspaceContext = {}) {
  const list = Array.isArray(messages) ? messages : [];
  const openGaps = [];
  const changeRequests = [];
  const productRequests = [];
  const roadmapItems = [];
  const decisions = [];

  for (const m of list) {
    const body = redactSensitiveData(String(m?.body || m?.text || '')).redacted;
    if (!body) continue;
    const cls = classifyThreadMessage(body, { intent: m?.intent, guideSlug: m?.guideSlug || m?.guide_slug });
    const item = {
      id: m?.id || 'MSG',
      authorRole: m?.authorRole || m?.author_role || 'Member',
      guideSlug: m?.guideSlug || m?.guide_slug || cls.referencedGuides[0] || workspaceContext.activeGuide || '01-overview.mdx',
      priority: cls.priority,
      summary: body.slice(0, 220),
      endpoints: cls.endpoints,
    };

    if (cls.intent === 'gap-analysis') openGaps.push(item);
    else if (cls.intent === 'change-request') changeRequests.push(item);
    else if (cls.intent === 'product-request') productRequests.push(item);
    else if (cls.intent === 'roadmap') roadmapItems.push(item);
    else if (cls.intent === 'decision') decisions.push(item);
    else if (/\b(missing|gap|undocumented|401|402|429)\b/i.test(body)) openGaps.push(item);
  }

  // Cross-reference guides/verified status if provided
  const guides = Array.isArray(workspaceContext.guides) ? workspaceContext.guides : [];
  if (workspaceContext.unverifiedCount > 0) {
    openGaps.push({
      id: 'GAP-LIVE-PROOF',
      authorRole: 'System',
      guideSlug: '02-api-reference.mdx',
      priority: 'medium',
      summary: `${workspaceContext.unverifiedCount} guide(s) or endpoints lack [VERIFIED LIVE] runtime proof.`,
      endpoints: [],
    });
  }

  const summary = `${list.length} message(s): ${openGaps.length} gap(s), ${changeRequests.length} CR(s), ${productRequests.length} RFE(s), ${roadmapItems.length} roadmap item(s), ${decisions.length} decision(s).`;
  return {
    summary,
    openGaps,
    changeRequests,
    productRequests,
    roadmapItems,
    decisions,
    guideCount: guides.length,
  };
}

export function buildAutomationProposals(analysis = {}, workspaceContext = {}) {
  const proposals = [];
  const gaps = Array.isArray(analysis.openGaps) ? analysis.openGaps : [];
  const crs = Array.isArray(analysis.changeRequests) ? analysis.changeRequests : [];
  const rfes = Array.isArray(analysis.productRequests) ? analysis.productRequests : [];
  const roadmap = Array.isArray(analysis.roadmapItems) ? analysis.roadmapItems : [];

  for (const g of gaps.slice(0, 3)) {
    const targetGuide = g.guideSlug || workspaceContext.activeGuide || '01-overview.mdx';
    const isProof = g.id === 'GAP-LIVE-PROOF' || /\b(endpoint|api|live|proof|401|429)\b/i.test(g.summary);
    proposals.push({
      id: `PROP-GAP-${String(g.id || proposals.length).replace(/[^a-z0-9_-]/gi, '')}`,
      type: isProof ? 'run-live-proof' : 'scaffold-section',
      targetGuide,
      title: isProof ? `Run [VERIFIED LIVE] proof for ${targetGuide}` : `Scaffold missing section in ${targetGuide}`,
      description: g.summary,
      previewPatch: `\n<!-- USER_CONTENT_START -->\n## Resolved Gap Note\n\n${g.summary}\n<!-- USER_CONTENT_END -->\n`,
      preservesUserContent: true,
      requiresRole: ['Admin', 'Technical Lead', 'Technical Writer', 'Product Owner', 'Manager'],
    });
  }

  for (const cr of crs.slice(0, 2)) {
    proposals.push({
      id: `PROP-CR-${String(cr.id || proposals.length).replace(/[^a-z0-9_-]/gi, '')}`,
      type: 'create-cr',
      targetGuide: cr.guideSlug || '01-overview.mdx',
      title: `Create Change Request for ${cr.guideSlug || 'active guide'}`,
      description: cr.summary,
      previewPatch: `CR (${cr.priority}): ${cr.summary}`,
      preservesUserContent: true,
      requiresRole: ['Admin', 'Technical Lead', 'Technical Writer', 'Product Owner', 'Manager'],
    });
  }

  for (const rfe of [...rfes, ...roadmap].slice(0, 2)) {
    proposals.push({
      id: `PROP-RM-${String(rfe.id || proposals.length).replace(/[^a-z0-9_-]/gi, '')}`,
      type: 'add-roadmap-item',
      targetGuide: rfe.guideSlug || '01-overview.mdx',
      title: `Add Roadmap / Product Request to ${rfe.guideSlug || 'vNext'}`,
      description: rfe.summary,
      previewPatch: `- **Roadmap / RFE (${rfe.priority}):** ${rfe.summary}`,
      preservesUserContent: true,
      requiresRole: ['Admin', 'Technical Lead', 'Product Owner', 'Manager'],
    });
  }

  if (proposals.length === 0) {
    proposals.push({
      id: 'PROP-VIS-5K',
      type: 'render-4k-visual',
      targetGuide: workspaceContext.activeGuide || '01-overview.mdx',
      title: 'Render 5K 5D Crystal Architecture Visual',
      description: 'Generate and attach a deterministic 5120x2880 5D Crystal diagram for this workspace.',
      previewPatch: '![Workspace 5K Architecture](assets/4k/dockernel-4k-architecture.svg)',
      preservesUserContent: true,
      requiresRole: ['Admin', 'Technical Lead', 'Technical Writer', 'Product Owner', 'Manager'],
    });
  }

  return proposals;
}

export function clusterTicketsToFaqDrafts(items = []) {
  const clusters = new Map();
  for (const it of Array.isArray(items) ? items : []) {
    const text = String(it?.subject || it?.comment || it?.message || '').trim();
    if (!text) continue;
    const key = (text.toLowerCase().match(/\b(auth|token|webhook|rate|limit|billing|invoice|gst|timeout|pdf|export|sync|setup|login)\b/)?.[1]) || 'general';
    if (!clusters.has(key)) clusters.set(key, []);
    clusters.get(key).push(text);
  }
  const sections = [];
  for (const [topic, entries] of clusters.entries()) {
    sections.push({
      topic,
      count: entries.length,
      faqMdx: `### ${topic.toUpperCase()} — Frequently Asked Questions (${entries.length} ticket(s))\n\n- **Question:** ${entries[0]}\n- **Resolution:** Verify configuration and run \`dockernel verify\` before publishing.\n`,
    });
  }
  return { ok: true, clusterCount: sections.length, clusters: sections };
}
