/**
 * DocKernel Old Doc / Product Roadmap -> Gap Auditor & Documentation Plan Generator
 */
(function () {
  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function initRoadmapPlanner() {
    const fileIn = document.getElementById('roadmapFileInput');
    const textIn = document.getElementById('roadmapTextInput');
    const btnPlan = document.getElementById('btnBuildDocPlan');
    const btnApply = document.getElementById('btnApplyDocPlan');
    const outList = document.getElementById('docPlanResultList');
    if (!btnPlan || !outList) return;

    let loadedFileName = 'product-roadmap.md';
    let lastPlan = [];
    let lastAudit = null;

    fileIn?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      loadedFileName = f.name;
      if (textIn) textIn.value = await f.text();
    });

    btnPlan.addEventListener('click', async () => {
      const content = textIn?.value.trim() || 'v2.5 Roadmap: POST /v1/pay legacy migration, OAuth2 SSO, Razorpay webhooks, SOC2 audit logs.';
      const wsSlug = new URLSearchParams(window.location.search).get('ws') || 'default';
      outList.innerHTML = '<div style="font-size:11px;color:#a5f3fc;">Auditing old doc / roadmap against live routes &amp; env vars...</div>';
      try {
        const r = await fetch(`/api/workspace/plan-from-doc?ws=${encodeURIComponent(wsSlug)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: loadedFileName, content, wsSlug }),
        });
        const d = await r.json();
        lastPlan = d.plan || [];
        lastAudit = d.audit || null;

        let html = '';
        if (lastAudit) {
          const scoreColor = lastAudit.score >= 85 ? '#6ee7b7' : lastAudit.score >= 65 ? '#fde047' : '#fca5a5';
          html += `
            <div id="docAuditSummary" style="padding:8px;border-radius:8px;background:rgba(15,23,42,0.92);border:1px solid #334155;margin-bottom:8px;font-size:11px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                <strong style="color:#ecfeff;">Gap &amp; Contradiction Audit</strong>
                <span style="color:${scoreColor};font-weight:800;">Readiness: ${lastAudit.score}/100</span>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;color:#cbd5e1;">
                <span>Stale Routes: <strong style="color:#fca5a5;">${(lastAudit.staleOrRemovedRoutes || []).length}</strong></span>
                <span>Undocumented: <strong style="color:#fde047;">${(lastAudit.undocumentedRoutes || []).length}</strong></span>
                <span>Missing Env: <strong style="color:#a5f3fc;">${(lastAudit.missingEnvVars || []).length}</strong></span>
              </div>
            </div>`;

          if ((lastAudit.contradictions || []).length) {
            html += `<div style="font-size:10px;font-weight:700;color:#94a3b8;text-transform:uppercase;margin:6px 0 4px;">Contradictions &amp; Gaps</div>`;
            html += lastAudit.contradictions.map((c) => {
              const badgeColor = c.severity === 'CRITICAL' ? '#fca5a5' : c.severity === 'HIGH' ? '#fde047' : '#a5f3fc';
              return `
                <div style="padding:6px 8px;border-radius:8px;background:#040711;border:1px solid #1e293b;margin-bottom:4px;font-size:11px;">
                  <span style="color:${badgeColor};font-weight:800;">[${escHtml(c.severity)}]</span>
                  <span style="color:#e2e8f0;"> ${escHtml(c.message)}</span>
                  <div style="color:#64748b;font-size:10px;margin-top:2px;">Target: <code>${escHtml(c.targetDoc)}</code></div>
                </div>`;
            }).join('');
          }

          if ((lastAudit.patchBlocks || []).length) {
            html += `<div style="font-size:10px;font-weight:700;color:#94a3b8;text-transform:uppercase;margin:8px 0 4px;">Auto-Generated Upgrade Patches</div>`;
            html += lastAudit.patchBlocks.map((p, idx) => `
              <div style="padding:6px 8px;border-radius:8px;background:#040711;border:1px solid #1e3a5f;margin-bottom:5px;font-size:11px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong style="color:#a5f3fc;">${escHtml(p.title)}</strong>
                  <button type="button" class="btn btn-sm btn-apply-patch" data-patch-idx="${idx}" style="padding:2px 8px;font-size:10px;">Apply Patch</button>
                </div>
                <div style="color:#94a3b8;font-size:10px;margin-top:2px;">Target: <code>${escHtml(p.targetDoc)}</code></div>
              </div>
            `).join('');
          }
        }

        html += `<div style="display:flex;justify-content:space-between;align-items:center;margin:8px 0 4px;">
          <span style="font-size:10px;font-weight:700;color:#94a3b8;text-transform:uppercase;">Prioritized Doc Plan</span>
          <button type="button" id="btnOpenExecutivePlan" class="btn btn-sm btn-primary" style="font-size:10px;padding:3px 10px;">View Branded Plan &bull; Review &amp; Share</button>
        </div>`;
        html += lastPlan.map((item) => `
          <div style="padding:6px 8px;border-radius:8px;background:#040711;border:1px solid #1e293b;margin-bottom:5px;font-size:11px;">
            <div style="display:flex;justify-content:space-between;gap:6px;">
              <strong style="color:#ecfeff;">${escHtml(item.title)}</strong>
              <span style="color:#6ee7b7;font-weight:700;">${escHtml(item.priority)} &bull; ${escHtml(item.status)}</span>
            </div>
            <div style="color:#94a3b8;margin-top:2px;"><code>${escHtml(item.guide)}</code> &mdash; ${escHtml(item.reason)}</div>
          </div>
        `).join('');

        outList.innerHTML = html;

        document.getElementById('btnOpenExecutivePlan')?.addEventListener('click', () => {
          openExecutivePlanModal({ fileName: loadedFileName, plan: lastPlan, audit: lastAudit, wsSlug });
        });

        outList.querySelectorAll('.btn-apply-patch').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-patch-idx'));
            const patch = lastAudit?.patchBlocks?.[idx];
            const editor = document.getElementById('editorArea');
            if (!patch || !editor) return;
            editor.value = `${editor.value.trimEnd()}\n\n${patch.mdx.trim()}\n`;
            editor.dispatchEvent(new Event('input', { bubbles: true }));
            btn.textContent = 'Applied ✓';
          });
        });

        btnApply?.classList.remove('hidden');
      } catch {
        outList.innerHTML = '<div style="font-size:11px;color:#fca5a5;">Unable to analyze roadmap.</div>';
      }
    });

    document.getElementById('btnPromisedVsDelivered')?.addEventListener('click', async () => {
      const promisedContent = textIn?.value.trim() || 'OAuth2 Google SSO Login\nPOST /v2/checkout Razorpay Webhook\n2/2 Multi-Signer Compliance Lock\n401/402 Troubleshooting Matrix';
      const wsSlug = new URLSearchParams(window.location.search).get('ws') || 'default';
      outList.innerHTML = '<div style="font-size:11px;color:#a5f3fc;">Running Promised vs Delivered Gap Analysis...</div>';
      try {
        const r = await fetch(`/api/workspace/promised-vs-delivered?ws=${encodeURIComponent(wsSlug)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ wsSlug, promisedContent }),
        });
        const d = await r.json();
        const gaps = d.gaps || [];
        let html = `
          <div id="promisedDeliveredSummary" style="padding:8px;border-radius:8px;background:rgba(15,23,42,0.92);border:1px solid #334155;margin-bottom:8px;font-size:11px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="color:#ecfeff;">Promised vs Delivered Scorecard</strong>
              <span style="color:#6ee7b7;font-weight:800;">Delivery: ${d.deliveryScore}% (${d.deliveredCount}/${d.promisedCount})</span>
            </div>
            <div style="color:#94a3b8;margin-top:3px;">Gaps to Close: <strong style="color:#fde047;">${d.gapCount}</strong> &bull; Open Client Requests: <strong>${d.openClientRequests}</strong></div>
          </div>`;

        html += gaps.map((g, idx) => {
          const stColor = g.status === 'DELIVERED' ? '#6ee7b7' : g.status === 'PARTIAL_GAP' ? '#fde047' : '#fca5a5';
          return `
            <div style="padding:7px 8px;border-radius:8px;background:#040711;border:1px solid #1e293b;margin-bottom:6px;font-size:11px;">
              <div style="display:flex;justify-content:space-between;gap:6px;">
                <strong style="color:#ecfeff;">${escHtml(g.promised)}</strong>
                <span style="color:${stColor};font-weight:800;">${escHtml(g.status)}</span>
              </div>
              <div style="color:#94a3b8;font-size:10px;margin:3px 0 6px;">Target: <code>${escHtml(g.targetDoc)}</code></div>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm btn-primary btn-pvd-ai" data-gap-idx="${idx}" style="font-size:10px;padding:2px 8px;">1-Click Fix with AI</button>
                <button type="button" class="btn btn-sm btn-pvd-code" data-gap-idx="${idx}" style="font-size:10px;padding:2px 8px;">Fix in Code &amp; Sync</button>
                <button type="button" class="btn btn-sm btn-pvd-edit" data-gap-idx="${idx}" style="font-size:10px;padding:2px 8px;">Edit Inline</button>
              </div>
              <pre id="pvdCodeOut-${idx}" class="hidden" style="margin-top:6px;padding:6px;border-radius:6px;background:#070b18;color:#a5f3fc;font-size:10px;white-space:pre-wrap;"></pre>
            </div>`;
        }).join('');
        outList.innerHTML = html;

        outList.querySelectorAll('.btn-pvd-ai').forEach((btn) => {
          btn.addEventListener('click', () => {
            const g = gaps[Number(btn.getAttribute('data-gap-idx'))];
            const editor = document.getElementById('editorArea');
            if (!g || !editor) return;
            editor.value = `${editor.value.trimEnd()}\n\n${g.aiFixMdx.trim()}\n`;
            editor.dispatchEvent(new Event('input', { bubbles: true }));
            btn.textContent = 'AI Fixed ✓';
          });
        });
        outList.querySelectorAll('.btn-pvd-code').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-gap-idx'));
            const g = gaps[idx];
            const pre = document.getElementById(`pvdCodeOut-${idx}`);
            if (g && pre) {
              pre.textContent = g.codeSyncSnippet;
              pre.classList.remove('hidden');
            }
          });
        });
        outList.querySelectorAll('.btn-pvd-edit').forEach((btn) => {
          btn.addEventListener('click', () => {
            const editor = document.getElementById('editorArea');
            editor?.focus();
            if (editor) editor.selectionStart = editor.selectionEnd = editor.value.length;
          });
        });
      } catch {
        outList.innerHTML = '<div style="font-size:11px;color:#fca5a5;">Unable to run Promised vs Delivered analysis.</div>';
      }
    });

    btnApply?.addEventListener('click', () => {
      const editor = document.getElementById('editorArea');
      if (!editor || !lastPlan.length) return;
      const auditHeader = lastAudit
        ? `\n> **Audit Readiness:** ${lastAudit.score}/100 · Stale Routes: ${(lastAudit.staleOrRemovedRoutes || []).length} · Undocumented Routes: ${(lastAudit.undocumentedRoutes || []).length} · Missing Env Vars: ${(lastAudit.missingEnvVars || []).length}\n`
        : '';
      const mdx = `---\ntitle: "Documentation Plan (${loadedFileName})"\ngeneratedBy: "DocKernel Gap Auditor"\n---\n\n# Documentation Plan & Gap Audit\n${auditHeader}\n| Priority | Guide | Status | Reason |\n| :--- | :--- | :--- | :--- |\n` +
        lastPlan.map((p) => `| \`${p.priority}\` | \`${p.guide}\` | ${p.status} | ${p.reason} |`).join('\n') + '\n';
      editor.value = mdx;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  function openExecutivePlanModal({ fileName, plan, audit, wsSlug }) {
    let modal = document.getElementById('execPlanModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'execPlanModal';
      modal.className = 'modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      document.body.appendChild(modal);
    }
    const preset = document.getElementById('presetSelect')?.value || 'all-purpose';
    const score = audit?.score ?? 92;
    const p0Count = (plan || []).filter((p) => p.priority === 'P0').length;
    const diagramDef = `flowchart LR\n  A["Code & Spec (${escHtml(fileName)})"] --> B["${p0Count} P0 Guides"]\n  B --> C["Compliance & Review"]\n  C --> D["Approve & Share Portal"]`;
    const rowsHtml = (plan || []).map((p) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;"><strong>${escHtml(p.priority)}</strong></td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;"><strong>${escHtml(p.title)}</strong><div style="font-size:11px;color:#64748b;"><code>${escHtml(p.guide)}</code></div></td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escHtml(p.status)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#475569;">${escHtml(p.reason)}</td>
      </tr>`).join('');

    modal.innerHTML = `
      <div class="modal-card" style="max-width:860px;width:95vw;background:#ffffff;color:#0f172a;border-radius:16px;overflow:hidden;">
        <div class="modal-header" style="background:linear-gradient(135deg,#0f172a,#1e293b);color:#ffffff;padding:16px 20px;display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:12px;">
            <img src="/assets/dockernel-logo.jpg" alt="Company Logo" style="width:42px;height:42px;border-radius:10px;object-fit:cover;border:1px solid rgba(255,255,255,0.25);" />
            <div>
              <h3 style="margin:0;font-size:16px;color:#ffffff;">Executive Documentation Plan &amp; Rollout Brief</h3>
              <div style="font-size:11px;color:#cbd5e1;">Workspace: ${escHtml(wsSlug)} &bull; Preset: ${escHtml(preset)} &bull; Source: ${escHtml(fileName)}</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span id="execPlanStatusBadge" style="padding:4px 10px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:11px;font-weight:800;">PENDING REVIEW</span>
            <button type="button" id="closeExecPlanBtn" class="btn btn-sm" style="background:rgba(255,255,255,0.12);color:#fff;border:1px solid rgba(255,255,255,0.2);">Close</button>
          </div>
        </div>
        <div class="modal-body" style="padding:20px;max-height:72vh;overflow-y:auto;space-y:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;margin-bottom:14px;">
            <div>
              <strong style="font-size:13px;color:#0f172a;">Executive Summary</strong>
              <p style="margin:4px 0 0;font-size:12px;color:#475569;">Automated gap &amp; codebase audit identified <strong>${(plan || []).length} guides</strong> (${p0Count} P0 priority) with an overall readiness score of <strong>${score}/100</strong>.</p>
            </div>
            <div style="text-align:right;font-size:22px;font-weight:900;color:#0f766e;">${score}/100</div>
          </div>
          <div style="margin-bottom:16px;padding:12px;border-radius:10px;border:1px solid #e2e8f0;background:#ffffff;">
            <div style="font-size:11px;font-weight:800;text-transform:uppercase;color:#64748b;margin-bottom:8px;">Documentation Rollout Architecture</div>
            <div id="execPlanDiagram" class="mermaid">${diagramDef}</div>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:12px;text-align:left;">
            <thead>
              <tr style="background:#f1f5f9;color:#475569;font-size:10px;text-transform:uppercase;">
                <th style="padding:8px 10px;">Priority</th>
                <th style="padding:8px 10px;">Guide &amp; File</th>
                <th style="padding:8px 10px;">Action</th>
                <th style="padding:8px 10px;">Rationale</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
        <div class="modal-footer" style="padding:14px 20px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;">
          <div style="display:flex;gap:8px;">
            <button type="button" id="btnPlanMarkReviewed" class="btn btn-sm" style="background:#e0f2fe;color:#0369a1;border:1px solid #bae6fd;font-weight:700;">Mark Reviewed</button>
            <button type="button" id="btnPlanApprove" class="btn btn-sm btn-primary" style="background:#059669;border-color:#059669;color:#fff;font-weight:700;">Approve Plan</button>
          </div>
          <div style="display:flex;gap:8px;">
            <button type="button" id="btnPlanShareLink" class="btn btn-sm" style="border:1px solid #cbd5e1;font-weight:700;">Copy Share Link</button>
            <button type="button" id="btnPlanPrint" class="btn btn-sm" style="border:1px solid #cbd5e1;font-weight:700;">Print / Save PDF</button>
          </div>
        </div>
      </div>`;
    modal.classList.remove('hidden');

    if (typeof window.renderMermaidLite === 'function') {
      try { window.renderMermaidLite(modal); } catch {}
    }

    document.getElementById('closeExecPlanBtn')?.addEventListener('click', () => modal.classList.add('hidden'));
    document.getElementById('btnPlanMarkReviewed')?.addEventListener('click', () => {
      const badge = document.getElementById('execPlanStatusBadge');
      if (badge) {
        badge.textContent = 'REVIEWED ✓';
        badge.style.background = '#dbeafe';
        badge.style.color = '#1e40af';
      }
    });
    document.getElementById('btnPlanApprove')?.addEventListener('click', async () => {
      const badge = document.getElementById('execPlanStatusBadge');
      if (badge) {
        badge.textContent = `APPROVED ✓ (${new Date().toLocaleDateString()})`;
        badge.style.background = '#d1fae5';
        badge.style.color = '#065f46';
      }
      fetch('/api/telemetry/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'usage', action: 'plan_approved', path: `/w/${wsSlug}/plan` }),
      }).catch(() => {});
    });
    document.getElementById('btnPlanShareLink')?.addEventListener('click', async (e) => {
      const shareUrl = `${window.location.origin}/studio?ws=${encodeURIComponent(wsSlug)}&doc=docs/01-overview.mdx`;
      try { await navigator.clipboard.writeText(shareUrl); } catch {}
      e.currentTarget.textContent = 'Link Copied ✓';
    });
    document.getElementById('btnPlanPrint')?.addEventListener('click', () => window.print());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initRoadmapPlanner);
  else initRoadmapPlanner();
})();
