/**
 * Reguli stricte de conformitate educativă pentru răspunsurile agentului InvestMind:
 * 1. Nu promite randamente viitoare („va crește sigur”, „randament garantat”).
 * 2. Nu dă ordine imperatve („cumpără acum”, „vinde acum”).
 * 3. Spune explicit „nu știu” / „date indisponibile” când informațiile lipsesc.
 * 4. Marchează clar Faptele (din date cu sursă și dată) față de Opinii / Interpretări educative.
 */

export interface GuardrailCheckResult {
  text: string;
  adjusted: boolean;
  warnings: string[];
}

const DIRECT_COMMAND_PATTERNS: Array<{ pattern: RegExp; replacement: string; reason: string }> = [
  {
    pattern: /\b(cumpără acum|cumpara acum|cumpără imediat|cumpara imediat|trebuie să cumperi|trebuie sa cumperi)\b/gi,
    replacement: 'merită analizată atent înainte de o eventuală decizie (nu este un îndemn de cumpărare)',
    reason: 'Eliminat îndemn imperativ de cumpărare',
  },
  {
    pattern: /\b(vinde acum|vinde imediat|trebuie să vinzi|trebuie sa vinzi|lichidează tot|lichideaza tot)\b/gi,
    replacement: 'merită reevaluată obiectiv față de teza ta inițială (nu este un ordin de vânzare)',
    reason: 'Eliminat îndemn imperativ de vânzare',
  },
  {
    pattern: /\b(randament garantat|profit garantat|câștig sigur|castig sigur|va crește sigur|va creste sigur|fără risc|fara risc)\b/gi,
    replacement: 'scenariu posibil (fără nicio garanție privind randamentul viitor)',
    reason: 'Eliminată promisiunea de randament sau absență a riscului',
  },
];

export function sanitizeAndEnforceAgentGuardrails(rawText: string): GuardrailCheckResult {
  let text = (rawText || '').trim();
  const warnings: string[] = [];
  let adjusted = false;

  if (!text) {
    return {
      text:
        'Nu știu — nu am primit un răspuns complet din partea modelului pentru a formula analiza.\n\n' +
        'Fapte: Niciun rezultat valid generat.\n' +
        'Opinii / Interpretări educative: Încearcă să reformulezi întrebarea sau verifică setările modelului.',
      adjusted: true,
      warnings: ['Răspuns gol înlocuit cu mesaj explicit „Nu știu”.'],
    };
  }

  for (const rule of DIRECT_COMMAND_PATTERNS) {
    if (rule.pattern.test(text)) {
      text = text.replace(rule.pattern, rule.replacement);
      adjusted = true;
      warnings.push(rule.reason);
    }
  }

  // Verificăm dacă există marcarea clară între Fapte și Opinii/Interpretări; dacă lipsește, o adăugăm discret la final
  const hasFactsMarker = /\bfapte\b/i.test(text);
  const hasOpinionMarker = /\b(opinii|interpretări|interpretari|evaluare educativă|evaluare educativa)\b/i.test(text);

  if (!hasFactsMarker || !hasOpinionMarker) {
    text +=
      '\n\n---\n' +
      'Delimitare Fapte vs. Opinii: Cifrele, cotațiile și indicatorii citați din unelte reprezintă fapte la data sursei menționate; concluziile și scenariile de risc reprezintă interpretări educative (opinii analitice), nu certitudini sau ordine de tranzacționare.';
    adjusted = true;
  }

  return {
    text,
    adjusted,
    warnings,
  };
}
