import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export async function loadPlaywright() {
  const candidates = [
    'playwright',
    'c:/avana-family-recovery-v3/node_modules/playwright',
  ];
  for (const id of candidates) {
    try {
      return require(id);
    } catch {
      // try next
    }
  }
  return null;
}

async function highlightElement(page, selector) {
  if (!selector) return;
  await page.evaluate((sel) => {
    const prev = document.getElementById('__dockernel_highlight');
    if (prev) prev.remove();
    const el = document.querySelector(sel);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const box = document.createElement('div');
    box.id = '__dockernel_highlight';
    box.style.cssText = `
      position: fixed;
      left: ${Math.max(0, rect.left - 4)}px;
      top: ${Math.max(0, rect.top - 4)}px;
      width: ${rect.width + 8}px;
      height: ${rect.height + 8}px;
      border: 3px solid #ef4444;
      border-radius: 6px;
      box-shadow: 0 0 0 3px rgba(239,68,68,0.25);
      pointer-events: none;
      z-index: 999999;
    `;
    document.body.appendChild(box);
  }, selector);
}

/**
 * Crawl a live web app URL (single screen or multi-step authenticated flow),
 * highlight target elements, capture screenshots into docs/assets/, and generate docs/04-ui-walkthrough.mdx.
 * @param {{ url: string, rootDir: string, slug?: string, steps?: Array<{ action: string, selector?: string, value?: string, label?: string }> }} opts
 */
export async function crawlUiWalkthrough(opts) {
  const pw = await loadPlaywright();
  if (!pw) {
    return {
      ok: false,
      error: 'Playwright is not installed in this environment.',
    };
  }

  const resolvedRoot = path.resolve(opts.rootDir);
  const assetsDir = path.join(resolvedRoot, 'docs', 'assets');
  await fs.mkdir(assetsDir, { recursive: true });

  const slug = (opts.slug || 'app-screen').replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
  const screenshotRel = `docs/assets/${slug}.png`;
  const screenshotAbs = path.join(resolvedRoot, screenshotRel);

  const browser = await pw.chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(opts.url, { waitUntil: 'networkidle', timeout: 20000 });
    await page.screenshot({ path: screenshotAbs, fullPage: false });

    const uiSummary = await page.evaluate(() => {
      const title = document.title || 'Untitled Screen';
      const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
        .map((el) => el.textContent?.trim())
        .filter(Boolean)
        .slice(0, 15);
      const buttons = Array.from(document.querySelectorAll('button, [role="button"]'))
        .map((el) => el.textContent?.trim())
        .filter(Boolean)
        .slice(0, 20);
      const inputs = Array.from(document.querySelectorAll('input, select, textarea'))
        .map((el) => el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name') || el.tagName.toLowerCase())
        .filter(Boolean)
        .slice(0, 20);
      return { title, headings, buttons, inputs };
    });

    const stepCaptures = [];
    const steps = Array.isArray(opts.steps) ? opts.steps : [];
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (step.selector) {
        await highlightElement(page, step.selector);
      }
      const stepFile = `${slug}-step-${i + 1}.png`;
      await page.screenshot({ path: path.join(assetsDir, stepFile), fullPage: false });

      if (step.action === 'click' && step.selector) {
        await page.click(step.selector);
      } else if (step.action === 'fill' && step.selector) {
        await page.fill(step.selector, step.value || '');
      } else if (step.action === 'wait') {
        await page.waitForTimeout(Number(step.value || 400));
      }
      stepCaptures.push({
        stepNumber: i + 1,
        label: step.label || `${step.action} ${step.selector || ''}`.trim(),
        imageRel: `./assets/${stepFile}`,
      });
    }

    const stepsSection = stepCaptures.length
      ? `## Step-by-Step User Flow\n\n` +
        stepCaptures
          .map((s) => `### Step ${s.stepNumber}: ${s.label}\n\n![Step ${s.stepNumber}](${s.imageRel})\n`)
          .join('\n')
      : '';

    const mdxContent = `---
title: "UI Walkthrough — ${uiSummary.title}"
generatedBy: "DocKernel (Playwright Crawler)"
capturedUrl: "${opts.url}"
capturedAt: "${new Date().toISOString()}"
---

# UI Walkthrough: ${uiSummary.title}

> **[VERIFIED UI CAPTURE]** Crawled \`${opts.url}\` in headless Chromium.

![${uiSummary.title}](./assets/${slug}.png)

${stepsSection}

## Discovered Headings
${uiSummary.headings.map((h) => `- ${h}`).join('\n') || '- _None_'}

## Interactive Controls
${uiSummary.buttons.map((b) => `- **Button:** \`${b}\``).join('\n') || '- _None_'}

## Form Inputs & Selectors
${uiSummary.inputs.map((i) => `- **Input:** \`${i}\``).join('\n') || '- _None_'}
`;

    const docRel = 'docs/04-ui-walkthrough.mdx';
    await fs.writeFile(path.join(resolvedRoot, docRel), mdxContent, 'utf8');

    return {
      ok: true,
      url: opts.url,
      screenshotRel,
      stepCount: stepCaptures.length,
      docRel,
      uiSummary,
    };
  } finally {
    await browser.close();
  }
}
