/**
 * Uneltele reale ale agentului InvestMind:
 * 1. read_portfolio — citește pozițiile, alocările, valoarea și tranzacțiile recente din portofoliu.
 * 2. get_company_data — caută și returnează profilul, fundamentele, dividendele și situațiile unei companii.
 * 3. compare_companies — compară 2–4 companii pe indicatori, profitabilitate, datorii și dividende.
 * 4. calculate_metrics — calculează indicatori reali (randament/XIRR/TWR/CAGR, risc/Sharpe/Sortino/VaR/Beta, concentrare, siguranță/tăiere dividend).
 * 5. read_news — citește știrile disponibile pentru un ticker sau pentru pozițiile din portofoliu.
 * 6. search_lessons — caută în lecțiile și ghidurile de indicatori din aplicație.
 * 7. check_investment_thesis — verifică dacă teza scrisă de utilizator mai este susținută de datele curente și ce s-a schimbat.
 * 8. build_prebuy_checklist — completează lista de verificare (8 criterii) înainte de o eventuală cumpărare.
 */
import { ANALYTICS_GUIDES } from '../../data/analyticsGuides';
import { BENCHMARKS } from '../../data/benchmarks';
import { INDICATOR_GUIDES } from '../../data/indicatorGuides';
import { EDUCATIONAL_LESSONS } from '../../data/lessonsData';
import { MOCK_COMPANIES } from '../../data/mockCompanies';
import { MOCK_NEWS_BY_TICKER } from '../../data/mockNews';
import { searchGlossaryExplanations } from '../../utils/explanationEngine';
import { authorizedFetch } from '../security/authClient';
import type {
  CompanyNewsItem,
  CompanyProfile,
  InvestmentThesis,
  InvestmentThesisStatus,
  PreBuyChecklistItem,
  PreBuyChecklistResult,
} from '../../types/finance';
import {
  assessDividendCutRisk,
  calculateDividendSafety,
  calculatePortfolioDividendNetSummary,
  classifyDividendProfile,
} from '../../utils/dividendCalc';
import {
  formatBillions,
  formatDateRo,
  formatMoney,
  formatNumber,
  formatPercent,
  UNAVAILABLE_LABEL,
} from '../../utils/formatters';
import {
  assessPortfolioMacroExposure,
  evaluateEconomicCycle,
  simulateMacroScenarios,
} from '../../utils/macroCycleEngine';
import {
  calculateReturnMetrics,
  calculateRiskMetrics,
  evaluateConcentrationBreaches,
} from '../../utils/portfolioAnalytics';
import { loadDividendTaxConfig } from '../storage/localStorageRepo';
import type {
  AgentToolName,
  AgentToolTraceItem,
  AiContextSnapshot,
  GeminiToolDeclaration,
} from './types';

export function normalizeSearchToken(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export const TOOL_LABELS_RO: Record<AgentToolName, string> = {
  read_portfolio: 'Citește portofoliul',
  get_company_data: 'Caută date companie',
  compare_companies: 'Compară companii',
  calculate_metrics: 'Calculează indicatori',
  read_news: 'Citește știri',
  search_lessons: 'Caută în lecții & ghiduri',
  check_investment_thesis: 'Verifică teză investiție',
  build_prebuy_checklist: 'Checklist pre-cumpărare',
  read_macro_context: 'Citește regimul macroeconomic',
};

export const INVESTMIND_TOOL_DECLARATIONS: GeminiToolDeclaration[] = [
  {
    name: 'read_portfolio',
    description:
      'Citește portofoliul curent al utilizatorului: valoare totală, capital investit, profit/pierdere, poziții active, alocări pe sectoare și țări, și ultimele tranzacții.',
    parameters: {
      type: 'OBJECT',
      properties: {
        includeTransactions: {
          type: 'BOOLEAN',
          description: 'Dacă să includă și lista tranzacțiilor recente.',
        },
      },
    },
  },
  {
    name: 'get_company_data',
    description:
      'Caută și returnează datele financiare, cotația, fundamentele, dividendele, situațiile pe ultimii ani și sursa pentru o companie (după ticker sau nume).',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Simbolul bursier (ex. AAPL, MSFT, TLV.RO, SNN.RO) sau numele companiei.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'compare_companies',
    description:
      'Compară 2 până la 4 companii pe evaluare (P/E, P/B, PEG), profitabilitate (ROE, ROIC, marjă netă), îndatorare, FCF și dividende.',
    parameters: {
      type: 'OBJECT',
      properties: {
        tickers: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Lista de simboluri bursiere de comparat (ex. ["AAPL", "MSFT"]).',
        },
      },
      required: ['tickers'],
    },
  },
  {
    name: 'calculate_metrics',
    description:
      'Calculează indicatori reali din aplicație: randamente portofoliu (CAGR, TWR, XIRR), risc portofoliu (volatilitate, drawdown, beta, Sharpe, Sortino, VaR), concentrare, siguranța dividendului sau riscul de tăiere a dividendului.',
    parameters: {
      type: 'OBJECT',
      properties: {
        metricType: {
          type: 'STRING',
          description:
            'Una dintre valorile: portfolio_returns, portfolio_risk, concentration_alerts, dividend_safety, dividend_cut_risk, dividend_net_summary.',
        },
        ticker: {
          type: 'STRING',
          description: 'Opțional — simbolul companiei pentru dividend_safety sau dividend_cut_risk.',
        },
      },
      required: ['metricType'],
    },
  },
  {
    name: 'read_news',
    description:
      'Citește știrile disponibile (cu sursă și dată) pentru o companie anume sau pentru pozițiile din portofoliu.',
    parameters: {
      type: 'OBJECT',
      properties: {
        ticker: {
          type: 'STRING',
          description: 'Simbolul companiei (ex. AAPL) sau PORTFOLIO pentru știrile pozițiilor din portofoliu.',
        },
      },
    },
  },
  {
    name: 'search_lessons',
    description:
      'Caută în lecțiile educative și în ghidurile de indicatori din aplicația InvestMind (ex. XIRR, ROIC, P/E, ETF, dividende, Sharpe).',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Cuvinte cheie sau conceptul financiar căutat.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'check_investment_thesis',
    description:
      'Verifică tezele de investiții salvate de utilizator, comparând datele de referință din momentul creării cu datele actuale și știrile recente.',
    parameters: {
      type: 'OBJECT',
      properties: {
        ticker: {
          type: 'STRING',
          description: 'Opțional — tickerul companiei pentru care verifici teza. Dacă lipsește, verifică toate tezele.',
        },
      },
    },
  },
  {
    name: 'build_prebuy_checklist',
    description:
      'Completează o listă de verificare înainte de cumpărare (8 criterii obiective cu fapte, sursă și dată) pentru o companie.',
    parameters: {
      type: 'OBJECT',
      properties: {
        ticker: {
          type: 'STRING',
          description: 'Simbolul companiei evaluate pentru checklist.',
        },
      },
      required: ['ticker'],
    },
  },
  {
    name: 'read_macro_context',
    description:
      'Citește contextul macroeconomic curent (inflație CPI, dobânzi Fed/BCE/BNR, curba 10Y-2Y, PIB, șomaj, VIX, EUR/RON, evaluare S&P 500, indicator Buffett), clasificarea pe reguli a ciclului economic, expunerea portofoliului și scenariile de stres.',
    parameters: {
      type: 'OBJECT',
      properties: {
        includeScenarios: {
          type: 'BOOLEAN',
          description: 'Dacă să includă impactul estimat al scenariilor macro pe portofoliu.',
        },
      },
    },
  },
];

function getCompanyPool(snapshot: AiContextSnapshot): Record<string, CompanyProfile> {
  return {
    ...MOCK_COMPANIES,
    ...(snapshot.companiesByTicker ?? {}),
    ...(snapshot.activeCompany ? { [snapshot.activeCompany.ticker]: snapshot.activeCompany } : {}),
  };
}

async function resolveCompany(
  query: string,
  snapshot: AiContextSnapshot,
): Promise<{ company: CompanyProfile | null; searchNote?: string }> {
  const raw = (query || '').trim();
  if (!raw) {
    return { company: snapshot.activeCompany };
  }

  const upper = raw.toUpperCase();
  const pool = getCompanyPool(snapshot);
  if (pool[upper]) {
    return { company: pool[upper] };
  }

  const normQ = normalizeSearchToken(raw);
  const localMatch = Object.values(pool).find(
    (c) =>
      normalizeSearchToken(c.ticker) === normQ ||
      normalizeSearchToken(c.name).includes(normQ) ||
      normalizeSearchToken(c.ticker).includes(normQ),
  );
  if (localMatch) {
    return { company: localMatch };
  }

  if (snapshot.provider) {
    try {
      const profileRes = await snapshot.provider.getCompanyProfile(upper);
      return { company: profileRes.data };
    } catch {
      try {
        const searchRes = await snapshot.provider.searchCompanies(raw);
        if (searchRes.data.length > 0) {
          return { company: searchRes.data[0] };
        }
      } catch {
        // Erorile de provider se raportează transparent mai jos
      }
    }
  }

  return {
    company: null,
    searchNote: `Nu am găsit compania „${raw}” în datele disponibile ale sursei curente.`,
  };
}

export async function fetchNewsForTicker(
  ticker: string,
  snapshot: AiContextSnapshot,
): Promise<{ items: CompanyNewsItem[]; source: string; asOf: string; missingReason?: string }> {
  const symbol = ticker.trim().toUpperCase();
  const providerId = snapshot.provider?.metadata.id ?? 'mock';

  if (providerId === 'mock') {
    const items = MOCK_NEWS_BY_TICKER[symbol] ?? [];
    if (items.length === 0) {
      return {
        items: [],
        source: 'Date Simulate (Flux știri InvestMind)',
        asOf: '2026-12-01T16:30:00Z',
        missingReason: `Nu există știri în setul demonstrativ pentru ${symbol}.`,
      };
    }
    return {
      items,
      source: items[0].source,
      asOf: items[0].publishedAt,
    };
  }

  if (providerId === 'yfinance_fastapi') {
    try {
      const res = await authorizedFetch(`/api/py/news/${encodeURIComponent(symbol)}`);
      if (res.ok) {
        const payload = (await res.json()) as {
          items?: CompanyNewsItem[];
          source?: string;
          lastUpdated?: string;
        };
        const items = Array.isArray(payload.items) ? payload.items : [];
        return {
          items,
          source: payload.source || 'Python FastAPI + yfinance',
          asOf: payload.lastUpdated || new Date().toISOString(),
          missingReason:
            items.length === 0
              ? `Backend-ul FastAPI nu a returnat știri recente pentru ${symbol}.`
              : undefined,
        };
      }
    } catch {
      // Continuăm spre mesaj explicit de indisponibilitate
    }
  }

  return {
    items: [],
    source: snapshot.provider?.metadata.label ?? 'Sursă externă',
    asOf: new Date().toISOString(),
    missingReason: `Sursa activă (${snapshot.provider?.metadata.label ?? 'externă'}) nu furnizează știri live pentru ${symbol}.`,
  };
}

export function evaluateThesisAgainstCurrentData(
  thesis: InvestmentThesis,
  company: CompanyProfile | null,
  newsItems: CompanyNewsItem[],
): {
  status: InvestmentThesisStatus;
  statusLabel: string;
  changes: string[];
  summary: string;
  source: string;
  asOf: string;
} {
  if (!company) {
    return {
      status: 'necesita_atentie',
      statusLabel: 'Date indisponibile pentru verificare',
      changes: [`Nu s-au putut încărca datele curente pentru ${thesis.ticker}.`],
      summary: `Nu știu dacă teza pentru ${thesis.ticker} mai este valabilă deoarece lipsesc datele curente ale companiei.`,
      source: 'Indisponibil',
      asOf: thesis.baselineSnapshot.capturedAt,
    };
  }

  const base = thesis.baselineSnapshot;
  const changes: string[] = [];
  let warningPoints = 0;

  if (base.price !== null && base.price > 0) {
    const priceDiffPct = ((company.currentPrice - base.price) / base.price) * 100;
    changes.push(
      `Preț: ${formatMoney(base.price, base.currency)} → ${formatMoney(company.currentPrice, company.currency)} (${formatPercent(priceDiffPct, 1, true)})`,
    );
  }

  if (base.pe !== null && company.fundamentals.pe !== null) {
    const peDelta = company.fundamentals.pe - base.pe;
    changes.push(
      `P/E: ${formatNumber(base.pe, 1)}x → ${formatNumber(company.fundamentals.pe, 1)}x (${peDelta >= 0 ? '+' : ''}${formatNumber(peDelta, 1)}x)`,
    );
    if (company.fundamentals.pe > base.pe * 1.35) {
      warningPoints += 1;
    }
  }

  if (base.netMargin !== null && company.fundamentals.netMargin !== null) {
    const marginDelta = company.fundamentals.netMargin - base.netMargin;
    changes.push(
      `Marjă netă: ${formatNumber(base.netMargin, 1)}% → ${formatNumber(company.fundamentals.netMargin, 1)}% (${marginDelta >= 0 ? '+' : ''}${formatNumber(marginDelta, 1)} pp)`,
    );
    if (marginDelta <= -3) {
      warningPoints += 1;
    }
  }

  if (base.debtToEquity !== null && company.fundamentals.debtToEquity !== null) {
    const debtDelta = company.fundamentals.debtToEquity - base.debtToEquity;
    changes.push(
      `Datorie/Capital: ${formatNumber(base.debtToEquity, 2)}x → ${formatNumber(company.fundamentals.debtToEquity, 2)}x`,
    );
    if (debtDelta >= 0.4 || company.fundamentals.debtToEquity > 2.2) {
      warningPoints += 1;
    }
  }

  // Analizăm evoluția veniturilor și riscul dividendului
  const sortedFin = [...company.financials]
    .filter((f) => f.revenue !== null && f.revenue > 0)
    .sort((a, b) => a.year - b.year);
  if (sortedFin.length >= 2) {
    const prevRev = sortedFin[sortedFin.length - 2].revenue ?? 0;
    const latestRev = sortedFin[sortedFin.length - 1].revenue ?? 0;
    const yoyRevPct = prevRev > 0 ? ((latestRev - prevRev) / prevRev) * 100 : 0;
    changes.push(
      `Venituri anuale (${sortedFin[sortedFin.length - 2].year}→${sortedFin[sortedFin.length - 1].year}): ${formatPercent(yoyRevPct, 1, true)}`,
    );
    if (yoyRevPct < -5) {
      warningPoints += 2;
    }
  }

  const cutRisk = assessDividendCutRisk(company);
  if (cutRisk.available) {
    changes.push(`Risc tăiere dividend: ${cutRisk.riskLabel}`);
    if (cutRisk.riskLevel === 'ridicat') warningPoints += 2;
    else if (cutRisk.riskLevel === 'moderat') warningPoints += 1;
  }

  const negativeNews = newsItems.filter((n) => n.sentiment === 'negativ');
  if (negativeNews.length > 0) {
    changes.push(`Știri cu semnal de risc (${negativeNews.length}): ${negativeNews[0].title}`);
    warningPoints += 1;
  }

  let status: InvestmentThesisStatus = 'activa';
  let statusLabel = 'Teză susținută de datele curente';
  if (warningPoints >= 3) {
    status = 'posibil_invalidata';
    statusLabel = 'Atenție majoră — posibilă abatere de la teză';
  } else if (warningPoints >= 1) {
    status = 'necesita_atentie';
    statusLabel = 'Necesită monitorizare (semnale mixte)';
  }

  const summary = `${statusLabel}. Comparație față de referința din ${formatDateRo(base.capturedAt)}: ${changes.slice(0, 4).join(' | ')}.`;

  return {
    status,
    statusLabel,
    changes,
    summary,
    source: company.source,
    asOf: company.lastUpdated,
  };
}

export async function buildPreBuyChecklist(
  ticker: string,
  snapshot: AiContextSnapshot,
  manualConfirmations: Record<string, boolean> = {},
): Promise<PreBuyChecklistResult> {
  const { company } = await resolveCompany(ticker, snapshot);
  const nowIso = new Date().toISOString();

  if (!company) {
    return {
      ticker: ticker.toUpperCase(),
      companyName: ticker.toUpperCase(),
      generatedAt: nowIso,
      passedCount: 0,
      attentionCount: 0,
      failedCount: 0,
      unavailableCount: 1,
      items: [
        {
          id: 'data-available',
          label: 'Disponibilitate date financiare reale',
          category: 'Financiar',
          status: 'indisponibil',
          factValue: UNAVAILABLE_LABEL,
          explanation: `Nu există date disponibile pentru simbolul ${ticker.toUpperCase()} în sursa activă.`,
          source: snapshot.provider?.metadata.label ?? 'Sursă activă',
          asOf: nowIso,
        },
      ],
    };
  }

  const source = company.source;
  const asOf = company.lastUpdated;
  const f = company.fundamentals;
  const hasThesis = (snapshot.theses ?? []).some(
    (t) => t.ticker.toUpperCase() === company.ticker.toUpperCase(),
  );
  const newsRes = await fetchNewsForTicker(company.ticker, snapshot);

  const items: PreBuyChecklistItem[] = [];

  // 1. Teză de investiții definită
  items.push({
    id: 'thesis-defined',
    label: '1. Model de afaceri înțeles și teză scrisă',
    category: 'Afacere',
    status: hasThesis ? 'trecut' : 'atentie',
    factValue: hasThesis ? 'Teză salvată în InvestMind' : 'Fără teză salvată',
    explanation: hasThesis
      ? 'Există o teză de investiții salvată cu motive și criterii de invalidare.'
      : 'Este recomandat să notezi în tab-ul „Teze investiții” de ce urmărești compania și ce te-ar face să renunți.',
    source: 'Teze InvestMind (local)',
    asOf: nowIso,
    userConfirmed: Boolean(manualConfirmations['thesis-defined']),
  });

  // 2. Tendința veniturilor & profitului
  const sortedFin = [...company.financials]
    .filter((row) => row.revenue !== null && row.revenue > 0)
    .sort((a, b) => a.year - b.year);
  if (sortedFin.length >= 2) {
    const first = sortedFin[0];
    const last = sortedFin[sortedFin.length - 1];
    const revChange = ((last.revenue! - first.revenue!) / first.revenue!) * 100;
    items.push({
      id: 'revenue-growth',
      label: '2. Tendință sănătoasă a veniturilor multianuale',
      category: 'Financiar',
      status: revChange >= 10 ? 'trecut' : revChange >= 0 ? 'atentie' : 'esuat',
      factValue: `${formatPercent(revChange, 1, true)} (${first.year}–${last.year})`,
      explanation:
        revChange >= 10
          ? 'Veniturile anuale au crescut solid în intervalul analizat.'
          : revChange >= 0
            ? 'Creștere modestă a veniturilor; verifică motoarele viitoare de vânzări.'
            : 'Veniturile sunt în contracție față de începutul perioadei analizate.',
      source,
      asOf,
      userConfirmed: Boolean(manualConfirmations['revenue-growth']),
    });
  } else {
    items.push({
      id: 'revenue-growth',
      label: '2. Tendință sănătoasă a veniturilor multianuale',
      category: 'Financiar',
      status: 'indisponibil',
      factValue: UNAVAILABLE_LABEL,
      explanation: 'Insuficiente situații financiare anuale în sursa activă.',
      source,
      asOf,
      userConfirmed: Boolean(manualConfirmations['revenue-growth']),
    });
  }

  // 3. Profitabilitate (ROE & Marjă netă)
  if (f.netMargin !== null || f.roe !== null) {
    const marginOk = f.netMargin !== null && f.netMargin >= 12;
    const roeOk = f.roe !== null && f.roe >= 15;
    const status: PreBuyChecklistItem['status'] =
      marginOk && (f.roe === null || roeOk)
        ? 'trecut'
        : (f.netMargin !== null && f.netMargin < 5) || (f.roe !== null && f.roe < 8)
          ? 'esuat'
          : 'atentie';
    items.push({
      id: 'profitability',
      label: '3. Profitabilitate solidă (Marjă netă & ROE)',
      category: 'Financiar',
      status,
      factValue: `Marjă ${f.netMargin !== null ? `${formatNumber(f.netMargin, 1)}%` : UNAVAILABLE_LABEL} · ROE ${f.roe !== null ? `${formatNumber(f.roe, 1)}%` : UNAVAILABLE_LABEL}`,
      explanation:
        status === 'trecut'
          ? 'Compania transformă eficient vânzările și capitalul acționarilor în profit.'
          : 'Profitabilitate moderată sau dependentă de specificul sectorului.',
      source,
      asOf,
      userConfirmed: Boolean(manualConfirmations['profitability']),
    });
  } else {
    items.push({
      id: 'profitability',
      label: '3. Profitabilitate solidă (Marjă netă & ROE)',
      category: 'Financiar',
      status: 'indisponibil',
      factValue: UNAVAILABLE_LABEL,
      explanation: 'Datele privind marja netă și ROE lipsesc din sursa activă.',
      source,
      asOf,
      userConfirmed: Boolean(manualConfirmations['profitability']),
    });
  }

  // 4. Bilanț și îndatorare
  if (f.debtToEquity !== null) {
    const status: PreBuyChecklistItem['status'] =
      f.debtToEquity <= 1.0 ? 'trecut' : f.debtToEquity <= 2.0 ? 'atentie' : 'esuat';
    items.push({
      id: 'balance-sheet',
      label: '4. Îndatorare sustenabilă (Datorie / Capital)',
      category: 'Financiar',
      status,
      factValue: `${formatNumber(f.debtToEquity, 2)}x`,
      explanation:
        status === 'trecut'
          ? 'Nivel conservator al datoriilor raportat la capitalurile proprii.'
          : status === 'atentie'
            ? 'Îndatorare moderată/ridicată; necesită comparare cu fluxul de numerar (FCF).'
            : 'Îndatorare ridicată (> 2,0x), vulnerabilă la costuri mai mari de refinanțare.',
      source,
      asOf,
      userConfirmed: Boolean(manualConfirmations['balance-sheet']),
    });
  } else {
    items.push({
      id: 'balance-sheet',
      label: '4. Îndatorare sustenabilă (Datorie / Capital)',
      category: 'Financiar',
      status: 'indisponibil',
      factValue: UNAVAILABLE_LABEL,
      explanation: 'Indicatorul clasic Datorie/Capital nu este raportat (uzual la bănci/instituții financiare).',
      source,
      asOf,
      userConfirmed: Boolean(manualConfirmations['balance-sheet']),
    });
  }

  // 5. Evaluare rezonabilă (P/E și PEG)
  if (f.pe !== null) {
    const pegVal = f.peg;
    const status: PreBuyChecklistItem['status'] =
      f.pe <= 22 || (pegVal !== null && pegVal <= 1.6)
        ? 'trecut'
        : f.pe <= 36
          ? 'atentie'
          : 'esuat';
    items.push({
      id: 'valuation',
      label: '5. Evaluare raportată la profit și creștere (P/E & PEG)',
      category: 'Evaluare',
      status,
      factValue: `P/E ${formatNumber(f.pe, 1)}x · PEG ${pegVal !== null ? `${formatNumber(pegVal, 2)}x` : UNAVAILABLE_LABEL}`,
      explanation:
        status === 'trecut'
          ? 'Multiplii de evaluare nu indică o primă speculativă excesivă.'
          : status === 'atentie'
            ? 'Evaluare exigentă; prețul include așteptări ridicate de creștere.'
            : 'Multiplu P/E foarte ridicat (> 36x); risc crescut de corecție dacă ritmul încetinește.',
      source,
      asOf,
      userConfirmed: Boolean(manualConfirmations['valuation']),
    });
  } else {
    items.push({
      id: 'valuation',
      label: '5. Evaluare raportată la profit și creștere (P/E & PEG)',
      category: 'Evaluare',
      status: 'indisponibil',
      factValue: UNAVAILABLE_LABEL,
      explanation: 'P/E nu este disponibil în sursa curentă.',
      source,
      asOf,
      userConfirmed: Boolean(manualConfirmations['valuation']),
    });
  }

  // 6. Siguranța dividendului
  if (company.dividend.paysDividend) {
    const cutRisk = assessDividendCutRisk(company);
    const safety = calculateDividendSafety(company);
    const status: PreBuyChecklistItem['status'] =
      cutRisk.riskLevel === 'scazut' ? 'trecut' : cutRisk.riskLevel === 'moderat' ? 'atentie' : 'esuat';
    items.push({
      id: 'dividend-safety',
      label: '6. Sustenabilitatea dividendului',
      category: 'Dividende',
      status,
      factValue: `Yield ${formatPercent(company.dividend.yieldPercent ?? 0)} · Scor ${safety.totalScore ?? UNAVAILABLE_LABEL}/100 · ${cutRisk.riskLabel}`,
      explanation: cutRisk.summary,
      source,
      asOf,
      userConfirmed: Boolean(manualConfirmations['dividend-safety']),
    });
  } else {
    items.push({
      id: 'dividend-safety',
      label: '6. Politică de capital (fără dividend)',
      category: 'Dividende',
      status: 'trecut',
      factValue: 'Nu distribuie dividende (reinvestește profitul)',
      explanation: 'Compania reinvestește profitul intern; verifică ROIC și creșterea FCF.',
      source,
      asOf,
      userConfirmed: Boolean(manualConfirmations['dividend-safety']),
    });
  }

  // 7. Impact concentrare în portofoliu
  const existingPos = snapshot.portfolio.positions.find(
    (p) => p.ticker.toUpperCase() === company.ticker.toUpperCase(),
  );
  const existingWeight = existingPos?.weightPercent ?? 0;
  const maxCompany = snapshot.thresholds?.maxCompanyPercent ?? 25;
  const concStatus: PreBuyChecklistItem['status'] =
    existingWeight >= maxCompany ? 'esuat' : existingWeight >= maxCompany * 0.75 ? 'atentie' : 'trecut';
  items.push({
    id: 'portfolio-concentration',
    label: '7. Încadrare în limitele de concentrare ale portofoliului',
    category: 'Portofoliu',
    status: concStatus,
    factValue: `Pondere actuală: ${formatNumber(existingWeight, 1)}% (prag setat: ${maxCompany}%)`,
    explanation:
      concStatus === 'trecut'
        ? 'Poziția nu depășește pragul tău de concentrare per companie.'
        : 'Expunerea pe acest emitent este deja ridicată față de pragul de concentrare configurat.',
    source: 'Portofoliu InvestMind',
    asOf: nowIso,
    userConfirmed: Boolean(manualConfirmations['portfolio-concentration']),
  });

  // 8. Știri recente și riscuri semnalate
  const negNews = newsRes.items.filter((n) => n.sentiment === 'negativ');
  items.push({
    id: 'news-risks',
    label: '8. Verificare știri recente și riscuri operaționale',
    category: 'Riscuri',
    status:
      newsRes.items.length === 0 ? 'indisponibil' : negNews.length > 0 ? 'atentie' : 'trecut',
    factValue:
      newsRes.items.length === 0
        ? UNAVAILABLE_LABEL
        : `${newsRes.items.length} știri analizate (${negNews.length} cu risc semnalat)`,
    explanation:
      newsRes.items.length === 0
        ? newsRes.missingReason ?? 'Nu există știri disponibile în sursa curentă.'
        : negNews.length > 0
          ? `Atenție la tema recentă: ${negNews[0].title}`
          : `Nicio știre negativă majoră în fluxul analizat (${newsRes.items[0].title}).`,
    source: newsRes.source,
    asOf: newsRes.asOf,
    userConfirmed: Boolean(manualConfirmations['news-risks']),
  });

  return {
    ticker: company.ticker,
    companyName: company.name,
    generatedAt: nowIso,
    passedCount: items.filter((i) => i.status === 'trecut').length,
    attentionCount: items.filter((i) => i.status === 'atentie').length,
    failedCount: items.filter((i) => i.status === 'esuat').length,
    unavailableCount: items.filter((i) => i.status === 'indisponibil').length,
    items,
  };
}

export interface ExecutedToolResult {
  trace: AgentToolTraceItem;
  payloadText: string;
  checklistResult?: PreBuyChecklistResult;
}

export async function executeAgentTool(
  tool: AgentToolName,
  args: Record<string, unknown>,
  snapshot: AiContextSnapshot,
  stepIndex: number,
): Promise<ExecutedToolResult> {
  const traceId = `tool-${Date.now()}-${stepIndex}`;
  const labelRo = TOOL_LABELS_RO[tool] ?? tool;
  const pool = getCompanyPool(snapshot);

  switch (tool) {
    case 'read_portfolio': {
      const p = snapshot.portfolio;
      const includeTx = Boolean(args.includeTransactions);
      const posLines =
        p.positions.length > 0
          ? p.positions
              .map(
                (pos) =>
                  `- ${pos.ticker} (${pos.companyName} · ${pos.sector} · ${pos.country}): ${pos.quantity} buc., preț mediu ${formatNumber(pos.avgBuyPriceNative)} ${pos.nativeCurrency}, preț curent ${formatNumber(pos.currentPriceNative)} ${pos.nativeCurrency}, valoare ${formatMoney(pos.marketValueDisplay, p.displayCurrency)}, P/L ${formatPercent(pos.profitLossPercent, 2, true)}, pondere ${formatNumber(pos.weightPercent, 1)}%`,
              )
              .join('\n')
          : 'Portofoliul nu are poziții deschise.';

      const sectorText = (p.bySector ?? [])
        .map((s) => `${s.label}: ${formatNumber(s.percent, 1)}%`)
        .join(', ');
      const countryText = (p.byCountry ?? [])
        .map((c) => `${c.label}: ${formatNumber(c.percent, 1)}%`)
        .join(', ');

      const txLines =
        includeTx && snapshot.transactions && snapshot.transactions.length > 0
          ? `\nTranzacții recente:\n${snapshot.transactions
              .slice(-6)
              .map(
                (tx) =>
                  `- ${tx.date}: ${tx.type} ${tx.quantity} ${tx.ticker} @ ${tx.price} ${tx.currency}`,
              )
              .join('\n')}`
          : '';

      const payloadText = [
        `PORTOFOLIU (${p.displayCurrency}): Valoare ${formatMoney(p.totalValue, p.displayCurrency)}, Capital investit ${formatMoney(p.totalInvested, p.displayCurrency)}, Profit/Pierdere ${formatMoney(p.totalProfitLoss, p.displayCurrency)} (${formatPercent(p.totalProfitLossPercent, 2, true)}), Dividende estimate/an ${formatMoney(p.estimatedAnnualDividend, p.displayCurrency)} (Yield ${formatPercent(p.portfolioDividendYield)}).`,
        `Alocare sectoare: ${sectorText || UNAVAILABLE_LABEL}`,
        `Alocare țări: ${countryText || UNAVAILABLE_LABEL}`,
        `Poziții (${p.positions.length}):\n${posLines}${txLines}`,
        `Sursă: Portofoliu local / sincronizat InvestMind`,
      ].join('\n');

      return {
        trace: {
          id: traceId,
          tool,
          labelRo,
          args,
          summary: `${p.positions.length} poziții citite, valoare totală ${formatMoney(p.totalValue, p.displayCurrency)}.`,
          source: snapshot.provider?.metadata.label ?? 'Portofoliu InvestMind',
          dataTimestamp: new Date().toISOString(),
          status: 'ok',
        },
        payloadText,
      };
    }

    case 'get_company_data': {
      const query = String(args.query ?? args.ticker ?? snapshot.activeCompany?.ticker ?? '');
      const { company, searchNote } = await resolveCompany(query, snapshot);
      if (!company) {
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: searchNote || `Compania „${query}” nu a fost găsită.`,
            source: snapshot.provider?.metadata.label ?? 'InvestMind',
            dataTimestamp: new Date().toISOString(),
            status: 'missing_data',
          },
          payloadText: searchNote || `Nu știu: compania „${query}” nu există în sursa de date activă.`,
        };
      }

      const f = company.fundamentals;
      const d = company.dividend;
      const cls = classifyDividendProfile(company);
      const cutRisk = assessDividendCutRisk(company);
      const finLines = company.financials
        .map(
          (row) =>
            `${row.year}: Venituri=${row.revenue ?? UNAVAILABLE_LABEL}, Profit net=${row.netIncome ?? UNAVAILABLE_LABEL}, FCF=${row.freeCashFlow ?? UNAVAILABLE_LABEL}`,
        )
        .join(' | ');

      const payloadText = [
        `COMPANIE: ${company.ticker} — ${company.name} (${company.exchange}, ${company.sector}, ${company.country})`,
        `Descriere: ${company.descriptionRo}`,
        `Preț curent: ${formatMoney(company.currentPrice, company.currency)} (închidere ant.: ${formatMoney(company.previousClose, company.currency)}) | Capitalizare: ${formatBillions(company.marketCapBillions, company.currency)} | Interval 52 săpt.: ${company.week52Low ?? UNAVAILABLE_LABEL}–${company.week52High ?? UNAVAILABLE_LABEL}`,
        `Fundamente: P/E=${f.pe ?? UNAVAILABLE_LABEL}, P/B=${f.pb ?? UNAVAILABLE_LABEL}, P/S=${f.ps ?? UNAVAILABLE_LABEL}, PEG=${f.peg ?? UNAVAILABLE_LABEL}, EV/EBITDA=${f.evToEbitda ?? UNAVAILABLE_LABEL}, ROE=${f.roe !== null ? `${f.roe}%` : UNAVAILABLE_LABEL}, ROIC=${f.roic !== null ? `${f.roic}%` : UNAVAILABLE_LABEL}, Marjă netă=${f.netMargin !== null ? `${f.netMargin}%` : UNAVAILABLE_LABEL}, Datorie/Capital=${f.debtToEquity ?? UNAVAILABLE_LABEL}, FCF=${f.freeCashFlow ?? UNAVAILABLE_LABEL}`,
        d.paysDividend
          ? `Dividende: Yield=${d.yieldPercent ?? UNAVAILABLE_LABEL}%, Payout=${d.payoutRatio ?? UNAVAILABLE_LABEL}%, FCF Payout=${d.fcfPayoutRatio ?? UNAVAILABLE_LABEL}%, CAGR 5A=${d.cagr5Y ?? UNAVAILABLE_LABEL}%, Ani creștere=${d.consecutiveGrowthYears ?? UNAVAILABLE_LABEL} (${cls.label}, ${cutRisk.riskLabel})`
          : `Dividende: Nu distribuie dividende (${cls.label})`,
        `Situații financiare anuale: ${finLines || UNAVAILABLE_LABEL}`,
        `Sursă: ${company.source} | Dată actualizare: ${company.lastUpdated}`,
      ].join('\n');

      return {
        trace: {
          id: traceId,
          tool,
          labelRo,
          args,
          summary: `${company.ticker} (${formatMoney(company.currentPrice, company.currency)}), P/E ${f.pe ?? UNAVAILABLE_LABEL}, marjă ${f.netMargin ?? UNAVAILABLE_LABEL}%.`,
          source: company.source,
          dataTimestamp: company.lastUpdated,
          status: 'ok',
        },
        payloadText,
      };
    }

    case 'compare_companies': {
      const rawTickers = Array.isArray(args.tickers)
        ? args.tickers.map((t) => String(t).trim()).filter(Boolean)
        : [];
      const tickers = rawTickers.slice(0, 4);
      if (tickers.length < 2) {
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: 'Sunt necesare cel puțin 2 simboluri pentru comparație.',
            source: 'InvestMind',
            dataTimestamp: new Date().toISOString(),
            status: 'missing_data',
          },
          payloadText: 'Pentru comparație sunt necesare cel puțin 2 simboluri bursiere valide.',
        };
      }

      const resolved = await Promise.all(tickers.map((t) => resolveCompany(t, snapshot)));
      const found = resolved.map((r) => r.company).filter((c): c is CompanyProfile => c !== null);
      if (found.length === 0) {
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: 'Niciun simbol din listă nu a fost găsit.',
            source: snapshot.provider?.metadata.label ?? 'InvestMind',
            dataTimestamp: new Date().toISOString(),
            status: 'missing_data',
          },
          payloadText: 'Nu am găsit date pentru simbolurile cerute.',
        };
      }

      const rows = found.map((c) => {
        const cls = classifyDividendProfile(c);
        const risk = assessDividendCutRisk(c);
        return [
          `- ${c.ticker} (${c.name}, ${c.sector}, ${c.country}):`,
          `  Preț=${formatMoney(c.currentPrice, c.currency)}, Cap=${formatBillions(c.marketCapBillions, c.currency)}`,
          `  P/E=${c.fundamentals.pe ?? UNAVAILABLE_LABEL}, P/B=${c.fundamentals.pb ?? UNAVAILABLE_LABEL}, PEG=${c.fundamentals.peg ?? UNAVAILABLE_LABEL}, EV/EBITDA=${c.fundamentals.evToEbitda ?? UNAVAILABLE_LABEL}`,
          `  ROE=${c.fundamentals.roe ?? UNAVAILABLE_LABEL}%, ROIC=${c.fundamentals.roic ?? UNAVAILABLE_LABEL}%, Marjă=${c.fundamentals.netMargin ?? UNAVAILABLE_LABEL}%, D/E=${c.fundamentals.debtToEquity ?? UNAVAILABLE_LABEL}`,
          `  Dividend: ${c.dividend.paysDividend ? `Yield ${c.dividend.yieldPercent ?? UNAVAILABLE_LABEL}%, Payout ${c.dividend.payoutRatio ?? UNAVAILABLE_LABEL}%, ${cls.label}, ${risk.riskLabel}` : 'Nu plătește dividende'}`,
          `  [Sursă: ${c.source} | ${c.lastUpdated}]`,
        ].join('\n');
      });

      return {
        trace: {
          id: traceId,
          tool,
          labelRo,
          args,
          summary: `Comparate ${found.length} companii: ${found.map((c) => c.ticker).join(' vs ')}.`,
          source: found.map((c) => `${c.ticker}: ${c.source}`).join(' · '),
          dataTimestamp: found[0].lastUpdated,
          status: 'ok',
        },
        payloadText: `COMPARAȚIE COMPANII (${found.map((c) => c.ticker).join(' vs ')}):\n${rows.join('\n')}`,
      };
    }

    case 'calculate_metrics': {
      const metricType = String(args.metricType || 'portfolio_returns');
      const ticker = String(args.ticker || snapshot.activeCompany?.ticker || '').toUpperCase();
      const txs = snapshot.transactions ?? [];
      const curr = snapshot.portfolio.displayCurrency;
      const nowIso = new Date().toISOString();

      if (metricType === 'portfolio_returns') {
        const ret = calculateReturnMetrics(txs, snapshot.portfolio, pool);
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: `Randament total ${formatPercent(ret.totalReturnPercent, 2, true)}, XIRR ${ret.xirrPercent !== null ? formatPercent(ret.xirrPercent, 2, true) : UNAVAILABLE_LABEL}.`,
            source: 'Motor calcule InvestMind (portfolioAnalytics)',
            dataTimestamp: nowIso,
            status: 'ok',
          },
          payloadText: [
            `RANDAMENT PORTOFOLIU (${curr}):`,
            `- Randament total: ${formatPercent(ret.totalReturnPercent, 2, true)} (${formatMoney(ret.totalReturnValue, curr)})`,
            `- CAGR anualizat: ${ret.cagrPercent !== null ? formatPercent(ret.cagrPercent, 2, true) : UNAVAILABLE_LABEL}`,
            `- TWR (Time-Weighted Return): ${ret.twrPercent !== null ? formatPercent(ret.twrPercent, 2, true) : UNAVAILABLE_LABEL}`,
            `- XIRR (Money-Weighted, ține cont de depuneri): ${ret.xirrPercent !== null ? formatPercent(ret.xirrPercent, 2, true) : UNAVAILABLE_LABEL}`,
          ].join('\n'),
        };
      }

      if (metricType === 'portfolio_risk') {
        const risk = calculateRiskMetrics(snapshot.portfolio, pool, BENCHMARKS.SP500);
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: `Volatilitate ${risk.volatilityPercent !== null ? formatPercent(risk.volatilityPercent, 2) : UNAVAILABLE_LABEL}, Sharpe ${risk.sharpeRatio !== null ? formatNumber(risk.sharpeRatio, 2) : UNAVAILABLE_LABEL}, Drawdown ${risk.maxDrawdownPercent !== null ? formatPercent(risk.maxDrawdownPercent, 2) : UNAVAILABLE_LABEL}.`,
            source: 'Motor risc InvestMind (vs S&P 500)',
            dataTimestamp: nowIso,
            status: 'ok',
          },
          payloadText: [
            `RISC PORTOFOLIU (${curr}):`,
            `- Volatilitate anualizată: ${risk.volatilityPercent !== null ? formatPercent(risk.volatilityPercent, 2) : UNAVAILABLE_LABEL}`,
            `- Drawdown maxim: ${risk.maxDrawdownPercent !== null ? formatPercent(risk.maxDrawdownPercent, 2) : UNAVAILABLE_LABEL} (${risk.maxDrawdownPeriod ?? UNAVAILABLE_LABEL})`,
            `- Beta față de S&P 500: ${risk.beta !== null ? formatNumber(risk.beta, 2) : UNAVAILABLE_LABEL}`,
            `- Raport Sharpe: ${risk.sharpeRatio !== null ? formatNumber(risk.sharpeRatio, 2) : UNAVAILABLE_LABEL}`,
            `- Raport Sortino: ${risk.sortinoRatio !== null ? formatNumber(risk.sortinoRatio, 2) : UNAVAILABLE_LABEL}`,
            `- VaR istoric 95%: ${risk.var95Percent !== null ? `${formatPercent(risk.var95Percent, 2)} (${formatMoney(risk.var95Value ?? 0, curr)})` : UNAVAILABLE_LABEL}`,
          ].join('\n'),
        };
      }

      if (metricType === 'concentration_alerts') {
        const thresholds = snapshot.thresholds ?? {
          maxCompanyPercent: 25,
          maxSectorPercent: 35,
          maxCountryPercent: 60,
        };
        const breaches = evaluateConcentrationBreaches(snapshot.portfolio, thresholds);
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary:
              breaches.length > 0
                ? `${breaches.length} depășiri de concentrare detectate.`
                : 'Nicio depășire față de pragurile setate.',
            source: 'Analiză concentrare InvestMind',
            dataTimestamp: nowIso,
            status: 'ok',
          },
          payloadText:
            breaches.length > 0
              ? `ALERTE CONCENTRARE (Praguri: Companie ${thresholds.maxCompanyPercent}%, Sector ${thresholds.maxSectorPercent}%, Țară ${thresholds.maxCountryPercent}%):\n${breaches
                  .map(
                    (b) =>
                      `- ${b.dimension} „${b.label}”: ${formatNumber(b.actualPercent, 1)}% (depășește pragul cu +${formatNumber(b.excessPercent, 1)} pp)`,
                  )
                  .join('\n')}`
              : `Nicio depășire de concentrare față de pragurile setate (Companie ${thresholds.maxCompanyPercent}%, Sector ${thresholds.maxSectorPercent}%, Țară ${thresholds.maxCountryPercent}%).`,
        };
      }

      if (metricType === 'dividend_net_summary') {
        const taxConfig = loadDividendTaxConfig();
        const net = calculatePortfolioDividendNetSummary(snapshot.portfolio.positions, pool, taxConfig);
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: `Dividende nete estimate ${formatMoney(net.totalNetAnnual, curr)}/an (taxă efectivă ${formatPercent(net.effectiveTaxPercent, 1)}).`,
            source: 'Calculator dividende nete InvestMind',
            dataTimestamp: nowIso,
            status: 'ok',
          },
          payloadText: `DIVIDENDE PORTOFOLIU (${curr}): Brut/an ${formatMoney(net.totalGrossAnnual, curr)}, Impozit estimat ${formatMoney(net.totalTaxAnnual, curr)} (${formatPercent(net.effectiveTaxPercent, 1)}), Net/an ${formatMoney(net.totalNetAnnual, curr)} (${formatMoney(net.totalNetAnnual / 12, curr)}/lună).`,
        };
      }

      // dividend_safety sau dividend_cut_risk
      const { company } = await resolveCompany(ticker, snapshot);
      if (!company) {
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: `Lipsesc datele pentru ${ticker || 'companie'}.`,
            source: 'InvestMind',
            dataTimestamp: nowIso,
            status: 'missing_data',
          },
          payloadText: `Nu pot calcula indicatorii de dividend: nu am date pentru ${ticker || 'simbolul cerut'}.`,
        };
      }
      const safety = calculateDividendSafety(company);
      const cutRisk = assessDividendCutRisk(company);
      return {
        trace: {
          id: traceId,
          tool,
          labelRo,
          args,
          summary: `${company.ticker}: scor siguranță ${safety.totalScore ?? UNAVAILABLE_LABEL}/100, ${cutRisk.riskLabel}.`,
          source: company.source,
          dataTimestamp: company.lastUpdated,
          status: 'ok',
        },
        payloadText: [
          `ANALIZĂ DIVIDEND ${company.ticker}:`,
          `- Scor siguranță: ${safety.totalScore !== null ? `${safety.totalScore}/100 (${safety.verdict})` : safety.verdict}`,
          `- Risc tăiere dividend: ${cutRisk.riskLabel} — ${cutRisk.summary}`,
          ...cutRisk.signals.map(
            (s) => `  • ${s.label}: ${s.valueDisplay} (${s.severity}) — ${s.explanation}`,
          ),
        ].join('\n'),
      };
    }

    case 'read_news': {
      const target = String(args.ticker ?? snapshot.activeCompany?.ticker ?? 'PORTFOLIO')
        .trim()
        .toUpperCase();

      if (target === 'PORTFOLIO' || target === 'PORTOFOLIU') {
        const tickers = snapshot.portfolio.positions.map((p) => p.ticker).slice(0, 6);
        const results = await Promise.all(tickers.map((t) => fetchNewsForTicker(t, snapshot)));
        const allItems = results.flatMap((r) => r.items);
        if (allItems.length === 0) {
          return {
            trace: {
              id: traceId,
              tool,
              labelRo,
              args,
              summary: 'Nu există știri disponibile în sursa curentă pentru pozițiile din portofoliu.',
              source: results[0]?.source ?? 'InvestMind',
              dataTimestamp: results[0]?.asOf ?? new Date().toISOString(),
              status: 'missing_data',
            },
            payloadText:
              results[0]?.missingReason ??
              'Nu există știri disponibile din sursa curentă pentru portofoliu.',
          };
        }

        const lines = allItems.map(
          (n) =>
            `- [${n.ticker}] (${n.publishedAt.slice(0, 10)} · sentiment: ${n.sentiment}) ${n.title} — ${n.summary} [Sursă: ${n.source}]`,
        );
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: `${allItems.length} știri citite pentru ${tickers.length} poziții.`,
            source: allItems[0].source,
            dataTimestamp: allItems[0].publishedAt,
            status: 'ok',
          },
          payloadText: `ȘTIRI RECENTE PORTOFOLIU:\n${lines.join('\n')}`,
        };
      }

      const newsRes = await fetchNewsForTicker(target, snapshot);
      if (newsRes.items.length === 0) {
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: newsRes.missingReason || `Fără știri disponibile pentru ${target}.`,
            source: newsRes.source,
            dataTimestamp: newsRes.asOf,
            status: 'missing_data',
          },
          payloadText: newsRes.missingReason || `Nu există știri disponibile pentru ${target}.`,
        };
      }

      return {
        trace: {
          id: traceId,
          tool,
          labelRo,
          args,
          summary: `${newsRes.items.length} știri găsite pentru ${target}.`,
          source: newsRes.source,
          dataTimestamp: newsRes.asOf,
          status: 'ok',
        },
        payloadText: `ȘTIRI ${target} (Sursă: ${newsRes.source}):\n${newsRes.items
          .map(
            (n) =>
              `- (${n.publishedAt.slice(0, 10)} · ${n.sentiment}) ${n.title}: ${n.summary}`,
          )
          .join('\n')}`,
      };
    }

    case 'search_lessons': {
      const rawQuery = String(args.query ?? '').trim();
      const tokens = normalizeSearchToken(rawQuery)
        .split(/\s+/)
        .filter((t) => t.length >= 2);

      const lessonMatches = EDUCATIONAL_LESSONS.map((lesson) => {
        const hay = normalizeSearchToken(
          `${lesson.title} ${lesson.summary} ${lesson.explanationParagraphs.join(' ')} ${lesson.keyTakeaway}`,
        );
        const score = tokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
        return { lesson, score };
      })
        .filter((x) => x.score > 0 || tokens.length === 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 2);

      const indicatorMatches = INDICATOR_GUIDES.map((g) => {
        const hay = normalizeSearchToken(`${g.label} ${g.meaning} ${g.interpretation}`);
        const score = tokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
        return { guide: g, score };
      })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 2);

      const analyticsMatches = Object.values(ANALYTICS_GUIDES)
        .map((g) => {
          const hay = normalizeSearchToken(`${g.label} ${g.meaning} ${g.interpretation}`);
          const score = tokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
          return { guide: g, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 2);

      const glossaryMatches = searchGlossaryExplanations(rawQuery, 'ALL').slice(0, 3);

      const parts: string[] = [];
      for (const m of lessonMatches) {
        parts.push(
          `[Lecția #${m.lesson.order}: ${m.lesson.title} (${m.lesson.level})] ${m.lesson.summary}\nExplicație: ${m.lesson.explanationParagraphs[0]}\nExemplu numeric (${m.lesson.numericExampleTitle}): ${m.lesson.numericExampleSteps.slice(0, 2).join(' ')}`,
        );
      }
      for (const ex of glossaryMatches) {
        parts.push(
          `[Glosar InvestMind (${ex.category}): ${ex.term}] ${ex.whatIs}\nFormulă: ${ex.formula}\nContext sectorial: ${ex.interpretation.sectorNote}`,
        );
      }
      for (const g of indicatorMatches) {
        parts.push(
          `[Ghid Indicator: ${g.guide.label}] ${g.guide.meaning} Valori orientative: ${g.guide.goodValues}`,
        );
      }
      for (const a of analyticsMatches) {
        parts.push(
          `[Ghid Analiză: ${a.guide.label}] ${a.guide.meaning} Exemplu: ${a.guide.numericExampleSteps.slice(0, 2).join(' ')}`,
        );
      }

      if (parts.length === 0) {
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: `Nicio lecție exactă pentru „${rawQuery}”.`,
            source: 'Modulul „Învață” InvestMind',
            dataTimestamp: '2026-12-01T00:00:00Z',
            status: 'missing_data',
          },
          payloadText: `Nu am găsit în lecțiile din aplicație o secțiune dedicată exact termenului „${rawQuery}”.`,
        };
      }

      return {
        trace: {
          id: traceId,
          tool,
          labelRo,
          args,
          summary: `${parts.length} resurse educaționale găsite pentru „${rawQuery}”.`,
          source: 'Modulul „Învață” & Ghiduri InvestMind',
          dataTimestamp: '2026-12-01T00:00:00Z',
          status: 'ok',
        },
        payloadText: parts.join('\n\n'),
      };
    }

    case 'check_investment_thesis': {
      const filterTicker = String(args.ticker ?? '').trim().toUpperCase();
      const allTheses = snapshot.theses ?? [];
      const targetTheses = filterTicker
        ? allTheses.filter((t) => t.ticker.toUpperCase() === filterTicker)
        : allTheses;

      if (targetTheses.length === 0) {
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: filterTicker
              ? `Nicio teză salvată pentru ${filterTicker}.`
              : 'Nu există teze de investiții salvate încă.',
            source: 'Teze InvestMind (local)',
            dataTimestamp: new Date().toISOString(),
            status: 'missing_data',
          },
          payloadText: filterTicker
            ? `Utilizatorul nu a salvat încă o teză de investiții pentru ${filterTicker}.`
            : 'Nu există teze de investiții salvate în aplicație.',
        };
      }

      const reports = await Promise.all(
        targetTheses.map(async (th) => {
          const { company } = await resolveCompany(th.ticker, snapshot);
          const news = await fetchNewsForTicker(th.ticker, snapshot);
          const diff = evaluateThesisAgainstCurrentData(th, company, news.items);
          return [
            `TEZĂ ${th.ticker} — „${th.title}” (creată la ${formatDateRo(th.createdAt)}, orizont: ${th.targetHorizon}):`,
            `- Motiv inițial cumpărare: ${th.buyReason}`,
            `- Condiție de invalidare urmărită: ${th.invalidationCriteria}`,
            `- Status verificare curent: ${diff.statusLabel}`,
            `- Ce s-a schimbat față de momentul creării:\n  ${diff.changes.map((c) => `• ${c}`).join('\n  ')}`,
            `- Sursă: ${diff.source} (${diff.asOf})`,
          ].join('\n');
        }),
      );

      return {
        trace: {
          id: traceId,
          tool,
          labelRo,
          args,
          summary: `${targetTheses.length} teze comparate cu datele curente.`,
          source: 'Teze InvestMind + Date Piață',
          dataTimestamp: new Date().toISOString(),
          status: 'ok',
        },
        payloadText: reports.join('\n\n'),
      };
    }

    case 'build_prebuy_checklist': {
      const targetTicker = String(args.ticker ?? snapshot.activeCompany?.ticker ?? 'AAPL').toUpperCase();
      const checklist = await buildPreBuyChecklist(targetTicker, snapshot);
      const lines = checklist.items.map(
        (item) =>
          `- [${item.status.toUpperCase()}] ${item.label}: ${item.factValue} — ${item.explanation} [Sursă: ${item.source} · ${item.asOf}]`,
      );
      return {
        trace: {
          id: traceId,
          tool,
          labelRo,
          args,
          summary: `${checklist.ticker}: ${checklist.passedCount} trecute, ${checklist.attentionCount} atenție, ${checklist.failedCount} eșuate.`,
          source: checklist.items[1]?.source ?? 'InvestMind',
          dataTimestamp: checklist.generatedAt,
          status: checklist.unavailableCount === checklist.items.length ? 'missing_data' : 'ok',
        },
        payloadText: `CHECKLIST PRE-CUMPĂRARE ${checklist.ticker} (${checklist.companyName}):\n${lines.join('\n')}`,
        checklistResult: checklist,
      };
    }

    case 'read_macro_context': {
      const macro = snapshot.macroSnapshot;
      if (!macro || macro.indicators.length === 0) {
        return {
          trace: {
            id: traceId,
            tool,
            labelRo,
            args,
            summary: 'Datele macroeconomice nu au fost încărcate încă.',
            source: 'Modul Economie InvestMind',
            dataTimestamp: new Date().toISOString(),
            status: 'missing_data',
          },
          payloadText: 'Nu știu: contextul macroeconomic nu este disponibil în sesiunea curentă.',
        };
      }

      const cycle = evaluateEconomicCycle(macro.indicators);
      const exposure = assessPortfolioMacroExposure(
        snapshot.portfolio,
        pool,
        macro.indicators,
      );
      const includeScenarios = args.includeScenarios !== false;
      const scenarios = includeScenarios
        ? simulateMacroScenarios(snapshot.portfolio, pool, macro.indicators)
        : [];

      const focusIds = [
        'us_cpi',
        'us_core_cpi',
        'ro_cpi',
        'fed_rate',
        'ecb_rate',
        'bnr_rate',
        'yield_curve_10y_2y',
        'us_gdp_yoy',
        'us_unemployment',
        'pmi_manufacturing',
        'pmi_services',
        'vix',
        'credit_spread_hy',
        'fx_eur_ron',
        'fx_usd_ron',
        'sp500_pe',
        'buffett_indicator',
      ];
      const byId = new Map(macro.indicators.map((ind) => [ind.id, ind]));
      const indLines = focusIds
        .map((id) => byId.get(id))
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .map(
          (ind) =>
            `- ${ind.shortName} (${ind.region}): ${formatNumber(ind.latestValue, ind.decimals)} ${ind.unit} [Sursă: ${ind.source} · ${ind.publishedAt}]`,
        );

      const signalLines = cycle.signals.map(
        (sig) => `- ${sig.title}: ${sig.levelLabel} (${sig.score}/100) — ${sig.summaryRo}`,
      );

      const scenarioLines = scenarios.map(
        (sc) =>
          `- ${sc.title}: valoare ${formatPercent(sc.estimatedPortfolioDeltaPercent, 1, true)} (${formatMoney(sc.estimatedPortfolioDeltaDisplay, snapshot.portfolio.displayCurrency)}), dividende ${formatPercent(sc.estimatedDividendDeltaPercent, 1, true)}`,
      );

      const payloadParts = [
        `STAREA ECONOMIEI (Estimare educativă bazată pe reguli, NU predicție): Fază curentă = ${cycle.phaseLabel} (scor ${cycle.compositeScore}/100 · ${cycle.confidenceLabel}).`,
        cycle.summaryRo,
        `SEMNALE MACRO:\n${signalLines.join('\n')}`,
        `INDICATORI CHEIE (${macro.providerLabel}):\n${indLines.join('\n')}`,
        `EXPUNERE PORTOFOLIU LA REGIMUL MACRO:\n${exposure.overallSummaryRo}`,
      ];

      if (scenarioLines.length > 0) {
        payloadParts.push(`SCENARII DE STRES ORIENTATIVE:\n${scenarioLines.join('\n')}`);
      }

      return {
        trace: {
          id: traceId,
          tool,
          labelRo,
          args,
          summary: `Fază ${cycle.phaseLabel} (scor ${cycle.compositeScore}/100) · Risc recesiune ${cycle.signals[0]?.levelLabel ?? UNAVAILABLE_LABEL}.`,
          source: `${macro.providerLabel} (FRED, BCE, Eurostat, BNR, INS)`,
          dataTimestamp: macro.fetchedAt,
          status: 'ok',
        },
        payloadText: payloadParts.join('\n\n'),
      };
    }
  }
}

export async function buildWeeklySummaryContext(
  snapshot: AiContextSnapshot,
): Promise<ExecutedToolResult[]> {
  const tasks: Array<Promise<ExecutedToolResult>> = [
    executeAgentTool('read_portfolio', { includeTransactions: true }, snapshot, 1),
    executeAgentTool('calculate_metrics', { metricType: 'portfolio_returns' }, snapshot, 2),
    executeAgentTool('calculate_metrics', { metricType: 'portfolio_risk' }, snapshot, 3),
    executeAgentTool('calculate_metrics', { metricType: 'concentration_alerts' }, snapshot, 4),
    executeAgentTool('calculate_metrics', { metricType: 'dividend_net_summary' }, snapshot, 5),
    executeAgentTool('read_news', { ticker: 'PORTFOLIO' }, snapshot, 6),
    executeAgentTool('check_investment_thesis', {}, snapshot, 7),
  ];

  if (snapshot.macroSnapshot) {
    tasks.push(
      executeAgentTool('read_macro_context', { includeScenarios: false }, snapshot, 8),
    );
  }

  return Promise.all(tasks);
}
