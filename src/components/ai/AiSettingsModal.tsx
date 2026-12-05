/**
 * Modal pentru configurarea furnizorului AI și a seifului criptat de chei API pe server.
 * Nicio cheie API nu este salvată în browser sau în localStorage — toate cheile externe
 * sunt trimise direct în seiful criptat AES-256-GCM de pe server.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Lock, ShieldCheck, Trash2, X } from 'lucide-react';
import { AI_PROVIDER_DESCRIPTORS } from '../../services/ai/adapters';
import type { AiProviderId, AiSettings } from '../../services/ai/types';
import {
  deleteServerVaultKey,
  fetchServerVaultStatuses,
  saveServerVaultKey,
  type VaultKeyStatus,
  type VaultProviderId,
} from '../../services/security/vaultClient';
import { saveEncryptedApiKey, deleteEncryptedApiKey } from '../../services/storage/fastApiRepo';
import {
  clearLocalSessionToken,
  hasLocalSessionToken,
  verifyAndUnlockLocalSession,
} from '../../services/security/authClient';
import { validateLocalAiEndpointUrl } from '../../utils/urlSanitizer';

interface AiSettingsModalProps {
  open: boolean;
  settings: AiSettings;
  serverGeminiAvailable: boolean;
  pythonBackendActive?: boolean;
  accountEmail?: string | null;
  onClose: () => void;
  onSave: (next: AiSettings) => void;
}

const PROVIDER_ORDER: AiProviderId[] = [
  'gemini_server',
  'gemini_direct',
  'anthropic',
  'openai',
  'grok',
  'local_openai',
];

const MARKET_VAULT_PROVIDERS: Array<{ id: VaultProviderId; label: string }> = [
  { id: 'fmp', label: 'Financial Modeling Prep (FMP)' },
  { id: 'alphavantage', label: 'Alpha Vantage' },
  { id: 'finnhub', label: 'Finnhub' },
];

export function AiSettingsModal({
  open,
  settings,
  serverGeminiAvailable,
  pythonBackendActive = false,
  accountEmail,
  onClose,
  onSave,
}: AiSettingsModalProps) {
  const [draft, setDraft] = useState<AiSettings>(settings);
  const [pendingKeyInput, setPendingKeyInput] = useState('');
  const [localTokenInput, setLocalTokenInput] = useState('');
  const [localSessionUnlocked, setLocalSessionUnlocked] = useState(hasLocalSessionToken());
  const [vaultStatuses, setVaultStatuses] = useState<Partial<Record<VaultProviderId, VaultKeyStatus>>>({});
  const [selectedMarketVault, setSelectedMarketVault] = useState<VaultProviderId>('fmp');
  const [marketKeyInput, setMarketKeyInput] = useState('');
  const [savingVault, setSavingVault] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const refreshVaultStatuses = () => {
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
  };

  useEffect(() => {
    if (!open) return;
    setDraft(settings);
    setPendingKeyInput('');
    setMarketKeyInput('');
    setLocalTokenInput('');
    const unlocked = hasLocalSessionToken();
    setLocalSessionUnlocked(unlocked);
    setStatusMessage(null);
    if (accountEmail || unlocked) {
      refreshVaultStatuses();
    } else {
      setVaultStatuses({});
    }
  }, [open, settings, accountEmail]);

  if (!open) return null;

  const activeDescriptor = AI_PROVIDER_DESCRIPTORS[draft.activeProvider];

  const vaultKeyProvider: VaultProviderId | null =
    draft.activeProvider === 'gemini_direct'
      ? 'gemini'
      : draft.activeProvider === 'anthropic' ||
          draft.activeProvider === 'openai' ||
          draft.activeProvider === 'grok'
        ? draft.activeProvider
        : null;

  const currentVaultStatus = vaultKeyProvider ? vaultStatuses[vaultKeyProvider] : undefined;
  const currentMarketStatus = vaultStatuses[selectedMarketVault];

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);

    let nextDraft = { ...draft };
    if (draft.activeProvider === 'local_openai') {
      const urlCheck = validateLocalAiEndpointUrl(draft.localBaseUrl);
      if (!urlCheck.ok) {
        setStatusMessage({ type: 'err', text: urlCheck.error });
        return;
      }
      nextDraft = { ...nextDraft, localBaseUrl: urlCheck.url };
    }

    if (vaultKeyProvider && pendingKeyInput.trim().length > 0) {
      setSavingVault(true);
      try {
        const cleanKey = pendingKeyInput.trim();
        const saved = await saveServerVaultKey(vaultKeyProvider, cleanKey);
        setVaultStatuses((prev) => ({ ...prev, [vaultKeyProvider]: saved }));
        setPendingKeyInput('');
        if (pythonBackendActive) {
          void saveEncryptedApiKey(vaultKeyProvider, cleanKey, '/api/py').catch(() => {});
        }
      } catch (err) {
        setSavingVault(false);
        setStatusMessage({
          type: 'err',
          text: err instanceof Error ? err.message : 'Nu s-a putut cripta cheia API.',
        });
        return;
      }
      setSavingVault(false);
    }

    onSave(nextDraft);
    onClose();
  };

  const handleDeleteAiKey = async () => {
    if (!vaultKeyProvider) return;
    setSavingVault(true);
    try {
      await deleteServerVaultKey(vaultKeyProvider);
      if (pythonBackendActive) {
        void deleteEncryptedApiKey(vaultKeyProvider, '/api/py').catch(() => {});
      }
      setVaultStatuses((prev) => ({
        ...prev,
        [vaultKeyProvider]: {
          provider: vaultKeyProvider,
          configured: false,
          maskedPreview: null,
          updatedAt: null,
        },
      }));
      setPendingKeyInput('');
      setStatusMessage({ type: 'ok', text: 'Cheia a fost ștearsă din seiful criptat al serverului.' });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Nu s-a putut șterge cheia.',
      });
    } finally {
      setSavingVault(false);
    }
  };

  const handleSaveMarketKey = async () => {
    const trimmed = marketKeyInput.trim();
    if (!trimmed) return;
    setSavingVault(true);
    setStatusMessage(null);
    try {
      const saved = await saveServerVaultKey(selectedMarketVault, trimmed);
      setVaultStatuses((prev) => ({ ...prev, [selectedMarketVault]: saved }));
      setMarketKeyInput('');
      if (pythonBackendActive) {
        void saveEncryptedApiKey(selectedMarketVault, trimmed, '/api/py').catch(() => {});
      }
      setStatusMessage({
        type: 'ok',
        text: `Cheia pentru ${selectedMarketVault.toUpperCase()} a fost criptată pe server (${saved.maskedPreview}).`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Eroare la criptarea cheii.',
      });
    } finally {
      setSavingVault(false);
    }
  };

  const handleDeleteMarketKey = async () => {
    setSavingVault(true);
    setStatusMessage(null);
    try {
      await deleteServerVaultKey(selectedMarketVault);
      if (pythonBackendActive) {
        void deleteEncryptedApiKey(selectedMarketVault, '/api/py').catch(() => {});
      }
      setVaultStatuses((prev) => ({
        ...prev,
        [selectedMarketVault]: {
          provider: selectedMarketVault,
          configured: false,
          maskedPreview: null,
          updatedAt: null,
        },
      }));
      setStatusMessage({
        type: 'ok',
        text: `Cheia pentru ${selectedMarketVault.toUpperCase()} a fost ștearsă din seif.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Nu s-a putut șterge cheia.',
      });
    } finally {
      setSavingVault(false);
    }
  };

  const handleUnlockLocalSession = async () => {
    const trimmed = localTokenInput.trim();
    if (!trimmed) return;
    setSavingVault(true);
    setStatusMessage(null);
    try {
      await verifyAndUnlockLocalSession(trimmed);
      setLocalSessionUnlocked(true);
      setLocalTokenInput('');
      refreshVaultStatuses();
      setStatusMessage({
        type: 'ok',
        text: 'Sesiunea locală a fost autentificată (token păstrat exclusiv în memoria curentă).',
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Token local invalid.',
      });
    } finally {
      setSavingVault(false);
    }
  };

  const handleLockLocalSession = () => {
    clearLocalSessionToken();
    setLocalSessionUnlocked(false);
    setVaultStatuses({});
    setStatusMessage({
      type: 'ok',
      text: 'Tokenul local a fost șters din memoria browserului.',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-settings-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 id="ai-settings-title" className="text-base font-semibold">
              Setări furnizori AI &amp; Seif criptat chei API
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cheile sunt criptate AES-256-GCM exclusiv pe server și nu rămân niciodată în browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide setările AI"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
            {statusMessage ? (
              <div
                role="status"
                className={`rounded-lg border px-3 py-2 text-xs ${
                  statusMessage.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
                }`}
              >
                {statusMessage.text}
              </div>
            ) : null}

            {/* Secțiune autentificare API (Mod cont Firebase sau Token local din data/) */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Autentificare API server (/api/ai, seif, FastAPI)
                </span>
                <span className="font-mono text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {accountEmail
                    ? `Cont Google (${accountEmail})`
                    : localSessionUnlocked
                      ? 'Mod local deblocat'
                      : 'Necesită autentificare'}
                </span>
              </div>
              {accountEmail ? (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Cererile către server sunt autentificate automat cu tokenul Firebase ID al contului tău.
                </p>
              ) : (
                <div className="mt-2 space-y-2">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    În mod local fără cont Google, introdu tokenul generat la pornire în{' '}
                    <code className="font-mono">data/.investmind-local.token</code> (nu se salvează în localStorage).
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      autoComplete="off"
                      aria-label="Token local de acces server"
                      value={localTokenInput}
                      onChange={(e) => setLocalTokenInput(e.target.value)}
                      placeholder={
                        localSessionUnlocked
                          ? 'Sesiune locală activă în memorie'
                          : 'Lipește tokenul Bearer local...'
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={savingVault || !localTokenInput.trim()}
                      onClick={() => void handleUnlockLocalSession()}
                      className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
                    >
                      Deblochează
                    </button>
                    {localSessionUnlocked ? (
                      <button
                        type="button"
                        onClick={handleLockLocalSession}
                        className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Blochează
                      </button>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          <div>
            <label htmlFor="ai-provider-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Furnizor activ
            </label>
            <select
              id="ai-provider-select"
              value={draft.activeProvider}
              onChange={(e) => {
                setPendingKeyInput('');
                setDraft((prev) => ({
                  ...prev,
                  activeProvider: e.target.value as AiProviderId,
                }));
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {PROVIDER_ORDER.map((id) => (
                <option key={id} value={id}>
                  {AI_PROVIDER_DESCRIPTORS[id].label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {activeDescriptor.subtitle}
            </p>
            {draft.activeProvider === 'gemini_server' ? (
              <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                Stare server: {serverGeminiAvailable ? 'Cheie server disponibilă.' : 'Cheia GEMINI_API_KEY nu este setată pe server — poți selecta modul cu cheie criptată sau configura secretul în AI Studio.'}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="ai-model-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Model
            </label>
            <input
              id="ai-model-input"
              type="text"
              value={draft.models[draft.activeProvider] ?? activeDescriptor.defaultModel}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  models: {
                    ...prev.models,
                    [draft.activeProvider]: e.target.value,
                  },
                }))
              }
              placeholder={activeDescriptor.defaultModel}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {activeDescriptor.requiresBaseUrl ? (
            <div>
              <label htmlFor="ai-local-url" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                URL endpoint compatibil OpenAI (Ollama / LM Studio / llama.cpp)
              </label>
              <input
                id="ai-local-url"
                type="url"
                value={draft.localBaseUrl}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, localBaseUrl: e.target.value }))
                }
                placeholder="http://localhost:11434/v1"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Exemple uzuale: Ollama <code className="font-mono">http://localhost:11434/v1</code>, LM Studio <code className="font-mono">http://localhost:1234/v1</code>.
              </p>
            </div>
          ) : null}

          {vaultKeyProvider ? (
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="ai-api-key" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Cheie API pentru {activeDescriptor.label}
                </label>
                {currentVaultStatus?.configured ? (
                  <button
                    type="button"
                    disabled={savingVault}
                    onClick={() => void handleDeleteAiKey()}
                    className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Șterge din seif</span>
                  </button>
                ) : null}
              </div>
              <input
                id="ai-api-key"
                type="password"
                autoComplete="off"
                value={pendingKeyInput}
                onChange={(e) => setPendingKeyInput(e.target.value)}
                placeholder={
                  currentVaultStatus?.configured
                    ? `Cheie criptată activă (${currentVaultStatus.maskedPreview}) — introdu alta pentru înlocuire`
                    : 'Introdu cheia API pentru criptare pe server...'
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <Lock className="h-3 w-3 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span>
                  {currentVaultStatus?.configured
                    ? `Criptată pe server (AES-256-GCM): ${currentVaultStatus.maskedPreview}`
                    : 'La salvare, cheia este criptată AES-256-GCM pe server și ștearsă imediat din memoria browserului.'}
                </span>
              </p>
            </div>
          ) : null}

          {/* Seif chei API pentru sursele externe de date bursiere */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Chei criptate pentru surse externe de piață
              </p>
              {currentMarketStatus?.configured ? (
                <span className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  {currentMarketStatus.maskedPreview}
                </span>
              ) : null}
            </div>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-12">
              <select
                aria-label="Furnizor date bursiere"
                value={selectedMarketVault}
                onChange={(e) => {
                  setSelectedMarketVault(e.target.value as VaultProviderId);
                  setMarketKeyInput('');
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:col-span-5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {MARKET_VAULT_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <input
                type="password"
                autoComplete="off"
                aria-label="Cheie API sursă externă"
                value={marketKeyInput}
                onChange={(e) => setMarketKeyInput(e.target.value)}
                placeholder={
                  currentMarketStatus?.configured
                    ? 'Cheie nouă pentru înlocuire...'
                    : 'Cheie API...'
                }
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 sm:col-span-4 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center gap-1 sm:col-span-3">
                <button
                  type="button"
                  disabled={savingVault || !marketKeyInput.trim()}
                  onClick={() => void handleSaveMarketKey()}
                  className="w-full rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
                >
                  Criptează
                </button>
                {currentMarketStatus?.configured ? (
                  <button
                    type="button"
                    disabled={savingVault}
                    onClick={() => void handleDeleteMarketKey()}
                    aria-label="Șterge cheia sursei de piață"
                    className="rounded-lg border border-slate-200 p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {/* Gestionare fereastră de context mică pentru modele locale GGUF / Ollama */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex items-start justify-between gap-3">
              <div>
                <label
                  htmlFor="ai-compact-mode"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  Mod context compact (modele locale GGUF / Ollama)
                </label>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Rezumă automat istoricul vechi și împarte în bucăți datele mari ale uneltelor pentru ferestre mici (2k–4k tokeni).
                </p>
              </div>
              <input
                id="ai-compact-mode"
                type="checkbox"
                checked={draft.activeProvider === 'local_openai' ? true : Boolean(draft.localCompactMode)}
                disabled={draft.activeProvider === 'local_openai'}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    localCompactMode: e.target.checked,
                  }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <label
                htmlFor="ai-context-budget"
                className="text-[11px] font-medium text-slate-700 dark:text-slate-300"
              >
                Buget maxim context per apel (caractere):
              </label>
              <select
                id="ai-context-budget"
                value={draft.localMaxContextChars ?? 3200}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    localMaxContextChars: Number(e.target.value),
                  }))
                }
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value={2000}>2.000 (~500 tok · GGUF 2K)</option>
                <option value={3200}>3.200 (~850 tok · Ollama 4K)</option>
                <option value={6000}>6.000 (~1.600 tok · Ollama 8K)</option>
                <option value={12000}>12.000 (~3.100 tok · Cloud)</option>
              </select>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>
              Nicio cheie API nu este stocată în browser (localStorage) sau expusă în apeluri front-end. Toate cererile externe trec prin proxy-ul securizat de pe server.
            </span>
          </div>

          </div>

          <div className="flex shrink-0 justify-end gap-3 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Anulează
            </button>
            <button
              type="submit"
              disabled={savingVault}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {savingVault ? 'Se salvează...' : 'Salvează setările'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
