/**
 * Modulul 5: Secțiunea educativă „Învață”
 * 10 lecții progresive (Începător -> Avansat), fiecare cu explicație, exemplu cu cifre,
 * mini-test interactiv și buton „Explică-mi mai simplu” conectat la Asistentul AI.
 */
import { useMemo, useState } from 'react';
import { CheckCircle2, Sparkles } from 'lucide-react';
import { EDUCATIONAL_LESSONS } from '../../data/lessonsData';
import type { LessonLevel } from '../../types/finance';

interface LearnViewProps {
  completedLessonIds: string[];
  onMarkLessonCompleted: (lessonId: string) => void;
  onExplainSimplerWithAi: (lessonTitle: string, lessonSummary: string) => void;
}

type LevelFilter = 'Toate' | LessonLevel;

export function LearnView({
  completedLessonIds,
  onMarkLessonCompleted,
  onExplainSimplerWithAi,
}: LearnViewProps) {
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('Toate');
  const [selectedLessonId, setSelectedLessonId] = useState<string>(EDUCATIONAL_LESSONS[0].id);
  const [selectedQuizOption, setSelectedQuizOption] = useState<Record<string, number>>({});
  const [submittedQuizzes, setSubmittedQuizzes] = useState<Record<string, boolean>>({});

  const filteredLessons = useMemo(() => {
    if (levelFilter === 'Toate') return EDUCATIONAL_LESSONS;
    return EDUCATIONAL_LESSONS.filter((l) => l.level === levelFilter);
  }, [levelFilter]);

  const activeLesson =
    EDUCATIONAL_LESSONS.find((l) => l.id === selectedLessonId) ?? EDUCATIONAL_LESSONS[0];

  const chosenOption = selectedQuizOption[activeLesson.id];
  const quizSubmitted = Boolean(submittedQuizzes[activeLesson.id]);
  const isCorrect = chosenOption === activeLesson.quiz.correctIndex;

  const handleSubmitQuiz = () => {
    if (chosenOption === undefined) return;
    setSubmittedQuizzes((prev) => ({ ...prev, [activeLesson.id]: true }));
    if (chosenOption === activeLesson.quiz.correctIndex) {
      onMarkLessonCompleted(activeLesson.id);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Învață să investești informat
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Progres: <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{completedLessonIds.length}/{EDUCATIONAL_LESSONS.length}</span> lecții finalizate
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {(['Toate', 'Începător', 'Intermediar', 'Avansat'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setLevelFilter(lvl)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                levelFilter === lvl
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Lista de lecții */}
        <aside className="space-y-2 lg:col-span-4">
          {filteredLessons.map((lesson) => {
            const isSelected = lesson.id === activeLesson.id;
            const isDone = completedLessonIds.includes(lesson.id);
            return (
              <button
                key={lesson.id}
                type="button"
                onClick={() => setSelectedLessonId(lesson.id)}
                className={`w-full rounded-xl border p-4 text-left transition-colors ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    Lecția {lesson.order} · {lesson.level} · {lesson.durationMinutes} min
                  </span>
                  {isDone ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600 dark:text-green-400" aria-label="Lecție finalizată" />
                  ) : null}
                </div>
                <h2 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {lesson.title}
                </h2>
              </button>
            );
          })}
        </aside>

        {/* Conținut lecție selectată */}
        <article className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-start dark:border-slate-800">
            <div>
              <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                Lecția {activeLesson.order} · {activeLesson.level} · {activeLesson.durationMinutes} minute de lectură
              </div>
              <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">
                {activeLesson.title}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {activeLesson.summary}
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                onExplainSimplerWithAi(activeLesson.title, activeLesson.summary)
              }
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-blue-700"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Explică-mi mai simplu</span>
            </button>
          </div>

          {/* Explicație */}
          <div className="space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {activeLesson.explanationParagraphs.map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>

          {/* Exemplu cu cifre */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {activeLesson.numericExampleTitle}
            </h3>
            <ul className="mt-2.5 space-y-2 text-sm text-slate-700 dark:text-slate-300">
              {activeLesson.numericExampleSteps.map((step, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                    {i + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Ideea principală */}
          <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4 text-sm text-slate-800 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-slate-200">
            <strong>De reținut:</strong> {activeLesson.keyTakeaway}
          </div>

          {/* Mini-test */}
          <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Mini-test de verificare
            </h3>
            <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-300">
              {activeLesson.quiz.question}
            </p>

            <div className="mt-3 space-y-2">
              {activeLesson.quiz.options.map((opt, idx) => {
                const selected = chosenOption === idx;
                return (
                  <label
                    key={idx}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`quiz-${activeLesson.id}`}
                      checked={selected}
                      onChange={() => {
                        setSelectedQuizOption((prev) => ({ ...prev, [activeLesson.id]: idx }));
                        setSubmittedQuizzes((prev) => ({ ...prev, [activeLesson.id]: false }));
                      }}
                      className="h-4 w-4 accent-blue-600"
                    />
                    <span className="text-slate-800 dark:text-slate-200">{opt}</span>
                  </label>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={chosenOption === undefined}
                onClick={handleSubmitQuiz}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                Verifică răspunsul
              </button>
              {completedLessonIds.includes(activeLesson.id) ? (
                <span className="text-xs font-medium text-green-600 dark:text-green-400">
                  Lecție marcată ca finalizată
                </span>
              ) : null}
            </div>

            {quizSubmitted ? (
              <div
                className={`mt-4 rounded-lg border p-3.5 text-sm ${
                  isCorrect
                    ? 'border-green-200 bg-green-50 text-green-900 dark:border-green-900/60 dark:bg-green-950/30 dark:text-green-200'
                    : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
                }`}
              >
                <p className="font-semibold">
                  {isCorrect ? 'Corect!' : 'Mai încearcă o dată.'}
                </p>
                <p className="mt-1 text-xs leading-relaxed">{activeLesson.quiz.explanation}</p>
              </div>
            ) : null}
          </div>
        </article>
      </div>
    </div>
  );
}
