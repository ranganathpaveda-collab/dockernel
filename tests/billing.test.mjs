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
  const starterUsd = calculatePricingBreakdown({ plan: 'starter', seats: 2, billingCycle: 'monthly', currency: 'USD' });
  assert.equal(starterUsd.ok, true);
  assert.equal(starterUsd.subtotal, 78);
  assert.equal(starterUsd.gstAmount, 0);
  assert.equal(starterUsd.totalAmount, 78);

  const proAnnualUsd = calculatePricingBreakdown({ plan: 'pro', seats: 3, billingCycle: 'annual', currency: 'USD' });
  assert.equal(proAnnualUsd.ok, true);
  // 99 * 3 * 12 = 3564; 20% discount = 713; subtotal = 2851
  assert.equal(proAnnualUsd.subtotal, 2851);
  assert.equal(proAnnualUsd.totalAmount, 2851);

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
  assert.equal(scaleInr.subtotal, 41998);
  assert.equal(scaleInr.gstAmount, Math.round(41998 * 0.18));
  assert.equal(scaleInr.cgst + scaleInr.sgst, scaleInr.gstAmount);
  assert.equal(scaleInr.igst, 0);
  assert.equal(scaleInr.totalAmount, scaleInr.subtotal + scaleInr.gstAmount);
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
  assert.equal(uk.subtotal, 249);
  assert.equal(uk.gstRate, 0.20);
  assert.equal(uk.gstAmount, 49.8);
  assert.equal(uk.totalAmount, 298.8);

  const usAnnual = calculatePricingBreakdown({ plan: 'scale', seats: 1, billingCycle: 'annual', currency: 'USD', countryCode: 'US' });
  assert.equal(usAnnual.subtotal, 2390);
  assert.equal(usAnnual.gstRate, 0.0825);
  assert.ok(usAnnual.totalAmount > usAnnual.subtotal);
});
