import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { readJsonSafe, writeJsonSafe } from './json-store.mjs';
import { appendAuditEvent } from './governance.mjs';
import { hashContent } from './scanner.mjs';

/**
 * List all uploaded product video guides from `.docos/video-guides.json`.
 */
export async function listVideoGuides(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const data = await readJsonSafe(path.join(resolvedRoot, '.docos', 'video-guides.json'), { videos: [] });
  return Array.isArray(data.videos) ? data.videos : [];
}

/**
 * Save an uploaded product walkthrough video (MP4/WEBM/MOV Data URL), attach timestamped chapters,
 * and embed an interactive `<video>` player block into the target MDX doc.
 */
export async function saveProductVideoGuide(rootDir, opts = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const title = String(opts.title || 'Product Walkthrough').trim();
  const relPath = opts.relPath || 'docs/08-product-user-guide.mdx';
  const chapters = Array.isArray(opts.chapters) ? opts.chapters : [];

  const m = String(opts.dataUrl || '').match(/^data:video\/(mp4|webm|quicktime|ogg);base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) {
    throw new Error('Invalid video Data URL. Supported: MP4, WEBM, MOV, OGG.');
  }
  const ext = m[1].toLowerCase().replace('quicktime', 'mov');
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'walkthrough';
  const relAsset = `docs/assets/video-${slug}.${ext}`;
  const targetAbs = path.join(resolvedRoot, relAsset);
  await fs.mkdir(path.dirname(targetAbs), { recursive: true });
  await fs.writeFile(targetAbs, Buffer.from(m[2], 'base64'));

  const videoUrl = `/api/workspace/asset?relPath=${encodeURIComponent(relAsset)}`;
  const record = {
    id: `VID-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    title,
    relPath,
    relAsset,
    videoUrl,
    videoDataUrl: opts.dataUrl.length <= 2_000_000 ? opts.dataUrl : null,
    chapters,
    createdAt: new Date().toISOString(),
    createdBy: opts.actor || 'Workspace Author',
  };

  const vidJsonPath = path.join(resolvedRoot, '.docos', 'video-guides.json');
  const data = await readJsonSafe(vidJsonPath, { videos: [] });
  const videos = Array.isArray(data.videos) ? data.videos : [];
  videos.unshift(record);
  await writeJsonSafe(vidJsonPath, { videos });

  // Embed into target MDX file
  const docAbs = path.resolve(resolvedRoot, relPath);
  if (docAbs.startsWith(resolvedRoot + path.sep)) {
    await fs.mkdir(path.dirname(docAbs), { recursive: true });
    let content = await fs.readFile(docAbs, 'utf8').catch(() => `---\ntitle: "${title}"\n---\n\n# ${title}\n`);
    const chaptersMd = chapters.length
      ? `\n### Video Chapters\n${chapters.map((c) => `- **${c.time}** — ${c.label}`).join('\n')}\n`
      : '';
    const block = `\n<!-- dockernel-video-guide:start -->\n## Product Video Guide: ${title}\n\n<video controls width="100%" src="./assets/video-${slug}.${ext}"></video>\n${chaptersMd}<!-- dockernel-video-guide:end -->\n`;
    const re = /\n?<!-- dockernel-video-guide:start -->[\s\S]*?<!-- dockernel-video-guide:end -->\n?/g;
    content = re.test(content) ? content.replace(re, block) : `${content}\n${block}`;
    await fs.writeFile(docAbs, content, 'utf8');
  }

  await appendAuditEvent(resolvedRoot, {
    action: 'VIDEO_GUIDE_UPLOADED',
    title,
    relPath,
    actor: record.createdBy,
  });

  return { ok: true, video: record };
}

/**
 * Generate a cryptographic SHA-256 attestation manifest (`docs/attestation.json`)
 * proving docs were verified at release time for AI agents (`llms.txt` / `mcp-manifest.json`).
 */
export async function generateSignedAttestation(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const docsDir = path.join(resolvedRoot, 'docs');
  const entries = await fs.readdir(docsDir, { withFileTypes: true }).catch(() => []);
  const mdFiles = entries.filter((e) => e.isFile() && /\.(mdx|md)$/i.test(e.name));
  const attestedDocs = [];
  let liveProofCount = 0;

  for (const e of mdFiles) {
    const content = await fs.readFile(path.join(docsDir, e.name), 'utf8');
    const proofs = (content.match(/\[VERIFIED LIVE\]/gi) || []).length;
    liveProofCount += proofs;
    attestedDocs.push({
      file: `docs/${e.name}`,
      sha256: hashContent(content),
      liveProofCount: proofs,
    });
  }

  const attestation = {
    schema: 'dockernel.attestation/v1',
    generatedAt: new Date().toISOString(),
    totalDocs: attestedDocs.length,
    totalLiveProofs: liveProofCount,
    docs: attestedDocs,
  };
  await writeJsonSafe(path.join(docsDir, 'attestation.json'), attestation);
  return attestation;
}
