(function () {
  if (typeof window === 'undefined' || window.DocKernelConsent) return;
  var STORAGE_KEY = 'dk_cookie_consent_v1';
  var script = document.currentScript || document.querySelector('script[src*="cookie-consent.js"]');
  var region = ((script && script.getAttribute('data-region')) || 'gdpr').toLowerCase();
  var brand = (script && script.getAttribute('data-brand')) || document.title.split('|')[0].trim() || 'This Website';
  var policyUrl = (script && script.getAttribute('data-policy-url')) || '/privacy';

  function pushConsentMode(state) {
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    var analytics = state.analytics ? 'granted' : 'denied';
    var marketing = state.marketing ? 'granted' : 'denied';
    gtag('consent', 'update', {
      analytics_storage: analytics,
      ad_storage: marketing,
      ad_user_data: marketing,
      ad_personalization: marketing,
      functionality_storage: 'granted',
      security_storage: 'granted'
    });
  }

  function saveConsent(prefs) {
    var payload = {
      essential: true,
      analytics: Boolean(prefs.analytics),
      marketing: Boolean(prefs.marketing),
      region: region,
      updatedAt: new Date().toISOString()
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(payload)); } catch (e) {}
    pushConsentMode(payload);
    window.dispatchEvent(new CustomEvent('dockernel:consent', { detail: payload }));
    var el = document.getElementById('dkCookieBanner');
    if (el) el.remove();
    return payload;
  }

  function readConsent() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function renderBanner() {
    if (document.getElementById('dkCookieBanner')) return;
    var wrap = document.createElement('div');
    wrap.id = 'dkCookieBanner';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', 'Cookie Consent Preferences');
    wrap.style.cssText = 'position:fixed;bottom:16px;right:16px;left:16px;max-width:460px;margin-left:auto;z-index:99999;background:#0b1224;color:#e2e8f0;border:1px solid rgba(56,189,248,0.45);border-radius:14px;padding:16px;font-family:system-ui,-apple-system,sans-serif;font-size:13px;box-shadow:0 18px 48px rgba(2,6,23,0.65);';
    var regLabel = region === 'dpdp' ? 'India DPDP Act 2023' : (region === 'ccpa' ? 'CCPA / CPRA' : 'GDPR');
    wrap.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
        '<strong style="font-size:14px;color:#fff;">Cookie &amp; Privacy Preferences</strong>' +
        '<span style="font-size:10px;padding:2px 8px;border-radius:999px;background:rgba(56,189,248,0.16);color:#7dd3fc;border:1px solid rgba(56,189,248,0.35);">' + regLabel + '</span>' +
      '</div>' +
      '<p style="margin:0 0 10px;line-height:1.45;color:#cbd5e1;">' + brand + ' uses essential cookies for security and optional analytics cookies to improve your experience. See our <a href="' + policyUrl + '" style="color:#7dd3fc;">Privacy Policy</a>.</p>' +
      '<div id="dkCookiePrefs" style="display:none;margin-bottom:10px;padding:8px 10px;background:#060b18;border-radius:8px;border:1px solid rgba(148,163,184,0.2);">' +
        '<label style="display:flex;align-items:center;gap:6px;margin-bottom:4px;"><input type="checkbox" checked disabled /> Essential Security &amp; Session (Always On)</label>' +
        '<label style="display:flex;align-items:center;gap:6px;margin-bottom:4px;cursor:pointer;"><input type="checkbox" id="dkCkAnalytics" checked /> Analytics (Google Consent Mode v2)</label>' +
        '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="dkCkMarketing" /> Marketing &amp; Attribution</label>' +
      '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">' +
        '<button type="button" id="dkCkManageBtn" style="background:transparent;color:#cbd5e1;border:1px solid rgba(148,163,184,0.35);border-radius:8px;padding:6px 10px;cursor:pointer;font-size:12px;">Preferences</button>' +
        '<button type="button" id="dkCkEssentialBtn" style="background:#1e293b;color:#f8fafc;border:1px solid rgba(148,163,184,0.35);border-radius:8px;padding:6px 10px;cursor:pointer;font-size:12px;">Essential Only</button>' +
        '<button type="button" id="dkCkAcceptBtn" style="background:#0ea5e9;color:#04121f;border:none;border-radius:8px;padding:6px 12px;cursor:pointer;font-weight:700;font-size:12px;">Accept All</button>' +
      '</div>';
    document.body.appendChild(wrap);
    document.getElementById('dkCkManageBtn').onclick = function () {
      var p = document.getElementById('dkCookiePrefs');
      if (p) p.style.display = p.style.display === 'none' ? 'block' : 'none';
    };
    document.getElementById('dkCkEssentialBtn').onclick = function () {
      saveConsent({ analytics: false, marketing: false });
    };
    document.getElementById('dkCkAcceptBtn').onclick = function () {
      var p = document.getElementById('dkCookiePrefs');
      if (p && p.style.display === 'block') {
        var a = document.getElementById('dkCkAnalytics');
        var m = document.getElementById('dkCkMarketing');
        saveConsent({ analytics: Boolean(a && a.checked), marketing: Boolean(m && m.checked) });
      } else {
        saveConsent({ analytics: true, marketing: true });
      }
    };
  }

  window.DocKernelConsent = {
    getConsent: readConsent,
    setConsent: saveConsent,
    openPreferences: renderBanner,
    reset: function () { try { localStorage.removeItem(STORAGE_KEY); } catch (e) {} renderBanner(); }
  };

  var existing = readConsent();
  if (existing) {
    pushConsentMode(existing);
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderBanner);
  } else {
    renderBanner();
  }
})();
