import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Flag,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  BookOpen,
  Send,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';
import { formatCountdown } from '../../utils/quizStorage.js';

export default function McqExamRunner({
  pkg,
  questions,
  config,
  onFinish,
  onExit,
}) {
  const isPractice = config.mode === 'pg_practice';
  const totalQuestions = questions.length;
  const initialSeconds = config.timeLimitMinutes > 0 ? config.timeLimitMinutes * 60 : 0;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({}); // { [sessionIndex]: 'A'|'B'|'C'|'D' }
  const [flagged, setFlagged] = useState(() => new Set());
  const [remainingSec, setRemainingSec] = useState(initialSeconds);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);

  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  const flaggedRef = useRef(flagged);
  const elapsedRef = useRef(elapsedSec);
  answersRef.current = answers;
  flaggedRef.current = flagged;
  elapsedRef.current = elapsedSec;

  const currentQ = questions[currentIndex];
  const selectedKey = answers[currentQ.sessionIndex] || null;
  const isFlagged = flagged.has(currentQ.sessionIndex);

  const finishExam = React.useCallback(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    onFinish({
      answers: answersRef.current,
      flagged: Array.from(flaggedRef.current),
      durationSec: elapsedRef.current,
    });
  }, [onFinish]);

  // Timer hitung mundur (Mode Ujian) & pencatat durasi (semua mode)
  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      if (initialSeconds > 0) {
        setRemainingSec((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            setTimeout(() => finishExam(), 50);
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [initialSeconds, finishExam]);

  const handleSelectOption = (key) => {
    // Di Mode Latihan, jika sudah menjawab soal ini, kunci jawaban agar skor akurat
    if (isPractice && answers[currentQ.sessionIndex]) return;
    setAnswers((prev) => ({
      ...prev,
      [currentQ.sessionIndex]: key,
    }));
  };

  const toggleFlag = () => {
    setFlagged((prev) => {
      const next = new Set(prev);
      if (next.has(currentQ.sessionIndex)) {
        next.delete(currentQ.sessionIndex);
      } else {
        next.add(currentQ.sessionIndex);
      }
      return next;
    });
  };

  // Pintasan keyboard (A/B/C/D atau 1/2/3/4 untuk jawab, panah kiri/kanan navigasi, F tandai ragu)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (showSubmitConfirm) return;
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;

      const k = e.key.toUpperCase();
      if (['A', 'B', 'C', 'D'].includes(k)) {
        e.preventDefault();
        handleSelectOption(k);
      } else if (['1', '2', '3', '4'].includes(k)) {
        e.preventDefault();
        handleSelectOption(['A', 'B', 'C', 'D'][Number(k) - 1]);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentIndex((i) => Math.min(totalQuestions - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (k === 'F') {
        e.preventDefault();
        toggleFlag();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const stats = useMemo(() => {
    let answered = 0;
    let correctInPractice = 0;
    for (const q of questions) {
      const ans = answers[q.sessionIndex];
      if (ans) {
        answered += 1;
        if (ans === q.displayAnswer) correctInPractice += 1;
      }
    }
    return {
      answered,
      unanswered: totalQuestions - answered,
      flaggedCount: flagged.size,
      correctInPractice,
    };
  }, [questions, answers, flagged, totalQuestions]);

  const progressPct = Math.round((stats.answered / totalQuestions) * 100);
  const timerUrgent = initialSeconds > 0 && remainingSec <= 300;
  const timerWarn = initialSeconds > 0 && remainingSec > 300 && remainingSec <= 600;

  return (
    <div className="space-y-4">
      {/* Top Exam Status Bar */}
      <div className="surface-card sticky top-[68px] z-20 rounded-2xl p-3.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (stats.answered === 0 || window.confirm('Keluar dari sesi ujian? Progres yang belum dikumpulkan akan hilang.')) {
                  onExit();
                }
              }}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
              title="Keluar dari simulasi"
              aria-label="Keluar dari simulasi"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-lab-500/30 bg-lab-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-lab-700 dark:text-lab-300">
                  {pkg.code}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                    isPractice
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {isPractice ? 'Mode Latihan (Pembahasan Instan)' : 'Mode Ujian CBT UAS'}
                </span>
              </div>
              <h2 className="mt-0.5 truncate font-display text-sm font-bold text-[var(--text-primary)] sm:text-base">
                {pkg.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Timer */}
            <div
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 font-mono text-xs font-bold tabular-nums ${
                timerUrgent
                  ? 'border-rose-500/50 bg-rose-500/12 text-rose-600 dark:text-rose-300'
                  : timerWarn
                    ? 'border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-amber-300'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
              }`}
              title={initialSeconds > 0 ? 'Sisa waktu ujian' : 'Durasi pengerjaan'}
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{formatCountdown(initialSeconds > 0 ? remainingSec : elapsedSec)}</span>
            </div>

            <button
              type="button"
              onClick={() => setShowSubmitConfirm(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-lab-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-lab-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Selesai &amp; Nilai</span>
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-3 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <div
              className="h-full bg-lab-500 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="font-mono text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
            {stats.answered}/{totalQuestions} terjawab ({progressPct}%)
          </span>
        </div>
      </div>

      {/* Main Split Layout: Question Canvas (8 cols) + CBT Number Grid (4 cols) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Question Card */}
        <section
          aria-label={`Soal nomor ${currentQ.sessionIndex}`}
          className="surface-card flex flex-col justify-between rounded-2xl p-5 sm:p-6 lg:col-span-8"
        >
          <div>
            {/* Question Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-7 items-center rounded-lg bg-lab-600 px-2.5 font-mono text-xs font-bold text-white tabular-nums">
                  Soal {String(currentQ.sessionIndex).padStart(2, '0')} / {totalQuestions}
                </span>
                <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                  {currentQ.modul || currentQ.modulGroup}
                </span>
              </div>

              <button
                type="button"
                onClick={toggleFlag}
                aria-pressed={isFlagged}
                className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                  isFlagged
                    ? 'border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isFlagged ? 'Ditandai Ragu-Ragu' : 'Tandai Ragu-Ragu'}</span>
              </button>
            </div>

            {/* Question Prompt */}
            <p className="mt-5 text-[15px] font-medium leading-relaxed text-[var(--text-primary)] sm:text-base wrap-anywhere">
              {currentQ.question}
            </p>

            {/* Answer Options A-D */}
            <div className="mt-5 space-y-2.5" role="radiogroup" aria-label="Pilihan jawaban">
              {currentQ.displayOptions.map((opt) => {
                const isSelected = selectedKey === opt.key;
                const isCorrectOpt = opt.key === currentQ.displayAnswer;
                const showFeedback = isPractice && Boolean(selectedKey);

                let styleClasses =
                  'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 text-[var(--text-primary)] hover:border-lab-500/50 hover:bg-[var(--bg-elevated)]';
                let badgeStyle =
                  'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)]';

                if (showFeedback) {
                  if (isCorrectOpt) {
                    styleClasses =
                      'border-emerald-500/55 bg-emerald-500/10 text-[var(--text-primary)]';
                    badgeStyle = 'border-emerald-500 bg-emerald-600 text-white';
                  } else if (isSelected && !isCorrectOpt) {
                    styleClasses =
                      'border-rose-500/55 bg-rose-500/10 text-[var(--text-primary)]';
                    badgeStyle = 'border-rose-500 bg-rose-600 text-white';
                  } else {
                    styleClasses =
                      'border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-65';
                  }
                } else if (isSelected) {
                  styleClasses =
                    'border-lab-500 bg-lab-500/10 text-[var(--text-primary)] shadow-sm';
                  badgeStyle = 'border-lab-600 bg-lab-600 text-white';
                }

                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleSelectOption(opt.key)}
                    className={`flex w-full items-start gap-3.5 rounded-2xl border p-3.5 text-left transition duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500 ${styleClasses}`}
                  >
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold transition-colors ${badgeStyle}`}
                    >
                      {opt.key}
                    </span>
                    <span className="flex-1 text-sm leading-relaxed wrap-anywhere">
                      {opt.text}
                    </span>
                    {showFeedback && isCorrectOpt && (
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500"
                        aria-hidden="true"
                      />
                    )}
                    {showFeedback && isSelected && !isCorrectOpt && (
                      <XCircle
                        className="mt-0.5 h-5 w-5 shrink-0 text-rose-500"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Instant Explanation Box (Mode Latihan) */}
            {isPractice && selectedKey && (
              <div
                className={`mt-5 rounded-2xl border p-4 ${
                  selectedKey === currentQ.displayAnswer
                    ? 'border-emerald-500/35 bg-emerald-500/[0.08]'
                    : 'border-rose-500/35 bg-rose-500/[0.08]'
                }`}
              >
                <div className="flex items-center gap-2">
                  {selectedKey === currentQ.displayAnswer ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  )}
                  <p className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                    {selectedKey === currentQ.displayAnswer
                      ? `Tepat! Jawaban Benar: ${currentQ.displayAnswer}`
                      : `Kurang Tepat — Kunci Jawaban: ${currentQ.displayAnswer}`}
                  </p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-primary)] sm:text-[13px]">
                  {currentQ.explanation}
                </p>
                {currentQ.citation && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)]/80 px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)]">
                    <BookOpen className="h-3 w-3 text-lab-500" aria-hidden="true" />
                    <span>Referensi: {currentQ.citation}</span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Bottom Prev / Next Controls */}
          <div className="mt-6 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Sebelumnya</span>
            </button>

            <span className="hidden font-mono text-[11px] text-[var(--text-secondary)] sm:inline">
              Pintasan: A–D jawab • ←/→ pindah • F ragu-ragu
            </span>

            {currentIndex < totalQuestions - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(totalQuestions - 1, i + 1))}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-lab-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-lab-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
              >
                <span>Selanjutnya</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowSubmitConfirm(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kumpulkan Ujian</span>
              </button>
            )}
          </div>
        </section>

        {/* Right Sidebar: CBT Question Number Navigator */}
        <aside
          aria-label="Navigasi nomor soal"
          className="surface-card flex flex-col justify-between rounded-2xl p-4 sm:p-5 lg:col-span-4"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Navigator Soal
              </h3>
              {isPractice && stats.answered > 0 && (
                <span className="rounded-md bg-emerald-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  Benar {stats.correctInPractice}/{stats.answered}
                </span>
              )}
            </div>

            {/* Grid Nomor */}
            <div className="mt-3.5 grid grid-cols-6 gap-1.5 sm:grid-cols-9 lg:grid-cols-5 xl:grid-cols-6">
              {questions.map((q, idx) => {
                const ans = answers[q.sessionIndex];
                const isCurrent = idx === currentIndex;
                const isFlag = flagged.has(q.sessionIndex);

                let btnClass =
                  'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]';

                if (isFlag) {
                  btnClass =
                    'border-amber-500/50 bg-amber-500/20 text-amber-900 dark:text-amber-200 font-bold';
                } else if (ans) {
                  if (isPractice) {
                    btnClass =
                      ans === q.displayAnswer
                        ? 'border-emerald-500/45 bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 font-bold'
                        : 'border-rose-500/45 bg-rose-500/20 text-rose-800 dark:text-rose-200 font-bold';
                  } else {
                    btnClass = 'border-lab-600 bg-lab-600 text-white font-bold';
                  }
                }

                return (
                  <button
                    key={q.sessionIndex}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    aria-label={`Soal nomor ${q.sessionIndex}`}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={`flex h-9 items-center justify-center rounded-xl border font-mono text-xs transition tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500 ${btnClass} ${
                      isCurrent ? 'ring-2 ring-lab-500 ring-offset-2 dark:ring-offset-slate-950' : ''
                    }`}
                  >
                    {q.sessionIndex}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Legenda Status */}
          <div className="mt-5 space-y-2 border-t border-[var(--border-subtle)] pt-4 font-mono text-[11px] text-[var(--text-secondary)]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-lab-600" aria-hidden="true" />
                <span>Terjawab</span>
              </span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {stats.answered}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" aria-hidden="true" />
                <span>Ragu-Ragu</span>
              </span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {stats.flaggedCount}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)]" aria-hidden="true" />
                <span>Belum Dijawab</span>
              </span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {stats.unanswered}
              </span>
            </div>
          </div>
        </aside>
      </div>

      {/* Inline Submit Confirmation Banner/Modal */}
      {showSubmitConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-submit-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
        >
          <div className="surface-card w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 id="confirm-submit-title" className="font-display text-base font-bold text-[var(--text-primary)]">
                  Kumpulkan Jawaban &amp; Hitung Skor?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Anda telah menjawab <strong className="text-[var(--text-primary)]">{stats.answered}</strong> dari{' '}
                  <strong className="text-[var(--text-primary)]">{totalQuestions}</strong> soal.
                  {stats.unanswered > 0 && (
                    <> Masih ada <strong className="text-amber-600 dark:text-amber-400">{stats.unanswered} soal belum dijawab</strong>.</>
                  )}
                  {stats.flaggedCount > 0 && (
                    <> Terdapat <strong className="text-amber-600 dark:text-amber-400">{stats.flaggedCount} soal ditandai ragu-ragu</strong>.</>
                  )}
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowSubmitConfirm(false)}
                className="h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)]"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                onClick={finishExam}
                className="h-10 rounded-xl bg-lab-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-lab-700"
              >
                Ya, Lihat Skor Akhir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
