import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_MATRIX,
  calculatePricingBreakdown,
  checkWorkspaceCreationLimit,
  computeHmacSha256Hex,
  createCheckoutSession,
  verifyRazorpayWebhook,
  verifyStripeWebhook,
  getBillingStatus,
} from '../cloudflare/routes/billing.mjs';
import {
  saveOrgPaymentGateway,
  createOrgClientInvoice,
  createOrgClientCheckout,
  verifyAndMarkInvoicePaid,
} from '../cloudflare/routes/client-billing-byok.mjs';
import { evaluateWorkspaceRbac } from '../cloudflare/routes/rbac.mjs';
import { listClientNotes, createClientNote } from '../cloudflare/routes/enquiries.mjs';

function makeMockKv() {
  const store = new Map();
  return {
    store,
    kvGetJson: async (_e, k, fb = null) => (store.has(k) ? store.get(k) : fb),
    kvPutJson: async (_e, k, v) => { store.set(k, v); },
  };
}

test('Server-side pricing & 18% GST SAC 998314 calculation across plans and cycles', () => {
  // Starter: $99/mo incl. 2 seats, extra seats $49/seat
  const starterUsd = calculatePricingBreakdown({ plan: 'starter', seats: 2, billingCycle: 'monthly', currency: 'USD' });
  assert.equal(starterUsd.ok, true);
  assert.equal(starterUsd.subtotal, 99);
  assert.equal(starterUsd.gstAmount, 0);
  assert.equal(starterUsd.totalAmount, 99);

  const starterExtra = calculatePricingBreakdown({ plan: 'starter', seats: 4, billingCycle: 'monthly', currency: 'USD' });
  assert.equal(starterExtra.subtotal, 197); // 99 + 2 * 49

  // Pro: $199/mo incl. 5 seats, extra seats $99/seat
  const proAnnualUsd = calculatePricingBreakdown({ plan: 'pro', seats: 5, billingCycle: 'annual', currency: 'USD' });
  assert.equal(proAnnualUsd.ok, true);
  // 199 * 12 = 2388; 20% discount = 478; subtotal = 1910
  assert.equal(proAnnualUsd.subtotal, 1910);
  assert.equal(proAnnualUsd.totalAmount, 1910);

  const proExtra = calculatePricingBreakdown({ plan: 'pro', seats: 7, billingCycle: 'monthly', currency: 'USD' });
  assert.equal(proExtra.subtotal, 397); // 199 + 2 * 99

  // Scale: ₹41,999/mo incl. 10 seats, extra seats ₹16,699/seat
  const scaleInr = calculatePricingBreakdown({
    plan: 'scale',
    seats: 2,
    billingCycle: 'monthly',
    currency: 'INR',
    gstin: '29ABCDE1234F1Z5',
    intraState: true,
  });
  assert.equal(scaleInr.ok, true);
  assert.equal(scaleInr.sacCode, '998314');
  assert.equal(scaleInr.subtotal, 49999);
  assert.equal(scaleInr.gstAmount, Math.round(49999 * 0.18));
  assert.equal(scaleInr.cgst + scaleInr.sgst, scaleInr.gstAmount);
  assert.equal(scaleInr.igst, 0);
  assert.equal(scaleInr.totalAmount, scaleInr.subtotal + scaleInr.gstAmount);

  const scaleExtraUsd = calculatePricingBreakdown({ plan: 'scale', seats: 12, billingCycle: 'monthly', currency: 'USD' });
  assert.equal(scaleExtraUsd.subtotal, 897); // 499 + 2 * 199
});

test('Workspace creation caps enforce 402 WORKSPACE_LIMIT_REACHED while Client Portal notes stay free of 402', async () => {
  assert.equal(PLAN_MATRIX.starter.maxWorkspaces, 3);
  assert.equal(PLAN_MATRIX.pro.maxWorkspaces, 15);
  assert.equal(PLAN_MATRIX.scale.maxWorkspaces, Infinity);

  const trialOk = checkWorkspaceCreationLimit({ plan: 'trial', currentClientWorkspaceCount: 0 });
  assert.equal(trialOk.allowed, true);
  const trialBlock = checkWorkspaceCreationLimit({ plan: 'trial', currentClientWorkspaceCount: 1 });
  assert.equal(trialBlock.allowed, false);
  assert.equal(trialBlock.status, 402);
  assert.equal(trialBlock.payload.code, 'WORKSPACE_LIMIT_REACHED');

  const starterBlock = checkWorkspaceCreationLimit({ plan: 'starter', currentClientWorkspaceCount: 3 });
  assert.equal(starterBlock.allowed, false);
  assert.equal(starterBlock.status, 402);
  assert.equal(starterBlock.payload.requiredPlan, 'pro');

  const scaleOk = checkWorkspaceCreationLimit({ plan: 'scale', currentClientWorkspaceCount: 150 });
  assert.equal(scaleOk.allowed, true);

  // Client Portal notes remain accessible without any 402 paywall even on trial/free
  const { kvGetJson, kvPutJson } = makeMockKv();
  await kvPutJson({}, 'ws_state:acme-portal', { plan: 'free' });
  const noteRes = await createClientNote({
    wsSlug: 'acme-portal',
    body: { noteText: 'Approved release notes.', authorRole: 'Client' },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(noteRes.status, 201);
  const listRes = await listClientNotes({ wsSlug: 'acme-portal', kvGetJson });
  assert.equal(listRes.status, 200);
  assert.equal(listRes.payload.notes.length, 1);
});

test('Razorpay and Stripe HMAC-SHA256 webhooks verify signatures, prevent duplicates, and provision plan + PAID invoice', async () => {
  const { kvGetJson, kvPutJson } = makeMockKv();
  const env = {
    RAZORPAY_WEBHOOK_SECRET: 'rzp_whsec_test_123',
    STRIPE_WEBHOOK_SECRET: 'whsec_stripe_test_456',
  };

  // Simulated checkout sessions work without external network keys
  const simInr = await createCheckoutSession({
    body: { wsSlug: 'acme-corp', plan: 'pro', seats: 4, billingCycle: 'monthly', currency: 'INR' },
    env,
    kvGetJson,
    kvPutJson,
  });
  assert.equal(simInr.status, 200);
  assert.equal(simInr.payload.provider, 'razorpay');
  assert.equal(simInr.payload.mode, 'simulated');

  // Tampered Razorpay signature -> 401
  const rzpBody = JSON.stringify({
    id: 'evt_rzp_1',
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_rzp_1',
          amount: simInr.payload.amountPaise,
          notes: { wsSlug: 'acme-corp', plan: 'pro', seats: '4', billingCycle: 'monthly' },
        },
      },
    },
  });
  const badRzp = await verifyRazorpayWebhook({
    rawBody: rzpBody,
    signatureHeader: '0000bad',
    env,
    kvGetJson,
    kvPutJson,
  });
  assert.equal(badRzp.status, 401);
  assert.equal(badRzp.payload.code, 'INVALID_WEBHOOK_SIGNATURE');

  // Valid Razorpay signature -> 200 + plan upgraded + PAID invoice
  const validRzpSig = await computeHmacSha256Hex(env.RAZORPAY_WEBHOOK_SECRET, rzpBody);
  const okRzp = await verifyRazorpayWebhook({
    rawBody: rzpBody,
    signatureHeader: validRzpSig,
    env,
    kvGetJson,
    kvPutJson,
  });
  assert.equal(okRzp.status, 200);
  assert.equal(okRzp.payload.state.plan, 'pro');
  assert.equal(okRzp.payload.state.seatsPurchased, 4);
  assert.equal(okRzp.payload.invoice.status, 'PAID');
  assert.equal(okRzp.payload.invoice.sacCode, '998314');

  // Duplicate Razorpay event -> idempotent duplicate: true
  const dupRzp = await verifyRazorpayWebhook({
    rawBody: rzpBody,
    signatureHeader: validRzpSig,
    env,
    kvGetJson,
    kvPutJson,
  });
  assert.equal(dupRzp.status, 200);
  assert.equal(dupRzp.payload.duplicate, true);

  // Stripe webhook verification
  const stripeBody = JSON.stringify({
    id: 'evt_stripe_1',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_test_1',
        currency: 'usd',
        amount_total: 49800,
        metadata: { wsSlug: 'global-inc', plan: 'scale', seats: '2', billingCycle: 'monthly' },
      },
    },
  });
  const ts = Math.floor(Date.now() / 1000);
  const validStripeSig = await computeHmacSha256Hex(env.STRIPE_WEBHOOK_SECRET, `${ts}.${stripeBody}`);
  const badStripe = await verifyStripeWebhook({
    rawBody: stripeBody,
    signatureHeader: `t=${ts},v1=deadbeef`,
    env,
    kvGetJson,
    kvPutJson,
  });
  assert.equal(badStripe.status, 401);

  const okStripe = await verifyStripeWebhook({
    rawBody: stripeBody,
    signatureHeader: `t=${ts},v1=${validStripeSig}`,
    env,
    kvGetJson,
    kvPutJson,
  });
  assert.equal(okStripe.status, 200);
  assert.equal(okStripe.payload.state.plan, 'scale');
  assert.equal(okStripe.payload.invoice.status, 'PAID');

  const billingStatus = await getBillingStatus({ wsSlug: 'global-inc', env, kvGetJson });
  assert.equal(billingStatus.status, 200);
  assert.equal(billingStatus.payload.plan, 'scale');
  assert.equal(billingStatus.payload.unlimitedWorkspaces, true);
  assert.equal(billingStatus.payload.invoices.length, 1);
});

test('Organization BYOK Razorpay/Stripe gateway creates direct client payment links, orders, and verifies HMAC payment signatures', async () => {
  const { kvGetJson, kvPutJson } = makeMockKv();

  // Save org's own Razorpay key without echoing secret
  const saved = await saveOrgPaymentGateway({
    wsSlug: 'agency-one',
    body: { provider: 'razorpay', razorpayKeyId: 'rzp_live_org123', razorpayKeySecret: 'org_secret_xyz' },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.payload.gateway.configured, true);
  assert.equal('razorpayKeySecret' in saved.payload.gateway, false);

  const origFetch = globalThis.fetch;
  let capturedAuth = '';
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('api.razorpay.com/v1/payment_links')) {
      capturedAuth = init?.headers?.Authorization || '';
      return new Response(JSON.stringify({ id: 'plink_123', short_url: 'https://rzp.io/i/org123' }), { status: 200 });
    }
    if (u.includes('api.razorpay.com/v1/orders')) {
      return new Response(JSON.stringify({ id: 'order_org_999', amount: 1180000, currency: 'INR' }), { status: 200 });
    }
    if (u.includes('api.stripe.com/v1/checkout/sessions')) {
      return new Response(JSON.stringify({ id: 'cs_org_1', url: 'https://checkout.stripe.com/c/pay/cs_org_1' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  try {
    const inv = await createOrgClientInvoice({
      wsSlug: 'agency-one',
      body: { clientName: 'Acme Corp', clientEmail: 'pay@acme.io', title: 'API Docs', amount: 10000, currency: 'INR' },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(inv.status, 200);
    assert.equal(inv.payload.paymentUrl, 'https://rzp.io/i/org123');
    assert.equal(inv.payload.total, 11800);
    assert.ok(capturedAuth.startsWith('Basic '));

    const co = await createOrgClientCheckout({ wsSlug: 'agency-one', invoiceId: inv.payload.id, kvGetJson });
    assert.equal(co.status, 200);
    assert.equal(co.payload.provider, 'razorpay');
    assert.equal(co.payload.keyId, 'rzp_live_org123');
    assert.equal(co.payload.orderId, 'order_org_999');

    const badPay = await verifyAndMarkInvoicePaid({
      wsSlug: 'agency-one',
      body: { invoiceId: inv.payload.id, razorpay_order_id: 'order_org_999', razorpay_payment_id: 'pay_1', razorpay_signature: 'bad_sig' },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(badPay.status, 401);

    const validSig = await computeHmacSha256Hex('org_secret_xyz', 'order_org_999|pay_1');
    const okPay = await verifyAndMarkInvoicePaid({
      wsSlug: 'agency-one',
      body: { invoiceId: inv.payload.id, razorpay_order_id: 'order_org_999', razorpay_payment_id: 'pay_1', razorpay_signature: validSig },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(okPay.status, 200);
    assert.equal(okPay.payload.invoice.status, 'Paid');

    // Switch to BYOK Stripe
    await saveOrgPaymentGateway({
      wsSlug: 'agency-one',
      body: { provider: 'stripe', stripeSecretKey: 'sk_live_org_stripe' },
      kvGetJson,
      kvPutJson,
    });
    const stripeInv = await createOrgClientInvoice({
      wsSlug: 'agency-one',
      body: { clientName: 'Global Client', title: 'SDK Docs', amount: 500, gstRate: 0, currency: 'USD' },
      kvGetJson,
      kvPutJson,
    });
    assert.equal(stripeInv.payload.paymentUrl, 'https://checkout.stripe.com/c/pay/cs_org_1');

    // RBAC: Client blocked from setting gateway or raising invoices, allowed on checkout/pay
    const scaleState = { plan: 'scale', rbac: { roles: { 'client@acme.io': 'Client' } } };
    const r1 = evaluateWorkspaceRbac({
      pathname: '/api/workspace/billing/gateway',
      method: 'POST',
      request: new Request('https://techwrittech.com/api/workspace/billing/gateway', { method: 'POST', headers: { 'x-dockernel-email': 'client@acme.io' } }),
      state: scaleState,
    });
    assert.equal(r1.allowed, false);
    assert.equal(r1.status, 403);
    const r2 = evaluateWorkspaceRbac({
      pathname: '/api/workspace/billing/client-invoices/checkout',
      method: 'POST',
      request: new Request('https://techwrittech.com/api/workspace/billing/client-invoices/checkout', { method: 'POST', headers: { 'x-dockernel-email': 'client@acme.io' } }),
      state: scaleState,
    });
    assert.equal(r2.allowed, true);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Country-wise +Tax calculates UK VAT, US Sales Tax, and India GST above base price for monthly & annual', () => {
  const uk = calculatePricingBreakdown({ plan: 'scale', seats: 1, billingCycle: 'monthly', currency: 'USD', countryCode: 'GB' });
  assert.equal(uk.subtotal, 499);
  assert.equal(uk.gstRate, 0.20);
  assert.equal(uk.gstAmount, 99.8);
  assert.equal(uk.totalAmount, 598.8);

  const usAnnual = calculatePricingBreakdown({ plan: 'scale', seats: 1, billingCycle: 'annual', currency: 'USD', countryCode: 'US' });
  assert.equal(usAnnual.subtotal, 4790);
  assert.equal(usAnnual.gstRate, 0.0825);
  assert.ok(usAnnual.totalAmount > usAnnual.subtotal);
});

test('resolveGeoTaxSuggestion auto-detects country and suggests currency + tax rate', async () => {
  const { resolveGeoTaxSuggestion } = await import('../cloudflare/routes/billing.mjs');
  const inGeo = resolveGeoTaxSuggestion('IN');
  assert.equal(inGeo.countryCode, 'IN');
  assert.equal(inGeo.suggestedCurrency, 'INR');
  assert.equal(inGeo.taxRate, 0.18);

  const ukGeo = resolveGeoTaxSuggestion('GB');
  assert.equal(ukGeo.countryCode, 'GB');
  assert.equal(ukGeo.suggestedCurrency, 'USD');
  assert.equal(ukGeo.taxRate, 0.20);
});

test('getWorkspaceReceiptHtml renders HTML and auto-print PDF receipt for paid workspace & client invoices', async () => {
  const { getWorkspaceReceiptHtml } = await import('../cloudflare/routes/billing.mjs');
  const mem = new Map();
  mem.set('ws_billing:acme-corp', {
    invoices: [
      {
        invoiceNo: 'DK-INV-2026-8811',
        wsSlug: 'acme-corp',
        status: 'PAID',
        plan: 'scale',
        seats: 2,
        billingCycle: 'monthly',
        currency: 'USD',
        subtotal: 498,
        gstAmount: 99.6,
        totalAmount: 597.6,
        paymentProvider: 'stripe',
        providerRef: 'cs_test_8811',
      },
    ],
  });
  const kvGetJson = async (_e, k, d = null) => (mem.has(k) ? mem.get(k) : d);

  const htmlRes = await getWorkspaceReceiptHtml({ wsSlug: 'acme-corp', invoiceId: 'DK-INV-2026-8811', autoPrint: false, kvGetJson });
  assert.equal(htmlRes.status, 200);
  assert.match(htmlRes.html, /DK-INV-2026-8811/);
  assert.match(htmlRes.html, /PAID/);
  assert.match(htmlRes.html, /\$597\.60/);
  assert.equal(htmlRes.html.includes('window.print(), 250'), false);

  const pdfRes = await getWorkspaceReceiptHtml({ wsSlug: 'acme-corp', invoiceId: 'DK-INV-2026-8811', autoPrint: true, kvGetJson });
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.html.includes('window.print(), 250'), true);
});

test('Razorpay INR/USD subscriptions, monthly invoice cron, and cancelWorkspaceSubscription work end-to-end', async () => {
  const { createCheckoutSession, runMonthlyBillingCron, cancelWorkspaceSubscription } = await import('../cloudflare/routes/billing.mjs');
  const mem = new Map();
  const kvGetJson = async (_e, k, d = null) => (mem.has(k) ? mem.get(k) : d);
  const kvPutJson = async (_e, k, v) => { mem.set(k, v); };

  // Simulated USD Razorpay auto-debit subscription
  const subUsd = await createCheckoutSession({
    body: { wsSlug: 'global-co', plan: 'scale', seats: 1, billingCycle: 'monthly', currency: 'USD', countryCode: 'GB', gateway: 'razorpay', billingMode: 'auto_debit' },
    kvGetJson,
    kvPutJson,
  });
  assert.equal(subUsd.status, 200);
  assert.equal(subUsd.payload.provider, 'razorpay');
  assert.equal(subUsd.payload.currency, 'USD');
  assert.ok(subUsd.payload.subscriptionId.startsWith('sub_sim_'));

  // Seed due workspace for monthly cron renewal
  mem.set('ws_billing:due-co', {
    plan: 'pro',
    seats: 2,
    billingCycle: 'monthly',
    currency: 'INR',
    countryCode: 'IN',
    autoRenew: true,
    nextBillingAt: new Date(Date.now() - 3600_000).toISOString(),
    invoices: [],
  });
  const cronRes = await runMonthlyBillingCron({
    kvGetJson,
    kvPutJson,
    kvListKeys: async () => ['ws_billing:due-co'],
  });
  assert.equal(cronRes.generated.length, 1);
  assert.equal(cronRes.generated[0].wsSlug, 'due-co');
  const updated = mem.get('ws_billing:due-co');
  assert.equal(updated.invoices[0].status, 'PENDING');

  const cancelRes = await cancelWorkspaceSubscription({ wsSlug: 'due-co', kvGetJson, kvPutJson });
  assert.equal(cancelRes.status, 200);
  assert.equal(mem.get('ws_billing:due-co').autoRenew, false);
  assert.equal(cancelRes.payload.cancelScheduled, true);
  assert.equal(cancelRes.payload.gracePeriodDays, 7);
  assert.equal(cancelRes.payload.subscriptionStatus, 'grace_period');
});

test('Tier-based grace periods: Starter ($39) = 5d, Pro ($99) = 7d, Scale ($249) = 15d on failed payment & cancel', async () => {
  const {
    getGracePeriodDays,
    getBillingStatus,
    verifyRazorpayWebhook,
    cancelWorkspaceSubscription,
    runMonthlyBillingCron,
    computeHmacSha256Hex,
  } = await import('../cloudflare/routes/billing.mjs');

  assert.equal(getGracePeriodDays('starter'), 5);
  assert.equal(getGracePeriodDays('pro'), 7);
  assert.equal(getGracePeriodDays('scale'), 15);
  assert.equal(getGracePeriodDays('trial'), 0);

  const mem = new Map();
  const kvGetJson = async (_e, k, d = null) => (mem.has(k) ? mem.get(k) : d);
  const kvPutJson = async (_e, k, v) => { mem.set(k, v); };
  const env = { RAZORPAY_WEBHOOK_SECRET: 'rzp_grace_secret' };

  // Seed Scale ($249) workspace
  mem.set('ws_state:scale-org', { plan: 'scale', seatsPurchased: 3, subscriptionStatus: 'active' });
  mem.set('ws_billing:scale-org', { plan: 'scale', seats: 3, currency: 'USD', autoRenew: true, invoices: [] });

  // Failed payment webhook enters 15-day grace period instead of immediate cancellation
  const failBody = JSON.stringify({
    id: 'evt_fail_scale_1',
    event: 'payment.failed',
    payload: { payment: { entity: { id: 'pay_fail_1', notes: { wsSlug: 'scale-org', plan: 'scale' } } } },
  });
  const failSig = await computeHmacSha256Hex(env.RAZORPAY_WEBHOOK_SECRET, failBody);
  const failRes = await verifyRazorpayWebhook({ rawBody: failBody, signatureHeader: failSig, env, kvGetJson, kvPutJson });
  assert.equal(failRes.status, 200);
  assert.equal(failRes.payload.subscriptionStatus, 'grace_period');
  assert.equal(failRes.payload.gracePeriodDays, 15);
  assert.equal(mem.get('ws_state:scale-org').plan, 'scale');
  assert.equal(mem.get('ws_state:scale-org').subscriptionStatus, 'grace_period');

  // Cron before graceEndsAt does NOT cancel
  const beforeExpiry = await runMonthlyBillingCron({
    env,
    kvGetJson,
    kvPutJson,
    kvListKeys: async () => ['ws_billing:scale-org'],
  });
  assert.equal(beforeExpiry.cancelledAfterGrace.length, 0);
  assert.equal(mem.get('ws_state:scale-org').plan, 'scale');

  // Paying during grace via Razorpay webhook restores active status and clears grace fields
  const paidBody = JSON.stringify({
    id: 'evt_paid_scale_1',
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_ok_1', currency: 'USD', notes: { wsSlug: 'scale-org', plan: 'scale', seats: 3 } } } },
  });
  const paidSig = await computeHmacSha256Hex(env.RAZORPAY_WEBHOOK_SECRET, paidBody);
  const paidRes = await verifyRazorpayWebhook({ rawBody: paidBody, signatureHeader: paidSig, env, kvGetJson, kvPutJson });
  assert.equal(paidRes.status, 200);
  assert.equal(mem.get('ws_state:scale-org').subscriptionStatus, 'active');
  assert.equal(mem.get('ws_state:scale-org').graceEndsAt, null);

  // Starter ($39) cancel schedules 5-day grace instead of immediate cancellation
  mem.set('ws_state:starter-org', { plan: 'starter', seatsPurchased: 1, subscriptionStatus: 'active' });
  mem.set('ws_billing:starter-org', { plan: 'starter', seats: 1, currency: 'USD', autoRenew: true, invoices: [] });
  const cancelStarter = await cancelWorkspaceSubscription({ wsSlug: 'starter-org', kvGetJson, kvPutJson, env });
  assert.equal(cancelStarter.status, 200);
  assert.equal(cancelStarter.payload.gracePeriodDays, 5);
  assert.equal(cancelStarter.payload.subscriptionStatus, 'grace_period');
  assert.equal(mem.get('ws_state:starter-org').plan, 'starter');

  const starterStatus = await getBillingStatus({ wsSlug: 'starter-org', env, kvGetJson });
  assert.equal(starterStatus.payload.graceDaysRemaining, 5);
  assert.equal(starterStatus.payload.cancelScheduled, true);

  // Once grace period expires, cron finalizes cancellation
  const starterBilling = mem.get('ws_billing:starter-org');
  mem.set('ws_billing:starter-org', { ...starterBilling, cancelEffectiveAt: new Date(Date.now() - 1000).toISOString() });
  const afterExpiry = await runMonthlyBillingCron({
    env,
    kvGetJson,
    kvPutJson,
    kvListKeys: async () => ['ws_billing:starter-org'],
  });
  assert.equal(afterExpiry.cancelledAfterGrace.length, 1);
  assert.equal(mem.get('ws_state:starter-org').subscriptionStatus, 'cancelled');
  assert.equal(mem.get('ws_state:starter-org').plan, 'trial');
});
