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
