import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Server,
  FileBarChart2,
  Lock,
  ShieldCheck,
  Share2,
  Printer,
  Download,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Activity,
  Video,
  HardDrive,
  Clock,
  Wrench,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import InfraCctvView from './InfraCctvView.jsx';
import {
  clearCloudInfraHistory,
  computeInfraAnalytics,
  DEFAULT_INFRA_SETTINGS,
  exportInfraHistoryCsv,
  fetchCloudInfraTelemetry,
  filterAndSortInfraHistory,
  getPresetDateRange,
  normalizeInfraSettings,
  saveCloudInfraSettings,
} from '../../utils/monitorApi.js';
import { formatModifiedDate } from '../../utils/fileHelpers.js';

function ClientChartTooltip({ active, payload, label }) {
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

export default function ServerMonitorPortal({
  isEditor,
  editorToken,
  onOpenAuthModal,
  onAuthExpired,
  onNotify,
  onCopyText,
}) {
  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const defaultRange = useMemo(() => getPresetDateRange('30d'), []);

  // Sub-views khusus Monitoring Server: 'live' (Operasional & Grafik) | 'client' (Laporan Klien POV Client)
  const [subView, setSubView] = useState(() =>
    initialParams.get('view') === 'client' ? 'client' : 'live'
  );
  const [fromDate, setFromDate] = useState(() => initialParams.get('from') || defaultRange.from);
  const [toDate, setToDate] = useState(() => initialParams.get('to') || defaultRange.to);
  const [activePreset, setActivePreset] = useState('30d');

  const [infraData, setInfraData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [error, setError] = useState('');

  const infraSettings = useMemo(
    () => normalizeInfraSettings(infraData?.settings || DEFAULT_INFRA_SETTINGS),
    [infraData]
  );

  const syncServerUrl = useCallback((nextView, nextFrom, nextTo) => {
    const url = new URL(window.location.href);
    url.pathname = '/monitoring-server';
    url.searchParams.delete('tab');
    url.searchParams.delete('domain');
    if (nextView === 'client') {
      url.searchParams.set('view', 'client');
      if (nextFrom) url.searchParams.set('from', nextFrom);
      else url.searchParams.delete('from');
      if (nextTo) url.searchParams.set('to', nextTo);
      else url.searchParams.delete('to');
    } else {
      url.searchParams.delete('view');
      url.searchParams.delete('from');
      url.searchParams.delete('to');
    }
    window.history.replaceState({}, '', url.toString());
  }, []);

  const handleChangeSubView = (nextView) => {
    setSubView(nextView);
    syncServerUrl(nextView, fromDate, toDate);
  };

  const handleChangeDateRange = (nextFrom, nextTo) => {
    setFromDate(nextFrom);
    setToDate(nextTo);
    syncServerUrl(subView, nextFrom, nextTo);
  };

  const applyPreset = (presetKey) => {
    setActivePreset(presetKey);
    const { from, to } = getPresetDateRange(presetKey);
    handleChangeDateRange(from, to);
  };

  const loadInfraTelemetry = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const res = await fetchCloudInfraTelemetry({
          sort: 'desc',
          token: isEditor && editorToken ? editorToken : '',
        });
        setInfraData(res);
      } catch (err) {
        setError(err?.message || 'Gagal memuat data monitoring server & CCTV.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isEditor, editorToken]
  );

  useEffect(() => {
    loadInfraTelemetry();
  }, [loadInfraTelemetry]);

  // Auto-refresh ringan tiap 60 detik
  useEffect(() => {
    const timer = setInterval(() => {
      loadInfraTelemetry({ silent: true });
    }, 60_000);
    return () => clearInterval(timer);
  }, [loadInfraTelemetry]);

  const handleClearInfraHistory = async () => {
    if (!isEditor || !editorToken) {
      onOpenAuthModal?.();
      return;
    }
    try {
      await clearCloudInfraHistory(editorToken);
      await loadInfraTelemetry();
      onNotify?.('Seluruh riwayat telemetri server & CCTV telah dibersihkan.', 'info');
    } catch (err) {
      if (err?.status === 401) onAuthExpired?.();
      onNotify?.(`Gagal menghapus riwayat server: ${err.message}`, 'error');
    }
  };

  const handleUpdateSettings = async (nextSettings, successMessage = 'Pengaturan tampilan berhasil disimpan ke Cloud.') => {
    if (!isEditor || !editorToken) {
      onOpenAuthModal?.();
      onNotify?.('Masuk Editor Mode (Admin PIN) untuk mengatur Hide / Maintenance.', 'error');
      return;
    }
    const normalized = normalizeInfraSettings(nextSettings);
    const prevData = infraData;
    setSavingSettings(true);
    setInfraData((prev) => (prev ? { ...prev, settings: normalized } : prev));
    try {
      const res = await saveCloudInfraSettings(normalized, editorToken);
      setInfraData((prev) =>
        prev ? { ...prev, settings: normalizeInfraSettings(res.settings), updatedAt: res.updatedAt } : prev
      );
      onNotify?.(successMessage, 'success');
    } catch (err) {
      setInfraData(prevData);
      if (err?.status === 401) onAuthExpired?.();
      onNotify?.(`Gagal menyimpan pengaturan ke Cloud: ${err.message}`, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCopyClientReportLink = () => {
    const url = new URL(window.location.href);
    url.pathname = '/monitoring-server';
    url.searchParams.set('view', 'client');
    if (fromDate) url.searchParams.set('from', fromDate);
    else url.searchParams.delete('from');
    if (toDate) url.searchParams.set('to', toDate);
    else url.searchParams.delete('to');
    onCopyText?.(url.toString(), 'Link Laporan Klien Server & CCTV');
  };

  const filteredHistory = useMemo(
    () =>
      filterAndSortInfraHistory(infraData?.history || [], {
        fromDate,
        toDate,
        sortBy: 'timestamp_desc',
      }),
    [infraData, fromDate, toDate]
  );

  const clientAnalytics = useMemo(
    () => computeInfraAnalytics(filteredHistory, infraData?.latest || null, infraSettings),
    [filteredHistory, infraData, infraSettings]
  );

  const periodLabel =
    fromDate && toDate
      ? `${fromDate} s/d ${toDate}`
      : fromDate
        ? `Sejak ${fromDate}`
        : toDate
          ? `Hingga ${toDate}`
          : 'Seluruh Periode Tercatat';

  const srvSla = clientAnalytics.summary.overallServerSlaPct;
  const cctvSla = clientAnalytics.summary.overallCctvSlaPct;
  const clientVerdict =
    srvSla === null && cctvSla === null
      ? {
          title: 'Belum Ada Data Telemetri pada Rentang Tanggal Ini',
          desc: 'Pastikan agen monitoring lokal sedang berjalan atau perluas rentang tanggal laporan.',
          tone: 'neutral',
        }
      : (srvSla ?? 100) >= 99 && (cctvSla ?? 100) >= 99 && infraData?.agentOnline
        ? {
            title: 'Status Infrastruktur & CCTV: Sangat Optimal (Memenuhi Target SLA)',
            desc: `Seluruh perangkat jaringan/server beroperasi stabil (${srvSla ?? 100}% SLA) dan sistem rekaman CCTV D-ViewCam berjalan lancar (${cctvSla ?? 100}% SLA).`,
            tone: 'emerald',
          }
        : (srvSla ?? 100) >= 95 && (cctvSla ?? 100) >= 95
          ? {
              title: 'Status Infrastruktur & CCTV: Beroperasi Baik dengan Catatan Insiden',
              desc: `Tercatat ${clientAnalytics.summary.incidentCount} kejadian insiden/alert pada periode ${periodLabel} dengan ketersediaan server ${srvSla ?? '—'}% dan CCTV ${cctvSla ?? '—'}%.`,
              tone: 'amber',
            }
          : {
              title: 'Status Infrastruktur & CCTV: Terdeteksi Gangguan Signifikan',
              desc: `Ketersediaan server (${srvSla ?? '—'}%) atau rekaman CCTV (${cctvSla ?? '—'}%) berada di bawah ambang normal. Evaluasi teknis disarankan.`,
              tone: 'rose',
            };

  return (
    <div className="space-y-4">
      {/* Sub-Navigation Bar khusus Monitoring Server */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2.5">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-surface"
          role="tablist"
          aria-label="Tampilan Monitoring Server & CCTV"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'live'}
            onClick={() => handleChangeSubView('live')}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition ${
              subView === 'live'
                ? 'bg-lab-600 text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Server className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Live Server &amp; CCTV</span>
            {infraData?.lastPushAt && (
              <span
                className={`h-2 w-2 rounded-full ${
                  infraData.agentOnline
                    ? subView === 'live'
                      ? 'bg-emerald-300'
                      : 'bg-emerald-500'
                    : 'bg-rose-500 animate-pulse'
                }`}
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'client'}
            onClick={() => handleChangeSubView('client')}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition ${
              subView === 'client'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FileBarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Laporan Klien Server (POV Client)</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {isEditor ? (
            <span className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Editor Mode • Kelola Aktif</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-semibold text-[var(--text-secondary)] hover:border-lab-500/40 hover:text-[var(--text-primary)]"
              title="Masuk Editor Mode dengan Admin PIN untuk mengatur Hide Server, Maintenance Mode, dan Hide Drive"
            >
              <Lock className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
              <span>Mode Publik • Login Editor</span>
            </button>
          )}
        </div>
      </div>

      {/* VIEW: LIVE OPERASIONAL & GRAFIK SERVER/CCTV */}
      {subView === 'live' ? (
        <InfraCctvView
          infraData={infraData}
          settings={infraSettings}
          savingSettings={savingSettings}
          loading={loading}
          error={error}
          fromDate={fromDate}
          toDate={toDate}
          onChangeDateRange={handleChangeDateRange}
          onRefresh={() => loadInfraTelemetry()}
          onUpdateSettings={handleUpdateSettings}
          onClearHistory={handleClearInfraHistory}
          onOpenAuthModal={onOpenAuthModal}
          onCopyText={onCopyText}
          isEditor={isEditor}
        />
      ) : (
        /* VIEW: LAPORAN KLIEN SERVER & CCTV (POV CLIENT — TANPA IP INTERNAL) */
        <div className="space-y-4">
          {/* Executive Report Header */}
          <section className="surface-card print-avoid-break rounded-2xl border-lab-500/30 bg-gradient-to-br from-lab-600/[0.08] via-[var(--bg-surface)] to-emerald-500/[0.05] p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-lab-500/30 bg-lab-500/12 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-lab-700 dark:text-lab-300">
                  <FileBarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Infrastructure &amp; CCTV SLA Report — Client View</span>
                </div>
                <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  Laporan Kesehatan Server, Router &amp; CCTV (D-ViewCam)
                </h2>
                <p className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                  Periode Laporan: <strong className="text-[var(--text-primary)]">{periodLabel}</strong> • Dicetak/Diakses:{' '}
                  {formatModifiedDate(new Date().toISOString())} •{' '}
                  <span className="text-emerald-600 dark:text-emerald-400">IP Internal Terproteksi</span>
                </p>
              </div>

              <div className="no-print flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyClientReportLink}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <Share2 className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
                  <span>Salin Link Laporan Klien</span>
                </button>
                <button
                  type="button"
                  disabled={filteredHistory.length === 0}
                  onClick={() =>
                    exportInfraHistoryCsv(filteredHistory, {
                      fromDate,
                      toDate,
                      includeIp: false, // Selalu tanpa IP pada ekspor laporan klien
                    })
                  }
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

            <div
              className={`mt-4 flex items-start gap-3 rounded-xl border p-3.5 text-xs ${
                clientVerdict.tone === 'emerald'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                  : clientVerdict.tone === 'amber'
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                    : clientVerdict.tone === 'rose'
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-900 dark:text-rose-200'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)]'
              }`}
            >
              {clientVerdict.tone === 'emerald' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
              ) : clientVerdict.tone === 'amber' ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
              ) : clientVerdict.tone === 'rose' ? (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
              ) : (
                <Activity className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <div>
                <p className="font-display font-bold">{clientVerdict.title}</p>
                <p className="mt-0.5 opacity-90">{clientVerdict.desc}</p>
              </div>
            </div>
          </section>

          {/* Filter Periode Laporan Klien */}
          <section className="no-print surface-card rounded-2xl p-4">
            <div className="flex flex-wrap items-end gap-2.5">
              <div>
                <label
                  htmlFor="srv-client-from"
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
                    id="srv-client-from"
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setActivePreset('custom');
                      handleChangeDateRange(e.target.value, toDate);
                    }}
                    className="h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 pl-8 pr-2.5 font-mono text-xs text-[var(--text-primary)] focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="srv-client-to"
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
                    id="srv-client-to"
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setActivePreset('custom');
                      handleChangeDateRange(fromDate, e.target.value);
                    }}
                    className="h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 pl-8 pr-2.5 font-mono text-xs text-[var(--text-primary)] focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1">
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
                    className={`h-9 rounded-xl border px-2.5 text-xs font-semibold transition ${
                      activePreset === pr.key
                        ? 'border-lab-600 bg-lab-600 text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 4 KPI Cards */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="surface-card print-avoid-break rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  SLA Server &amp; Router
                </span>
                <Server className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums sm:text-3xl">
                {srvSla !== null ? `${srvSla}%` : '—'}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                Aktif: {clientAnalytics.summary.latestServersUp}/{clientAnalytics.summary.latestServersTotal} perangkat
                {clientAnalytics.summary.latestServersMaintenance > 0
                  ? ` • ${clientAnalytics.summary.latestServersMaintenance} maintenance`
                  : ''}
              </p>
            </div>

            <div className="surface-card print-avoid-break rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  SLA Rekaman CCTV
                </span>
                <Video className="h-4 w-4 text-lab-500" aria-hidden="true" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums sm:text-3xl">
                {cctvSla !== null ? `${cctvSla}%` : '—'}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                Status: {clientAnalytics.summary.latestCctvStatus}
              </p>
            </div>

            <div className="surface-card print-avoid-break rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Rata-Rata Ping Lokal
                </span>
                <Clock className="h-4 w-4 text-sky-500" aria-hidden="true" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums sm:text-3xl">
                {clientAnalytics.summary.avgPingMs !== null ? `${clientAnalytics.summary.avgPingMs} ms` : '—'}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                {clientAnalytics.summary.totalPushRecords} sampel periode
              </p>
            </div>

            <div className="surface-card print-avoid-break rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Sisa Storage CCTV
                </span>
                <HardDrive className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums sm:text-3xl">
                {clientAnalytics.summary.totalFreeGb !== null ? `${clientAnalytics.summary.totalFreeGb} GB` : '—'}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                {clientAnalytics.summary.incidentCount} insiden tercatat
              </p>
            </div>
          </section>

          {/* Grafik SLA Harian Server & CCTV */}
          {clientAnalytics.dailyAvailabilitySeries.length > 0 && (
            <section className="surface-card print-avoid-break rounded-2xl p-5">
              <div className="mb-4">
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Grafik Ketersediaan Harian Infrastruktur &amp; Rekaman CCTV (%)
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Rekap harian SLA perangkat server/router, stabilitas rekaman D-ViewCam, dan jumlah alert periode{' '}
                  {periodLabel}.
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={clientAnalytics.dailyAvailabilitySeries}
                    margin={{ top: 8, right: 12, left: -14, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--border-subtle)' }}
                    />
                    <YAxis
                      yAxisId="left"
                      domain={[0, 100]}
                      unit="%"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      allowDecimals={false}
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<ClientChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar
                      yAxisId="right"
                      dataKey="incidents"
                      name="Insiden / Alert"
                      fill="#f43f5e"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="serverSlaPct"
                      name="SLA Server & Router"
                      unit="%"
                      stroke="#3b82f6"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="cctvSlaPct"
                      name="SLA Rekaman CCTV"
                      unit="%"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {/* Tabel Ringkasan SLA Per Perangkat (Selalu Tanpa Alamat IP Internal) */}
          <section className="surface-card print-avoid-break overflow-hidden rounded-2xl">
            <div className="border-b border-[var(--border-subtle)] p-4 sm:px-5">
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Ringkasan SLA per Perangkat Infrastruktur ({clientAnalytics.serverStats.length})
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Laporan performa perangkat tanpa menampilkan alamat IP lokal/internal demi keamanan jaringan.
              </p>
            </div>
            {clientAnalytics.serverStats.length === 0 ? (
              <div className="p-10 text-center text-xs text-[var(--text-secondary)]">
                Belum ada data perangkat yang diterima dari agen lokal.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                      <th className="py-3 pl-5 pr-3">Nama Perangkat</th>
                      <th className="px-3 py-3">Status Terakhir</th>
                      <th className="px-3 py-3">Rata-Rata Ping</th>
                      <th className="px-3 py-3">Sampel (UP / DOWN)</th>
                      <th className="py-3 pl-3 pr-5 text-right">SLA Periode</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px] tabular-nums">
                    {clientAnalytics.serverStats.map((srv) => (
                      <tr key={srv.name}>
                        <td className="py-3 pl-5 pr-3 font-sans">
                          <p className="font-semibold text-[var(--text-primary)]">{srv.name}</p>
                          {srv.isMaintenance && srv.maintenanceNote && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300">
                              Catatan: {srv.maintenanceNote}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {srv.isMaintenance ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                              <Wrench className="h-3 w-3" aria-hidden="true" />
                              MAINTENANCE
                            </span>
                          ) : (
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                srv.latestStatus === 'UP'
                                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {srv.latestStatus || 'N/A'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-[var(--text-primary)]">
                          {srv.avgLatencyMs !== null ? `${srv.avgLatencyMs} ms` : '—'}
                        </td>
                        <td className="px-3 py-3 text-[var(--text-secondary)]">
                          <span className="text-emerald-600 dark:text-emerald-400">{srv.up}</span> /{' '}
                          <span className="text-rose-600 dark:text-rose-400">{srv.down}</span>
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              (srv.uptimePct ?? 0) >= 99
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : (srv.uptimePct ?? 0) >= 95
                                  ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300'
                                  : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {srv.uptimePct !== null ? `${srv.uptimePct}%` : '—'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
