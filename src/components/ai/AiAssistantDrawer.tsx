/**
 * Panou lateral Agent Analitic InvestMind cu 3 tab-uri:
 * 1. Chat & Unelte (tool calling real, raționament transparent, surse & date, Avocatul diavolului, Rezumat săptămânal)
 * 2. Teze investiții (înregistrare motiv cumpărare + invalidare, comparație față de referința inițială & verificare cu agentul)
 * 3. Checklist cumpărare (8 criterii verificate automat pe fapte + bife manuale persistente)
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  FileText,
  Plus,
  Scale,
  Send,
  Settings2,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { AI_PROVIDER_DESCRIPTORS } from '../../services/ai/adapters';
import { runAgentTurn } from '../../services/ai/agentEngine';
import {
  buildPreBuyChecklist,
  evaluateThesisAgainstCurrentData,
  fetchNewsForTicker,
} from '../../services/ai/agentTools';
import type {
  AgentWorkflowMode,
  AiChatMessage,
  AiContextSnapshot,
  AiSettings,
} from '../../services/ai/types';
import type {
  CompanyNewsItem,
  CompanyProfile,
  InvestmentThesis,
  PreBuyChecklistResult,
} from '../../types/finance';
import { formatDateRo, UNAVAILABLE_LABEL } from '../../utils/formatters';
import { evaluateEconomicCycle } from '../../utils/macroCycleEngine';

export interface PendingAiRequest {
  prompt: string;
  mode?: AgentWorkflowMode;
  ticker?: string;
  explanationTermId?: string;
  explanationDetail?: 'simpler' | 'detailed';
}

interface AiAssistantDrawerProps {
  open: boolean;
  snapshot: AiContextSnapshot;
  settings: AiSettings;
  pendingRequest: PendingAiRequest | null;
  onClearPendingRequest: () => void;
  onClose: () => void;
  onOpenSettings: () => void;
  theses: InvestmentThesis[];
  onAddThesis: (thesis: InvestmentThesis) => void;
  onUpdateThesis: (thesis: InvestmentThesis) => void;
  onDeleteThesis: (id: string) => void;
  checklistConfirmations: Record<string, Record<string, boolean>>;
  onToggleChecklistItem: (ticker: string, itemId: string) => void;
}

type DrawerTab = 'chat' | 'theses' | 'checklist';

export function AiAssistantDrawer({
  open,
  snapshot,
  settings,
  pendingRequest,
  onClearPendingRequest,
  onClose,
  onOpenSettings,
  theses,
  onAddThesis,
  onUpdateThesis,
  onDeleteThesis,
  checklistConfirmations,
  onToggleChecklistItem,
}: AiAssistantDrawerProps) {
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('chat');
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [termPromptOpen, setTermPromptOpen] = useState(false);
  const [termText, setTermText] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Stare tab Teze investiții
  const [thesisFormOpen, setThesisFormOpen] = useState(false);
  const [thesisTicker, setThesisTicker] = useState<string>(
    snapshot.activeCompany?.ticker ?? 'AAPL',
  );
  const [thesisTitle, setThesisTitle] = useState('');
  const [thesisReason, setThesisReason] = useState('');
  const [thesisInvalidation, setThesisInvalidation] = useState('');
  const [thesisHorizon, setThesisHorizon] = useState('3–5 ani');
  const [newsByTicker, setNewsByTicker] = useState<Record<string, CompanyNewsItem[]>>({});

  // Stare tab Checklist
  const [checklistTicker, setChecklistTicker] = useState<string>(
    snapshot.activeCompany?.ticker ?? 'AAPL',
  );
  const [checklistResult, setChecklistResult] = useState<PreBuyChecklistResult | null>(null);
  const [checklistLoading, setChecklistLoading] = useState(false);

  const companiesList = useMemo<CompanyProfile[]>(() => {
    const map = snapshot.companiesByTicker ?? {};
    const list = Object.values(map);
    if (snapshot.activeCompany && !map[snapshot.activeCompany.ticker]) {
      return [snapshot.activeCompany, ...list];
    }
    return list;
  }, [snapshot.companiesByTicker, snapshot.activeCompany]);

  useEffect(() => {
    if (snapshot.activeCompany?.ticker) {
      setChecklistTicker(snapshot.activeCompany.ticker);
      setThesisTicker(snapshot.activeCompany.ticker);
    }
  }, [snapshot.activeCompany?.ticker]);

  // Încarcă știrile pentru evaluarea live a tezelor când tab-ul Teze este activ
  useEffect(() => {
    if (!open || drawerTab !== 'theses' || theses.length === 0) return;
    let cancelled = false;
    const uniqueTickers = Array.from(new Set(theses.map((t) => t.ticker.toUpperCase())));
    Promise.all(
      uniqueTickers.map(async (tk) => {
        const res = await fetchNewsForTicker(tk, snapshot);
        return [tk, res.items] as const;
      }),
    )
      .then((entries) => {
        if (cancelled) return;
        const next: Record<string, CompanyNewsItem[]> = {};
        for (const [tk, items] of entries) next[tk] = items;
        setNewsByTicker(next);
      })
      .catch(() => {
        // noop
      });
    return () => {
      cancelled = true;
    };
  }, [open, drawerTab, theses, snapshot]);

  const refreshChecklist = async (tickerToCheck: string) => {
    setChecklistLoading(true);
    try {
      const manualMap = checklistConfirmations[tickerToCheck.toUpperCase()] ?? {};
      const res = await buildPreBuyChecklist(tickerToCheck, snapshot, manualMap);
      setChecklistResult(res);
    } finally {
      setChecklistLoading(false);
    }
  };

  useEffect(() => {
    if (open && drawerTab === 'checklist' && checklistTicker) {
      void refreshChecklist(checklistTicker);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, drawerTab, checklistTicker, checklistConfirmations, theses]);

  const sendAgentPrompt = async (
    promptText: string,
    options?: {
      mode?: AgentWorkflowMode;
      targetTicker?: string;
      targetThesis?: InvestmentThesis;
      explanationTermId?: string;
      explanationDetail?: 'simpler' | 'detailed';
    },
  ) => {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;

    setDrawerTab('chat');
    setErrorMsg(null);
    const mode = options?.mode ?? 'chat';
    const userMessage: AiChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
      mode,
    };

    const nextHistory = [...messages, userMessage];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const result = await runAgentTurn({
        messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        snapshot: { ...snapshot, theses },
        settings,
        mode,
        targetTicker: options?.targetTicker,
        targetThesis: options?.targetThesis,
        explanationTermId: options?.explanationTermId,
        explanationDetail: options?.explanationDetail,
      });

      const assistantMessage: AiChatMessage = {
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        content: result.replyText,
        createdAt: new Date().toISOString(),
        providerLabel: result.providerLabel,
        dataUsedSummary: result.dataUsedSummary,
        unknownsSummary: result.unknownsSummary,
        toolTraces: result.toolTraces,
        sourcesCited: result.sourcesCited,
        reasoningSteps: result.reasoningSteps,
        compactContextUsed: result.compactContextUsed,
        checklistResult: result.checklistResult,
        mode: result.mode,
      };
      setMessages((prev) => [...prev, assistantMessage]);

      if (options?.targetThesis) {
        const company = snapshot.companiesByTicker?.[options.targetThesis.ticker] ?? null;
        const news = newsByTicker[options.targetThesis.ticker.toUpperCase()] ?? [];
        const diff = evaluateThesisAgainstCurrentData(options.targetThesis, company, news);
        onUpdateThesis({
          ...options.targetThesis,
          lastCheckedAt: new Date().toISOString(),
          lastStatus: diff.status,
          lastCheckSummary: diff.summary,
        });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Eroare la comunicarea cu agentul InvestMind.';
      setErrorMsg(message);
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (open && pendingRequest) {
      const req = pendingRequest;
      onClearPendingRequest();
      void sendAgentPrompt(req.prompt, {
        mode: req.mode,
        targetTicker: req.ticker,
        explanationTermId: req.explanationTermId,
        explanationDetail: req.explanationDetail,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pendingRequest]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  if (!open) return null;

  const activeProviderLabel = AI_PROVIDER_DESCRIPTORS[settings.activeProvider].label;
  const compactActive =
    settings.activeProvider === 'local_openai' || Boolean(settings.localCompactMode);
  const charBudget = settings.localMaxContextChars ?? 3200;
  const activeTicker = snapshot.activeCompany?.ticker ?? 'AAPL';

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendAgentPrompt(input, { mode: 'chat' });
  };

  const handleSaveNewThesis = (e: FormEvent) => {
    e.preventDefault();
    if (!thesisTitle.trim() || !thesisReason.trim() || !thesisInvalidation.trim()) return;
    const company =
      snapshot.companiesByTicker?.[thesisTicker] ??
      (snapshot.activeCompany?.ticker === thesisTicker ? snapshot.activeCompany : null);
    const sortedFin = [...(company?.financials ?? [])].sort((a, b) => a.year - b.year);
    const latestFin = sortedFin[sortedFin.length - 1];
    const nowIso = new Date().toISOString();

    const newThesis: InvestmentThesis = {
      id: `thesis-${Date.now()}`,
      ticker: thesisTicker,
      title: thesisTitle.trim(),
      buyReason: thesisReason.trim(),
      invalidationCriteria: thesisInvalidation.trim(),
      targetHorizon: thesisHorizon.trim() || '3–5 ani',
      createdAt: nowIso,
      baselineSnapshot: {
        price: company?.currentPrice ?? null,
        currency: company?.currency ?? 'USD',
        pe: company?.fundamentals.pe ?? null,
        netMargin: company?.fundamentals.netMargin ?? null,
        debtToEquity: company?.fundamentals.debtToEquity ?? null,
        dividendYield: company?.dividend.yieldPercent ?? null,
        latestRevenue: latestFin?.revenue ?? null,
        capturedAt: nowIso,
      },
    };
    onAddThesis(newThesis);
    setThesisTitle('');
    setThesisReason('');
    setThesisInvalidation('');
    setThesisFormOpen(false);
  };

  const quickActions: Array<{
    label: string;
    prompt: string;
    mode: AgentWorkflowMode;
    ticker?: string;
  }> = [
    {
      label: `Citește-mi compania (${activeTicker})`,
      mode: 'read_company',
      ticker: activeTicker,
      prompt: `Citește-mi complet compania ${activeTicker}: interpretează toți indicatorii împreună (puncte forte, puncte slabe, ce să verific mai departe), fără recomandare de cumpărare sau vânzare.`,
    },
    {
      label: `Avocatul diavolului (${activeTicker})`,
      mode: 'devils_advocate',
      ticker: activeTicker,
      prompt: `Fii avocatul diavolului pentru ${activeTicker}: prezintă cele mai solide argumente împotriva investiției în această companie, bazate pe datele reale, riscurile de evaluare și știrile disponibile.`,
    },
    {
      label: 'Rezumat săptămânal',
      mode: 'weekly_summary',
      prompt:
        'Generează rezumatul săptămânal al portofoliului meu: performanță, riscuri, alerte de concentrare, dividende nete estimate, știri și statusul tezelor.',
    },
    {
      label: `Checklist (${activeTicker})`,
      mode: 'checklist',
      ticker: activeTicker,
      prompt: `Completează lista de verificare înainte de cumpărare (checklist) pentru ${activeTicker} folosind uneltele disponibile și explică punctele slabe.`,
    },
    ...(snapshot.macroSnapshot
      ? [
          {
            label: 'Regim macro & portofoliu',
            mode: 'chat' as AgentWorkflowMode,
            prompt:
              'Analizează regimul macroeconomic curent (faza ciclului, inflația, dobânzile, curba randamentelor și riscul de recesiune) și explică cum este expus portofoliul meu pe sectoare, dobânzi, inflație și curs valutar, fără predicții sau ordine de cumpărare/vânzare.',
          },
        ]
      : []),
  ];

  const activeCyclePhaseLabel = snapshot.macroSnapshot
    ? evaluateEconomicCycle(snapshot.macroSnapshot.indicators).phaseLabel
    : null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-950/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-drawer-title"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="min-w-0">
            <h2 id="ai-drawer-title" className="text-base font-semibold">
              Agent Analitic InvestMind
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {activeProviderLabel} · {snapshot.portfolio.positions.length} poziții ·{' '}
              {activeTicker}
              {activeCyclePhaseLabel ? ` · Macro: ${activeCyclePhaseLabel}` : ''}
              {compactActive ? ` · Context compact (${charBudget} car.)` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Deschide setările AI"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <Settings2 className="h-4 w-4" />
            </button>
            {messages.length > 0 ? (
              <button
                type="button"
                onClick={() => setMessages([])}
                aria-label="Șterge conversația"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Închide asistentul AI"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Sub-navigare 3 tab-uri */}
        <div
          role="tablist"
          aria-label="Moduri agent InvestMind"
          className="flex items-center gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2 dark:border-slate-800 dark:bg-slate-950/40"
        >
          <button
            type="button"
            role="tab"
            aria-selected={drawerTab === 'chat'}
            onClick={() => setDrawerTab('chat')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              drawerTab === 'chat'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Chat & Unelte</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={drawerTab === 'theses'}
            onClick={() => setDrawerTab('theses')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              drawerTab === 'theses'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Teze investiții ({theses.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={drawerTab === 'checklist'}
            onClick={() => setDrawerTab('checklist')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              drawerTab === 'checklist'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Checklist cumpărare</span>
          </button>
        </div>

        {/* TAB 1: CHAT & UNELTE */}
        {drawerTab === 'chat' ? (
          <>
            <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/30">
              <div className="flex flex-wrap gap-1.5">
                {quickActions.map((qa) => (
                  <button
                    key={qa.label}
                    type="button"
                    disabled={sending}
                    onClick={() =>
                      void sendAgentPrompt(qa.prompt, {
                        mode: qa.mode,
                        targetTicker: qa.ticker,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-500 dark:hover:text-blue-400"
                  >
                    {qa.mode === 'devils_advocate' ? (
                      <Scale className="h-3 w-3" aria-hidden="true" />
                    ) : qa.mode === 'weekly_summary' ? (
                      <CalendarRange className="h-3 w-3" aria-hidden="true" />
                    ) : null}
                    <span>{qa.label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => setTermPromptOpen((v) => !v)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-500 dark:hover:text-blue-400"
                >
                  Caută în lecții / termen X
                </button>
              </div>

              {termPromptOpen ? (
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="text"
                    value={termText}
                    onChange={(e) => setTermText(e.target.value)}
                    placeholder="ex. XIRR, ROIC, Payout Ratio, VaR..."
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!termText.trim()) return;
                      const term = termText.trim();
                      setTermText('');
                      setTermPromptOpen(false);
                      void sendAgentPrompt(
                        `Caută în lecțiile și ghidurile InvestMind explicația pentru „${term}” și arată-mi cum se aplică cu un exemplu numeric simplu.`,
                        { mode: 'chat' },
                      );
                    }}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    Explică
                  </button>
                </div>
              ) : null}
            </div>

            <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {messages.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-5 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Agent cu unelte reale, raționament transparent și surse citate
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Agentul apelează automat uneltele aplicației (portofoliu, date companie, comparații, indicatori XIRR/Sharpe/dividende, știri, lecții, teze și checklist). Nu promite randamente, nu dă ordine „cumpără/vinde” și delimitează faptele de opinii.
                  </p>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Suport modele locale GGUF: poți conecta Ollama, LM Studio sau llama.cpp din Setări AI; istoricul și datele mari sunt rezumate și împărțite automat în bucăți.
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[95%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-blue-600 text-white whitespace-pre-wrap'
                          : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-100'
                      }`}
                    >
                      <div className="whitespace-pre-wrap">{msg.content}</div>

                      {msg.role === 'assistant' && msg.checklistResult ? (
                        <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            Rezumat Checklist {msg.checklistResult.ticker}:{' '}
                            <span className="font-mono tabular-nums text-green-600 dark:text-green-400">
                              {msg.checklistResult.passedCount} trecute
                            </span>{' '}
                            ·{' '}
                            <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                              {msg.checklistResult.attentionCount} atenție
                            </span>{' '}
                            ·{' '}
                            <span className="font-mono tabular-nums text-red-600 dark:text-red-400">
                              {msg.checklistResult.failedCount} eșuate
                            </span>
                          </div>
                        </div>
                      ) : null}

                      {msg.role === 'assistant' ? (
                        <div className="mt-3 space-y-2 border-t border-slate-200 pt-2.5 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-300">
                          {msg.toolTraces && msg.toolTraces.length > 0 ? (
                            <details className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                              <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-slate-800 dark:text-slate-200">
                                <span>
                                  Raționament & Unelte apelate ({msg.toolTraces.length})
                                </span>
                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              </summary>
                              <div className="mt-2 space-y-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                                {msg.reasoningSteps && msg.reasoningSteps.length > 0 ? (
                                  <ol className="list-decimal space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-slate-400">
                                    {msg.reasoningSteps.map((step, idx) => (
                                      <li key={idx}>{step}</li>
                                    ))}
                                  </ol>
                                ) : null}
                                <div className="space-y-1.5">
                                  {msg.toolTraces.map((tr) => (
                                    <div
                                      key={tr.id}
                                      className="rounded border border-slate-100 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-800/40"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                                          {tr.labelRo}
                                        </span>
                                        <span
                                          className={`font-mono text-[10px] ${
                                            tr.status === 'ok'
                                              ? 'text-green-600 dark:text-green-400'
                                              : 'text-amber-600 dark:text-amber-400'
                                          }`}
                                        >
                                          {tr.status === 'ok' ? 'Date citite' : 'Date lipsă'}
                                        </span>
                                      </div>
                                      <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                                        {tr.summary}
                                      </p>
                                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                        Sursă: {tr.source} · Dată: {formatDateRo(tr.dataTimestamp)}
                                        {tr.chunkInfo ? ` · ${tr.chunkInfo}` : ''}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </details>
                          ) : null}

                          {msg.sourcesCited && msg.sourcesCited.length > 0 ? (
                            <p>
                              <strong>Surse & prospețime date:</strong>{' '}
                              {msg.sourcesCited
                                .map((s) => `${s.scope}: ${s.source} (${formatDateRo(s.asOf)})`)
                                .join(' | ')}
                            </p>
                          ) : null}

                          {msg.compactContextUsed?.enabled ? (
                            <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              Context local compact: buget {msg.compactContextUsed.charBudget} car. ·{' '}
                              {msg.compactContextUsed.summarizedHistoryCount} mesaje rezumate ·{' '}
                              {msg.compactContextUsed.chunksProcessed} bucăți procesate
                            </p>
                          ) : null}

                          {msg.unknownsSummary ? (
                            <p>
                              <strong>Ce nu știu:</strong> {msg.unknownsSummary.join('; ')}.
                            </p>
                          ) : null}

                          <p className="font-semibold text-slate-700 dark:text-slate-200">
                            Notă educativă: Informare analitică, nu recomandare financiară sau ordin de tranzacționare.
                          </p>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))
              )}

              {sending ? (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Agentul rulează uneltele de verificare și formulează analiza...
                </div>
              ) : null}

              {errorMsg ? (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  <p className="font-semibold">Nu s-a putut obține răspunsul de la modelul AI</p>
                  <p className="mt-1">{errorMsg}</p>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="mt-2 font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Verifică Setări furnizori AI (inclusiv Ollama / GGUF local) →
                  </button>
                </div>
              ) : null}
            </div>

            <form
              onSubmit={handleFormSubmit}
              className="border-t border-slate-200 p-4 dark:border-slate-800"
            >
              <div className="flex items-center gap-2">
                <label htmlFor="ai-chat-input" className="sr-only">
                  Întrebare pentru Agentul InvestMind
                </label>
                <input
                  id="ai-chat-input"
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Întreabă agentul (compară AAPL cu MSFT, XIRR, știri, teză...)"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim()}
                  aria-label="Trimite întrebarea"
                  className="inline-flex items-center justify-center rounded-lg bg-blue-600 p-2.5 text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </form>
          </>
        ) : null}

        {/* TAB 2: TEZE INVESTIȚII */}
        {drawerTab === 'theses' ? (
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Jurnal & verificare teze de investiții
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Notează de ce ai cumpărat o companie și condițiile de invalidare; aplicația compară automat datele inițiale cu prezentul.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setThesisFormOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{thesisFormOpen ? 'Închide formular' : 'Adaugă teză'}</span>
              </button>
            </div>

            {thesisFormOpen ? (
              <form
                onSubmit={handleSaveNewThesis}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="thesis-ticker"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Companie
                    </label>
                    <select
                      id="thesis-ticker"
                      value={thesisTicker}
                      onChange={(e) => setThesisTicker(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      {companiesList.map((c) => (
                        <option key={c.ticker} value={c.ticker}>
                          {c.ticker} — {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="thesis-horizon"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Orizont investițional
                    </label>
                    <input
                      id="thesis-horizon"
                      type="text"
                      value={thesisHorizon}
                      onChange={(e) => setThesisHorizon(e.target.value)}
                      placeholder="ex. 3–5 ani"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="thesis-title"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Titlu teză
                  </label>
                  <input
                    id="thesis-title"
                    type="text"
                    required
                    value={thesisTitle}
                    onChange={(e) => setThesisTitle(e.target.value)}
                    placeholder="ex. Creștere FCF din abonamente și marjă operațională stabilă"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="thesis-reason"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    De ce cumpăr / urmăresc această companie?
                  </label>
                  <textarea
                    id="thesis-reason"
                    rows={2}
                    required
                    value={thesisReason}
                    onChange={(e) => setThesisReason(e.target.value)}
                    placeholder="Avantaj competitiv, avantaje financiare, politică de dividende..."
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="thesis-invalidation"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Ce m-ar face să invalidez teza?
                  </label>
                  <textarea
                    id="thesis-invalidation"
                    rows={2}
                    required
                    value={thesisInvalidation}
                    onChange={(e) => setThesisInvalidation(e.target.value)}
                    placeholder="Scăderea marjei nete, creșterea excesivă a datoriei, tăierea dividendului..."
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setThesisFormOpen(false)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
                  >
                    Anulează
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    Salvează teza & snapshot curent
                  </button>
                </div>
              </form>
            ) : null}

            {theses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Nu ai salvat încă nicio teză de investiție. Adaugă prima teză pentru ca agentul să îi urmărească evoluția în timp.
              </div>
            ) : (
              <div className="space-y-3">
                {theses.map((th) => {
                  const company =
                    snapshot.companiesByTicker?.[th.ticker] ??
                    (snapshot.activeCompany?.ticker === th.ticker ? snapshot.activeCompany : null);
                  const news = newsByTicker[th.ticker.toUpperCase()] ?? [];
                  const liveEval = evaluateThesisAgainstCurrentData(th, company, news);
                  const statusColor =
                    liveEval.status === 'activa'
                      ? 'text-green-600 dark:text-green-400'
                      : liveEval.status === 'necesita_atentie'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400';

                  return (
                    <article
                      key={th.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                              {th.ticker}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-semibold ${statusColor}`}>
                              {liveEval.statusLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-500 dark:text-slate-400">
                              Orizont: {th.targetHorizon}
                            </span>
                          </div>
                          <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {th.title}
                          </h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteThesis(th.id)}
                          aria-label={`Șterge teza ${th.ticker}`}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <p>
                          <strong className="text-slate-800 dark:text-slate-100">Motiv cumpărare:</strong>{' '}
                          {th.buyReason}
                        </p>
                        <p>
                          <strong className="text-slate-800 dark:text-slate-100">Condiție invalidare:</strong>{' '}
                          {th.invalidationCriteria}
                        </p>
                      </div>

                      <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                        <div className="font-semibold text-slate-700 dark:text-slate-200">
                          Ce s-a schimbat față de {formatDateRo(th.baselineSnapshot.capturedAt)}:
                        </div>
                        <ul className="mt-1 space-y-0.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                          {liveEval.changes.map((chg, i) => (
                            <li key={i}>• {chg}</li>
                          ))}
                        </ul>
                        <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                          Sursă: {liveEval.source} · Actualizat: {formatDateRo(liveEval.asOf)}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {th.lastCheckedAt
                            ? `Ultima verificare AI: ${formatDateRo(th.lastCheckedAt)}`
                            : 'Neverificată încă cu agentul AI'}
                        </span>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() =>
                            void sendAgentPrompt(
                              `Verifică teza mea pentru ${th.ticker} („${th.title}”): mai este susținută de datele și știrile curente și ce s-a schimbat față de referința inițială?`,
                              {
                                mode: 'thesis',
                                targetTicker: th.ticker,
                                targetThesis: th,
                              },
                            )
                          }
                          className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
                        >
                          Verifică validitatea cu agentul
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {/* TAB 3: CHECKLIST CUMPĂRARE */}
        {drawerTab === 'checklist' ? (
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Listă de verificare înainte de cumpărare
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  8 verificări obiective completate automat din datele companiei, portofoliu și știri.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Selectează compania pentru checklist"
                  value={checklistTicker}
                  onChange={(e) => setChecklistTicker(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
                >
                  {companiesList.map((c) => (
                    <option key={c.ticker} value={c.ticker}>
                      {c.ticker} — {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void refreshChecklist(checklistTicker)}
                  disabled={checklistLoading}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {checklistLoading ? 'Evaluez...' : 'Reevaluează'}
                </button>
              </div>
            </div>

            {checklistResult ? (
              <>
                <div className="grid grid-cols-4 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center text-xs dark:border-slate-800 dark:bg-slate-800/40">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Trecut</div>
                    <div className="font-mono text-base font-bold tabular-nums text-green-600 dark:text-green-400">
                      {checklistResult.passedCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Atenție</div>
                    <div className="font-mono text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
                      {checklistResult.attentionCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Eșuat</div>
                    <div className="font-mono text-base font-bold tabular-nums text-red-600 dark:text-red-400">
                      {checklistResult.failedCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Indisponibil</div>
                    <div className="font-mono text-base font-bold tabular-nums text-slate-500 dark:text-slate-400">
                      {checklistResult.unavailableCount}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {checklistResult.items.map((item) => {
                    const checked = Boolean(
                      checklistConfirmations[checklistResult.ticker.toUpperCase()]?.[item.id],
                    );
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2">
                            {item.status === 'trecut' ? (
                              <CheckCircle2
                                className="mt-0.5 h-4 w-4 shrink-0 text-green-600 dark:text-green-400"
                                aria-hidden="true"
                              />
                            ) : item.status === 'esuat' ? (
                              <XCircle
                                className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
                                aria-hidden="true"
                              />
                            ) : (
                              <AlertTriangle
                                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                                aria-hidden="true"
                              />
                            )}
                            <div>
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {item.label}
                              </div>
                              <div className="mt-0.5 font-mono text-xs tabular-nums text-blue-600 dark:text-blue-400">
                                {item.factValue || UNAVAILABLE_LABEL}
                              </div>
                            </div>
                          </div>
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {item.category}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                          {item.explanation}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          <span>
                            Sursă: {item.source} · {formatDateRo(item.asOf)}
                          </span>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700 dark:text-slate-200">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                onToggleChecklistItem(checklistResult.ticker, item.id)
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                            />
                            <span>Am verificat manual</span>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() =>
                      void sendAgentPrompt(
                        `Interpretează checklist-ul pentru ${checklistResult.ticker}: unde sunt punctele de atenție sau riscurile principale și ce date lipsesc?`,
                        {
                          mode: 'checklist',
                          targetTicker: checklistResult.ticker,
                        },
                      )
                    }
                    className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    Analizează punctele slabe cu agentul
                  </button>
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
