/**
 * Panou AI pentru analiza aprofundată a companiei:
 * 1. Rezumat AI al ultimului raport / conferință de rezultate (transcript): puncte-cheie, riscuri, ton al conducerii.
 * 2. Analiză duală „Bull vs. Bear” generată de AI cu argumente pro și contra, fapte vs. opinii.
 */
import { useEffect, useState } from 'react';
import { ExternalLink, Mic, Scale, Sparkles } from 'lucide-react';
import {
  generateCompanyBullBearReport,
  generateCompanyTranscriptSummary,
} from '../../services/ai/companyDeepDiveService';
import type {
  CompanyAiBullBearReport,
  CompanyAiTranscriptSummary,
  CompanyProfile,
  CompanySeekingAlphaSupplement,
  FactorGradesAssessment,
} from '../../types/finance';
import { formatDateRo } from '../../utils/formatters';
import { sanitizeExternalHttpUrl } from '../../utils/urlSanitizer';
import { ExplanationTrigger } from '../common/ExplanationTrigger';
import { SourceAttribution } from '../common/SourceAttribution';

interface CompanyAiInsightsProps {
  company: CompanyProfile;
  supplement?: CompanySeekingAlphaSupplement | null;
  factorGrades: FactorGradesAssessment;
  onExplain?: (termId: string, valueText?: string) => void;
}

export function CompanyAiInsights({
  company,
  supplement,
  factorGrades,
  onExplain,
}: CompanyAiInsightsProps) {
  const [transcriptResult, setTranscriptResult] = useState<CompanyAiTranscriptSummary | null>(null);
  const [transcriptLoading, setTranscriptLoading] = useState(false);

  const [bullBearResult, setBullBearResult] = useState<CompanyAiBullBearReport | null>(null);
  const [bullBearLoading, setBullBearLoading] = useState(false);

  useEffect(() => {
    setTranscriptResult(null);
    setBullBearResult(null);
  }, [company.ticker]);

  const handleGenerateTranscript = async () => {
    setTranscriptLoading(true);
    try {
      const res = await generateCompanyTranscriptSummary(company, supplement, factorGrades);
      setTranscriptResult(res);
    } finally {
      setTranscriptLoading(false);
    }
  };

  const handleGenerateBullBear = async () => {
    setBullBearLoading(true);
    try {
      const res = await generateCompanyBullBearReport(company, supplement, factorGrades);
      setBullBearResult(res);
    } finally {
      setBullBearLoading(false);
    }
  };

  const safeTranscriptUrl = sanitizeExternalHttpUrl(supplement?.transcript?.sourceUrl);

  return (
    <div className="space-y-6">
      {/* 1. Rezumat AI al ultimului raport / conferință de rezultate */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <Mic className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Rezumat AI ultimul raport / conferință de rezultate — {company.ticker}
                </h2>
                <ExplanationTrigger
                  termId="earningsTranscriptSummary"
                  label="Rezumat conferință de rezultate"
                  onExplain={onExplain}
                />
              </div>
              <SourceAttribution
                source={supplement?.transcript?.source ?? supplement?.source ?? company.source}
                lastUpdated={supplement?.transcript?.callDate ?? company.lastUpdated}
              />
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {safeTranscriptUrl ? (
              <a
                href={safeTranscriptUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span>Relații Investitori</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => void handleGenerateTranscript()}
              disabled={transcriptLoading}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium whitespace-nowrap text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {transcriptLoading
                  ? 'Se analizează raportul...'
                  : transcriptResult
                    ? 'Regenerează rezumatul'
                    : 'Generează rezumat conferință'}
              </span>
            </button>
          </div>
        </div>

        {transcriptResult ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {transcriptResult.quarterLabel} ({formatDateRo(transcriptResult.callDate)})
                </span>
                <span aria-hidden="true">·</span>
                <span>Mod: {transcriptResult.providerLabel}</span>
              </div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Ton conducere: <span className="text-blue-700 dark:text-blue-400">{transcriptResult.managementTone}</span>
              </div>
            </div>

            {transcriptResult.apiNote ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                Notă serviciu AI: {transcriptResult.apiNote} — S-a folosit sinteza structurată locală din datele raportului.
              </p>
            ) : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  Puncte-cheie raportate
                </h3>
                <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {transcriptResult.keyHighlights.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                  Riscuri și provocări menționate
                </h3>
                <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {transcriptResult.risks.map((risk, i) => (
                    <li key={i}>{risk}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
              <p>
                <strong className="text-slate-900 dark:text-slate-100">Evaluarea tonului conducerii:</strong>{' '}
                {transcriptResult.toneJustificationRo}
              </p>
              <p className="mt-1 text-slate-500 dark:text-slate-400">
                {transcriptResult.factsVsOpinionsNoteRo}
              </p>
            </div>
          </div>
        ) : supplement?.transcript ? (
          <div className="mt-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <p>
              Ultimul raport disponibil este <strong className="text-slate-900 dark:text-slate-100">{supplement.transcript.quarterLabel}</strong> ({formatDateRo(supplement.transcript.callDate)}). Apasă „Generează rezumat conferință” pentru sinteza structurată AI.
            </p>
          </div>
        ) : (
          <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
            Pentru <strong>{company.ticker}</strong> nu există o teleconferință trimestrială de rezultate aplicabilă; poți totuși rula analiza „Bull vs. Bear” de mai jos.
          </p>
        )}
      </section>

      {/* 2. Analiză AI „Bull vs. Bear” */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <Scale className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Analiză „Bull vs. Bear” (Argumente pro și contra) — {company.ticker}
                </h2>
                <ExplanationTrigger
                  termId="bullVsBear"
                  label="Analiză Bull vs. Bear"
                  onExplain={onExplain}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pune față în față argumentele optimiste și riscurile structurale, fără recomandare de cumpărare sau vânzare.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleGenerateBullBear()}
            disabled={bullBearLoading}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium whitespace-nowrap text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {bullBearLoading
                ? 'Se generează analiza...'
                : bullBearResult
                  ? 'Regenerează Bull vs. Bear'
                  : 'Generează analiză Bull vs. Bear'}
            </span>
          </button>
        </div>

        {bullBearResult ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Mod: {bullBearResult.providerLabel}</span>
              <SourceAttribution source={bullBearResult.source} lastUpdated={bullBearResult.generatedAt} />
            </div>

            {bullBearResult.apiNote ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                Notă serviciu AI: {bullBearResult.apiNote} — S-a folosit analiza deterministă locală pe indicatorii reali ai companiei.
              </p>
            ) : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                  Teza Bull (Argumente pro)
                </h3>
                <ul className="list-disc space-y-2 pl-4 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {bullBearResult.bullArguments.map((arg, i) => (
                    <li key={i}>{arg}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border border-red-200 bg-red-50/40 p-4 dark:border-red-900/60 dark:bg-red-950/20">
                <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-red-800 dark:text-red-300">
                  Teza Bear (Argumente contra & riscuri)
                </h3>
                <ul className="list-disc space-y-2 pl-4 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {bullBearResult.bearArguments.map((arg, i) => (
                    <li key={i}>{arg}</li>
                  ))}
                </ul>
              </div>
            </div>

            {bullBearResult.missingOrInvalidatingFactors.length > 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                <div className="mb-1 font-semibold text-slate-900 dark:text-slate-100">
                  Ce date lipsesc / ce trebuie verificat mai departe:
                </div>
                <ul className="list-disc space-y-1 pl-4 text-slate-600 dark:text-slate-300">
                  {bullBearResult.missingOrInvalidatingFactors.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {bullBearResult.educationalDisclaimerRo}
            </p>
          </div>
        ) : (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Apasă „Generează analiză Bull vs. Bear” pentru a sintetiza argumentele optimiste și riscurile cheie pentru {company.ticker}.
          </p>
        )}
      </section>
    </div>
  );
}
