export const TRANSLATION_GLOSSARY = {
  ta: {
    name: 'Tamil (தமிழ்)',
    terms: {
      'Architecture Overview': 'கட்டமைப்பு கண்ணோட்டம்',
      'Table of Contents': 'உள்ளடக்க அட்டவணை',
      'Reference Links & Resources': 'குறிப்பு இணைப்புகள் மற்றும் வளங்கள்',
      'Revision History': 'திருத்த வரலாறு',
      'Compliance & Sign-Off Appendix': 'இணக்கம் மற்றும் ஒப்புதல் இணைப்பு',
      'System Requirements': 'கணினி தேவைகள்',
      'Getting Started': 'தொடங்குதல்',
    },
  },
  hi: {
    name: 'Hindi (हिन्दी)',
    terms: {
      'Architecture Overview': 'आर्किटेक्चर अवलोकन',
      'Table of Contents': 'विषय सूची',
      'Reference Links & Resources': 'संदर्भ लिंक और संसाधन',
      'Revision History': 'संशोधन इतिहास',
      'Compliance & Sign-Off Appendix': 'अनुपालन और स्वीकृति परिशिष्ट',
      'System Requirements': 'सिस्टम आवश्यकताएँ',
      'Getting Started': 'शुरुआत करें',
    },
  },
  es: {
    name: 'Spanish (Español)',
    terms: {
      'Architecture Overview': 'Resumen de Arquitectura',
      'Table of Contents': 'Tabla de Contenidos',
      'Reference Links & Resources': 'Enlaces de Referencia y Recursos',
      'Revision History': 'Historial de Revisiones',
      'Compliance & Sign-Off Appendix': 'Apéndice de Cumplimiento y Aprobación',
      'System Requirements': 'Requisitos del Sistema',
      'Getting Started': 'Primeros Pasos',
    },
  },
  de: {
    name: 'German (Deutsch)',
    terms: {
      'Architecture Overview': 'Architekturübersicht',
      'Table of Contents': 'Inhaltsverzeichnis',
      'Reference Links & Resources': 'Referenzlinks und Ressourcen',
      'Revision History': 'Änderungshistorie',
      'Compliance & Sign-Off Appendix': 'Compliance- und Freigabeanhang',
      'System Requirements': 'Systemanforderungen',
      'Getting Started': 'Erste Schritte',
    },
  },
};

export async function translateGuideContent({ content = '', targetLang = 'en', env = {} } = {}) {
  const lang = String(targetLang || 'en').trim().toLowerCase();
  const raw = String(content || '');
  if (!raw.trim() || lang === 'en') {
    return { status: 200, payload: { ok: true, targetLang: 'en', mode: 'passthrough', translatedMdx: raw } };
  }

  const dict = TRANSLATION_GLOSSARY[lang];
  if (!dict) {
    return { status: 400, payload: { ok: false, error: `Unsupported targetLang "${lang}". Use en, ta, hi, es, or de.` } };
  }

  // Extract protected USER_CONTENT and fenced code blocks so they are never corrupted
  const protectedBlocks = [];
  let work = raw
    .replace(/<!--\s*USER_CONTENT_START\s*-->[\s\S]*?<!--\s*USER_CONTENT_END\s*-->/g, (m) => {
      protectedBlocks.push(m);
      return `__DK_PROTECTED_${protectedBlocks.length - 1}__`;
    })
    .replace(/```[\s\S]*?```/g, (m) => {
      protectedBlocks.push(m);
      return `__DK_PROTECTED_${protectedBlocks.length - 1}__`;
    });

  // Apply deterministic terminology localization
  for (const [enTerm, localTerm] of Object.entries(dict.terms)) {
    work = work.replace(new RegExp(enTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), localTerm);
  }

  let mode = 'glossary';
  if (env.AI && typeof env.AI.run === 'function' && work.length <= 12000) {
    try {
      const aiRes = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
        messages: [
          {
            role: 'system',
            content: `Translate the Markdown prose to ${dict.name}. Preserve all Markdown syntax, tables, URLs, backticks, and __DK_PROTECTED_*__ tokens verbatim.`,
          },
          { role: 'user', content: work },
        ],
      });
      const candidate = String(aiRes?.response || '').trim();
      if (candidate && candidate.length > 40) {
        work = candidate;
        mode = 'workers_ai';
      }
    } catch {
      // Fallback to deterministic glossary translation
    }
  }

  const restored = work.replace(/__DK_PROTECTED_(\d+)__/g, (_, i) => protectedBlocks[Number(i)] || '');
  return {
    status: 200,
    payload: {
      ok: true,
      targetLang: lang,
      languageName: dict.name,
      mode,
      translatedMdx: restored,
    },
  };
}
