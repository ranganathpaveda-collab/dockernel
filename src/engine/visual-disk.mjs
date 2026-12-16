/**
 * Node.js Disk & Optional Native 4K Rasterizer (@resvg/resvg-js / sharp / kicad-cli / openscad)
 * Separated from visual-renderer.mjs so Cloudflare Workers can import visual-renderer.mjs cleanly.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { renderDeterministic4kSvg } from './visual-renderer.mjs';

const execFileAsync = promisify(execFile);

export async function write4kDiagramToDisk({ rootDir, slug, title, subtitle, productType, nodes, kind, svg }) {
  const resolvedRoot = path.resolve(rootDir);
  const outDir = path.join(resolvedRoot, 'docs', 'assets', '4k');
  await fs.mkdir(outDir, { recursive: true });

  const safeSlug = String(slug || 'diagram').replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
  const svgSource = svg || renderDeterministic4kSvg({ title, subtitle, productType, nodes, kind });
  const hash = crypto.createHash('sha256').update(svgSource).digest('hex').slice(0, 16);
  const hashFile = path.join(outDir, `${safeSlug}.sha256`);

  let existingHash = '';
  try { existingHash = (await fs.readFile(hashFile, 'utf8')).trim(); } catch {}

  // Try @resvg/resvg-js or sharp for 3840px PNG if installed; otherwise write 4K SVG
  let pngRel = `docs/assets/4k/${safeSlug}.png`;
  let pngAbs = path.join(resolvedRoot, pngRel);
  let svgRel = `docs/assets/4k/${safeSlug}.svg`;
  let svgAbs = path.join(resolvedRoot, svgRel);

  try {
    const { Resvg } = await import('@resvg/resvg-js');
    if (existingHash !== hash) {
      const resvg = new Resvg(svgSource, { fitTo: { mode: 'width', value: 3840 } });
      const pngBuffer = resvg.render().asPng();
      await fs.writeFile(pngAbs, pngBuffer);
      await fs.writeFile(hashFile, hash, 'utf8');
    }
    return { ok: true, relPath: pngRel, format: 'png', resolution: '3840x2160', hash, cached: existingHash === hash };
  } catch {}

  try {
    const sharpMod = await import('sharp');
    const sharp = sharpMod.default || sharpMod;
    if (existingHash !== hash) {
      await sharp(Buffer.from(svgSource), { density: 300 }).resize(3840, 2160).png().toFile(pngAbs);
      await fs.writeFile(hashFile, hash, 'utf8');
    }
    return { ok: true, relPath: pngRel, format: 'png', resolution: '3840x2160', hash, cached: existingHash === hash };
  } catch {}

  if (existingHash !== hash) {
    await fs.writeFile(svgAbs, svgSource, 'utf8');
    await fs.writeFile(hashFile, hash, 'utf8');
  }
  return { ok: true, relPath: svgRel, format: 'svg', resolution: '3840x2160', hash, cached: existingHash === hash };
}

export async function detectLocalCadCli() {
  const result = { kicadCli: false, openscad: false };
  try {
    await execFileAsync('kicad-cli', ['--version'], { timeout: 2000 });
    result.kicadCli = true;
  } catch {}
  try {
    await execFileAsync('openscad', ['--version'], { timeout: 2000 });
    result.openscad = true;
  } catch {}
  return result;
}

/**
 * Render Mermaid/D2/raw SVG input to deterministic 3840x2160 4K asset in docs/assets/4k/.
 */
export async function renderDiagramTo4k(source, options = {}) {
  const rootDir = options.rootDir || process.cwd();
  const slug = String(options.slug || 'diagram-4k').replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
  const altText = String(options.altText || options.title || `4K architecture diagram (${slug})`).trim();
  const isRawSvg = /<svg\b/i.test(String(source || ''));
  const svg = isRawSvg
    ? String(source)
    : renderDeterministic4kSvg({
        title: options.title || slug,
        subtitle: options.subtitle || 'Deterministic 3840x2160 4K Diagram',
        productType: options.productType || 'software',
        nodes: options.nodes || String(source || '').split(/->|\n/).map((s) => s.trim()).filter(Boolean).slice(0, 5),
        kind: options.kind || 'architecture',
      });

  const written = await write4kDiagramToDisk({ rootDir, slug, svg });
  return {
    slug,
    assetPath: written.relPath,
    format: written.format,
    width: 3840,
    height: 2160,
    sha256: written.hash,
    altText,
    cached: written.cached,
  };
}

/**
 * Capture a 4K Retina (3840x2160) annotated screenshot or deterministic SVG callout fallback.
 */
export async function renderAnnotated4kScreenshot(options = {}) {
  const rootDir = options.rootDir || process.cwd();
  const slug = String(options.slug || 'annotated-4k').replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
  const altText = String(options.altText || `Annotated 4K troubleshooting screenshot (${slug})`).trim();

  if (options.url) {
    const { crawlUiWalkthrough } = await import('./ui-crawler.mjs');
    const crawled = await crawlUiWalkthrough({
      url: options.url,
      rootDir,
      slug,
      hd4k: true,
      steps: options.steps || [],
    });
    if (crawled?.ok) {
      return {
        ok: true,
        slug,
        assetPath: crawled.screenshotRel,
        format: 'png',
        width: 3840,
        height: 2160,
        altText,
      };
    }
  }

  // Deterministic offline SVG callout fallback
  const fallback = await renderDiagramTo4k('', {
    rootDir,
    slug,
    title: options.title || 'Troubleshooting 4K Annotated Capture',
    subtitle: 'Offline 3840x2160 Callout Fallback',
    nodes: options.callouts || ['1. Inspect Status', '2. Check Logs', '3. Apply Fix', '4. Verify 200 OK'],
    kind: 'diagnostic',
    altText,
  });
  return { ok: true, ...fallback };
}

/**
 * Optional local KiCad CLI / OpenSCAD 4K hardware renderer.
 */
export async function renderHardwareCadTo4k(options = {}) {
  const tools = await detectLocalCadCli();
  const rootDir = options.rootDir || process.cwd();
  const slug = String(options.slug || 'hardware-cad-4k').replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
  if (tools.kicadCli && options.pcbPath) {
    const outSvg = path.join(path.resolve(rootDir), 'docs', 'assets', '4k', `${slug}.svg`);
    await fs.mkdir(path.dirname(outSvg), { recursive: true });
    try {
      await execFileAsync('kicad-cli', ['pcb', 'export', 'svg', '-o', outSvg, options.pcbPath], { timeout: 10000 });
      return { ok: true, tool: 'kicad-cli', assetPath: `docs/assets/4k/${slug}.svg`, width: 3840, height: 2160 };
    } catch {}
  }
  const fallback = await renderDiagramTo4k('', {
    rootDir,
    slug,
    title: options.title || 'Hardware Pinout & Enclosure 4K',
    productType: 'hardware',
    nodes: ['Power Rail', 'MCU Core', 'Protection LOTO', 'Sensor Bus'],
    kind: 'hardware',
    altText: options.altText || 'Hardware PCB and pinout 4K diagram',
  });
  return { ok: true, tool: 'deterministic-svg', ...fallback };
}
