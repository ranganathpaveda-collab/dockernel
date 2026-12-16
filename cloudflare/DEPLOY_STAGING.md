# DocKernel — Cloudflare Staging Deployment Guide

> **Status:** Staged locally (`staging/technical-documentation-os/cloudflare/`). Nothing is pushed to production, and Avana Nanban's `wrangler` configs are completely untouched.

## Files Prepared

- `wrangler.staging.jsonc` — Isolated Cloudflare Worker + Static Assets config (`../public`)
- `staging-worker.mjs` — Routes `/` → `home.html`, `/studio` → `index.html`, `/api/health` → staging health JSON
- `dns-staging-plan.json` — Subdomain map for `dockernel.techwrittech.com`, `studio.techwrittech.com`, and `clients.techwrittech.com`

## When You Are Ready to Deploy to Staging Only

```powershell
cd c:\avana-family-recovery-v3\staging\technical-documentation-os\cloudflare
npx wrangler dev --config wrangler.staging.jsonc
# Or deploy to *.workers.dev / staging subdomain:
npx wrangler deploy --config wrangler.staging.jsonc
```
