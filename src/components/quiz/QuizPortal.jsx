import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  GraduationCap,
  Play,
  BookOpen,
  FileEdit,
  Trophy,
  Clock,
  Shuffle,
  SlidersHorizontal,
  ArrowLeft,
  History,
  Trash2,
  Loader2,
  AlertCircle,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import McqExamRunner from './McqExamRunner.jsx';
import McqResultView from './McqResultView.jsx';
import EssayExamRunner from './EssayExamRunner.jsx';
import CheatSheetView from './CheatSheetView.jsx';
import {
  calculateUTGrade,
  clearQuizHistory,
  computePackageStats,
  formatDurationHuman,
  getQuizHistory,
  prepareMcqSessionQuestions,
  saveQuizAttempt,
} from '../../utils/quizStorage.js';
import { formatModifiedDate } from '../../utils/fileHelpers.js';

export default function QuizPortal({ onNotify }) {
  const [catalog, setCatalog] = useState(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  const [loadedPackages, setLoadedPackages] = useState({});
  const [loadingPkgId, setLoadingPkgId] = useState(null);

  // Views: 'catalog' | 'setup' | 'pg_session' | 'pg_result' | 'essay_session' | 'cheatsheet'
  const [view, setView] = useState('catalog');
  const [activePackage, setActivePackage] = useState(null);
  const [returnViewAfterCheatSheet, setReturnViewAfterCheatSheet] = useState('catalog');

  // Config for PG Setup
  const [sessionConfig, setSessionConfig] = useState({
    mode: 'pg_exam', // 'pg_exam' | 'pg_practice'
    questionLimit: 45,
    timeLimitMinutes: 90,
    selectedModules: [],
    shuffleQuestions: true,
    shuffleOptions: true,
  });

  // Active PG Session & Result State
  const [sessionQuestions, setSessionQuestions] = useState([]);
  const [sessionResult, setSessionResult] = useState(null);

  // Persistent Attempt History
  const [history, setHistory] = useState(() => getQuizHistory());
  const [showHistory, setShowHistory] = useState(false);

  // Load index.json once
  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    fetch('/quiz-data/index.json')
      .then((res) => {
        if (!res.ok) throw new Error(`Gagal memuat katalog soal (HTTP ${res.status}).`);
        return res.json();
      })
      .then((data) => {
        if (active) setCatalog(data);
      })
      .catch((err) => {
        if (active) setCatalogError(err.message || 'Gagal memuat bank soal UAS.');
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Fetch & cache individual course JSON on demand
  const loadPackageData = useCallback(
    async (pkgMeta) => {
      if (loadedPackages[pkgMeta.id]) {
        return loadedPackages[pkgMeta.id];
      }
      setLoadingPkgId(pkgMeta.id);
      try {
        const res = await fetch(pkgMeta.dataFile);
        if (!res.ok) throw new Error(`Gagal memuat paket ${pkgMeta.code} (HTTP ${res.status}).`);
        const fullData = await res.json();
        setLoadedPackages((prev) => ({ ...prev, [pkgMeta.id]: fullData }));
        return fullData;
      } catch (err) {
        onNotify?.(err.message || 'Gagal membuka paket soal.', 'error');
        return null;
      } finally {
        setLoadingPkgId(null);
      }
    },
    [loadedPackages, onNotify]
  );

  const openMcqSetup = async (pkgMeta) => {
    const data = await loadPackageData(pkgMeta);
    if (!data) return;
    setActivePackage(data);
    setSessionConfig({
      mode: 'pg_exam',
      questionLimit: Math.min(45, data.multipleChoice.length),
      timeLimitMinutes: 90,
      selectedModules: [],
      shuffleQuestions: true,
      shuffleOptions: true,
    });
    setView('setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEssaySession = async (pkgMeta) => {
    const data = await loadPackageData(pkgMeta);
    if (!data) return;
    setActivePackage(data);
    setView('essay_session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCheatSheet = async (pkgMeta, fromView = 'catalog') => {
    const data = pkgMeta.cheatSheet ? pkgMeta : await loadPackageData(pkgMeta);
    if (!data) return;
    setActivePackage(data);
    setReturnViewAfterCheatSheet(fromView);
    setView('cheatsheet');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startMcqExam = () => {
    if (!activePackage) return;
    const prepared = prepareMcqSessionQuestions(activePackage.multipleChoice, sessionConfig);
    if (prepared.length === 0) {
      onNotify?.('Tidak ada soal pada modul yang dipilih.', 'error');
      return;
    }
    setSessionQuestions(prepared);
    setSessionResult(null);
    setView('pg_session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFinishMcq = ({ answers, flagged, durationSec }) => {
    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    const modMap = {};

    for (const q of sessionQuestions) {
      const mKey = q.modulGroup || 'Umum';
      if (!modMap[mKey]) modMap[mKey] = { modul: mKey, correct: 0, total: 0 };
      modMap[mKey].total += 1;

      const userAns = answers[q.sessionIndex];
      if (!userAns) {
        unanswered += 1;
      } else if (userAns === q.displayAnswer) {
        correct += 1;
        modMap[mKey].correct += 1;
      } else {
        wrong += 1;
      }
    }

    const score =
      sessionQuestions.length > 0 ? Math.round((correct / sessionQuestions.length) * 100) : 0;
    const grade = calculateUTGrade(score).grade;
    const moduleBreakdown = Object.values(modMap).map((m) => ({
      ...m,
      pct: m.total > 0 ? Math.round((m.correct / m.total) * 100) : 0,
    }));

    const nextHistory = saveQuizAttempt({
      packageId: activePackage.id,
      packageCode: activePackage.code,
      packageTitle: activePackage.title,
      mode: sessionConfig.mode,
      score,
      grade,
      correct,
      total: sessionQuestions.length,
      durationSec,
    });
    setHistory(nextHistory);

    setSessionResult({
      questions: sessionQuestions,
      answers,
      flaggedSet: new Set(flagged),
      score,
      correct,
      wrong,
      unanswered,
      durationSec,
      moduleBreakdown,
    });
    setView('pg_result');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRetryWrongOnly = (wrongQuestions) => {
    // Re-index soal yang salah dan langsung mulai dalam Mode Latihan Instan
    const reindexed = prepareMcqSessionQuestions(wrongQuestions, {
      selectedModules: [],
      questionLimit: wrongQuestions.length,
      shuffleQuestions: true,
      shuffleOptions: true,
    });
    setSessionConfig((prev) => ({
      ...prev,
      mode: 'pg_practice',
      timeLimitMinutes: 0,
    }));
    setSessionQuestions(reindexed);
    setSessionResult(null);
    setView('pg_session');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const packageStats = useMemo(() => computePackageStats(history), [history]);

  const globalSummary = useMemo(() => {
    const totalAttempts = history.length;
    const avgScore =
      totalAttempts > 0
        ? Math.round(history.reduce((sum, h) => sum + (Number(h.score) || 0), 0) / totalAttempts)
        : null;
    const passedCourses = Object.values(packageStats).filter((s) => s.bestScore >= 80).length;
    return { totalAttempts, avgScore, passedCourses };
  }, [history, packageStats]);

  if (catalogLoading) {
    return (
      <div className="surface-card flex flex-col items-center justify-center rounded-2xl py-20 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-lab-500" aria-hidden="true" />
        <p className="mt-3 text-xs font-medium text-[var(--text-secondary)]">
          Memuat bank soal Simulasi UAS…
        </p>
      </div>
    );
  }

  if (catalogError || !catalog) {
    return (
      <div className="surface-card rounded-2xl border-rose-500/30 p-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-500" aria-hidden="true" />
          <div>
            <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Gagal Memuat Bank Soal UAS
            </h2>
            <p className="mt-1 font-mono text-xs text-rose-600 dark:text-rose-400">
              {catalogError || 'Data tidak tersedia.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Sub-views
  if (view === 'cheatsheet' && activePackage) {
    return (
      <CheatSheetView
        pkg={activePackage}
        onBack={() => setView(returnViewAfterCheatSheet)}
        onStartMcq={() => setView('setup')}
        onStartEssay={() => setView('essay_session')}
      />
    );
  }

  if (view === 'pg_session' && activePackage) {
    return (
      <McqExamRunner
        pkg={activePackage}
        questions={sessionQuestions}
        config={sessionConfig}
        onFinish={handleFinishMcq}
        onExit={() => setView('catalog')}
      />
    );
  }

  if (view === 'pg_result' && activePackage && sessionResult) {
    return (
      <McqResultView
        pkg={activePackage}
        result={sessionResult}
        onRetryWrongOnly={handleRetryWrongOnly}
        onRetrySamePack={() => setView('setup')}
        onBackToCatalog={() => setView('catalog')}
      />
    );
  }

  if (view === 'essay_session' && activePackage) {
    return (
      <EssayExamRunner
        pkg={activePackage}
        onSaveScore={(attempt) => {
          const next = saveQuizAttempt(attempt);
          setHistory(next);
          onNotify?.(`Skor Esai ${attempt.packageCode} (${attempt.score}/100) disimpan!`);
        }}
        onOpenCheatSheet={() => openCheatSheet(activePackage, 'essay_session')}
        onBack={() => setView('catalog')}
      />
    );
  }

  // View: Konfigurasi Sesi PG sebelum mulai
  if (view === 'setup' && activePackage) {
    const allModules = [];
    for (const q of activePackage.multipleChoice) {
      if (q.modulGroup && !allModules.includes(q.modulGroup)) {
        allModules.push(q.modulGroup);
      }
    }
    const availableCount =
      sessionConfig.selectedModules.length > 0
        ? activePackage.multipleChoice.filter((q) =>
            sessionConfig.selectedModules.includes(q.modulGroup)
          ).length
        : activePackage.multipleChoice.length;

    const toggleModule = (mod) => {
      setSessionConfig((prev) => {
        const exists = prev.selectedModules.includes(mod);
        const nextMods = exists
          ? prev.selectedModules.filter((m) => m !== mod)
          : [...prev.selectedModules, mod];
        return { ...prev, selectedModules: nextMods };
      });
    };

    const presets = [
      { count: 15, mins: 25, label: '15 Soal • Kilat' },
      { count: 30, mins: 50, label: '30 Soal • Sedang' },
      { count: 45, mins: 90, label: '45 Soal • Standar UT' },
      { count: 55, mins: 90, label: '55 Soal • Semua Bank' },
    ];

    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="surface-card rounded-2xl p-6">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => setView('catalog')}
              className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              aria-label="Kembali ke katalog"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div>
              <span className="rounded-md border border-lab-500/30 bg-lab-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-lab-700 dark:text-lab-300">
                {activePackage.code}
                {activePackage.altCode ? ` / ${activePackage.altCode}` : ''} • {activePackage.sks}
              </span>
              <h2 className="mt-1.5 font-display text-xl font-bold text-[var(--text-primary)]">
                Konfigurasi Simulasi — {activePackage.title}
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Atur mode ujian, jumlah soal, dan cakupan modul sebelum timer dimulai.
              </p>
            </div>
          </div>

          {/* 1. Pilih Mode */}
          <div className="mt-6">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              1. Pilih Mode Simulasi
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() =>
                  setSessionConfig((p) => ({
                    ...p,
                    mode: 'pg_exam',
                    timeLimitMinutes: p.questionLimit <= 15 ? 25 : p.questionLimit <= 30 ? 50 : 90,
                  }))
                }
                aria-pressed={sessionConfig.mode === 'pg_exam'}
                className={`rounded-2xl border p-4 text-left transition ${
                  sessionConfig.mode === 'pg_exam'
                    ? 'border-lab-500 bg-lab-500/10'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-[var(--text-primary)]">
                    Mode Ujian CBT UAS
                  </span>
                  <Clock className="h-4 w-4 text-amber-500" aria-hidden="true" />
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Timer hitung mundur aktif, tandai ragu-ragu, skor &amp; pembahasan lengkap ditampilkan di akhir.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  setSessionConfig((p) => ({
                    ...p,
                    mode: 'pg_practice',
                    timeLimitMinutes: 0,
                  }))
                }
                aria-pressed={sessionConfig.mode === 'pg_practice'}
                className={`rounded-2xl border p-4 text-left transition ${
                  sessionConfig.mode === 'pg_practice'
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-[var(--text-primary)]">
                    Mode Latihan Cepat
                  </span>
                  <Sparkles className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Tanpa tekanan batas waktu; kunci jawaban + pembahasan &amp; sitasi modul langsung muncul tiap soal.
                </p>
              </button>
            </div>
          </div>

          {/* 2. Jumlah Soal */}
          <div className="mt-5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              2. Jumlah Soal ({availableCount} tersedia)
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {presets.map((pr) => {
                const isSelected = sessionConfig.questionLimit === pr.count;
                return (
                  <button
                    key={pr.count}
                    type="button"
                    onClick={() =>
                      setSessionConfig((p) => ({
                        ...p,
                        questionLimit: pr.count,
                        timeLimitMinutes: p.mode === 'pg_exam' ? pr.mins : 0,
                      }))
                    }
                    aria-pressed={isSelected}
                    className={`rounded-xl border px-3 py-2.5 text-center text-xs font-semibold transition ${
                      isSelected
                        ? 'border-lab-600 bg-lab-600 text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {pr.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Filter Modul */}
          <div className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                3. Filter Modul / Sesi (Opsional — kosongkan untuk semua)
              </p>
              {sessionConfig.selectedModules.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSessionConfig((p) => ({ ...p, selectedModules: [] }))}
                  className="text-[11px] font-semibold text-lab-600 hover:underline dark:text-lab-400"
                >
                  Pilih Semua
                </button>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {allModules.map((mod) => {
                const active = sessionConfig.selectedModules.includes(mod);
                return (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => toggleModule(mod)}
                    aria-pressed={active}
                    className={`rounded-xl border px-3 py-1.5 font-mono text-xs font-medium transition ${
                      active
                        ? 'border-lab-600 bg-lab-600 text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {mod}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Pengacakan */}
          <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-[var(--border-subtle)] pt-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={sessionConfig.shuffleQuestions}
                onChange={(e) =>
                  setSessionConfig((p) => ({ ...p, shuffleQuestions: e.target.checked }))
                }
                className="h-4 w-4 rounded border-[var(--border-strong)] accent-lab-600"
              />
              <Shuffle className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>Acak urutan soal</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={sessionConfig.shuffleOptions}
                onChange={(e) =>
                  setSessionConfig((p) => ({ ...p, shuffleOptions: e.target.checked }))
                }
                className="h-4 w-4 rounded border-[var(--border-strong)] accent-lab-600"
              />
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>Acak posisi opsi A–D (uji konsep murni)</span>
            </label>
          </div>

          {/* CTA Start */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-5">
            <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
              Akan mengerjakan{' '}
              <strong className="text-[var(--text-primary)]">
                {Math.min(sessionConfig.questionLimit, availableCount)} soal
              </strong>
              {sessionConfig.timeLimitMinutes > 0
                ? ` • Timer ${sessionConfig.timeLimitMinutes} menit`
                : ' • Tanpa batas waktu'}
            </span>

            <button
              type="button"
              onClick={startMcqExam}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-lab-600 px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-lab-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>Mulai Simulasi Sekarang</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ========================================================================
   * VIEW UTAMA: KATALOG 8 PAKET MATA KULIAH SIMULASI UAS
   * ======================================================================== */
  return (
    <div className="space-y-4">
      {/* Bento Hero Telemetry untuk Persiapan UAS */}
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="surface-card flex flex-col justify-between rounded-2xl p-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-lab-500/30 bg-lab-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-lab-700 dark:text-lab-300">
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tryout &amp; Latihan Mandiri UAS Semester 5</span>
              </div>
              <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
                Simulator Ujian Akhir Semester (CBT &amp; Esai BJU)
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Latihan kilat berbasis seluruh paket dummy UAS Anda: dilengkapi timer CBT, pengacakan soal &amp; opsi A–D, skor otomatis + predikat UT, analitik kelemahan per modul, rubrik penilaian esai, dan Cheat Sheet *active recall*.
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3.5">
            <button
              type="button"
              onClick={() => setShowHistory((prev) => !prev)}
              aria-expanded={showHistory}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-lab-500/40"
            >
              <History className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
              <span>
                {showHistory ? 'Sembunyikan Riwayat Skor' : `Riwayat Skor (${history.length})`}
              </span>
            </button>
          </div>
        </div>

        {/* Telemetry Metrics */}
        <div className="grid grid-cols-3 gap-3 lg:col-span-5">
          <div className="surface-card flex flex-col justify-between rounded-2xl p-4">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Bank Soal
            </p>
            <div className="mt-2">
              <p className="font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {catalog.totalMC}
              </p>
              <p className="font-mono text-[11px] text-[var(--text-secondary)]">
                PG + {catalog.totalEssays} Esai
              </p>
            </div>
          </div>

          <div className="surface-card flex flex-col justify-between rounded-2xl p-4">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Rata-Rata
            </p>
            <div className="mt-2">
              <p className="font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {globalSummary.avgScore !== null ? globalSummary.avgScore : '—'}
              </p>
              <p className="font-mono text-[11px] text-[var(--text-secondary)]">
                {globalSummary.totalAttempts} sesi selesai
              </p>
            </div>
          </div>

          <div className="surface-card flex flex-col justify-between rounded-2xl p-4">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Target A (≥80)
            </p>
            <div className="mt-2">
              <p className="font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {globalSummary.passedCourses}/{catalog.totalPackages}
              </p>
              <p className="font-mono text-[11px] text-[var(--text-secondary)]">paket siap</p>
            </div>
          </div>
        </div>
      </section>

      {/* Panel Riwayat Percobaan (Collapsible) */}
      {showHistory && (
        <section className="surface-card rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Riwayat Skor Latihan Tersimpan (Browser Lokal)
              </h3>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Hapus seluruh riwayat skor latihan?')) {
                    setHistory(clearQuizHistory());
                    onNotify?.('Riwayat skor telah dibersihkan.', 'info');
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hapus Riwayat</span>
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <p className="mt-3 text-xs text-[var(--text-secondary)]">
              Belum ada riwayat skor. Mulai salah satu simulasi mata kuliah di bawah untuk merekam skor Anda!
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    <th className="py-2 pr-3">Mata Kuliah</th>
                    <th className="px-3 py-2">Mode</th>
                    <th className="px-3 py-2">Skor</th>
                    <th className="px-3 py-2">Benar / Poin</th>
                    <th className="px-3 py-2">Durasi</th>
                    <th className="py-2 pl-3 text-right">Waktu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {history.slice(0, 12).map((h) => {
                    const g = calculateUTGrade(h.score);
                    return (
                      <tr key={h.id}>
                        <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">
                          <span className="mr-1.5 font-mono font-bold text-lab-600 dark:text-lab-400">
                            {h.packageCode}
                          </span>
                          <span className="hidden sm:inline">{h.packageTitle}</span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                          {h.mode === 'essay'
                            ? 'Esai / BJU'
                            : h.mode === 'pg_practice'
                              ? 'Latihan PG'
                              : 'Ujian CBT'}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${g.badgeClass}`}>
                            {h.score} ({g.grade})
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {h.correct}/{h.total}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {formatDurationHuman(h.durationSec)}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {formatModifiedDate(h.timestamp)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Bento Grid 8 Kartu Mata Kuliah */}
      <section aria-label="Daftar paket mata kuliah UAS">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {catalog.packages.map((pkg) => {
            const stat = packageStats[pkg.id];
            const isSpecialEssay = pkg.examType === 'esai_uolp';
            const isBusy = loadingPkgId === pkg.id;
            const bestGrade = stat ? calculateUTGrade(stat.bestScore) : null;

            return (
              <article
                key={pkg.id}
                className={`surface-card flex flex-col justify-between rounded-2xl p-5 transition duration-150 hover:shadow-hover ${
                  isSpecialEssay
                    ? 'border-amber-500/40 bg-gradient-to-br from-amber-500/[0.06] via-[var(--bg-surface)] to-[var(--bg-surface)]'
                    : ''
                }`}
              >
                <div>
                  {/* Top Badges */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider ${
                          isSpecialEssay
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            : 'border-lab-500/30 bg-lab-500/10 text-lab-700 dark:text-lab-300'
                        }`}
                      >
                        {pkg.code}
                        {pkg.altCode ? ` / ${pkg.altCode}` : ''}
                      </span>
                      <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
                        {pkg.sks}
                      </span>
                    </div>

                    {bestGrade ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${bestGrade.badgeClass}`}
                        title={`Skor terbaik dari ${stat.attempts} kali latihan`}
                      >
                        {stat.bestScore >= 80 && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                        <span>
                          {stat.bestScore} ({bestGrade.grade})
                        </span>
                      </span>
                    ) : (
                      <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                        Belum dicoba
                      </span>
                    )}
                  </div>

                  <h3 className="mt-3 font-display text-base font-bold leading-snug text-[var(--text-primary)]">
                    {pkg.title}
                  </h3>

                  {pkg.schedule && (
                    <p className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>{pkg.schedule}</span>
                    </p>
                  )}

                  {/* Metadata Chips */}
                  <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    {pkg.mcCount > 0 && (
                      <span className="rounded-lg bg-[var(--bg-elevated)] px-2 py-1">
                        {pkg.mcCount} Pilihan Ganda
                      </span>
                    )}
                    {pkg.essayCount > 0 && (
                      <span className="rounded-lg bg-[var(--bg-elevated)] px-2 py-1">
                        {pkg.essayCount} Esai / Studi Kasus
                      </span>
                    )}
                    <span className="rounded-lg bg-[var(--bg-elevated)] px-2 py-1">
                      {pkg.cheatSheetCount} {isSpecialEssay ? 'Diagram BJU' : 'Cheat Sheet'}
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="mt-5 space-y-2 border-t border-[var(--border-subtle)] pt-4">
                  {pkg.mcCount > 0 ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openMcqSetup(pkg)}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-lab-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-lab-700 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
                    >
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Mulai Simulasi Pilihan Ganda</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEssaySession(pkg)}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                    >
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Mulai Simulasi 15 Esai UOLP (/E)</span>
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    {pkg.mcCount > 0 && pkg.essayCount > 0 && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEssaySession(pkg)}
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-amber-500/45 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
                      >
                        <FileEdit className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                        <span>Esai ({pkg.essayCount})</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openCheatSheet(pkg, 'catalog')}
                      className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-lab-500/45 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500 ${
                        pkg.mcCount === 0 ? 'col-span-2' : ''
                      }`}
                    >
                      <BookOpen className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
                      <span>{isSpecialEssay ? 'Contekan 8 Diagram BJU' : 'Cheat Sheet'}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
