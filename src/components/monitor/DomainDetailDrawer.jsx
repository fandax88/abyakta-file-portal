import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Globe,
  Server,
  Lock,
  Network,
  FileCode2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Info,
  Copy,
  Check,
  ArrowRight,
  Mail,
} from 'lucide-react';
import { formatModifiedDate } from '../../utils/fileHelpers.js';

const TABS = [
  { key: 'overview', label: 'Ringkasan', Icon: ActivityIcon },
  { key: 'http', label: 'HTTP & Redirect', Icon: Server },
  { key: 'security', label: 'Security Headers', Icon: ShieldCheck },
  { key: 'dns', label: 'DNS & Email', Icon: Network },
  { key: 'ssl', label: 'Sertifikat SSL', Icon: Lock },
  { key: 'rdap', label: 'RDAP / WHOIS', Icon: FileCode2 },
];

function ActivityIcon(props) {
  return <Globe {...props} />;
}

function StatusPill({ status }) {
  if (status === 'online') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
        ONLINE
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/12 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-800 dark:text-amber-300">
        <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
        WARNING
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/12 px-2.5 py-0.5 font-mono text-[11px] font-bold text-rose-700 dark:text-rose-300">
      <span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
      DOWN
    </span>
  );
}

export default function DomainDetailDrawer({
  entry,
  report,
  isScanning,
  onClose,
  onRescan,
  onCopyText,
}) {
  const dialogRef = useRef(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [copiedKey, setCopiedKey] = useState('');

  const isOpen = Boolean(entry && report);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      setActiveTab('overview');
      setCopiedKey('');
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  if (!entry || !report) {
    return <dialog ref={dialogRef} onClose={onClose} className="hidden" />;
  }

  const copyVal = async (key, value, label) => {
    const ok = await onCopyText(value, label);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? '' : cur)), 1800);
    }
  };

  const { http, dns, ssl, rdap, ipGeo, alerts = [] } = report;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="domain-inspector-title"
      className="w-full max-w-4xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0 text-[var(--text-primary)] shadow-2xl"
    >
      <div className="flex max-h-[88dvh] flex-col">
        {/* Sticky Modal Header */}
        <div className="border-b border-[var(--border-subtle)] p-5 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={report.overallStatus} />
                <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--text-primary)] tabular-nums">
                  Health Score: {report.healthScore}/100
                </span>
                {entry.group && (
                  <span className="rounded-lg bg-lab-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-lab-700 dark:text-lab-300">
                    {entry.group}
                  </span>
                )}
              </div>

              <h2
                id="domain-inspector-title"
                className="mt-2 font-display text-lg font-bold text-[var(--text-primary)] sm:text-xl wrap-anywhere"
              >
                {report.hostname}
                {entry.label && (
                  <span className="ml-2 font-sans text-sm font-medium text-[var(--text-secondary)]">
                    — {entry.label}
                  </span>
                )}
              </h2>

              <p className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                Root Domain: {report.rootDomain} • Dicek: {formatModifiedDate(report.checkedAt)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isScanning}
                onClick={() => onRescan(entry.domain)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-lab-500/45 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isScanning ? 'animate-spin text-lab-500' : ''}`} aria-hidden="true" />
                <span>Scan Ulang</span>
              </button>

              <a
                href={`https://${report.hostname}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-lab-600 px-3 text-xs font-semibold text-white hover:bg-lab-700"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Kunjungi</span>
              </a>

              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                aria-label="Tutup laporan detail"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* 6 Section Tabs */}
          <div className="mt-4 flex flex-wrap gap-1.5" role="tablist">
            {TABS.map((t) => {
              const Icon = t.Icon;
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(t.key)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                    active
                      ? 'border-lab-600 bg-lab-600 text-white'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:px-6">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              {/* KPI Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-3.5">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    HTTP &amp; Latency
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
                    {http.statusCode ? `HTTP ${http.statusCode}` : 'Unreachable'}
                  </p>
                  <p className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {http.latencyMs !== null ? `${http.latencyMs} ms TTFB` : 'Timeout/Error'}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-3.5">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    Sisa Masa SSL
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
                    {ssl.available && ssl.daysRemaining !== null ? `${ssl.daysRemaining} hari` : '—'}
                  </p>
                  <p className="truncate font-mono text-[11px] text-[var(--text-secondary)]">
                    {ssl.issuer || 'Tidak ditemukan'}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-3.5">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    Sisa Registrasi Domain
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
                    {rdap.available && rdap.daysUntilExpiry !== null ? `${rdap.daysUntilExpiry} hari` : '—'}
                  </p>
                  <p className="truncate font-mono text-[11px] text-[var(--text-secondary)]">
                    {rdap.expiresAt ? `Exp: ${rdap.expiresAt.slice(0, 10)}` : 'RDAP tidak tersedia'}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-3.5">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    Security Headers
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
                    Grade {http.securityHeaders.grade}
                  </p>
                  <p className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                    Skor {http.securityHeaders.score}/100
                  </p>
                </div>
              </div>

              {/* Infrastructure & Metadata Snapshot */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4 space-y-2 text-xs">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Infrastruktur &amp; Jaringan
                  </p>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">IPv4 Utama</span>
                    <span className="font-mono font-semibold">{dns.a[0]?.value || '—'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Hosting / ASN</span>
                    <span className="truncate font-mono font-medium">
                      {ipGeo ? `${ipGeo.org || ipGeo.isp} (${ipGeo.asn || '—'})` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Lokasi IP</span>
                    <span className="font-mono">
                      {ipGeo ? [ipGeo.city, ipGeo.country].filter(Boolean).join(', ') : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">CDN / Server</span>
                    <span className="font-mono">
                      {http.fingerprint.cdn || http.fingerprint.server || '—'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Protokol &amp; Fitur</span>
                    <span className="font-mono">
                      {[
                        http.fingerprint.http3Supported ? 'HTTP/3' : 'HTTP/2',
                        dns.ipv6Ready ? 'IPv6' : 'IPv4-only',
                        http.robotsTxt ? 'robots.txt' : null,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4 space-y-2 text-xs">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Identitas Halaman &amp; Provider
                  </p>
                  <div>
                    <span className="text-[var(--text-secondary)]">Page Title:</span>
                    <p className="mt-0.5 font-medium text-[var(--text-primary)] wrap-anywhere">
                      {http.pageTitle || '—'}
                    </p>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">DNS Provider</span>
                    <span className="font-mono">{dns.dnsProvider || '—'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Mail Provider</span>
                    <span className="font-mono">{dns.mailProvider || 'Tidak ada MX'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Registrar</span>
                    <span className="truncate font-mono">{rdap.registrar || '—'}</span>
                  </div>
                </div>
              </div>

              {/* Alerts / Temuan */}
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Temuan &amp; Rekomendasi Audit ({alerts.length})
                </h3>
                {alerts.length === 0 ? (
                  <div className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Tidak ada masalah kritis! Konfigurasi domain, SSL, HTTP, dan DNS dalam kondisi prima.</span>
                  </div>
                ) : (
                  <div className="mt-2 space-y-2">
                    {alerts.map((al, idx) => {
                      const isCrit = al.severity === 'critical';
                      const isWarn = al.severity === 'warning';
                      return (
                        <div
                          key={idx}
                          className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                            isCrit
                              ? 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                              : isWarn
                                ? 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                                : 'border-lab-500/30 bg-lab-500/[0.07] text-[var(--text-primary)]'
                          }`}
                        >
                          {isCrit ? (
                            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
                          ) : isWarn ? (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                          ) : (
                            <Info className="mt-0.5 h-4 w-4 shrink-0 text-lab-500" aria-hidden="true" />
                          )}
                          <div>
                            <span className="mr-1.5 rounded bg-black/10 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase dark:bg-white/10">
                              {al.category}
                            </span>
                            <span>{al.message}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: HTTP & REDIRECT */}
          {activeTab === 'http' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-4 space-y-2">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Respons &amp; Enkripsi
                  </p>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Final URL</span>
                    <span className="font-mono text-right wrap-anywhere">{http.finalUrl || '—'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">HTTP → HTTPS Force</span>
                    <span className={`font-mono font-bold ${http.enforcesHttps ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {http.enforcesHttps ? `Aktif (HTTP ${http.httpRedirectStatus})` : 'Tidak Terdeteksi'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">HTTP/3 (QUIC)</span>
                    <span className="font-mono">{http.fingerprint.http3Supported ? 'Didukung (h3)' : 'Tidak terdeteksi'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Total Waktu Probe</span>
                    <span className="font-mono tabular-nums">{http.totalMs} ms</span>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-4 space-y-2">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Header Server &amp; Caching
                  </p>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Server</span>
                    <span className="font-mono">{http.fingerprint.server || '—'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">X-Powered-By</span>
                    <span className="font-mono">{http.fingerprint.poweredBy || 'Tersembunyi (Baik)'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Cache Status / CF-Ray</span>
                    <span className="font-mono">{[http.fingerprint.xCache, http.fingerprint.cfRay].filter(Boolean).join(' • ') || '—'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Cache-Control</span>
                    <span className="font-mono text-right wrap-anywhere">{http.fingerprint.cacheControl || '—'}</span>
                  </div>
                </div>
              </div>

              {/* Redirect Chain */}
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Rantai Redirect ({http.redirectChain.length} hop)
                </h3>
                {http.redirectChain.length === 0 ? (
                  <p className="mt-2 text-[var(--text-secondary)]">Tidak ada respons HTTP yang diterima.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {http.redirectChain.map((hop, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-3 font-mono text-[11px]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="rounded bg-lab-500/15 px-2 py-0.5 font-bold text-lab-700 dark:text-lab-300">
                            #{idx + 1} • {hop.status}
                          </span>
                          <span className="truncate text-[var(--text-primary)]">{hop.url}</span>
                          {hop.location && (
                            <>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
                              <span className="truncate text-[var(--text-secondary)]">{hop.location}</span>
                            </>
                          )}
                        </div>
                        <span className="shrink-0 text-[var(--text-secondary)] tabular-nums">{hop.ms} ms</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: SECURITY HEADERS */}
          {activeTab === 'security' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-lab-600 font-display text-xl font-bold text-white">
                    {http.securityHeaders.grade}
                  </div>
                  <div>
                    <p className="font-display text-sm font-bold text-[var(--text-primary)]">
                      Audit 7 HTTP Security Headers
                    </p>
                    <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                      Skor Keamanan Header: {http.securityHeaders.score} / 100
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {http.securityHeaders.details.map((h) => (
                  <div
                    key={h.key}
                    className={`rounded-xl border p-3.5 text-xs ${
                      h.present
                        ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                        {h.present ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                        ) : (
                          <ShieldAlert className="h-4 w-4 text-amber-500" aria-hidden="true" />
                        )}
                        <span>{h.label}</span>
                      </span>
                      <span className="font-mono text-[10px] font-bold uppercase text-[var(--text-secondary)]">
                        {h.present ? `+${h.weight} poin` : `Belum ada (${h.weight} poin)`}
                      </span>
                    </div>
                    {h.present ? (
                      <p className="mt-1.5 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-secondary)] wrap-anywhere">
                        {h.value}
                      </p>
                    ) : (
                      <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{h.advice}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: DNS & EMAIL */}
          {activeTab === 'dns' && (
            <div className="space-y-4 text-xs">
              {/* Email Security Card */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                    <Mail className="h-4 w-4 text-lab-500" aria-hidden="true" />
                    <span>Keamanan Email &amp; DNS Hygiene</span>
                  </span>
                  <span className="rounded-lg bg-lab-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-lab-700 dark:text-lab-300 tabular-nums">
                    Email Security: {dns.emailSecurity.score}/100
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                    <p className="font-mono text-[10px] text-[var(--text-secondary)]">SPF STATUS</p>
                    <p className="mt-0.5 font-mono font-bold text-[var(--text-primary)]">
                      {dns.emailSecurity.spfStatus}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                    <p className="font-mono text-[10px] text-[var(--text-secondary)]">DMARC POLICY</p>
                    <p className="mt-0.5 font-mono font-bold text-[var(--text-primary)]">
                      {dns.emailSecurity.dmarcPolicy}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                    <p className="font-mono text-[10px] text-[var(--text-secondary)]">DNSSEC / IPv6</p>
                    <p className="mt-0.5 font-mono font-bold text-[var(--text-primary)]">
                      {dns.dnssecValid || rdap.dnssecSigned ? 'DNSSEC ON' : 'DNSSEC OFF'} •{' '}
                      {dns.ipv6Ready ? 'IPv6 ON' : 'IPv4 Only'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Record Groups */}
              {[
                { title: 'A Records (IPv4)', items: dns.a.map((r) => `${r.value} (TTL ${r.ttl}s)`) },
                { title: 'AAAA Records (IPv6)', items: dns.aaaa.map((r) => `${r.value} (TTL ${r.ttl}s)`) },
                { title: 'CNAME Records', items: dns.cname.map((r) => `${r.value} (TTL ${r.ttl}s)`) },
                { title: `Nameservers — ${dns.dnsProvider || 'NS'}`, items: dns.ns.map((r) => r.value) },
                {
                  title: `MX Records — ${dns.mailProvider || 'Mail'}`,
                  items: dns.mx.map((r) => `[${r.priority}] ${r.exchange}`),
                },
                { title: 'CAA Records (SSL Authorization)', items: dns.caa.map((r) => r.value) },
                { title: 'TXT Records (SPF, Verifikasi, dll.)', items: dns.txt },
                {
                  title: 'DMARC Record (_dmarc)',
                  items: dns.emailSecurity.dmarcRecord ? [dns.emailSecurity.dmarcRecord] : [],
                },
              ].map((grp) => (
                <div
                  key={grp.title}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/35 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      {grp.title} ({grp.items.length})
                    </p>
                    {grp.items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => copyVal(grp.title, grp.items.join('\n'), grp.title)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                      >
                        {copiedKey === grp.title ? (
                          <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>Salin</span>
                      </button>
                    )}
                  </div>
                  {grp.items.length === 0 ? (
                    <p className="mt-1.5 font-mono text-[11px] text-[var(--text-secondary)]/70">
                      Tidak ada record
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1 font-mono text-[11px] text-[var(--text-primary)]">
                      {grp.items.map((val, i) => (
                        <li
                          key={i}
                          className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 wrap-anywhere"
                        >
                          {val}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* TAB 5: SSL / TLS */}
          {activeTab === 'ssl' && (
            <div className="space-y-4 text-xs">
              {!ssl.available ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-800 dark:text-amber-200">
                  Data sertifikat CT Log belum tersedia ({ssl.error || 'tidak ditemukan'}).
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-4 space-y-2">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Detail Penerbit &amp; Status
                      </p>
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Status</span>
                        <span className="font-mono font-bold uppercase text-emerald-600 dark:text-emerald-400">
                          {ssl.status}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Issuer (CA)</span>
                        <span className="font-mono font-semibold">{ssl.issuer}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Tipe Sertifikat</span>
                        <span className="font-mono">{ssl.isWildcard ? 'Wildcard SSL (*)' : 'Standard / SAN'}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Total CT Log</span>
                        <span className="font-mono tabular-nums">{ssl.ctRecordsFound} terbitan</span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-4 space-y-2">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Masa Berlaku Sertifikat
                      </p>
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Berlaku Sejak</span>
                        <span className="font-mono tabular-nums">{formatModifiedDate(ssl.validFrom)}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Kedaluwarsa Pada</span>
                        <span className="font-mono font-bold tabular-nums">{formatModifiedDate(ssl.validUntil)}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Sisa Hari</span>
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            ssl.daysRemaining <= 14
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {ssl.daysRemaining} hari lagi
                        </span>
                      </div>
                    </div>
                  </div>

                  {ssl.sha256 && (
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-4">
                      <div className="flex items-center justify-between">
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                          SHA-256 Fingerprint
                        </p>
                        <button
                          type="button"
                          onClick={() => copyVal('sha256', ssl.sha256, 'SSL SHA-256')}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          {copiedKey === 'sha256' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                          <span>Salin</span>
                        </button>
                      </div>
                      <p className="mt-1.5 font-mono text-[11px] text-[var(--text-primary)] wrap-anywhere">
                        {ssl.sha256}
                      </p>
                    </div>
                  )}

                  {ssl.dnsNames?.length > 0 && (
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-4">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Covered Subject Alternative Names (SANs)
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {ssl.dnsNames.map((n, i) => (
                          <span
                            key={i}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px]"
                          >
                            {n}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 6: RDAP / WHOIS */}
          {activeTab === 'rdap' && (
            <div className="space-y-4 text-xs">
              {!rdap.available ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-800 dark:text-amber-200">
                  Registry RDAP untuk TLD domain <code className="font-mono">{report.rootDomain}</code> tidak merespons atau tidak membuka publikasi RDAP.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-4 space-y-2.5">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Registrasi &amp; Masa Aktif ({rdap.domain})
                    </p>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">Registrar</span>
                      <span className="font-mono font-semibold text-right">{rdap.registrar || '—'}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">Registry Handle</span>
                      <span className="font-mono">{rdap.handle || '—'}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">Tanggal Daftar</span>
                      <span className="font-mono tabular-nums">{formatModifiedDate(rdap.registeredAt)}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">Tanggal Kedaluwarsa</span>
                      <span className="font-mono font-bold tabular-nums">{formatModifiedDate(rdap.expiresAt)}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">Sisa Masa Aktif</span>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          rdap.daysUntilExpiry !== null && rdap.daysUntilExpiry <= 30
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {rdap.daysUntilExpiry !== null ? `${rdap.daysUntilExpiry} hari` : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-4 space-y-2.5">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Keamanan &amp; Status EPP
                    </p>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">Transfer Lock</span>
                      <span className={`font-mono font-bold ${rdap.transferLocked ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                        {rdap.transferLocked ? 'Terkunci (Aman)' : 'Tidak Terkunci'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">DNSSEC Delegation</span>
                      <span className="font-mono">{rdap.dnssecSigned ? 'Signed (Aktif)' : 'Unsigned'}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">Terakhir Diubah</span>
                      <span className="font-mono tabular-nums">{formatModifiedDate(rdap.lastChangedAt)}</span>
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)]">Status Flags:</span>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {rdap.status.length > 0 ? (
                          rdap.status.map((st, idx) => (
                            <span
                              key={idx}
                              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px]"
                            >
                              {st}
                            </span>
                          ))
                        ) : (
                          <span className="font-mono text-[var(--text-secondary)]">—</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
