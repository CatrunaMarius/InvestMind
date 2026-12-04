/**
 * Construiește contextul educativ structurat pentru Asistentul AI:
 * - rezumatul portofoliului curent
 * - datele companiei deschise (inclusiv câmpurile marcate ca „indisponibil”)
 * - lista explicită a datelor folosite și a limitărilor (pentru transparență totală)
 */
import type { AiContextSnapshot } from './types';
import { formatBillions, formatMoney, formatNumber, formatPercent, UNAVAILABLE_LABEL } from '../../utils/formatters';

export interface BuiltPromptContext {
  systemInstruction: string;
  dataUsedSummary: string[];
  unknownsSummary: string[];
}

export function buildAiPromptContext(snapshot: AiContextSnapshot): BuiltPromptContext {
  const { portfolio, activeCompany } = snapshot;
  const dataUsedSummary: string[] = [];

  const positionsLines = portfolio.positions.length > 0
    ? portfolio.positions
        .map(
          (p) =>
            `- ${p.ticker} (${p.companyName}, ${p.sector}, ${p.country}): ${p.quantity} acțiuni, preț mediu ${formatNumber(p.avgBuyPriceNative)} ${p.nativeCurrency}, preț curent ${formatNumber(p.currentPriceNative)} ${p.nativeCurrency}, valoare ${formatMoney(p.marketValueDisplay, portfolio.displayCurrency)}, P/L ${formatPercent(p.profitLossPercent, 2, true)}, pondere ${formatNumber(p.weightPercent, 1)}%`,
        )
        .join('\n')
    : 'Portofoliul nu conține încă poziții deschise.';

  dataUsedSummary.push(
    `Portofoliu (${portfolio.positions.length} poziții, valoare ${formatMoney(portfolio.totalValue, portfolio.displayCurrency)}, randament dividende ${formatPercent(portfolio.portfolioDividendYield)})`,
  );

  let companySection = 'Nicio companie selectată momentan.';
  if (activeCompany) {
    const f = activeCompany.fundamentals;
    const d = activeCompany.dividend;
    dataUsedSummary.push(
      `Companie activă: ${activeCompany.ticker} (${activeCompany.name}), sursă: ${activeCompany.source}`,
    );

    companySection = [
      `Companie activă: ${activeCompany.name} (${activeCompany.ticker} · ${activeCompany.exchange})`,
      `Sector: ${activeCompany.sector} | Țară: ${activeCompany.country} | Monedă: ${activeCompany.currency}`,
      `Preț curent: ${formatMoney(activeCompany.currentPrice, activeCompany.currency)} | Capitalizare: ${formatBillions(activeCompany.marketCapBillions, activeCompany.currency)}`,
      `Interval 52 săptămâni: ${activeCompany.week52Low ?? UNAVAILABLE_LABEL} – ${activeCompany.week52High ?? UNAVAILABLE_LABEL}`,
      `Indicatori: P/E=${f.pe ?? UNAVAILABLE_LABEL}, P/B=${f.pb ?? UNAVAILABLE_LABEL}, P/S=${f.ps ?? UNAVAILABLE_LABEL}, PEG=${f.peg ?? UNAVAILABLE_LABEL}, EV/EBITDA=${f.evToEbitda ?? UNAVAILABLE_LABEL}, ROE=${f.roe !== null ? `${f.roe}%` : UNAVAILABLE_LABEL}, ROIC=${f.roic !== null ? `${f.roic}%` : UNAVAILABLE_LABEL}, Marjă netă=${f.netMargin !== null ? `${f.netMargin}%` : UNAVAILABLE_LABEL}, Datorie/Capital=${f.debtToEquity ?? UNAVAILABLE_LABEL}, FCF=${f.freeCashFlow !== null ? `${f.freeCashFlow} mld.` : UNAVAILABLE_LABEL}`,
      d.paysDividend
        ? `Dividende: Randament=${d.yieldPercent ?? UNAVAILABLE_LABEL}%, Payout=${d.payoutRatio ?? UNAVAILABLE_LABEL}%, FCF Payout=${d.fcfPayoutRatio ?? UNAVAILABLE_LABEL}%, CAGR 5A=${d.cagr5Y ?? UNAVAILABLE_LABEL}%, Ani creștere=${d.consecutiveGrowthYears ?? UNAVAILABLE_LABEL}`
        : 'Dividende: Compania nu distribuie dividende.',
      `Sursă date: ${activeCompany.source} | Actualizat: ${activeCompany.lastUpdated}`,
    ].join('\n');
  }

  const unknownsSummary = [
    'Evoluția viitoare a prețurilor și deciziile viitoare ale consiliilor de administrație privind dividendele',
    'Știri de ultimă oră / rapoarte financiare nepublicate încă după ultima actualizare',
    'Profilul tău personal de risc, orizontul investițional exact și situația ta fiscală individuală',
  ];

  const systemInstruction = `Ești InvestMind AI, un asistent educațional pentru investiții pe bursă, vorbitor nativ de limba română.

REGULI OBLIGATORII:
1. Răspunde exclusiv în limba ROMÂNĂ, clar, structurat și pe înțelesul unui investitor care învață.
2. Aceasta este INFORMARE EDUCATIVĂ, NU RECOMANDARE FINANCIARĂ personalizată. Nu spune utilizatorului „cumpără” sau „vinde”; explică argumentele pro, contra, riscurile și ce merită verificat.
3. Nu inventa niciodată cifre financiare. Dacă o dată este marcată „indisponibil” sau lipsește din context, menționează explicit că nu ai acea dată.
4. La finalul fiecărui răspuns, include o secțiune scurtă cu:
   - „Notă educativă”: precizare că răspunsul este strict informativ/educativ, nu recomandare financiară.
   - „Date folosite”: ce informații din portofoliu / companie ai folosit.
   - „Ce nu știu”: ce informații lipsesc (de ex. viitorul pieței, situația fiscală personală, știri în timp real).

CONTEXT PORTOFOLIU UTILIZATOR (${portfolio.displayCurrency}):
Valoare totală: ${formatMoney(portfolio.totalValue, portfolio.displayCurrency)}
Capital investit: ${formatMoney(portfolio.totalInvested, portfolio.displayCurrency)}
Profit/Pierdere total: ${formatMoney(portfolio.totalProfitLoss, portfolio.displayCurrency)} (${formatPercent(portfolio.totalProfitLossPercent, 2, true)})
Venit anual estimat din dividende: ${formatMoney(portfolio.estimatedAnnualDividend, portfolio.displayCurrency)} (${formatPercent(portfolio.portfolioDividendYield)})
Poziții:
${positionsLines}

CONTEXT COMPANIE DESCHISĂ:
${companySection}`;

  return {
    systemInstruction,
    dataUsedSummary,
    unknownsSummary,
  };
}
