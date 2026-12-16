import fs from 'node:fs/promises';
import path from 'node:path';

export const SUPPORTED_LANGUAGES = {
  ta: {
    name: 'Tamil (தமிழ்)',
    terms: {
      'Architecture Overview': 'கட்டமைப்பு கண்ணோட்டம் (Architecture Overview)',
      'API & Endpoint Reference': 'API மற்றும் முனையக் குறிப்பு (API Reference)',
      'Installation & Environment Setup': 'நிறுவல் மற்றும் சூழல் அமைப்பு (Installation)',
      'Troubleshooting Guide': 'சிக்கல் தீர்க்கும் வழிகாட்டி (Troubleshooting)',
      'Privacy & Data Governance': 'தனியுரிமை மற்றும் தரவு ஆளுமை (Privacy Policy)',
      'Release Notes': 'வெளியீட்டுக் குறிப்புகள் (Release Notes)',
      'Product & End-User Guide': 'தயாரிப்பு மற்றும் பயனர் வழிகாட்டி (Product Guide)',
    },
  },
  hi: {
    name: 'Hindi (हिन्दी)',
    terms: {
      'Architecture Overview': 'आर्किटेक्चर अवलोकन (Architecture Overview)',
      'API & Endpoint Reference': 'API और एंडपॉइंट संदर्भ (API Reference)',
      'Installation & Environment Setup': 'इंस्टॉलेशन और सेटअप गाइड (Installation)',
      'Troubleshooting Guide': 'समस्या निवारण मार्गदर्शिका (Troubleshooting)',
      'Privacy & Data Governance': 'गोपनीयता और डेटा नीति (Privacy Policy)',
      'Release Notes': 'रिलीज़ नोट्स (Release Notes)',
      'Product & End-User Guide': 'उत्पाद और उपयोगकर्ता मार्गदर्शिका (Product Guide)',
    },
  },
  es: {
    name: 'Spanish (Español)',
    terms: {
      'Architecture Overview': 'Resumen de Arquitectura',
      'API & Endpoint Reference': 'Referencia de API y Endpoints',
      'Installation & Environment Setup': 'Guía de Instalación y Configuración',
      'Troubleshooting Guide': 'Guía de Solución de Problemas',
      'Privacy & Data Governance': 'Política de Privacidad y Gobernanza de Datos',
      'Release Notes': 'Notas de la Versión',
      'Product & End-User Guide': 'Guía del Producto y Usuario Final',
    },
  },
  de: {
    name: 'German (Deutsch)',
    terms: {
      'Architecture Overview': 'Architekturübersicht',
      'API & Endpoint Reference': 'API- und Endpunktreferenz',
      'Installation & Environment Setup': 'Installations- und Einrichtungsanleitung',
      'Troubleshooting Guide': 'Fehlerbehebungsleitfaden',
      'Privacy & Data Governance': 'Datenschutz- und Daten-Governance-Richtlinie',
      'Release Notes': 'Versionshinweise',
      'Product & End-User Guide': 'Produkt- und Benutzerhandbuch',
    },
  },
  fr: {
    name: 'French (Français)',
    terms: {
      'Architecture Overview': 'Aperçu de l’Architecture',
      'API & Endpoint Reference': 'Référence API et Points de Terminaison',
      'Installation & Environment Setup': 'Guide d’Installation et Configuration',
      'Troubleshooting Guide': 'Guide de Dépannage',
      'Privacy & Data Governance': 'Politique de Confidentialité et Gouvernance',
      'Release Notes': 'Notes de Version',
      'Product & End-User Guide': 'Guide Produit et Utilisateur',
    },
  },
  ja: {
    name: 'Japanese (日本語)',
    terms: {
      'Architecture Overview': 'アーキテクチャ概要',
      'API & Endpoint Reference': 'API・エンドポイントリファレンス',
      'Installation & Environment Setup': 'インストール・環境構築ガイド',
      'Troubleshooting Guide': 'トラブルシューティングガイド',
      'Privacy & Data Governance': 'プライバシー・データガバナンス方針',
      'Release Notes': 'リリースノート',
      'Product & End-User Guide': '製品・ユーザーガイド',
    },
  },
  ur: {
    name: 'Urdu (اردو)',
    dir: 'rtl',
    terms: {
      'Architecture Overview': 'آرکیٹیکچر کا جائزہ (Architecture Overview)',
      'API & Endpoint Reference': 'API اور اینڈ پوائنٹ حوالہ (API Reference)',
      'Installation & Environment Setup': 'تنصیب اور ماحول کی ترتیب (Installation)',
      'Troubleshooting Guide': 'مسائل کے حل کی گائیڈ (Troubleshooting)',
      'Privacy & Data Governance': 'رازداری اور ڈیٹا گورننس پالیسی (Privacy Policy)',
      'Release Notes': 'ریلیز نوٹس (Release Notes)',
      'Product & End-User Guide': 'پروڈکٹ اور صارف گائیڈ (Product Guide)',
    },
  },
};

function translateDeterministic(content, langCode) {
  const lang = SUPPORTED_LANGUAGES[langCode];
  if (!lang) return content;
  let out = content;
  for (const [en, localized] of Object.entries(lang.terms)) {
    out = out.replaceAll(en, localized);
  }
  return `> **[Localized: ${lang.name}]** Translated by DocKernel i18n Engine.\n\n` + out;
}

/**
 * Translate `/docs/*.mdx` into target languages (`ta`, `hi`, `es`, `de`, `fr`, `ja`)
 * and write localized MDX + HTML portal bundles under `docs/i18n/<lang>/`.
 * @param {{ rootDir: string, languages: string[], provider?: string, model?: string, apiKey?: string }} opts
 */
export async function translateDocumentation(opts) {
  const resolvedRoot = path.resolve(opts.rootDir);
  const docsDir = path.join(resolvedRoot, 'docs');
  const entries = await fs.readdir(docsDir, { withFileTypes: true });
  const mdFiles = entries.filter((e) => e.isFile() && /\.(md|mdx)$/i.test(e.name)).map((e) => e.name).sort();

  const targetLangs = (opts.languages || ['ta', 'es']).filter((l) => SUPPORTED_LANGUAGES[l]);
  const generated = [];

  for (const langCode of targetLangs) {
    const langDir = path.join(docsDir, 'i18n', langCode);
    await fs.mkdir(langDir, { recursive: true });
    const htmlSections = [];

    for (const fileName of mdFiles) {
      const content = await fs.readFile(path.join(docsDir, fileName), 'utf8');
      const translated = translateDeterministic(content, langCode);
      await fs.writeFile(path.join(langDir, fileName), translated, 'utf8');
      generated.push(`docs/i18n/${langCode}/${fileName}`);
      const escaped = translated.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      htmlSections.push(`<section style="background:#0f172a;border:1px solid #243154;border-radius:10px;padding:16px;margin-bottom:16px;"><h2>${fileName}</h2><pre style="white-space:pre-wrap;">${escaped}</pre></section>`);
    }

    const dirAttr = SUPPORTED_LANGUAGES[langCode].dir === 'rtl' ? ' dir="rtl"' : '';
    const portalHtml = `<!doctype html><html lang="${langCode}"${dirAttr}><head><meta charset="utf-8"/><title>${SUPPORTED_LANGUAGES[langCode].name} — DocKernel Portal</title></head><body style="background:#070b18;color:#f1f5f9;font-family:system-ui,sans-serif;max-width:960px;margin:2rem auto;padding:0 1.5rem;"><h1>${SUPPORTED_LANGUAGES[langCode].name}</h1>${htmlSections.join('')}</body></html>`;
    await fs.writeFile(path.join(langDir, 'portal.html'), portalHtml, 'utf8');
    generated.push(`docs/i18n/${langCode}/portal.html`);
  }

  return {
    languages: targetLangs,
    generatedCount: generated.length,
    generated,
  };
}
