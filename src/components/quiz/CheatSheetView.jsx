import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Search,
  X,
  BookOpen,
  Eye,
  EyeOff,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';

export default function CheatSheetView({ pkg, onBack, onStartMcq, onStartEssay }) {
  const [query, setQuery] = useState('');
  const [recallMode, setRecallMode] = useState(false);
  const [revealedIndices, setRevealedIndices] = useState(() => new Set());

  const items = pkg.cheatSheet || [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.map((item, idx) => ({ ...item, idx }));
    return items
      .map((item, idx) => ({ ...item, idx }))
      .filter(
        (item) =>
          item.topic.toLowerCase().includes(q) || item.content.toLowerCase().includes(q)
      );
  }, [items, query]);

  const toggleReveal = (idx) => {
    setRevealedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={onBack}
              className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
              aria-label="Kembali ke katalog UAS"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-lab-500/30 bg-lab-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-lab-700 dark:text-lab-300">
                  {pkg.code}
                  {pkg.altCode ? ` / ${pkg.altCode}` : ''}
                </span>
                <span className="font-mono text-xs text-[var(--text-secondary)]">
                  {items.length} Topik Intisari
                </span>
              </div>
              <h2 className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] sm:text-xl">
                {pkg.cheatSheetTitle || 'Cheat Sheet Hafalan Kilat'} — {pkg.title}
              </h2>
              {pkg.reference && (
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Acuan: {pkg.reference}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pkg.multipleChoice?.length > 0 && (
              <button
                type="button"
                onClick={onStartMcq}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-lab-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-lab-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mulai Simulasi PG</span>
              </button>
            )}
            {pkg.essays?.length > 0 && (
              <button
                type="button"
                onClick={onStartEssay}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-lab-500/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
              >
                <BookOpen className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                <span>Latihan Esai ({pkg.essays.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Active Recall Toggle */}
        <div className="mt-4 flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari istilah, rumus, teori, atau simbol diagram..."
              aria-label="Cari di dalam cheat sheet"
              className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 pl-9 pr-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500/25"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                aria-label="Bersihkan pencarian"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setRecallMode((prev) => !prev);
              setRevealedIndices(new Set());
            }}
            aria-pressed={recallMode}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500 ${
              recallMode
                ? 'border-violet-500/40 bg-violet-500/12 text-violet-700 dark:text-violet-300'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{recallMode ? 'Mode Active Recall Aktif' : 'Aktifkan Mode Hafalan (Active Recall)'}</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Cakupan / Strategi */}
      {pkg.summary && (
        <div className="surface-card rounded-2xl border-amber-500/25 bg-amber-500/[0.06] p-4 text-xs leading-relaxed text-[var(--text-primary)]">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            Catatan Cakupan &amp; Strategi Ujian
          </p>
          <p className="mt-1 text-[var(--text-secondary)]">{pkg.summary}</p>
        </div>
      )}

      {/* Cards Cheat Sheet */}
      {filtered.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center text-xs text-[var(--text-secondary)]">
          Tidak ditemukan topik dengan kata kunci &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((item) => {
            const isHidden = recallMode && !revealedIndices.has(item.idx);

            return (
              <article
                key={item.idx}
                className="surface-card flex flex-col justify-between rounded-2xl p-4 sm:p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-lg bg-lab-500/12 px-1.5 font-mono text-[11px] font-bold text-lab-700 dark:text-lab-300 tabular-nums">
                        {String(item.idx + 1).padStart(2, '0')}
                      </span>
                      <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                        {item.topic}
                      </h3>
                    </div>

                    {recallMode && (
                      <button
                        type="button"
                        onClick={() => toggleReveal(item.idx)}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        {isHidden ? (
                          <>
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            <span>Buka</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3" aria-hidden="true" />
                            <span>Tutup</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {isHidden ? (
                    <button
                      type="button"
                      onClick={() => toggleReveal(item.idx)}
                      className="mt-3 flex w-full items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 px-4 py-6 text-center text-xs font-medium text-[var(--text-secondary)] transition hover:border-lab-500/50 hover:text-[var(--text-primary)]"
                    >
                      Coba ingat konsep &amp; rumus topik ini terlebih dahulu, lalu klik untuk melihat jawaban
                    </button>
                  ) : (
                    <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-[13px] wrap-anywhere">
                      {item.content}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
