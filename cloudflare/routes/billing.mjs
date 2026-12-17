import { normalizeStrictWsSlug } from './rbac.mjs';
import { appendAuditLedger } from '../../src/engine/d1-ledger.mjs';

export const PLAN_MATRIX = {
  trial: {
    id: 'trial',
    label: '15-Day Trial',
    rank: 1,
    maxWorkspaces: 1,
    maxSeats: 2,
    unlimitedPaidSeats: false,
    usdPerSeat: 0,
    inrPerSeat: 0,
    features: ['14-guide-engine', 'rubric-100', 'software-custom-blocks', 'deterministic-4k-svg', 'mdx-html-export'],
  },
  starter: {
    id: 'starter',
    label: 'Starter',
    rank: 1,
    maxWorkspaces: 3,
    maxSeats: Infinity,
    unlimitedPaidSeats: true,
    usdPerSeat: 39,
    inrPerSeat: 3299,
    features: ['14-guide-engine', 'rubric-100', 'blocks-software-catalog-custom', 'deterministic-4k-svg', 'pdf-llms-txt', 'github-pr-webhooks'],
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    rank: 2,
    maxWorkspaces: 15,
    maxSeats: Infinity,
    unlimitedPaidSeats: true,
    usdPerSeat: 99,
    inrPerSeat: 8299,
    features: ['all-4-blocks-hardware-kicad', 'workers-ai-visuals', 'playwright-4k-screenshots', 'docx-llms-full-mcp-attestation', 'byok-jira-linear', '5-role-rbac'],
  },
  scale: {
    id: 'scale',
    label: 'Scale',
    rank: 3,
    maxWorkspaces: Infinity,
    maxSeats: Infinity,
    unlimitedPaidSeats: true,
    usdPerSeat: 249,
    inrPerSeat: 20999,
    features: ['unlimited-workspaces', '7-role-rbac', 'd1-audit-ledger', 'custom-domains-whitelabel', 'gst-itc-tax-filing-exports', 'sso'],
  },
};

export function getPlanConfig(planId = 'trial') {
  const key = String(planId || 'trial').toLowerCase();
  return PLAN_MATRIX[key] || PLAN_MATRIX.trial;
}

export const COUNTRY_TAX_MATRIX = {
  IN: { label: 'India (18% GST)', rate: 0.18, taxName: 'GST (18% · SAC 998314)' },
  GB: { label: 'United Kingdom (20% VAT)', rate: 0.20, taxName: 'UK VAT (20%)' },
  DE: { label: 'Germany (19% VAT)', rate: 0.19, taxName: 'EU VAT (19%)' },
  FR: { label: 'France (20% VAT)', rate: 0.20, taxName: 'EU VAT (20%)' },
  NL: { label: 'Netherlands (21% VAT)', rate: 0.21, taxName: 'EU VAT (21%)' },
  SG: { label: 'Singapore (9% GST)', rate: 0.09, taxName: 'SG GST (9%)' },
  AU: { label: 'Australia (10% GST)', rate: 0.10, taxName: 'AU GST (10%)' },
  AE: { label: 'UAE (5% VAT)', rate: 0.05, taxName: 'UAE VAT (5%)' },
  CA: { label: 'Canada (13% HST)', rate: 0.13, taxName: 'CA HST (13%)' },
  US: { label: 'United States (8.25% Sales Tax)', rate: 0.0825, taxName: 'US Sales Tax (8.25%)' },
  ROW: { label: 'Rest of World / B2B Reverse Charge (0%)', rate: 0, taxName: 'Export / Reverse Charge (0%)' },
};

export function calculatePricingBreakdown({
  plan = 'starter',
  seats = 1,
  billingCycle = 'monthly',
  currency = 'USD',
  countryCode = '',
  gstin = '',
  intraState = false,
} = {}) {
  const cleanPlan = String(plan || '').toLowerCase();
  if (!['starter', 'pro', 'scale'].includes(cleanPlan)) {
    return { ok: false, error: 'Plan must be starter, pro, or scale.' };
  }
  const seatCount = Math.max(1, Math.floor(Number(seats) || 1));
  const cycle = String(billingCycle || 'monthly').toLowerCase() === 'annual' ? 'annual' : 'monthly';
  const cur = String(currency || 'USD').toUpperCase() === 'INR' ? 'INR' : 'USD';
  const cfg = PLAN_MATRIX[cleanPlan];
  const unitMonthly = cur === 'INR' ? cfg.inrPerSeat : cfg.usdPerSeat;
  const months = cycle === 'annual' ? 12 : 1;
  const discountRate = cycle === 'annual' ? 0.2 : 0;
  const rawSubtotal = unitMonthly * seatCount * months;
  const discountAmount = Math.round(rawSubtotal * discountRate);
  const subtotal = rawSubtotal - discountAmount;

  const cc = String(countryCode || (cur === 'INR' ? 'IN' : 'ROW')).toUpperCase();
  const taxCfg = COUNTRY_TAX_MATRIX[cc] || COUNTRY_TAX_MATRIX.ROW;

  if (cur === 'INR') {
    const rate = cc === 'IN' ? 0.18 : taxCfg.rate;
    const gstAmount = Math.round(subtotal * rate);
    const cgst = intraState && cc === 'IN' ? Math.round(gstAmount / 2) : 0;
    const sgst = intraState && cc === 'IN' ? gstAmount - cgst : 0;
    const igst = intraState && cc === 'IN' ? 0 : gstAmount;
    const totalAmount = subtotal + gstAmount;
    return {
      ok: true,
      plan: cleanPlan,
      planLabel: cfg.label,
      seats: seatCount,
      billingCycle: cycle,
      currency: 'INR',
      countryCode: cc,
      taxLabel: cc === 'IN' ? 'GST (18% · SAC 998314)' : taxCfg.taxName,
      sacCode: '998314',
      gstRate: rate,
      gstin: String(gstin || '').trim().toUpperCase().slice(0, 20),
      unitMonthly,
      months,
      discountRate,
      discountAmount,
      subtotal,
      gstAmount,
      cgst,
      sgst,
      igst,
      totalAmount,
      amountMinor: Math.round(totalAmount * 100),
    };
  }

  const taxAmount = Math.round(subtotal * taxCfg.rate * 100) / 100;
  const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;
  return {
    ok: true,
    plan: cleanPlan,
    planLabel: cfg.label,
    seats: seatCount,
    billingCycle: cycle,
    currency: 'USD',
    countryCode: cc,
    taxLabel: taxCfg.taxName,
    sacCode: '998314',
    gstRate: taxCfg.rate,
    gstin: String(gstin || '').trim().toUpperCase().slice(0, 20),
    unitMonthly,
    months,
    discountRate,
    discountAmount,
    subtotal,
    gstAmount: taxAmount,
    cgst: 0,
    sgst: 0,
    igst: 0,
    totalAmount,
    amountMinor: Math.round(totalAmount * 100),
  };
}

export function checkWorkspaceCreationLimit({ plan = 'trial', currentClientWorkspaceCount = 0 } = {}) {
  const cfg = getPlanConfig(plan);
  const count = Math.max(0, Number(currentClientWorkspaceCount) || 0);
  if (Number.isFinite(cfg.maxWorkspaces) && count >= cfg.maxWorkspaces) {
    const nextPlan = cfg.id === 'trial' || cfg.id === 'starter' ? (cfg.id === 'trial' ? 'starter' : 'pro') : 'scale';
    return {
      allowed: false,
      status: 402,
      payload: {
        ok: false,
        error: 'PAYMENT_REQUIRED',
        code: 'WORKSPACE_LIMIT_REACHED',
        currentPlan: cfg.id,
        requiredPlan: nextPlan,
        currentCount: count,
        maxWorkspaces: cfg.maxWorkspaces,
        feature: 'Create Client Workspace',
        message: `${cfg.label} supports up to ${cfg.maxWorkspaces} client workspace(s). Upgrade to ${nextPlan.toUpperCase()} to add more.`,
        upgradeUrl: `https://techwrittech.com/dashboard?upgrade=${encodeURIComponent(nextPlan)}`,
      },
    };
  }
  return { allowed: true, maxWorkspaces: cfg.maxWorkspaces };
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualHex(a, b) {
  const sa = String(a || '').toLowerCase();
  const sb = String(b || '').toLowerCase();
  if (!sa || sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i += 1) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

export async function computeHmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(secret || '')),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(String(message || '')));
  return toHex(sig);
}

export async function createCheckoutSession({ body = {}, env = {}, kvGetJson, kvPutJson } = {}) {
  const wsCheck = normalizeStrictWsSlug(body.wsSlug || body.workspaceSlug || 'default');
  if (!wsCheck.ok) {
    return { status: 400, payload: { ok: false, code: wsCheck.code, error: wsCheck.error } };
  }
  const calc = calculatePricingBreakdown({
    plan: body.plan || 'starter',
    seats: body.seats || 1,
    billingCycle: body.billingCycle || 'monthly',
    currency: body.currency || 'USD',
    countryCode: body.countryCode || '',
    gstin: body.gstin || '',
    intraState: Boolean(body.intraState),
  });
  if (!calc.ok) {
    return { status: 400, payload: { ok: false, code: 'INVALID_PLAN', error: calc.error } };
  }

  const receipt = `dk_${wsCheck.wsSlug}_${Date.now().toString(36)}`;

  if (calc.currency === 'INR') {
    if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
      const auth = btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`);
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: calc.amountMinor,
          currency: 'INR',
          receipt,
          notes: {
            wsSlug: wsCheck.wsSlug,
            plan: calc.plan,
            seats: String(calc.seats),
            billingCycle: calc.billingCycle,
            gstin: calc.gstin,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          status: 502,
          payload: { ok: false, code: 'PAYMENT_PROVIDER_ERROR', error: 'Razorpay order creation failed.' },
        };
      }
      return {
        status: 200,
        payload: {
          ok: true,
          mode: 'live',
          provider: 'razorpay',
          wsSlug: wsCheck.wsSlug,
          orderId: data.id,
          keyId: env.RAZORPAY_KEY_ID,
          amountPaise: calc.amountMinor,
          currency: 'INR',
          breakdown: calc,
        },
      };
    }

    return {
      status: 200,
      payload: {
        ok: true,
        mode: 'simulated',
        provider: 'razorpay',
        wsSlug: wsCheck.wsSlug,
        orderId: `order_sim_${receipt}`,
        keyId: 'rzp_test_simulated',
        amountPaise: calc.amountMinor,
        currency: 'INR',
        breakdown: calc,
      },
    };
  }

  // USD -> Stripe Checkout Session
  if (env.STRIPE_SECRET_KEY) {
    const params = new URLSearchParams({
      mode: 'payment',
      success_url: `https://techwrittech.com/dashboard?billing=success&ws=${encodeURIComponent(wsCheck.wsSlug)}`,
      cancel_url: `https://techwrittech.com/dashboard?billing=cancelled&ws=${encodeURIComponent(wsCheck.wsSlug)}`,
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][product_data][name]': `DocKernel ${calc.planLabel} (${calc.billingCycle})`,
      'line_items[0][price_data][unit_amount]': String(Math.round((calc.subtotal / calc.seats) * 100)),
      'line_items[0][quantity]': String(calc.seats),
      'metadata[wsSlug]': wsCheck.wsSlug,
      'metadata[plan]': calc.plan,
      'metadata[seats]': String(calc.seats),
      'metadata[billingCycle]': calc.billingCycle,
    });
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        status: 502,
        payload: { ok: false, code: 'PAYMENT_PROVIDER_ERROR', error: 'Stripe checkout session creation failed.' },
      };
    }
    return {
      status: 200,
      payload: {
        ok: true,
        mode: 'live',
        provider: 'stripe',
        wsSlug: wsCheck.wsSlug,
        sessionId: data.id,
        checkoutUrl: data.url,
        amountCents: calc.amountMinor,
        currency: 'USD',
        breakdown: calc,
      },
    };
  }

  return {
    status: 200,
    payload: {
      ok: true,
      mode: 'simulated',
      provider: 'stripe',
      wsSlug: wsCheck.wsSlug,
      sessionId: `cs_test_${receipt}`,
      checkoutUrl: `/dashboard?billing=simulated_success&ws=${encodeURIComponent(wsCheck.wsSlug)}&plan=${calc.plan}&seats=${calc.seats}`,
      amountCents: calc.amountMinor,
      currency: 'USD',
      breakdown: calc,
    },
  };
}

async function provisionPaidSubscription({
  wsSlug,
  plan,
  seats,
  billingCycle,
  currency,
  amountMinor,
  paymentProvider,
  providerRef,
  gstin = '',
  env = {},
  kvGetJson,
  kvPutJson,
}) {
  const cleanPlan = ['starter', 'pro', 'scale'].includes(String(plan).toLowerCase())
    ? String(plan).toLowerCase()
    : 'starter';
  const cycle = String(billingCycle || 'monthly').toLowerCase() === 'annual' ? 'annual' : 'monthly';
  const days = cycle === 'annual' ? 365 : 30;
  const nowIso = new Date().toISOString();
  const periodEnd = new Date(Date.now() + days * 86400000).toISOString();
  const seatCount = Math.max(1, Number(seats) || 1);

  const stateKey = `ws_state:${wsSlug}`;
  const existingState = (await kvGetJson(env, stateKey, {})) || {};
  const nextState = {
    ...existingState,
    plan: cleanPlan,
    seatsPurchased: seatCount,
    subscriptionStatus: 'active',
    billingCycle: cycle,
    currentPeriodEnd: periodEnd,
    paymentProvider,
    updatedAt: nowIso,
  };
  await kvPutJson(env, stateKey, nextState);

  const calc = calculatePricingBreakdown({
    plan: cleanPlan,
    seats: seatCount,
    billingCycle: cycle,
    currency: currency || 'USD',
    gstin,
  });

  const invoiceNo = `DK-INV-${new Date().getUTCFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const invoice = {
    invoiceNo,
    wsSlug,
    status: 'PAID',
    plan: cleanPlan,
    seats: seatCount,
    billingCycle: cycle,
    currency: calc.currency,
    sacCode: '998314',
    subtotal: calc.subtotal,
    gstAmount: calc.gstAmount,
    totalAmount: calc.totalAmount,
    amountMinor: amountMinor || calc.amountMinor,
    gstin: calc.gstin,
    paymentProvider,
    providerRef,
    paidAt: nowIso,
  };

  const billingKey = `ws_billing:${wsSlug}`;
  const existingBilling = (await kvGetJson(env, billingKey, { invoices: [] })) || { invoices: [] };
  const invoices = Array.isArray(existingBilling.invoices) ? existingBilling.invoices : [];
  invoices.unshift(invoice);
  await kvPutJson(env, billingKey, { ...existingBilling, invoices: invoices.slice(0, 100) });

  await appendAuditLedger({
    wsSlug,
    category: 'billing',
    actorRole: 'System',
    action: `subscription:paid:${cleanPlan}`,
    details: { invoiceNo, seats: seatCount, currency: calc.currency, paymentProvider },
    env,
    kvGetJson,
    kvPutJson,
  });

  return { state: nextState, invoice };
}

export async function verifyRazorpayWebhook({ rawBody = '', signatureHeader = '', env = {}, kvGetJson, kvPutJson } = {}) {
  const secret = String(env.RAZORPAY_WEBHOOK_SECRET || '');
  if (!secret || !signatureHeader) {
    return { status: 401, payload: { ok: false, code: 'INVALID_WEBHOOK_SIGNATURE', error: 'Missing Razorpay signature or secret.' } };
  }
  const expected = await computeHmacSha256Hex(secret, rawBody);
  if (!timingSafeEqualHex(expected, signatureHeader.trim())) {
    return { status: 401, payload: { ok: false, code: 'INVALID_WEBHOOK_SIGNATURE', error: 'Invalid Razorpay webhook signature.' } };
  }

  const event = JSON.parse(rawBody || '{}');
  const eventType = String(event.event || '');
  const paymentEntity = event.payload?.payment?.entity || event.payload?.subscription?.entity || {};
  const eventId = String(event.id || paymentEntity.id || '');

  if (eventId) {
    const seen = await kvGetJson(env, `billing_evt:${eventId}`, null);
    if (seen) return { status: 200, payload: { ok: true, duplicate: true, eventId } };
    await kvPutJson(env, `billing_evt:${eventId}`, { processedAt: new Date().toISOString() });
  }

  if (!['payment.captured', 'subscription.charged'].includes(eventType)) {
    return { status: 200, payload: { ok: true, ignored: true, event: eventType } };
  }

  const notes = paymentEntity.notes || {};
  const wsCheck = normalizeStrictWsSlug(notes.wsSlug || 'default');
  const wsSlug = wsCheck.ok ? wsCheck.wsSlug : 'default';
  const res = await provisionPaidSubscription({
    wsSlug,
    plan: notes.plan || 'starter',
    seats: notes.seats || 1,
    billingCycle: notes.billingCycle || 'monthly',
    currency: 'INR',
    amountMinor: paymentEntity.amount,
    paymentProvider: 'razorpay',
    providerRef: paymentEntity.id || eventId,
    gstin: notes.gstin || '',
    env,
    kvGetJson,
    kvPutJson,
  });

  return { status: 200, payload: { ok: true, provider: 'razorpay', wsSlug, ...res } };
}

export async function verifyStripeWebhook({ rawBody = '', signatureHeader = '', env = {}, kvGetJson, kvPutJson } = {}) {
  const secret = String(env.STRIPE_WEBHOOK_SECRET || '');
  if (!secret || !signatureHeader) {
    return { status: 401, payload: { ok: false, code: 'INVALID_WEBHOOK_SIGNATURE', error: 'Missing Stripe signature or secret.' } };
  }
  const parts = Object.fromEntries(
    String(signatureHeader).split(',').map((kv) => kv.trim().split('=')).filter((p) => p.length === 2)
  );
  const ts = Number(parts.t);
  const v1 = parts.v1;
  if (!Number.isFinite(ts) || !v1) {
    return { status: 401, payload: { ok: false, code: 'INVALID_WEBHOOK_SIGNATURE', error: 'Malformed Stripe signature header.' } };
  }
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) {
    return { status: 401, payload: { ok: false, code: 'INVALID_WEBHOOK_SIGNATURE', error: 'Expired Stripe webhook timestamp.' } };
  }
  const expected = await computeHmacSha256Hex(secret, `${ts}.${rawBody}`);
  if (!timingSafeEqualHex(expected, v1)) {
    return { status: 401, payload: { ok: false, code: 'INVALID_WEBHOOK_SIGNATURE', error: 'Invalid Stripe webhook signature.' } };
  }

  const event = JSON.parse(rawBody || '{}');
  const eventType = String(event.type || '');
  const eventId = String(event.id || '');
  if (eventId) {
    const seen = await kvGetJson(env, `billing_evt:${eventId}`, null);
    if (seen) return { status: 200, payload: { ok: true, duplicate: true, eventId } };
    await kvPutJson(env, `billing_evt:${eventId}`, { processedAt: new Date().toISOString() });
  }

  if (!['checkout.session.completed', 'invoice.paid'].includes(eventType)) {
    return { status: 200, payload: { ok: true, ignored: true, event: eventType } };
  }

  const obj = event.data?.object || {};
  const meta = obj.metadata || {};
  const wsCheck = normalizeStrictWsSlug(meta.wsSlug || 'default');
  const wsSlug = wsCheck.ok ? wsCheck.wsSlug : 'default';
  const res = await provisionPaidSubscription({
    wsSlug,
    plan: meta.plan || 'starter',
    seats: meta.seats || 1,
    billingCycle: meta.billingCycle || 'monthly',
    currency: String(obj.currency || 'USD').toUpperCase(),
    amountMinor: obj.amount_total || obj.amount_paid,
    paymentProvider: 'stripe',
    providerRef: obj.id || eventId,
    gstin: meta.gstin || '',
    env,
    kvGetJson,
    kvPutJson,
  });

  return { status: 200, payload: { ok: true, provider: 'stripe', wsSlug, ...res } };
}

export async function getBillingStatus({ wsSlug = 'default', userEmail = '', env = {}, kvGetJson } = {}) {
  const wsCheck = normalizeStrictWsSlug(wsSlug);
  if (!wsCheck.ok) {
    return { status: 400, payload: { ok: false, code: wsCheck.code, error: wsCheck.error } };
  }
  const state = (await kvGetJson(env, `ws_state:${wsCheck.wsSlug}`, null)) || { plan: 'trial', seatsPurchased: 2 };
  const billing = (await kvGetJson(env, `ws_billing:${wsCheck.wsSlug}`, { invoices: [] })) || { invoices: [] };
  const wsListKey = userEmail ? `ws_list:${String(userEmail).trim().toLowerCase()}` : 'ws_list';
  const wsList = (await kvGetJson(env, wsListKey, [])) || [];
  const clientWorkspaceCount = Array.isArray(wsList) ? wsList.filter((w) => w.slug !== 'default').length : 0;
  const cfg = getPlanConfig(state.plan || 'trial');

  return {
    status: 200,
    payload: {
      ok: true,
      wsSlug: wsCheck.wsSlug,
      plan: cfg.id,
      planLabel: cfg.label,
      subscriptionStatus: state.subscriptionStatus || (cfg.id === 'trial' ? 'trialing' : 'active'),
      seatsPurchased: Number(state.seatsPurchased || cfg.maxSeats || 1),
      unlimitedPaidSeats: cfg.unlimitedPaidSeats,
      billingCycle: state.billingCycle || 'monthly',
      currentPeriodEnd: state.currentPeriodEnd || null,
      clientWorkspaceCount,
      maxWorkspaces: Number.isFinite(cfg.maxWorkspaces) ? cfg.maxWorkspaces : null,
      unlimitedWorkspaces: !Number.isFinite(cfg.maxWorkspaces),
      invoices: Array.isArray(billing.invoices) ? billing.invoices : [],
      planMatrix: Object.values(PLAN_MATRIX).map((p) => ({
        id: p.id,
        label: p.label,
        usdPerSeat: p.usdPerSeat,
        inrPerSeat: p.inrPerSeat,
        maxWorkspaces: Number.isFinite(p.maxWorkspaces) ? p.maxWorkspaces : null,
        unlimitedPaidSeats: p.unlimitedPaidSeats,
      })),
    },
  };
}
