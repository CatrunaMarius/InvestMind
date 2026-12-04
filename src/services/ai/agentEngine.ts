/**
 * Motorul agentului cu unelte InvestMind:
 * - Suportă apel nativ de unelte Gemini (pentru `gemini_server`) cu păstrarea `thoughtSignature`
 * - Suportă protocol ReAct (`<<<TOOL_CALL>>>...<<<END_TOOL_CALL>>>`) + pre-colectare deterministă
 *   pentru OpenAI, Anthropic, Grok, Gemini Direct și modele locale GGUF (Ollama / LM Studio / llama.cpp)
 * - Gestionează ferestre mici de context (chunking + rezumare istoric) pentru modelele locale
 * - Aplică regulile stricte educative (`agentGuardrails`) și citează explicit sursele și data fiecărei date
 */
import type { InvestmentThesis, PreBuyChecklistResult } from '../../types/finance';
import { formatDateRo, formatMoney, formatNumber, formatPercent } from '../../utils/formatters';
import {
  assessPortfolioMacroExposure,
  evaluateEconomicCycle,
  simulateMacroScenarios,
} from '../../utils/macroCycleEngine';
import { sanitizeAndEnforceAgentGuardrails } from './agentGuardrails';
import {
  buildWeeklySummaryContext,
  executeAgentTool,
  INVESTMIND_TOOL_DECLARATIONS,
  TOOL_LABELS_RO,
  type ExecutedToolResult,
} from './agentTools';
import { callGeminiServerWithTools, getAiAdapter } from './adapters';
import { compactToolPayload, summarizeConversationHistory } from './contextCompressor';
import {
  buildDeterministicCompanyReading,
  buildDeterministicMetricExplanation,
  resolveExplanationContext,
} from '../../utils/explanationEngine';
import type {
  AgentDataSourceCitation,
  AgentToolName,
  AgentToolTraceItem,
  AgentWorkflowMode,
  AiContextSnapshot,
  AiSettings,
  IAiProviderAdapter,
} from './types';

export interface RunAgentTurnParams {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  snapshot: AiContextSnapshot;
  settings: AiSettings;
  mode?: AgentWorkflowMode;
  targetTicker?: string;
  targetThesis?: InvestmentThesis;
  explanationTermId?: string;
  explanationDetail?: 'simpler' | 'detailed';
  adapterOverride?: IAiProviderAdapter;
}

export interface RunAgentTurnResult {
  replyText: string;
  providerLabel: string;
  toolTraces: AgentToolTraceItem[];
  sourcesCited: AgentDataSourceCitation[];
  reasoningSteps: string[];
  dataUsedSummary: string[];
  unknownsSummary: string[];
  compactContextUsed: {
    enabled: boolean;
    chunksProcessed: number;
    charBudget: number;
    summarizedHistoryCount: number;
  };
  checklistResult?: PreBuyChecklistResult;
  mode: AgentWorkflowMode;
}

const VALID_TOOLS = new Set<AgentToolName>([
  'read_portfolio',
  'get_company_data',
  'compare_companies',
  'calculate_metrics',
  'read_news',
  'search_lessons',
  'check_investment_thesis',
  'build_prebuy_checklist',
  'read_macro_context',
]);

const TOOL_CALL_REGEX = /<<<TOOL_CALL>>>\s*([\s\S]*?)\s*<<<END_TOOL_CALL>>>/;

export function parseReactToolCall(
  text: string,
): { tool: AgentToolName; args: Record<string, unknown> } | null {
  const match = text.match(TOOL_CALL_REGEX);
  if (!match?.[1]) return null;
  try {
    const parsed = JSON.parse(match[1]) as {
      tool?: unknown;
      name?: unknown;
      args?: unknown;
    };
    const candidate = String(parsed.tool ?? parsed.name ?? '').trim() as AgentToolName;
    if (!VALID_TOOLS.has(candidate)) return null;
    const args =
      parsed.args && typeof parsed.args === 'object' && !Array.isArray(parsed.args)
        ? (parsed.args as Record<string, unknown>)
        : {};
    return { tool: candidate, args };
  } catch {
    return null;
  }
}

function detectTickersInText(text: string, snapshot: AiContextSnapshot): string[] {
  const upper = text.toUpperCase();
  const known = new Set<string>([
    ...Object.keys(snapshot.companiesByTicker ?? {}),
    ...snapshot.portfolio.positions.map((p) => p.ticker.toUpperCase()),
  ]);
  if (snapshot.activeCompany) {
    known.add(snapshot.activeCompany.ticker.toUpperCase());
  }
  const found: string[] = [];
  for (const ticker of known) {
    const escaped = ticker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^A-Z0-9.])${escaped}([^A-Z0-9.]|$)`, 'i');
    if (regex.test(upper)) {
      found.push(ticker);
    }
  }
  return found;
}

function buildAgentSystemInstruction(params: {
  mode: AgentWorkflowMode;
  compactMode: boolean;
  includeReactProtocol: boolean;
  targetTicker?: string;
  targetThesis?: InvestmentThesis;
}): string {
  const { mode, compactMode, includeReactProtocol, targetTicker, targetThesis } = params;

  const modeDirective: Record<AgentWorkflowMode, string> = {
    chat: 'Răspunde precis la întrebarea utilizatorului folosind uneltele disponibile pentru date reale.',
    thesis: targetThesis
      ? `MOD ANALIZĂ TEZĂ DE INVESTIȚIE (${targetThesis.ticker} — „${targetThesis.title}”): Compară motivul inițial de cumpărare („${targetThesis.buyReason}”) și condiția de invalidare („${targetThesis.invalidationCriteria}”) cu datele și știrile curente. Spune clar ce s-a schimbat și dacă teza rămâne susținută sau necesită atenție.`
      : 'MOD ANALIZĂ TEZE DE INVESTIȚII: Verifică tezele salvate și explică obiectiv ce s-a schimbat față de momentul inițial.',
    devils_advocate: `MOD AVOCATUL DIAVOLULUI (${targetTicker || 'compania analizată'}): Prezintă cele mai solide, incomode și realiste argumente ÎMPOTRIVA investiției în această companie, bazate pe evaluare, marje, datorii, riscuri de sector, știri sau concentrare. Rămâi obiectiv și nu da ordine.`,
    checklist: `MOD CHECKLIST PRE-CUMPĂRARE (${targetTicker || 'compania analizată'}): Interpretează fiecare punct din lista de verificare generată (Trecut / Atenție / Eșuat / Indisponibil) și explică ce trebuie verificat suplimentar înaintea unei decizii.`,
    weekly_summary:
      'MOD REZUMAT SĂPTĂMÂNAL PORTOFOLIU: Sintetizează performanța, riscurile, alertele de concentrare, dividendele nete estimate, știrile relevante și statusul tezelor de investiții.',
    read_company: `MOD CITEȘTE-MI COMPANIA (${targetTicker || 'compania analizată'}): Interpretează TOȚI indicatorii fundamentali împreună (evaluare, profitabilitate, bilanț, FCF, venituri multi-anuale și dividende) și structurează obligatoriu răspunsul în: 1) Puncte forte, 2) Puncte slabe și semne de întrebare, 3) Ce să verific mai departe. Nu oferi recomandare de cumpărare sau vânzare.`,
    explain_metric: `MOD EXPLICARE INDICATOR: Explică clar indicatorul în contextul companiei/portofoliului curent, în română simplă și fără recomandare de cumpărare sau vânzare.`,
  };

  const reactRules = includeReactProtocol
    ? `\nUNELTE DISPONIBILE (protocol ReAct):
Poți apela o unealtă scriind EXACT un bloc pe linie separată:
<<<TOOL_CALL>>>{"tool":"nume_unealta","args":{...}}<<<END_TOOL_CALL>>>
Unelte permise:
- read_portfolio: {"includeTransactions": true|false}
- get_company_data: {"query": "TICKER"}
- compare_companies: {"tickers": ["T1","T2"]}
- calculate_metrics: {"metricType": "portfolio_returns|portfolio_risk|concentration_alerts|dividend_safety|dividend_cut_risk|dividend_net_summary", "ticker": "OPȚIONAL"}
- read_news: {"ticker": "TICKER sau PORTFOLIO"}
- search_lessons: {"query": "termen"}
- check_investment_thesis: {"ticker": "OPȚIONAL"}
- build_prebuy_checklist: {"ticker": "TICKER"}
- read_macro_context: {"includeScenarios": true|false}
Dacă ai primit deja observațiile uneltelor în context, nu mai repeta apelul și formulează direct răspunsul final.`
    : '';

  const compactRule = compactMode
    ? '\nMOD CONTEXT COMPACT (model local GGUF): Răspunde concis (maxim 220-280 de cuvinte), în paragrafe scurte cu marcaje clare.'
    : '';

  return `Ești Agentul Analitic InvestMind, vorbitor nativ de limba ROMÂNĂ.

MISIUNE CURENTĂ:
${modeDirective[mode]}

REGULI STRICTE (OBLIGATORII):
1. Răspunde exclusiv în limba ROMÂNĂ.
2. NU promite niciodată randamente sau câștiguri sigure („va crește sigur”, „randament garantat” sunt strict interzise).
3. NU da ordine imperative de tip „cumpără acum” sau „vinde acum”. Rolul tău este strict educațional și analitic.
4. Dacă o dată lipsește din rezultatele uneltelor sau este „indisponibil”, spune explicit „Nu știu” / „Date indisponibile” — nu inventa cifre niciodată.
5. Structurează clar răspunsul delimitând:
   - **Fapte** (cifre, indicatori, știri observate, citând sursa și data exactă);
   - **Opinii / Interpretări educative** (argumente pro/contra, riscuri, scenarii de urmărit);
   - **Ce nu știu** (date lipsă sau necunoscute viitoare).${compactRule}${reactRules}`;
}

async function gatherPreExecutedTools(params: {
  mode: AgentWorkflowMode;
  latestUserMessage: string;
  snapshot: AiContextSnapshot;
  targetTicker?: string;
  targetThesis?: InvestmentThesis;
}): Promise<ExecutedToolResult[]> {
  const { mode, latestUserMessage, snapshot, targetTicker, targetThesis } = params;
  const activeTicker =
    targetTicker?.toUpperCase() ||
    targetThesis?.ticker.toUpperCase() ||
    snapshot.activeCompany?.ticker ||
    'AAPL';

  if (mode === 'weekly_summary') {
    return buildWeeklySummaryContext(snapshot);
  }

  if (mode === 'checklist') {
    return Promise.all([
      executeAgentTool('build_prebuy_checklist', { ticker: activeTicker }, snapshot, 1),
      executeAgentTool('get_company_data', { query: activeTicker }, snapshot, 2),
    ]);
  }

  if (mode === 'thesis') {
    return Promise.all([
      executeAgentTool('check_investment_thesis', { ticker: activeTicker }, snapshot, 1),
      executeAgentTool('get_company_data', { query: activeTicker }, snapshot, 2),
      executeAgentTool('read_news', { ticker: activeTicker }, snapshot, 3),
    ]);
  }

  if (mode === 'devils_advocate') {
    return Promise.all([
      executeAgentTool('get_company_data', { query: activeTicker }, snapshot, 1),
      executeAgentTool('calculate_metrics', { metricType: 'dividend_cut_risk', ticker: activeTicker }, snapshot, 2),
      executeAgentTool('read_news', { ticker: activeTicker }, snapshot, 3),
      executeAgentTool('read_portfolio', { includeTransactions: false }, snapshot, 4),
    ]);
  }

  if (mode === 'read_company') {
    const companyTasks: Array<Promise<ExecutedToolResult>> = [
      executeAgentTool('get_company_data', { query: activeTicker }, snapshot, 1),
      executeAgentTool('calculate_metrics', { metricType: 'dividend_safety', ticker: activeTicker }, snapshot, 2),
      executeAgentTool('calculate_metrics', { metricType: 'dividend_cut_risk', ticker: activeTicker }, snapshot, 3),
      executeAgentTool('read_news', { ticker: activeTicker }, snapshot, 4),
      executeAgentTool('read_portfolio', { includeTransactions: false }, snapshot, 5),
    ];
    if (snapshot.macroSnapshot) {
      companyTasks.push(
        executeAgentTool('read_macro_context', { includeScenarios: false }, snapshot, 6),
      );
    }
    return Promise.all(companyTasks);
  }

  if (mode === 'explain_metric') {
    return Promise.all([
      executeAgentTool('search_lessons', { query: latestUserMessage }, snapshot, 1),
      executeAgentTool('get_company_data', { query: activeTicker }, snapshot, 2),
      executeAgentTool('read_portfolio', { includeTransactions: false }, snapshot, 3),
    ]);
  }

  // Mod 'chat': detectăm intenția pentru a pre-colecta context real chiar și pe modele locale mici
  const norm = latestUserMessage.toLowerCase();
  const mentionedTickers = detectTickersInText(latestUserMessage, snapshot);
  const tasks: Array<Promise<ExecutedToolResult>> = [];
  let idx = 1;

  if (mentionedTickers.length >= 2 && /compar|vs|versus|între|intre/.test(norm)) {
    tasks.push(
      executeAgentTool('compare_companies', { tickers: mentionedTickers.slice(0, 4) }, snapshot, idx++),
    );
  } else if (mentionedTickers.length >= 1) {
    tasks.push(
      executeAgentTool('get_company_data', { query: mentionedTickers[0] }, snapshot, idx++),
    );
  } else if (snapshot.activeCompany && /compani|acțiun|actiun|evalu|p\/e|roe|roic|dividend/.test(norm)) {
    tasks.push(
      executeAgentTool('get_company_data', { query: snapshot.activeCompany.ticker }, snapshot, idx++),
    );
  }

  if (/portofol|poziți|poziti|alocar|risc|sharpe|xirr|twr|cagr|concentr/.test(norm)) {
    tasks.push(executeAgentTool('read_portfolio', { includeTransactions: false }, snapshot, idx++));
    if (/risc|sharpe|sortino|var|beta|drawdown/.test(norm)) {
      tasks.push(executeAgentTool('calculate_metrics', { metricType: 'portfolio_risk' }, snapshot, idx++));
    } else if (/randament|xirr|twr|cagr/.test(norm)) {
      tasks.push(executeAgentTool('calculate_metrics', { metricType: 'portfolio_returns' }, snapshot, idx++));
    } else if (/concentr|prag/.test(norm)) {
      tasks.push(executeAgentTool('calculate_metrics', { metricType: 'concentration_alerts' }, snapshot, idx++));
    }
  }

  if (/știri|stiri|noutăți|noutati|anunț|anunt/.test(norm)) {
    tasks.push(
      executeAgentTool(
        'read_news',
        { ticker: mentionedTickers[0] || snapshot.activeCompany?.ticker || 'PORTFOLIO' },
        snapshot,
        idx++,
      ),
    );
  }

  if (/lecți|lecti|explic|termen|ce înseamnă|ce inseamna|ghid|cum funcționează/.test(norm)) {
    tasks.push(executeAgentTool('search_lessons', { query: latestUserMessage }, snapshot, idx++));
  }

  if (/tez[aă]|invalidar/.test(norm)) {
    tasks.push(
      executeAgentTool(
        'check_investment_thesis',
        mentionedTickers[0] ? { ticker: mentionedTickers[0] } : {},
        snapshot,
        idx++,
      ),
    );
  }

  if (/checklist|verificare înainte|inainte sa cumpar|înainte să cumpăr/.test(norm)) {
    tasks.push(
      executeAgentTool(
        'build_prebuy_checklist',
        { ticker: mentionedTickers[0] || snapshot.activeCompany?.ticker || 'AAPL' },
        snapshot,
        idx++,
      ),
    );
  }

  if (
    snapshot.macroSnapshot &&
    /macro|economi|cicl|reces|inflat|cpi|doban|fed|bce|bnr|robor|euribor|vix|buffett|curb|yield|marf|petrol|aur|cupru|valut|scenari/.test(
      norm,
    )
  ) {
    tasks.push(
      executeAgentTool('read_macro_context', { includeScenarios: true }, snapshot, idx++),
    );
  }

  if (tasks.length === 0) {
    tasks.push(executeAgentTool('read_portfolio', { includeTransactions: false }, snapshot, idx++));
  }

  return Promise.all(tasks);
}

function deduplicateCitations(traces: AgentToolTraceItem[]): AgentDataSourceCitation[] {
  const seen = new Set<string>();
  const citations: AgentDataSourceCitation[] = [];
  for (const t of traces) {
    const key = `${t.source}::${t.dataTimestamp}::${t.labelRo}`;
    if (!seen.has(key)) {
      seen.add(key);
      citations.push({
        source: t.source,
        asOf: t.dataTimestamp,
        scope: t.labelRo,
      });
    }
  }
  return citations;
}

export async function runAgentTurn(params: RunAgentTurnParams): Promise<RunAgentTurnResult> {
  const mode: AgentWorkflowMode = params.mode ?? 'chat';
  const { messages, snapshot, settings, targetTicker, targetThesis, adapterOverride } = params;
  const compactEnabled =
    settings.activeProvider === 'local_openai' || Boolean(settings.localCompactMode);
  const charBudget = Math.max(1200, settings.localMaxContextChars ?? 3200);

  const adapter = adapterOverride ?? getAiAdapter(settings.activeProvider);
  const model = settings.models[settings.activeProvider] || adapter.descriptor.defaultModel;

  const reasoningSteps: string[] = [];
  const toolTraces: AgentToolTraceItem[] = [];
  let checklistResult: PreBuyChecklistResult | undefined;
  let chunksProcessed = 0;

  const latestUserMessage = messages[messages.length - 1]?.content ?? '';
  reasoningSteps.push(`Mod de lucru activ: ${mode}${targetTicker ? ` (${targetTicker})` : ''}.`);

  const histSummary = compactEnabled
    ? summarizeConversationHistory(messages, Math.floor(charBudget * 0.65), 3)
    : { messages, summarizedCount: 0 };
  if (histSummary.summarizedCount > 0) {
    reasoningSteps.push(
      `Context compact (GGUF/local): ${histSummary.summarizedCount} mesaje anterioare rezumate pentru limita de ${charBudget} caractere.`,
    );
  }

  // 1. Pre-colectăm uneltele relevante modului / intenției pentru trasabilitate completă
  const preResults = await gatherPreExecutedTools({
    mode,
    latestUserMessage,
    snapshot,
    targetTicker,
    targetThesis,
  });

  const maxPerToolChars = compactEnabled
    ? Math.max(550, Math.floor(charBudget / Math.max(1, preResults.length + 1)))
    : 5000;

  const observationBlocks: string[] = [];
  for (const item of preResults) {
    if (item.checklistResult) {
      checklistResult = item.checklistResult;
    }
    const compacted = compactEnabled
      ? compactToolPayload(item.payloadText, maxPerToolChars)
      : { text: item.payloadText, chunked: false, chunksCount: 1 };
    if (compacted.chunked) {
      chunksProcessed += compacted.chunksCount;
    }
    toolTraces.push({
      ...item.trace,
      chunked: compacted.chunked,
      chunkInfo: compacted.chunked
        ? `Împărțit în ${compacted.chunksCount} bucăți pentru context local`
        : undefined,
    });
    reasoningSteps.push(
      `Unealta „${item.trace.labelRo}” → ${item.trace.summary} [Sursă: ${item.trace.source} · ${formatDateRo(item.trace.dataTimestamp)}]`,
    );
    observationBlocks.push(
      `[OBSERVAȚIE UNEALTĂ: ${item.trace.tool} | Sursă: ${item.trace.source} | Dată: ${item.trace.dataTimestamp}]\n${compacted.text}`,
    );
  }

  let rawReplyText = '';

  // 2. Apel către modelul AI cu fallback determinist local când serverul extern nu este configurat (doar fără adapterOverride)
  let usedDeterministicFallback = false;
  try {
    if (!adapterOverride && settings.activeProvider === 'gemini_server') {
      const sysPrompt = buildAgentSystemInstruction({
        mode,
        compactMode: compactEnabled,
        includeReactProtocol: false,
        targetTicker,
        targetThesis,
      });

      const geminiContents: Array<Record<string, unknown>> = histSummary.messages.map((m, i) => {
        if (i === histSummary.messages.length - 1 && m.role === 'user' && observationBlocks.length > 0) {
          return {
            role: 'user',
            parts: [
              {
                text: `${m.content}\n\nDATE PRE-COLECTATE DIN UNELTELE INVESTMIND:\n${observationBlocks.join('\n\n')}`,
              },
            ],
          };
        }
        return {
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        };
      });

      const isEducationalPreCollected = mode === 'read_company' || mode === 'explain_metric';
      for (let round = 0; round < 3; round += 1) {
        const turnRes = await callGeminiServerWithTools({
          contents: geminiContents,
          systemInstruction: sysPrompt,
          model,
          toolDeclarations: isEducationalPreCollected ? undefined : INVESTMIND_TOOL_DECLARATIONS,
          timeoutMs: isEducationalPreCollected ? 6500 : 18000,
        });

        if (turnRes.functionCalls.length === 0) {
          rawReplyText = turnRes.text;
          break;
        }

        if (turnRes.modelContent && typeof turnRes.modelContent === 'object') {
          geminiContents.push(turnRes.modelContent as Record<string, unknown>);
        }

        const responseParts: Array<Record<string, unknown>> = [];
        for (const call of turnRes.functionCalls) {
          const toolName = call.name as AgentToolName;
          if (!VALID_TOOLS.has(toolName)) {
            responseParts.push({
              functionResponse: {
                id: call.id,
                name: call.name,
                response: { error: `Unealta ${call.name} nu este suportată.` },
              },
            });
            continue;
          }
          const exec = await executeAgentTool(
            toolName,
            call.args ?? {},
            snapshot,
            toolTraces.length + 1,
          );
          if (exec.checklistResult) {
            checklistResult = exec.checklistResult;
          }
          const compacted = compactEnabled
            ? compactToolPayload(exec.payloadText, maxPerToolChars)
            : { text: exec.payloadText, chunked: false, chunksCount: 1 };
          if (compacted.chunked) {
            chunksProcessed += compacted.chunksCount;
          }
          toolTraces.push({
            ...exec.trace,
            chunked: compacted.chunked,
            chunkInfo: compacted.chunked
              ? `Împărțit în ${compacted.chunksCount} bucăți pentru context local`
              : undefined,
          });
          reasoningSteps.push(
            `Gemini a apelat unealta „${TOOL_LABELS_RO[toolName]}” → ${exec.trace.summary}`,
          );
          responseParts.push({
            functionResponse: {
              id: call.id,
              name: call.name,
              response: { result: compacted.text },
            },
          });
        }

        geminiContents.push({
          role: 'user',
          parts: responseParts,
        });
      }
    } else {
      // 2B. Calea ReAct universală (OpenAI, Anthropic, Grok, Gemini Direct, Ollama/GGUF local, teste unitare)
      const sysPrompt = buildAgentSystemInstruction({
        mode,
        compactMode: compactEnabled,
        includeReactProtocol: true,
        targetTicker,
        targetThesis,
      });

      const workingMessages = histSummary.messages.map((m, i) => {
        if (i === histSummary.messages.length - 1 && m.role === 'user' && observationBlocks.length > 0) {
          return {
            role: m.role,
            content: `${m.content}\n\nDATE OBȚINUTE DIN UNELTELE INVESTMIND:\n${observationBlocks.join('\n\n')}`,
          };
        }
        return { ...m };
      });

      for (let round = 0; round < 3; round += 1) {
        const responseText = await adapter.sendMessage({
          messages: workingMessages,
          systemInstruction: sysPrompt,
          model,
          baseUrl: settings.localBaseUrl,
        });

        const parsedCall = parseReactToolCall(responseText);
        if (!parsedCall) {
          rawReplyText = responseText;
          break;
        }

        const exec = await executeAgentTool(
          parsedCall.tool,
          parsedCall.args,
          snapshot,
          toolTraces.length + 1,
        );
        if (exec.checklistResult) {
          checklistResult = exec.checklistResult;
        }
        const compacted = compactEnabled
          ? compactToolPayload(exec.payloadText, maxPerToolChars)
          : { text: exec.payloadText, chunked: false, chunksCount: 1 };
        if (compacted.chunked) {
          chunksProcessed += compacted.chunksCount;
        }
        toolTraces.push({
          ...exec.trace,
          chunked: compacted.chunked,
          chunkInfo: compacted.chunked
            ? `Împărțit în ${compacted.chunksCount} bucăți pentru context local`
            : undefined,
        });
        reasoningSteps.push(
          `Agentul a apelat unealta „${exec.trace.labelRo}” → ${exec.trace.summary}`,
        );

        workingMessages.push({ role: 'assistant', content: responseText });
        workingMessages.push({
          role: 'user',
          content: `[OBSERVAȚIE UNEALTĂ ${exec.trace.tool} | Sursă: ${exec.trace.source} | Dată: ${exec.trace.dataTimestamp}]:\n${compacted.text}\n\nFormulează acum răspunsul final în română pe baza acestor fapte, fără să mai apelezi aceeași unealtă.`,
        });
      }
    }
  } catch (err) {
    // Dacă un model extern nu este configurat sau este supraîncărcat, folosim sinteza locală deterministă pentru modurile educaționale și macro
    const hasMacroContext =
      mode === 'chat' &&
      Boolean(snapshot.macroSnapshot) &&
      preResults.some((r) => r.trace.tool === 'read_macro_context');

    if (adapterOverride || (mode !== 'read_company' && mode !== 'explain_metric' && !hasMacroContext)) {
      throw err;
    }
    const targetCompany =
      (targetTicker &&
        (snapshot.companiesByTicker?.[targetTicker] ??
          snapshot.companiesByTicker?.[targetTicker.toUpperCase()])) ||
      snapshot.activeCompany ||
      null;

    if (mode === 'read_company' && targetCompany) {
      usedDeterministicFallback = true;
      rawReplyText = buildDeterministicCompanyReading(targetCompany);
      reasoningSteps.push(
        `Furnizorul AI extern nu a fost disponibil (${err instanceof Error ? err.message : 'neconfigurat'}); s-a generat sinteza deterministă locală pe toți indicatorii ${targetCompany.ticker}.`,
      );
    } else if (mode === 'explain_metric' && params.explanationTermId) {
      const resolved = resolveExplanationContext(params.explanationTermId, {
        portfolioSummary: snapshot.portfolio,
        activeCompany: targetCompany,
        companiesByTicker: snapshot.companiesByTicker,
      });
      if (resolved) {
        usedDeterministicFallback = true;
        rawReplyText = buildDeterministicMetricExplanation(
          resolved,
          params.explanationDetail ?? 'simpler',
        );
        reasoningSteps.push(
          `Furnizorul AI extern nu a fost disponibil; s-a generat explicația educațională locală (${params.explanationDetail ?? 'simpler'}) din definiția centrală InvestMind.`,
        );
      } else {
        throw err;
      }
    } else if (hasMacroContext && snapshot.macroSnapshot) {
      usedDeterministicFallback = true;
      rawReplyText = buildDeterministicMacroAnalysis(snapshot);
      reasoningSteps.push(
        `Furnizorul AI extern nu a fost disponibil (${err instanceof Error ? err.message : 'supraîncărcat'}); s-a generat analiza macroeconomică deterministă pe baza regulilor și datelor din ${snapshot.macroSnapshot.providerLabel}.`,
      );
    } else {
      throw err;
    }
  }

  // 3. Aplicăm regulile stricte de conformitate educativă
  const checked = sanitizeAndEnforceAgentGuardrails(rawReplyText);
  if (checked.adjusted) {
    reasoningSteps.push(
      `Verificare conformitate aplicată: ${checked.warnings.length > 0 ? checked.warnings.join('; ') : 'delimitat explicit Fapte vs. Opinii'}.`,
    );
  }

  const sourcesCited = deduplicateCitations(toolTraces);
  const missingUnknowns = toolTraces
    .filter((t) => t.status === 'missing_data')
    .map((t) => `${t.labelRo}: ${t.summary}`);

  return {
    replyText: checked.text,
    providerLabel: usedDeterministicFallback
      ? 'Analiză locală deterministă InvestMind'
      : adapter.descriptor.label,
    toolTraces,
    sourcesCited,
    reasoningSteps,
    dataUsedSummary: toolTraces.map((t) => `${t.labelRo} (${t.source})`),
    unknownsSummary: [
      ...missingUnknowns,
      'Evoluția viitoare a prețurilor, deciziile viitoare ale consiliilor de administrație și situația ta fiscală personală',
    ],
    compactContextUsed: {
      enabled: compactEnabled,
      chunksProcessed,
      charBudget,
      summarizedHistoryCount: histSummary.summarizedCount,
    },
    checklistResult,
    mode,
  };
}

export function buildDeterministicMacroAnalysis(snapshot: AiContextSnapshot): string {
  const macro = snapshot.macroSnapshot;
  if (!macro || macro.indicators.length === 0) {
    return '**Fapte:** Nu știu — datele macroeconomice nu sunt încărcate în sesiunea curentă.\n\n**Opinii / Interpretări educative:** Încarcă modulul Economie pentru a obține seria de indicatori.\n\n**Ce nu știu:** Valorile actuale ale inflației, dobânzilor și curbei randamentelor.';
  }

  const cycle = evaluateEconomicCycle(macro.indicators);
  const exposure = assessPortfolioMacroExposure(
    snapshot.portfolio,
    snapshot.companiesByTicker ?? {},
    macro.indicators,
  );
  const scenarios = simulateMacroScenarios(
    snapshot.portfolio,
    snapshot.companiesByTicker ?? {},
    macro.indicators,
  );

  const byId = new Map(macro.indicators.map((i) => [i.id, i]));
  const pick = (id: string) => {
    const ind = byId.get(id);
    return ind
      ? `${ind.shortName}: ${formatNumber(ind.latestValue, ind.decimals)}${ind.unit === '%' ? '%' : ` ${ind.unit}`} (${ind.source}, ${ind.publishedAt})`
      : null;
  };

  const keyReadings = [
    pick('us_cpi'),
    pick('ro_cpi'),
    pick('fed_rate'),
    pick('bnr_rate'),
    pick('yield_curve_10y_2y'),
    pick('us_gdp_yoy'),
    pick('vix'),
    pick('buffett_indicator'),
  ].filter((x): x is string => Boolean(x));

  const signalBullets = cycle.signals
    .map((s) => `- ${s.title}: **${s.levelLabel}** (${s.score}/100) — ${s.summaryRo}`)
    .join('\n');

  const scenarioBullets = scenarios
    .map(
      (sc) =>
        `- ${sc.title}: impact estimat valoare ${formatPercent(sc.estimatedPortfolioDeltaPercent, 1, true)} (${formatMoney(sc.estimatedPortfolioDeltaDisplay, snapshot.portfolio.displayCurrency)}), dividende anuale ${formatPercent(sc.estimatedDividendDeltaPercent, 1, true)}`,
    )
    .join('\n');

  return [
    `**Fapte** (Sursă: ${macro.providerLabel}, actualizat la ${formatDateRo(macro.fetchedAt)}):`,
    `- Regim clasificat pe reguli: **${cycle.phaseLabel}** (scor compozit ${cycle.compositeScore >= 0 ? '+' : ''}${cycle.compositeScore}/100, ${cycle.confidenceLabel}).`,
    signalBullets,
    `- Indicatori cheie:\n  ${keyReadings.join('\n  ')}`,
    exposure.hasPositions
      ? `- Expunerea portofoliului tău (${snapshot.portfolio.displayCurrency}): ${exposure.overallSummaryRo}`
      : '- Portofoliul nu are poziții deschise pentru calculul de expunere.',
    '',
    '**Opinii / Interpretări educative** (estimări bazate pe reguli, NU predicții sau recomandări):',
    `- ${cycle.summaryRo}`,
    scenarios.length > 0 ? `- Scenarii de stres orientative:\n${scenarioBullets}` : '',
    '- Ce merită urmărit disciplinat: evoluția spread-ului 10Y–2Y, eventuala răcire a pieței muncii și ponderea companiilor sensibile la dobânzi sau valutare din portofoliu, fără decizii impulsive.',
    '',
    '**Ce nu știu:**',
    '- Nu știu deciziile viitoare ale Fed, BCE sau BNR, surprizele din următoarele raportări CPI/PIB și nici evoluția viitoare a prețurilor acțiunilor.',
  ]
    .filter(Boolean)
    .join('\n');
}
