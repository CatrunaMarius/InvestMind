/**
 * InvestMind — Aplicație principală (Etapa 1: MVP)
 * Orchestrează starea portofoliului, selecția sursei de date (DataProvider),
 * navigarea între cele 4 module (Portofoliu, Companie, Dividende, Învață) și Asistentul AI.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, BellRing, CheckCircle2, X } from 'lucide-react';
import { MOCK_COMPANIES } from './data/mockCompanies';
import { formatFirestoreErrorRo, useFirebaseAuth } from './contexts/FirebaseContext';
import {
  createCloudAlert,
  createCloudTransaction,
  deleteCloudAlert,
  deleteCloudDecisionJournal,
  deleteCloudTransaction,
  deleteCloudWatchlistItem,
  ensureUserProfileAndMigrateLocal,
  subscribeUserAlerts,
  subscribeUserDecisionJournals,
  subscribeUserProfile,
  subscribeUserTransactions,
  subscribeUserWatchlist,
  updateCloudAlert,
  updateCloudCompletedLessons,
  updateCloudCurrency,
  updateCloudTransaction,
  upsertCloudDecisionJournal,
  upsertCloudWatchlistItem,
} from './services/storage/firestorePortfolioRepo';
import {
  createDataProvider,
  DATA_PROVIDER_OPTIONS,
  DataProviderError,
  type DataProviderConfig,
  type DataProviderId,
} from './services/dataProvider';
import {
  createBackendAlert,
  createBackendTransaction,
  deleteBackendAlert,
  deleteBackendTransaction,
  fetchBackendAlerts,
  fetchBackendPortfolio,
  updateBackendAlert,
  updateBackendTransaction,
} from './services/storage/fastApiRepo';
import {
  loadActivePortfolioId,
  loadAiSettings,
  loadChecklistConfirmations,
  loadCompletedLessons,
  loadConcentrationThresholds,
  loadDecisionJournal,
  loadDisplayCurrency,
  loadDividendCommissionPercent,
  loadDividendTaxConfig,
  loadInvestmentTheses,
  loadPortfolios,
  loadPriceAlerts,
  loadRebalanceTargets,
  loadTheme,
  loadTransactions,
  loadWatchlist,
  saveActivePortfolioId,
  saveAiSettings,
  saveChecklistConfirmations,
  saveCompletedLessons,
  saveConcentrationThresholds,
  saveDecisionJournal,
  saveDisplayCurrency,
  saveDividendCommissionPercent,
  saveDividendTaxConfig,
  saveInvestmentTheses,
  savePortfolios,
  savePriceAlerts,
  saveRebalanceTargets,
  saveTheme,
  saveTransactions,
  saveWatchlist,
} from './services/storage/localStorageRepo';
import {
  fetchServerVaultStatuses,
  type VaultKeyStatus,
  type VaultProviderId,
} from './services/security/vaultClient';
import { createMacroProvider } from './services/macroProvider';
import type { AiSettings } from './services/ai/types';
import type {
  AppTab,
  CompanyProfile,
  ConcentrationThresholds,
  CurrencyCode,
  DecisionJournalEntry,
  DividendTaxConfig,
  InvestmentThesis,
  MacroDataProviderId,
  MacroSnapshot,
  PortfolioAccount,
  PriceAlert,
  Transaction,
  WatchlistItem,
} from './types/finance';
import {
  serializeFullBackupJson,
  type InvestMindBackupData,
} from './utils/backupExport';
import {
  evaluatePriceAlerts,
  formatAlertConditionTargetRo,
} from './utils/priceAlerts';
import {
  calculatePortfolioSummary,
  filterTransactionsByPortfolio,
} from './utils/portfolioCalc';
import { buildReadCompanyPrompt } from './utils/explanationEngine';
import { buildExportFilename, triggerBlobDownload } from './utils/portfolioExport';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { ExplanationModal } from './components/common/ExplanationModal';
import { PortfolioView } from './components/portfolio/PortfolioView';
import { TransactionModal } from './components/portfolio/TransactionModal';
import { AnalyticsView } from './components/analytics/AnalyticsView';
import { EconomyView } from './components/economy/EconomyView';
import { DecisionJournalView } from './components/journal/DecisionJournalView';
import { CompanyView } from './components/company/CompanyView';
import { ScreenerView } from './components/screener/ScreenerView';
import { WatchlistView } from './components/watchlist/WatchlistView';
import { DividendsView } from './components/dividends/DividendsView';
import { AlertsView } from './components/alerts/AlertsView';
import { GlossaryView } from './components/glossary/GlossaryView';
import { LearnView } from './components/learn/LearnView';
import { AboutDataView } from './components/about/AboutDataView';
import { AiAssistantDrawer, type PendingAiRequest } from './components/ai/AiAssistantDrawer';
import { AiSettingsModal } from './components/ai/AiSettingsModal';

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [activeTab, setActiveTab] = useState<AppTab>('portfolio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [transactions, setTransactions] = useState<Transaction[]>(() => loadTransactions());
  const [portfolios, setPortfolios] = useState<PortfolioAccount[]>(() => loadPortfolios());
  const [activePortfolioId, setActivePortfolioId] = useState<string>(() => loadActivePortfolioId());
  const [dividendCommissionPercent, setDividendCommissionPercent] = useState<number>(() =>
    loadDividendCommissionPercent(),
  );
  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode>(() => loadDisplayCurrency());

  const [dataProviderConfig, setDataProviderConfig] = useState<DataProviderConfig>({
    providerId: 'mock',
    backendUrl: '/api/py',
  });
  const [companiesByTicker, setCompaniesByTicker] = useState<Record<string, CompanyProfile>>(MOCK_COMPANIES);
  const [activeTicker, setActiveTicker] = useState<string>('AAPL');
  const [activeCompany, setActiveCompany] = useState<CompanyProfile | null>(MOCK_COMPANIES.AAPL);
  const [companyLoading, setCompanyLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [dataMeta, setDataMeta] = useState<{ source: string; lastUpdated: string; fromCache: boolean }>({
    source: MOCK_COMPANIES.AAPL.source,
    lastUpdated: MOCK_COMPANIES.AAPL.lastUpdated,
    fromCache: false,
  });

  const {
    user,
    authReady,
    authBusy,
    authError,
    syncStatus,
    syncError,
    setSyncState,
    signInWithGoogle,
    signOutAccount,
    clearErrors,
  } = useFirebaseAuth();

  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>(() => loadPriceAlerts());
  const [preselectedAlertTicker, setPreselectedAlertTicker] = useState<string | null>(null);
  const [alertBannerHidden, setAlertBannerHidden] = useState(false);

  const [concentrationThresholds, setConcentrationThresholds] = useState<ConcentrationThresholds>(
    () => loadConcentrationThresholds(),
  );
  const [rebalanceTargets, setRebalanceTargets] = useState<Record<string, number>>(() =>
    loadRebalanceTargets(),
  );

  const [completedLessons, setCompletedLessons] = useState<string[]>(() => loadCompletedLessons());
  const [investmentTheses, setInvestmentTheses] = useState<InvestmentThesis[]>(() =>
    loadInvestmentTheses(),
  );
  const [checklistConfirmations, setChecklistConfirmations] = useState<
    Record<string, Record<string, boolean>>
  >(() => loadChecklistConfirmations());
  const [decisionJournals, setDecisionJournals] = useState<Record<string, DecisionJournalEntry>>(
    () => loadDecisionJournal(),
  );
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(() => loadWatchlist());
  const [quickJournalTxModalOpen, setQuickJournalTxModalOpen] = useState(false);
  const [dividendTaxConfig, setDividendTaxConfig] = useState<DividendTaxConfig>(() =>
    loadDividendTaxConfig(),
  );
  const [vaultStatuses, setVaultStatuses] = useState<
    Partial<Record<VaultProviderId, VaultKeyStatus>>
  >({});
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => loadAiSettings());
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [pendingAiRequest, setPendingAiRequest] = useState<PendingAiRequest | null>(null);
  const [explanationRequest, setExplanationRequest] = useState<{
    termId: string;
    valueText?: string;
  } | null>(null);
  const [serverGeminiAvailable, setServerGeminiAvailable] = useState(false);

  const [macroProviderId, setMacroProviderId] = useState<MacroDataProviderId>('reference');
  const [macroSnapshot, setMacroSnapshot] = useState<MacroSnapshot | null>(null);
  const [macroLoading, setMacroLoading] = useState(false);
  const [macroError, setMacroError] = useState<string | null>(null);

  const localSnapshotRef = useRef({
    transactions,
    alerts: priceAlerts,
    decisionJournals,
    watchlist,
    displayCurrency,
    completedLessonIds: completedLessons,
  });
  localSnapshotRef.current = {
    transactions,
    alerts: priceAlerts,
    decisionJournals,
    watchlist,
    displayCurrency,
    completedLessonIds: completedLessons,
  };

  // Sincronizează profilul, tranzacțiile, alertele, jurnalul și watchlist-ul în timp real cu Firestore atunci când utilizatorul este conectat
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setTransactions(loadTransactions());
      setPriceAlerts(loadPriceAlerts());
      setDecisionJournals(loadDecisionJournal());
      setWatchlist(loadWatchlist());
      setDisplayCurrency(loadDisplayCurrency());
      setCompletedLessons(loadCompletedLessons());
      setSyncState('local');
      return;
    }

    let cancelled = false;
    let unsubProfile: (() => void) | undefined;
    let unsubTx: (() => void) | undefined;
    let unsubAlerts: (() => void) | undefined;
    let unsubJournals: (() => void) | undefined;
    let unsubWatchlist: (() => void) | undefined;

    setSyncState('syncing');

    ensureUserProfileAndMigrateLocal(user, localSnapshotRef.current)
      .then(() => {
        if (cancelled) return;
        unsubProfile = subscribeUserProfile(
          user.uid,
          (profile) => {
            if (cancelled) return;
            setDisplayCurrency(profile.displayCurrency);
            setCompletedLessons(profile.completedLessonIds);
            setSyncState('synced');
          },
          (err) => {
            if (cancelled) return;
            setSyncState('error', formatFirestoreErrorRo(err));
          },
        );
        unsubTx = subscribeUserTransactions(
          user.uid,
          (cloudTxs) => {
            if (cancelled) return;
            setTransactions(cloudTxs);
            setSyncState('synced');
          },
          (err) => {
            if (cancelled) return;
            setSyncState('error', formatFirestoreErrorRo(err));
          },
        );
        unsubAlerts = subscribeUserAlerts(
          user.uid,
          (cloudAlerts) => {
            if (cancelled) return;
            setPriceAlerts(cloudAlerts);
            setSyncState('synced');
          },
          (err) => {
            if (cancelled) return;
            setSyncState('error', formatFirestoreErrorRo(err));
          },
        );
        unsubJournals = subscribeUserDecisionJournals(
          user.uid,
          (cloudJournals) => {
            if (cancelled) return;
            setDecisionJournals(cloudJournals);
            setSyncState('synced');
          },
          (err) => {
            if (cancelled) return;
            setSyncState('error', formatFirestoreErrorRo(err));
          },
        );
        unsubWatchlist = subscribeUserWatchlist(
          user.uid,
          (cloudWatchlist) => {
            if (cancelled) return;
            setWatchlist(cloudWatchlist);
            setSyncState('synced');
          },
          (err) => {
            if (cancelled) return;
            setSyncState('error', formatFirestoreErrorRo(err));
          },
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setSyncState('error', formatFirestoreErrorRo(err));
        }
      });

    return () => {
      cancelled = true;
      unsubProfile?.();
      unsubTx?.();
      unsubAlerts?.();
      unsubJournals?.();
      unsubWatchlist?.();
    };
  }, [authReady, user, setSyncState]);

  // Sincronizează portofoliul cu SQLite (FastAPI /portfolio) când sursa Python FastAPI este activă fără cont cloud
  useEffect(() => {
    if (!authReady || user || dataProviderConfig.providerId !== 'yfinance_fastapi') {
      return;
    }
    const baseUrl = dataProviderConfig.backendUrl || '/api/py';
    let cancelled = false;

    Promise.all([fetchBackendPortfolio(baseUrl), fetchBackendAlerts(baseUrl)])
      .then(async ([rows, alertRows]) => {
        if (cancelled) return;
        if (rows.length === 0 && localSnapshotRef.current.transactions.length > 0) {
          const seeded = await Promise.all(
            localSnapshotRef.current.transactions.map((tx) =>
              createBackendTransaction(baseUrl, tx),
            ),
          );
          if (!cancelled) {
            setTransactions(seeded);
          }
        } else {
          setTransactions(rows);
        }

        if (alertRows.length === 0 && localSnapshotRef.current.alerts.length > 0) {
          const seededAlerts = await Promise.all(
            localSnapshotRef.current.alerts.map((al) => createBackendAlert(baseUrl, al)),
          );
          if (!cancelled) {
            setPriceAlerts(seededAlerts);
          }
        } else {
          setPriceAlerts(alertRows);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDataError(
            err instanceof Error
              ? err.message
              : 'Nu s-a putut sincroniza portofoliul cu backend-ul Python FastAPI.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, dataProviderConfig.providerId, dataProviderConfig.backendUrl]);

  // Sincronizează clasa .dark pe <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveTheme(theme);
  }, [theme]);

  const refreshVaultStatuses = useCallback(() => {
    fetchServerVaultStatuses()
      .then((list) => {
        const next: Partial<Record<VaultProviderId, VaultKeyStatus>> = {};
        for (const item of list) {
          next[item.provider] = item;
        }
        setVaultStatuses(next);
      })
      .catch(() => {
        // noop
      });
  }, []);

  // Verifică disponibilitatea cheii server-side Gemini și starea seifului criptat
  useEffect(() => {
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { serverGeminiAvailable?: boolean } | null) => {
        if (data && typeof data.serverGeminiAvailable === 'boolean') {
          setServerGeminiAvailable(data.serverGeminiAvailable);
        }
      })
      .catch(() => {
        setServerGeminiAvailable(false);
      });
    if (user) {
      refreshVaultStatuses();
    } else {
      setVaultStatuses({});
    }
  }, [refreshVaultStatuses, user]);

  const provider = useMemo(
    () => createDataProvider(dataProviderConfig),
    [dataProviderConfig],
  );

  // Încarcă compania selectată prin DataProvider-ul activ
  const loadCompany = useCallback(
    async (ticker: string) => {
      setCompanyLoading(true);
      setDataError(null);
      try {
        const res = await provider.getCompanyProfile(ticker);
        setActiveCompany(res.data);
        setCompaniesByTicker((prev) => ({ ...prev, [res.data.ticker]: res.data }));
        setDataMeta({
          source: res.source,
          lastUpdated: res.lastUpdated,
          fromCache: res.fromCache,
        });
      } catch (err) {
        const msg =
          err instanceof DataProviderError || err instanceof Error
            ? err.message
            : 'Eroare neașteptată la încărcarea datelor companiei.';
        setDataError(msg);
      } finally {
        setCompanyLoading(false);
      }
    },
    [provider],
  );

  useEffect(() => {
    void loadCompany(activeTicker);
  }, [activeTicker, loadCompany]);

  const loadMacroSnapshot = useCallback(
    async (targetProviderId: MacroDataProviderId, forceRefresh = false) => {
      setMacroLoading(true);
      setMacroError(null);
      try {
        const macroProvider = createMacroProvider(targetProviderId);
        const snap = await macroProvider.fetchMacroSnapshot(forceRefresh);
        setMacroSnapshot(snap);
      } catch (err) {
        setMacroError(
          err instanceof Error
            ? err.message
            : 'Nu s-au putut încărca datele macroeconomice.',
        );
      } finally {
        setMacroLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadMacroSnapshot(macroProviderId, false);
  }, [macroProviderId, loadMacroSnapshot]);

  const companiesList = useMemo(
    () => Object.values(companiesByTicker),
    [companiesByTicker],
  );

  const scopedTransactions = useMemo(
    () => filterTransactionsByPortfolio(transactions, activePortfolioId),
    [transactions, activePortfolioId],
  );

  const portfolioSummary = useMemo(
    () => calculatePortfolioSummary(scopedTransactions, companiesByTicker, displayCurrency),
    [scopedTransactions, companiesByTicker, displayCurrency],
  );

  const evaluatedAlerts = useMemo(
    () =>
      evaluatePriceAlerts(priceAlerts, companiesByTicker, {
        portfolioSummary,
        rebalanceTargets,
      }),
    [priceAlerts, companiesByTicker, portfolioSummary, rebalanceTargets],
  );

  const unreadAlerts = useMemo(
    () => evaluatedAlerts.filter((item) => item.isUnreadNotification),
    [evaluatedAlerts],
  );

  const watchlistTickers = useMemo(
    () => new Set(watchlist.map((w) => w.ticker.toUpperCase())),
    [watchlist],
  );

  const handleSelectPortfolio = (portfolioId: string) => {
    setActivePortfolioId(portfolioId);
    saveActivePortfolioId(portfolioId);
  };

  const handleCreatePortfolio = (name: string, description?: string) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const newAccount: PortfolioAccount = {
      id: `pf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      description,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    const next = [...portfolios, newAccount];
    setPortfolios(next);
    savePortfolios(next);
    setActivePortfolioId(newAccount.id);
    saveActivePortfolioId(newAccount.id);
  };

  const handleRenamePortfolio = (id: string, name: string) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const next = portfolios.map((p) => (p.id === id ? { ...p, name: cleanName } : p));
    setPortfolios(next);
    savePortfolios(next);
  };

  const handleDeletePortfolio = (id: string) => {
    if (portfolios.length <= 1) return;
    const remaining = portfolios.filter((p) => p.id !== id);
    const fallbackId = remaining[0].id;
    const reassignedTx = transactions.map((tx) =>
      (tx.portfolioId || 'pf-dividende') === id ? { ...tx, portfolioId: fallbackId } : tx,
    );
    setPortfolios(remaining);
    savePortfolios(remaining);
    setTransactions(reassignedTx);
    saveTransactions(reassignedTx);
    if (activePortfolioId === id) {
      setActivePortfolioId('ALL');
      saveActivePortfolioId('ALL');
    }
  };

  const handleChangeDividendCommissionPercent = (pct: number) => {
    const clamped = Math.max(0, Math.min(15, Number.isFinite(pct) ? pct : 0));
    setDividendCommissionPercent(clamped);
    saveDividendCommissionPercent(clamped);
  };

  const handleSaveDecisionJournal = (entry: DecisionJournalEntry) => {
    const next = { ...decisionJournals, [entry.transactionId]: entry };
    setDecisionJournals(next);
    if (user) {
      setSyncState('syncing');
      void upsertCloudDecisionJournal(user.uid, entry)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else {
      saveDecisionJournal(next);
    }
  };

  const handleAddTransaction = (tx: Transaction, journal?: DecisionJournalEntry | null) => {
    const stampedTx: Transaction = {
      ...tx,
      portfolioId:
        tx.portfolioId ??
        (activePortfolioId !== 'ALL' ? activePortfolioId : portfolios[0]?.id ?? 'pf-dividende'),
    };
    const next = [...transactions, stampedTx];
    setTransactions(next);
    if (journal) {
      handleSaveDecisionJournal(journal);
    }
    if (user) {
      setSyncState('syncing');
      void createCloudTransaction(user.uid, stampedTx)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else if (dataProviderConfig.providerId === 'yfinance_fastapi') {
      saveTransactions(next);
      void createBackendTransaction(dataProviderConfig.backendUrl || '/api/py', stampedTx).catch(
        (err) => {
          setDataError(
            err instanceof Error
              ? err.message
              : 'Eroare la salvarea tranzacției în backend-ul FastAPI.',
          );
        },
      );
    } else {
      saveTransactions(next);
    }
  };

  const handleUpdateTransaction = (tx: Transaction, journal?: DecisionJournalEntry | null) => {
    const next = transactions.map((item) => (item.id === tx.id ? tx : item));
    setTransactions(next);
    if (journal) {
      handleSaveDecisionJournal(journal);
    }
    if (user) {
      setSyncState('syncing');
      void updateCloudTransaction(user.uid, tx)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else if (dataProviderConfig.providerId === 'yfinance_fastapi') {
      saveTransactions(next);
      void updateBackendTransaction(dataProviderConfig.backendUrl || '/api/py', tx).catch(
        (err) => {
          setDataError(
            err instanceof Error
              ? err.message
              : 'Eroare la actualizarea tranzacției în backend-ul FastAPI.',
          );
        },
      );
    } else {
      saveTransactions(next);
    }
  };

  const handleDeleteTransaction = (id: string) => {
    const next = transactions.filter((item) => item.id !== id);
    setTransactions(next);
    if (decisionJournals[id]) {
      const nextJournals = { ...decisionJournals };
      delete nextJournals[id];
      setDecisionJournals(nextJournals);
      if (user) {
        void deleteCloudDecisionJournal(user.uid, id).catch(() => {});
      } else {
        saveDecisionJournal(nextJournals);
      }
    }
    if (user) {
      setSyncState('syncing');
      void deleteCloudTransaction(user.uid, id)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else if (dataProviderConfig.providerId === 'yfinance_fastapi') {
      saveTransactions(next);
      void deleteBackendTransaction(dataProviderConfig.backendUrl || '/api/py', id).catch(
        (err) => {
          setDataError(
            err instanceof Error
              ? err.message
              : 'Eroare la ștergerea tranzacției din backend-ul FastAPI.',
          );
        },
      );
    } else {
      saveTransactions(next);
    }
  };

  const handleBatchImportTransactions = (imported: Transaction[]) => {
    if (imported.length === 0) return;
    const next = [...transactions, ...imported];
    setTransactions(next);
    if (user) {
      setSyncState('syncing');
      void Promise.all(imported.map((tx) => createCloudTransaction(user.uid, tx)))
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else if (dataProviderConfig.providerId === 'yfinance_fastapi') {
      saveTransactions(next);
      void Promise.all(
        imported.map((tx) =>
          createBackendTransaction(dataProviderConfig.backendUrl || '/api/py', tx),
        ),
      ).catch((err) => {
        setDataError(
          err instanceof Error
            ? err.message
            : 'Eroare la importul tranzacțiilor în backend-ul FastAPI.',
        );
      });
    } else {
      saveTransactions(next);
    }
  };

  const handleUpsertWatchlistItem = (item: WatchlistItem) => {
    const cleanTicker = item.ticker.trim().toUpperCase();
    const normalized: WatchlistItem = { ...item, ticker: cleanTicker };
    const existingIdx = watchlist.findIndex(
      (w) => w.id === normalized.id || w.ticker.toUpperCase() === cleanTicker,
    );
    const next =
      existingIdx >= 0
        ? watchlist.map((w, idx) => (idx === existingIdx ? normalized : w))
        : [normalized, ...watchlist];
    setWatchlist(next);
    if (user) {
      setSyncState('syncing');
      void upsertCloudWatchlistItem(user.uid, normalized)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else {
      saveWatchlist(next);
    }
  };

  const handleDeleteWatchlistItem = (id: string) => {
    const next = watchlist.filter((w) => w.id !== id);
    setWatchlist(next);
    if (user) {
      setSyncState('syncing');
      void deleteCloudWatchlistItem(user.uid, id)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else {
      saveWatchlist(next);
    }
  };

  const handleToggleWatchlist = (company: CompanyProfile) => {
    const cleanTicker = company.ticker.toUpperCase();
    const existing = watchlist.find((w) => w.ticker.toUpperCase() === cleanTicker);
    if (existing) {
      handleDeleteWatchlistItem(existing.id);
    } else {
      const now = new Date().toISOString();
      handleUpsertWatchlistItem({
        id: `watch-${cleanTicker.replace(/[^A-Z0-9_-]/g, '_')}`,
        ticker: cleanTicker,
        targetPrice: Number((company.currentPrice * 0.92).toFixed(2)),
        targetCurrency: company.currency,
        notes: '',
        createdAt: now,
        updatedAt: now,
      });
    }
  };

  const handleChangeCurrency = (currency: CurrencyCode) => {
    setDisplayCurrency(currency);
    if (user) {
      setSyncState('syncing');
      void updateCloudCurrency(user.uid, currency)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else {
      saveDisplayCurrency(currency);
    }
  };

  const handleInspectCompany = (ticker: string) => {
    setActiveTicker(ticker);
    setActiveTab('company');
  };

  const handleMarkLessonCompleted = (lessonId: string) => {
    if (completedLessons.includes(lessonId)) return;
    const next = [...completedLessons, lessonId];
    setCompletedLessons(next);
    if (user) {
      setSyncState('syncing');
      void updateCloudCompletedLessons(user.uid, next)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else {
      saveCompletedLessons(next);
    }
  };

  const handleExplainSimpler = (lessonTitle: string, lessonSummary: string) => {
    setPendingAiRequest({
      prompt: `Explică-mi mai simplu, cu o analogie din viața de zi cu zi și un exemplu cu sume mici, lecția: „${lessonTitle}” (${lessonSummary}).`,
      mode: 'chat',
    });
    setAiDrawerOpen(true);
  };

  const handleAskAiAboutCompany = (ticker: string) => {
    setPendingAiRequest({
      prompt: `Explică-mi pe înțelesul meu compania ${ticker} pe baza indicatorilor fundamentali și a dividendelor afișate, incluzând punctele forte și principalele riscuri.`,
      mode: 'chat',
      ticker,
    });
    setAiDrawerOpen(true);
  };

  const handleReadCompany = (ticker: string) => {
    const targetCompany =
      companiesByTicker[ticker] ??
      companiesByTicker[ticker.toUpperCase()] ??
      activeCompany;
    const prompt = targetCompany
      ? buildReadCompanyPrompt(targetCompany)
      : `Citește-mi complet compania ${ticker} și interpretează toți indicatorii împreună (puncte forte, puncte slabe, ce să verific mai departe), fără recomandare de cumpărare sau vânzare.`;
    setPendingAiRequest({
      prompt,
      mode: 'read_company',
      ticker,
    });
    setAiDrawerOpen(true);
  };

  const handleOpenExplanation = (termId: string, valueText?: string) => {
    setExplanationRequest({ termId, valueText });
  };

  const handleDevilsAdvocateCompany = (ticker: string) => {
    setPendingAiRequest({
      prompt: `Fii avocatul diavolului pentru ${ticker}: prezintă cele mai solide argumente împotriva investiției în această companie, bazate pe datele reale și știrile disponibile.`,
      mode: 'devils_advocate',
      ticker,
    });
    setAiDrawerOpen(true);
  };

  const handleAskAiAboutMacro = () => {
    setPendingAiRequest({
      prompt:
        'Analizează regimul macroeconomic curent (faza ciclului, inflația, dobânzile, curba randamentelor și riscul de recesiune) și explică cum este expus portofoliul meu pe sectoare, dobânzi, inflație și curs valutar, fără predicții sau ordine de cumpărare/vânzare.',
      mode: 'chat',
    });
    setAiDrawerOpen(true);
  };

  const handleAddThesis = (thesis: InvestmentThesis) => {
    const next = [thesis, ...investmentTheses];
    setInvestmentTheses(next);
    saveInvestmentTheses(next);
  };

  const handleUpdateThesis = (thesis: InvestmentThesis) => {
    const next = investmentTheses.map((item) => (item.id === thesis.id ? thesis : item));
    setInvestmentTheses(next);
    saveInvestmentTheses(next);
  };

  const handleDeleteThesis = (id: string) => {
    const next = investmentTheses.filter((item) => item.id !== id);
    setInvestmentTheses(next);
    saveInvestmentTheses(next);
  };

  const handleToggleChecklistItem = (ticker: string, itemId: string) => {
    const key = ticker.toUpperCase();
    const currentForTicker = checklistConfirmations[key] ?? {};
    const next = {
      ...checklistConfirmations,
      [key]: {
        ...currentForTicker,
        [itemId]: !currentForTicker[itemId],
      },
    };
    setChecklistConfirmations(next);
    saveChecklistConfirmations(next);
  };

  const handleAddPriceAlert = (alert: PriceAlert) => {
    const next = [alert, ...priceAlerts];
    setPriceAlerts(next);
    setAlertBannerHidden(false);
    if (user) {
      setSyncState('syncing');
      void createCloudAlert(user.uid, alert)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else if (dataProviderConfig.providerId === 'yfinance_fastapi') {
      savePriceAlerts(next);
      void createBackendAlert(dataProviderConfig.backendUrl || '/api/py', alert).catch((err) => {
        setDataError(
          err instanceof Error ? err.message : 'Eroare la salvarea alertei în backend-ul FastAPI.',
        );
      });
    } else {
      savePriceAlerts(next);
    }
  };

  const handleUpdatePriceAlert = (alert: PriceAlert) => {
    const next = priceAlerts.map((item) => (item.id === alert.id ? alert : item));
    setPriceAlerts(next);
    if (user) {
      setSyncState('syncing');
      void updateCloudAlert(user.uid, alert)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else if (dataProviderConfig.providerId === 'yfinance_fastapi') {
      savePriceAlerts(next);
      void updateBackendAlert(dataProviderConfig.backendUrl || '/api/py', alert).catch((err) => {
        setDataError(
          err instanceof Error ? err.message : 'Eroare la actualizarea alertei în backend-ul FastAPI.',
        );
      });
    } else {
      savePriceAlerts(next);
    }
  };

  const handleDeletePriceAlert = (id: string) => {
    const next = priceAlerts.filter((item) => item.id !== id);
    setPriceAlerts(next);
    if (user) {
      setSyncState('syncing');
      void deleteCloudAlert(user.uid, id)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    } else if (dataProviderConfig.providerId === 'yfinance_fastapi') {
      savePriceAlerts(next);
      void deleteBackendAlert(dataProviderConfig.backendUrl || '/api/py', id).catch((err) => {
        setDataError(
          err instanceof Error ? err.message : 'Eroare la ștergerea alertei din backend-ul FastAPI.',
        );
      });
    } else {
      savePriceAlerts(next);
    }
  };

  const handleAcknowledgePriceAlert = (id: string) => {
    const existing = priceAlerts.find((a) => a.id === id);
    if (!existing) return;
    handleUpdatePriceAlert({ ...existing, acknowledgedAt: new Date().toISOString() });
  };

  const handleCreateAlertForTicker = (ticker: string) => {
    setPreselectedAlertTicker(ticker);
    setActiveTab('alerts');
  };

  const handleChangeConcentrationThresholds = (next: ConcentrationThresholds) => {
    setConcentrationThresholds(next);
    saveConcentrationThresholds(next);
  };

  const handleChangeRebalanceTargets = (next: Record<string, number>) => {
    setRebalanceTargets(next);
    saveRebalanceTargets(next);
  };

  const handleChangeDividendTaxConfig = (next: DividendTaxConfig) => {
    setDividendTaxConfig(next);
    saveDividendTaxConfig(next);
  };

  const handleExportFullBackup = (): string => {
    const json = serializeFullBackupJson({
      transactions,
      portfolios,
      displayCurrency,
      priceAlerts,
      decisionJournals,
      watchlist,
      investmentTheses,
      checklistConfirmations,
      concentrationThresholds,
      rebalanceTargets,
      dividendTaxConfig,
      completedLessons,
    });
    const filename = buildExportFilename('investmind-backup', 'json');
    triggerBlobDownload(json, filename, 'application/json;charset=utf-8');
    return filename;
  };

  const handleImportFullBackup = (backup: InvestMindBackupData) => {
    const prevTransactions = transactions;
    const prevAlerts = priceAlerts;
    const prevJournals = decisionJournals;
    const prevWatchlist = watchlist;

    setTransactions(backup.transactions);
    if (backup.portfolios && backup.portfolios.length > 0) {
      setPortfolios(backup.portfolios);
      savePortfolios(backup.portfolios);
    }
    setDisplayCurrency(backup.displayCurrency);
    setPriceAlerts(backup.priceAlerts);
    setDecisionJournals(backup.decisionJournals);
    setWatchlist(backup.watchlist);
    setInvestmentTheses(backup.investmentTheses);
    setChecklistConfirmations(backup.checklistConfirmations);
    setConcentrationThresholds(backup.concentrationThresholds);
    setRebalanceTargets(backup.rebalanceTargets);
    setDividendTaxConfig(backup.dividendTaxConfig);
    setCompletedLessons(backup.completedLessons);

    saveTransactions(backup.transactions);
    saveDisplayCurrency(backup.displayCurrency);
    savePriceAlerts(backup.priceAlerts);
    saveDecisionJournal(backup.decisionJournals);
    saveWatchlist(backup.watchlist);
    saveInvestmentTheses(backup.investmentTheses);
    saveChecklistConfirmations(backup.checklistConfirmations);
    saveConcentrationThresholds(backup.concentrationThresholds);
    saveRebalanceTargets(backup.rebalanceTargets);
    saveDividendTaxConfig(backup.dividendTaxConfig);
    saveCompletedLessons(backup.completedLessons);

    if (user) {
      setSyncState('syncing');
      const nextTxIds = new Set(backup.transactions.map((t) => t.id));
      const nextAlertIds = new Set(backup.priceAlerts.map((a) => a.id));
      const nextJournalIds = new Set(Object.keys(backup.decisionJournals));
      const nextWatchIds = new Set(backup.watchlist.map((w) => w.id));

      const tasks: Promise<unknown>[] = [
        updateCloudCurrency(user.uid, backup.displayCurrency),
        updateCloudCompletedLessons(user.uid, backup.completedLessons),
        ...prevTransactions
          .filter((t) => !nextTxIds.has(t.id))
          .map((t) => deleteCloudTransaction(user.uid, t.id)),
        ...backup.transactions.map((t) => createCloudTransaction(user.uid, t)),
        ...prevAlerts
          .filter((a) => !nextAlertIds.has(a.id))
          .map((a) => deleteCloudAlert(user.uid, a.id)),
        ...backup.priceAlerts.map((a) => createCloudAlert(user.uid, a)),
        ...Object.keys(prevJournals)
          .filter((id) => !nextJournalIds.has(id))
          .map((id) => deleteCloudDecisionJournal(user.uid, id)),
        ...Object.values(backup.decisionJournals).map((j) =>
          upsertCloudDecisionJournal(user.uid, j),
        ),
        ...prevWatchlist
          .filter((w) => !nextWatchIds.has(w.id))
          .map((w) => deleteCloudWatchlistItem(user.uid, w.id)),
        ...backup.watchlist.map((w) => upsertCloudWatchlistItem(user.uid, w)),
      ];

      void Promise.all(tasks)
        .then(() => setSyncState('synced'))
        .catch((err) => setSyncState('error', formatFirestoreErrorRo(err)));
    }
  };

  const activeProviderMeta = DATA_PROVIDER_OPTIONS.find(
    (p) => p.id === dataProviderConfig.providerId,
  );
  const activeMarketVaultStatus =
    activeProviderMeta?.requiresApiKey &&
    (dataProviderConfig.providerId === 'fmp' ||
      dataProviderConfig.providerId === 'alphavantage' ||
      dataProviderConfig.providerId === 'finnhub')
      ? vaultStatuses[dataProviderConfig.providerId]
      : undefined;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenAiChat={() => setAiDrawerOpen(true)}
        onOpenAiSettings={() => setAiSettingsOpen(true)}
        dataProviderId={dataProviderConfig.providerId}
        onChangeDataProvider={(providerId: DataProviderId) => {
          setDataError(null);
          setDataProviderConfig((prev) => ({ ...prev, providerId }));
        }}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        user={user}
        authBusy={authBusy}
        syncStatus={syncStatus}
        onSignIn={() => void signInWithGoogle()}
        onSignOut={() => void signOutAccount()}
        unreadAlertsCount={unreadAlerts.length}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeTab={activeTab}
          activeTicker={activeTicker}
          displayCurrency={displayCurrency}
          onChangeCurrency={handleChangeCurrency}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenAiChat={() => setAiDrawerOpen(true)}
          onOpenAlerts={() => setActiveTab('alerts')}
          unreadAlertsCount={unreadAlerts.length}
          user={user}
          authBusy={authBusy}
          onSignIn={() => void signInWithGoogle()}
          onSignOut={() => void signOutAccount()}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {(authError || syncError) ? (
            <div
              role="alert"
              className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{authError || syncError}</span>
              </div>
              <button
                type="button"
                onClick={clearErrors}
                aria-label="Închide mesajul de eroare"
                className="rounded p-1 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          {/* Notificări live directe în interfață pentru alertele de preț declanșate */}
          {unreadAlerts.length > 0 && activeTab !== 'alerts' && !alertBannerHidden ? (
            <div
              role="status"
              aria-label="Notificare alerte de preț declanșate"
              className="mb-6 flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 sm:flex-row sm:items-center dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100"
            >
              <div className="flex items-start gap-2.5">
                <BellRing
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    {unreadAlerts.length === 1
                      ? `Alertă declanșată: ${unreadAlerts[0].alert.ticker}`
                      : `${unreadAlerts.length} alerte declanșate`}
                  </div>
                  <p className="font-mono tabular-nums text-amber-900/85 dark:text-amber-200/85">
                    {unreadAlerts
                      .slice(0, 2)
                      .map((u) => {
                        const detail = u.triggerSummaryRo || formatAlertConditionTargetRo(u.alert);
                        return `${u.alert.ticker} (${detail})`;
                      })
                      .join(' · ')}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {unreadAlerts.length === 1 ? (
                  <button
                    type="button"
                    onClick={() => handleAcknowledgePriceAlert(unreadAlerts[0].alert.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-700 px-2.5 py-1.5 font-medium whitespace-nowrap text-white hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Confirmă</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setActiveTab('alerts')}
                  className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 font-medium whitespace-nowrap text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
                >
                  Vezi alertele
                </button>
                <button
                  type="button"
                  onClick={() => setAlertBannerHidden(true)}
                  aria-label="Ascunde temporar notificarea"
                  className="rounded p-1 text-amber-800 hover:bg-black/5 dark:text-amber-300 dark:hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : null}
          {/* Configurare rapidă pentru surse externe de date (FastAPI / FMP / Alpha Vantage / Finnhub) */}
          {dataProviderConfig.providerId !== 'mock' && activeProviderMeta ? (
            <div className="mb-6 flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Sursă externă selectată: {activeProviderMeta.label}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeProviderMeta.description}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeProviderMeta.requiresBackendUrl ? (
                  <input
                    type="text"
                    aria-label="URL backend FastAPI"
                    value={dataProviderConfig.backendUrl ?? ''}
                    onChange={(e) =>
                      setDataProviderConfig((prev) => ({
                        ...prev,
                        backendUrl: e.target.value,
                      }))
                    }
                    placeholder="/api/py sau http://localhost:8000"
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                ) : null}
                {activeProviderMeta.requiresApiKey ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                      {activeMarketVaultStatus?.configured
                        ? `Cheie criptată pe server: ${activeMarketVaultStatus.maskedPreview ?? 'activă'}`
                        : 'Cheie server neconfigurată'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAiSettingsOpen(true)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Configurează cheia în seiful criptat
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={() => void loadCompany(activeTicker)}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Reîncarcă
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDataError(null);
                    setDataProviderConfig((prev) => ({ ...prev, providerId: 'mock' }));
                  }}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Revino la Date Simulate
                </button>
              </div>
            </div>
          ) : null}

          {activeTab === 'portfolio' ? (
            <PortfolioView
              summary={portfolioSummary}
              transactions={scopedTransactions}
              companies={companiesList}
              portfolios={portfolios}
              activePortfolioId={activePortfolioId}
              onSelectPortfolio={handleSelectPortfolio}
              onCreatePortfolio={handleCreatePortfolio}
              onRenamePortfolio={handleRenamePortfolio}
              onDeletePortfolio={handleDeletePortfolio}
              dataSource={dataMeta.source}
              lastUpdated={dataMeta.lastUpdated}
              fromCache={dataMeta.fromCache}
              accountEmail={user?.email}
              decisionJournals={decisionJournals}
              onAddTransaction={handleAddTransaction}
              onImportTransactions={handleBatchImportTransactions}
              onExportFullBackup={handleExportFullBackup}
              onImportFullBackup={handleImportFullBackup}
              onUpdateTransaction={handleUpdateTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onInspectCompany={handleInspectCompany}
              onExplain={handleOpenExplanation}
            />
          ) : null}

          {activeTab === 'analytics' ? (
            <AnalyticsView
              summary={portfolioSummary}
              transactions={scopedTransactions}
              companiesByTicker={companiesByTicker}
              portfolios={portfolios}
              activePortfolioId={activePortfolioId}
              onSelectPortfolio={handleSelectPortfolio}
              onCreatePortfolio={handleCreatePortfolio}
              onRenamePortfolio={handleRenamePortfolio}
              onDeletePortfolio={handleDeletePortfolio}
              thresholds={concentrationThresholds}
              onChangeThresholds={handleChangeConcentrationThresholds}
              targetWeights={rebalanceTargets}
              onChangeTargetWeights={handleChangeRebalanceTargets}
              onInspectCompany={handleInspectCompany}
              onExplain={handleOpenExplanation}
            />
          ) : null}

          {activeTab === 'economy' ? (
            <EconomyView
              macroSnapshot={macroSnapshot}
              providerId={macroProviderId}
              loading={macroLoading}
              error={macroError}
              portfolio={portfolioSummary}
              companiesByTicker={companiesByTicker}
              onChangeProvider={(nextId) => setMacroProviderId(nextId)}
              onRefresh={() => void loadMacroSnapshot(macroProviderId, true)}
              onExplain={handleOpenExplanation}
              onAskAiAboutMacro={handleAskAiAboutMacro}
            />
          ) : null}

          {activeTab === 'journal' ? (
            <DecisionJournalView
              transactions={transactions}
              entriesByTxId={decisionJournals}
              companiesByTicker={companiesByTicker}
              onSaveEntry={handleSaveDecisionJournal}
              onInspectCompany={handleInspectCompany}
              onOpenNewTransactionModal={() => setQuickJournalTxModalOpen(true)}
            />
          ) : null}

          {activeTab === 'company' ? (
            <CompanyView
              company={activeCompany}
              companies={companiesList}
              loading={companyLoading}
              error={dataError}
              isInWatchlist={
                activeCompany ? watchlistTickers.has(activeCompany.ticker.toUpperCase()) : false
              }
              onToggleWatchlist={handleToggleWatchlist}
              onSelectTicker={setActiveTicker}
              onSearchCompanies={(q) => provider.searchCompanies(q).then((r) => r.data)}
              onOpenDividends={() => setActiveTab('dividends')}
              onCreatePriceAlert={handleCreateAlertForTicker}
              onReadCompany={handleReadCompany}
              onAskAiAboutCompany={handleAskAiAboutCompany}
              onDevilsAdvocateCompany={handleDevilsAdvocateCompany}
              onExplain={handleOpenExplanation}
            />
          ) : null}

          {activeTab === 'screener' ? (
            <ScreenerView
              companies={companiesList}
              watchlistTickers={watchlistTickers}
              onToggleWatchlist={handleToggleWatchlist}
              onInspectCompany={handleInspectCompany}
              onOpenWatchlist={() => setActiveTab('watchlist')}
              onOpenAlerts={() => setActiveTab('alerts')}
              onExplain={handleOpenExplanation}
            />
          ) : null}

          {activeTab === 'watchlist' ? (
            <WatchlistView
              items={watchlist}
              companies={companiesList}
              companiesByTicker={companiesByTicker}
              onUpsertItem={handleUpsertWatchlistItem}
              onDeleteItem={handleDeleteWatchlistItem}
              onInspectCompany={handleInspectCompany}
              onCreateAlertForTicker={handleCreateAlertForTicker}
            />
          ) : null}

          {activeTab === 'dividends' ? (
            <DividendsView
              company={activeCompany}
              companies={companiesList}
              companiesByTicker={companiesByTicker}
              portfolio={portfolioSummary}
              transactions={scopedTransactions}
              portfolios={portfolios}
              activePortfolioId={activePortfolioId}
              onSelectPortfolio={handleSelectPortfolio}
              onCreatePortfolio={handleCreatePortfolio}
              onRenamePortfolio={handleRenamePortfolio}
              onDeletePortfolio={handleDeletePortfolio}
              dividendCommissionPercent={dividendCommissionPercent}
              onChangeDividendCommissionPercent={handleChangeDividendCommissionPercent}
              watchlistTickers={watchlistTickers}
              thresholds={concentrationThresholds}
              onQuickAddTransaction={(tx) => handleAddTransaction(tx)}
              onSelectTicker={setActiveTicker}
              taxConfig={dividendTaxConfig}
              onChangeTaxConfig={handleChangeDividendTaxConfig}
              onExplain={handleOpenExplanation}
            />
          ) : null}

          {activeTab === 'alerts' ? (
            <AlertsView
              evaluatedAlerts={evaluatedAlerts}
              companies={companiesList}
              preselectedTicker={preselectedAlertTicker}
              onClearPreselectedTicker={() => setPreselectedAlertTicker(null)}
              onAddAlert={handleAddPriceAlert}
              onUpdateAlert={handleUpdatePriceAlert}
              onDeleteAlert={handleDeletePriceAlert}
              onAcknowledgeAlert={handleAcknowledgePriceAlert}
              onInspectCompany={handleInspectCompany}
            />
          ) : null}

          {activeTab === 'glossary' ? (
            <GlossaryView onExplain={(termId) => handleOpenExplanation(termId)} />
          ) : null}

          {activeTab === 'learn' ? (
            <LearnView
              completedLessonIds={completedLessons}
              onMarkLessonCompleted={handleMarkLessonCompleted}
              onExplainSimplerWithAi={handleExplainSimpler}
            />
          ) : null}

          {activeTab === 'about' ? <AboutDataView /> : null}
        </main>
      </div>

      <AiAssistantDrawer
        open={aiDrawerOpen}
        snapshot={{
          portfolio: portfolioSummary,
          activeCompany,
          companiesByTicker,
          transactions: scopedTransactions,
          theses: investmentTheses,
          thresholds: concentrationThresholds,
          priceAlerts: evaluatedAlerts,
          provider,
          macroSnapshot: macroSnapshot ?? undefined,
        }}
        settings={aiSettings}
        pendingRequest={pendingAiRequest}
        onClearPendingRequest={() => setPendingAiRequest(null)}
        onClose={() => setAiDrawerOpen(false)}
        onOpenSettings={() => setAiSettingsOpen(true)}
        theses={investmentTheses}
        onAddThesis={handleAddThesis}
        onUpdateThesis={handleUpdateThesis}
        onDeleteThesis={handleDeleteThesis}
        checklistConfirmations={checklistConfirmations}
        onToggleChecklistItem={handleToggleChecklistItem}
      />

      <AiSettingsModal
        open={aiSettingsOpen}
        settings={aiSettings}
        serverGeminiAvailable={serverGeminiAvailable}
        pythonBackendActive={dataProviderConfig.providerId === 'yfinance_fastapi'}
        accountEmail={user?.email ?? null}
        onClose={() => {
          setAiSettingsOpen(false);
          refreshVaultStatuses();
        }}
        onSave={(next) => {
          setAiSettings(next);
          saveAiSettings(next);
        }}
      />

      <TransactionModal
        open={quickJournalTxModalOpen}
        editingTransaction={null}
        companies={companiesList}
        portfolios={portfolios}
        defaultPortfolioId={activePortfolioId}
        onClose={() => setQuickJournalTxModalOpen(false)}
        onSave={(tx, journal) => {
          handleAddTransaction(tx, journal);
        }}
      />

      <ExplanationModal
        termId={explanationRequest?.termId ?? null}
        currentValueText={explanationRequest?.valueText}
        portfolioSummary={portfolioSummary}
        activeCompany={activeCompany}
        companiesByTicker={companiesByTicker}
        onSelectTerm={(nextId) => setExplanationRequest({ termId: nextId })}
        onClose={() => setExplanationRequest(null)}
        onRequestAiExplanation={(detail, resolved) => {
          setExplanationRequest(null);
          setPendingAiRequest({
            prompt:
              detail === 'simpler' ? resolved.simplerAiPrompt : resolved.detailedAiPrompt,
            mode: 'explain_metric',
            ticker: resolved.activeCompany?.ticker,
            explanationTermId: resolved.definition.id,
            explanationDetail: detail,
          });
          setAiDrawerOpen(true);
        }}
      />
    </div>
  );
}
