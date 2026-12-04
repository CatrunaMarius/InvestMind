/**
 * Navigație laterală (Sidebar) pentru desktop și meniu responsiv pentru mobil.
 * Include cele 4 module principale ale MVP-ului + acces la sursa de date și Asistent AI.
 */
import {
  Bell,
  BookMarked,
  BookOpen,
  BookText,
  Bookmark,
  Building2,
  Cloud,
  Coins,
  Database,
  Globe2,
  LineChart,
  LogIn,
  LogOut,
  PieChart,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppTab } from '../../types/finance';
import type { DataProviderId } from '../../services/dataProvider';
import { DATA_PROVIDER_OPTIONS } from '../../services/dataProvider';
import type { SyncStatus } from '../../contexts/FirebaseContext';

interface SidebarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenAiChat: () => void;
  onOpenAiSettings: () => void;
  dataProviderId: DataProviderId;
  onChangeDataProvider: (id: DataProviderId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  user: User | null;
  authBusy: boolean;
  syncStatus: SyncStatus;
  onSignIn: () => void;
  onSignOut: () => void;
  unreadAlertsCount?: number;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  subtitle: string;
  icon: typeof PieChart;
}> = [
  {
    id: 'portfolio',
    label: 'Portofoliu',
    subtitle: 'Poziții, alocări și tranzacții',
    icon: PieChart,
  },
  {
    id: 'analytics',
    label: 'Analiză portofoliu',
    subtitle: 'Risc, corelații și Monte Carlo',
    icon: LineChart,
  },
  {
    id: 'economy',
    label: 'Economie',
    subtitle: 'Macro, ciclu și expunere',
    icon: Globe2,
  },
  {
    id: 'journal',
    label: 'Jurnal de decizii',
    subtitle: 'Emoții, 3/6/12 luni și tipare',
    icon: BookText,
  },
  {
    id: 'company',
    label: 'Analiză companie',
    subtitle: 'Preț, știri AI și bilanț',
    icon: Building2,
  },
  {
    id: 'screener',
    label: 'Screener',
    subtitle: 'Filtrare după indicatori',
    icon: SlidersHorizontal,
  },
  {
    id: 'watchlist',
    label: 'Watchlist',
    subtitle: 'Prețuri-țintă și notițe',
    icon: Bookmark,
  },
  {
    id: 'dividends',
    label: 'Dividende',
    subtitle: 'Siguranță, calendar și DRIP',
    icon: Coins,
  },
  {
    id: 'alerts',
    label: 'Alerte prețuri',
    subtitle: 'Praguri și notificări live',
    icon: Bell,
  },
  {
    id: 'glossary',
    label: 'Glosar',
    subtitle: 'Indicatori, formule și macro',
    icon: BookMarked,
  },
  {
    id: 'learn',
    label: 'Învață',
    subtitle: 'Lecții și mini-teste',
    icon: BookOpen,
  },
  {
    id: 'about',
    label: 'Despre date',
    subtitle: 'Surse, limite și avertisment',
    icon: ShieldAlert,
  },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  onOpenAiChat,
  onOpenAiSettings,
  dataProviderId,
  onChangeDataProvider,
  mobileOpen,
  onCloseMobile,
  user,
  authBusy,
  syncStatus,
  onSignIn,
  onSignOut,
  unreadAlertsCount = 0,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5 dark:bg-slate-900">
      <div className="space-y-6">
        {/* Brand */}
        <div className="flex items-center justify-between px-2">
          <button
            type="button"
            onClick={() => {
              onSelectTab('portfolio');
              onCloseMobile();
            }}
            className="text-left focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              InvestMind
            </span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Închide meniul"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigare principală */}
        <nav aria-label="Meniu principal" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold leading-tight whitespace-nowrap">
                      {item.label}
                    </span>
                    {item.id === 'alerts' && unreadAlertsCount > 0 ? (
                      <span
                        aria-label={`${unreadAlertsCount} alerte neconfirmate`}
                        className="font-mono text-xs font-bold tabular-nums text-amber-600 dark:text-amber-400"
                      >
                        {unreadAlertsCount}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {item.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Acțiuni Asistent AI */}
        <div className="space-y-1.5 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              onOpenAiChat();
              onCloseMobile();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg bg-blue-600 px-3 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">Asistent AI</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenAiSettings();
              onCloseMobile();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <Settings2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">Setări furnizori AI</span>
          </button>
        </div>
      </div>

      {/* Cont Firebase & Selector strat DataProvider */}
      <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
        {/* Autentificare și sincronizare cloud */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
          {user ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {user.displayName || 'Cont InvestMind'}
                  </p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {user.email}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2 dark:border-slate-700/70">
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                  <Cloud className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>
                    {syncStatus === 'syncing'
                      ? 'Se sincronizează...'
                      : syncStatus === 'error'
                        ? 'Eroare sincronizare'
                        : 'Sincronizat în cloud'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onSignOut}
                  disabled={authBusy}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                >
                  <LogOut className="h-3 w-3" aria-hidden="true" />
                  <span>Ieșire</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                Sincronizare portofoliu
              </p>
              <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                Conectează-te cu Google pentru a salva și sincroniza portofoliul între sesiuni.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                disabled={authBusy}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{authBusy ? 'Se conectează...' : 'Conectare Google'}</span>
              </button>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label
            htmlFor="data-provider-select"
            className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400"
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sursă date financiare</span>
          </label>
          <select
            id="data-provider-select"
            value={dataProviderId}
            onChange={(e) => onChangeDataProvider(e.target.value as DataProviderId)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {DATA_PROVIDER_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
            Informare educativă. Nu reprezintă consultanță financiară.
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 lg:block dark:border-slate-800">
        <div className="sticky top-0 h-screen overflow-y-auto">{navContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Meniu navigare">
          <div className="fixed inset-0 bg-slate-950/50" onClick={onCloseMobile} />
          <div className="relative z-10 w-72 max-w-[85vw] border-r border-slate-200 dark:border-slate-800">
            {navContent}
          </div>
        </div>
      ) : null}
    </>
  );
}
