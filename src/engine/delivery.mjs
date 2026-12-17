import fs from 'node:fs/promises';
import path from 'node:path';
import { appendAuditEvent } from './governance.mjs';
import { loadOrgPolicy } from './policy-engine.mjs';
import { auditCrossGuideConsistency } from './cross-guide-consistency.mjs';

/**
 * Deliver a versioned client release bundle (`docs/client-release/<version>/`)
 * via configured webhook (Slack/Teams/Client Portal API) and record delivery receipts
 * in `.docos/deliveries.json`. Supports scheduled/on-release delivery.
 * @param {{ rootDir: string, version: string, webhookUrl?: string, schedule?: string, actor?: string }} opts
 */
export async function deliverClientRelease(opts) {
  if (!opts.version || /[\\/]|\.\./.test(opts.version)) {
    throw new Error('Invalid version for client delivery');
  }
  const resolvedRoot = path.resolve(opts.rootDir);
  const policy = await loadOrgPolicy(resolvedRoot);
  const webhookUrl = opts.webhookUrl ?? policy.deliveryWebhookUrl;
  const schedule = opts.schedule ?? policy.deliverySchedule;
  const bundleDir = path.join(resolvedRoot, 'docs', 'client-release', opts.version);

  await fs.access(bundleDir);
  const allBundleFiles = await fs.readdir(bundleDir);
  const selectedSet = Array.isArray(opts.selectedDocs) && opts.selectedDocs.length
    ? new Set(opts.selectedDocs.map((d) => path.basename(String(d))))
    : null;
  const bundleFiles = selectedSet
    ? allBundleFiles.filter((f) => selectedSet.has(f))
    : allBundleFiles;

  const bundleDocsMap = {};
  for (const f of bundleFiles) {
    if (!/\.(md|mdx)$/i.test(f)) continue;
    bundleDocsMap[f] = await fs.readFile(path.join(bundleDir, f), 'utf8').catch(() => '');
  }
  const consistencyReport = auditCrossGuideConsistency(bundleDocsMap, {
    strictConsistency: Boolean(opts.strictConsistency),
    override: Boolean(opts.overrideConsistency),
    overrideRole: opts.actorRole || opts.actor || '',
  });
  if (opts.strictConsistency && !consistencyReport.gatePassed) {
    return {
      ok: false,
      blocked: true,
      gatePassed: false,
      code: 'CONSISTENCY_GATE_FAILED',
      version: opts.version,
      bundleFiles,
      consistencyReport,
    };
  }

  let webhookDelivered = false;
  let webhookStatus = null;
  let webhookError = null;

  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'DOCKERNEL_CLIENT_RELEASE_DELIVERED',
          orgName: policy.orgName,
          version: opts.version,
          schedule,
          files: bundleFiles,
          deliveredAt: new Date().toISOString(),
        }),
      });
      webhookStatus = res.status;
      webhookDelivered = res.ok;
    } catch (err) {
      webhookError = err.message;
    }
  }

  const deliveriesPath = path.join(resolvedRoot, '.docos', 'deliveries.json');
  let history = [];
  try {
    history = JSON.parse(await fs.readFile(deliveriesPath, 'utf8'));
  } catch {
    history = [];
  }

  const receipt = {
    version: opts.version,
    orgName: policy.orgName,
    selectedDocs: selectedSet ? Array.from(selectedSet) : null,
    schedule,
    bundleFiles,
    consistencyReport,
    gatePassed: consistencyReport.gatePassed,
    webhookUrl: webhookUrl || null,
    webhookDelivered,
    webhookStatus,
    webhookError,
    deliveredAt: new Date().toISOString(),
  };

  history.push(receipt);
  await fs.mkdir(path.join(resolvedRoot, '.docos'), { recursive: true });
  await fs.writeFile(deliveriesPath, JSON.stringify(history, null, 2), 'utf8');

  await appendAuditEvent(resolvedRoot, {
    action: 'CLIENT_DELIVERY',
    version: opts.version,
    actor: opts.actor || policy.orgName,
    schedule,
    webhookDelivered,
  });

  return receipt;
}
