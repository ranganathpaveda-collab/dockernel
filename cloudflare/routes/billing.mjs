import { normalizeStrictWsSlug } from './rbac.mjs';
import { appendAuditLedger } from '../../src/engine/d1-ledger.mjs';

export const PLAN_MATRIX = {
  trial: {
    id: 'trial',
    label: '15-Day Trial',
    rank: 1,
    maxWorkspaces: 1,
    maxSeats: 2,
    includedSeats: 2,
    unlimitedPaidSeats: false,
    usdBase: 0,
    inrBase: 0,
    usdPerSeat: 0,
    inrPerSeat: 0,
    gracePeriodDays: 0,
    features: ['14-guide-engine', 'rubric-100', 'software-custom-blocks', 'deterministic-4k-svg', 'mdx-html-export'],
  },
  starter: {
    id: 'starter',
    label: 'Starter',
    rank: 1,
    maxWorkspaces: 3,
    maxSeats: Infinity,
    includedSeats: 2,
    unlimitedPaidSeats: true,
    usdBase: 99,
    inrBase: 9999,
    usdPerSeat: 49,
    inrPerSeat: 4999,
    gracePeriodDays: 5,
    features: ['14-guide-engine', 'rubric-100', 'blocks-software-catalog-custom', 'deterministic-4k-svg', 'pdf-llms-txt', 'github-pr-webhooks'],
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    rank: 2,
    maxWorkspaces: 15,
    maxSeats: Infinity,
    includedSeats: 5,
    unlimitedPaidSeats: true,
    usdBase: 199,
    inrBase: 19999,
    usdPerSeat: 99,
    inrPerSeat: 9999,
    gracePeriodDays: 7,
    features: ['all-4-blocks-hardware-kicad', 'workers-ai-visuals', 'playwright-4k-screenshots', 'docx-llms-full-mcp-attestation', 'byok-jira-linear', '5-role-rbac'],
  },
  scale: {
    id: 'scale',
    label: 'Scale',
    rank: 3,
    maxWorkspaces: Infinity,
    maxSeats: Infinity,
    includedSeats: 10,
    unlimitedPaidSeats: true,
    usdBase: 499,
    inrBase: 49999,
    usdPerSeat: 199,
    inrPerSeat: 19999,
    gracePeriodDays: 15,
    features: ['unlimited-workspaces', '7-role-rbac', 'd1-audit-ledger', 'custom-domains-whitelabel', 'gst-itc-tax-filing-exports', 'sso'],
  },
};

export function getPlanConfig(planId = 'trial') {
  const key = String(planId || 'trial').toLowerCase();
  return PLAN_MATRIX[key] || PLAN_MATRIX.trial;
}

export function getGracePeriodDays(planId = 'trial') {
  return Number(getPlanConfig(planId).gracePeriodDays || 0);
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

export function resolveGeoTaxSuggestion(rawCountry = '') {
  const code = String(rawCountry || '').trim().toUpperCase();
  const matched = COUNTRY_TAX_MATRIX[code] ? code : 'ROW';
  const cfg = COUNTRY_TAX_MATRIX[matched];
  return {
    ok: true,
    detectedCountry: code || matched,
    countryCode: matched,
    countryLabel: cfg.label,
    suggestedCurrency: matched === 'IN' ? 'INR' : 'USD',
    taxRate: cfg.rate,
    taxLabel: cfg.taxName,
  };
}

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
  const includedSeats = Number(cfg.includedSeats || 1);
  const extraSeats = Math.max(0, seatCount - includedSeats);
  const baseMonthly = cur === 'INR' ? Number(cfg.inrBase ?? cfg.inrPerSeat) : Number(cfg.usdBase ?? cfg.usdPerSeat);
  const extraSeatMonthly = cur === 'INR' ? Number(cfg.inrPerSeat) : Number(cfg.usdPerSeat);
  const unitMonthly = baseMonthly + extraSeats * extraSeatMonthly;
  const months = cycle === 'annual' ? 12 : 1;
  const discountRate = cycle === 'annual' ? 0.2 : 0;
  const rawSubtotal = unitMonthly * months;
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
      baseMonthly,
      extraSeatMonthly,
      includedSeats,
      extraSeats,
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
    baseMonthly,
    extraSeatMonthly,
    includedSeats,
    extraSeats,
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
  const billingMode = String(body.billingMode || 'auto_debit') === 'monthly_invoice' ? 'monthly_invoice' : 'auto_debit';
  const useRazorpay = calc.currency === 'INR' || body.gateway === 'razorpay' || (Boolean(env.RAZORPAY_KEY_ID) && !env.STRIPE_SECRET_KEY);

  if (useRazorpay) {
    if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
      const auth = btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`);
      const rzpNotes = {
        wsSlug: wsCheck.wsSlug,
        plan: calc.plan,
        seats: String(calc.seats),
        billingCycle: calc.billingCycle,
        currency: calc.currency,
        countryCode: calc.countryCode,
        billingMode,
        customerEmail: String(body.customerEmail || body.email || ''),
        gstin: calc.gstin,
      };

      // Monthly Invoice / Pay-Link mode -> Razorpay Payment Link (Cards, UPI, Link, Bank)
      if (billingMode === 'monthly_invoice') {
        const plRes = await fetch('https://api.razorpay.com/v1/payment_links', {
          method: 'POST',
          headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            amount: calc.amountMinor,
            currency: calc.currency,
            description: `DocKernel ${calc.planLabel} (${calc.seats} seats · ${calc.billingCycle})`,
            reference_id: receipt,
            notes: rzpNotes,
            callback_url: `https://techwrittech.com/dashboard?billing=success&ws=${encodeURIComponent(wsCheck.wsSlug)}`,
            callback_method: 'get',
          }),
        });
        const plData = await plRes.json().catch(() => ({}));
        if (!plRes.ok) {
          return { status: 502, payload: { ok: false, code: 'PAYMENT_PROVIDER_ERROR', error: 'Razorpay payment link creation failed.' } };
        }
        return {
          status: 200,
          payload: {
            ok: true,
            mode: 'live',
            provider: 'razorpay',
            billingMode,
            wsSlug: wsCheck.wsSlug,
            paymentLinkId: plData.id,
            paymentLinkUrl: plData.short_url,
            orderId: plData.id,
            keyId: env.RAZORPAY_KEY_ID,
            amountPaise: calc.amountMinor,
            currency: calc.currency,
            breakdown: calc,
          },
        };
      }

      // Auto-Debit Subscription mode -> Razorpay Plan + Subscription (UPI AutoPay, eMandate, Cards)
      if (body.subscription !== false && env.RAZORPAY_ENABLE_SUBSCRIPTIONS !== 'false') {
        const planRes = await fetch('https://api.razorpay.com/v1/plans', {
          method: 'POST',
          headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            period: calc.billingCycle === 'annual' ? 'yearly' : 'monthly',
            interval: 1,
            item: {
              name: `DocKernel ${calc.planLabel} (${calc.countryCode} +Tax)`,
              amount: Math.round(calc.amountMinor / calc.seats),
              currency: calc.currency,
            },
          }),
        }).catch(() => null);
        const planData = planRes?.ok ? await planRes.json().catch(() => ({})) : {};
        if (planData?.id) {
          const subRes = await fetch('https://api.razorpay.com/v1/subscriptions', {
            method: 'POST',
            headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              plan_id: planData.id,
              total_count: calc.billingCycle === 'annual' ? 10 : 120,
              quantity: calc.seats,
              customer_notify: 1,
              notes: rzpNotes,
            }),
          }).catch(() => null);
          const subData = subRes?.ok ? await subRes.json().catch(() => ({})) : {};
          if (subData?.id) {
            return {
              status: 200,
              payload: {
                ok: true,
                mode: 'live',
                provider: 'razorpay',
                billingMode: 'auto_debit',
                wsSlug: wsCheck.wsSlug,
                subscriptionId: subData.id,
                shortUrl: subData.short_url || '',
                orderId: subData.id,
                keyId: env.RAZORPAY_KEY_ID,
                amountPaise: calc.amountMinor,
                currency: calc.currency,
                breakdown: calc,
              },
            };
          }
        }
      }

      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: calc.amountMinor,
          currency: calc.currency,
          receipt,
          notes: rzpNotes,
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
          billingMode,
          wsSlug: wsCheck.wsSlug,
          orderId: data.id,
          keyId: env.RAZORPAY_KEY_ID,
          amountPaise: calc.amountMinor,
          currency: calc.currency,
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
        billingMode,
        wsSlug: wsCheck.wsSlug,
        orderId: `order_sim_${receipt}`,
        subscriptionId: billingMode === 'auto_debit' ? `sub_sim_${receipt}` : '',
        keyId: 'rzp_test_simulated',
        amountPaise: calc.amountMinor,
        currency: calc.currency,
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
    gracePeriodDays: getGracePeriodDays(cleanPlan),
    graceStartedAt: null,
    graceEndsAt: null,
    cancelScheduled: false,
    cancelRequestedAt: null,
    cancelEffectiveAt: null,
    cancelledAt: null,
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
  const nextBillingMs = Date.now() + (cycle === 'annual' ? 365 : 30) * 86400_000;
  await kvPutJson(env, billingKey, {
    ...existingBilling,
    autoRenew: true,
    subscriptionStatus: 'active',
    gracePeriodDays: getGracePeriodDays(cleanPlan),
    graceStartedAt: null,
    graceEndsAt: null,
    cancelScheduled: false,
    cancelRequestedAt: null,
    cancelEffectiveAt: null,
    cancelledAt: null,
    billingMode: existingBilling.billingMode || 'auto_debit',
    plan: cleanPlan,
    seats: seatCount,
    billingCycle: cycle,
    currency: calc.currency,
    nextBillingAt: new Date(nextBillingMs).toISOString(),
    invoices: invoices.slice(0, 100),
  });

  if (env.RESEND_API_KEY && invoice.clientEmail) {
    const receiptUrl = `https://techwrittech.com/api/billing/receipt?ws=${encodeURIComponent(wsSlug)}&invoiceId=${encodeURIComponent(invoiceNo)}`;
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.RESEND_FROM || 'DocKernel Billing <billing@techwrittech.com>',
        to: [invoice.clientEmail],
        subject: `DocKernel Payment Receipt ${invoiceNo} (${calc.currency} ${calc.totalAmount})`,
        html: `<p>Thank you for your payment for <strong>${wsSlug}</strong> (${cleanPlan.toUpperCase()}, ${seatCount} seat(s)).</p><p><a href="${receiptUrl}">View HTML Receipt</a> &bull; <a href="${receiptUrl}&print=1">Download PDF Receipt</a></p>`,
      }),
    }).catch(() => {});
  }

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

  if (['payment.failed', 'subscription.halted', 'subscription.pending', 'invoice.payment_failed'].includes(eventType)) {
    const notes = paymentEntity.notes || {};
    const wsCheck = normalizeStrictWsSlug(notes.wsSlug || 'default');
    const wsSlug = wsCheck.ok ? wsCheck.wsSlug : 'default';
    const stateKey = `ws_state:${wsSlug}`;
    const billingKey = `ws_billing:${wsSlug}`;
    const existingState = (await kvGetJson(env, stateKey, {})) || {};
    const existingBilling = (await kvGetJson(env, billingKey, { invoices: [] })) || { invoices: [] };
    const activePlan = existingState.plan || existingBilling.plan || notes.plan || 'starter';
    const gracePeriodDays = getGracePeriodDays(activePlan);
    const nowIso = new Date().toISOString();
    const graceEndsAt = existingBilling.graceEndsAt || new Date(Date.now() + gracePeriodDays * 86400_000).toISOString();
    const nextStatus = gracePeriodDays > 0 ? 'grace_period' : 'cancelled';

    await kvPutJson(env, stateKey, {
      ...existingState,
      plan: gracePeriodDays > 0 ? activePlan : 'trial',
      subscriptionStatus: nextStatus,
      gracePeriodDays,
      graceStartedAt: existingState.graceStartedAt || nowIso,
      graceEndsAt,
      updatedAt: nowIso,
    });
    await kvPutJson(env, billingKey, {
      ...existingBilling,
      subscriptionStatus: nextStatus,
      gracePeriodDays,
      graceStartedAt: existingBilling.graceStartedAt || nowIso,
      graceEndsAt,
      lastPaymentFailureAt: nowIso,
    });

    if (env.RESEND_API_KEY && notes.clientEmail) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: env.RESEND_FROM || 'DocKernel Billing <billing@techwrittech.com>',
          to: [notes.clientEmail],
          subject: `Action Required: ${gracePeriodDays}-Day Grace Period for ${wsSlug}`,
          html: `<p>Your recent payment for <strong>${wsSlug}</strong> (${String(activePlan).toUpperCase()}) was not received. Your workspace remains active during your <strong>${gracePeriodDays}-day grace period</strong> until <strong>${graceEndsAt}</strong>.</p>`,
        }),
      }).catch(() => {});
    }

    return {
      status: 200,
      payload: { ok: true, provider: 'razorpay', wsSlug, subscriptionStatus: nextStatus, gracePeriodDays, graceEndsAt },
    };
  }

  if (!['payment.captured', 'subscription.charged', 'invoice.paid', 'payment_link.paid'].includes(eventType)) {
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
    currency: paymentEntity.currency || notes.currency || 'INR',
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

export async function cancelWorkspaceSubscription({ wsSlug = 'default', immediate = false, kvGetJson, kvPutJson, env = {} } = {}) {
  const wsCheck = normalizeStrictWsSlug(wsSlug);
  if (!wsCheck.ok) return { status: 400, payload: { ok: false, error: wsCheck.error } };
  const billingKey = `ws_billing:${wsCheck.wsSlug}`;
  const stateKey = `ws_state:${wsCheck.wsSlug}`;
  const existing = (await kvGetJson(env, billingKey, { invoices: [] })) || { invoices: [] };
  const existingState = (await kvGetJson(env, stateKey, {})) || {};
  const activePlan = existingState.plan || existing.plan || 'trial';
  const gracePeriodDays = getGracePeriodDays(activePlan);
  const nowIso = new Date().toISOString();

  // Best-effort Razorpay subscription cancellation at cycle end when live subscriptionId exists
  const rzpSubId = existing.razorpaySubscriptionId || existing.subscriptionId || '';
  if (rzpSubId && !String(rzpSubId).startsWith('sub_sim_') && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
    const auth = btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`);
    await fetch(`https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(rzpSubId)}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ cancel_at_cycle_end: immediate ? 0 : 1 }),
    }).catch(() => {});
  }

  if (!immediate && gracePeriodDays > 0) {
    const cancelEffectiveAt = existing.cancelEffectiveAt || new Date(Date.now() + gracePeriodDays * 86400_000).toISOString();
    await kvPutJson(env, billingKey, {
      ...existing,
      autoRenew: false,
      cancelScheduled: true,
      cancelRequestedAt: existing.cancelRequestedAt || nowIso,
      cancelEffectiveAt,
      gracePeriodDays,
      subscriptionStatus: 'grace_period',
    });
    await kvPutJson(env, stateKey, {
      ...existingState,
      plan: activePlan,
      subscriptionStatus: 'grace_period',
      gracePeriodDays,
      cancelScheduled: true,
      cancelEffectiveAt,
      updatedAt: nowIso,
    });
    return {
      status: 200,
      payload: {
        ok: true,
        wsSlug: wsCheck.wsSlug,
        autoRenew: false,
        cancelScheduled: true,
        subscriptionStatus: 'grace_period',
        gracePeriodDays,
        cancelEffectiveAt,
      },
    };
  }

  await kvPutJson(env, billingKey, {
    ...existing,
    autoRenew: false,
    cancelScheduled: false,
    subscriptionStatus: 'cancelled',
    cancelledAt: nowIso,
  });
  await kvPutJson(env, stateKey, {
    ...existingState,
    plan: 'trial',
    seatsPurchased: 2,
    subscriptionStatus: 'cancelled',
    cancelledAt: nowIso,
    updatedAt: nowIso,
  });
  return { status: 200, payload: { ok: true, wsSlug: wsCheck.wsSlug, autoRenew: false, cancelScheduled: false, subscriptionStatus: 'cancelled', gracePeriodDays: 0 } };
}

export async function runMonthlyBillingCron({ env = {}, kvGetJson, kvPutJson, kvListKeys } = {}) {
  if (typeof kvListKeys !== 'function') return { processed: 0, generated: [], cancelledAfterGrace: [] };
  const keys = await kvListKeys(env, 'ws_billing:');
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const generated = [];
  const cancelledAfterGrace = [];

  for (const key of keys) {
    const wsSlug = key.replace(/^ws_billing:/, '');
    const rec = await kvGetJson(env, key, null);
    if (!rec) continue;

    // 1. Finalize cancellation only after tier grace period expires
    const graceExpiryMs = rec.graceEndsAt ? Date.parse(rec.graceEndsAt) : NaN;
    const cancelExpiryMs = rec.cancelEffectiveAt ? Date.parse(rec.cancelEffectiveAt) : NaN;
    const graceExpired = rec.subscriptionStatus === 'grace_period' && Number.isFinite(graceExpiryMs) && graceExpiryMs <= now;
    const scheduledCancelExpired = rec.cancelScheduled === true && Number.isFinite(cancelExpiryMs) && cancelExpiryMs <= now;

    if (graceExpired || scheduledCancelExpired) {
      const stateKey = `ws_state:${wsSlug}`;
      const existingState = (await kvGetJson(env, stateKey, {})) || {};
      await kvPutJson(env, key, {
        ...rec,
        autoRenew: false,
        cancelScheduled: false,
        subscriptionStatus: 'cancelled',
        cancelledAt: nowIso,
      });
      await kvPutJson(env, stateKey, {
        ...existingState,
        plan: 'trial',
        seatsPurchased: 2,
        subscriptionStatus: 'cancelled',
        cancelledAt: nowIso,
        updatedAt: nowIso,
      });
      cancelledAfterGrace.push({ wsSlug, plan: rec.plan || existingState.plan || 'trial', cancelledAt: nowIso });
      continue;
    }

    if (rec.subscriptionStatus === 'grace_period' && Number.isFinite(graceExpiryMs) && graceExpiryMs > now) continue;
    if (rec.autoRenew === false || !rec.nextBillingAt) continue;
    if (Date.parse(rec.nextBillingAt) > now) continue;

    const calc = calculatePricingBreakdown({
      plan: rec.plan || 'starter',
      seats: rec.seats || 1,
      billingCycle: rec.billingCycle || 'monthly',
      currency: rec.currency || 'INR',
      countryCode: rec.countryCode || (rec.currency === 'INR' ? 'IN' : 'US'),
    });
    if (!calc.ok) continue;

    const gracePeriodDays = getGracePeriodDays(calc.plan);
    const graceEndsAt = rec.graceEndsAt || new Date(now + gracePeriodDays * 86400_000).toISOString();
    const invoiceNo = `DK-INV-${new Date().getUTCFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const nextDue = new Date(now + (calc.billingCycle === 'annual' ? 365 : 30) * 86400_000).toISOString();
    const pendingInv = {
      invoiceNo,
      wsSlug,
      status: 'PENDING',
      plan: calc.plan,
      seats: calc.seats,
      billingCycle: calc.billingCycle,
      currency: calc.currency,
      sacCode: '998314',
      subtotal: calc.subtotal,
      gstAmount: calc.gstAmount,
      totalAmount: calc.totalAmount,
      amountMinor: calc.amountMinor,
      gracePeriodDays,
      dueAt: graceEndsAt,
      paymentProvider: 'razorpay',
      createdAt: nowIso,
    };
    const invoices = [pendingInv, ...(Array.isArray(rec.invoices) ? rec.invoices : [])].slice(0, 100);
    const nextStatus = gracePeriodDays > 0 ? 'grace_period' : 'past_due';
    await kvPutJson(env, key, {
      ...rec,
      subscriptionStatus: nextStatus,
      gracePeriodDays,
      graceStartedAt: rec.graceStartedAt || nowIso,
      graceEndsAt,
      nextBillingAt: nextDue,
      invoices,
    });
    const stateKey = `ws_state:${wsSlug}`;
    const existingState = (await kvGetJson(env, stateKey, {})) || {};
    await kvPutJson(env, stateKey, {
      ...existingState,
      plan: calc.plan,
      subscriptionStatus: nextStatus,
      gracePeriodDays,
      graceEndsAt,
      updatedAt: nowIso,
    });
    generated.push({ wsSlug, invoiceNo, totalAmount: calc.totalAmount, currency: calc.currency, gracePeriodDays, graceEndsAt });
  }
  return { processed: keys.length, generated, cancelledAfterGrace };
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

export function buildInvoiceReceiptHtml({ invoice = {}, wsSlug = 'default', autoPrint = false } = {}) {
  const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const invNo = invoice.invoiceNo || invoice.id || 'DK-INV-RECEIPT';
  const cur = String(invoice.currency || 'USD').toUpperCase();
  const sym = cur === 'INR' ? '₹' : '$';
  const subtotal = Number(invoice.subtotal ?? 0);
  const tax = Number(invoice.gstAmount ?? 0);
  const total = Number(invoice.totalAmount ?? invoice.total ?? subtotal + tax);
  const fmt = (n) => cur === 'INR'
    ? `${sym}${Math.round(n).toLocaleString('en-IN')}`
    : `${sym}${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const status = String(invoice.status || 'PAID').toUpperCase();
  const paidDate = invoice.paidAt || invoice.createdAt || new Date().toISOString();
  const desc = invoice.title || `${String(invoice.plan || 'Pro').toUpperCase()} Plan (${invoice.seats || 1} seat(s) · ${invoice.billingCycle || 'monthly'})`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Invoice &amp; Payment Receipt — ${esc(invNo)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; font-family: 'Segoe UI', system-ui, sans-serif; color: #0f172a; background: #f8fafc; }
    .sheet { max-width: 780px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 32px; box-shadow: 0 8px 24px rgba(15,23,42,0.06); }
    .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 18px; margin-bottom: 20px; }
    .badge { display: inline-block; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; background: ${status === 'PAID' ? '#dcfce7' : '#fef3c7'}; color: ${status === 'PAID' ? '#166534' : '#92400e'}; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 24px; margin-bottom: 22px; font-size: 13px; }
    .meta div strong { display: block; font-size: 11px; text-transform: uppercase; color: #64748b; margin-bottom: 2px; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13.5px; }
    th, td { border: 1px solid #cbd5e1; padding: 10px 12px; text-align: left; }
    th { background: #eef2ff; font-weight: 700; }
    .num { text-align: right; }
    .total-row td { font-weight: 800; font-size: 15px; background: #f8fafc; }
    .actions { max-width: 780px; margin: 0 auto 14px; display: flex; justify-content: flex-end; gap: 8px; }
    .btn { padding: 8px 14px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 600; cursor: pointer; font-size: 13px; }
    .btn-primary { background: #4f46e5; color: #fff; border-color: #4f46e5; }
    @media print { body { background: #fff; padding: 0; } .sheet { box-shadow: none; border: none; } .no-print { display: none !important; } }
  </style>
</head>
<body>
  <div class="actions no-print">
    <button class="btn btn-primary" onclick="window.print()">Download / Save as PDF</button>
    <button class="btn" onclick="window.close()">Close</button>
  </div>
  <div class="sheet">
    <div class="top">
      <div>
        <div style="font-size:20px;font-weight:800;">DocKernel Tax Invoice &amp; Payment Receipt</div>
        <div style="font-size:12.5px;color:#475569;margin-top:4px;">Workspace: <code>${esc(wsSlug)}</code> · SAC ${esc(invoice.sacCode || '998314')}</div>
      </div>
      <div style="text-align:right;">
        <span class="badge">${esc(status)}</span>
        <div style="font-size:14px;font-weight:700;margin-top:6px;">${esc(invNo)}</div>
      </div>
    </div>
    <div class="meta">
      <div><strong>Billed To / Client</strong>${esc(invoice.clientName || wsSlug)}${invoice.clientEmail ? ` (${esc(invoice.clientEmail)})` : ''}</div>
      <div><strong>Payment Date (UTC)</strong>${esc(paidDate)}</div>
      <div><strong>Gateway &amp; Reference</strong>${esc(String(invoice.paymentProvider || invoice.gatewayProvider || 'Razorpay/Stripe').toUpperCase())} · <code>${esc(invoice.providerRef || invoice.gatewayOrderId || invNo)}</code></div>
      <div><strong>Tax ID / GSTIN / VAT</strong>${esc(invoice.gstin || 'N/A')}</div>
    </div>
    <table>
      <thead><tr><th>Description</th><th class="num">Base Subtotal</th><th class="num">Tax</th><th class="num">Final Net Pay</th></tr></thead>
      <tbody>
        <tr>
          <td>${esc(desc)}</td>
          <td class="num">${esc(fmt(subtotal))}</td>
          <td class="num">${esc(fmt(tax))}</td>
          <td class="num">${esc(fmt(total))}</td>
        </tr>
        <tr class="total-row">
          <td colspan="3" class="num">Total ${status === 'PAID' ? 'Paid' : 'Due'} (${esc(cur)})</td>
          <td class="num">${esc(fmt(total))}</td>
        </tr>
      </tbody>
    </table>
    <div style="font-size:11.5px;color:#64748b;margin-top:20px;border-top:1px solid #e2e8f0;padding-top:12px;">
      This is a computer-generated Tax Invoice &amp; Payment Receipt issued via DocKernel (techwrittech.com).
    </div>
  </div>
  ${autoPrint ? '<script>window.addEventListener("load", () => setTimeout(() => window.print(), 250));</script>' : ''}
</body>
</html>`;
}

export async function getWorkspaceReceiptHtml({ wsSlug = 'default', invoiceId = '', autoPrint = false, kvGetJson, env = {} } = {}) {
  const wsCheck = normalizeStrictWsSlug(wsSlug);
  if (!wsCheck.ok) return { status: 400, html: '<h1>Invalid workspace</h1>' };
  const billing = (await kvGetJson(env, `ws_billing:${wsCheck.wsSlug}`, { invoices: [] })) || { invoices: [] };
  const subInvoices = Array.isArray(billing.invoices) ? billing.invoices : [];
  const clientInvoices = (await kvGetJson(env, `ws:${wsCheck.wsSlug}:client_invoices`, [])) || [];
  const all = [...subInvoices, ...(Array.isArray(clientInvoices) ? clientInvoices : [])];
  const match = invoiceId
    ? all.find((inv) => String(inv.invoiceNo || inv.id) === String(invoiceId))
    : all[0];
  if (!match) {
    return { status: 404, html: '<h1>Invoice or receipt not found</h1>' };
  }
  return { status: 200, html: buildInvoiceReceiptHtml({ invoice: match, wsSlug: wsCheck.wsSlug, autoPrint }) };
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
      gracePeriodDays: cfg.gracePeriodDays,
      graceEndsAt: state.graceEndsAt || billing.graceEndsAt || null,
      graceDaysRemaining: (state.graceEndsAt || billing.graceEndsAt || state.cancelEffectiveAt || billing.cancelEffectiveAt)
        ? Math.max(0, Math.ceil((Date.parse(state.graceEndsAt || billing.graceEndsAt || state.cancelEffectiveAt || billing.cancelEffectiveAt) - Date.now()) / 86400_000))
        : 0,
      cancelScheduled: Boolean(state.cancelScheduled || billing.cancelScheduled),
      cancelEffectiveAt: state.cancelEffectiveAt || billing.cancelEffectiveAt || null,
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
        usdBase: p.usdBase,
        inrBase: p.inrBase,
        includedSeats: p.includedSeats,
        usdPerSeat: p.usdPerSeat,
        inrPerSeat: p.inrPerSeat,
        gracePeriodDays: p.gracePeriodDays,
        maxWorkspaces: Number.isFinite(p.maxWorkspaces) ? p.maxWorkspaces : null,
        unlimitedPaidSeats: p.unlimitedPaidSeats,
      })),
    },
  };
}
