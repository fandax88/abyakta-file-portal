import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  ComposedChart,
  Bar,
  BarChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Server,
  HardDrive,
  Video,
  Wifi,
  WifiOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Calendar,
  ArrowUpDown,
  Download,
  Lock,
  ShieldCheck,
  Clock,
  Activity,
  Trash2,
  Copy,
  Terminal,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Wrench,
} from 'lucide-react';
import {
  computeInfraAnalytics,
  DEFAULT_INFRA_SETTINGS,
  exportInfraHistoryCsv,
  filterAndSortInfraHistory,
  getPresetDateRange,
  normalizeInfraSettings,
} from '../../utils/monitorApi.js';
import { formatModifiedDate } from '../../utils/fileHelpers.js';

const SERVER_LINE_COLORS = [
  '#3b82f6', // Blue
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#8b5cf6', // Violet
  '#06b6d4', // Cyan
  '#ec4899', // Pink
  '#f97316', // Orange
  '#14b8a6', // Teal
];

const EVENT_BADGE_MAP = {
  routine: {
    label: 'Rutin (5m)',
    cls: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]',
  },
  server_down: {
    label: 'SERVER DOWN',
    cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
  server_recovery: {
    label: 'RECOVERY',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  cctv_stopped: {
    label: 'CCTV STOP',
    cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
  cctv_recovery: {
    label: 'CCTV REC',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  manual: {
    label: 'Manual Check',
    cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  startup: {
    label: 'Agen Aktif',
    cls: 'bg-lab-500/15 text-lab-700 dark:text-lab-300',
  },
};

function InfraTooltipCard({ active, payload, label }) {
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
              {entry.value !== null && entry.value !== undefined ? `${entry.value}${entry.unit || ''}` : 'DOWN'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function InfraCctvView({
  infraData,
  settings: rawSettings,
  savingSettings = false,
  loading,
  error,
  fromDate,
  toDate,
  onChangeDateRange,
  onRefresh,
  onUpdateSettings,
  onClearHistory,
  onOpenAuthModal,
  onCopyText,
  isEditor,
}) {
  const [serverFilter, setServerFilter] = useState('all');
  const [eventFilter, setEventFilter] = useState('all');
  const [sortBy, setSortBy] = useState('timestamp_desc');
  const [activePreset, setActivePreset] = useState('30d');
  const [visibleLogs, setVisibleLogs] = useState(25);
  const [showWebhookGuide, setShowWebhookGuide] = useState(false);

  const settings = useMemo(
    () => normalizeInfraSettings(rawSettings || infraData?.settings || DEFAULT_INFRA_SETTINGS),
    [rawSettings, infraData]
  );

  const latest = infraData?.latest || null;
  const rawHistory = infraData?.history || [];
  const agentOnline = Boolean(infraData?.agentOnline);
  const staleMinutes = infraData?.staleMinutes ?? null;
  const lastPushAt = infraData?.lastPushAt || null;

  const filteredHistory = useMemo(
    () =>
      filterAndSortInfraHistory(rawHistory, {
        fromDate,
        toDate,
        serverFilter,
        eventFilter,
        sortBy,
      }),
    [rawHistory, fromDate, toDate, serverFilter, eventFilter, sortBy]
  );

  const analytics = useMemo(
    () => computeInfraAnalytics(filteredHistory, latest, settings),
    [filteredHistory, latest, settings]
  );

  const {
    serverNames,
    serverStats,
    hiddenServerStats,
    visibleDrives,
    hiddenDrivesList,
    visibleOfflineDrives,
    dailyAvailabilitySeries,
    latencyTrendSeries,
    driveChartData,
    summary,
  } = analytics;

  // --- Handler Editor Mode: Hide Server, Maintenance Mode, Hide Drive ---
  const handleToggleHideServer = (serverName) => {
    const exists = settings.hiddenServers.includes(serverName);
    const nextHidden = exists
      ? settings.hiddenServers.filter((n) => n !== serverName)
      : [...settings.hiddenServers, serverName];
    onUpdateSettings?.(
      { ...settings, hiddenServers: nextHidden },
      exists
        ? `"${serverName}" ditampilkan kembali di dashboard.`
        : `"${serverName}" disembunyikan dari dashboard & laporan klien.`
    );
  };

  const handleToggleMaintenanceServer = (serverName) => {
    const exists = settings.maintenanceServers.includes(serverName);
    let nextMaint;
    const nextNotes = { ...settings.maintenanceNotes };

    if (exists) {
      nextMaint = settings.maintenanceServers.filter((n) => n !== serverName);
      delete nextNotes[serverName];
    } else {
      nextMaint = [...settings.maintenanceServers, serverName];
      const noteInput = window.prompt(
        `Masukkan catatan maintenance untuk "${serverName}" (opsional, boleh dikosongkan):`,
        settings.maintenanceNotes?.[serverName] || 'Perawatan / pemeliharaan terjadwal'
      );
      if (noteInput === null) return; // Dibatalkan oleh user
      if (noteInput.trim()) {
        nextNotes[serverName] = noteInput.trim().slice(0, 140);
      }
    }

    onUpdateSettings?.(
      {
        ...settings,
        maintenanceServers: nextMaint,
        maintenanceNotes: nextNotes,
      },
      exists
        ? `"${serverName}" keluar dari mode Maintenance.`
        : `"${serverName}" masuk mode Maintenance (tidak memengaruhi SLA).`
    );
  };

  const handleToggleHideDrive = (driveKey) => {
    const key = String(driveKey || '').trim().replace(/\\+$/, '').toUpperCase();
    const exists = settings.hiddenDrives.includes(key);
    const nextHiddenDrives = exists
      ? settings.hiddenDrives.filter((d) => d !== key)
      : [...settings.hiddenDrives, key];
    onUpdateSettings?.(
      { ...settings, hiddenDrives: nextHiddenDrives },
      exists
        ? `Drive ${key} ditampilkan kembali di Storage Pool.`
        : `Drive ${key} disembunyikan dari dashboard & laporan.`
    );
  };

  const handleToggleAutoHideOfflineDrives = () => {
    const nextVal = !settings.autoHideOfflineDrives;
    onUpdateSettings?.(
      { ...settings, autoHideOfflineDrives: nextVal },
      nextVal
        ? 'Drive CCTV yang offline/dicabut kini disembunyikan otomatis.'
        : 'Auto-hide drive offline dimatikan; semua drive tidak tersembunyi ditampilkan.'
    );
  };

  const visibleChartServers = useMemo(() => {
    if (serverFilter !== 'all') return [serverFilter];
    return serverNames.slice(0, 8);
  }, [serverFilter, serverNames]);

  const applyPreset = (presetKey) => {
    setActivePreset(presetKey);
    const { from, to } = getPresetDateRange(presetKey);
    onChangeDateRange(from, to);
  };

  const webhookEndpoint =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/monitor/push`
      : 'https://file.abyakta-h.id/api/monitor/push';

  const cctv = latest?.cctv || null;
  const isCctvRecording = cctv?.status === 'RECORDING';
  const totalUsedGb =
    summary.totalCapacityGb !== null &&
    summary.totalCapacityGb !== undefined &&
    summary.totalFreeGb !== null &&
    summary.totalFreeGb !== undefined
      ? Math.max(0, Number((summary.totalCapacityGb - summary.totalFreeGb).toFixed(1)))
      : null;

  return (
    <div className="space-y-4">
      {/* Dead-Man Switch Banner + Privacy Notice */}
      <section className="surface-card rounded-2xl p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${
                !lastPushAt
                  ? 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  : agentOnline
                    ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                    : 'border-rose-500/35 bg-rose-500/15 text-rose-600 dark:text-rose-400'
              }`}
            >
              {!lastPushAt ? (
                <Server className="h-5 w-5" aria-hidden="true" />
              ) : agentOnline ? (
                <Wifi className="h-5 w-5" aria-hidden="true" />
              ) : (
                <WifiOff className="h-5 w-5" aria-hidden="true" />
              )}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-xl">
                  Infrastruktur Lokal, Router &amp; CCTV D-ViewCam
                </h2>
                {lastPushAt ? (
                  agentOnline ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                      Agen Lokal Online
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      Dead-Man Alert: Agen Offline ({staleMinutes} mnt lalu)
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/12 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                    Menunggu Push Pertama
                  </span>
                )}
              </div>

              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Data dikirim satu arah (Outbound HTTPS Push) dari bot lokal tanpa membuka port firewall/router.
                {lastPushAt && (
                  <span className="ml-1 font-mono text-[var(--text-primary)]">
                    Sync terakhir: {formatModifiedDate(lastPushAt)}
                    {latest?.botUptime ? ` • Bot Uptime: ${latest.botUptime}` : ''}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {!isEditor ? (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-lab-500/30 bg-lab-500/10 px-3 text-xs font-semibold text-lab-700 hover:bg-lab-500/15 dark:text-lab-300"
                title="Login Editor Mode untuk mengelola Hide Server, Maintenance Mode, dan Hide Drive"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Login Editor</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowWebhookGuide((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-lab-500/50"
              >
                <Terminal className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
                <span>Konfigurasi Webhook</span>
                {showWebhookGuide ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-lab-600 px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-lab-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Muat Ulang</span>
            </button>
          </div>
        </div>

        {/* Dead-Man Switch Warning Callout */}
        {lastPushAt && !agentOnline && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-900 dark:text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
            <div>
              <p className="font-display font-bold">
                Peringatan Koneksi Agen Lokal Terputus (&gt; {infraData?.staleThresholdMinutes || 15} Menit)
              </p>
              <p className="mt-0.5 opacity-90">
                Bot monitoring pada Server CCTV belum mengirim pembaruan selama{' '}
                <strong className="font-mono">{staleMinutes} menit</strong>. Kemungkinan internet kantor/ISP sedang
                putus, listrik padam, atau skrip Python di Server CCTV berhenti.
              </p>
            </div>
          </div>
        )}

        {/* Editor-only Webhook Integration Guide */}
        {isEditor && showWebhookGuide && (
          <div className="mt-4 rounded-xl border border-lab-500/30 bg-[var(--bg-elevated)]/70 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-display font-bold text-[var(--text-primary)]">
                Endpoint Push Webhook (Outbound HTTPS — Tanpa Port Forwarding)
              </p>
              <button
                type="button"
                onClick={() => onCopyText?.(webhookEndpoint, 'URL Webhook Push')}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-[11px] font-semibold text-[var(--text-primary)] hover:border-lab-500/50"
              >
                <Copy className="h-3 w-3 text-lab-500" aria-hidden="true" />
                <span>Salin URL</span>
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2 font-mono text-[11px] sm:grid-cols-2">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                <span className="text-[10px] uppercase text-[var(--text-secondary)]">Method &amp; URL</span>
                <p className="mt-0.5 break-all font-bold text-lab-600 dark:text-lab-400">
                  POST {webhookEndpoint}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                <span className="text-[10px] uppercase text-[var(--text-secondary)]">Header Autentikasi</span>
                <p className="mt-0.5 font-bold text-[var(--text-primary)]">
                  X-Monitor-Key: &lt;ADMIN_PIN Cloudflare Anda&gt;
                </p>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
              Interval disarankan: rutin tiap <strong>5 menit</strong> + push instan saat event{' '}
              <code className="font-mono">server_down</code>, <code className="font-mono">server_recovery</code>,{' '}
              <code className="font-mono">cctv_stopped</code>, atau <code className="font-mono">cctv_recovery</code>.
              Alamat IP lokal otomatis disembunyikan oleh backend saat dilihat di Mode Publik / Klien.
            </p>
          </div>
        )}
      </section>

      {error && (
        <div className="surface-card rounded-2xl border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
          Gagal memuat data infrastruktur: {error}
        </div>
      )}

      {/* Empty State jika bot belum pernah push */}
      {!latest && rawHistory.length === 0 ? (
        <section className="surface-card flex flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
          <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-lab-500/25 bg-lab-500/10 text-lab-600 dark:text-lab-400">
            <Server className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
            Belum Ada Telemetri dari Agen Lokal CCTV / Router
          </h3>
          <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-[var(--text-secondary)]">
            Endpoint <code className="font-mono font-semibold text-[var(--text-primary)]">POST /api/monitor/push</code>{' '}
            sudah siap menerima laporan dari skrip Python Telegram Bot Anda. Jalankan skrip bot yang sudah diperbarui
            pada Server CCTV untuk mulai memantau Router, Server lokal, dan Storage Pool D-ViewCam secara real-time.
          </p>
          {isEditor && (
            <button
              type="button"
              onClick={() => setShowWebhookGuide(true)}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-lab-600 px-4 text-xs font-semibold text-white hover:bg-lab-700"
            >
              <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Lihat Detail Endpoint Webhook</span>
            </button>
          )}
        </section>
      ) : (
        <>
          {/* 4 Kartu KPI Infrastruktur & CCTV */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="surface-card print-avoid-break rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Server &amp; Router Aktif
                </span>
                <Server className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums sm:text-3xl">
                <span className="text-emerald-600 dark:text-emerald-400">{summary.latestServersUp}</span>
                <span className="text-sm font-normal text-[var(--text-secondary)]">
                  {' '}
                  / {summary.latestServersTotal}
                </span>
              </p>
              <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                SLA Periode: <strong className="text-[var(--text-primary)]">{summary.overallServerSlaPct ?? '—'}%</strong>
                {summary.latestServersMaintenance > 0 && (
                  <span className="ml-1.5 text-amber-600 dark:text-amber-400">
                    • {summary.latestServersMaintenance} maint
                  </span>
                )}
              </p>
            </div>

            <div className="surface-card print-avoid-break rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Rekaman D-ViewCam
                </span>
                <Video
                  className={`h-4 w-4 ${isCctvRecording ? 'text-emerald-500' : 'text-rose-500'}`}
                  aria-hidden="true"
                />
              </div>
              <p
                className={`mt-2 font-display text-2xl font-bold sm:text-3xl ${
                  isCctvRecording
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {cctv?.status || 'N/A'}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                Drive: <strong className="text-[var(--text-primary)]">{cctv?.activeDrive || '-'}</strong> • SLA:{' '}
                {summary.overallCctvSlaPct ?? '—'}%
              </p>
            </div>

            <div className="surface-card print-avoid-break rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Rata-Rata Ping LAN/WAN
                </span>
                <Clock className="h-4 w-4 text-lab-500" aria-hidden="true" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums sm:text-3xl">
                {summary.avgPingMs !== null ? `${summary.avgPingMs} ms` : '—'}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                {summary.totalPushRecords} log pada periode terpilih
              </p>
            </div>

            <div className="surface-card print-avoid-break rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Sisa Storage Pool CCTV
                </span>
                <HardDrive className="h-4 w-4 text-sky-500" aria-hidden="true" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums sm:text-3xl">
                {summary.totalFreeGb !== null ? `${summary.totalFreeGb} GB` : '—'}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                {summary.totalCapacityGb !== null
                  ? `dari ${summary.totalCapacityGb} GB total pool`
                  : `${summary.incidentCount} kejadian insiden`}
              </p>
            </div>
          </section>

          {/* LIVE STATUS ROW: Tabel Server/Router + Panel D-ViewCam Storage Pool */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Tabel Live Server & Router */}
            <div className="surface-card print-avoid-break overflow-hidden rounded-2xl lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] p-4 sm:px-5">
                <div>
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                    <Server className="h-4 w-4 text-lab-500" aria-hidden="true" />
                    <span>Status Live Perangkat Jaringan &amp; Server ({serverStats.length})</span>
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Dipantau via ICMP Ping lokal setiap 10 detik dan disinkronkan berkala.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] px-2 py-1 font-mono text-[10px] text-[var(--text-secondary)]">
                  <ShieldCheck className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                  IP / Host Disembunyikan
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                      <th className="py-3 pl-5 pr-3">Perangkat / Target</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3">Ping (Live / Avg)</th>
                      <th className="px-3 py-3 text-right">SLA Periode</th>
                      {isEditor && <th className="no-print py-3 pl-2 pr-4 text-right">Kelola</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px] tabular-nums">
                    {serverStats.map((srv) => {
                      const isUp = srv.latestStatus === 'UP';
                      const isMaint = srv.isMaintenance;
                      return (
                        <tr key={srv.name} className="hover:bg-[var(--bg-elevated)]/40">
                          <td className="py-3 pl-5 pr-3 font-sans">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  isMaint
                                    ? 'bg-amber-500'
                                    : isUp
                                      ? 'bg-emerald-500'
                                      : 'bg-rose-500 animate-pulse'
                                }`}
                              />
                              <div>
                                <p className="font-semibold text-[var(--text-primary)]">{srv.name}</p>
                                {isMaint ? (
                                  <p className="font-mono text-[10px] text-amber-700 dark:text-amber-300">
                                    {srv.maintenanceNote || 'Mode Maintenance aktif'}
                                  </p>
                                ) : (
                                  !isUp &&
                                  srv.downDuration && (
                                    <p className="font-mono text-[10px] text-rose-600 dark:text-rose-400">
                                      Down selama {srv.downDuration}
                                    </p>
                                  )
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            {isMaint ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                                <Wrench className="h-3 w-3" aria-hidden="true" />
                                MAINTENANCE
                              </span>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  isUp
                                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {isUp ? (
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <XCircle className="h-3 w-3" aria-hidden="true" />
                                )}
                                {srv.latestStatus || 'N/A'}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-[var(--text-primary)]">
                            {srv.latestLatencyMs !== null ? `${srv.latestLatencyMs} ms` : '—'}
                            <span className="ml-1 text-[10px] text-[var(--text-secondary)]">
                              (avg {srv.avgLatencyMs !== null ? `${srv.avgLatencyMs}ms` : '—'})
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                isMaint
                                  ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300'
                                  : (srv.uptimePct ?? 0) >= 99
                                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                    : (srv.uptimePct ?? 0) >= 95
                                      ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300'
                                      : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {srv.uptimePct !== null ? `${srv.uptimePct}%` : '—'}
                            </span>
                          </td>
                          {isEditor && (
                            <td className="no-print whitespace-nowrap py-3 pl-2 pr-4 text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  disabled={savingSettings}
                                  onClick={() => handleToggleMaintenanceServer(srv.name)}
                                  title={
                                    isMaint
                                      ? `Keluar dari Maintenance: ${srv.name}`
                                      : `Masukkan "${srv.name}" ke Mode Maintenance`
                                  }
                                  aria-label={
                                    isMaint
                                      ? `Nonaktifkan maintenance ${srv.name}`
                                      : `Aktifkan maintenance ${srv.name}`
                                  }
                                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition disabled:opacity-40 ${
                                    isMaint
                                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300'
                                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-amber-500/40 hover:text-amber-600 dark:hover:text-amber-300'
                                  }`}
                                >
                                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={savingSettings}
                                  onClick={() => handleToggleHideServer(srv.name)}
                                  title={`Sembunyikan "${srv.name}" dari dashboard & laporan klien`}
                                  aria-label={`Sembunyikan ${srv.name}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-40 dark:hover:text-rose-300"
                                >
                                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Restore Strip untuk Server yang Disembunyikan (Khusus Editor Mode) */}
              {isEditor && hiddenServerStats.length > 0 && (
                <div className="no-print border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Disembunyikan ({hiddenServerStats.length}):</span>
                    </span>
                    {hiddenServerStats.map((srv) => (
                      <button
                        key={srv.name}
                        type="button"
                        disabled={savingSettings}
                        onClick={() => handleToggleHideServer(srv.name)}
                        className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition hover:border-lab-500/50 hover:text-lab-600 disabled:opacity-40 dark:hover:text-lab-400"
                        title={`Tampilkan kembali "${srv.name}" ke dashboard`}
                      >
                        <Eye className="h-3 w-3 text-lab-500" aria-hidden="true" />
                        <span>{srv.name}</span>
                        <span
                          className={`font-mono text-[9px] font-bold ${
                            srv.latestStatus === 'UP'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          ({srv.latestStatus || 'N/A'})
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Panel D-ViewCam Storage Pool */}
            <div className="surface-card print-avoid-break flex flex-col justify-between rounded-2xl p-5 lg:col-span-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                      <Video className="h-4 w-4 text-lab-500" aria-hidden="true" />
                      <span>D-ViewCam Storage Pool</span>
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Pantauan siklus file <code className="font-mono">.dat</code> dan kapasitas seluruh drive.
                    </p>
                  </div>
                  <span
                    className={`rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${
                      isCctvRecording
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {cctv?.status || 'N/A'}
                  </span>
                </div>

                {/* Metadata CCTV */}
                <div className="mt-3.5 grid grid-cols-2 gap-2 font-mono text-[11px]">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-2.5">
                    <span className="text-[10px] uppercase text-[var(--text-secondary)]">Drive Aktif</span>
                    <p className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                      {cctv?.activeDrive || '-'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-2.5">
                    <span className="text-[10px] uppercase text-[var(--text-secondary)]">Idle Tulis File</span>
                    <p className="mt-0.5 text-sm font-bold text-[var(--text-primary)] tabular-nums">
                      {cctv?.idleMinutes !== null && cctv?.idleMinutes !== undefined
                        ? `${cctv.idleMinutes} menit`
                        : '—'}
                    </p>
                  </div>
                  <div className="col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-2.5">
                    <span className="text-[10px] uppercase text-[var(--text-secondary)]">
                      Last Write (.dat)
                    </span>
                    <p className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                      {cctv?.lastWrite || '—'}
                      {cctv?.stopDuration ? ` • Stop: ${cctv.stopDuration}` : ''}
                    </p>
                  </div>
                </div>

                {visibleOfflineDrives.length > 0 && (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    <span className="inline-flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Drive Offline: {visibleOfflineDrives.join(', ')}</span>
                    </span>
                    {isEditor && (
                      <button
                        type="button"
                        disabled={savingSettings}
                        onClick={handleToggleAutoHideOfflineDrives}
                        className="no-print shrink-0 rounded-lg border border-rose-500/35 bg-[var(--bg-surface)] px-2 py-1 font-mono text-[10px] font-semibold text-rose-700 hover:bg-rose-500/10 disabled:opacity-40 dark:text-rose-300"
                        title="Sembunyikan otomatis semua drive yang sedang dicabut / offline"
                      >
                        Sembunyikan Offline
                      </button>
                    )}
                  </div>
                )}

                {/* Toggle Auto-Hide Drive Offline (Khusus Editor Mode) */}
                {isEditor && (
                  <div className="no-print mt-3 flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 px-3 py-2 text-[11px]">
                    <span className="text-[var(--text-secondary)]">
                      Sembunyikan otomatis drive yang dicabut / offline
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.autoHideOfflineDrives}
                      disabled={savingSettings}
                      onClick={handleToggleAutoHideOfflineDrives}
                      className={`inline-flex h-6 items-center gap-1 rounded-lg border px-2 font-mono text-[10px] font-bold transition disabled:opacity-40 ${
                        settings.autoHideOfflineDrives
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {settings.autoHideOfflineDrives ? 'AKTIF' : 'NONAKTIF'}
                    </button>
                  </div>
                )}

                {/* Progress Bar Kapasitas Tiap Drive */}
                <div className="mt-4 space-y-2.5">
                  {visibleDrives.length === 0 ? (
                    <p className="text-xs text-[var(--text-secondary)]">
                      {hiddenDrivesList.length > 0
                        ? 'Semua drive saat ini disembunyikan.'
                        : 'Rincian drive akan muncul pada push berikutnya.'}
                    </p>
                  ) : (
                    visibleDrives.map((d) => {
                      const pct = d.usedPct ?? 0;
                      const isActive = cctv.activeDrive && d.drive === cctv.activeDrive;
                      const barColor = !d.online
                        ? 'bg-rose-500'
                        : pct >= 92
                          ? 'bg-amber-500'
                          : isActive
                            ? 'bg-emerald-500'
                            : 'bg-lab-500';
                      return (
                        <div key={d.drive}>
                          <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
                              <HardDrive className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                              <span>{d.drive}</span>
                              {isActive && (
                                <span className="rounded bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                                  Writing
                                </span>
                              )}
                              {!d.online && (
                                <span className="rounded bg-rose-500/15 px-1.5 py-0.2 text-[9px] font-bold uppercase text-rose-700 dark:text-rose-300">
                                  Offline
                                </span>
                              )}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                              <span>
                                {d.online
                                  ? `Free ${d.freeGb ?? 0} / ${d.totalGb ?? 0} GB (${d.freePct ?? 0}%)`
                                  : 'Tidak Terdeteksi'}
                              </span>
                              {isEditor && (
                                <button
                                  type="button"
                                  disabled={savingSettings}
                                  onClick={() => handleToggleHideDrive(d.driveKey)}
                                  title={`Sembunyikan drive ${d.drive} dari dashboard`}
                                  aria-label={`Sembunyikan drive ${d.drive}`}
                                  className="no-print inline-flex h-5 w-5 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-rose-500/40 hover:text-rose-600 disabled:opacity-40 dark:hover:text-rose-300"
                                >
                                  <EyeOff className="h-3 w-3" aria-hidden="true" />
                                </button>
                              )}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${d.online ? Math.min(100, Math.max(2, pct)) : 100}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Restore Strip untuk Drive yang Disembunyikan (Khusus Editor Mode) */}
                {isEditor && hiddenDrivesList.length > 0 && (
                  <div className="no-print mt-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                      <span className="inline-flex items-center gap-1 uppercase text-[var(--text-secondary)]">
                        <EyeOff className="h-3 w-3" aria-hidden="true" />
                        <span>Drive Tersembunyi:</span>
                      </span>
                      {hiddenDrivesList.map((d) => (
                        <button
                          key={d.driveKey}
                          type="button"
                          disabled={savingSettings}
                          onClick={() =>
                            d.isManuallyHidden
                              ? handleToggleHideDrive(d.driveKey)
                              : handleToggleAutoHideOfflineDrives()
                          }
                          title={
                            d.isManuallyHidden
                              ? `Tampilkan kembali drive ${d.drive}`
                              : `Disembunyikan otomatis karena offline. Klik untuk matikan Auto-Hide.`
                          }
                          className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[10px] font-semibold text-[var(--text-primary)] hover:border-lab-500/50 disabled:opacity-40"
                        >
                          <Eye className="h-3 w-3 text-lab-500" aria-hidden="true" />
                          <span>{d.drive}</span>
                          <span className="text-[9px] text-[var(--text-secondary)]">
                            {d.isManuallyHidden ? '(Manual)' : '(Auto-Offline)'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {totalUsedGb !== null && (
                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                  <span>Terpakai Total: {totalUsedGb} GB</span>
                  <span className="font-bold text-[var(--text-primary)]">
                    Free: {summary.totalFreeGb} / {summary.totalCapacityGb} GB
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Filter Rentang Tanggal & Sortir Data Infrastruktur */}
          <section className="no-print surface-card rounded-2xl p-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
              <div className="flex flex-wrap items-end gap-2.5">
                <div>
                  <label
                    htmlFor="infra-from-date"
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
                      id="infra-from-date"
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
                    htmlFor="infra-to-date"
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
                      id="infra-to-date"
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

              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <label
                    htmlFor="infra-server-filter"
                    className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Target Perangkat
                  </label>
                  <select
                    id="infra-server-filter"
                    value={serverFilter}
                    onChange={(e) => setServerFilter(e.target.value)}
                    className="mt-1 h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 px-3 text-xs font-medium text-[var(--text-primary)] focus:border-lab-500 focus:outline-none"
                  >
                    <option value="all">Semua Perangkat ({serverNames.length})</option>
                    {serverNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="infra-sort-select"
                    className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Urutkan Log
                  </label>
                  <div className="relative mt-1">
                    <ArrowUpDown
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <select
                      id="infra-sort-select"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      className="h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 pl-8 pr-3 text-xs font-medium text-[var(--text-primary)] focus:border-lab-500 focus:outline-none"
                    >
                      <option value="timestamp_desc">Tanggal: Terbaru → Terlama</option>
                      <option value="timestamp_asc">Tanggal: Terlama → Terbaru</option>
                      <option value="incident_first">Event: Insiden / Down Dulu</option>
                      <option value="latency_desc">Ping: Tertinggi → Terendah</option>
                      <option value="latency_asc">Ping: Terendah → Tertinggi</option>
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={filteredHistory.length === 0}
                  onClick={() =>
                    exportInfraHistoryCsv(filteredHistory, {
                      fromDate,
                      toDate,
                      includeIp: false,
                    })
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ekspor CSV</span>
                </button>
              </div>
            </div>
          </section>

          {/* ROW GRAFIK 1: Tren Ping Latency per Server + Kapasitas Drive D-ViewCam */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="surface-card print-avoid-break rounded-2xl p-5 lg:col-span-7">
              <div className="mb-4">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                  <Activity className="h-4 w-4 text-lab-500" aria-hidden="true" />
                  <span>Grafik Tren Ping Latency per Router &amp; Server (ms)</span>
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Perbandingan waktu respons ICMP Ping tiap perangkat lokal pada rentang tanggal terpilih.
                </p>
              </div>

              {latencyTrendSeries.length === 0 ? (
                <div className="flex h-64 items-center justify-center text-xs text-[var(--text-secondary)]">
                  Belum ada data tren ping pada rentang tanggal ini.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={latencyTrendSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                        tickLine={false}
                        axisLine={{ stroke: 'var(--border-subtle)' }}
                        minTickGap={22}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                        tickLine={false}
                        axisLine={false}
                        unit="ms"
                      />
                      <Tooltip content={<InfraTooltipCard />} />
                      <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                      {visibleChartServers.map((srvName, idx) => (
                        <Line
                          key={srvName}
                          type="monotone"
                          dataKey={srvName}
                          name={srvName}
                          unit=" ms"
                          stroke={SERVER_LINE_COLORS[idx % SERVER_LINE_COLORS.length]}
                          strokeWidth={2}
                          dot={latencyTrendSeries.length <= 25 ? { r: 2.5 } : false}
                          connectNulls={false}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="surface-card print-avoid-break rounded-2xl p-5 lg:col-span-5">
              <div className="mb-4">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                  <HardDrive className="h-4 w-4 text-sky-500" aria-hidden="true" />
                  <span>Distribusi Kapasitas Storage Pool CCTV (GB)</span>
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Perbandingan ruang terpakai (Used) vs tersisa (Free) pada setiap drive D-ViewCam.
                </p>
              </div>

              {driveChartData.length === 0 ? (
                <div className="flex h-64 items-center justify-center text-xs text-[var(--text-secondary)]">
                  Belum ada data drive D-ViewCam.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={driveChartData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                      <XAxis
                        dataKey="drive"
                        tick={{ fontSize: 11, fill: 'var(--text-primary)' }}
                        tickLine={false}
                        axisLine={{ stroke: 'var(--border-subtle)' }}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                        tickLine={false}
                        axisLine={false}
                        unit="GB"
                      />
                      <Tooltip content={<InfraTooltipCard />} />
                      <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                      <Bar dataKey="usedGb" stackId="pool" name="Terpakai" unit=" GB" fill="#3b82f6" />
                      <Bar
                        dataKey="freeGb"
                        stackId="pool"
                        name="Tersisa (Free)"
                        unit=" GB"
                        fill="#10b981"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </section>

          {/* ROW GRAFIK 2: Ketersediaan Harian Server & CCTV (%) + Jumlah Insiden */}
          {dailyAvailabilitySeries.length > 0 && (
            <section className="surface-card print-avoid-break rounded-2xl p-5">
              <div className="mb-4">
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Grafik SLA Harian Infrastruktur (Server &amp; CCTV Recording %) &amp; Kejadian Insiden
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Persentase ketersediaan harian seluruh perangkat jaringan, stabilitas rekaman D-ViewCam, dan jumlah insiden.
                </p>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={dailyAvailabilitySeries} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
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
                    <Tooltip content={<InfraTooltipCard />} />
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

          {/* Tabel Log Insiden & Push Telemetri */}
          <section className="surface-card overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] p-4 sm:px-5">
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Log Telemetri &amp; Insiden Infrastruktur ({filteredHistory.length} entri)
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Mencatat laporan rutin tiap 5 menit dan alert instan saat Server DOWN/RECOVERY atau CCTV berhenti.
                </p>
              </div>

              <div className="no-print flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'all', label: 'Semua' },
                  { key: 'incidents', label: `Insiden (${summary.incidentCount})` },
                  { key: 'routine', label: 'Rutin' },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setEventFilter(f.key)}
                    aria-pressed={eventFilter === f.key}
                    className={`h-7 rounded-lg border px-2.5 text-[11px] font-semibold transition ${
                      eventFilter === f.key
                        ? 'border-lab-600 bg-lab-600 text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}

                {isEditor && rawHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Hapus seluruh riwayat telemetri infrastruktur & CCTV di Cloud?')) {
                        onClearHistory?.();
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
                    <th className="px-3 py-3">Jenis Event</th>
                    <th className="px-3 py-3">Server UP/DOWN</th>
                    <th className="px-3 py-3">Avg Ping</th>
                    <th className="px-3 py-3">CCTV Pool</th>
                    <th className="py-3 pl-3 pr-5">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px] tabular-nums">
                  {filteredHistory.slice(0, visibleLogs).map((rec) => {
                    const badge = EVENT_BADGE_MAP[rec.eventType] || EVENT_BADGE_MAP.routine;
                    return (
                      <tr key={rec.id} className="hover:bg-[var(--bg-elevated)]/40">
                        <td className="whitespace-nowrap py-2.5 pl-5 pr-3 text-[var(--text-secondary)]">
                          {formatModifiedDate(rec.timestamp)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">{rec.serversUp} UP</span>
                          {rec.serversDown > 0 && (
                            <span className="ml-1.5 font-bold text-rose-600 dark:text-rose-400">
                              • {rec.serversDown} DOWN
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-[var(--text-primary)]">
                          {rec.avgLatencyMs !== null && rec.avgLatencyMs !== undefined ? `${rec.avgLatencyMs} ms` : '—'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {rec.cctv ? (
                            <span
                              className={`font-bold ${
                                rec.cctv.status === 'RECORDING'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {rec.cctv.status} ({rec.cctv.activeDrive || '-'})
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 pl-3 pr-5 font-sans text-[11px] text-[var(--text-secondary)]">
                          {rec.eventMessage ||
                            (rec.serversDown > 0
                              ? `Perangkat down: ${(rec.servers || [])
                                  .filter((s) => s.status === 'DOWN')
                                  .map((s) => s.name)
                                  .join(', ')}`
                              : 'Semua perangkat & rekaman CCTV berjalan normal')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredHistory.length > visibleLogs && (
              <div className="no-print border-t border-[var(--border-subtle)] p-3 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLogs((n) => n + 40)}
                  className="inline-flex h-8 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-lab-500/40"
                >
                  Tampilkan Lebih Banyak ({filteredHistory.length - visibleLogs} tersisa)
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
