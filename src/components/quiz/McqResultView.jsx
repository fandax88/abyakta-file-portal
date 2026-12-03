import React, { useMemo, useState } from 'react';
import {
  Trophy,
  RotateCcw,
  Target,
  CheckCircle2,
  XCircle,
  MinusCircle,
  Clock,
  BookOpen,
  ArrowLeft,
  Flag,
} from 'lucide-react';
import { calculateUTGrade, formatDurationHuman } from '../../utils/quizStorage.js';

export default function McqResultView({
  pkg,
  result,
  onRetryWrongOnly,
  onRetrySamePack,
  onBackToCatalog,
}) {
  const [reviewFilter, setReviewFilter] = useState('wrong'); // 'all' | 'wrong' | 'correct' | 'unanswered' | 'flagged'

  const { questions, answers, flaggedSet, score, correct, wrong, unanswered, durationSec, moduleBreakdown } =
    result;
  const gradeInfo = calculateUTGrade(score);

  const wrongQuestions = useMemo(
    () => questions.filter((q) => answers[q.sessionIndex] !== q.displayAnswer),
    [questions, answers]
  );

  // Jika 100% benar, default filter langsung ke 'all'
  const effectiveFilter =
    reviewFilter === 'wrong' && wrongQuestions.length === 0 ? 'all' : reviewFilter;

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      const userAns = answers[q.sessionIndex];
      const isCorrect = userAns === q.displayAnswer;
      if (effectiveFilter === 'wrong') return !isCorrect;
      if (effectiveFilter === 'correct') return isCorrect;
      if (effectiveFilter === 'unanswered') return !userAns;
      if (effectiveFilter === 'flagged') return flaggedSet.has(q.sessionIndex);
      return true;
    });
  }, [questions, answers, flaggedSet, effectiveFilter]);

  return (
    <div className="space-y-4">
      {/* Bento Hero Score Card */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Skor Utama */}
        <div className="surface-card flex flex-col justify-between rounded-2xl p-6 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-md border border-lab-500/30 bg-lab-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-lab-700 dark:text-lab-300">
                {pkg.code} • HASIL SIMULASI
              </span>
              <span
                className={`rounded-lg border px-2.5 py-0.5 font-mono text-xs font-bold ${gradeInfo.badgeClass}`}
              >
                Nilai {gradeInfo.grade} • {gradeInfo.label}
              </span>
            </div>

            <h2 className="mt-2 font-display text-lg font-bold text-[var(--text-primary)]">
              {pkg.title}
            </h2>

            <div className="mt-5 flex items-baseline gap-3">
              <span className="font-display text-5xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums">
                {score}
              </span>
              <span className="font-mono text-sm text-[var(--text-secondary)]">/ 100</span>
            </div>

            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className={`h-full transition-all duration-500 ${gradeInfo.barClass}`}
                style={{ width: `${score}%` }}
              />
            </div>
          </div>

          <div className="mt-5 grid grid-cols-4 gap-2 border-t border-[var(--border-subtle)] pt-4 text-center font-mono">
            <div className="rounded-xl bg-emerald-500/10 p-2">
              <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-500" aria-hidden="true" />
              <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {correct}
              </p>
              <p className="text-[10px] text-[var(--text-secondary)]">Benar</p>
            </div>
            <div className="rounded-xl bg-rose-500/10 p-2">
              <XCircle className="mx-auto h-4 w-4 text-rose-500" aria-hidden="true" />
              <p className="mt-1 text-sm font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                {wrong}
              </p>
              <p className="text-[10px] text-[var(--text-secondary)]">Salah</p>
            </div>
            <div className="rounded-xl bg-[var(--bg-elevated)] p-2">
              <MinusCircle className="mx-auto h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
              <p className="mt-1 text-sm font-bold text-[var(--text-primary)] tabular-nums">
                {unanswered}
              </p>
              <p className="text-[10px] text-[var(--text-secondary)]">Kosong</p>
            </div>
            <div className="rounded-xl bg-[var(--bg-elevated)] p-2">
              <Clock className="mx-auto h-4 w-4 text-lab-500" aria-hidden="true" />
              <p className="mt-1 text-xs font-bold text-[var(--text-primary)] tabular-nums">
                {formatDurationHuman(durationSec)}
              </p>
              <p className="text-[10px] text-[var(--text-secondary)]">Durasi</p>
            </div>
          </div>
        </div>

        {/* Analitik Penguasaan per Modul */}
        <div className="surface-card flex flex-col justify-between rounded-2xl p-6 lg:col-span-7">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Analitik Akurasi per Modul / Sesi
                </h3>
              </div>
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                Target aman UAS ≥ 80%
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {moduleBreakdown.map((m) => {
                const weak = m.pct < 70;
                return (
                  <div
                    key={m.modul}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">{m.modul}</span>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          m.pct >= 80
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : weak
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {m.correct}/{m.total} ({m.pct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                      <div
                        className={`h-full ${
                          m.pct >= 80
                            ? 'bg-emerald-500'
                            : weak
                              ? 'bg-rose-500'
                              : 'bg-amber-500'
                        }`}
                        style={{ width: `${m.pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-[var(--border-subtle)] pt-4">
            {wrongQuestions.length > 0 && (
              <button
                type="button"
                onClick={() => onRetryWrongOnly(wrongQuestions)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                <Target className="h-4 w-4" aria-hidden="true" />
                <span>Latih Ulang Soal Salah ({wrongQuestions.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRetrySamePack}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-lab-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-lab-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ulangi Simulasi Baru</span>
            </button>

            <button
              type="button"
              onClick={onBackToCatalog}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)] transition hover:border-lab-500/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Katalog Mata Kuliah</span>
            </button>
          </div>
        </div>
      </div>

      {/* Review Pembahasan Soal */}
      <section aria-label="Pembahasan lengkap soal" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
            Pembahasan &amp; Kunci Jawaban
          </h3>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter pembahasan">
            {[
              { key: 'wrong', label: 'Salah / Kosong', count: wrong + unanswered },
              { key: 'all', label: 'Semua Soal', count: questions.length },
              { key: 'correct', label: 'Benar', count: correct },
              { key: 'flagged', label: 'Ragu-Ragu', count: flaggedSet.size },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setReviewFilter(tab.key)}
                aria-pressed={effectiveFilter === tab.key}
                className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition ${
                  effectiveFilter === tab.key
                    ? 'border-lab-600 bg-lab-600 text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[10px] opacity-85 tabular-nums">({tab.count})</span>
              </button>
            ))}
          </div>
        </div>

        {filteredQuestions.length === 0 ? (
          <div className="surface-card rounded-2xl p-8 text-center text-xs text-[var(--text-secondary)]">
            Tidak ada soal pada kategori filter ini.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredQuestions.map((q) => {
              const userAns = answers[q.sessionIndex];
              const isCorrect = userAns === q.displayAnswer;
              const wasFlagged = flaggedSet.has(q.sessionIndex);

              return (
                <article key={q.sessionIndex} className="surface-card rounded-2xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--text-primary)] tabular-nums">
                        No. {q.sessionIndex}
                      </span>
                      <span className="rounded-lg border border-[var(--border-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                        {q.modul || q.modulGroup}
                      </span>
                      {wasFlagged && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                          <Flag className="h-3 w-3" aria-hidden="true" />
                          Ragu-Ragu
                        </span>
                      )}
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 font-mono text-xs font-semibold ${
                        isCorrect
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {isCorrect ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Benar
                        </>
                      ) : userAns ? (
                        <>
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Salah (Jawaban Anda: {userAns})
                        </>
                      ) : (
                        <>
                          <MinusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Tidak Dijawab
                        </>
                      )}
                    </span>
                  </div>

                  <p className="mt-3 text-sm font-medium leading-relaxed text-[var(--text-primary)] wrap-anywhere">
                    {q.question}
                  </p>

                  <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {q.displayOptions.map((opt) => {
                      const isAns = opt.key === q.displayAnswer;
                      const isUser = opt.key === userAns;
                      let optClass =
                        'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/35 text-[var(--text-secondary)]';
                      if (isAns) {
                        optClass =
                          'border-emerald-500/50 bg-emerald-500/10 text-[var(--text-primary)] font-medium';
                      } else if (isUser && !isAns) {
                        optClass =
                          'border-rose-500/50 bg-rose-500/10 text-rose-800 dark:text-rose-200';
                      }

                      return (
                        <div
                          key={opt.key}
                          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${optClass}`}
                        >
                          <span className="font-mono font-bold">{opt.key}.</span>
                          <span className="flex-1 wrap-anywhere">{opt.text}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-3 rounded-xl border border-lab-500/20 bg-lab-500/[0.06] p-3.5 text-xs leading-relaxed text-[var(--text-primary)]">
                    <p>
                      <strong className="font-mono text-lab-700 dark:text-lab-300">
                        Kunci {q.displayAnswer}:
                      </strong>{' '}
                      {q.explanation}
                    </p>
                    {q.citation && (
                      <p className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                        <BookOpen className="h-3 w-3 text-lab-500" aria-hidden="true" />
                        <span>{q.citation}</span>
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
