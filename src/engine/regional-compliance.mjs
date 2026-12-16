export const REGIONAL_PROFILES = {
  IN: {
    country: 'IN',
    regionName: 'India',
    currency: 'INR',
    taxSystem: 'INDIA_GST',
    frameworkLabel: 'DPDP Act 2023 + RBI/NPCI + GST (SAC 998314)',
    suggestedLanguages: ['en', 'ta', 'hi', 'ur'],
    controls: [
      'Consent notice & Data Principal rights (DPDP Act 2023)',
      'Data localization & RBI payment audit logging',
      'GST SAC 998314 invoicing with CGST/SGST or IGST split',
    ],
  },
  GB: {
    country: 'GB',
    regionName: 'United Kingdom',
    currency: 'GBP',
    taxSystem: 'UK_VAT',
    frameworkLabel: 'UK-GDPR + Data Protection Act 2018 + FCA',
    suggestedLanguages: ['en'],
    controls: [
      'Lawful basis & ICO-compliant privacy disclosures (UK-GDPR)',
      'International Data Transfer Agreement (IDTA) safeguards',
      'UK VAT-compliant commercial receipting',
    ],
  },
  EU: {
    country: 'EU',
    regionName: 'European Union',
    currency: 'EUR',
    taxSystem: 'EU_VAT',
    frameworkLabel: 'EU GDPR + EU AI Act + NIS2',
    suggestedLanguages: ['en', 'de', 'fr', 'es'],
    controls: [
      'GDPR Article 13/14 transparency & right-to-erasure workflows',
      'EU AI Act transparency & model provenance logging',
      'Reverse-charge B2B EU VAT commercial invoicing',
    ],
  },
  AE: {
    country: 'AE',
    regionName: 'United Arab Emirates',
    currency: 'AED',
    taxSystem: 'UAE_VAT',
    frameworkLabel: 'UAE PDPL (Federal Decree-Law 45/2021) + DIFC',
    suggestedLanguages: ['en', 'ar'],
    controls: [
      'Explicit consent & cross-border transfer controls (UAE PDPL)',
      'Bilingual English + RTL Arabic documentation readiness',
      'UAE 5% VAT / FTA-aligned commercial receipting',
    ],
  },
  SG: {
    country: 'SG',
    regionName: 'Singapore',
    currency: 'SGD',
    taxSystem: 'SG_GST',
    frameworkLabel: 'Singapore PDPA + MAS TRM Guidelines',
    suggestedLanguages: ['en'],
    controls: [
      'PDPA Purpose Limitation & Data Protection Officer (DPO) contact',
      'MAS Technology Risk Management (TRM) change & audit controls',
      'Singapore GST-compliant commercial receipting',
    ],
  },
  US: {
    country: 'US',
    regionName: 'United States / Global',
    currency: 'USD',
    taxSystem: 'US_COMMERCIAL',
    frameworkLabel: 'SOC 2 Type II + HIPAA + CCPA/CPRA',
    suggestedLanguages: ['en', 'es'],
    controls: [
      'SOC 2 Trust Services Criteria (Security, Availability, Confidentiality)',
      'CCPA/CPRA Do-Not-Sell / Data Deletion disclosures',
      'HIPAA PHI redaction & BAA readiness where healthcare preset is active',
    ],
  },
};

const EU_COUNTRIES = new Set(['DE', 'FR', 'NL', 'ES', 'IT', 'IE', 'AT', 'BE', 'PT', 'SE', 'FI', 'DK', 'PL']);

export function getRegionalComplianceProfile(countryCode = 'US') {
  const cc = String(countryCode || 'US').toUpperCase().slice(0, 2);
  if (EU_COUNTRIES.has(cc)) {
    return { ...REGIONAL_PROFILES.EU, detectedCountry: cc };
  }
  const base = REGIONAL_PROFILES[cc] || REGIONAL_PROFILES.US;
  return { ...base, detectedCountry: cc };
}
