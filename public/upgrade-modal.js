(function () {
  if (typeof window === 'undefined' || window.__dkUpgradeModalInit) return;
  window.__dkUpgradeModalInit = true;

  const PLAN_RATES = {
    starter: { label: 'Starter', usdBase: 99, inrBase: 9999, includedSeats: 2, usdExtra: 49, inrExtra: 4999, workspaces: '3 workspaces' },
    pro: { label: 'Pro', usdBase: 199, inrBase: 19999, includedSeats: 5, usdExtra: 99, inrExtra: 9999, workspaces: '15 workspaces' },
    scale: { label: 'Scale', usdBase: 499, inrBase: 49999, includedSeats: 10, usdExtra: 199, inrExtra: 19999, workspaces: 'Unlimited workspaces' },
  };

  const COUNTRY_RATES = {
    IN: { rate: 0.18, label: 'India GST (18% · SAC 998314)' },
    GB: { rate: 0.20, label: 'UK VAT (20%)' },
    DE: { rate: 0.19, label: 'EU VAT (19%)' },
    FR: { rate: 0.20, label: 'EU VAT (20%)' },
    NL: { rate: 0.21, label: 'EU VAT (21%)' },
    SG: { rate: 0.09, label: 'Singapore GST (9%)' },
    AU: { rate: 0.10, label: 'Australia GST (10%)' },
    AE: { rate: 0.05, label: 'UAE VAT (5%)' },
    CA: { rate: 0.13, label: 'Canada HST (13%)' },
    US: { rate: 0.0825, label: 'US Sales Tax (8.25%)' },
    ROW: { rate: 0, label: 'Export / Reverse Charge (0%)' },
  };

  function ensureModalDom() {
    if (document.getElementById('dkUpgradeModal')) return;
    const wrap = document.createElement('div');
    wrap.id = 'dkUpgradeModal';
    wrap.className = 'modal hidden';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'dkUpgradeModalTitle');
    wrap.innerHTML = `
      <div class="modal-card dk-upgrade-card">
        <div class="modal-header">
          <div>
            <h3 id="dkUpgradeModalTitle" style="margin:0;">Upgrade DocKernel Plan &amp; Seats</h3>
            <p id="dkUpgradeReason" class="dk-upgrade-sub">Select a seat plan, billing cycle, and payment currency.</p>
          </div>
          <button type="button" id="dkUpgradeCloseBtn" class="btn btn-sm">Close</button>
        </div>
        <div class="modal-body dk-upgrade-body">
          <div class="dk-upgrade-grid">
            <label class="dk-upgrade-field">
              <span>Plan Tier</span>
              <select id="dkUpPlan">
                <option value="starter">Starter — $99 / ₹9,999/mo (incl. 2 seats, +$49/extra)</option>
                <option value="pro" selected>Pro — $199 / ₹19,999/mo (incl. 5 seats, +$99/extra)</option>
                <option value="scale">Scale — $499 / ₹49,999/mo (incl. 10 seats, +$199/extra)</option>
              </select>
            </label>
            <label class="dk-upgrade-field">
              <span>Paid Seats (Unlimited)</span>
              <div class="dk-seat-stepper">
                <button type="button" id="dkUpSeatMinus" class="btn btn-sm" aria-label="Decrease seats">-</button>
                <input id="dkUpSeats" type="number" min="1" step="1" value="3" />
                <button type="button" id="dkUpSeatPlus" class="btn btn-sm" aria-label="Increase seats">+</button>
              </div>
            </label>
            <label class="dk-upgrade-field">
              <span>Billing Cycle</span>
              <select id="dkUpCycle">
                <option value="monthly">Monthly</option>
                <option value="annual">Annual (Save 20%)</option>
              </select>
            </label>
            <label class="dk-upgrade-field">
              <span>Currency &amp; Razorpay Gateway</span>
              <select id="dkUpCurrency">
                <option value="USD">USD ($) — Razorpay International (Cards, Links, Bank)</option>
                <option value="INR">INR (₹) — Razorpay India (UPI AutoPay, Cards, Bank)</option>
              </select>
            </label>
            <label class="dk-upgrade-field">
              <span>Renewal &amp; Billing Mode</span>
              <select id="dkUpBillingMode">
                <option value="auto_debit">Auto-Debit Subscription (Auto-Renew &amp; Receipt)</option>
                <option value="monthly_invoice">Monthly Invoice + Payment Link (Manual Pay)</option>
              </select>
            </label>
            <label class="dk-upgrade-field">
              <span>Billing Country (Tax Jurisdiction)</span>
              <select id="dkUpCountry">
                <option value="US">United States (+8.25% Sales Tax)</option>
                <option value="IN">India (+18% GST · SAC 998314)</option>
                <option value="GB">United Kingdom (+20% UK VAT)</option>
                <option value="DE">Germany (+19% EU VAT)</option>
                <option value="FR">France (+20% EU VAT)</option>
                <option value="NL">Netherlands (+21% EU VAT)</option>
                <option value="SG">Singapore (+9% GST)</option>
                <option value="AU">Australia (+10% GST)</option>
                <option value="AE">UAE (+5% VAT)</option>
                <option value="CA">Canada (+13% HST)</option>
                <option value="ROW">Rest of World / B2B Reverse Charge (0%)</option>
              </select>
            </label>
          </div>
          <label class="dk-upgrade-field" id="dkUpGstinWrap">
            <span>Tax ID / GSTIN / VAT ID (Optional for Tax Invoice)</span>
            <input id="dkUpGstin" type="text" maxlength="20" placeholder="e.g. 29ABCDE1234F1Z5 or EU VAT ID" />
          </label>
          <div id="dkUpGeoBanner" style="font-size:11.5px;color:#38bdf8;margin-bottom:8px;">Detecting location for currency &amp; tax...</div>
          <div class="dk-upgrade-summary" id="dkUpSummary">
            <div class="dk-up-row"><span>Base Price</span><strong id="dkUpBasePrice">$297.00</strong></div>
            <div class="dk-up-row" id="dkUpDiscountRow" style="display:none;color:#34d399;"><span>Annual Discount (20% off)</span><strong id="dkUpDiscount">-$0.00</strong></div>
            <div class="dk-up-row" id="dkUpGstRow"><span id="dkUpTaxLabel">Tax (0%)</span><strong id="dkUpGst">$0.00</strong></div>
            <div class="dk-up-row" style="font-size:12px;color:#94a3b8;"><span>Payment &amp; Cancel Grace Period</span><strong id="dkUpGraceDays">7 days</strong></div>
            <div class="dk-up-row dk-up-total"><span>Final Net Pay</span><strong id="dkUpTotal">$297.00</strong></div>
          </div>
          <div id="dkUpStatus" class="dk-up-status" aria-live="polite"></div>
        </div>
        <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:8px;padding:12px 16px;border-top:1px solid var(--border,rgba(148,163,184,0.2));">
          <button type="button" id="dkUpCancelBtn" class="btn btn-sm">Cancel</button>
          <button type="button" id="dkUpCheckoutBtn" class="btn btn-sm btn-primary">Proceed to Checkout</button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    const closeModal = () => wrap.classList.add('hidden');
    document.getElementById('dkUpgradeCloseBtn')?.addEventListener('click', closeModal);
    document.getElementById('dkUpCancelBtn')?.addEventListener('click', closeModal);
    document.getElementById('dkUpSeatMinus')?.addEventListener('click', () => {
      const inp = document.getElementById('dkUpSeats');
      if (inp) { inp.value = String(Math.max(1, Number(inp.value || 1) - 1)); recalcSummary(); }
    });
    document.getElementById('dkUpSeatPlus')?.addEventListener('click', () => {
      const inp = document.getElementById('dkUpSeats');
      if (inp) { inp.value = String(Math.max(1, Number(inp.value || 1) + 1)); recalcSummary(); }
    });
    for (const id of ['dkUpPlan', 'dkUpSeats', 'dkUpCycle', 'dkUpCurrency', 'dkUpCountry']) {
      document.getElementById(id)?.addEventListener('change', () => {
        if (id === 'dkUpCurrency' || id === 'dkUpCountry') window.__dkUserTouchedBilling = true;
        recalcSummary();
      });
      document.getElementById(id)?.addEventListener('input', recalcSummary);
    }
    document.getElementById('dkUpCheckoutBtn')?.addEventListener('click', runCheckout);
    recalcSummary();
    autoDetectLocationAndTax();
  }

  async function autoDetectLocationAndTax() {
    const banner = document.getElementById('dkUpGeoBanner');
    const countryEl = document.getElementById('dkUpCountry');
    const curEl = document.getElementById('dkUpCurrency');
    let cc = '';
    try {
      const r = await fetch('/api/billing/geo');
      const g = await r.json().catch(() => ({}));
      if (g?.ok && g.countryCode && g.countryCode !== 'ROW') cc = g.countryCode;
    } catch {}
    if (!cc) {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (/Calcutta|Kolkata/i.test(tz)) cc = 'IN';
      else if (/London/i.test(tz)) cc = 'GB';
      else if (/Berlin/i.test(tz)) cc = 'DE';
      else if (/Paris/i.test(tz)) cc = 'FR';
      else if (/Singapore/i.test(tz)) cc = 'SG';
      else if (/Sydney|Melbourne/i.test(tz)) cc = 'AU';
      else if (/Dubai/i.test(tz)) cc = 'AE';
      else if (/Toronto|Vancouver/i.test(tz)) cc = 'CA';
      else if (/America\//i.test(tz)) cc = 'US';
    }
    if (cc && countryEl && COUNTRY_RATES[cc] && !window.__dkUserTouchedBilling) {
      countryEl.value = cc;
      if (curEl) curEl.value = cc === 'IN' ? 'INR' : 'USD';
      if (banner) banner.textContent = `Detected location: ${cc} · Suggested ${cc === 'IN' ? 'INR (Razorpay)' : 'USD (Razorpay International)'} + ${COUNTRY_RATES[cc].label}`;
      recalcSummary();
    } else if (banner) {
      banner.textContent = 'Select your billing country to preview exact local tax & Final Net Pay.';
    }
  }

  function recalcSummary() {
    const plan = document.getElementById('dkUpPlan')?.value || 'pro';
    const seats = Math.max(1, Math.floor(Number(document.getElementById('dkUpSeats')?.value || 1)));
    const cycle = document.getElementById('dkUpCycle')?.value === 'annual' ? 'annual' : 'monthly';
    const currency = document.getElementById('dkUpCurrency')?.value === 'INR' ? 'INR' : 'USD';
    const countryEl = document.getElementById('dkUpCountry');
    const cc = String(countryEl?.value || (currency === 'INR' ? 'IN' : 'US')).toUpperCase();
    const taxCfg = COUNTRY_RATES[cc] || COUNTRY_RATES.ROW;
    const rate = PLAN_RATES[plan] || PLAN_RATES.pro;
    const baseMonthly = currency === 'INR' ? rate.inrBase : rate.usdBase;
    const extraUnit = currency === 'INR' ? rate.inrExtra : rate.usdExtra;
    const extraSeats = Math.max(0, seats - rate.includedSeats);
    const monthlyTotal = baseMonthly + extraSeats * extraUnit;
    const months = cycle === 'annual' ? 12 : 1;
    const raw = monthlyTotal * months;
    const discountAmt = cycle === 'annual' ? Math.round(raw * 0.2) : 0;
    const subtotal = raw - discountAmt;
    const taxRate = currency === 'INR' && cc === 'IN' ? 0.18 : taxCfg.rate;
    const tax = currency === 'INR' ? Math.round(subtotal * taxRate) : Math.round(subtotal * taxRate * 100) / 100;
    const total = Math.round((subtotal + tax) * 100) / 100;
    const sym = currency === 'INR' ? '₹' : '$';
    const fmt = (n) => currency === 'INR' ? `${sym}${Math.round(n).toLocaleString('en-IN')}` : `${sym}${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const baseEl = document.getElementById('dkUpBasePrice');
    const discRow = document.getElementById('dkUpDiscountRow');
    const discEl = document.getElementById('dkUpDiscount');
    const gstEl = document.getElementById('dkUpGst');
    const taxLbl = document.getElementById('dkUpTaxLabel');
    const totEl = document.getElementById('dkUpTotal');
    const gstRow = document.getElementById('dkUpGstRow');
    if (baseEl) baseEl.textContent = fmt(raw);
    if (discRow) discRow.style.display = cycle === 'annual' ? 'flex' : 'none';
    if (discEl) discEl.textContent = `-${fmt(discountAmt)}`;
    if (gstEl) gstEl.textContent = fmt(tax);
    if (taxLbl) taxLbl.textContent = taxCfg.label;
    if (totEl) totEl.textContent = fmt(total);
    if (gstRow) gstRow.style.display = 'flex';
    const graceEl = document.getElementById('dkUpGraceDays');
    if (graceEl) {
      const graceMap = { starter: 5, pro: 7, scale: 15 };
      graceEl.textContent = `${graceMap[plan] || 7} days`;
    }
  }

  async function runCheckout() {
    const statusEl = document.getElementById('dkUpStatus');
    const btn = document.getElementById('dkUpCheckoutBtn');
    const rawWs = String(window.__dkActiveWsSlug || document.getElementById('workspaceSelect')?.value || 'default').trim().toLowerCase();
    const wsSlug = /^[a-z0-9][a-z0-9-]{0,62}$/.test(rawWs) ? rawWs : 'default';
    const plan = document.getElementById('dkUpPlan')?.value || 'pro';
    const seats = Math.max(1, Math.floor(Number(document.getElementById('dkUpSeats')?.value || 1)));
    const billingCycle = document.getElementById('dkUpCycle')?.value || 'monthly';
    const currency = document.getElementById('dkUpCurrency')?.value || 'USD';
    const billingMode = document.getElementById('dkUpBillingMode')?.value || 'auto_debit';
    const countryCode = document.getElementById('dkUpCountry')?.value || (currency === 'INR' ? 'IN' : 'US');
    const gstin = document.getElementById('dkUpGstin')?.value || '';
    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = 'Creating secure checkout session...';
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wsSlug, plan, seats, billingCycle, currency, billingMode, countryCode, gstin, gateway: 'razorpay' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (statusEl) statusEl.textContent = data.error || 'Checkout failed.';
        return;
      }
      if (data.provider === 'stripe' && data.checkoutUrl && data.mode === 'live') {
        window.location.href = data.checkoutUrl;
        return;
      }
      if (data.provider === 'razorpay' && data.mode === 'live' && data.paymentLinkUrl) {
        window.open(data.paymentLinkUrl, '_blank', 'noopener');
      }
      if (data.provider === 'razorpay' && data.mode === 'live' && typeof window.Razorpay === 'function' && !data.paymentLinkUrl) {
        const rzp = new window.Razorpay({
          key: data.keyId,
          ...(data.subscriptionId ? { subscription_id: data.subscriptionId } : { amount: data.amountPaise, currency: data.currency || 'INR', order_id: data.orderId }),
          name: 'DocKernel',
          description: `${plan.toUpperCase()} (${seats} seats)`,
          handler: () => {
            if (statusEl) {
              const rUrl = `/api/billing/receipt?ws=${encodeURIComponent(wsSlug)}`;
              statusEl.innerHTML = `Payment captured! <a href="${rUrl}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;">View HTML Receipt</a> · <a href="${rUrl}&print=1" target="_blank" rel="noopener noreferrer" style="color:#34d399;">Download PDF</a>`;
            }
          },
        });
        rzp.open();
        return;
      }
      if (statusEl) {
        const rUrl = `/api/billing/receipt?ws=${encodeURIComponent(wsSlug)}`;
        statusEl.innerHTML = `Checkout ready (${data.provider.toUpperCase()} ${data.mode}): ${data.orderId || data.sessionId} · <a href="${rUrl}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;">View HTML Receipt</a> · <a href="${rUrl}&print=1" target="_blank" rel="noopener noreferrer" style="color:#34d399;">Download PDF</a>`;
      }
    } catch (e) {
      if (statusEl) statusEl.textContent = e.message || 'Network error.';
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  window.openDkUpgradeModal = function openDkUpgradeModal(opts = {}) {
    ensureModalDom();
    if (opts.plan && document.getElementById('dkUpPlan')) {
      document.getElementById('dkUpPlan').value = String(opts.plan).toLowerCase();
    }
    if (opts.reason && document.getElementById('dkUpgradeReason')) {
      document.getElementById('dkUpgradeReason').textContent = opts.reason;
    }
    if (opts.wsSlug) window.__dkActiveWsSlug = opts.wsSlug;
    recalcSummary();
    document.getElementById('dkUpgradeModal')?.classList.remove('hidden');
  };

  // Global 402 PAYMENT_REQUIRED interceptor on Studio & Dashboard (never loaded on /portal.html)
  const origFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const res = await origFetch(input, init);
    if (res && res.status === 402) {
      try {
        const clone = res.clone();
        const data = await clone.json().catch(() => ({}));
        if (data && (data.code === 'PAYMENT_REQUIRED' || data.code === 'WORKSPACE_LIMIT_REACHED' || data.error === 'PAYMENT_REQUIRED')) {
          window.openDkUpgradeModal({
            plan: data.requiredPlan || 'pro',
            reason: data.message || data.error || 'Upgrade required to unlock this capability.',
          });
        }
      } catch {}
    }
    return res;
  };
})();
