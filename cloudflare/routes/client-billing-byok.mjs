import { validateHttpsBaseUrl } from './tickets.mjs';

async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function sanitizeGatewayForResponse(gw = {}) {
  const provider = String(gw.provider || 'none').toLowerCase();
  const hasRazorpay = Boolean(gw.razorpayKeyId && gw.razorpayKeySecret);
  const hasStripe = Boolean(gw.stripeSecretKey);
  return {
    provider,
    configured: (provider === 'razorpay' && hasRazorpay) || (provider === 'stripe' && hasStripe) || Boolean(gw.customPaymentUrl || gw.upiId),
    razorpayKeyId: gw.razorpayKeyId ? String(gw.razorpayKeyId) : '',
    hasRazorpaySecret: Boolean(gw.razorpayKeySecret),
    hasStripeKey: Boolean(gw.stripeSecretKey),
    upiId: gw.upiId ? String(gw.upiId) : '',
    customPaymentUrl: gw.customPaymentUrl ? String(gw.customPaymentUrl) : '',
    updatedAt: gw.updatedAt || null,
  };
}

export async function saveOrgPaymentGateway({ wsSlug, body = {}, kvGetJson, kvPutJson, env = {} }) {
  const existing = (await kvGetJson(env, `ws_integrations:${wsSlug}`, {})) || {};
  const prevGw = existing.paymentGateway || {};
  const provider = ['razorpay', 'stripe', 'custom_link', 'none'].includes(String(body.provider || '').toLowerCase())
    ? String(body.provider).toLowerCase()
    : prevGw.provider || 'razorpay';

  let customPaymentUrl = prevGw.customPaymentUrl || '';
  if (body.customPaymentUrl !== undefined) {
    const raw = String(body.customPaymentUrl || '').trim();
    if (raw) {
      const check = validateHttpsBaseUrl(raw);
      if (!check.ok) return { status: 400, payload: { ok: false, error: check.error || 'Custom payment URL must be HTTPS.' } };
      customPaymentUrl = check.baseUrl;
    } else {
      customPaymentUrl = '';
    }
  }

  const nextGw = {
    provider,
    razorpayKeyId: body.razorpayKeyId !== undefined ? String(body.razorpayKeyId || '').trim().slice(0, 120) : prevGw.razorpayKeyId || '',
    razorpayKeySecret: body.razorpayKeySecret ? String(body.razorpayKeySecret).trim().slice(0, 160) : prevGw.razorpayKeySecret || '',
    stripeSecretKey: body.stripeSecretKey ? String(body.stripeSecretKey).trim().slice(0, 200) : prevGw.stripeSecretKey || '',
    upiId: body.upiId !== undefined ? String(body.upiId || '').trim().slice(0, 100) : prevGw.upiId || '',
    customPaymentUrl,
    updatedAt: new Date().toISOString(),
  };

  await kvPutJson(env, `ws_integrations:${wsSlug}`, { ...existing, paymentGateway: nextGw });
  return { status: 200, payload: { ok: true, wsSlug, gateway: sanitizeGatewayForResponse(nextGw) } };
}

export async function createOrgClientInvoice({ wsSlug, body = {}, kvGetJson, kvPutJson, env = {} }) {
  const sub = Math.max(0, Number(body.amount ?? body.subtotal ?? 0));
  const gstRate = Number(body.gstRate ?? 18);
  const gst = Math.round((sub * gstRate) / 100);
  const total = sub + gst;
  const currency = String(body.currency || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR';
  const id = 'CLI-' + Math.random().toString(16).slice(2, 8).toUpperCase();
  const title = String(body.title || 'Documentation Deliverable').slice(0, 160);
  const clientName = String(body.clientName || 'Client').slice(0, 100);
  const clientEmail = String(body.clientEmail || '').trim().slice(0, 120);

  const ints = (await kvGetJson(env, `ws_integrations:${wsSlug}`, {})) || {};
  const gw = ints.paymentGateway || {};
  let paymentUrl = '';
  let gatewayProvider = gw.provider || 'unconfigured';
  let gatewayOrderId = '';
  let gatewayError = null;

  if (gw.provider === 'razorpay' && gw.razorpayKeyId && gw.razorpayKeySecret && total > 0) {
    try {
      const rRes = await fetch('https://api.razorpay.com/v1/payment_links', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${btoa(`${gw.razorpayKeyId}:${gw.razorpayKeySecret}`)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(total * 100),
          currency,
          description: `${title} (${id})`,
          reference_id: id,
          customer: { name: clientName, ...(clientEmail ? { email: clientEmail } : {}) },
          notify: { email: Boolean(clientEmail), sms: false },
        }),
      });
      const rData = await rRes.json().catch(() => ({}));
      if (rRes.ok && rData?.short_url) {
        paymentUrl = rData.short_url;
        gatewayOrderId = rData.id || '';
      } else {
        gatewayError = rData?.error?.description || `Razorpay HTTP ${rRes.status}`;
      }
    } catch (err) {
      gatewayError = err.message || 'Razorpay network error';
    }
  } else if (gw.provider === 'stripe' && gw.stripeSecretKey && total > 0) {
    try {
      const params = new URLSearchParams({
        mode: 'payment',
        'line_items[0][price_data][currency]': currency.toLowerCase(),
        'line_items[0][price_data][product_data][name]': `${title} (${id})`,
        'line_items[0][price_data][unit_amount]': String(Math.round(total * 100)),
        'line_items[0][quantity]': '1',
        success_url: `https://techwrittech.com/w/${encodeURIComponent(wsSlug)}/portal?paidInvoice=${encodeURIComponent(id)}`,
        cancel_url: `https://techwrittech.com/w/${encodeURIComponent(wsSlug)}/portal`,
        ...(clientEmail ? { customer_email: clientEmail } : {}),
      });
      const sRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${gw.stripeSecretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const sData = await sRes.json().catch(() => ({}));
      if (sRes.ok && sData?.url) {
        paymentUrl = sData.url;
        gatewayOrderId = sData.id || '';
      } else {
        gatewayError = sData?.error?.message || `Stripe HTTP ${sRes.status}`;
      }
    } catch (err) {
      gatewayError = err.message || 'Stripe network error';
    }
  } else if (gw.provider === 'custom_link' && gw.customPaymentUrl) {
    paymentUrl = gw.customPaymentUrl;
  }

  const invoice = {
    id,
    wsSlug,
    clientName,
    clientEmail,
    title,
    currency,
    subtotal: sub,
    gstRate,
    gstAmount: gst,
    total,
    dueDate: body.dueDate || '2026-12-30',
    status: 'Pending',
    gatewayProvider,
    gatewayOrderId,
    gatewayError,
    paymentUrl: paymentUrl || `/w/${encodeURIComponent(wsSlug)}/portal?payInvoice=${encodeURIComponent(id)}`,
    createdAt: new Date().toISOString(),
  };

  const list = (await kvGetJson(env, `ws:${wsSlug}:client_invoices`, [])) || [];
  await kvPutJson(env, `ws:${wsSlug}:client_invoices`, [invoice, ...list].slice(0, 100));
  return { status: 200, payload: invoice };
}

export async function createOrgClientCheckout({ wsSlug, invoiceId, kvGetJson, env = {} }) {
  const list = (await kvGetJson(env, `ws:${wsSlug}:client_invoices`, [])) || [];
  const inv = list.find((i) => i.id === invoiceId);
  if (!inv) return { status: 404, payload: { ok: false, error: 'Invoice not found.' } };

  const ints = (await kvGetJson(env, `ws_integrations:${wsSlug}`, {})) || {};
  const gw = ints.paymentGateway || {};

  if (gw.provider === 'razorpay' && gw.razorpayKeyId && gw.razorpayKeySecret) {
    const rRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${gw.razorpayKeyId}:${gw.razorpayKeySecret}`)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(Number(inv.total || 0) * 100),
        currency: inv.currency || 'INR',
        receipt: inv.id,
      }),
    });
    const rData = await rRes.json().catch(() => ({}));
    if (!rRes.ok || !rData?.id) {
      return { status: 502, payload: { ok: false, error: rData?.error?.description || 'Failed to create Razorpay order.' } };
    }
    return {
      status: 200,
      payload: {
        ok: true,
        provider: 'razorpay',
        keyId: gw.razorpayKeyId,
        orderId: rData.id,
        amount: rData.amount,
        currency: rData.currency,
        invoice: inv,
      },
    };
  }

  return {
    status: 200,
    payload: {
      ok: true,
      provider: gw.provider || 'link',
      paymentUrl: inv.paymentUrl,
      invoice: inv,
    },
  };
}

export async function verifyAndMarkInvoicePaid({ wsSlug, body = {}, kvGetJson, kvPutJson, env = {} }) {
  const invoiceId = String(body.invoiceId || '').trim();
  const list = (await kvGetJson(env, `ws:${wsSlug}:client_invoices`, [])) || [];
  const ints = (await kvGetJson(env, `ws_integrations:${wsSlug}`, {})) || {};
  const gw = ints.paymentGateway || {};

  if (body.razorpay_order_id && body.razorpay_payment_id && body.razorpay_signature) {
    if (!gw.razorpayKeySecret) {
      return { status: 400, payload: { ok: false, error: 'Organization Razorpay secret not configured.' } };
    }
    const expected = await hmacSha256Hex(gw.razorpayKeySecret, `${body.razorpay_order_id}|${body.razorpay_payment_id}`);
    if (expected !== body.razorpay_signature) {
      return { status: 401, payload: { ok: false, error: 'Invalid Razorpay payment signature.' } };
    }
  }

  const now = new Date().toISOString();
  let updatedInv = null;
  const next = list.map((it) => {
    if (it.id === invoiceId) {
      updatedInv = { ...it, status: 'Paid', paidAt: now, paymentId: body.razorpay_payment_id || body.paymentId || '' };
      return updatedInv;
    }
    return it;
  });
  await kvPutJson(env, `ws:${wsSlug}:client_invoices`, next);
  return { status: 200, payload: { ok: true, invoice: updatedInv || { id: invoiceId, status: 'Paid', paidAt: now } } };
}
