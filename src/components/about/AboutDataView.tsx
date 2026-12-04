/**
 * Pagina „Despre date”:
 * Prezintă transparent sursele de date financiare, frecvența de actualizare,
 * limitele cunoscute ale indicatorilor/simulărilor, arhitectura de securitate
 * și declinarea răspunderii (InvestMind nu oferă consultanță financiară).
 */
import {
  AlertTriangle,
  Database,
  FileCheck2,
  Lock,
  RefreshCw,
  Scale,
  ShieldCheck,
} from 'lucide-react';

interface DataSourceRow {
  name: string;
  scope: string;
  cadence: string;
  limits: string;
}

const DATA_SOURCES: DataSourceRow[] = [
  {
    name: 'Date Simulate (yfinance / FMP)',
    scope: 'Companii demonstrative (SUA, Europa, BVB), bilanțuri anuale, dividende și știri de test.',
    cadence: 'Set local static pentru învățare rapidă',
    limits: 'Prețuri și evenimente fixe orientative pentru exersare; nu reflectă cotațiile din piața live.',
  },
  {
    name: 'Python FastAPI + yfinance',
    scope: 'Cotații, istoric zilnic, date fundamentale, dividende și căutare simboluri globale/BVB.',
    cadence: 'Cache L1/SQLite: 180s cotații · 24h fundamentale',
    limits: 'Datele pot avea întârziere de 15 minute față de bursă; câmpurile lipsă sunt afișate ca „indisponibil”.',
  },
  {
    name: 'FMP / Alpha Vantage / Finnhub',
    scope: 'Furnizori comerciali opționali de profiluri, rapoarte fundamentale și cotații.',
    cadence: 'La cerere prin proxy server-side (cache 10 min)',
    limits: 'Planurile gratuite impun limite stricte (ex. 25 cereri/zi la Alpha Vantage, 60/min la Finnhub).',
  },
  {
    name: 'Cursuri valutare (USD / EUR / RON)',
    scope: 'Conversie la curs istoric la data fiecărei tranzacții și evaluare curentă la curs spot.',
    cadence: 'Serie istorică de referință lunară + curs spot',
    limits: 'Conversia între date intermediare folosește cel mai apropiat curs istoric disponibil (aproximare ±0,2%).',
  },
  {
    name: 'Știri financiare & Asistent AI',
    scope: 'Rezumat obiectiv, etichetare ton (pozitiv/neutru/negativ) și agent analitic cu unelte.',
    cadence: 'Generat la cerere pe datele curente ale companiei',
    limits: 'Modelele AI pot interpreta greșit contextul; verifică întotdeauna linkul sursei și datele oficiale.',
  },
  {
    name: 'Date Macro (FRED, BCE, Eurostat, BNR, INS)',
    scope: 'Inflație (CPI/IPC), dobânzi de politică monetară, ROBOR/EURIBOR, curba 10Y–2Y, PIB, șomaj, PMI, VIX, mărfuri și indicatorul Buffett.',
    cadence: 'Cache server & client 15 minute prin /api/macro/snapshot (fără chei în browser)',
    limits: 'Clasificarea ciclului economic și scenariile „Ce se întâmplă dacă” sunt estimări educaționale bazate pe reguli transparente, NU predicții.',
  },
];

const KNOWN_LIMITATIONS: Array<{ title: string; detail: string }> = [
  {
    title: 'Simulările Monte Carlo, DRIP și ciclul economic nu sunt predicții',
    detail:
      'Proiecțiile pe 5–30 de ani și clasificarea pe 7 reguli a fazei economice (Expansiune / Încetinire / Recesiune / Recuperare) sunt modele educative bazate pe date curente și istorice, nu previziuni garantate ale pieței.',
  },
  {
    title: 'Câmpuri lipsă fără completare artificială',
    detail:
      'Pentru anumite sectoare (de exemplu bănci sau REIT-uri), indicatori precum Datorie/Capital sau Free Cash Flow nu se calculează standard. InvestMind îi marchează explicit ca „indisponibil”.',
  },
  {
    title: 'Estimări fiscale orientative pe dividende',
    detail:
      'Calculele Brut → Net aplică cotele configurate de utilizator (reținere la sursă + impozit în România). Situația fiscală reală depinde de convențiile de evitare a dublei impuneri, declarația unică și CASS.',
  },
  {
    title: 'Acuratețea importurilor CSV/Excel',
    detail:
      'Formatele brokerilor (XTB, Trading212, IBKR, Tradeville, Revolut) se pot modifica în timp. Verifică întotdeauna previzualizarea coloanelor și duplicatele înainte de confirmarea importului.',
  },
];

const SECURITY_PRACTICES: Array<{ title: string; detail: string }> = [
  {
    title: 'Chei API criptate exclusiv pe server',
    detail:
      'Cheile pentru modele AI și surse externe sunt criptate cu AES-256-GCM pe server (sau Fernet în backend-ul Python) și nu sunt stocate niciodată în clar în browser sau în codul sursă.',
  },
  {
    title: 'Nicio cheie în frontend',
    detail:
      'Aplicația din browser nu deține și nu trimite chei secrete către API-uri comerciale; toate apelurile externe trec printr-un proxy server-side dedicat.',
  },
  {
    title: 'Validarea strictă a datelor primite',
    detail:
      'Fiecare simbol bursier, URL extern de știre, endpoint local Ollama/GGUF, import CSV și fișier de backup JSON este validat strict împotriva valorilor invalide și linkurilor nesigure.',
  },
  {
    title: 'Backup complet sub controlul tău',
    detail:
      'Poți exporta oricând portofoliul complet (JSON cu toate modulele, CSV compatibil Excel și raport PDF cu grafice) fără ca fișierele exportate să includă chei API.',
  },
];

export function AboutDataView() {
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Despre date, limite și responsabilitate
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Transparență completă asupra surselor financiare, metodelor de calcul și măsurilor de securitate din InvestMind.
        </p>
      </header>

      {/* Avertisment legal & educativ */}
      <section
        aria-label="Avertisment educativ și lipsa consultanței financiare"
        className="rounded-xl border border-amber-300 bg-amber-50/80 p-5 text-slate-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-50"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400"
            aria-hidden="true"
          />
          <div className="space-y-2">
            <h2 className="text-base font-bold text-amber-950 dark:text-amber-100">
              Avertisment important: InvestMind nu oferă consultanță financiară
            </h2>
            <p className="text-sm leading-relaxed text-amber-950/90 dark:text-amber-100/90">
              Toate informațiile, calculele de randament și risc (CAGR, TWR, XIRR, Sharpe, VaR), scorurile de
              siguranță a dividendelor, analizele din jurnal și răspunsurile Asistentului AI au{' '}
              <strong>caracter strict educativ și informativ</strong>. Aplicația nu reprezintă consultanță
              financiară, de investiții, fiscală sau juridică autorizată și nu emite recomandări de
              cumpărare ori vânzare pentru niciun instrument financiar.
            </p>
            <p className="text-xs text-amber-900/80 dark:text-amber-200/80">
              Orice decizie de investiție îți aparține integral și implică riscul de pierdere a capitalului investit.
              Verifică rapoartele oficiale ale emitenților și consultă un specialist autorizat înainte de a lua decizii financiare.
            </p>
          </div>
        </div>
      </section>

      {/* Surse de date utilizate */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-2">
          <Database className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Surse de date și cadență de actualizare
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-semibold">Sursă</th>
                <th className="px-4 py-2.5 font-semibold">Date furnizate</th>
                <th className="px-4 py-2.5 font-semibold">Actualizare &amp; cache</th>
                <th className="py-2.5 pl-4 font-semibold">Limite specifice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {DATA_SOURCES.map((src) => (
                <tr key={src.name} className="align-top">
                  <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-slate-100">
                    {src.name}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{src.scope}</td>
                  <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                    {src.cadence}
                  </td>
                  <td className="py-3 pl-4 text-slate-600 dark:text-slate-400">{src.limits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Limite cunoscute & Securitate */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2">
            <Scale className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Limitele datelor și ale modelelor de calcul
            </h2>
          </div>
          <div className="space-y-4">
            {KNOWN_LIMITATIONS.map((item) => (
              <div key={item.title} className="border-b border-slate-100 pb-3 last:border-none last:pb-0 dark:border-slate-800/80">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {item.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Securitate, confidențialitate și integritatea datelor
            </h2>
          </div>
          <div className="space-y-4">
            {SECURITY_PRACTICES.map((item) => (
              <div key={item.title} className="border-b border-slate-100 pb-3 last:border-none last:pb-0 dark:border-slate-800/80">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Lock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>{item.title}</span>
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Metodologie rapidă verificare */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex items-start gap-3">
            <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Rulare locală izolată (Docker)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                InvestMind poate fi rulat complet local cu Docker și docker-compose (frontend + Express + Python FastAPI), păstrând seiful criptat și baza de date SQLite în volume locale persistente.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Formule financiare verificate prin teste automate
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Calculele pentru randament total, CAGR, TWR, XIRR, impact valutar istoric, impozitare dividende, simulator DRIP și scorul de siguranță sunt acoperite prin teste unitare cu cazuri verificate manual.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
