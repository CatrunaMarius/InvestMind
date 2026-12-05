/**
 * Serviciu client pentru rezumarea și clasificarea știrilor pe companii cu AI.
 * Apelează endpoint-ul server-side securizat (/api/ai/summarize-news), cu fallback
 * determinist local în română dacă cheia server-side Gemini nu este activă.
 */
import type { CompanyNewsItem } from '../../types/finance';
import { authorizedFetch } from '../security/authClient';

export interface NewsAiSummaryResult {
  sentiment: 'pozitiv' | 'neutru' | 'negativ';
  aiSummary: string;
  aiKeyTakeaway: string;
  poweredBy: 'gemini' | 'local';
}

function buildDeterministicLocalSummary(
  ticker: string,
  companyName: string,
  item: CompanyNewsItem,
): NewsAiSummaryResult {
  const sentimentText =
    item.sentiment === 'pozitiv'
      ? 'ton constructiv pentru investitori'
      : item.sentiment === 'negativ'
        ? 'semnal de prudență / risc operațional'
        : 'impact echilibrat (neutru) pe termen scurt';

  return {
    sentiment: item.sentiment,
    aiSummary: `Rezumat ${ticker} (${companyName}): ${item.summary} Clasificare: ${sentimentText}.`,
    aiKeyTakeaway:
      item.sentiment === 'pozitiv'
        ? 'Monitorizează confirmarea tendinței în următorul raport trimestrial.'
        : item.sentiment === 'negativ'
          ? 'Verifică impactul asupra marjelor, datoriilor și tezei tale de investiție.'
          : 'Nu modifică semnificativ teza pe termen lung, dar merită urmărită evoluția.',
    poweredBy: 'local',
  };
}

export async function summarizeCompanyNewsItem(
  ticker: string,
  companyName: string,
  item: CompanyNewsItem,
): Promise<NewsAiSummaryResult> {
  try {
    const res = await authorizedFetch('/api/ai/summarize-news', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticker,
        companyName,
        title: item.title,
        summary: item.summary,
        publisher: item.publisher,
        publishedAt: item.publishedAt,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        fallback?: boolean;
        sentiment?: string;
        aiSummary?: string;
        aiKeyTakeaway?: string;
      };
      if (!data.fallback && data.aiSummary && data.aiSummary.trim().length > 0) {
        const sentiment: 'pozitiv' | 'neutru' | 'negativ' =
          data.sentiment === 'pozitiv' || data.sentiment === 'negativ' ? data.sentiment : 'neutru';
        return {
          sentiment,
          aiSummary: data.aiSummary.trim(),
          aiKeyTakeaway:
            (data.aiKeyTakeaway || '').trim() ||
            'Verifică sursa originală pentru detalii complete.',
          poweredBy: 'gemini',
        };
      }
    }
  } catch {
    // Fallback determinist local dacă serverul Gemini nu este configurat
  }

  return buildDeterministicLocalSummary(ticker, companyName, item);
}

export async function summarizeAllCompanyNews(
  ticker: string,
  companyName: string,
  items: CompanyNewsItem[],
): Promise<{
  overallSentiment: 'pozitiv' | 'neutru' | 'negativ';
  digest: string;
  poweredBy: 'gemini' | 'local';
}> {
  if (items.length === 0) {
    return {
      overallSentiment: 'neutru',
      digest: `Nu există știri recente disponibile pentru ${ticker}.`,
      poweredBy: 'local',
    };
  }

  try {
    const res = await authorizedFetch('/api/ai/summarize-news', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticker,
        companyName,
        mode: 'digest',
        items: items.slice(0, 5).map((n) => ({
          title: n.title,
          summary: n.summary,
          publishedAt: n.publishedAt,
          sentiment: n.sentiment,
        })),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        fallback?: boolean;
        sentiment?: string;
        aiSummary?: string;
      };
      if (!data.fallback && data.aiSummary && data.aiSummary.trim().length > 0) {
        const sentiment: 'pozitiv' | 'neutru' | 'negativ' =
          data.sentiment === 'pozitiv' || data.sentiment === 'negativ' ? data.sentiment : 'neutru';
        return {
          overallSentiment: sentiment,
          digest: data.aiSummary.trim(),
          poweredBy: 'gemini',
        };
      }
    }
  } catch {
    // Fallback local
  }

  const pos = items.filter((i) => i.sentiment === 'pozitiv').length;
  const neg = items.filter((i) => i.sentiment === 'negativ').length;
  const overallSentiment: 'pozitiv' | 'neutru' | 'negativ' =
    pos > neg ? 'pozitiv' : neg > pos ? 'negativ' : 'neutru';

  return {
    overallSentiment,
    digest: `Sinteză ${ticker} (${items.length} știri analizate: ${pos} pozitive, ${neg} negative, ${items.length - pos - neg} neutre). Teme principale: ${items
      .slice(0, 3)
      .map((i) => i.title)
      .join(' · ')}.`,
    poweredBy: 'local',
  };
}
