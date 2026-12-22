import React from 'react';
import { ResponsiveContainer, AreaChart, Area } from 'recharts';
import { Calendar } from 'lucide-react';

/**
 * Authentic Grafana Panel Chrome Container
 */
export function GrafanaPanel({
  title,
  subtitle = null,
  badge = null,
  live = false,
  headerRight = null,
  className = '',
  bodyClassName = 'p-4',
  children,
}) {
  return (
    <section className={`grafana-panel print-avoid-break ${className}`}>
      <div className="grafana-panel-header">
        <div className="flex min-w-0 items-center gap-2">
          {live && (
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-lime-400 shadow-[0_0_8px_rgba(163,230,53,0.8)] animate-pulse"
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
                {title}
              </h3>
              {badge && (
                <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.2 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  {badge}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="truncate text-[11px] text-[var(--text-secondary)]">{subtitle}</p>
            )}
          </div>
        </div>
        {headerRight && <div className="flex shrink-0 items-center gap-1.5">{headerRight}</div>}
      </div>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

const STAT_TONES = {
  lime: {
    bar: 'bg-lime-400',
    value: 'text-lime-600 dark:text-lime-400',
    stroke: '#a3e635',
  },
  orange: {
    bar: 'bg-lab-500',
    value: 'text-lab-600 dark:text-lab-400',
    stroke: '#ff5c1a',
  },
  cyan: {
    bar: 'bg-cyan-400',
    value: 'text-cyan-600 dark:text-cyan-400',
    stroke: '#22d3ee',
  },
  amber: {
    bar: 'bg-amber-400',
    value: 'text-amber-600 dark:text-amber-400',
    stroke: '#facc15',
  },
  rose: {
    bar: 'bg-rose-500',
    value: 'text-rose-600 dark:text-rose-400',
    stroke: '#f43f5e',
  },
  neutral: {
    bar: 'bg-[var(--border-strong)]',
    value: 'text-[var(--text-primary)]',
    stroke: '#94a3b8',
  },
};

/**
 * Authentic Grafana Stat Panel with top threshold bar + optional inline area sparkline
 */
export function GrafanaStatPanel({
  label,
  value,
  unit = '',
  subtext = '',
  tone = 'neutral',
  icon: Icon = null,
  sparklineData = null,
  sparklineKey = 'v',
}) {
  const palette = STAT_TONES[tone] || STAT_TONES.neutral;
  const gradId = React.useId().replace(/:/g, '');
  const hasSpark = Array.isArray(sparklineData) && sparklineData.length >= 2;

  return (
    <div className="grafana-panel print-avoid-break relative flex flex-col justify-between">
      {/* Top 2px threshold indicator strip */}
      <div className={`h-[2px] w-full ${palette.bar}`} aria-hidden="true" />
      <div className="flex flex-1 flex-col justify-between p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            {label}
          </span>
          {Icon && <Icon className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />}
        </div>

        <div className="mt-1.5 flex items-baseline gap-1">
          <span className={`font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${palette.value}`}>
            {value}
          </span>
          {unit && (
            <span className="font-mono text-xs font-semibold text-[var(--text-secondary)]">
              {unit}
            </span>
          )}
        </div>

        {hasSpark && (
          <div className="mt-2 h-8 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={sparklineData} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id={`spark-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={palette.stroke} stopOpacity={0.35} />
                    <stop offset="95%" stopColor={palette.stroke} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <Area
                  type="monotone"
                  dataKey={sparklineKey}
                  stroke={palette.stroke}
                  strokeWidth={1.75}
                  fill={`url(#spark-${gradId})`}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}

        {subtext && (
          <p className="mt-1.5 truncate font-mono text-[10px] text-[var(--text-secondary)] tabular-nums">
            {subtext}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Iconic Grafana LCD Segmented Bar Gauge (green -> yellow -> orange -> red cells)
 */
export function GrafanaLcdBarGauge({
  percent = 0,
  online = true,
  segments = 24,
}) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const litCount = online ? Math.round((clamped / 100) * segments) : segments;

  return (
    <div
      className="grid gap-[2px]"
      style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {Array.from({ length: segments }).map((_, idx) => {
        const isLit = idx < litCount;
        const ratio = (idx + 1) / segments;
        let litClass = 'bg-lime-400 dark:bg-lime-400';
        if (!online) {
          litClass = 'bg-rose-500/80';
        } else if (ratio > 0.88) {
          litClass = 'bg-rose-500';
        } else if (ratio > 0.72) {
          litClass = 'bg-lab-500';
        } else if (ratio > 0.55) {
          litClass = 'bg-amber-400';
        }

        return (
          <span
            key={idx}
            className={`h-3 rounded-[1px] transition-colors ${
              isLit ? litClass : 'bg-[var(--bg-elevated)] opacity-60'
            }`}
          />
        );
      })}
    </div>
  );
}

/**
 * Grafana Sharp Crosshair Tooltip
 */
export function GrafanaTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 p-2.5 text-xs shadow-2xl backdrop-blur-sm">
      <div className="mb-1.5 border-b border-[var(--border-subtle)] pb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
        {label}
      </div>
      <div className="space-y-1 font-mono text-[11px]">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span
                className="h-2 w-2 rounded-[1px]"
                style={{ backgroundColor: entry.color || entry.fill }}
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-bold text-[var(--text-primary)] tabular-nums">
              {entry.value !== null && entry.value !== undefined
                ? `${entry.value}${entry.unit || ''}`
                : 'N/A'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Authentic Grafana Time-Series Table Legend (Series | Last | Min | Avg | Max)
 */
export function GrafanaLegendTable({ rows = [] }) {
  if (!rows || rows.length === 0) return null;
  return (
    <div className="mt-3 overflow-x-auto border-t border-[var(--border-subtle)] pt-2">
      <table className="w-full border-collapse text-left font-mono text-[10px] tabular-nums">
        <thead>
          <tr className="text-[var(--text-secondary)]">
            <th className="py-1 pr-3 font-semibold uppercase">Series</th>
            <th className="px-2 py-1 text-right font-semibold uppercase">Last</th>
            <th className="px-2 py-1 text-right font-semibold uppercase">Min</th>
            <th className="px-2 py-1 text-right font-semibold uppercase">Avg</th>
            <th className="py-1 pl-2 text-right font-semibold uppercase">Max</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-subtle)]/50">
          {rows.map((r) => (
            <tr key={r.name} className="hover:bg-[var(--bg-elevated)]/40">
              <td className="py-1 pr-3 font-semibold text-[var(--text-primary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-1.5 w-3 rounded-[1px]"
                    style={{ backgroundColor: r.color }}
                  />
                  <span>{r.name}</span>
                </span>
              </td>
              <td className="px-2 py-1 text-right font-bold text-[var(--text-primary)]">
                {r.last !== null && r.last !== undefined ? `${r.last}${r.unit || ''}` : '—'}
              </td>
              <td className="px-2 py-1 text-right text-[var(--text-secondary)]">
                {r.min !== null && r.min !== undefined ? `${r.min}${r.unit || ''}` : '—'}
              </td>
              <td className="px-2 py-1 text-right text-[var(--text-secondary)]">
                {r.avg !== null && r.avg !== undefined ? `${r.avg}${r.unit || ''}` : '—'}
              </td>
              <td className="py-1 pl-2 text-right text-[var(--text-secondary)]">
                {r.max !== null && r.max !== undefined ? `${r.max}${r.unit || ''}` : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Compact Grafana Top-Bar Time Range Picker
 */
export function GrafanaTimeBar({
  fromDate,
  toDate,
  activePreset,
  onSelectPreset,
  onChangeFrom,
  onChangeTo,
  rightSlot = null,
}) {
  return (
    <div className="no-print grafana-panel px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            <Calendar className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
            <span>TIME RANGE</span>
          </span>

          <div className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
            {[
              { key: 'today', label: '24H' },
              { key: '7d', label: '7D' },
              { key: '30d', label: '30D' },
              { key: '90d', label: '90D' },
              { key: '1y', label: '1Y' },
              { key: 'all', label: 'ALL' },
            ].map((pr) => (
              <button
                key={pr.key}
                type="button"
                onClick={() => onSelectPreset(pr.key)}
                aria-pressed={activePreset === pr.key}
                className={`h-6 rounded px-2 font-mono text-[10px] font-bold transition ${
                  activePreset === pr.key
                    ? 'bg-lab-500 text-zinc-950'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {pr.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 font-mono text-[11px]">
            <input
              type="date"
              aria-label="Start date"
              value={fromDate}
              onChange={(e) => onChangeFrom(e.target.value)}
              className="h-7 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 font-mono text-[11px] text-[var(--text-primary)] focus:border-lab-500 focus:outline-none"
            />
            <span className="text-[var(--text-secondary)]">→</span>
            <input
              type="date"
              aria-label="End date"
              value={toDate}
              onChange={(e) => onChangeTo(e.target.value)}
              className="h-7 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 font-mono text-[11px] text-[var(--text-primary)] focus:border-lab-500 focus:outline-none"
            />
          </div>
        </div>

        {rightSlot && <div className="flex flex-wrap items-center gap-1.5">{rightSlot}</div>}
      </div>
    </div>
  );
}
