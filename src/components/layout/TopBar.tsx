/**
 * Antet contextual (TopBar) pe un singur rând, cu navigare mobilă, selecție monedă,
 * comutator temă Luminos/Întunecat, stare cont și buton rapid pentru Asistentul AI.
 */
import type { User } from 'firebase/auth';
import { Bell, LogIn, LogOut, Menu, Moon, Sparkles, Sun } from 'lucide-react';
import type { AppTab, CurrencyCode } from '../../types/finance';

interface TopBarProps {
  activeTab: AppTab;
  activeTicker: string;
  displayCurrency: CurrencyCode;
  onChangeCurrency: (c: CurrencyCode) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  onOpenAiChat: () => void;
  onOpenAlerts?: () => void;
  unreadAlertsCount?: number;
  user: User | null;
  authBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const TAB_TITLES: Record<AppTab, string> = {
  portfolio: 'Portofoliu',
  analytics: 'Analiză portofoliu',
  economy: 'Economie & Macro',
  journal: 'Jurnal de decizii',
  company: 'Companie',
  screener: 'Screener',
  watchlist: 'Watchlist',
  dividends: 'Dividende',
  alerts: 'Alerte și notificări',
  glossary: 'Glosar indicatori',
  learn: 'Învață',
  about: 'Despre date',
};

export function TopBar({
  activeTab,
  activeTicker,
  displayCurrency,
  onChangeCurrency,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  onOpenAiChat,
  onOpenAlerts,
  unreadAlertsCount = 0,
  user,
  authBusy,
  onSignIn,
  onSignOut,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Deschide meniul"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
            {TAB_TITLES[activeTab]}
          </span>
          {(activeTab === 'company' || activeTab === 'dividends') && activeTicker ? (
            <>
              <span className="text-slate-400" aria-hidden="true">/</span>
              <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                {activeTicker}
              </span>
            </>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <label htmlFor="display-currency-select" className="sr-only">
          Monedă de afișare portofoliu
        </label>
        <select
          id="display-currency-select"
          value={displayCurrency}
          onChange={(e) => onChangeCurrency(e.target.value as CurrencyCode)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none sm:px-2.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="USD">USD ($)</option>
          <option value="EUR">EUR (€)</option>
          <option value="RON">RON</option>
        </select>

        {user ? (
          <button
            type="button"
            onClick={onSignOut}
            disabled={authBusy}
            aria-label={`Deconectare ${user.email ?? 'cont'}`}
            title={`Conectat: ${user.email ?? user.displayName ?? 'Cont Google'}`}
            className="hidden items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 sm:inline-flex dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span className="max-w-[110px] truncate">{user.displayName || user.email}</span>
            <LogOut className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={authBusy}
            aria-label="Conectare Google"
            className="hidden items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 sm:inline-flex dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <LogIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{authBusy ? 'Conectare...' : 'Conectare'}</span>
          </button>
        )}

        {onOpenAlerts ? (
          <button
            type="button"
            onClick={onOpenAlerts}
            aria-label={
              unreadAlertsCount > 0
                ? `Alerte prețuri (${unreadAlertsCount} declanșate)`
                : 'Alerte prețuri'
            }
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
              unreadAlertsCount > 0
                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950/80'
                : 'border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            }`}
          >
            <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
            {unreadAlertsCount > 0 ? (
              <span className="font-mono font-bold tabular-nums">{unreadAlertsCount}</span>
            ) : null}
          </button>
        ) : null}

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Comută la tema luminoasă' : 'Comută la tema întunecată'}
          className="rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenAiChat}
          aria-label="Asistent AI"
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600 sm:px-3"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Asistent AI</span>
          <span className="sm:hidden">AI</span>
        </button>
      </div>
    </header>
  );
}
