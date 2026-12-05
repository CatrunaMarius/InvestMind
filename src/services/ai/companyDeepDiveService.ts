/**
 * Serviciu client pentru generarea analizelor aprofundate de companie cu AI:
 * 1. Rezumat ultimul raport / conferință de rezultate (transcript)
 * 2. Analiză duală „Bull vs. Bear” (argumente pro și contra)
 *
 * Apelează endpoint-ul server-side securizat (/api/ai/company-insights) folosind Gemini 4 Hydrogen,
 * și expune transparent orice eroare API împreună cu o sinteză deterministă locală de rezervă.
 */
import type {
  CompanyAiBullBearReport,
  CompanyAiTranscriptSummary,
  CompanyProfile,
  CompanySeekingAlphaSupplement,
  FactorGradesAssessment,
} from '../../types/finance';
import { formatNumber, formatPercent, UNAVAILABLE_LABEL } from '../../utils/formatters';
import { computeLatestRevenueGrowthPercent } from '../../utils/screenerCalc';
import { authorizedFetch } from '../security/authClient';

function buildContextSummary(
  company: CompanyProfile,
  supplement?: CompanySeekingAlphaSupplement | null,
  factorGrades?: FactorGradesAssessment | null,
): string {
  const f = company.fundamentals;
  const revG = computeLatestRevenueGrowthPercent(company);
  const lines = [
    `Simbol: ${company.ticker} (${company.name}) · Sector: ${company.sector} · Țară: ${company.country} · Tip: ${company.assetType ?? 'Acțiune'}`,
    `Preț curent: ${company.currentPrice} ${company.currency} · Capitalizare: ${company.marketCapBillions ?? UNAVAILABLE_LABEL} mld.`,
    `Evaluare: P/E=${f.pe ?? UNAVAILABLE_LABEL}, P/B=${f.pb ?? UNAVAILABLE_LABEL}, PEG=${f.peg ?? UNAVAILABLE_LABEL}, EV/EBITDA=${f.evToEbitda ?? UNAVAILABLE_LABEL}`,
    `Profitabilitate: ROE=${f.roe ?? UNAVAILABLE_LABEL}%, ROIC=${f.roic ?? UNAVAILABLE_LABEL}%, Marjă netă=${f.netMargin ?? UNAVAILABLE_LABEL}%, D/E=${f.debtToEquity ?? UNAVAILABLE_LABEL}, FCF=${f.freeCashFlow ?? UNAVAILABLE_LABEL} mld.`,
    `Creștere venituri YoY: ${revG !== null ? formatPercent(revG, 1, true) : UNAVAILABLE_LABEL}`,
    `Dividende: ${company.dividend.paysDividend ? `Yield ${company.dividend.yieldPercent}%, Payout ${company.dividend.payoutRatio}%, ${company.dividend.consecutiveGrowthYears} ani creștere` : 'Nu plătește dividende'}`,
  ];

  if (factorGrades) {
    lines.push(
      `Note factori vs sector: General=${factorGrades.overallGrade}, ` +
        factorGrades.factors.map((fac) => `${fac.label}=${fac.grade}`).join(', '),
    );
  }

  if (supplement?.transcript) {
    lines.push(
      `Conferință ${supplement.transcript.quarterLabel} (${supplement.transcript.callDate}):`,
      `Puncte raportate: ${supplement.transcript.keyHighlights.join(' | ')}`,
      `Riscuri raportate: ${supplement.transcript.risksMentioned.join(' | ')}`,
      `Ton sursă: ${supplement.transcript.managementTone} — ${supplement.transcript.managementToneReasonRo}`,
    );
  }

  if (supplement?.dividendChange) {
    lines.push(
      `Schimbare dividend: ${supplement.dividendChange.changeType} (${supplement.dividendChange.changePercent}%): ${supplement.dividendChange.reasonRo}`,
    );
  }

  return lines.join('\n');
}

export function buildDeterministicTranscriptSummary(
  company: CompanyProfile,
  supplement?: CompanySeekingAlphaSupplement | null,
  apiNote?: string,
): CompanyAiTranscriptSummary {
  const tr = supplement?.transcript;
  if (!tr) {
    return {
      mode: 'transcript',
      providerLabel: 'Analiză deterministă locală',
      usedFallback: true,
      apiNote,
      quarterLabel: 'Indisponibil',
      callDate: company.lastUpdated.slice(0, 10),
      source: supplement?.source ?? company.source,
      keyHighlights: [
        `${company.ticker} (${company.name}) nu publică teleconferințe trimestriale de rezultate (${company.assetType === 'ETF' ? 'fond ETF diversificat' : 'date indisponibile'}).`,
        `Prețul curent este ${formatNumber(company.currentPrice, 2)} ${company.currency}, cu evoluție monitorizabilă prin indicatorii de portofoliu.`,
      ],
      risks: [
        'Lipsesc comentariile executive directe; evaluarea se bazează pe prospectul fondului și serii istorice de preț.',
      ],
      managementTone: 'Indisponibil',
      toneJustificationRo: 'Nu există transcript trimestrial aplicabil acestui instrument.',
      factsVsOpinionsNoteRo:
        'Informație factuală: instrumentul nu raportează conferințe trimestriale de câștiguri.',
    };
  }

  return {
    mode: 'transcript',
    providerLabel: apiNote ? 'Sinteză structurată locală (API indisponibil)' : 'Sinteză structurată din raport',
    usedFallback: true,
    apiNote,
    quarterLabel: tr.quarterLabel,
    callDate: tr.callDate,
    source: tr.source,
    keyHighlights: tr.keyHighlights,
    risks: tr.risksMentioned,
    managementTone: tr.managementTone,
    toneJustificationRo: tr.managementToneReasonRo,
    factsVsOpinionsNoteRo:
      'Faptele provin din punctele financiare ale raportului oficial, iar încadrarea tonului este o interpretare descriptivă fără recomandare de tranzacționare.',
  };
}

export function buildDeterministicBullBearReport(
  company: CompanyProfile,
  supplement?: CompanySeekingAlphaSupplement | null,
  factorGrades?: FactorGradesAssessment | null,
  apiNote?: string,
): CompanyAiBullBearReport {
  const f = company.fundamentals;
  const revG = computeLatestRevenueGrowthPercent(company);
  const bullArguments: string[] = [];
  const bearArguments: string[] = [];
  const missing: string[] = [];

  if (f.roic !== null && f.roic >= 15) {
    bullArguments.push(
      `Eficiență ridicată a capitalului: ROIC de ${formatPercent(f.roic, 1)} și ROE de ${f.roe !== null ? formatPercent(f.roe, 1) : UNAVAILABLE_LABEL}, peste media uzuală a companiilor mature.`,
    );
  }
  if (f.freeCashFlow !== null && f.freeCashFlow > 0) {
    bullArguments.push(
      `Generare pozitivă de numerar real: Free Cash Flow anual de ${formatNumber(f.freeCashFlow, 2)} mld. ${company.currency}, care susține investițiile sau returnările către acționari.`,
    );
  }
  if (revG !== null && revG > 5) {
    bullArguments.push(
      `Creștere anuală solidă a vânzărilor (${formatPercent(revG, 1, true)}) susținută de poziția din sectorul ${company.sector}.`,
    );
  }
  if (company.dividend.paysDividend && (company.dividend.consecutiveGrowthYears ?? 0) >= 10) {
    bullArguments.push(
      `Disciplină confirmată de distribuție: ${company.dividend.consecutiveGrowthYears} ani consecutivi de creștere a dividendului (randament curent ${formatPercent(company.dividend.yieldPercent, 2)}).`,
    );
  }
  if (bullArguments.length < 2) {
    bullArguments.push(
      `${company.ticker} oferă expunere în sectorul ${company.sector} (${company.country}) cu profil transparent pe ${company.exchange}.`,
    );
  }

  if (f.pe !== null && f.pe >= 28) {
    bearArguments.push(
      `Evaluare exigentă: multiplu P/E de ${formatNumber(f.pe, 1)}x lasă o marjă mică de eroare dacă creșterea încetinește sau dobânzile rămân ridicate.`,
    );
  }
  if (f.debtToEquity !== null && f.debtToEquity >= 1.4) {
    bearArguments.push(
      `Grad ridicat de îndatorare contabil (D/E = ${formatNumber(f.debtToEquity, 2)}x), ceea ce poate crește cheltuielile cu dobânzile la refinanțare.`,
    );
  }
  if (revG !== null && revG < 2) {
    bearArguments.push(
      `Încetinire sau contracție a veniturilor (${formatPercent(revG, 1, true)}), punând presiune pe marjele viitoare.`,
    );
  }
  if (supplement?.dividendChange?.changeType === 'taiat') {
    bearArguments.push(
      `Reducere recentă a dividendului (${formatPercent(supplement.dividendChange.changePercent, 1, true)}): ${supplement.dividendChange.reasonRo}`,
    );
  }
  if (supplement?.transcript?.risksMentioned?.length) {
    bearArguments.push(`Risc raportat oficial: ${supplement.transcript.risksMentioned[0]}`);
  }
  if (bearArguments.length < 2) {
    bearArguments.push(
      `Riscul de piață și expunerea pe moneda ${company.currency} pot genera volatilitate indiferent de calitatea activului.`,
    );
  }

  if (f.freeCashFlow === null) {
    missing.push('Free Cash Flow (indisponibil pentru acest sector / instrument).');
  }
  if ((supplement?.consensusEstimates?.length ?? 0) === 0) {
    missing.push('Estimările consens trimestriale ale analiștilor lipsesc.');
  }
  if (factorGrades) {
    const unavail = factorGrades.factors.filter((fac) => fac.score === null).map((fac) => fac.label);
    if (unavail.length > 0) {
      missing.push(`Factori indisponibili pe acest profil: ${unavail.join(', ')}.`);
    }
  }
  missing.push('Urmărirea următorului raport financiar și compararea cu teza ta personală din Jurnal.');

  return {
    mode: 'bull_bear',
    providerLabel: apiNote ? 'Analiză deterministă locală (API indisponibil)' : 'Analiză deterministă locală',
    usedFallback: true,
    apiNote,
    generatedAt: new Date().toISOString().slice(0, 10),
    source: `${supplement?.source ?? company.source}`,
    bullArguments: bullArguments.slice(0, 4),
    bearArguments: bearArguments.slice(0, 4),
    missingOrInvalidatingFactors: missing.slice(0, 3),
    educationalDisclaimerRo:
      'Analiză strict educativă ce separă datele financiare observate de interpretări; nu reprezintă recomandare de cumpărare sau vânzare.',
  };
}

export async function generateCompanyTranscriptSummary(
  company: CompanyProfile,
  supplement?: CompanySeekingAlphaSupplement | null,
  factorGrades?: FactorGradesAssessment | null,
): Promise<CompanyAiTranscriptSummary> {
  if (!supplement?.transcript) {
    return buildDeterministicTranscriptSummary(company, supplement);
  }

  try {
    const res = await authorizedFetch('/api/ai/company-insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'transcript',
        ticker: company.ticker,
        companyName: company.name,
        contextSummary: buildContextSummary(company, supplement, factorGrades),
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as Partial<CompanyAiTranscriptSummary>;
      if (Array.isArray(data.keyHighlights) && data.keyHighlights.length > 0) {
        return {
          mode: 'transcript',
          providerLabel: 'Gemini 4 Hydrogen (Server-side)',
          usedFallback: false,
          quarterLabel: supplement.transcript.quarterLabel,
          callDate: supplement.transcript.callDate,
          source: supplement.transcript.source,
          keyHighlights: data.keyHighlights,
          risks: Array.isArray(data.risks) && data.risks.length > 0 ? data.risks : supplement.transcript.risksMentioned,
          managementTone: data.managementTone || supplement.transcript.managementTone,
          toneJustificationRo: data.toneJustificationRo || supplement.transcript.managementToneReasonRo,
          factsVsOpinionsNoteRo:
            data.factsVsOpinionsNoteRo ||
            'Faptele raportate sunt extrase din datele conferinței; tonul este o interpretare educativă.',
        };
      }
    }

    let apiErr = `Serviciul Gemini a răspuns cu status ${res.status}.`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody?.error) apiErr = errBody.error;
    } catch {
      // ignore json parse failure
    }
    return buildDeterministicTranscriptSummary(company, supplement, apiErr);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Conexiunea cu serverul AI a eșuat.';
    return buildDeterministicTranscriptSummary(company, supplement, msg);
  }
}

export async function generateCompanyBullBearReport(
  company: CompanyProfile,
  supplement?: CompanySeekingAlphaSupplement | null,
  factorGrades?: FactorGradesAssessment | null,
): Promise<CompanyAiBullBearReport> {
  try {
    const res = await authorizedFetch('/api/ai/company-insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'bull_bear',
        ticker: company.ticker,
        companyName: company.name,
        contextSummary: buildContextSummary(company, supplement, factorGrades),
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as Partial<CompanyAiBullBearReport>;
      if (Array.isArray(data.bullArguments) && data.bullArguments.length > 0) {
        return {
          mode: 'bull_bear',
          providerLabel: 'Gemini 4 Hydrogen (Server-side)',
          usedFallback: false,
          generatedAt: new Date().toISOString().slice(0, 10),
          source: supplement?.source ?? company.source,
          bullArguments: data.bullArguments,
          bearArguments: Array.isArray(data.bearArguments) ? data.bearArguments : [],
          missingOrInvalidatingFactors: Array.isArray(data.missingOrInvalidatingFactors)
            ? data.missingOrInvalidatingFactors
            : [],
          educationalDisclaimerRo:
            data.educationalDisclaimerRo ||
            'Material educativ fără recomandare de cumpărare sau vânzare.',
        };
      }
    }

    let apiErr = `Serviciul Gemini a răspuns cu status ${res.status}.`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody?.error) apiErr = errBody.error;
    } catch {
      // ignore json parse failure
    }
    return buildDeterministicBullBearReport(company, supplement, factorGrades, apiErr);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Conexiunea cu serverul AI a eșuat.';
    return buildDeterministicBullBearReport(company, supplement, factorGrades, msg);
  }
}
