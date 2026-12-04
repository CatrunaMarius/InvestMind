/**
 * Bară de selecție și gestionare pentru portofolii multiple + „Vedere combinată (Toate portofoliile)”.
 * Folosită în Portofoliu, Analiză și Tracker Dividende.
 */
import { useState, type FormEvent } from 'react';
import { FolderPlus, Layers, Pencil, Trash2 } from 'lucide-react';
import type { PortfolioAccount } from '../../types/finance';

interface PortfolioSwitcherBarProps {
  portfolios: PortfolioAccount[];
  activePortfolioId: string;
  onSelectPortfolio: (portfolioId: string) => void;
  onCreatePortfolio?: (name: string, description?: string) => void;
  onRenamePortfolio?: (id: string, name: string) => void;
  onDeletePortfolio?: (id: string) => void;
}

export function PortfolioSwitcherBar({
  portfolios,
  activePortfolioId,
  onSelectPortfolio,
  onCreatePortfolio,
  onRenamePortfolio,
  onDeletePortfolio,
}: PortfolioSwitcherBarProps) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const activeAccount = portfolios.find((p) => p.id === activePortfolioId) ?? null;

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim();
    if (!cleaned || !onCreatePortfolio) return;
    onCreatePortfolio(cleaned, newDesc.trim() || undefined);
    setNewName('');
    setNewDesc('');
    setCreating(false);
  };

  const handleRenameSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = renameText.trim();
    if (!cleaned || !renamingId || !onRenamePortfolio) return;
    onRenamePortfolio(renamingId, cleaned);
    setRenamingId(null);
    setRenameText('');
  };

  return (
    <section
      aria-label="Selector portofolii"
      className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSelectPortfolio('ALL')}
            aria-pressed={activePortfolioId === 'ALL'}
            className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
              activePortfolioId === 'ALL'
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Vedere combinată (Toate portofoliile)</span>
          </button>

          {portfolios.map((pf) => {
            const active = activePortfolioId === pf.id;
            return (
              <button
                key={pf.id}
                type="button"
                onClick={() => onSelectPortfolio(pf.id)}
                aria-pressed={active}
                title={pf.description || pf.name}
                className={`min-h-10 shrink-0 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {pf.name}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeAccount && onRenamePortfolio ? (
            <button
              type="button"
              onClick={() => {
                setRenamingId(activeAccount.id);
                setRenameText(activeAccount.name);
                setCreating(false);
              }}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Redenumește</span>
            </button>
          ) : null}

          {activeAccount && onDeletePortfolio && portfolios.length > 1 ? (
            <button
              type="button"
              onClick={() => onDeletePortfolio(activeAccount.id)}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium whitespace-nowrap text-red-700 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Șterge portofoliul</span>
            </button>
          ) : null}

          {onCreatePortfolio ? (
            <button
              type="button"
              onClick={() => {
                setCreating((v) => !v);
                setRenamingId(null);
              }}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FolderPlus className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>+ Portofoliu nou</span>
            </button>
          ) : null}
        </div>
      </div>

      {activeAccount?.description && !renamingId && !creating ? (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Portofoliu activ: <strong className="text-slate-800 dark:text-slate-200">{activeAccount.name}</strong> — {activeAccount.description}
        </p>
      ) : null}

      {creating && onCreatePortfolio ? (
        <form
          onSubmit={handleCreateSubmit}
          className="mt-3 flex flex-col gap-2 border-t border-slate-200 pt-3 sm:flex-row sm:items-end dark:border-slate-800"
        >
          <div className="flex-1">
            <label htmlFor="new-portfolio-name" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Nume portofoliu nou
            </label>
            <input
              id="new-portfolio-name"
              type="text"
              required
              maxLength={40}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="ex. ETF-uri Europa"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="flex-1">
            <label htmlFor="new-portfolio-desc" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Descriere (opțional)
            </label>
            <input
              id="new-portfolio-desc"
              type="text"
              maxLength={120}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="ex. Acumulare pe termen lung"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="min-h-10 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Creează
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="min-h-10 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Anulează
            </button>
          </div>
        </form>
      ) : null}

      {renamingId && onRenamePortfolio ? (
        <form
          onSubmit={handleRenameSubmit}
          className="mt-3 flex flex-col gap-2 border-t border-slate-200 pt-3 sm:flex-row sm:items-end dark:border-slate-800"
        >
          <div className="flex-1">
            <label htmlFor="rename-portfolio-name" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Nume nou pentru portofoliu
            </label>
            <input
              id="rename-portfolio-name"
              type="text"
              required
              maxLength={40}
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="min-h-10 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Salvează
            </button>
            <button
              type="button"
              onClick={() => setRenamingId(null)}
              className="min-h-10 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Anulează
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
