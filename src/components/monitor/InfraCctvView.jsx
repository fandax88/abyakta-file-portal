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
  ReferenceLine,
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
  ArrowUpDown,
  Download,
  Lock,
  ShieldCheck,
  Clock,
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
  GrafanaPanel,
  GrafanaStatPanel,
  GrafanaLcdBarGauge,
  GrafanaTooltip,
  GrafanaLegendTable,
  GrafanaTimeBar,
} from './GrafanaWidgets.jsx';
import {
  computeInfraAnalytics,
  DEFAULT_INFRA_SETTINGS,
  exportInfraHistoryCsv,
  filterAndSortInfraHistory,
  getPresetDateRange,
  mergeInfraRecordsWithIncidents,
  normalizeInfraSettings,
} from '../../utils/monitorApi.js';
import { formatModifiedDate } from '../../utils/fileHelpers.js';

// Authentic Grafana High-Contrast Observability Palette (Zero Generic AI Blue/Purple)
const GRAFANA_SERIES_COLORS = [
  '#a3e635', // Acid Volt Lime
  '#ff5c1a', // Signal Orange
  '#22d3ee', // Hyper Cyan
  '#facc15', // Solar Yellow
  '#e879f9', // Electric Magenta
  '#fb7185', // Hot Coral
  '#38bdf8', // Sky Signal
  '#34d399', // Mint Signal
];

const EVENT_BADGE_MAP = {
  routine: {
    label: 'SYNC 5M',
    cls: 'border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]',
  },
  server_down: {
    label: 'DOWN',
    cls: 'border border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300',
  },
  server_recovery: {
    label: 'RECOVERED',
    cls: 'border border-lime-500/40 bg-lime-500/15 text-lime-700 dark:text-lime-300',
  },
  cctv_stopped: {
    label: 'CCTV STOP',
    cls: 'border border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300',
  },
  cctv_recovery: {
    label: 'CCTV REC',
    cls: 'border border-lime-500/40 bg-lime-500/15 text-lime-700 dark:text-lime-300',
  },
  manual: {
    label: 'MANUAL',
    cls: 'border border-cyan-500/40 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
  },
  startup: {
    label: 'BOOT',
    cls: 'border border-lab-500/40 bg-lab-500/15 text-lab-700 dark:text-lab-300',
  },
};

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
  const rawHistory = useMemo(
    () => mergeInfraRecordsWithIncidents(infraData?.history || [], infraData?.incidents || []),
    [infraData]
  );
  const dailyRollups = infraData?.dailyRollups || [];
  const storageMeta = infraData?.storage || null;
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
    () =>
      computeInfraAnalytics(filteredHistory, latest, settings, {
        dailyRollups,
        fromDate,
        toDate,
        serverFilter,
      }),
    [filteredHistory, latest, settings, dailyRollups, fromDate, toDate, serverFilter]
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

  const visibleChartServers = useMemo(() => {
    if (serverFilter !== 'all') return [serverFilter];
    return serverNames.slice(0, 8);
  }, [serverFilter, serverNames]);

  // Hitung tabel legend Grafana (Series | Last | Min | Avg | Max) untuk Ping Latency
  const pingLegendRows = useMemo(() => {
    return visibleChartServers.map((name, idx) => {
      const vals = latencyTrendSeries
        .map((pt) => pt[name])
        .filter((v) => v !== null && v !== undefined && Number.isFinite(v));
      const last = vals.length > 0 ? vals[vals.length - 1] : null;
      const min = vals.length > 0 ? Math.min(...vals) : null;
      const max = vals.length > 0 ? Math.max(...vals) : null;
      const avg =
        vals.length > 0
          ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1))
          : null;
      return {
        name,
        color: GRAFANA_SERIES_COLORS[idx % GRAFANA_SERIES_COLORS.length],
        last,
        min,
        avg,
        max,
        unit: ' ms',
      };
    });
  }, [visibleChartServers, latencyTrendSeries]);

  // Data sparkline mini untuk Grafana Stat Panels
  const pingSparkData = useMemo(
    () =>
      latencyTrendSeries
        .slice(-24)
        .filter((p) => p.avgLatencyMs !== null && p.avgLatencyMs !== undefined)
        .map((p) => ({ v: p.avgLatencyMs })),
    [latencyTrendSeries]
  );

  const slaSparkData = useMemo(
    () => dailyAvailabilitySeries.slice(-20).map((d) => ({ v: d.serverSlaPct })),
    [dailyAvailabilitySeries]
  );

  const handleToggleHideServer = (serverName) => {
    const exists = settings.hiddenServers.includes(serverName);
    const nextHidden = exists
      ? settings.hiddenServers.filter((n) => n !== serverName)
      : [...settings.hiddenServers, serverName];
    onUpdateSettings?.(
      { ...settings, hiddenServers: nextHidden },
      exists
        ? `"${serverName}" restored to dashboard.`
        : `"${serverName}" hidden from dashboard & client reports.`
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
        `Optional maintenance note for "${serverName}" (leave blank if none):`,
        settings.maintenanceNotes?.[serverName] || 'Scheduled maintenance'
      );
      if (noteInput === null) return;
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
        ? `"${serverName}" exited Maintenance Mode.`
        : `"${serverName}" placed in Maintenance Mode (excluded from SLA penalties).`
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
        ? `Drive ${key} restored to Storage Pool.`
        : `Drive ${key} hidden from dashboard & client reports.`
    );
  };

  const handleToggleAutoHideOfflineDrives = () => {
    const nextVal = !settings.autoHideOfflineDrives;
    onUpdateSettings?.(
      { ...settings, autoHideOfflineDrives: nextVal },
      nextVal
        ? 'Offline / unplugged CCTV drives are now hidden automatically.'
        : 'Auto-hide offline drives disabled.'
    );
  };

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
    <div className="space-y-3">
      {/* Compact Grafana Status Strip + Dead-Man Switch */}
      <section className="grafana-panel">
        <div className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${
                !lastPushAt
                  ? 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  : agentOnline
                    ? 'border-lime-500/40 bg-lime-500/15 text-lime-600 dark:text-lime-400'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-500'
              }`}
            >
              {!lastPushAt ? (
                <Server className="h-4 w-4" aria-hidden="true" />
              ) : agentOnline ? (
                <Wifi className="h-4 w-4" aria-hidden="true" />
              ) : (
                <WifiOff className="h-4 w-4" aria-hidden="true" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-extrabold uppercase tracking-tight text-[var(--text-primary)] sm:text-lg">
                  SERVER &amp; CCTV // TELEMETRY
                </h2>
                {lastPushAt ? (
                  agentOnline ? (
                    <span className="inline-flex items-center gap-1.5 rounded border border-lime-500/40 bg-lime-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-lime-700 dark:text-lime-300">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-lime-400" />
                      AGENT LIVE
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-600 dark:text-rose-300">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      DEAD-MAN ALERT ({staleMinutes}m)
                    </span>
                  )
                ) : (
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                    WAITING PUSH
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                  <ShieldCheck className="h-3 w-3 text-lime-500" aria-hidden="true" />
                  ZERO-IP MODE
                </span>
                {storageMeta && (
                  <span
                    className="inline-flex items-center gap-1 rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-700 dark:text-cyan-300"
                    title={`Hybrid Tiered Storage: ${storageMeta.rawCount}/${storageMeta.rawCap} raw pushes • ${storageMeta.rollupDays}/${storageMeta.rollupCapDays} daily rollup days (2Y) • ${storageMeta.incidentCount} archived incidents`}
                  >
                    TIERED 2Y • {storageMeta.rollupDays}D ARCHIVE
                  </span>
                )}
              </div>

              <p className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                Outbound HTTPS Push (0 open port)
                {lastPushAt && (
                  <>
                    {' • '}Last Sync: <strong className="text-[var(--text-primary)]">{formatModifiedDate(lastPushAt)}</strong>
                    {latest?.botUptime ? ` • Up: ${latest.botUptime}` : ''}
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-1.5">
            {!isEditor ? (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-[11px] font-bold uppercase text-[var(--text-primary)] hover:border-lab-500"
              >
                <Lock className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
                <span>Editor</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowWebhookGuide((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-[11px] font-bold uppercase text-[var(--text-primary)] hover:border-lab-500"
              >
                <Terminal className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
                <span>Webhook</span>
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
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-lab-500 bg-lab-500 px-3 font-mono text-[11px] font-bold uppercase text-zinc-950 shadow-brutal-sm hover:bg-lab-400 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {/* Dead-Man Switch Alert Strip */}
        {lastPushAt && !agentOnline && (
          <div className="flex items-start gap-2.5 border-t border-rose-500/35 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-700 dark:text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
            <span>
              <strong>LOCAL AGENT OFFLINE ({staleMinutes}m):</strong> Local CCTV server bot has not pushed
              telemetry past the {infraData?.staleThresholdMinutes || 15}m threshold. Check site ISP or local Python agent.
            </span>
          </div>
        )}

        {/* Editor-only Webhook Details */}
        {isEditor && showWebhookGuide && (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5 font-mono text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold uppercase text-[var(--text-primary)]">
                OUTBOUND PUSH ENDPOINT (ZERO PORT FORWARDING)
              </span>
              <button
                type="button"
                onClick={() => onCopyText?.(webhookEndpoint, 'Webhook Push URL')}
                className="inline-flex h-6 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[10px] font-bold text-[var(--text-primary)] hover:border-lab-500"
              >
                <Copy className="h-3 w-3 text-lab-500" aria-hidden="true" />
                <span>COPY URL</span>
              </button>
            </div>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                <span className="text-[9px] uppercase text-[var(--text-secondary)]">POST TARGET</span>
                <p className="mt-0.5 break-all font-bold text-lab-600 dark:text-lab-400">{webhookEndpoint}</p>
              </div>
              <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                <span className="text-[9px] uppercase text-[var(--text-secondary)]">AUTH HEADER</span>
                <p className="mt-0.5 font-bold text-[var(--text-primary)]">X-Monitor-Key: &lt;ADMIN_PIN&gt;</p>
              </div>
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="grafana-panel border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-600 dark:text-rose-300">
          ERR_TELEMETRY: {error}
        </div>
      )}

      {!latest && rawHistory.length === 0 ? (
        <GrafanaPanel title="SIGNAL // STANDBY" badge="NO DATA">
          <div className="py-12 text-center">
            <Server className="mx-auto h-7 w-7 text-lab-500" aria-hidden="true" />
            <h3 className="mt-3 font-display text-base font-bold text-[var(--text-primary)]">
              AWAITING FIRST TELEMETRY PUSH
            </h3>
            <p className="mx-auto mt-1 max-w-md font-mono text-xs text-[var(--text-secondary)]">
              Run <code className="text-lab-500">python monitor_bot.py</code> on the local CCTV server or send{' '}
              <code className="text-lab-500">/pushweb</code> in Telegram.
            </p>
          </div>
        </GrafanaPanel>
      ) : (
        <>
          {/* Grafana Top Time-Range Bar */}
          <GrafanaTimeBar
            fromDate={fromDate}
            toDate={toDate}
            activePreset={activePreset}
            onSelectPreset={applyPreset}
            onChangeFrom={(val) => {
              setActivePreset('custom');
              onChangeDateRange(val, toDate);
            }}
            onChangeTo={(val) => {
              setActivePreset('custom');
              onChangeDateRange(fromDate, val);
            }}
            rightSlot={
              <>
                <select
                  aria-label="Filter target node"
                  value={serverFilter}
                  onChange={(e) => setServerFilter(e.target.value)}
                  className="h-7 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 font-mono text-[11px] font-semibold text-[var(--text-primary)] focus:border-lab-500 focus:outline-none"
                >
                  <option value="all">ALL NODES ({serverNames.length})</option>
                  {serverNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <ArrowUpDown
                    className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <select
                    aria-label="Sort telemetry logs"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="h-7 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-6 pr-2 font-mono text-[11px] font-semibold text-[var(--text-primary)] focus:border-lab-500 focus:outline-none"
                  >
                    <option value="timestamp_desc">NEWEST</option>
                    <option value="timestamp_asc">OLDEST</option>
                    <option value="incident_first">INCIDENTS</option>
                    <option value="latency_desc">PING HIGH</option>
                    <option value="latency_asc">PING LOW</option>
                  </select>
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
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-[10px] font-bold uppercase text-[var(--text-primary)] hover:border-lab-500 disabled:opacity-40"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>CSV</span>
                </button>
              </>
            }
          />

          {/* 4 Authentic Grafana Stat Panels with Inline Sparklines */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <GrafanaStatPanel
              label="Nodes Online"
              value={`${summary.latestServersUp}/${summary.latestServersTotal}`}
              tone={
                summary.latestServersDown > 0
                  ? 'rose'
                  : summary.latestServersMaintenance > 0
                    ? 'amber'
                    : 'lime'
              }
              icon={Server}
              sparklineData={slaSparkData}
              subtext={`SLA ${summary.overallServerSlaPct ?? '—'}%${
                summary.latestServersMaintenance > 0 ? ` • ${summary.latestServersMaintenance} MAINT` : ''
              }`}
            />

            <GrafanaStatPanel
              label="D-ViewCam Rec"
              value={cctv?.status || 'N/A'}
              tone={isCctvRecording ? 'lime' : 'rose'}
              icon={Video}
              subtext={`Drive ${cctv?.activeDrive || '-'} • SLA ${summary.overallCctvSlaPct ?? '—'}%`}
            />

            <GrafanaStatPanel
              label="Avg LAN/WAN Ping"
              value={summary.avgPingMs !== null ? summary.avgPingMs : '—'}
              unit={summary.avgPingMs !== null ? 'ms' : ''}
              tone="orange"
              icon={Clock}
              sparklineData={pingSparkData}
              subtext={`${summary.totalPushRecords} samples in range`}
            />

            <GrafanaStatPanel
              label="CCTV Free Pool"
              value={summary.totalFreeGb !== null ? summary.totalFreeGb : '—'}
              unit={summary.totalFreeGb !== null ? 'GB' : ''}
              tone="cyan"
              icon={HardDrive}
              subtext={
                summary.totalCapacityGb !== null
                  ? `of ${summary.totalCapacityGb} GB active pool`
                  : `${summary.incidentCount} incidents`
              }
            />
          </section>

          {/* ROW 1: Live Nodes Table (7 cols) + Grafana LCD Bar Gauge Storage Pool (5 cols) */}
          <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <GrafanaPanel
              title={`ACTIVE NODES & ROUTERS (${serverStats.length})`}
              badge="ICMP 10s"
              live={agentOnline}
              className="lg:col-span-7"
              bodyClassName="p-0"
              headerRight={
                <span className="font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                  IP MASKED
                </span>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                      <th className="py-2.5 pl-4 pr-3">Node / Target</th>
                      <th className="px-3 py-2.5">State</th>
                      <th className="px-3 py-2.5">RTT (Live / Avg)</th>
                      <th className="px-3 py-2.5 text-right">SLA %</th>
                      {isEditor && <th className="no-print py-2.5 pl-2 pr-4 text-right">Ops</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px] tabular-nums">
                    {serverStats.map((srv) => {
                      const isUp = srv.latestStatus === 'UP';
                      const isMaint = srv.isMaintenance;
                      return (
                        <tr key={srv.name} className="hover:bg-[var(--bg-elevated)]/40">
                          <td className="py-2.5 pl-4 pr-3 font-sans">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  isMaint
                                    ? 'bg-amber-400'
                                    : isUp
                                      ? 'bg-lime-400 shadow-[0_0_6px_rgba(163,230,53,0.7)]'
                                      : 'bg-rose-500 animate-pulse'
                                }`}
                              />
                              <div>
                                <p className="font-semibold text-[var(--text-primary)]">{srv.name}</p>
                                {isMaint ? (
                                  <p className="font-mono text-[10px] text-amber-600 dark:text-amber-300">
                                    {srv.maintenanceNote || 'Maintenance mode'}
                                  </p>
                                ) : (
                                  !isUp &&
                                  srv.downDuration && (
                                    <p className="font-mono text-[10px] text-rose-500">
                                      Down {srv.downDuration}
                                    </p>
                                  )
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            {isMaint ? (
                              <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                                <Wrench className="h-3 w-3" aria-hidden="true" />
                                MAINT
                              </span>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                  isUp
                                    ? 'border-lime-500/40 bg-lime-500/15 text-lime-700 dark:text-lime-300'
                                    : 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300'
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
                          <td className="whitespace-nowrap px-3 py-2.5 text-[var(--text-primary)]">
                            {srv.latestLatencyMs !== null ? `${srv.latestLatencyMs} ms` : '—'}
                            <span className="ml-1 text-[10px] text-[var(--text-secondary)]">
                              ({srv.avgLatencyMs !== null ? `${srv.avgLatencyMs}` : '—'})
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold">
                            <span
                              className={
                                isMaint
                                  ? 'text-amber-600 dark:text-amber-300'
                                  : (srv.uptimePct ?? 0) >= 99
                                    ? 'text-lime-600 dark:text-lime-400'
                                    : (srv.uptimePct ?? 0) >= 95
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-rose-500'
                              }
                            >
                              {srv.uptimePct !== null ? `${srv.uptimePct}%` : '—'}
                            </span>
                          </td>
                          {isEditor && (
                            <td className="no-print whitespace-nowrap py-2.5 pl-2 pr-4 text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  disabled={savingSettings}
                                  onClick={() => handleToggleMaintenanceServer(srv.name)}
                                  title={isMaint ? `Exit Maintenance: ${srv.name}` : `Set Maintenance Mode: ${srv.name}`}
                                  aria-label={`Toggle maintenance for ${srv.name}`}
                                  className={`inline-flex h-6 w-6 items-center justify-center rounded border transition disabled:opacity-40 ${
                                    isMaint
                                      ? 'border-amber-500/50 bg-amber-500/20 text-amber-600 dark:text-amber-300'
                                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-amber-400 hover:text-amber-400'
                                  }`}
                                >
                                  <Wrench className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={savingSettings}
                                  onClick={() => handleToggleHideServer(srv.name)}
                                  title={`Hide "${srv.name}"`}
                                  aria-label={`Hide ${srv.name}`}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-rose-500 hover:text-rose-500 disabled:opacity-40"
                                >
                                  <EyeOff className="h-3 w-3" aria-hidden="true" />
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

              {isEditor && hiddenServerStats.length > 0 && (
                <div className="no-print border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                    <span className="inline-flex items-center gap-1 font-bold uppercase text-[var(--text-secondary)]">
                      <EyeOff className="h-3 w-3" aria-hidden="true" />
                      HIDDEN ({hiddenServerStats.length}):
                    </span>
                    {hiddenServerStats.map((srv) => (
                      <button
                        key={srv.name}
                        type="button"
                        disabled={savingSettings}
                        onClick={() => handleToggleHideServer(srv.name)}
                        className="inline-flex h-6 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 font-semibold text-[var(--text-primary)] hover:border-lab-500 disabled:opacity-40"
                        title={`Restore "${srv.name}" to dashboard`}
                      >
                        <Eye className="h-3 w-3 text-lab-500" aria-hidden="true" />
                        <span>{srv.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </GrafanaPanel>

            {/* Iconic Grafana LCD Bar Gauge for D-ViewCam Storage Pool */}
            <GrafanaPanel
              title="D-VIEWCAM STORAGE POOL"
              badge="LCD GAUGE"
              live={isCctvRecording}
              className="lg:col-span-5"
              headerRight={
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                    isCctvRecording
                      ? 'border-lime-500/40 bg-lime-500/15 text-lime-700 dark:text-lime-300'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  }`}
                >
                  {cctv?.status || 'N/A'}
                </span>
              }
            >
              <div className="grid grid-cols-3 gap-2 font-mono text-[10px]">
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2">
                  <span className="uppercase text-[var(--text-secondary)]">ACTIVE</span>
                  <p className="mt-0.5 text-sm font-bold text-lime-600 dark:text-lime-400">
                    {cctv?.activeDrive || '-'}
                  </p>
                </div>
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2">
                  <span className="uppercase text-[var(--text-secondary)]">IDLE</span>
                  <p className="mt-0.5 text-sm font-bold text-[var(--text-primary)] tabular-nums">
                    {cctv?.idleMinutes !== null && cctv?.idleMinutes !== undefined
                      ? `${Math.max(0, cctv.idleMinutes)}m`
                      : '—'}
                  </p>
                </div>
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2">
                  <span className="uppercase text-[var(--text-secondary)]">LAST .DAT</span>
                  <p className="mt-0.5 truncate text-[11px] font-bold text-[var(--text-primary)] tabular-nums" title={cctv?.lastWrite || ''}>
                    {cctv?.lastWrite ? cctv.lastWrite.slice(11, 19) : '—'}
                  </p>
                </div>
              </div>

              {visibleOfflineDrives.length > 0 && (
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 font-mono text-[11px] text-rose-600 dark:text-rose-300">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>OFFLINE: {visibleOfflineDrives.join(', ')}</span>
                  </span>
                  {isEditor && (
                    <button
                      type="button"
                      disabled={savingSettings}
                      onClick={handleToggleAutoHideOfflineDrives}
                      className="no-print rounded border border-rose-500/40 bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-bold hover:bg-rose-500/15"
                    >
                      HIDE OFFLINE
                    </button>
                  )}
                </div>
              )}

              {isEditor && (
                <div className="no-print mt-2.5 flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-2.5 py-1.5 font-mono text-[10px]">
                  <span className="text-[var(--text-secondary)]">AUTO-HIDE OFFLINE / UNPLUGGED DRIVES</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.autoHideOfflineDrives}
                    disabled={savingSettings}
                    onClick={handleToggleAutoHideOfflineDrives}
                    className={`rounded border px-2 py-0.5 font-bold transition disabled:opacity-40 ${
                      settings.autoHideOfflineDrives
                        ? 'border-lime-500/40 bg-lime-500/20 text-lime-700 dark:text-lime-300'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {settings.autoHideOfflineDrives ? 'ON' : 'OFF'}
                  </button>
                </div>
              )}

              {/* LCD Segmented Bar Gauges per Drive */}
              <div className="mt-3.5 space-y-3">
                {visibleDrives.length === 0 ? (
                  <p className="font-mono text-xs text-[var(--text-secondary)]">
                    {hiddenDrivesList.length > 0 ? 'All drives are currently hidden.' : 'Awaiting drive telemetry...'}
                  </p>
                ) : (
                  visibleDrives.map((d) => {
                    const isActive = cctv?.activeDrive && d.drive === cctv.activeDrive;
                    return (
                      <div key={d.drive}>
                        <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                          <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
                            <span>{d.drive}</span>
                            {isActive && (
                              <span className="rounded border border-lime-500/40 bg-lime-500/15 px-1 text-[9px] font-bold text-lime-700 dark:text-lime-300">
                                REC
                              </span>
                            )}
                            {!d.online && (
                              <span className="rounded border border-rose-500/40 bg-rose-500/15 px-1 text-[9px] font-bold text-rose-500">
                                OFF
                              </span>
                            )}
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-[10px] text-[var(--text-secondary)]">
                            <span>
                              {d.online
                                ? `${d.usedPct ?? 0}% used • ${d.freeGb ?? 0}/${d.totalGb ?? 0} GB free`
                                : 'Unplugged'}
                            </span>
                            {isEditor && (
                              <button
                                type="button"
                                disabled={savingSettings}
                                onClick={() => handleToggleHideDrive(d.driveKey)}
                                title={`Hide drive ${d.drive}`}
                                aria-label={`Hide drive ${d.drive}`}
                                className="no-print inline-flex h-5 w-5 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-rose-500 hover:text-rose-500"
                              >
                                <EyeOff className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                          </span>
                        </div>
                        <GrafanaLcdBarGauge percent={d.usedPct ?? 0} online={d.online} segments={24} />
                      </div>
                    );
                  })
                )}
              </div>

              {isEditor && hiddenDrivesList.length > 0 && (
                <div className="no-print mt-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-2 font-mono text-[10px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">HIDDEN DRIVES:</span>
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
                        className="inline-flex h-5 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 font-bold text-[var(--text-primary)] hover:border-lab-500"
                      >
                        <Eye className="h-2.5 w-2.5 text-lab-500" aria-hidden="true" />
                        <span>{d.drive}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {totalUsedGb !== null && (
                <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 font-mono text-[10px] text-[var(--text-secondary)] tabular-nums">
                  <span>USED: {totalUsedGb} GB</span>
                  <span className="font-bold text-cyan-600 dark:text-cyan-400">
                    FREE: {summary.totalFreeGb} / {summary.totalCapacityGb} GB
                  </span>
                </div>
              )}
            </GrafanaPanel>
          </section>

          {/* ROW 2: Grafana Time-Series Ping Latency (7 cols) + Storage Capacity Bar Panel (5 cols) */}
          <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <GrafanaPanel
              title="PING RTT // TIME SERIES"
              badge="MS"
              live={agentOnline}
              className="lg:col-span-7"
            >
              {latencyTrendSeries.length === 0 ? (
                <div className="flex h-60 items-center justify-center font-mono text-xs text-[var(--text-secondary)]">
                  NO TIME-SERIES DATA IN RANGE
                </div>
              ) : (
                <>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={latencyTrendSeries} margin={{ top: 6, right: 10, left: -14, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="2 3" stroke="var(--border-subtle)" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                          tickLine={false}
                          axisLine={{ stroke: 'var(--border-subtle)' }}
                          minTickGap={22}
                        />
                        <YAxis
                          tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                          tickLine={false}
                          axisLine={false}
                          unit="ms"
                        />
                        <Tooltip content={<GrafanaTooltip />} />
                        {summary.avgPingMs !== null && (
                          <ReferenceLine
                            y={summary.avgPingMs}
                            stroke="#ff5c1a"
                            strokeDasharray="3 3"
                            strokeOpacity={0.65}
                          />
                        )}
                        {visibleChartServers.map((srvName, idx) => (
                          <Line
                            key={srvName}
                            type="linear"
                            dataKey={srvName}
                            name={srvName}
                            unit=" ms"
                            stroke={GRAFANA_SERIES_COLORS[idx % GRAFANA_SERIES_COLORS.length]}
                            strokeWidth={2}
                            dot={latencyTrendSeries.length <= 20 ? { r: 2 } : false}
                            activeDot={{ r: 4, strokeWidth: 0 }}
                            connectNulls={false}
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <GrafanaLegendTable rows={pingLegendRows} />
                </>
              )}
            </GrafanaPanel>

            <GrafanaPanel
              title="STORAGE POOL ALLOCATION"
              badge="GB"
              className="lg:col-span-5"
            >
              {driveChartData.length === 0 ? (
                <div className="flex h-64 items-center justify-center font-mono text-xs text-[var(--text-secondary)]">
                  NO ACTIVE DRIVES
                </div>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={driveChartData} margin={{ top: 8, right: 10, left: -8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="2 3" stroke="var(--border-subtle)" vertical={false} />
                      <XAxis
                        dataKey="drive"
                        tick={{ fontSize: 11, fill: 'var(--text-primary)', fontFamily: 'JetBrains Mono', fontWeight: 700 }}
                        tickLine={false}
                        axisLine={{ stroke: 'var(--border-subtle)' }}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                        tickLine={false}
                        axisLine={false}
                        unit="GB"
                      />
                      <Tooltip content={<GrafanaTooltip />} />
                      <Legend wrapperStyle={{ fontSize: '10px', fontFamily: 'JetBrains Mono', paddingTop: '8px' }} />
                      <Bar dataKey="usedGb" stackId="pool" name="USED" unit=" GB" fill="#ff5c1a" />
                      <Bar dataKey="freeGb" stackId="pool" name="FREE" unit=" GB" fill="#22d3ee" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </GrafanaPanel>
          </section>

          {/* ROW 3: Grafana Daily Availability SLA ComposedChart */}
          {dailyAvailabilitySeries.length > 0 && (
            <GrafanaPanel title="DAILY AVAILABILITY SLA // NODES & CCTV" badge="% + ALERTS">
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={dailyAvailabilitySeries} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 3" stroke="var(--border-subtle)" />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--border-subtle)' }}
                    />
                    <YAxis
                      yAxisId="left"
                      domain={[0, 100]}
                      unit="%"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      allowDecimals={false}
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<GrafanaTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '10px', fontFamily: 'JetBrains Mono', paddingTop: '6px' }} />
                    <ReferenceLine yAxisId="left" y={99} stroke="#a3e635" strokeDasharray="3 3" strokeOpacity={0.45} />
                    <Bar
                      yAxisId="right"
                      dataKey="incidents"
                      name="ALERTS"
                      fill="#f43f5e"
                      radius={[2, 2, 0, 0]}
                      maxBarSize={22}
                    />
                    <Line
                      yAxisId="left"
                      type="stepAfter"
                      dataKey="serverSlaPct"
                      name="NODES SLA"
                      unit="%"
                      stroke="#22d3ee"
                      strokeWidth={2}
                      dot={{ r: 2.5 }}
                    />
                    <Line
                      yAxisId="left"
                      type="stepAfter"
                      dataKey="cctvSlaPct"
                      name="CCTV REC SLA"
                      unit="%"
                      stroke="#a3e635"
                      strokeWidth={2}
                      dot={{ r: 2.5 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </GrafanaPanel>
          )}

          {/* Event Stream / Log Table */}
          <GrafanaPanel
            title={`TELEMETRY STREAM LOGS (${filteredHistory.length})`}
            badge="EVENTS"
            bodyClassName="p-0"
            headerRight={
              <div className="no-print flex flex-wrap items-center gap-1">
                {[
                  { key: 'all', label: 'ALL' },
                  { key: 'incidents', label: `ALERTS (${summary.incidentCount})` },
                  { key: 'routine', label: 'SYNC' },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setEventFilter(f.key)}
                    aria-pressed={eventFilter === f.key}
                    className={`h-6 rounded border px-2 font-mono text-[10px] font-bold transition ${
                      eventFilter === f.key
                        ? 'border-lab-500 bg-lab-500 text-zinc-950'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                {isEditor && rawHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Purge all server & CCTV telemetry history from Cloud?')) {
                        onClearHistory?.();
                      }
                    }}
                    className="inline-flex h-6 items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 font-mono text-[10px] font-bold text-rose-500 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>PURGE</span>
                  </button>
                )}
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    <th className="py-2.5 pl-4 pr-3">Timestamp</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Nodes</th>
                    <th className="px-3 py-2.5">Avg RTT</th>
                    <th className="px-3 py-2.5">CCTV</th>
                    <th className="py-2.5 pl-3 pr-4">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px] tabular-nums">
                  {filteredHistory.slice(0, visibleLogs).map((rec) => {
                    const badge = EVENT_BADGE_MAP[rec.eventType] || EVENT_BADGE_MAP.routine;
                    return (
                      <tr key={rec.id} className="hover:bg-[var(--bg-elevated)]/40">
                        <td className="whitespace-nowrap py-2 pl-4 pr-3 text-[var(--text-secondary)]">
                          {formatModifiedDate(rec.timestamp)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span className="font-bold text-lime-600 dark:text-lime-400">{rec.serversUp} UP</span>
                          {rec.serversDown > 0 && (
                            <span className="ml-1.5 font-bold text-rose-500">• {rec.serversDown} DOWN</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[var(--text-primary)]">
                          {rec.avgLatencyMs !== null && rec.avgLatencyMs !== undefined ? `${rec.avgLatencyMs} ms` : '—'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          {rec.cctv ? (
                            <span
                              className={`font-bold ${
                                rec.cctv.status === 'RECORDING'
                                  ? 'text-lime-600 dark:text-lime-400'
                                  : 'text-rose-500'
                              }`}
                            >
                              {rec.cctv.status} ({rec.cctv.activeDrive || '-'})
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2 pl-3 pr-4 font-sans text-[11px] text-[var(--text-secondary)]">
                          {rec.eventMessage ||
                            (rec.serversDown > 0
                              ? `Node down: ${(rec.servers || [])
                                  .filter((s) => s.status === 'DOWN')
                                  .map((s) => s.name)
                                  .join(', ')}`
                              : 'All systems nominal')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredHistory.length > visibleLogs && (
              <div className="no-print border-t border-[var(--border-subtle)] p-2.5 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLogs((n) => n + 40)}
                  className="inline-flex h-7 items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-[10px] font-bold uppercase text-[var(--text-primary)] hover:border-lab-500"
                >
                  LOAD MORE ({filteredHistory.length - visibleLogs} LEFT)
                </button>
              </div>
            )}
          </GrafanaPanel>
        </>
      )}
    </div>
  );
}
