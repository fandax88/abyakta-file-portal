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
  Trash2,
} from 'lucide-react';
import {
  GrafanaPanel,
  GrafanaStatPanel,
  GrafanaTooltip,
  GrafanaLegendTable,
  GrafanaTimeBar,
} from './GrafanaWidgets.jsx';
import {
  computeAnalyticsBundle,
  exportFilteredHistoryCsv,
  filterAndSortHistory,
  getPresetDateRange,
} from '../../utils/monitorApi.js';
import { formatModifiedDate } from '../../utils/fileHelpers.js';

export default function MonitorAnalyticsView({
  mode, // 'analytics' | 'client'
  domains,
  reports,
  historyRecords,
  dailyRollups = [],
  storageMeta = null,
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
    () =>
      computeAnalyticsBundle(filteredRecords, domains, reports, {
        dailyRollups,
        fromDate,
        toDate,
        domainFilter,
        statusFilter,
      }),
    [filteredRecords, domains, reports, dailyRollups, fromDate, toDate, domainFilter, statusFilter]
  );

  const {
    slaSummary,
    dailySlaSeries,
    latencySeries,
    statusDistribution,
    domainComparison,
    serviceQualityRadar,
    expiryTimeline,
  } = analytics;

  // Remap Donut colors ke palette Grafana (Lime / Amber / Rose)
  const grafanaStatusDist = useMemo(
    () =>
      statusDistribution.map((s) => ({
        ...s,
        color: s.key === 'online' ? '#a3e635' : s.key === 'warning' ? '#facc15' : '#f43f5e',
      })),
    [statusDistribution]
  );

  // Sparkline & Legend table data untuk Grafana Stat & Time-Series panels
  const latencySpark = useMemo(
    () => latencySeries.slice(-24).map((p) => ({ v: p.latencyMs })),
    [latencySeries]
  );
  const uptimeSpark = useMemo(
    () => dailySlaSeries.slice(-20).map((d) => ({ v: d.uptimePct })),
    [dailySlaSeries]
  );
  const latencyLegendRows = useMemo(() => {
    const lats = latencySeries.map((p) => p.latencyMs).filter((v) => Number.isFinite(v));
    const hScores = latencySeries.map((p) => p.healthScore).filter((v) => Number.isFinite(v));
    const calc = (arr) =>
      arr.length > 0
        ? {
            last: arr[arr.length - 1],
            min: Math.min(...arr),
            avg: Math.round(arr.reduce((a, b) => a + b, 0) / arr.length),
            max: Math.max(...arr),
          }
        : { last: null, min: null, avg: null, max: null };
    return [
      { name: 'TTFB Latency', color: '#ff5c1a', unit: ' ms', ...calc(lats) },
      { name: 'Health Score', color: '#a3e635', unit: '/100', ...calc(hScores) },
    ];
  }, [latencySeries]);

  const applyPreset = (presetKey) => {
    setActivePreset(presetKey);
    const { from, to } = getPresetDateRange(presetKey);
    onChangeDateRange(from, to);
  };

  const periodLabel =
    fromDate && toDate
      ? `${fromDate} → ${toDate}`
      : fromDate
        ? `Since ${fromDate}`
        : toDate
          ? `Until ${toDate}`
          : 'All Recorded';

  const slaVerdict =
    slaSummary.slaUptimePct === null
      ? {
          title: 'NO SAMPLES IN SELECTED TIME RANGE',
          desc: 'Run a domain probe or expand the report date range.',
          tone: 'neutral',
        }
      : slaSummary.slaUptimePct >= 99.5 && slaSummary.downChecks === 0
        ? {
            title: 'SLA OPTIMAL // ALL SYSTEMS NOMINAL',
            desc: `${slaSummary.slaUptimePct}% availability with ${slaSummary.avgLatency ?? '—'} ms average TTFB and zero downtime.`,
            tone: 'emerald',
          }
        : slaSummary.slaUptimePct >= 95
          ? {
              title: 'DEGRADED // MINOR WARNINGS DETECTED',
              desc: `${slaSummary.slaUptimePct}% availability with ${slaSummary.incidentCount} warning/incident event(s).`,
              tone: 'amber',
            }
          : {
              title: 'CRITICAL // SLA BREACH DETECTED',
              desc: `Availability dropped to ${slaSummary.slaUptimePct}% (${slaSummary.downChecks} DOWN probes). Immediate investigation recommended.`,
              tone: 'rose',
            };

  return (
    <div className="space-y-3">
      {/* Executive Client Report Header (Grafana Editorial — Zero AI Blue/Purple Gradient) */}
      {isClientPov && (
        <section className="grafana-panel print-avoid-break border-l-4 border-l-lab-500 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded border border-lab-500/40 bg-lab-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-lab-600 dark:text-lab-400">
                <FileBarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>SLA REPORT // CLIENT VIEW</span>
              </div>
              <h2 className="mt-2 font-display text-xl font-extrabold uppercase tracking-tight text-[var(--text-primary)] sm:text-2xl">
                DOMAIN HEALTH REPORT{domainFilter !== 'all' ? ` // ${domainFilter}` : ''}
              </h2>
              <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                RANGE: <strong className="text-[var(--text-primary)]">{periodLabel}</strong> • GENERATED:{' '}
                {formatModifiedDate(new Date().toISOString())}
                {storageMeta ? ` • TIERED 2Y (${storageMeta.rollupDays}D ARCHIVE)` : ''}
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onCopyShareLink}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-[11px] font-bold uppercase text-[var(--text-primary)] hover:border-lab-500"
              >
                <Share2 className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
                <span>Share Link</span>
              </button>
              <button
                type="button"
                onClick={() => exportFilteredHistoryCsv(filteredRecords, { fromDate, toDate, domainFilter })}
                disabled={filteredRecords.length === 0}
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
              slaVerdict.tone === 'emerald'
                ? 'border-lime-500/40 bg-lime-500/10 text-lime-900 dark:text-lime-200'
                : slaVerdict.tone === 'amber'
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                  : slaVerdict.tone === 'rose'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
            }`}
          >
            {slaVerdict.tone === 'emerald' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime-500" aria-hidden="true" />
            ) : slaVerdict.tone === 'amber' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            ) : slaVerdict.tone === 'rose' ? (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
            ) : (
              <Activity className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <div>
              <p className="font-mono text-xs font-bold uppercase">{slaVerdict.title}</p>
              <p className="mt-0.5 opacity-90">{slaVerdict.desc}</p>
            </div>
          </div>
        </section>
      )}

      {/* Compact Grafana Time-Range & Filter Bar */}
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
              aria-label="Filter by domain"
              value={domainFilter}
              onChange={(e) => onChangeDomainFilter(e.target.value)}
              className="h-7 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 font-mono text-[11px] font-semibold text-[var(--text-primary)] focus:border-lab-500 focus:outline-none"
            >
              <option value="all">ALL DOMAINS ({domains.length})</option>
              {domains.map((d) => (
                <option key={d.domain} value={d.domain}>
                  {d.domain}
                </option>
              ))}
            </select>

            <div className="relative">
              <ArrowUpDown
                className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <select
                aria-label="Sort probe history"
                value={sortBy}
                onChange={(e) => onChangeSortBy(e.target.value)}
                className="h-7 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-6 pr-2 font-mono text-[11px] font-semibold text-[var(--text-primary)] focus:border-lab-500 focus:outline-none"
              >
                <option value="timestamp_desc">NEWEST</option>
                <option value="timestamp_asc">OLDEST</option>
                <option value="latency_desc">TTFB HIGH</option>
                <option value="latency_asc">TTFB LOW</option>
                <option value="health_asc">HEALTH LOW</option>
                <option value="health_desc">HEALTH HIGH</option>
                <option value="status_severity">DOWN FIRST</option>
                <option value="domain_asc">DOMAIN A-Z</option>
              </select>
            </div>

            {!isClientPov && (
              <button
                type="button"
                onClick={() => exportFilteredHistoryCsv(filteredRecords, { fromDate, toDate, domainFilter })}
                disabled={filteredRecords.length === 0}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-[10px] font-bold uppercase text-[var(--text-primary)] hover:border-lab-500 disabled:opacity-40"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>CSV</span>
              </button>
            )}
          </>
        }
      />

      {/* 4 Grafana Stat Panels with Inline Sparklines */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <GrafanaStatPanel
          label="SLA Uptime"
          value={slaSummary.slaUptimePct !== null ? slaSummary.slaUptimePct : '—'}
          unit={slaSummary.slaUptimePct !== null ? '%' : ''}
          tone={
            slaSummary.slaUptimePct === null
              ? 'neutral'
              : slaSummary.slaUptimePct >= 99
                ? 'lime'
                : slaSummary.slaUptimePct >= 95
                  ? 'amber'
                  : 'rose'
          }
          icon={CheckCircle2}
          sparklineData={uptimeSpark}
          subtext={`${slaSummary.totalChecks} checks • ${slaSummary.downChecks} down`}
        />

        <GrafanaStatPanel
          label="TTFB Latency"
          value={slaSummary.avgLatency !== null ? slaSummary.avgLatency : '—'}
          unit={slaSummary.avgLatency !== null ? 'ms' : ''}
          tone="orange"
          icon={Clock}
          sparklineData={latencySpark}
          subtext={`P95 ${slaSummary.p95Latency ?? '—'}ms • Max ${slaSummary.maxLatency ?? '—'}ms`}
        />

        <GrafanaStatPanel
          label="Health / Sec"
          value={slaSummary.totalChecks > 0 ? slaSummary.avgHealthScore : '—'}
          unit={slaSummary.totalChecks > 0 ? '/100' : ''}
          tone="cyan"
          icon={ShieldCheck}
          subtext={`Hdr ${slaSummary.avgSecurityScore}/100 • Mail ${slaSummary.avgEmailScore}/100`}
        />

        <GrafanaStatPanel
          label="Alerts / Warn"
          value={slaSummary.incidentCount}
          tone={slaSummary.downChecks > 0 ? 'rose' : slaSummary.warningChecks > 0 ? 'amber' : 'lime'}
          icon={AlertTriangle}
          subtext={`${slaSummary.warningChecks} warn • ${slaSummary.downChecks} critical`}
        />
      </section>

      {filteredRecords.length === 0 ? (
        <GrafanaPanel title="TELEMETRY // EMPTY RANGE" badge="0 RECORDS">
          <div className="py-12 text-center">
            <FileBarChart2 className="mx-auto h-7 w-7 text-lab-500" aria-hidden="true" />
            <h3 className="mt-3 font-display text-base font-bold text-[var(--text-primary)]">
              NO LOGS IN {periodLabel}
            </h3>
            <p className="mx-auto mt-1 max-w-md font-mono text-xs text-[var(--text-secondary)]">
              Run a domain probe to start recording time-series metrics in these Grafana panels.
            </p>
            {domains.length > 0 && (
              <button
                type="button"
                disabled={isScanning}
                onClick={onScanNow}
                className="no-print mt-4 inline-flex h-9 items-center gap-1.5 rounded-md border border-lab-500 bg-lab-500 px-4 font-mono text-xs font-bold uppercase text-zinc-950 shadow-brutal-sm hover:bg-lab-400 disabled:opacity-50"
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                <span>SCAN NOW ({domains.length})</span>
              </button>
            )}
          </div>
        </GrafanaPanel>
      ) : (
        <>
          {/* Grafana State Timeline / Daily Heartbeat Strip */}
          {dailySlaSeries.length > 0 && (
            <GrafanaPanel
              title={`STATE TIMELINE // ${dailySlaSeries.length} DAYS`}
              badge="HEARTBEAT"
              headerRight={
                <span className="font-mono text-[11px] font-bold text-lime-600 dark:text-lime-400 tabular-nums">
                  {slaSummary.slaUptimePct}% UP
                </span>
              }
            >
              <div className="flex items-end gap-[3px] overflow-x-auto pb-1">
                {dailySlaSeries.map((day) => {
                  const barColor =
                    day.down > 0
                      ? 'bg-rose-500 hover:bg-rose-400'
                      : day.warning > 0
                        ? 'bg-amber-400 hover:bg-amber-300'
                        : 'bg-lime-400 hover:bg-lime-300';
                  return (
                    <div
                      key={day.date}
                      title={`${day.date} • Uptime ${day.uptimePct}% (${day.online} OK, ${day.warning} Warn, ${day.down} Down) • Avg ${day.avgLatency} ms`}
                      className={`h-8 min-w-[8px] flex-1 rounded-[2px] transition ${barColor}`}
                    />
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-[var(--text-secondary)]">
                <span>{dailySlaSeries[0]?.shortDate}</span>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-[1px] bg-lime-400" /> OK
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-[1px] bg-amber-400" /> WARN
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-[1px] bg-rose-500" /> DOWN
                  </span>
                </div>
                <span>{dailySlaSeries[dailySlaSeries.length - 1]?.shortDate}</span>
              </div>
            </GrafanaPanel>
          )}

          {/* ROW 1: Grafana Time-Series TTFB + Health Score (8 cols) + Donut Distribution (4 cols) */}
          <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <GrafanaPanel
              title="HTTP TTFB LATENCY & HEALTH // TIME SERIES"
              badge="MS + SCORE"
              live
              className="lg:col-span-8"
              headerRight={
                slaSummary.avgLatency !== null && (
                  <span className="font-mono text-[10px] font-bold text-lab-600 dark:text-lab-400 tabular-nums">
                    AVG {slaSummary.avgLatency}ms • P95 {slaSummary.p95Latency}ms
                  </span>
                )
              }
            >
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={latencySeries} margin={{ top: 6, right: 10, left: -14, bottom: 0 }}>
                    <defs>
                      <linearGradient id="grafanaTtfbGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ff5c1a" stopOpacity={0.34} />
                        <stop offset="95%" stopColor="#ff5c1a" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="2 3" stroke="var(--border-subtle)" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--border-subtle)' }}
                      minTickGap={24}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      unit="ms"
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, 100]}
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<GrafanaTooltip />} />
                    {slaSummary.avgLatency !== null && (
                      <ReferenceLine
                        yAxisId="left"
                        y={slaSummary.avgLatency}
                        stroke="#facc15"
                        strokeDasharray="3 3"
                        strokeOpacity={0.7}
                      />
                    )}
                    <Area
                      yAxisId="left"
                      type="linear"
                      dataKey="latencyMs"
                      name="TTFB Latency"
                      unit=" ms"
                      stroke="#ff5c1a"
                      strokeWidth={2}
                      fill="url(#grafanaTtfbGrad)"
                    />
                    <Line
                      yAxisId="right"
                      type="stepAfter"
                      dataKey="healthScore"
                      name="Health Score"
                      unit="/100"
                      stroke="#a3e635"
                      strokeWidth={2}
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <GrafanaLegendTable rows={latencyLegendRows} />
            </GrafanaPanel>

            <GrafanaPanel
              title="CHECK STATUS RATIO"
              badge="DONUT"
              className="lg:col-span-4"
            >
              <div className="relative h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={grafanaStatusDist}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={80}
                      paddingAngle={2}
                      stroke="var(--bg-surface)"
                      strokeWidth={2}
                    >
                      {grafanaStatusDist.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<GrafanaTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                    {slaSummary.slaUptimePct}%
                  </span>
                  <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-[var(--text-secondary)]">
                    SLA UP
                  </span>
                </div>
              </div>

              <div className="mt-2 space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5 font-mono text-[10px]">
                {grafanaStatusDist.map((item) => (
                  <div key={item.key} className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                      <span className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: item.color }} />
                      <span>{item.name}</span>
                    </span>
                    <span className="font-bold text-[var(--text-primary)] tabular-nums">
                      {item.value} ({Math.round((item.value / slaSummary.totalChecks) * 100)}%)
                    </span>
                  </div>
                ))}
              </div>
            </GrafanaPanel>
          </section>

          {/* ROW 2: Daily Volume + Uptime % (7 cols) + 6-Axis Radar (5 cols) */}
          <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <GrafanaPanel
              title="DAILY PROBE VOLUME & UPTIME SLA"
              badge="STACKED BAR"
              className="lg:col-span-7"
            >
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={dailySlaSeries} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 3" stroke="var(--border-subtle)" />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--border-subtle)' }}
                    />
                    <YAxis
                      yAxisId="left"
                      allowDecimals={false}
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, 100]}
                      unit="%"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<GrafanaTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '10px', fontFamily: 'JetBrains Mono', paddingTop: '6px' }} />
                    <Bar yAxisId="left" dataKey="online" stackId="a" name="OK" fill="#a3e635" />
                    <Bar yAxisId="left" dataKey="warning" stackId="a" name="WARN" fill="#facc15" />
                    <Bar yAxisId="left" dataKey="down" stackId="a" name="DOWN" fill="#f43f5e" radius={[2, 2, 0, 0]} />
                    <Line
                      yAxisId="right"
                      type="stepAfter"
                      dataKey="uptimePct"
                      name="SLA %"
                      unit="%"
                      stroke="#22d3ee"
                      strokeWidth={2}
                      dot={{ r: 2.5 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </GrafanaPanel>

            <GrafanaPanel
              title="6-DIMENSION QUALITY RADAR"
              badge="0-100"
              className="lg:col-span-5"
            >
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={serviceQualityRadar} cx="50%" cy="50%" outerRadius="72%">
                    <PolarGrid stroke="var(--border-subtle)" />
                    <PolarAngleAxis
                      dataKey="metric"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                    />
                    <PolarRadiusAxis
                      angle={30}
                      domain={[0, 100]}
                      tick={{ fontSize: 9, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                    />
                    <Radar
                      name="Score"
                      dataKey="score"
                      stroke="#ff5c1a"
                      fill="#ff5c1a"
                      fillOpacity={0.28}
                      strokeWidth={2}
                    />
                    <Tooltip content={<GrafanaTooltip />} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </GrafanaPanel>
          </section>

          {/* ROW 3: Per-Domain Comparison + SSL/RDAP Expiry Timeline */}
          <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <GrafanaPanel
              title="PER-DOMAIN LATENCY & HEALTH"
              badge="BENCHMARK"
              className="lg:col-span-6"
            >
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={domainComparison}
                    layout="vertical"
                    margin={{ top: 4, right: 14, left: 8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="2 3" stroke="var(--border-subtle)" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                    />
                    <YAxis
                      type="category"
                      dataKey="domain"
                      width={130}
                      tick={{ fontSize: 10, fill: 'var(--text-primary)', fontFamily: 'JetBrains Mono' }}
                    />
                    <Tooltip content={<GrafanaTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '10px', fontFamily: 'JetBrains Mono', paddingTop: '6px' }} />
                    <Bar dataKey="avgHealthScore" name="HEALTH" unit="/100" fill="#a3e635" radius={[0, 2, 2, 0]} />
                    <Bar dataKey="avgLatency" name="AVG TTFB" unit=" ms" fill="#ff5c1a" radius={[0, 2, 2, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </GrafanaPanel>

            <GrafanaPanel
              title="SSL & DOMAIN EXPIRY HORIZON"
              badge="DAYS LEFT"
              className="lg:col-span-6"
            >
              {expiryTimeline.length === 0 ? (
                <div className="flex h-60 items-center justify-center font-mono text-xs text-[var(--text-secondary)]">
                  NO SSL/RDAP EXPIRY DATA
                </div>
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={expiryTimeline}
                      layout="vertical"
                      margin={{ top: 4, right: 14, left: 8, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="2 3" stroke="var(--border-subtle)" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                        unit="d"
                      />
                      <YAxis
                        type="category"
                        dataKey="domain"
                        width={130}
                        tick={{ fontSize: 10, fill: 'var(--text-primary)', fontFamily: 'JetBrains Mono' }}
                      />
                      <Tooltip content={<GrafanaTooltip />} />
                      <Legend wrapperStyle={{ fontSize: '10px', fontFamily: 'JetBrains Mono', paddingTop: '6px' }} />
                      <ReferenceLine x={30} stroke="#facc15" strokeDasharray="3 3" />
                      <Bar dataKey="sslDays" name="SSL DAYS" unit=" d" fill="#e879f9" radius={[0, 2, 2, 0]} />
                      <Bar dataKey="domainDays" name="RDAP DAYS" unit=" d" fill="#22d3ee" radius={[0, 2, 2, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </GrafanaPanel>
          </section>

          {/* SLA Summary Table per Domain */}
          <GrafanaPanel
            title={`SLA SUMMARY BY DOMAIN (${domainComparison.length})`}
            badge="BREAKDOWN"
            bodyClassName="p-0"
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    <th className="py-2.5 pl-4 pr-3">Domain</th>
                    <th className="px-3 py-2.5">SLA %</th>
                    <th className="px-3 py-2.5">Avg TTFB</th>
                    <th className="px-3 py-2.5">Health</th>
                    <th className="px-3 py-2.5">OK / W / D</th>
                    <th className="py-2.5 pl-3 pr-4 text-right">SSL / RDAP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px] tabular-nums">
                  {domainComparison.map((row) => (
                    <tr key={row.domain} className="hover:bg-[var(--bg-elevated)]/40">
                      <td className="py-2.5 pl-4 pr-3">
                        <p className="font-bold text-[var(--text-primary)]">{row.domain}</p>
                        {row.label && (
                          <p className="font-sans text-[11px] text-[var(--text-secondary)]">{row.label}</p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-bold">
                        <span
                          className={
                            row.uptimePct >= 99
                              ? 'text-lime-600 dark:text-lime-400'
                              : row.uptimePct >= 95
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-500'
                          }
                        >
                          {row.uptimePct}%
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[var(--text-primary)]">{row.avgLatency} ms</td>
                      <td className="px-3 py-2.5 font-bold text-[var(--text-primary)]">{row.avgHealthScore}/100</td>
                      <td className="px-3 py-2.5 text-[11px]">
                        <span className="text-lime-600 dark:text-lime-400">{row.online}</span> /{' '}
                        <span className="text-amber-500">{row.warning}</span> /{' '}
                        <span className="text-rose-500">{row.down}</span>
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right text-[11px] text-[var(--text-secondary)]">
                        SSL <strong className="text-[var(--text-primary)]">{row.sslDays ?? '—'}d</strong> • Dom{' '}
                        <strong className="text-[var(--text-primary)]">{row.domainDays ?? '—'}d</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GrafanaPanel>

          {/* Detailed Probe Log Stream */}
          <GrafanaPanel
            title={`PROBE STREAM LOGS (${filteredRecords.length})`}
            badge="EVENTS"
            bodyClassName="p-0"
            headerRight={
              <div className="no-print flex flex-wrap items-center gap-1">
                {[
                  { key: 'all', label: 'ALL' },
                  { key: 'down', label: `DOWN (${slaSummary.downChecks})` },
                  { key: 'warning', label: `WARN (${slaSummary.warningChecks})` },
                  { key: 'online', label: `OK (${slaSummary.onlineChecks})` },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setStatusFilter(f.key)}
                    aria-pressed={statusFilter === f.key}
                    className={`h-6 rounded border px-2 font-mono text-[10px] font-bold transition ${
                      statusFilter === f.key
                        ? 'border-lab-500 bg-lab-500 text-zinc-950'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                {isEditor && !isClientPov && historyRecords.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Purge all local & Cloud domain probe history?')) {
                        onClearHistory();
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
                    <th className="px-3 py-2.5">Domain</th>
                    <th className="px-3 py-2.5">State</th>
                    <th className="px-3 py-2.5">HTTP / TTFB</th>
                    <th className="px-3 py-2.5">Health / Sec</th>
                    <th className="py-2.5 pl-3 pr-4">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px] tabular-nums">
                  {filteredRecords.slice(0, visibleLogs).map((rec) => (
                    <tr key={rec.id} className="hover:bg-[var(--bg-elevated)]/40">
                      <td className="whitespace-nowrap py-2 pl-4 pr-3 text-[var(--text-secondary)]">
                        {formatModifiedDate(rec.timestamp)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-bold text-[var(--text-primary)]">
                        {rec.domain}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                            rec.overallStatus === 'online'
                              ? 'border-lime-500/40 bg-lime-500/15 text-lime-700 dark:text-lime-300'
                              : rec.overallStatus === 'warning'
                                ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          {rec.overallStatus}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[var(--text-primary)]">
                        {rec.httpStatus ? `HTTP ${rec.httpStatus}` : 'ERR'} •{' '}
                        {rec.latencyMs !== null ? `${rec.latencyMs} ms` : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[var(--text-secondary)]">
                        <strong className="text-[var(--text-primary)]">{rec.healthScore}</strong>/100 •{' '}
                        {rec.securityGrade}
                      </td>
                      <td className="py-2 pl-3 pr-4 font-sans text-[11px] text-[var(--text-secondary)]">
                        {rec.incidentSummary || (rec.overallStatus === 'online' ? 'Nominal' : '—')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {filteredRecords.length > visibleLogs && (
              <div className="no-print border-t border-[var(--border-subtle)] p-2.5 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLogs((n) => n + 50)}
                  className="inline-flex h-7 items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-[10px] font-bold uppercase text-[var(--text-primary)] hover:border-lab-500"
                >
                  LOAD MORE ({filteredRecords.length - visibleLogs} LEFT)
                </button>
              </div>
            )}
          </GrafanaPanel>
        </>
      )}
    </div>
  );
}
