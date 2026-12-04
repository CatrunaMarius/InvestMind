/**
 * Motorul de explicații InvestMind.
 * Citește definițiile centralizate din `src/data/explanations.json` și le îmbogățește
 * cu exemple numerice reale din portofoliul utilizatorului, comparație cu media sectorului
 * și istoricul companiei, plus prompturi contextuale pentru Asistentul AI.
 */
import explanationsRaw from '../data/explanations.json';
import type {
  CompanyProfile,
  ExplanationCategory,
  ExplanationComparisonBlock,
  ExplanationDefinition,
  ExplanationExampleBlock,
  FundamentalMetrics,
  PortfolioSummary,
  ResolvedExplanation,
} from '../types/finance';
import {
  assessDividendCutRisk,
  calculateDividendSafety,
  classifyDividendProfile,
} from './dividendCalc';
import {
  formatBillions,
  formatMoney,
  formatNumber,
  formatPercent,
  UNAVAILABLE_LABEL,
} from './formatters';

const DEFINITIONS: ExplanationDefinition[] = explanationsRaw as ExplanationDefinition[];
const DEFINITIONS_BY_ID: Record<string, ExplanationDefinition> = Object.fromEntries(
  DEFINITIONS.map((item) => [item.id, item]),
);

export const EXPLANATION_CATEGORIES: ExplanationCategory[] = [
  'Evaluare',
  'Profitabilitate & Bilanț',
  'Dividende',
  'Portofoliu & Risc',
  'Macroeconomie & Grafice',
];

export function normalizeRoSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function listAllExplanations(): ExplanationDefinition[] {
  return DEFINITIONS;
}

export function getExplanationById(id: string): ExplanationDefinition | null {
  return DEFINITIONS_BY_ID[id] ?? null;
}

export function searchGlossaryExplanations(
  query: string,
  category: ExplanationCategory | 'ALL' = 'ALL',
): ExplanationDefinition[] {
  const cleanQuery = normalizeRoSearch(query);
  const tokens = cleanQuery.split(/\s+/).filter((t) => t.length > 0);

  return DEFINITIONS.filter((def) => {
    if (category !== 'ALL' && def.category !== category) {
      return false;
    }
    if (tokens.length === 0) return true;
    const haystack = normalizeRoSearch(
      [
        def.id,
        def.term,
        def.shortName,
        def.category,
        def.whatIs,
        def.formula,
        ...def.variables.map((v) => `${v.symbol} ${v.meaning}`),
        ...def.trapsAndLimits,
      ].join(' '),
    );
    return tokens.every((tok) => haystack.includes(tok));
  });
}

function getLatestRevenueGrowth(company: CompanyProfile): number | null {
  const sorted = [...company.financials].sort((a, b) => a.year - b.year);
  if (sorted.length < 2) return null;
  const prev = sorted[sorted.length - 2]?.revenue;
  const curr = sorted[sorted.length - 1]?.revenue;
  if (prev === null || prev === undefined || curr === null || curr === undefined || prev === 0) {
    return null;
  }
  return ((curr - prev) / Math.abs(prev)) * 100;
}

function formatCompanyMetricValue(
  termId: string,
  company: CompanyProfile | null,
): string | null {
  if (!company) return null;
  const f = company.fundamentals;
  switch (termId) {
    case 'pe':
      return f.pe !== null ? `${formatNumber(f.pe, 2)}x` : UNAVAILABLE_LABEL;
    case 'pb':
      return f.pb !== null ? `${formatNumber(f.pb, 2)}x` : UNAVAILABLE_LABEL;
    case 'ps':
      return f.ps !== null ? `${formatNumber(f.ps, 2)}x` : UNAVAILABLE_LABEL;
    case 'peg':
      return f.peg !== null ? `${formatNumber(f.peg, 2)}x` : UNAVAILABLE_LABEL;
    case 'evToEbitda':
      return f.evToEbitda !== null ? `${formatNumber(f.evToEbitda, 2)}x` : UNAVAILABLE_LABEL;
    case 'roe':
      return f.roe !== null ? formatPercent(f.roe, 1) : UNAVAILABLE_LABEL;
    case 'roic':
      return f.roic !== null ? formatPercent(f.roic, 1) : UNAVAILABLE_LABEL;
    case 'netMargin':
      return f.netMargin !== null ? formatPercent(f.netMargin, 1) : UNAVAILABLE_LABEL;
    case 'debtToEquity':
      return f.debtToEquity !== null ? `${formatNumber(f.debtToEquity, 2)}x` : UNAVAILABLE_LABEL;
    case 'freeCashFlow':
      return f.freeCashFlow !== null
        ? `${formatNumber(f.freeCashFlow, 2)} mld. ${company.currency}`
        : UNAVAILABLE_LABEL;
    case 'marketCap':
      return formatBillions(company.marketCapBillions, company.currency);
    case 'week52Range':
      return company.week52Low !== null && company.week52High !== null
        ? `${formatNumber(company.week52Low, 2)} – ${formatNumber(company.week52High, 2)} ${company.currency} (acum ${formatMoney(company.currentPrice, company.currency)})`
        : UNAVAILABLE_LABEL;
    case 'revenueGrowth': {
      const g = getLatestRevenueGrowth(company);
      return g !== null ? formatPercent(g, 1, true) : UNAVAILABLE_LABEL;
    }
    case 'dividendYield':
      return company.dividend.paysDividend && company.dividend.yieldPercent !== null
        ? formatPercent(company.dividend.yieldPercent, 2)
        : '0,00% (fără dividende)';
    case 'annualDividend':
      return company.dividend.paysDividend && company.dividend.annualDividendPerShare !== null
        ? formatMoney(company.dividend.annualDividendPerShare, company.currency)
        : UNAVAILABLE_LABEL;
    case 'payoutRatio':
      return company.dividend.payoutRatio !== null
        ? formatPercent(company.dividend.payoutRatio, 1)
        : UNAVAILABLE_LABEL;
    case 'fcfPayoutRatio':
      return company.dividend.fcfPayoutRatio !== null
        ? formatPercent(company.dividend.fcfPayoutRatio, 1)
        : UNAVAILABLE_LABEL;
    case 'dividendCagr5Y':
      return company.dividend.cagr5Y !== null
        ? formatPercent(company.dividend.cagr5Y, 1)
        : UNAVAILABLE_LABEL;
    case 'consecutiveGrowthYears':
      return company.dividend.consecutiveGrowthYears !== null
        ? `${company.dividend.consecutiveGrowthYears} ani`
        : UNAVAILABLE_LABEL;
    case 'dividendSafetyScore': {
      const safety = calculateDividendSafety(company);
      return safety.available && safety.totalScore !== null
        ? `${safety.totalScore}/100 (${safety.verdict})`
        : UNAVAILABLE_LABEL;
    }
    case 'dividendCutRisk': {
      const risk = assessDividendCutRisk(company);
      return risk.available ? risk.riskLabel : UNAVAILABLE_LABEL;
    }
    case 'priceHistoryChart': {
      const pts = company.priceHistory['5A'] ?? [];
      if (pts.length >= 2) {
        const first = pts[0].close;
        const last = pts[pts.length - 1].close;
        const pct = first > 0 ? ((last - first) / first) * 100 : 0;
        return `${formatPercent(pct, 1, true)} pe 5 ani`;
      }
      return formatMoney(company.currentPrice, company.currency);
    }
    case 'financialsChart': {
      const sorted = [...company.financials].sort((a, b) => a.year - b.year);
      const last = sorted[sorted.length - 1];
      if (!last || last.revenue === null) return UNAVAILABLE_LABEL;
      return `Venituri ${last.year}: ${formatNumber(last.revenue, 0)} mil. ${company.currency}`;
    }
    default:
      return null;
  }
}

function isMetricAvailableOnCompany(termId: string, company: CompanyProfile): boolean {
  const formatted = formatCompanyMetricValue(termId, company);
  return formatted !== null && formatted !== UNAVAILABLE_LABEL && !formatted.startsWith('0,00%');
}

function pickExampleCompany(
  termId: string,
  portfolioSummary: PortfolioSummary | null | undefined,
  activeCompany: CompanyProfile | null | undefined,
  companiesByTicker: Record<string, CompanyProfile> | undefined,
): { company: CompanyProfile | null; fromPortfolio: boolean } {
  const positions = portfolioSummary?.positions ?? [];
  const map = companiesByTicker ?? {};

  // Dacă utilizatorul inspectează o companie aflată chiar în portofoliu și indicatorul i se aplică, o prioritizăm
  if (
    activeCompany &&
    positions.some((p) => p.ticker.toUpperCase() === activeCompany.ticker.toUpperCase()) &&
    isMetricAvailableOnCompany(termId, activeCompany)
  ) {
    return { company: activeCompany, fromPortfolio: true };
  }

  // Altfel alegem prima poziție reală din portofoliul utilizatorului unde indicatorul are date valide
  for (const pos of positions) {
    const candidate = map[pos.ticker] ?? map[pos.ticker.toUpperCase()];
    if (candidate && isMetricAvailableOnCompany(termId, candidate)) {
      return { company: candidate, fromPortfolio: true };
    }
  }

  // Dacă portofoliul nu are poziții aplicabile pentru acest indicator, dar există măcar o poziție în portofoliu
  if (positions.length > 0) {
    const first = map[positions[0].ticker] ?? map[positions[0].ticker.toUpperCase()] ?? null;
    if (first && formatCompanyMetricValue(termId, first) !== null) {
      return { company: first, fromPortfolio: true };
    }
  }

  if (activeCompany) {
    return { company: activeCompany, fromPortfolio: false };
  }

  return { company: null, fromPortfolio: false };
}

function buildPortfolioCompanyNumericExample(
  def: ExplanationDefinition,
  company: CompanyProfile,
  fromPortfolio: boolean,
  portfolioSummary?: PortfolioSummary | null,
): ExplanationExampleBlock | null {
  const prefix = fromPortfolio
    ? `Companie din portofoliul tău: ${company.ticker} (${company.name})`
    : `Companie analizată: ${company.ticker} (${company.name})`;

  const pos = portfolioSummary?.positions.find(
    (p) => p.ticker.toUpperCase() === company.ticker.toUpperCase(),
  );
  const f = company.fundamentals;
  const sortedFin = [...company.financials].sort((a, b) => a.year - b.year);
  const latestFin = sortedFin[sortedFin.length - 1];
  const prevFin = sortedFin.length >= 2 ? sortedFin[sortedFin.length - 2] : undefined;

  switch (def.id) {
    case 'pe': {
      if (f.pe === null) return null;
      const impliedEps = company.currentPrice / f.pe;
      return {
        title: `Calcul real pentru ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Preț curent ${company.ticker} = ${formatMoney(company.currentPrice, company.currency)}`,
          `Profit estimat pe acțiune (EPS) ≈ ${formatMoney(impliedEps, company.currency)}`,
        ],
        calculationSteps: [
          `P/E = ${formatNumber(company.currentPrice, 2)} / ${formatNumber(impliedEps, 2)} = ${formatNumber(f.pe, 2)}x.`,
          `Comparat cu sectorul ${company.sector} (media ${def.sectorBenchmarks[company.sector] ?? def.sectorBenchmarks.default}), multiplul reflectă așteptările pieței pentru ${company.ticker}.`,
        ],
        resultText: `P/E ${company.ticker} = ${formatNumber(f.pe, 2)}x`,
        takeaway:
          f.pe > 28
            ? `P/E-ul de ${formatNumber(f.pe, 1)}x cere o creștere solidă a profiturilor în anii următori.`
            : `P/E-ul de ${formatNumber(f.pe, 1)}x indică o evaluare temperată față de profitul curent.`,
      };
    }

    case 'pb': {
      if (f.pb === null) return null;
      const impliedBook = company.currentPrice / f.pb;
      return {
        title: `Calcul real pentru ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Preț curent ${company.ticker} = ${formatMoney(company.currentPrice, company.currency)}`,
          `Valoare contabilă / acțiune ≈ ${formatMoney(impliedBook, company.currency)}`,
        ],
        calculationSteps: [
          `P/B = ${formatNumber(company.currentPrice, 2)} / ${formatNumber(impliedBook, 2)} = ${formatNumber(f.pb, 2)}x.`,
        ],
        resultText: `P/B ${company.ticker} = ${formatNumber(f.pb, 2)}x`,
        takeaway: `În sectorul ${company.sector}, reperul obișnuit este ${def.sectorBenchmarks[company.sector] ?? def.sectorBenchmarks.default}.`,
      };
    }

    case 'ps': {
      if (f.ps === null || !latestFin?.revenue) return null;
      const revBil = latestFin.revenue / 1000;
      return {
        title: `Calcul real pentru ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Capitalizare ${company.ticker} = ${formatBillions(company.marketCapBillions, company.currency)}`,
          `Venituri anuale (${latestFin.year}) ≈ ${formatNumber(revBil, 1)} mld. ${company.currency}`,
        ],
        calculationSteps: [
          `Raportăm capitalizarea la cifra de afaceri anuală -> P/S = ${formatNumber(f.ps, 2)}x.`,
        ],
        resultText: `P/S ${company.ticker} = ${formatNumber(f.ps, 2)}x`,
        takeaway:
          f.netMargin !== null
            ? `Marja netă de ${formatPercent(f.netMargin, 1)} explică cât profit rămâne din aceste vânzări.`
            : `Verifică întotdeauna P/S alături de marja netă.`,
      };
    }

    case 'peg': {
      if (f.peg === null || f.pe === null) return null;
      const impliedGrowth = f.pe / f.peg;
      return {
        title: `Calcul real pentru ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `P/E curent ${company.ticker} = ${formatNumber(f.pe, 2)}x`,
          `Ritm implicit de creștere a profitului ≈ ${formatNumber(impliedGrowth, 1)}%/an`,
        ],
        calculationSteps: [
          `PEG = ${formatNumber(f.pe, 2)} / ${formatNumber(impliedGrowth, 1)} = ${formatNumber(f.peg, 2)}x.`,
        ],
        resultText: `PEG ${company.ticker} = ${formatNumber(f.peg, 2)}x`,
        takeaway: `Reperul pentru ${company.sector} este ~${def.sectorBenchmarks[company.sector] ?? def.sectorBenchmarks.default}.`,
      };
    }

    case 'evToEbitda': {
      if (f.evToEbitda === null) return null;
      return {
        title: `Evaluare operațională pentru ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Capitalizare ${company.ticker} = ${formatBillions(company.marketCapBillions, company.currency)}`,
          `D/E = ${f.debtToEquity !== null ? `${formatNumber(f.debtToEquity, 2)}x` : UNAVAILABLE_LABEL}`,
        ],
        calculationSteps: [
          `Ajustând capitalizarea cu datoriile nete și împărțind la EBITDA rezultă ${formatNumber(f.evToEbitda, 2)}x.`,
        ],
        resultText: `EV/EBITDA ${company.ticker} = ${formatNumber(f.evToEbitda, 2)}x`,
        takeaway: `Media orientativă în sectorul ${company.sector} este ${def.sectorBenchmarks[company.sector] ?? def.sectorBenchmarks.default}.`,
      };
    }

    case 'marketCap': {
      return {
        title: `Dimensiunea companiei ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Preț curent = ${formatMoney(company.currentPrice, company.currency)}`,
          `Bursă = ${company.exchange} · Sector = ${company.sector}`,
        ],
        calculationSteps: [
          `Înmulțind prețul cu numărul total de acțiuni obținem o capitalizare de ${formatBillions(company.marketCapBillions, company.currency)}.`,
        ],
        resultText: `${formatBillions(company.marketCapBillions, company.currency)}`,
        takeaway: `Dimensiunea influențează stabilitatea și lichiditatea acțiunii pe bursă.`,
      };
    }

    case 'week52Range': {
      if (company.week52Low === null || company.week52High === null) return null;
      const span = company.week52High - company.week52Low;
      const pct = span > 0 ? ((company.currentPrice - company.week52Low) / span) * 100 : 50;
      return {
        title: `Poziția prețului ${company.ticker} în ultimele 52 săptămâni`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Minim 52S = ${formatMoney(company.week52Low, company.currency)}`,
          `Maxim 52S = ${formatMoney(company.week52High, company.currency)}`,
          `Preț curent = ${formatMoney(company.currentPrice, company.currency)}`,
        ],
        calculationSteps: [
          `Amplitudine anuală = ${formatNumber(span, 2)} ${company.currency}.`,
          `Poziție curentă = (${formatNumber(company.currentPrice, 2)} - ${formatNumber(company.week52Low, 2)}) / ${formatNumber(span, 2)} = ${formatNumber(pct, 1)}%.`,
        ],
        resultText: `${formatNumber(pct, 1)}% din banda anuală`,
        takeaway:
          pct > 80
            ? `${company.ticker} se tranzacționează aproape de maximul ultimului an.`
            : pct < 25
              ? `${company.ticker} se află în sfertul inferior al ultimului an.`
              : `${company.ticker} se află în zona de mijloc a intervalului anual.`,
      };
    }

    case 'roe': {
      if (f.roe === null) return null;
      return {
        title: `Rentabilitatea capitalului la ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `ROE raportat = ${formatPercent(f.roe, 1)}`,
          `Datorie / Capital (D/E) = ${f.debtToEquity !== null ? `${formatNumber(f.debtToEquity, 2)}x` : UNAVAILABLE_LABEL}`,
        ],
        calculationSteps: [
          `La fiecare 100 ${company.currency} de capital propriu contabil, ${company.ticker} produce ~${formatNumber(f.roe, 1)} ${company.currency} profit net anual.`,
        ],
        resultText: `ROE ${company.ticker} = ${formatPercent(f.roe, 1)}`,
        takeaway:
          f.debtToEquity !== null && f.debtToEquity > 1.4
            ? `Atenție: D/E de ${formatNumber(f.debtToEquity, 2)}x ridică suplimentar ROE-ul contabil — verifică și ROIC.`
            : `Nivelul de îndatorare susține un ROE sănătos în sectorul ${company.sector}.`,
      };
    }

    case 'roic': {
      if (f.roic === null) return null;
      return {
        title: `Eficiența totală a capitalului la ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [`ROIC curent ${company.ticker} = ${formatPercent(f.roic, 1)}`],
        calculationSteps: [
          `Din fiecare 100 ${company.currency} investiți în firmă (acționari + creditori), profitul operațional după taxe este ${formatNumber(f.roic, 1)} ${company.currency}/an.`,
        ],
        resultText: `ROIC ${company.ticker} = ${formatPercent(f.roic, 1)}`,
        takeaway: `Comparație cu media sectorului ${company.sector}: ${def.sectorBenchmarks[company.sector] ?? def.sectorBenchmarks.default}.`,
      };
    }

    case 'netMargin': {
      if (f.netMargin === null || !latestFin?.revenue || latestFin.netIncome === null) return null;
      const calcMargin = (latestFin.netIncome / latestFin.revenue) * 100;
      return {
        title: `Marjă netă calculată pentru ${company.ticker} (${latestFin.year})`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Venituri ${latestFin.year} = ${formatNumber(latestFin.revenue, 0)} mil. ${company.currency}`,
          `Profit net ${latestFin.year} = ${formatNumber(latestFin.netIncome, 0)} mil. ${company.currency}`,
        ],
        calculationSteps: [
          `Marjă netă = (${formatNumber(latestFin.netIncome, 0)} / ${formatNumber(latestFin.revenue, 0)}) × 100 = ${formatPercent(calcMargin, 1)}.`,
        ],
        resultText: `Marjă netă curentă: ${formatPercent(f.netMargin, 1)}`,
        takeaway: `Din fiecare 100 ${company.currency} încasați din vânzări, ~${formatNumber(f.netMargin, 1)} ${company.currency} rămân profit net.`,
      };
    }

    case 'debtToEquity': {
      if (f.debtToEquity === null) return null;
      return {
        title: `Gradul de îndatorare al ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `D/E curent = ${formatNumber(f.debtToEquity, 2)}x`,
          `Free Cash Flow anual = ${f.freeCashFlow !== null ? `${formatNumber(f.freeCashFlow, 2)} mld. ${company.currency}` : UNAVAILABLE_LABEL}`,
        ],
        calculationSteps: [
          `Pentru fiecare 1 ${company.currency} de capital propriu al acționarilor, ${company.ticker} folosește ${formatNumber(f.debtToEquity, 2)} ${company.currency} datorii.`,
        ],
        resultText: `D/E ${company.ticker} = ${formatNumber(f.debtToEquity, 2)}x`,
        takeaway: `Media sectorului ${company.sector} este ~${def.sectorBenchmarks[company.sector] ?? def.sectorBenchmarks.default}.`,
      };
    }

    case 'freeCashFlow': {
      if (f.freeCashFlow === null) return null;
      return {
        title: `Numerar liber generat de ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Free Cash Flow anual = ${formatNumber(f.freeCashFlow, 2)} mld. ${company.currency}`,
          `Profit net ${latestFin?.year ?? ''} = ${latestFin?.netIncome ? `${formatNumber(latestFin.netIncome / 1000, 2)} mld. ${company.currency}` : UNAVAILABLE_LABEL}`,
        ],
        calculationSteps: [
          `După plata cheltuielilor operaționale și a investițiilor (CapEx), ${company.ticker} rămâne cu ${formatNumber(f.freeCashFlow, 2)} mld. ${company.currency} numerar real.`,
        ],
        resultText: `FCF = ${formatNumber(f.freeCashFlow, 2)} mld. ${company.currency}`,
        takeaway: `Acești bani reali susțin dividendele, răscumpărările de acțiuni și siguranța bilanțului.`,
      };
    }

    case 'revenueGrowth': {
      if (!prevFin?.revenue || !latestFin?.revenue) return null;
      const g = ((latestFin.revenue - prevFin.revenue) / Math.abs(prevFin.revenue)) * 100;
      return {
        title: `Dinamica veniturilor ${company.ticker} (${prevFin.year} -> ${latestFin.year})`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Venituri ${prevFin.year} = ${formatNumber(prevFin.revenue, 0)} mil. ${company.currency}`,
          `Venituri ${latestFin.year} = ${formatNumber(latestFin.revenue, 0)} mil. ${company.currency}`,
        ],
        calculationSteps: [
          `Variație = (${formatNumber(latestFin.revenue, 0)} - ${formatNumber(prevFin.revenue, 0)}) / ${formatNumber(prevFin.revenue, 0)} = ${formatPercent(g, 1, true)}.`,
        ],
        resultText: `Creștere anuală: ${formatPercent(g, 1, true)}`,
        takeaway:
          g >= 0
            ? `Vânzările ${company.ticker} sunt pe traiectorie crescătoare.`
            : `Scăderea veniturilor cere verificarea motivelor (ciclicitate vs. pierdere de cerere).`,
      };
    }

    case 'dividendYield':
    case 'annualDividend': {
      if (!company.dividend.paysDividend || company.dividend.annualDividendPerShare === null) {
        return null;
      }
      const ann = company.dividend.annualDividendPerShare;
      const yieldCalc = (ann / company.currentPrice) * 100;
      const sharesHeld = pos ? pos.quantity : 10;
      const grossForShares = sharesHeld * ann;
      return {
        title: `Dividend real pentru ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Dividend anual/acț. = ${formatMoney(ann, company.currency)} (${company.dividend.frequency})`,
          `Preț curent = ${formatMoney(company.currentPrice, company.currency)}`,
          pos ? `Deții în portofoliu = ${formatNumber(sharesHeld, 2)} acțiuni` : `Exemplu pe 10 acțiuni`,
        ],
        calculationSteps: [
          `Yield = (${formatNumber(ann, 2)} / ${formatNumber(company.currentPrice, 2)}) × 100 = ${formatPercent(yieldCalc, 2)}.`,
          `Venit brut anual pentru ${formatNumber(sharesHeld, 2)} acțiuni = ${formatMoney(grossForShares, company.currency)}.`,
        ],
        resultText: `Yield ${formatPercent(yieldCalc, 2)} (${formatMoney(grossForShares, company.currency)} brut/an)`,
        takeaway: `Pentru suma netă încasată, aplică impozitul pe țara ${company.country}.`,
      };
    }

    case 'payoutRatio': {
      if (company.dividend.payoutRatio === null) return null;
      return {
        title: `Payout Ratio la ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Payout Ratio raportat = ${formatPercent(company.dividend.payoutRatio, 1)}`,
          `Dividend anual/acț. = ${company.dividend.annualDividendPerShare !== null ? formatMoney(company.dividend.annualDividendPerShare, company.currency) : UNAVAILABLE_LABEL}`,
        ],
        calculationSteps: [
          `${formatPercent(company.dividend.payoutRatio, 1)} din profitul net pleacă spre acționari, iar ${formatPercent(Math.max(0, 100 - company.dividend.payoutRatio), 1)} rămâne în firmă.`,
        ],
        resultText: `Payout Ratio = ${formatPercent(company.dividend.payoutRatio, 1)}`,
        takeaway: `Media sectorului ${company.sector} este ~${def.sectorBenchmarks[company.sector] ?? def.sectorBenchmarks.default}.`,
      };
    }

    case 'fcfPayoutRatio': {
      if (company.dividend.fcfPayoutRatio === null) return null;
      return {
        title: `Acoperire dividend din FCF la ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `FCF Payout Ratio = ${formatPercent(company.dividend.fcfPayoutRatio, 1)}`,
          `Free Cash Flow = ${f.freeCashFlow !== null ? `${formatNumber(f.freeCashFlow, 2)} mld. ${company.currency}` : UNAVAILABLE_LABEL}`,
        ],
        calculationSteps: [
          `Compania folosește ${formatPercent(company.dividend.fcfPayoutRatio, 1)} din numerarul ei liber pentru a plăti dividendele.`,
        ],
        resultText: `FCF Payout = ${formatPercent(company.dividend.fcfPayoutRatio, 1)}`,
        takeaway:
          company.dividend.fcfPayoutRatio <= 75
            ? `Fluxul de numerar acoperă confortabil plățile către acționari.`
            : `Peste 75–80% necesită monitorizarea atentă a datoriilor și investițiilor.`,
      };
    }

    case 'dividendCagr5Y':
    case 'consecutiveGrowthYears': {
      if (!company.dividend.paysDividend) return null;
      return {
        title: `Istoric de creștere dividend la ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Creștere medie 5A (CAGR) = ${company.dividend.cagr5Y !== null ? formatPercent(company.dividend.cagr5Y, 1) : UNAVAILABLE_LABEL}`,
          `Ani consecutivi = ${company.dividend.consecutiveGrowthYears !== null ? `${company.dividend.consecutiveGrowthYears} ani` : UNAVAILABLE_LABEL}`,
        ],
        calculationSteps: [
          `Profil automat calculat: ${classifyDividendProfile(company).label}.`,
        ],
        resultText: `${company.dividend.consecutiveGrowthYears ?? 0} ani · ${company.dividend.cagr5Y !== null ? formatPercent(company.dividend.cagr5Y, 1) : UNAVAILABLE_LABEL}/an`,
        takeaway: `Creșterea constantă protejează venitul pasiv împotriva inflației.`,
      };
    }

    case 'dividendSafetyScore':
    case 'dividendCutRisk': {
      if (!company.dividend.paysDividend) return null;
      const safety = calculateDividendSafety(company);
      const risk = assessDividendCutRisk(company);
      return {
        title: `Siguranță & risc tăiere dividend pentru ${company.ticker}`,
        companyLabel: prefix,
        isPortfolioCompany: fromPortfolio,
        inputs: [
          `Scor siguranță = ${safety.totalScore !== null ? `${safety.totalScore}/100` : UNAVAILABLE_LABEL}`,
          `Risc tăiere = ${risk.riskLabel}`,
        ],
        calculationSteps: risk.signals.map((s) => `${s.label}: ${s.valueDisplay}`),
        resultText: `Scor ${safety.totalScore ?? 'N/A'}/100 · ${risk.riskLabel}`,
        takeaway: risk.summary,
      };
    }

    case 'totalReturn': {
      if (!portfolioSummary || portfolioSummary.positions.length === 0) return null;
      const pct = portfolioSummary.totalProfitLossPercent;
      return {
        title: `Calcul live pe portofoliul tău (${portfolioSummary.displayCurrency})`,
        companyLabel: `Portofoliul tău (${portfolioSummary.positions.length} poziții)`,
        isPortfolioCompany: true,
        inputs: [
          `Capital investit net = ${formatMoney(portfolioSummary.totalInvested, portfolioSummary.displayCurrency)}`,
          `Valoare curentă = ${formatMoney(portfolioSummary.totalValue, portfolioSummary.displayCurrency)}`,
        ],
        calculationSteps: [
          `Profit/Pierdere = ${formatMoney(portfolioSummary.totalValue, portfolioSummary.displayCurrency)} - ${formatMoney(portfolioSummary.totalInvested, portfolioSummary.displayCurrency)} = ${formatMoney(portfolioSummary.totalProfitLoss, portfolioSummary.displayCurrency)}.`,
          `Randament total = ${formatPercent(pct, 2, true)}.`,
        ],
        resultText: `${formatPercent(pct, 2, true)} (${formatMoney(portfolioSummary.totalProfitLoss, portfolioSummary.displayCurrency)})`,
        takeaway: `Pentru a ține cont și de momentul fiecărei depuneri, compară cu XIRR în modulul Analiză.`,
      };
    }

    case 'concentration':
    case 'allocationChart': {
      if (!portfolioSummary || portfolioSummary.positions.length === 0) return null;
      const topPos = portfolioSummary.byCompany[0];
      const topSector = portfolioSummary.bySector[0];
      const topCountry = portfolioSummary.byCountry[0];
      return {
        title: `Expunerea maximă în portofoliul tău actual`,
        companyLabel: `Portofoliul tău (${portfolioSummary.positions.length} poziții)`,
        isPortfolioCompany: true,
        inputs: [
          topPos ? `Cea mai mare poziție: ${topPos.label} (${formatNumber(topPos.percent, 1)}%)` : '',
          topSector ? `Cel mai mare sector: ${topSector.label} (${formatNumber(topSector.percent, 1)}%)` : '',
          topCountry ? `Cea mai mare țară: ${topCountry.label} (${formatNumber(topCountry.percent, 1)}%)` : '',
        ].filter(Boolean),
        calculationSteps: [
          `Ponderile sunt calculate din valoarea de piață curentă (${formatMoney(portfolioSummary.totalValue, portfolioSummary.displayCurrency)}).`,
        ],
        resultText: topSector ? `Top sector: ${topSector.label} (${formatNumber(topSector.percent, 1)}%)` : 'Calculat live',
        takeaway: `Dacă pragurile tale sunt depășite, verifică secțiunea de rebalansare din modulul Analiză.`,
      };
    }

    case 'fxHistoricalVsSpot': {
      if (!portfolioSummary || portfolioSummary.positions.length === 0) return null;
      const fx = portfolioSummary.totalFxImpactDisplay ?? 0;
      return {
        title: `Impact valutar real în portofoliul tău`,
        companyLabel: `Portofoliul tău (afișat în ${portfolioSummary.displayCurrency})`,
        isPortfolioCompany: true,
        inputs: [
          `Capital investit la curs istoric = ${formatMoney(portfolioSummary.totalInvested, portfolioSummary.displayCurrency)}`,
          `Diferență curs istoric vs. spot = ${formatMoney(fx, portfolioSummary.displayCurrency)}`,
        ],
        calculationSteps: [
          `Fiecare tranzacție în EUR/USD/RON folosește cursul istoric estimat din data ei, iar valoarea curentă folosește cursul spot de azi.`,
        ],
        resultText: `Efect valutar: ${fx >= 0 ? '+' : ''}${formatMoney(fx, portfolioSummary.displayCurrency)}`,
        takeaway: `Astfel vezi separat performanța acțiunilor și efectul cursului de schimb.`,
      };
    }

    case 'yieldOnCost': {
      if (!portfolioSummary || portfolioSummary.positions.length === 0) return null;
      const yoc = portfolioSummary.portfolioYieldOnCost ?? 0;
      return {
        title: `Yield on Cost real al portofoliului tău`,
        companyLabel: pos ? `${pos.ticker} (în portofoliul tău)` : `Portofoliul tău (${portfolioSummary.positions.length} poziții)`,
        isPortfolioCompany: true,
        inputs: pos
          ? [
              `Cost de achiziție ${pos.ticker} = ${formatMoney(pos.costBasisDisplay, portfolioSummary.displayCurrency)}`,
              `Dividend anual estimat = ${formatMoney(pos.estimatedAnnualDividendDisplay, portfolioSummary.displayCurrency)}`,
            ]
          : [
              `Cost total investit = ${formatMoney(portfolioSummary.totalInvested, portfolioSummary.displayCurrency)}`,
              `Dividend anual estimat = ${formatMoney(portfolioSummary.estimatedAnnualDividend, portfolioSummary.displayCurrency)}`,
            ],
        calculationSteps: [
          pos
            ? `YoC ${pos.ticker} = (${formatNumber(pos.estimatedAnnualDividendDisplay, 2)} / ${formatNumber(pos.costBasisDisplay, 2)}) × 100 = ${formatPercent(pos.yieldOnCostPercent ?? 0, 2)}.`
            : `YoC portofoliu = (${formatNumber(portfolioSummary.estimatedAnnualDividend, 2)} / ${formatNumber(portfolioSummary.totalInvested, 2)}) × 100 = ${formatPercent(yoc, 2)}.`,
        ],
        resultText: pos
          ? `YoC ${pos.ticker}: ${formatPercent(pos.yieldOnCostPercent ?? 0, 2)}`
          : `YoC portofoliu: ${formatPercent(yoc, 2)}`,
        takeaway: `Compară YoC cu randamentul curent (${formatPercent(portfolioSummary.portfolioDividendYield, 2)}) pentru a vedea efectul creșterii dividendelor de la cumpărare.`,
      };
    }

    case 'assetTypeDiversification': {
      if (!portfolioSummary || portfolioSummary.positions.length === 0) return null;
      const topAsset = portfolioSummary.byAssetType?.[0];
      const topCurr = portfolioSummary.byCurrency?.[0];
      return {
        title: `Structura 4D a portofoliului tău actual`,
        companyLabel: `Portofoliul tău (${portfolioSummary.positions.length} poziții)`,
        isPortfolioCompany: true,
        inputs: [
          topAsset ? `Tip activ dominant: ${topAsset.label} (${formatNumber(topAsset.percent, 1)}%)` : '',
          topCurr ? `Monedă dominantă: ${topCurr.label} (${formatNumber(topCurr.percent, 1)}%)` : '',
        ].filter(Boolean),
        calculationSteps: [
          `Ponderile combină valoarea de piață curentă transformată în ${portfolioSummary.displayCurrency}.`,
        ],
        resultText: topAsset ? `${topAsset.label} (${formatNumber(topAsset.percent, 1)}%)` : 'Calculat live',
        takeaway: `Folosește Simulatorul „Ce-ar fi dacă adaug X?” pentru a testa echilibrarea înainte de cumpărare.`,
      };
    }

    default:
      return null;
  }
}

function buildComparisonBlock(
  def: ExplanationDefinition,
  company: CompanyProfile | null,
  fromPortfolio: boolean,
  explicitValueText?: string,
  portfolioSummary?: PortfolioSummary | null,
): ExplanationComparisonBlock {
  const companyValue =
    explicitValueText ||
    formatCompanyMetricValue(def.id, company) ||
    (def.category === 'Portofoliu & Risc' && portfolioSummary?.positions.length
      ? 'Calculat în portofoliul tău'
      : UNAVAILABLE_LABEL);

  const sectorName = company?.sector ?? 'Piață generală';
  const sectorAvg =
    (company ? def.sectorBenchmarks[company.sector] : undefined) ?? def.sectorBenchmarks.default;

  // Calculăm dinamic istoricul 4-5 ani sau 5A dacă există în datele companiei
  let historicalRangeText = def.historicalNorm5Y10Y;
  let historicalLabel = 'Reper istoric (5–10 ani)';

  if (company) {
    const sortedFin = [...company.financials].sort((a, b) => a.year - b.year);
    if (def.id === 'netMargin' && sortedFin.length >= 2) {
      const margins = sortedFin
        .filter((r) => r.revenue && r.netIncome !== null)
        .map((r) => (r.netIncome! / r.revenue!) * 100);
      if (margins.length >= 2) {
        historicalLabel = `Istoric propriu ${company.ticker} (${sortedFin[0].year}–${sortedFin[sortedFin.length - 1].year})`;
        historicalRangeText = `Marjă între ${formatPercent(Math.min(...margins), 1)} și ${formatPercent(Math.max(...margins), 1)} (tendință ${margins[margins.length - 1] >= margins[0] ? 'în creștere' : 'în ajustare'}).`;
      }
    } else if (def.id === 'freeCashFlow' && sortedFin.length >= 2) {
      const fcfs = sortedFin
        .filter((r) => r.freeCashFlow !== null)
        .map((r) => r.freeCashFlow! / 1000);
      if (fcfs.length >= 2) {
        historicalLabel = `Istoric propriu ${company.ticker} (${sortedFin[0].year}–${sortedFin[sortedFin.length - 1].year})`;
        historicalRangeText = `Interval anual FCF: ${formatNumber(Math.min(...fcfs), 2)} – ${formatNumber(Math.max(...fcfs), 2)} mld. ${company.currency}.`;
      }
    } else if (def.id === 'revenueGrowth' && sortedFin.length >= 3) {
      const growths: number[] = [];
      for (let i = 1; i < sortedFin.length; i++) {
        const prev = sortedFin[i - 1].revenue;
        const curr = sortedFin[i].revenue;
        if (prev && curr && prev > 0) {
          growths.push(((curr - prev) / prev) * 100);
        }
      }
      if (growths.length >= 2) {
        historicalLabel = `Istoric propriu ${company.ticker} (${sortedFin.length} ani)`;
        historicalRangeText = `Creșteri anuale între ${formatPercent(Math.min(...growths), 1, true)} și ${formatPercent(Math.max(...growths), 1, true)}.`;
      }
    } else if (
      (def.id === 'dividendYield' || def.id === 'annualDividend' || def.id === 'dividendCagr5Y') &&
      company.dividend.history.length >= 2
    ) {
      const amts = company.dividend.history.map((h) => h.amountPerShare);
      historicalLabel = `Istoric plăți ${company.ticker}`;
      historicalRangeText = `Plăți recente între ${formatMoney(Math.min(...amts), company.currency, 2)} și ${formatMoney(Math.max(...amts), company.currency, 2)} / distribuție${company.dividend.cagr5Y !== null ? ` · CAGR 5A: ${formatPercent(company.dividend.cagr5Y, 1)}` : ''}.`;
    } else if (
      (def.id === 'week52Range' || def.id === 'priceHistoryChart' || def.id === 'pe') &&
      company.priceHistory['5A']?.length >= 2
    ) {
      const pts = company.priceHistory['5A'];
      const closes = pts.map((p) => p.close);
      historicalLabel = `Istoric preț ${company.ticker} (5 ani)`;
      historicalRangeText = `Preț minim 5A: ${formatMoney(Math.min(...closes), company.currency)} · Maxim 5A: ${formatMoney(Math.max(...closes), company.currency)}. ${def.historicalNorm5Y10Y}`;
    }
  }

  const companyLabel = company
    ? `${company.ticker}${fromPortfolio ? ' (în portofoliul tău)' : ''}`
    : portfolioSummary?.positions.length
      ? 'Portofoliul tău'
      : 'Exemplu de referință';

  return {
    companyLabel,
    companyValueText: companyValue,
    sectorLabel: company ? `Media sectorului (${sectorName})` : 'Reper sector / piață',
    sectorAverageText: sectorAvg,
    historicalLabel,
    historicalRangeText,
    summaryNote: company
      ? `Comparația pune ${company.ticker} față în față cu media sectorului ${sectorName} și propria evoluție multianuală.`
      : def.historicalNorm5Y10Y,
  };
}

export function resolveExplanationContext(
  termId: string,
  options?: {
    portfolioSummary?: PortfolioSummary | null;
    activeCompany?: CompanyProfile | null;
    companiesByTicker?: Record<string, CompanyProfile>;
    currentValueText?: string;
  },
): ResolvedExplanation | null {
  const def = getExplanationById(termId);
  if (!def) return null;

  const { portfolioSummary, activeCompany, companiesByTicker, currentValueText } = options ?? {};
  const { company: exampleCompany, fromPortfolio } = pickExampleCompany(
    termId,
    portfolioSummary,
    activeCompany,
    companiesByTicker,
  );

  // Pentru comparația din secțiunea 7 preferăm compania activ inspectată dacă are sens, altfel compania din portofoliu
  const comparisonCompany = activeCompany ?? exampleCompany;
  const comparisonFromPortfolio = Boolean(
    comparisonCompany &&
      portfolioSummary?.positions.some(
        (p) => p.ticker.toUpperCase() === comparisonCompany.ticker.toUpperCase(),
      ),
  );

  const dynamicExample = exampleCompany
    ? buildPortfolioCompanyNumericExample(def, exampleCompany, fromPortfolio, portfolioSummary)
    : null;

  const example: ExplanationExampleBlock = dynamicExample ?? {
    title: def.genericExample.title,
    companyLabel: 'Exemplu educativ generic (portofoliul nu are poziții aplicabile)',
    isPortfolioCompany: false,
    inputs: def.genericExample.inputs,
    calculationSteps: def.genericExample.calculationSteps,
    resultText: def.genericExample.resultText,
    takeaway: def.genericExample.takeaway,
  };

  const comparison = buildComparisonBlock(
    def,
    comparisonCompany,
    comparisonFromPortfolio,
    currentValueText,
    portfolioSummary,
  );

  const relatedDefinitions = def.relatedIds
    .map((id) => getExplanationById(id))
    .filter((item): item is ExplanationDefinition => item !== null)
    .map((item) => ({ id: item.id, term: item.term, shortName: item.shortName }));

  const contextCompanyLabel = comparisonCompany
    ? `${comparisonCompany.ticker} (${comparisonCompany.name}, sector ${comparisonCompany.sector})`
    : 'portofoliul curent';
  const contextVal =
    currentValueText ?? comparison.companyValueText ?? def.genericExample.resultText;

  const simplerAiPrompt = `Explică-mi MAI SIMPLU, ca pentru un începător absolut și cu o analogie din viața de zi cu zi, indicatorul „${def.term}” în contextul ${contextCompanyLabel} (valoare curentă: ${contextVal}). Nu da recomandări de cumpărare sau vânzare.`;

  const detailedAiPrompt = `Explică-mi MAI ÎN DETALIU indicatorul „${def.term}” (${def.formula}) aplicat pe ${contextCompanyLabel} (valoare curentă: ${contextVal}, reper sector: ${comparison.sectorAverageText}). Include limitele indicatorului, legătura cu ${relatedDefinitions.map((r) => r.shortName).join(', ')} și ce trebuie verificat în continuare. Fără recomandare de cumpărare sau vânzare.`;

  return {
    definition: def,
    currentValueText: currentValueText ?? comparison.companyValueText,
    activeCompany: comparisonCompany ?? null,
    example,
    comparison,
    relatedDefinitions,
    simplerAiPrompt,
    detailedAiPrompt,
  };
}

export function buildReadCompanyPrompt(company: CompanyProfile): string {
  return `Citește-mi complet compania ${company.ticker} (${company.name}): interpretează TOȚI indicatorii fundamentali împreună (evaluare P/E, P/B, P/S, PEG, EV/EBITDA; profitabilitate ROE, ROIC, marjă netă; bilanț D/E și Free Cash Flow; evoluția veniturilor și profilul de dividende) și structurează clar răspunsul în: 1) Puncte forte, 2) Puncte slabe și semne de întrebare, 3) Ce să verific mai departe. Nu oferi recomandări de cumpărare sau vânzare.`;
}

export function buildDeterministicCompanyReading(company: CompanyProfile): string {
  const f = company.fundamentals;
  const sortedFin = [...company.financials].sort((a, b) => a.year - b.year);
  const firstFin = sortedFin[0];
  const latestFin = sortedFin[sortedFin.length - 1];
  const revGrowth = getLatestRevenueGrowth(company);
  const safety = calculateDividendSafety(company);
  const cutRisk = assessDividendCutRisk(company);
  const divClass = classifyDividendProfile(company);

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const nextChecks: string[] = [];

  // Evaluare
  if (f.pe !== null) {
    const isTech = company.sector === 'Tehnologie' || company.sector === 'Consum discreționar';
    if ((isTech && f.pe <= 26) || (!isTech && f.pe <= 16)) {
      strengths.push(
        `Evaluare temperată pentru sectorul ${company.sector}: P/E de ${formatNumber(f.pe, 1)}x${f.evToEbitda !== null ? ` și EV/EBITDA ${formatNumber(f.evToEbitda, 1)}x` : ''}.`,
      );
    } else if ((isTech && f.pe > 32) || (!isTech && f.pe > 24)) {
      weaknesses.push(
        `Multiplu de evaluare exigent (P/E ${formatNumber(f.pe, 1)}x${f.peg !== null ? `, PEG ${formatNumber(f.peg, 2)}x` : ''}) — prețul include așteptări ridicate de creștere.`,
      );
    }
  }

  // Profitabilitate & ROIC
  if (f.roic !== null && f.roic >= 15) {
    strengths.push(
      `Eficiență ridicată a capitalului investit (ROIC ${formatPercent(f.roic, 1)}${f.roe !== null ? `, ROE ${formatPercent(f.roe, 1)}` : ''}), semn de avantaj competitiv solid.`,
    );
  } else if (f.roe !== null && f.roe >= 15) {
    strengths.push(`Rentabilitate bună a capitalului propriu (ROE ${formatPercent(f.roe, 1)}).`);
  } else if (f.roic !== null && f.roic < 7) {
    weaknesses.push(
      `ROIC redus (${formatPercent(f.roic, 1)}) — specific parțial sectorului ${company.sector}, dar necesită atenție asupra costului finanțării.`,
    );
  }

  if (f.netMargin !== null) {
    if (f.netMargin >= 20) {
      strengths.push(`Marjă netă ridicată (${formatPercent(f.netMargin, 1)}), care oferă reziliență la creșteri de costuri.`);
    } else if (f.netMargin < 10) {
      weaknesses.push(`Marjă netă relativ subțire (${formatPercent(f.netMargin, 1)}), sensibilă la presiuni pe costuri.`);
    }
  }

  // Bilanț & Cashflow
  if (f.freeCashFlow !== null && f.freeCashFlow > 0) {
    strengths.push(
      `Generare pozitivă de numerar liber: Free Cash Flow de ${formatNumber(f.freeCashFlow, 2)} mld. ${company.currency}.`,
    );
  }
  if (f.debtToEquity !== null) {
    if (f.debtToEquity > 1.3) {
      weaknesses.push(
        `Raport Datorie/Capital propriu ridicat (${formatNumber(f.debtToEquity, 2)}x) — verifică dacă provine din datorii reale sau răscumpărări de acțiuni.`,
      );
    } else if (f.debtToEquity <= 0.6) {
      strengths.push(`Bilanț conservator cu îndatorare redusă (D/E ${formatNumber(f.debtToEquity, 2)}x).`);
    }
  }

  // Venituri multianuale
  if (revGrowth !== null) {
    if (revGrowth >= 5) {
      strengths.push(
        `Dinamică pozitivă a vânzărilor (${formatPercent(revGrowth, 1, true)} în ultimul an${firstFin?.revenue && latestFin?.revenue ? `, de la ${formatNumber(firstFin.revenue, 0)} la ${formatNumber(latestFin.revenue, 0)} mil. ${company.currency}` : ''}).`,
      );
    } else if (revGrowth < 0) {
      weaknesses.push(`Veniturile recente au scăzut cu ${formatPercent(revGrowth, 1, true)} YoY.`);
    }
  }

  // Dividende
  if (company.dividend.paysDividend) {
    if (safety.available && safety.totalScore !== null && safety.totalScore >= 75) {
      strengths.push(
        `Profil solid de dividend (${divClass.label}, scor siguranță ${safety.totalScore}/100, yield ${company.dividend.yieldPercent !== null ? formatPercent(company.dividend.yieldPercent, 2) : UNAVAILABLE_LABEL}).`,
      );
    } else if (cutRisk.riskLevel === 'moderat' || cutRisk.riskLevel === 'ridicat') {
      weaknesses.push(`Atenție la dividend (${cutRisk.riskLabel}): ${cutRisk.summary}`);
    }
  } else {
    nextChecks.push(
      `${company.ticker} nu plătește dividende — verifică dacă randamentul pe capitalul reinvestit (ROIC ${f.roic !== null ? formatPercent(f.roic, 1) : UNAVAILABLE_LABEL}) compensează lipsa distribuțiilor.`,
    );
  }

  if (strengths.length === 0) {
    strengths.push(`Companie activă în sectorul ${company.sector} (${company.exchange}), cu date istorice disponibile pentru analiză comparativă.`);
  }
  if (weaknesses.length === 0) {
    weaknesses.push(`Nu apar semnale critice izolate, însă comparația cu media sectorului ${company.sector} și riscurile macroeconomice rămân esențiale.`);
  }

  nextChecks.push(
    `Compară P/E (${f.pe !== null ? `${formatNumber(f.pe, 1)}x` : UNAVAILABLE_LABEL}) și marja netă (${f.netMargin !== null ? formatPercent(f.netMargin, 1) : UNAVAILABLE_LABEL}) cu cel puțin 2 competitori direcți din sectorul ${company.sector}.`,
  );
  nextChecks.push(
    `Verifică ponderea ${company.ticker} în portofoliul tău și citește știrile recente plus raportul financiar următor (${company.nextEarningsDate || 'dată neconfirmată'}).`,
  );

  const missingFields: string[] = [];
  if (f.peg === null) missingFields.push('PEG');
  if (f.evToEbitda === null) missingFields.push('EV/EBITDA');
  if (f.roic === null) missingFields.push('ROIC');
  if (f.debtToEquity === null) missingFields.push('D/E');
  if (f.freeCashFlow === null) missingFields.push('FCF');

  return [
    `Interpretare completă (sinteză multi-indicator) — ${company.ticker} (${company.name})`,
    '',
    `Fapte (date la ${company.lastUpdated.slice(0, 10)}, sursă: ${company.source}):`,
    `• Sector: ${company.sector} (${company.country}) · Preț: ${formatMoney(company.currentPrice, company.currency)} · Capitalizare: ${formatBillions(company.marketCapBillions, company.currency)}`,
    `• Evaluare: P/E ${f.pe !== null ? `${formatNumber(f.pe, 2)}x` : UNAVAILABLE_LABEL} · P/B ${f.pb !== null ? `${formatNumber(f.pb, 2)}x` : UNAVAILABLE_LABEL} · P/S ${f.ps !== null ? `${formatNumber(f.ps, 2)}x` : UNAVAILABLE_LABEL} · PEG ${f.peg !== null ? `${formatNumber(f.peg, 2)}x` : UNAVAILABLE_LABEL} · EV/EBITDA ${f.evToEbitda !== null ? `${formatNumber(f.evToEbitda, 2)}x` : UNAVAILABLE_LABEL}`,
    `• Profitabilitate & Bilanț: ROE ${f.roe !== null ? formatPercent(f.roe, 1) : UNAVAILABLE_LABEL} · ROIC ${f.roic !== null ? formatPercent(f.roic, 1) : UNAVAILABLE_LABEL} · Marjă netă ${f.netMargin !== null ? formatPercent(f.netMargin, 1) : UNAVAILABLE_LABEL} · D/E ${f.debtToEquity !== null ? `${formatNumber(f.debtToEquity, 2)}x` : UNAVAILABLE_LABEL} · FCF ${f.freeCashFlow !== null ? `${formatNumber(f.freeCashFlow, 2)} mld. ${company.currency}` : UNAVAILABLE_LABEL}`,
    '',
    'Opinii / Interpretări educative:',
    '1. Puncte forte:',
    ...strengths.map((s) => `   - ${s}`),
    '',
    '2. Puncte slabe și semne de întrebare:',
    ...weaknesses.map((w) => `   - ${w}`),
    '',
    '3. Ce să verific mai departe:',
    ...nextChecks.map((c) => `   - ${c}`),
    '',
    `Ce nu știu: ${missingFields.length > 0 ? `Pentru ${company.ticker} lipsesc/nu se aplică: ${missingFields.join(', ')}. ` : ''}Evoluția viitoare a rezultatelor și deciziile conducerii nu pot fi cunoscute din datele trecute.`,
    '',
    'Notă educativă: Această interpretare sintetizează indicatorii disponibili fără nicio recomandare de cumpărare sau vânzare.',
  ].join('\n');
}

export function buildDeterministicMetricExplanation(
  resolved: ResolvedExplanation,
  detailLevel: 'simpler' | 'detailed',
): string {
  const { definition: def, comparison, example, relatedDefinitions } = resolved;

  if (detailLevel === 'simpler') {
    return [
      `Explicație pe înțelesul tuturor — ${def.term}`,
      '',
      `Pe scurt: ${def.whatIs}`,
      '',
      `Fapte în contextul ${comparison.companyLabel}: Valoarea curentă este ${comparison.companyValueText}, față de media sectorului ${comparison.sectorAverageText}.`,
      '',
      `Exemplu concret (${example.title}):`,
      ...example.calculationSteps.map((s) => `• ${s}`),
      `Rezultat: ${example.resultText} — ${example.takeaway}`,
      '',
      `Opinii / Interpretări educative: Nu privi niciodată acest indicator izolat. Capcana principală: ${def.trapsAndLimits[0]}`,
      `Ce nu știu: Viitorul companiei depinde și de factori necuprinși într-o singură cifră (management, concurență, dobânzi). Nu reprezintă recomandare de cumpărare sau vânzare.`,
    ].join('\n');
  }

  return [
    `Analiză detaliată — ${def.term}`,
    '',
    `Fapte & Formulă:`,
    `• Formulă: ${def.formula}`,
    ...def.variables.map((v) => `• ${v.symbol}: ${v.meaning}`),
    `• Valoare analizată (${comparison.companyLabel}): ${comparison.companyValueText} vs. ${comparison.sectorLabel}: ${comparison.sectorAverageText}`,
    `• ${comparison.historicalLabel}: ${comparison.historicalRangeText}`,
    '',
    `Opinii / Interpretări educative (diferențiat pe sector):`,
    `• Valoare mică: ${def.interpretation.low}`,
    `• Valoare medie: ${def.interpretation.medium}`,
    `• Valoare mare: ${def.interpretation.high}`,
    `• Context sectorial: ${def.interpretation.sectorNote}`,
    '',
    `Capcane și limite de urmărit:`,
    ...def.trapsAndLimits.map((t) => `• ${t}`),
    '',
    `Indicatori complementari de verificat împreună: ${relatedDefinitions.map((r) => r.term).join(', ') || 'situațiile financiare pe 4–5 ani'}.`,
    `Ce nu știu: Evoluția viitoare a pieței și eventualele revizuiri ale datelor financiare. Această analiză este strict educativă, fără recomandare de cumpărare sau vânzare.`,
  ].join('\n');
}

export type FundamentalGuideMapKey = keyof FundamentalMetrics;
