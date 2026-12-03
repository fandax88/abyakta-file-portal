import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Eye,
  EyeOff,
  CheckSquare,
  Square,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Award,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import {
  calculateUTGrade,
  formatCountdown,
  formatDurationHuman,
} from '../../utils/quizStorage.js';

export default function EssayExamRunner({
  pkg,
  onSaveScore,
  onOpenCheatSheet,
  onBack,
}) {
  const essays = pkg.essays || [];
  const isSpecialUolp = pkg.examType === 'esai_uolp';

  const [currentIndex, setCurrentIndex] = useState(0);
  const [drafts, setDrafts] = useState({}); // { [number]: string }
  const [revealed, setRevealed] = useState({}); // { [number]: boolean }
  const [checkedRubrics, setCheckedRubrics] = useState({}); // { [`${num}-${ptIdx}`]: boolean }
  const [elapsedSec, setElapsedSec] = useState(0);
  const [finishedSummary, setFinishedSummary] = useState(null);

  useEffect(() => {
    if (finishedSummary) return undefined;
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [finishedSummary]);

  const currentEssay = essays[currentIndex];
  const currentDraft = drafts[currentEssay?.number] || '';
  const isKeyRevealed = Boolean(revealed[currentEssay?.number]);

  const wordCount = currentDraft
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const toggleRubricPoint = (essayNum, ptIdx) => {
    const key = `${essayNum}-${ptIdx}`;
    setCheckedRubrics((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  // Hitung skor mandiri per soal dan skor total 0-100
  const scoring = useMemo(() => {
    let totalPoints = 0;
    let earnedPoints = 0;
    const perEssay = essays.map((e) => {
      const pts = e.rubricPoints || [e.idealAnswer];
      let got = 0;
      pts.forEach((_, idx) => {
        if (checkedRubrics[`${e.number}-${idx}`]) got += 1;
      });
      totalPoints += pts.length;
      earnedPoints += got;
      return {
        number: e.number,
        topic: e.topic,
        got,
        total: pts.length,
        pct: pts.length > 0 ? Math.round((got / pts.length) * 100) : 0,
      };
    });
    const overallScore = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
    return { totalPoints, earnedPoints, overallScore, perEssay };
  }, [essays, checkedRubrics]);

  const handleCompleteEssaySession = () => {
    const grade = calculateUTGrade(scoring.overallScore).grade;
    onSaveScore({
      packageId: pkg.id,
      packageCode: pkg.code,
      packageTitle: pkg.title,
      mode: 'essay',
      score: scoring.overallScore,
      grade,
      correct: scoring.earnedPoints,
      total: scoring.totalPoints,
      durationSec: elapsedSec,
    });
    setFinishedSummary({
      ...scoring,
      durationSec: elapsedSec,
    });
  };

  if (finishedSummary) {
    const gradeInfo = calculateUTGrade(finishedSummary.overallScore);
    return (
      <div className="space-y-4">
        <div className="surface-card rounded-2xl p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                HASIL SELF-GRADING ESAI / BJU
              </span>
              <h2 className="mt-2 font-display text-xl font-bold text-[var(--text-primary)]">
                {pkg.code} — {pkg.title}
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Skor penilaian mandiri Anda berdasarkan {finishedSummary.totalPoints} poin rubrik kunci jawaban BJU telah tersimpan di riwayat belajar.
              </p>
            </div>

            <span className={`rounded-xl border px-3 py-1 font-mono text-sm font-bold ${gradeInfo.badgeClass}`}>
              Nilai {gradeInfo.grade} • {gradeInfo.label}
            </span>
          </div>

          <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-y border-[var(--border-subtle)] py-5">
            <div className="flex items-baseline gap-2.5">
              <span className="font-display text-5xl font-bold text-[var(--text-primary)] tabular-nums">
                {finishedSummary.overallScore}
              </span>
              <span className="font-mono text-sm text-[var(--text-secondary)]">/ 100</span>
            </div>

            <div className="flex flex-wrap gap-3 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
              <span className="rounded-xl bg-[var(--bg-elevated)] px-3 py-2">
                Poin Rubrik: <strong className="text-[var(--text-primary)]">{finishedSummary.earnedPoints}/{finishedSummary.totalPoints}</strong>
              </span>
              <span className="rounded-xl bg-[var(--bg-elevated)] px-3 py-2">
                Durasi: <strong className="text-[var(--text-primary)]">{formatDurationHuman(finishedSummary.durationSec)}</strong>
              </span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {finishedSummary.perEssay.map((item) => (
              <div
                key={item.number}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-bold text-[var(--text-primary)]">
                    Esai {String(item.number).padStart(2, '0')}
                  </span>
                  <span className="font-mono font-semibold text-lab-600 dark:text-lab-400 tabular-nums">
                    {item.got}/{item.total} poin ({item.pct}%)
                  </span>
                </div>
                <p className="mt-1 line-clamp-1 text-[11px] text-[var(--text-secondary)]">
                  {item.topic}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setFinishedSummary(null);
                setDrafts({});
                setRevealed({});
                setCheckedRubrics({});
                setElapsedSec(0);
                setCurrentIndex(0);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-lab-600 px-4 text-xs font-semibold text-white hover:bg-lab-700"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Latihan Esai Ulang</span>
            </button>
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kembali ke Katalog UAS</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Sticky Top Bar */}
      <div className="surface-card sticky top-[68px] z-20 rounded-2xl p-3.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              aria-label="Kembali ke katalog UAS"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  {isSpecialUolp ? 'SIMULASI ESAI UOLP TIPE /E' : `${pkg.code} • URAIAN STUDI KASUS`}
                </span>
                <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  Skor Sementara: {scoring.overallScore}/100
                </span>
              </div>
              <h2 className="mt-0.5 truncate font-display text-sm font-bold text-[var(--text-primary)] sm:text-base">
                {pkg.title}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-xs font-bold text-[var(--text-primary)] tabular-nums">
              <Clock className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
              <span>{formatCountdown(elapsedSec)}</span>
            </div>

            {pkg.cheatSheet?.length > 0 && (
              <button
                type="button"
                onClick={onOpenCheatSheet}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-lab-500/40"
              >
                <BookOpen className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {isSpecialUolp ? 'Contekan 8 Diagram' : 'Cheat Sheet'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCompleteEssaySession}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <Award className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Simpan Skor Esai</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Area */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left/Main Essay Workspace */}
        <section className="surface-card rounded-2xl p-5 sm:p-6 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3.5">
            <span className="inline-flex h-7 items-center rounded-lg bg-amber-600 px-2.5 font-mono text-xs font-bold text-white tabular-nums">
              {isSpecialUolp ? 'ESAI' : 'URAIAN'} {String(currentEssay.number).padStart(2, '0')} / {essays.length}
            </span>
            <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
              {currentEssay.topic}
            </span>
          </div>

          <p className="mt-4 text-[15px] font-medium leading-relaxed text-[var(--text-primary)] sm:text-base wrap-anywhere">
            {currentEssay.question}
          </p>

          {/* Draft Answer Textarea */}
          <div className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="essay-draft-area"
                className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Lembar Jawaban Latihan Anda (Simulasi BJU)
              </label>
              <span className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                {wordCount} kata
              </span>
            </div>
            <textarea
              id="essay-draft-area"
              rows={6}
              value={currentDraft}
              onChange={(e) =>
                setDrafts((prev) => ({
                  ...prev,
                  [currentEssay.number]: e.target.value,
                }))
              }
              placeholder="Tuliskan poin-poin kerangka jawaban Anda secara terstruktur (1, 2, 3...) layaknya menulis di BJU sebelum mencocokkan dengan kunci rubrik..."
              className="mt-2 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/45 p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500/25"
            />
          </div>

          {/* Toggle Kunci Jawaban & Checklist Penilaian Mandiri */}
          <div className="mt-4">
            <button
              type="button"
              onClick={() =>
                setRevealed((prev) => ({
                  ...prev,
                  [currentEssay.number]: !prev[currentEssay.number],
                }))
              }
              className={`inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500 ${
                isKeyRevealed
                  ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'border-lab-600 bg-lab-600 text-white hover:bg-lab-700'
              }`}
            >
              {isKeyRevealed ? (
                <>
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                  <span>Sembunyikan Kunci Rubrik</span>
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4" aria-hidden="true" />
                  <span>Buka Kerangka Jawaban Ideal &amp; Nilai Mandiri</span>
                </>
              )}
            </button>
          </div>

          {isKeyRevealed && (
            <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-emerald-800 dark:text-emerald-300">
                    Checklist Rubrik Kunci Jawaban Ideal BJU
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Centang setiap poin kunci yang berhasil Anda jawab dengan tepat untuk menghitung skor esai otomatis.
                  </p>
                </div>
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {scoring.perEssay[currentIndex]?.got}/{scoring.perEssay[currentIndex]?.total} poin
                </span>
              </div>

              <div className="mt-3.5 space-y-2">
                {(currentEssay.rubricPoints || [currentEssay.idealAnswer]).map((pt, ptIdx) => {
                  const isChecked = Boolean(checkedRubrics[`${currentEssay.number}-${ptIdx}`]);
                  return (
                    <button
                      key={ptIdx}
                      type="button"
                      onClick={() => toggleRubricPoint(currentEssay.number, ptIdx)}
                      aria-pressed={isChecked}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left text-xs leading-relaxed transition ${
                        isChecked
                          ? 'border-emerald-500/50 bg-emerald-500/12 text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {isChecked ? (
                        <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Square className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
                      )}
                      <span className="flex-1 wrap-anywhere">{pt}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="mt-6 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Sebelumnya</span>
            </button>

            {currentIndex < essays.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(essays.length - 1, i + 1))}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-lab-600 px-4 text-xs font-semibold text-white hover:bg-lab-700"
              >
                <span>Soal Berikutnya</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCompleteEssaySession}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Selesai &amp; Simpan Skor</span>
              </button>
            )}
          </div>
        </section>

        {/* Right Sidebar Navigator */}
        <aside className="surface-card flex flex-col justify-between rounded-2xl p-4 sm:p-5 lg:col-span-4">
          <div>
            <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Daftar Soal {isSpecialUolp ? 'Esai UOLP' : 'Uraian'}
            </h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Klik nomor untuk berpindah soal dan centang rubrik penilaian mandiri.
            </p>

            <div className="mt-3.5 space-y-1.5">
              {essays.map((e, idx) => {
                const isCur = idx === currentIndex;
                const info = scoring.perEssay[idx];
                const hasText = Boolean((drafts[e.number] || '').trim());

                return (
                  <button
                    key={e.number}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                      isCur
                        ? 'border-lab-500 bg-lab-500/12 text-[var(--text-primary)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="truncate">
                      <span className="mr-1.5 font-mono font-bold">
                        {String(e.number).padStart(2, '0')}.
                      </span>
                      {e.topic}
                    </span>
                    <span
                      className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                        info.got > 0
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : hasText
                            ? 'bg-lab-500/15 text-lab-700 dark:text-lab-300'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {info.got}/{info.total}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {pkg.summary && (
            <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              <strong className="font-mono uppercase text-amber-700 dark:text-amber-300">
                Tips Ujian:
              </strong>{' '}
              {pkg.summary}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
