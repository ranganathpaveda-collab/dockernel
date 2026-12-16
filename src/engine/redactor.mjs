/**
 * Auto-PII & Secret Redaction Guard
 * Masks emails, bearer tokens, API keys, and sensitive identifiers
 * before captured runtime proofs are saved into `/docs/*.mdx`.
 * @param {string} text
 * @returns {{ redacted: string, redactionCount: number }}
 */
export function redactSensitiveData(text) {
  if (!text) return { redacted: '', redactionCount: 0 };
  let out = String(text);
  let redactionCount = 0;

  const rules = [
    { re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, mask: '[REDACTED_EMAIL]' },
    { re: /\b(?:sk-|sk_live_|sk_test_|AIza|rzp_live_|rzp_test_|ghp_)[A-Za-z0-9_\-]{8,}\b/g, mask: '[REDACTED_KEY]' },
    { re: /\bBearer\s+[A-Za-z0-9._\-]{10,}\b/gi, mask: 'Bearer [REDACTED_TOKEN]' },
    { re: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, mask: '[REDACTED_ID]' },
  ];

  for (const { re, mask } of rules) {
    out = out.replace(re, () => {
      redactionCount++;
      return mask;
    });
  }

  return { redacted: out, redactionCount };
}
