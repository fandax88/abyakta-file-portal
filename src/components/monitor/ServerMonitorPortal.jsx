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
  GrafanaPanel,
  GrafanaStatPanel,
  GrafanaTooltip,
  GrafanaTimeBar,
} from './GrafanaWidgets.jsx';
import {
  clearCloudInfraHistory,
  computeInfraAnalytics,
  DEFAULT_INFRA_SETTINGS,
  exportInfraHistoryCsv,
  fetchCloudInfraTelemetry,
  filterAndSortInfraHistory,
  getPresetDateRange,
  mergeInfraRecordsWithIncidents,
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
        setError(err?.message || 'Failed to load server & CCTV telemetry.');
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
      onNotify?.('All server & CCTV telemetry history cleared.', 'info');
    } catch (err) {
      if (err?.status === 401) onAuthExpired?.();
      onNotify?.(`Failed to clear server telemetry: ${err.message}`, 'error');
    }
  };

  const handleUpdateSettings = async (nextSettings, successMessage = 'Display settings synced to Cloud.') => {
    if (!isEditor || !editorToken) {
      onOpenAuthModal?.();
      onNotify?.('Sign in to Editor Mode (Admin PIN) to manage Hide / Maintenance settings.', 'error');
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
      onNotify?.(`Failed to save settings to Cloud: ${err.message}`, 'error');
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
    onCopyText?.(url.toString(), 'Server & CCTV Client Report Link');
  };

  const mergedInfraHistory = useMemo(
    () => mergeInfraRecordsWithIncidents(infraData?.history || [], infraData?.incidents || []),
    [infraData]
  );

  const filteredHistory = useMemo(
    () =>
      filterAndSortInfraHistory(mergedInfraHistory, {
        fromDate,
        toDate,
        sortBy: 'timestamp_desc',
      }),
    [mergedInfraHistory, fromDate, toDate]
  );

  const clientAnalytics = useMemo(
    () =>
      computeInfraAnalytics(filteredHistory, infraData?.latest || null, infraSettings, {
        dailyRollups: infraData?.dailyRollups || [],
        fromDate,
        toDate,
      }),
    [filteredHistory, infraData, infraSettings, fromDate, toDate]
  );

  const periodLabel =
    fromDate && toDate
      ? `${fromDate} → ${toDate}`
      : fromDate
        ? `Since ${fromDate}`
        : toDate
          ? `Until ${toDate}`
          : 'All Recorded';

  const srvSla = clientAnalytics.summary.overallServerSlaPct;
  const cctvSla = clientAnalytics.summary.overallCctvSlaPct;
  const clientVerdict =
    srvSla === null && cctvSla === null
      ? {
          title: 'NO TELEMETRY SAMPLES IN RANGE',
          desc: 'Ensure the local monitoring agent is running or expand the selected date range.',
          tone: 'neutral',
        }
      : (srvSla ?? 100) >= 99 && (cctvSla ?? 100) >= 99 && infraData?.agentOnline
        ? {
            title: 'SLA OPTIMAL // INFRASTRUCTURE & CCTV NOMINAL',
            desc: `All network nodes & servers operated stably (${srvSla ?? 100}% SLA) and D-ViewCam CCTV recording remained healthy (${cctvSla ?? 100}% SLA).`,
            tone: 'emerald',
          }
        : (srvSla ?? 100) >= 95 && (cctvSla ?? 100) >= 95
          ? {
              title: 'OPERATIONAL WITH MINOR ALERTS',
              desc: `${clientAnalytics.summary.incidentCount} alert(s) recorded during ${periodLabel} with ${srvSla ?? '—'}% node availability and ${cctvSla ?? '—'}% CCTV uptime.`,
              tone: 'amber',
            }
          : {
              title: 'CRITICAL // SIGNIFICANT OUTAGES DETECTED',
              desc: `Node availability (${srvSla ?? '—'}%) or CCTV recording (${cctvSla ?? '—'}%) dropped below target SLA. Technical review recommended.`,
              tone: 'rose',
            };

  return (
    <div className="space-y-4">
      {/* Sub-Navigation Bar khusus Monitoring Server */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
          role="tablist"
          aria-label="Server & CCTV Monitoring Views"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'live'}
            onClick={() => handleChangeSubView('live')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 font-mono text-[11px] font-bold uppercase tracking-wide transition ${
              subView === 'live'
                ? 'bg-lab-500 text-zinc-950 brutal-active'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Server className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Live Server &amp; CCTV</span>
            {infraData?.lastPushAt && (
              <span
                className={`h-2 w-2 rounded-full ${
                  infraData.agentOnline ? 'bg-lime-400' : 'bg-rose-500 animate-pulse'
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
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 font-mono text-[11px] font-bold uppercase tracking-wide transition ${
              subView === 'client'
                ? 'bg-lime-400 text-zinc-950 brutal-active'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FileBarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Client Report (PDF)</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {isEditor ? (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-lime-500/40 bg-lime-500/15 px-3 font-mono text-[10px] font-bold uppercase text-lime-700 dark:text-lime-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>EDITOR // MANAGE ACTIVE</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-mono text-[10px] font-bold uppercase text-[var(--text-secondary)] hover:border-lab-500 hover:text-[var(--text-primary)]"
              title="Sign in to Editor Mode with Admin PIN to manage Hide Server, Maintenance Mode, and Hide Drive"
            >
              <Lock className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
              <span>PUBLIC // LOGIN EDITOR</span>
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
        /* VIEW: LAPORAN KLIEN SERVER & CCTV (POV CLIENT — GRAFANA EDITORIAL STYLE, ZERO IP) */
        <div className="space-y-3">
          <section className="grafana-panel print-avoid-break border-l-4 border-l-lab-500 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded border border-lab-500/40 bg-lab-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-lab-600 dark:text-lab-400">
                  <FileBarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>SLA REPORT // INFRASTRUCTURE &amp; CCTV</span>
                </div>
                <h2 className="mt-2 font-display text-xl font-extrabold uppercase tracking-tight text-[var(--text-primary)] sm:text-2xl">
                  SERVER, ROUTER &amp; CCTV REPORT
                </h2>
                <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                  RANGE: <strong className="text-[var(--text-primary)]">{periodLabel}</strong> • GENERATED:{' '}
                  {formatModifiedDate(new Date().toISOString())} • ZERO-IP PROTECTED
                </p>
              </div>

              <div className="no-print flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyClientReportLink}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-[11px] font-bold uppercase text-[var(--text-primary)] hover:border-lab-500"
                >
                  <Share2 className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
                  <span>Share Link</span>
                </button>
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
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-[11px] font-bold uppercase text-[var(--text-primary)] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-lab-500 bg-lab-500 px-3.5 font-mono text-[11px] font-bold uppercase text-zinc-950 shadow-brutal-sm hover:bg-lab-400"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Print / PDF</span>
                </button>
              </div>
            </div>

            <div
              className={`mt-4 flex items-start gap-2.5 rounded-md border p-3 text-xs ${
                clientVerdict.tone === 'emerald'
                  ? 'border-lime-500/40 bg-lime-500/10 text-lime-900 dark:text-lime-200'
                  : clientVerdict.tone === 'amber'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                    : clientVerdict.tone === 'rose'
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {clientVerdict.tone === 'emerald' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime-500" aria-hidden="true" />
              ) : clientVerdict.tone === 'amber' ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
              ) : clientVerdict.tone === 'rose' ? (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
              ) : (
                <Activity className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <div>
                <p className="font-mono text-xs font-bold uppercase">{clientVerdict.title}</p>
                <p className="mt-0.5 opacity-90">{clientVerdict.desc}</p>
              </div>
            </div>
          </section>

          <GrafanaTimeBar
            fromDate={fromDate}
            toDate={toDate}
            activePreset={activePreset}
            onSelectPreset={applyPreset}
            onChangeFrom={(val) => {
              setActivePreset('custom');
              handleChangeDateRange(val, toDate);
            }}
            onChangeTo={(val) => {
              setActivePreset('custom');
              handleChangeDateRange(fromDate, val);
            }}
          />

          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <GrafanaStatPanel
              label="Server & Router SLA"
              value={srvSla !== null ? srvSla : '—'}
              unit={srvSla !== null ? '%' : ''}
              tone="lime"
              icon={Server}
              subtext={`Active ${clientAnalytics.summary.latestServersUp}/${clientAnalytics.summary.latestServersTotal}${
                clientAnalytics.summary.latestServersMaintenance > 0
                  ? ` • ${clientAnalytics.summary.latestServersMaintenance} maint`
                  : ''
              }`}
            />
            <GrafanaStatPanel
              label="CCTV Rec SLA"
              value={cctvSla !== null ? cctvSla : '—'}
              unit={cctvSla !== null ? '%' : ''}
              tone="orange"
              icon={Video}
              subtext={`State: ${clientAnalytics.summary.latestCctvStatus}`}
            />
            <GrafanaStatPanel
              label="Avg Ping RTT"
              value={clientAnalytics.summary.avgPingMs !== null ? clientAnalytics.summary.avgPingMs : '—'}
              unit={clientAnalytics.summary.avgPingMs !== null ? 'ms' : ''}
              tone="cyan"
              icon={Clock}
              subtext={`${clientAnalytics.summary.totalPushRecords} samples`}
            />
            <GrafanaStatPanel
              label="CCTV Free Pool"
              value={clientAnalytics.summary.totalFreeGb !== null ? clientAnalytics.summary.totalFreeGb : '—'}
              unit={clientAnalytics.summary.totalFreeGb !== null ? 'GB' : ''}
              tone="amber"
              icon={HardDrive}
              subtext={`${clientAnalytics.summary.incidentCount} alerts`}
            />
          </section>

          {clientAnalytics.dailyAvailabilitySeries.length > 0 && (
            <GrafanaPanel title={`DAILY SLA // ${periodLabel}`} badge="% + ALERTS">
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={clientAnalytics.dailyAvailabilitySeries}
                    margin={{ top: 8, right: 10, left: -14, bottom: 0 }}
                  >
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
                      name="CCTV SLA"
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

          <GrafanaPanel
            title={`NODE SLA BREAKDOWN (${clientAnalytics.serverStats.length})`}
            badge="ZERO-IP"
            bodyClassName="p-0"
          >
            {clientAnalytics.serverStats.length === 0 ? (
              <div className="p-10 text-center font-mono text-xs text-[var(--text-secondary)]">
                NO DATA AVAILABLE
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                      <th className="py-2.5 pl-4 pr-3">Node</th>
                      <th className="px-3 py-2.5">State</th>
                      <th className="px-3 py-2.5">Avg RTT</th>
                      <th className="px-3 py-2.5">Samples (UP/DOWN)</th>
                      <th className="py-2.5 pl-3 pr-4 text-right">SLA %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px] tabular-nums">
                    {clientAnalytics.serverStats.map((srv) => (
                      <tr key={srv.name}>
                        <td className="py-2.5 pl-4 pr-3 font-sans">
                          <p className="font-semibold text-[var(--text-primary)]">{srv.name}</p>
                          {srv.isMaintenance && srv.maintenanceNote && (
                            <p className="font-mono text-[10px] text-amber-600 dark:text-amber-300">
                              Note: {srv.maintenanceNote}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {srv.isMaintenance ? (
                            <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                              <Wrench className="h-3 w-3" aria-hidden="true" />
                              MAINT
                            </span>
                          ) : (
                            <span
                              className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                srv.latestStatus === 'UP'
                                  ? 'border-lime-500/40 bg-lime-500/15 text-lime-700 dark:text-lime-300'
                                  : 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                              }`}
                            >
                              {srv.latestStatus || 'N/A'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[var(--text-primary)]">
                          {srv.avgLatencyMs !== null ? `${srv.avgLatencyMs} ms` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                          <span className="text-lime-600 dark:text-lime-400">{srv.up}</span> /{' '}
                          <span className="text-rose-500">{srv.down}</span>
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-right font-bold">
                          <span
                            className={
                              srv.isMaintenance
                                ? 'text-amber-600 dark:text-amber-300'
                                : (srv.uptimePct ?? 0) >= 99
                                  ? 'text-lime-600 dark:text-lime-400'
                                  : 'text-rose-500'
                            }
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
          </GrafanaPanel>
        </div>
      )}
    </div>
  );
}
