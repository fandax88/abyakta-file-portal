import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  Bar,
  BarChart,
  PieChart,
  Pie,
  Cell,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  Calendar,
  ArrowUpDown,
  Printer,
  Share2,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Activity,
  ShieldCheck,
  Clock,
  FileBarChart2,
  TrendingUp,
  Layers,
  Trash2,
  Server,
  Video,
  HardDrive,
} from 'lucide-react';
import {
  computeAnalyticsBundle,
  computeInfraAnalytics,
  exportFilteredHistoryCsv,
  filterAndSortHistory,
  filterAndSortInfraHistory,
  getPresetDateRange,
} from '../../utils/monitorApi.js';
import { formatModifiedDate } from '../../utils/fileHelpers.js';

function ChartTooltipCard({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 p-3 text-xs shadow-xl backdrop-blur-md">
      <p className="mb-1.5 font-mono text-[11px] font-bold text-[var(--text-primary)]">{label}</p>
      <div className="space-y-1 font-mono text-[11px]">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color || entry.fill }}
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-bold text-[var(--text-primary)] tabular-nums">
              {entry.value}
              {entry.unit || ''}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MonitorAnalyticsView({
  mode, // 'analytics' | 'client'
  domains,
  reports,
  historyRecords,
  infraData,
  fromDate,
  toDate,
  domainFilter,
  sortBy,
  onChangeDateRange,
  onChangeDomainFilter,
  onChangeSortBy,
  onScanNow,
  onCopyShareLink,
  onClearHistory,
  isEditor,
  isScanning,
}) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [visibleLogs, setVisibleLogs] = useState(30);
  const [activePreset, setActivePreset] = useState('30d');

  const isClientPov = mode === 'client';

  const filteredRecords = useMemo(
    () =>
      filterAndSortHistory(historyRecords, {
        fromDate,
        toDate,
        domainFilter,
        statusFilter,
        sortBy,
      }),
    [historyRecords, fromDate, toDate, domainFilter, statusFilter, sortBy]
  );

  const analytics = useMemo(
    () => computeAnalyticsBundle(filteredRecords, domains, reports),
    [filteredRecords, domains, reports]
  );

  // Ringkasan Infrastruktur & CCTV untuk Laporan Klien (selalu bebas IP internal)
  const infraClientSummary = useMemo(() => {
    if (!infraData?.latest && !(infraData?.history?.length > 0)) return null;
    const filteredInfra = filterAndSortInfraHistory(infraData.history || [], {
      fromDate,
      toDate,
      sortBy: 'timestamp_desc',
    });
    return computeInfraAnalytics(filteredInfra, infraData.latest || null);
  }, [infraData, fromDate, toDate]);

  const {
    slaSummary,
    incidents,
    dailySlaSeries,
    latencySeries,
    statusDistribution,
    domainComparison,
    serviceQualityRadar,
    expiryTimeline,
  } = analytics;

  const applyPreset = (presetKey) => {
    setActivePreset(presetKey);
    const { from, to } = getPresetDateRange(presetKey);
    onChangeDateRange(from, to);
  };

  const periodLabel =
    fromDate && toDate
      ? `${fromDate} s/d ${toDate}`
      : fromDate
        ? `Sejak ${fromDate}`
        : toDate
          ? `Hingga ${toDate}`
          : 'Seluruh Periode Tercatat';

  const slaVerdict =
    slaSummary.slaUptimePct === null
      ? {
        title: 'Belum Ada Data Pengecekan pada Rentang Tanggal Ini',
        desc: 'Silakan jalankan pemindaian domain atau perluas rentang tanggal laporan.',
        tone: 'neutral',
      }
      : slaSummary.slaUptimePct >= 99.5 && slaSummary.downChecks === 0
        ? {
          title: 'Status Layanan: Sangat Optimal (Memenuhi Target SLA)',
          desc: `Seluruh layanan beroperasi stabil dengan tingkat ketersediaan ${slaSummary.slaUptimePct}% dan rata-rata waktu respons ${slaSummary.avgLatency ?? '—'} ms tanpa downtime.`,
          tone: 'emerald',
        }
        : slaSummary.slaUptimePct >= 95
          ? {
            title: 'Status Layanan: Beroperasi Baik dengan Catatan Perhatian',
            desc: `Tingkat ketersediaan ${slaSummary.slaUptimePct}% dengan ${slaSummary.incidentCount} kejadian warning/insiden yang perlu ditindaklanjuti.`,
            tone: 'amber',
          }
          : {
            title: 'Status Layanan: Terdeteksi Gangguan Signifikan',
            desc: `Tingkat ketersediaan turun ke ${slaSummary.slaUptimePct}% (${slaSummary.downChecks} pengecekan DOWN). Evaluasi segera diperlukan.`,
            tone: 'rose',
          };

  return (
    <div className="space-y-4">
      {/* Executive Client Report Header Banner (Tampil menonjol di Mode Laporan Klien & saat Print PDF) */}
      {isClientPov && (
        <section className="surface-card print-avoid-break rounded-2xl border-lab-500/30 bg-gradient-to-br from-lab-600/[0.08] via-[var(--bg-surface)] to-emerald-500/[0.05] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-lab-500/30 bg-lab-500/12 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-lab-700 dark:text-lab-300">
                <FileBarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Service Level &amp; Uptime Report — Client View</span>
              </div>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                Laporan Kesehatan Layanan Digital
                {domainFilter !== 'all' ? ` — ${domainFilter}` : ''}
              </h2>
              <p className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                Periode Laporan: <strong className="text-[var(--text-primary)]">{periodLabel}</strong> • Dicetak/Diakses:{' '}
                {formatModifiedDate(new Date().toISOString())}
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onCopyShareLink}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                <Share2 className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
                <span>Salin Link Laporan Klien</span>
              </button>
              <button
                type="button"
                onClick={() => exportFilteredHistoryCsv(filteredRecords, { fromDate, toDate, domainFilter })}
                disabled={filteredRecords.length === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>CSV Periode</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-lab-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-lab-700"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cetak / Simpan PDF</span>
              </button>
            </div>
          </div>

          {/* Executive SLA Verdict Box */}
          <div
            className={`mt-4 flex items-start gap-3 rounded-xl border p-3.5 text-xs ${slaVerdict.tone === 'emerald'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
              : slaVerdict.tone === 'amber'
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                : slaVerdict.tone === 'rose'
                  ? 'border-rose-500/35 bg-rose-500/10 text-rose-900 dark:text-rose-200'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)]'
              }`}
          >
            {slaVerdict.tone === 'emerald' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
            ) : slaVerdict.tone === 'amber' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            ) : slaVerdict.tone === 'rose' ? (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
            ) : (
              <Activity className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <div>
              <p className="font-display font-bold">{slaVerdict.title}</p>
              <p className="mt-0.5 opacity-90">{slaVerdict.desc}</p>
            </div>
          </div>
        </section>
      )}

      {/* Filter Rentang Tanggal (Dari Tanggal -> Sampai Tanggal) + Sortir Data */}
      <section className="no-print surface-card rounded-2xl p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          {/* Date Pickers + Presets */}
          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label
                htmlFor="filter-from-date"
                className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Dari Tanggal
              </label>
              <div className="relative mt-1">
                <Calendar
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  id="filter-from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setActivePreset('custom');
                    onChangeDateRange(e.target.value, toDate);
                  }}
                  className="h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 pl-8 pr-2.5 font-mono text-xs text-[var(--text-primary)] focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="filter-to-date"
                className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Sampai Tanggal
              </label>
              <div className="relative mt-1">
                <Calendar
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  id="filter-to-date"
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setActivePreset('custom');
                    onChangeDateRange(fromDate, e.target.value);
                  }}
                  className="h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 pl-8 pr-2.5 font-mono text-xs text-[var(--text-primary)] focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Preset rentang tanggal">
              {[
                { key: 'today', label: 'Hari Ini' },
                { key: '7d', label: '7 Hari' },
                { key: '30d', label: '30 Hari' },
                { key: '90d', label: '90 Hari' },
                { key: 'all', label: 'Semua' },
              ].map((pr) => (
                <button
                  key={pr.key}
                  type="button"
                  onClick={() => applyPreset(pr.key)}
                  aria-pressed={activePreset === pr.key}
                  className={`h-9 rounded-xl border px-2.5 text-xs font-semibold transition ${activePreset === pr.key
                    ? 'border-lab-600 bg-lab-600 text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                >
                  {pr.label}
                </button>
              ))}
            </div>
          </div>

          {/* Domain Scope + Sort Selector + Export */}
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label
                htmlFor="filter-domain-select"
                className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Layanan / Domain
              </label>
              <select
                id="filter-domain-select"
                value={domainFilter}
                onChange={(e) => onChangeDomainFilter(e.target.value)}
                className="mt-1 h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 px-3 font-mono text-xs font-medium text-[var(--text-primary)] focus:border-lab-500 focus:outline-none"
              >
                <option value="all">Semua Domain ({domains.length})</option>
                {domains.map((d) => (
                  <option key={d.domain} value={d.domain}>
                    {d.domain}
                    {d.label ? ` — ${d.label}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="sort-history-select"
                className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Urutkan Data
              </label>
              <div className="relative mt-1">
                <ArrowUpDown
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <select
                  id="sort-history-select"
                  value={sortBy}
                  onChange={(e) => onChangeSortBy(e.target.value)}
                  className="h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 pl-8 pr-3 text-xs font-medium text-[var(--text-primary)] focus:border-lab-500 focus:outline-none"
                >
                  <option value="timestamp_desc">Tanggal: Terbaru → Terlama</option>
                  <option value="timestamp_asc">Tanggal: Terlama → Terbaru</option>
                  <option value="latency_desc">Latency: Tertinggi → Terendah</option>
                  <option value="latency_asc">Latency: Terendah → Tertinggi</option>
                  <option value="health_asc">Health Score: Terendah → Tertinggi</option>
                  <option value="health_desc">Health Score: Tertinggi → Terendah</option>
                  <option value="status_severity">Status: Gangguan / Down Dulu</option>
                  <option value="domain_asc">Nama Domain (A → Z)</option>
                </select>
              </div>
            </div>

            {!isClientPov && (
              <button
                type="button"
                onClick={() => exportFilteredHistoryCsv(filteredRecords, { fromDate, toDate, domainFilter })}
                disabled={filteredRecords.length === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ekspor CSV</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 4 Kartu KPI SLA Utama */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="surface-card print-avoid-break rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              SLA Uptime Periode
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums sm:text-3xl">
            {slaSummary.slaUptimePct !== null ? `${slaSummary.slaUptimePct}%` : '—'}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
            {slaSummary.totalChecks} pengecekan • {slaSummary.downChecks} down
          </p>
        </div>

        <div className="surface-card print-avoid-break rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Kecepatan (Avg / P95)
            </span>
            <Clock className="h-4 w-4 text-lab-500" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums sm:text-3xl">
            {slaSummary.avgLatency !== null ? `${slaSummary.avgLatency} ms` : '—'}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
            P95: {slaSummary.p95Latency ?? '—'} ms • Min/Max: {slaSummary.minLatency ?? '—'}/{slaSummary.maxLatency ?? '—'} ms
          </p>
        </div>

        <div className="surface-card print-avoid-break rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Rata-Rata Health &amp; Sec
            </span>
            <ShieldCheck className="h-4 w-4 text-sky-500" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums sm:text-3xl">
            {slaSummary.totalChecks > 0 ? `${slaSummary.avgHealthScore}/100` : '—'}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
            Security Headers: {slaSummary.avgSecurityScore}/100 • Email: {slaSummary.avgEmailScore}/100
          </p>
        </div>

        <div className="surface-card print-avoid-break rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Total Insiden / Warning
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${slaSummary.incidentCount > 0 ? 'text-amber-500' : 'text-emerald-500'}`}
              aria-hidden="true"
            />
          </div>
          <p
            className={`mt-2 font-display text-2xl font-bold tabular-nums sm:text-3xl ${slaSummary.downChecks > 0
              ? 'text-rose-600 dark:text-rose-400'
              : slaSummary.warningChecks > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
              }`}
          >
            {slaSummary.incidentCount}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
            {slaSummary.warningChecks} warning • {slaSummary.downChecks} gangguan kritis
          </p>
        </div>
      </section>

      {/* Jika belum ada data riwayat pada periode ini */}
      {filteredRecords.length === 0 ? (
        <div className="surface-card rounded-2xl px-6 py-14 text-center">
          <FileBarChart2 className="mx-auto h-8 w-8 text-[var(--text-secondary)]" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-bold text-[var(--text-primary)]">
            Belum Ada Log Pengecekan pada Periode {periodLabel}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-[var(--text-secondary)]">
            Setiap kali Anda menjalankan <strong>Scan Semua</strong> atau <strong>Inspeksi Cepat</strong>, data akan terekam otomatis ke grafik riwayat ini (dan tersinkron ke Cloud jika Editor Mode aktif).
          </p>
          {domains.length > 0 && (
            <button
              type="button"
              disabled={isScanning}
              onClick={onScanNow}
              className="no-print mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-lab-600 px-4 text-xs font-semibold text-white hover:bg-lab-700 disabled:opacity-50"
            >
              <Activity className="h-4 w-4" aria-hidden="true" />
              <span>Rekam Data Scan Sekarang ({domains.length} Domain)</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Statuspage-style Daily Heartbeat Strip */}
          {dailySlaSeries.length > 0 && (
            <section className="surface-card print-avoid-break rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                    Pita Ketersediaan Harian (Uptime Heartbeat)
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Visualisasi status harian layanan selama {dailySlaSeries.length} hari tercatat pada periode {periodLabel}.
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {slaSummary.slaUptimePct}% Uptime
                </span>
              </div>

              <div className="mt-3.5 flex items-end gap-1 overflow-x-auto pb-1">
                {dailySlaSeries.map((day) => {
                  const barColor =
                    day.down > 0
                      ? 'bg-rose-500 hover:bg-rose-400'
                      : day.warning > 0
                        ? 'bg-amber-500 hover:bg-amber-400'
                        : 'bg-emerald-500 hover:bg-emerald-400';
                  return (
                    <div
                      key={day.date}
                      title={`${day.date} • Uptime ${day.uptimePct}% (${day.online} OK, ${day.warning} Warn, ${day.down} Down) • Avg ${day.avgLatency} ms`}
                      className={`h-9 min-w-[10px] flex-1 rounded-sm transition ${barColor}`}
                    />
                  );
                })}
              </div>

              <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-[var(--text-secondary)]">
                <span>{dailySlaSeries[0]?.shortDate}</span>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" /> Normal
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-amber-500" /> Warning
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-500" /> Down
                  </span>
                </div>
                <span>{dailySlaSeries[dailySlaSeries.length - 1]?.shortDate}</span>
              </div>
            </section>
          )}

          {/* ROW GRAFIK 1: Tren Latency (TTFB) + Donut Distribusi Status */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Chart 1: Latency TTFB & Health Score Trend */}
            <div className="surface-card print-avoid-break rounded-2xl p-5 lg:col-span-8">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                    <TrendingUp className="h-4 w-4 text-lab-500" aria-hidden="true" />
                    <span>Grafik Tren Waktu Respons (Latency TTFB) &amp; Health Score</span>
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Pemantauan kronologis kecepatan respon server (ms) disertai garis ambang rata-rata.
                  </p>
                </div>
                {slaSummary.avgLatency !== null && (
                  <span className="rounded-lg bg-lab-500/12 px-2.5 py-1 font-mono text-[11px] font-bold text-lab-700 dark:text-lab-300 tabular-nums">
                    Avg: {slaSummary.avgLatency} ms • P95: {slaSummary.p95Latency} ms
                  </span>
                )}
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={latencySeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="latencyAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--border-subtle)' }}
                      minTickGap={24}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                      tickLine={false}
                      axisLine={false}
                      unit="ms"
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, 100]}
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<ChartTooltipCard />} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    {slaSummary.avgLatency !== null && (
                      <ReferenceLine
                        yAxisId="left"
                        y={slaSummary.avgLatency}
                        stroke="#f59e0b"
                        strokeDasharray="4 4"
                        label={{
                          value: `Avg ${slaSummary.avgLatency}ms`,
                          position: 'insideTopRight',
                          fill: '#f59e0b',
                          fontSize: 10,
                        }}
                      />
                    )}
                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey="latencyMs"
                      name="Latency TTFB"
                      unit=" ms"
                      stroke="#3b82f6"
                      strokeWidth={2}
                      fill="url(#latencyAreaGrad)"
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="healthScore"
                      name="Health Score"
                      unit="/100"
                      stroke="#10b981"
                      strokeWidth={2}
                      dot={{ r: 2.5 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 3: Donut Distribusi Status */}
            <div className="surface-card print-avoid-break flex flex-col justify-between rounded-2xl p-5 lg:col-span-4">
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Distribusi Status Pengecekan
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Proporsi hasil pemantauan pada rentang tanggal terpilih.
                </p>
              </div>

              <div className="relative h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusDistribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={82}
                      paddingAngle={3}
                    >
                      {statusDistribution.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltipCard />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                    {slaSummary.slaUptimePct}%
                  </span>
                  <span className="font-mono text-[10px] uppercase text-[var(--text-secondary)]">
                    SLA Uptime
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3 font-mono text-[11px]">
                {statusDistribution.map((item) => (
                  <div key={item.key} className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                      <span>{item.name}</span>
                    </span>
                    <span className="font-bold text-[var(--text-primary)] tabular-nums">
                      {item.value} ({Math.round((item.value / slaSummary.totalChecks) * 100)}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ROW GRAFIK 2: Rekap Harian Online/Warning/Down + Radar Kualitas Layanan 6 Dimensi */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Chart 2: Daily Stacked Status + Uptime % Line */}
            <div className="surface-card print-avoid-break rounded-2xl p-5 lg:col-span-7">
              <div className="mb-4">
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Grafik Volume Pengecekan Harian &amp; SLA Uptime (%)
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Jumlah status Online, Warning, dan Down per hari beserta garis persentase ketersediaan.
                </p>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={dailySlaSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--border-subtle)' }}
                    />
                    <YAxis
                      yAxisId="left"
                      allowDecimals={false}
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, 100]}
                      unit="%"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<ChartTooltipCard />} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar yAxisId="left" dataKey="online" stackId="a" name="Online" fill="#10b981" radius={[0, 0, 0, 0]} />
                    <Bar yAxisId="left" dataKey="warning" stackId="a" name="Warning" fill="#f59e0b" />
                    <Bar yAxisId="left" dataKey="down" stackId="a" name="Down" fill="#ef4444" radius={[4, 4, 0, 0]} />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="uptimePct"
                      name="Uptime SLA"
                      unit="%"
                      stroke="#3b82f6"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 5: Radar 6 Dimensi Kualitas Layanan */}
            <div className="surface-card print-avoid-break rounded-2xl p-5 lg:col-span-5">
              <div className="mb-2">
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Radar Kualitas Layanan 6 Dimensi
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Evaluasi komprehensif: Uptime, Kecepatan, Security Headers, SSL, Email Auth, dan HTTPS.
                </p>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={serviceQualityRadar} cx="50%" cy="50%" outerRadius="72%">
                    <PolarGrid stroke="var(--border-subtle)" />
                    <PolarAngleAxis
                      dataKey="metric"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                    />
                    <PolarRadiusAxis
                      angle={30}
                      domain={[0, 100]}
                      tick={{ fontSize: 9, fill: 'var(--text-secondary)' }}
                    />
                    <Radar
                      name="Skor Layanan"
                      dataKey="score"
                      stroke="#2563eb"
                      fill="#3b82f6"
                      fillOpacity={0.28}
                      strokeWidth={2}
                    />
                    <Tooltip content={<ChartTooltipCard />} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* ROW GRAFIK 3: Perbandingan Antar Domain + Timeline Sisa Masa SSL & Domain */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Chart 4: Perbandingan Avg Latency & Health Score per Domain */}
            <div className="surface-card print-avoid-break rounded-2xl p-5 lg:col-span-6">
              <div className="mb-4">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                  <Layers className="h-4 w-4 text-sky-500" aria-hidden="true" />
                  <span>Perbandingan Latency &amp; Health Score Antar Domain</span>
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Membandingkan performa rata-rata tiap layanan pada rentang tanggal terpilih.
                </p>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={domainComparison}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 10, fill: 'var(--text-secondary)' }} />
                    <YAxis
                      type="category"
                      dataKey="domain"
                      width={130}
                      tick={{ fontSize: 10, fill: 'var(--text-primary)' }}
                    />
                    <Tooltip content={<ChartTooltipCard />} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                    <Bar dataKey="avgHealthScore" name="Health Score" unit="/100" fill="#10b981" radius={[0, 4, 4, 0]} />
                    <Bar dataKey="avgLatency" name="Avg Latency" unit=" ms" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 6: Jadwal Masa Berlaku SSL & Registrasi Domain */}
            <div className="surface-card print-avoid-break rounded-2xl p-5 lg:col-span-6">
              <div className="mb-4">
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Sisa Masa Berlaku SSL &amp; Registrasi Domain (Hari)
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Pemantauan perpanjangan sertifikat SSL dan registrasi RDAP (garis peringatan 30 hari).
                </p>
              </div>

              {expiryTimeline.length === 0 ? (
                <div className="flex h-64 items-center justify-center text-xs text-[var(--text-secondary)]">
                  Belum ada data sisa masa berlaku SSL/RDAP.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={expiryTimeline}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 10, fill: 'var(--text-secondary)' }} unit="h" />
                      <YAxis
                        type="category"
                        dataKey="domain"
                        width={130}
                        tick={{ fontSize: 10, fill: 'var(--text-primary)' }}
                      />
                      <Tooltip content={<ChartTooltipCard />} />
                      <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                      <ReferenceLine x={30} stroke="#f59e0b" strokeDasharray="4 4" />
                      <Bar dataKey="sslDays" name="Sisa SSL" unit=" hari" fill="#8b5cf6" radius={[0, 4, 4, 0]} />
                      <Bar dataKey="domainDays" name="Sisa Domain (RDAP)" unit=" hari" fill="#06b6d4" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </section>

          {/* Ringkasan SLA Per Layanan (Sangat Berguna untuk Laporan Klien) */}
          <section className="surface-card print-avoid-break overflow-hidden rounded-2xl">
            <div className="border-b border-[var(--border-subtle)] p-4 sm:px-5">
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Ringkasan SLA &amp; Performa per Layanan ({domainComparison.length} Domain)
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Rekapitulasi ketersediaan, rata-rata waktu respons, skor kesehatan, serta masa aktif SSL/Domain.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    <th className="py-3 pl-5 pr-3">Layanan / Domain</th>
                    <th className="px-3 py-3">SLA Uptime</th>
                    <th className="px-3 py-3">Avg Latency</th>
                    <th className="px-3 py-3">Avg Health</th>
                    <th className="px-3 py-3">Cek (OK/W/D)</th>
                    <th className="py-3 pl-3 pr-5 text-right">SSL / Domain Exp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono tabular-nums">
                  {domainComparison.map((row) => (
                    <tr key={row.domain}>
                      <td className="py-3 pl-5 pr-3 font-sans">
                        <p className="font-mono font-bold text-[var(--text-primary)]">{row.domain}</p>
                        {row.label && (
                          <p className="text-[11px] text-[var(--text-secondary)]">{row.label}</p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${row.uptimePct >= 99
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : row.uptimePct >= 95
                              ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300'
                              : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                            }`}
                        >
                          {row.uptimePct}%
                        </span>
                      </td>
                      <td className="px-3 py-3 text-[var(--text-primary)]">{row.avgLatency} ms</td>
                      <td className="px-3 py-3 font-bold text-[var(--text-primary)]">
                        {row.avgHealthScore}/100
                      </td>
                      <td className="px-3 py-3 text-[11px] text-[var(--text-secondary)]">
                        <span className="text-emerald-600 dark:text-emerald-400">{row.online}</span> /{' '}
                        <span className="text-amber-600 dark:text-amber-400">{row.warning}</span> /{' '}
                        <span className="text-rose-600 dark:text-rose-400">{row.down}</span>
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right text-[11px] text-[var(--text-secondary)]">
                        SSL: <strong className="text-[var(--text-primary)]">{row.sslDays ?? '—'}h</strong> • Dom:{' '}
                        <strong className="text-[var(--text-primary)]">{row.domainDays ?? '—'}h</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Ringkasan Kesehatan Infrastruktur Lokal & CCTV (Khusus Laporan Klien & Print PDF — Tanpa IP Internal) */}
          {isClientPov && infraClientSummary && (
            <section className="surface-card print-avoid-break overflow-hidden rounded-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] p-4 sm:px-5">
                <div>
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                    <Server className="h-4 w-4 text-lab-500" aria-hidden="true" />
                    <span>Ringkasan Kesehatan Infrastruktur Jaringan &amp; CCTV (D-ViewCam)</span>
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Status ketersediaan perangkat lokal &amp; sistem rekaman periode {periodLabel} (alamat IP internal
                    disembunyikan demi keamanan).
                  </p>
                </div>
                <span
                  className={`rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${infraData?.agentOnline
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                    }`}
                >
                  {infraData?.agentOnline ? 'Agen Lokal Online' : 'Agen Lokal Offline'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/30 p-4 sm:grid-cols-4 sm:px-5">
                <div>
                  <span className="font-mono text-[10px] uppercase text-[var(--text-secondary)]">
                    Server &amp; Router Aktif
                  </span>
                  <p className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
                    {infraClientSummary.summary.latestServersUp}/{infraClientSummary.summary.latestServersTotal}
                    <span className="ml-1.5 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      ({infraClientSummary.summary.overallServerSlaPct ?? '—'}% SLA)
                    </span>
                  </p>
                </div>
                <div>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--text-secondary)]">
                    <Video className="h-3 w-3" aria-hidden="true" />
                    Rekaman CCTV
                  </span>
                  <p
                    className={`mt-1 font-display text-lg font-bold tabular-nums ${infraClientSummary.summary.latestCctvStatus === 'RECORDING'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                      }`}
                  >
                    {infraClientSummary.summary.latestCctvStatus}
                    <span className="ml-1.5 font-mono text-xs font-semibold text-[var(--text-secondary)]">
                      ({infraClientSummary.summary.overallCctvSlaPct ?? '—'}%)
                    </span>
                  </p>
                </div>
                <div>
                  <span className="font-mono text-[10px] uppercase text-[var(--text-secondary)]">
                    Rata-Rata Ping Lokal
                  </span>
                  <p className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
                    {infraClientSummary.summary.avgPingMs !== null
                      ? `${infraClientSummary.summary.avgPingMs} ms`
                      : '—'}
                  </p>
                </div>
                <div>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--text-secondary)]">
                    <HardDrive className="h-3 w-3" aria-hidden="true" />
                    Free Storage CCTV
                  </span>
                  <p className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
                    {infraClientSummary.summary.totalFreeGb !== null
                      ? `${infraClientSummary.summary.totalFreeGb} GB`
                      : '—'}
                  </p>
                </div>
              </div>

              {infraClientSummary.serverStats.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                        <th className="py-2.5 pl-5 pr-3">Nama Perangkat / Infrastruktur</th>
                        <th className="px-3 py-2.5">Status Saat Ini</th>
                        <th className="px-3 py-2.5">Rata-Rata Ping</th>
                        <th className="py-2.5 pl-3 pr-5 text-right">SLA Periode</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px] tabular-nums">
                      {infraClientSummary.serverStats.map((srv) => (
                        <tr key={srv.name}>
                          <td className="py-2.5 pl-5 pr-3 font-sans font-semibold text-[var(--text-primary)]">
                            {srv.name}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${srv.latestStatus === 'UP'
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                }`}
                            >
                              {srv.latestStatus || 'N/A'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-[var(--text-primary)]">
                            {srv.avgLatencyMs !== null ? `${srv.avgLatencyMs} ms` : '—'}
                          </td>
                          <td className="py-2.5 pl-3 pr-5 text-right font-bold text-[var(--text-primary)]">
                            {srv.uptimePct !== null ? `${srv.uptimePct}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Tabel Riwayat Pengecekan Detail / Log Insiden */}
          <section className="surface-card overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] p-4 sm:px-5">
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  {isClientPov
                    ? `Log Riwayat Pemantauan & Insiden (${filteredRecords.length} entri)`
                    : `Log Riwayat Pengecekan Terurut (${filteredRecords.length} entri)`}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Data periode {periodLabel} sesuai urutan pilihan Anda.
                </p>
              </div>

              <div className="no-print flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'all', label: 'Semua' },
                  { key: 'down', label: `Down (${slaSummary.downChecks})` },
                  { key: 'warning', label: `Warning (${slaSummary.warningChecks})` },
                  { key: 'online', label: `Online (${slaSummary.onlineChecks})` },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setStatusFilter(f.key)}
                    aria-pressed={statusFilter === f.key}
                    className={`h-7 rounded-lg border px-2.5 text-[11px] font-semibold transition ${statusFilter === f.key
                      ? 'border-lab-600 bg-lab-600 text-white'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)]'
                      }`}
                  >
                    {f.label}
                  </button>
                ))}

                {isEditor && !isClientPov && historyRecords.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Hapus seluruh log riwayat pemantauan lokal & Cloud?')) {
                        onClearHistory();
                      }
                    }}
                    className="ml-1 inline-flex h-7 items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>Reset Log</span>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    <th className="py-3 pl-5 pr-3">Waktu</th>
                    <th className="px-3 py-3">Domain</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">HTTP / Latency</th>
                    <th className="px-3 py-3">Health / Sec</th>
                    <th className="py-3 pl-3 pr-5">Catatan / Insiden</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px] tabular-nums">
                  {filteredRecords.slice(0, visibleLogs).map((rec) => (
                    <tr key={rec.id} className="hover:bg-[var(--bg-elevated)]/40">
                      <td className="whitespace-nowrap py-2.5 pl-5 pr-3 text-[var(--text-secondary)]">
                        {formatModifiedDate(rec.timestamp)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-bold text-[var(--text-primary)]">
                        {rec.domain}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${rec.overallStatus === 'online'
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : rec.overallStatus === 'warning'
                              ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300'
                              : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                            }`}
                        >
                          {rec.overallStatus}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[var(--text-primary)]">
                        {rec.httpStatus ? `HTTP ${rec.httpStatus}` : 'ERR'} •{' '}
                        {rec.latencyMs !== null ? `${rec.latencyMs} ms` : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[var(--text-secondary)]">
                        <strong className="text-[var(--text-primary)]">{rec.healthScore}</strong>/100 • Sec{' '}
                        {rec.securityGrade}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 font-sans text-[11px] text-[var(--text-secondary)]">
                        {rec.incidentSummary || (rec.overallStatus === 'online' ? 'Layanan normal' : '—')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {filteredRecords.length > visibleLogs && (
              <div className="no-print border-t border-[var(--border-subtle)] p-3 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLogs((n) => n + 50)}
                  className="inline-flex h-8 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-lab-500/40"
                >
                  Tampilkan Lebih Banyak ({filteredRecords.length - visibleLogs} tersisa)
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
