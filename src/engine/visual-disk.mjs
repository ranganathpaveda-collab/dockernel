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
