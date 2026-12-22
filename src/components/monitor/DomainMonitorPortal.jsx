import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Plus,
  RefreshCw,
  Search,
  Globe,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Cloud,
  CloudOff,
  Download,
  Trash2,
  ExternalLink,
  Eye,
  Lock,
  Loader2,
  Radar,
  BarChart3,
  FileBarChart2,
  ArrowUpDown,
} from 'lucide-react';
import AddDomainModal from './AddDomainModal.jsx';
import DomainDetailDrawer from './DomainDetailDrawer.jsx';
import MonitorAnalyticsView from './MonitorAnalyticsView.jsx';
import { GrafanaStatPanel } from './GrafanaWidgets.jsx';
import {
  clearCloudMonitorHistory,
  createHistorySnapshot,
  exportMonitorReportCsv,
  exportMonitorReportJson,
  fetchCloudMonitorDomains,
  fetchCloudMonitorHistory,
  getCachedDomains,
  getCachedHistory,
  getCachedReports,
  getPresetDateRange,
  inspectDomainApi,
  mergeHistoryRecords,
  normalizeClientHostname,
  pushCloudMonitorHistory,
  saveCachedDomains,
  saveCachedHistory,
  saveCachedReports,
  saveCloudMonitorDomains,
} from '../../utils/monitorApi.js';
import { formatModifiedDate } from '../../utils/fileHelpers.js';

export default function DomainMonitorPortal({
  isEditor,
  editorToken,
  onOpenAuthModal,
  onAuthExpired,
  onNotify,
  onCopyText,
}) {
  // Baca initial sub-view & filter tanggal dari URL (untuk Share Link Laporan Klien!)
  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const defaultRange = useMemo(() => getPresetDateRange('30d'), []);

  // Sub-views khusus Monitoring Domain: 'live' (Operasional) | 'analytics' (Grafik & Sortir Tanggal) | 'client' (Laporan POV Klien)
  const [subView, setSubView] = useState(() => {
    const v = initialParams.get('view');
    if (v === 'analytics' || v === 'client') return v;
    return 'live';
  });

  const [fromDate, setFromDate] = useState(() => initialParams.get('from') || defaultRange.from);
  const [toDate, setToDate] = useState(() => initialParams.get('to') || defaultRange.to);
  const [analyticsDomainFilter, setAnalyticsDomainFilter] = useState(
    () => initialParams.get('domain') || 'all'
  );
  const [historySortBy, setHistorySortBy] = useState('timestamp_desc');

  const [domains, setDomains] = useState(() => getCachedDomains());
  const [reports, setReports] = useState(() => getCachedReports());
  const [historyRecords, setHistoryRecords] = useState(() => getCachedHistory());
  const [cloudDailyRollups, setCloudDailyRollups] = useState([]);
  const [cloudStorageMeta, setCloudStorageMeta] = useState(null);
  const [cloudStatus, setCloudStatus] = useState('loading'); // 'loading' | 'synced' | 'local_only' | 'dirty'
  const [cloudUpdatedAt, setCloudUpdatedAt] = useState(null);

  // Scanning states
  const [scanningMap, setScanningMap] = useState({});
  const [bulkProgress, setBulkProgress] = useState(null);
  const [autoRefreshSec, setAutoRefreshSec] = useState(0);

  // Operational Table Filters & Sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const [tableSortBy, setTableSortBy] = useState('default'); // 'default' | 'domain_asc' | 'health_asc' | 'latency_desc' | 'ssl_asc' | 'rdap_asc' | 'checked_desc'
  const [quickDomain, setQuickDomain] = useState('');
  const [quickInspecting, setQuickInspecting] = useState(false);

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedDomain, setSelectedDomain] = useState(null);

  const reportsRef = useRef(reports);
  const domainsRef = useRef(domains);
  const historyRef = useRef(historyRecords);
  reportsRef.current = reports;
  domainsRef.current = domains;
  historyRef.current = historyRecords;

  // Sinkronkan URL query string ketika subView / tanggal / domain berubah (untuk Share Link Klien)
  const syncMonitorUrl = useCallback((nextView, nextFrom, nextTo, nextDomain) => {
    const url = new URL(window.location.href);
    url.pathname = '/monitoring';
    if (nextView && nextView !== 'live') {
      url.searchParams.set('view', nextView);
      if (nextFrom) url.searchParams.set('from', nextFrom);
      else url.searchParams.delete('from');
      if (nextTo) url.searchParams.set('to', nextTo);
      else url.searchParams.delete('to');
      if (nextDomain && nextDomain !== 'all') url.searchParams.set('domain', nextDomain);
      else url.searchParams.delete('domain');
    } else {
      url.searchParams.delete('view');
      url.searchParams.delete('from');
      url.searchParams.delete('to');
      url.searchParams.delete('domain');
    }
    window.history.replaceState({}, '', url.toString());
  }, []);

  const handleChangeSubView = (nextView) => {
    setSubView(nextView);
    syncMonitorUrl(nextView, fromDate, toDate, analyticsDomainFilter);
  };

  const handleChangeDateRange = (nextFrom, nextTo) => {
    setFromDate(nextFrom);
    setToDate(nextTo);
    syncMonitorUrl(subView, nextFrom, nextTo, analyticsDomainFilter);
  };

  const handleChangeAnalyticsDomain = (nextDom) => {
    setAnalyticsDomainFilter(nextDom);
    syncMonitorUrl(subView, fromDate, toDate, nextDom);
  };

  // Sinkronkan daftar domain & riwayat time-series dari Cloud saat halaman dibuka
  useEffect(() => {
    let active = true;
    Promise.allSettled([fetchCloudMonitorDomains(), fetchCloudMonitorHistory({ sort: 'desc' })]).then(
      ([domRes, histRes]) => {
        if (!active) return;

        if (domRes.status === 'fulfilled') {
          const cloudList = Array.isArray(domRes.value.domains) ? domRes.value.domains : [];
          setCloudUpdatedAt(domRes.value.updatedAt || null);
          if (cloudList.length > 0) {
            setDomains(cloudList);
            saveCachedDomains(cloudList);
            setCloudStatus('synced');
          } else if (getCachedDomains().length > 0) {
            setCloudStatus('dirty');
          } else {
            setCloudStatus('synced');
          }
        } else {
          setCloudStatus('local_only');
        }

        if (histRes.status === 'fulfilled' && Array.isArray(histRes.value.records)) {
          const withIncidents = mergeHistoryRecords(
            histRes.value.records,
            Array.isArray(histRes.value.incidents) ? histRes.value.incidents : []
          );
          const merged = mergeHistoryRecords(getCachedHistory(), withIncidents);
          setHistoryRecords(merged);
          saveCachedHistory(merged);
          if (Array.isArray(histRes.value.dailyRollups)) {
            setCloudDailyRollups(histRes.value.dailyRollups);
          }
          if (histRes.value.storage) {
            setCloudStorageMeta(histRes.value.storage);
          }
        }
      }
    );

    return () => {
      active = false;
    };
  }, []);

  // Simpan daftar domain ke localStorage + Cloud jika Editor Mode aktif
  const persistDomainList = useCallback(
    async (nextDomains, forceCloud = false) => {
      setDomains(nextDomains);
      saveCachedDomains(nextDomains);

      if (isEditor && editorToken) {
        try {
          const res = await saveCloudMonitorDomains(nextDomains, editorToken);
          setCloudUpdatedAt(res.updatedAt || new Date().toISOString());
          setCloudStatus('synced');
          if (forceCloud) {
            // Ikut unggah riwayat lokal yang belum ada di Cloud saat klik Sinkron manual
            if (historyRef.current.length > 0) {
              await pushCloudMonitorHistory(historyRef.current.slice(0, 200), editorToken).catch(() => {});
            }
            onNotify?.('Domain list & probe history synced to Cloud!', 'success');
          }
        } catch (err) {
          if (err?.status === 401) onAuthExpired?.();
          setCloudStatus('dirty');
          onNotify?.(`Saved locally, but Cloud sync failed: ${err.message}`, 'error');
        }
      } else {
        setCloudStatus('dirty');
      }
    },
    [isEditor, editorToken, onAuthExpired, onNotify]
  );

  // Rekam snapshot scan ke riwayat lokal & (opsional) langsung ke Cloud
  const recordSnapshots = useCallback(
    async (newSnapshots, pushToCloudNow = true) => {
      if (!newSnapshots || newSnapshots.length === 0) return;
      const merged = mergeHistoryRecords(historyRef.current, newSnapshots);
      historyRef.current = merged;
      setHistoryRecords(merged);
      saveCachedHistory(merged);

      if (pushToCloudNow && isEditor && editorToken) {
        try {
          await pushCloudMonitorHistory(newSnapshots, editorToken);
        } catch (err) {
          if (err?.status === 401) onAuthExpired?.();
        }
      }
    },
    [isEditor, editorToken, onAuthExpired]
  );

  // Scan 1 domain via /api/monitor/inspect
  const scanSingleDomain = useCallback(
    async (domain, { silent = false, deferCloudHistory = false } = {}) => {
      setScanningMap((prev) => ({ ...prev, [domain]: true }));
      try {
        const res = await inspectDomainApi(domain);
        const nextReports = { ...reportsRef.current, [domain]: res.report };
        reportsRef.current = nextReports;
        setReports(nextReports);
        saveCachedReports(nextReports);

        const entry = domainsRef.current.find((d) => d.domain === domain);
        const snapshot = createHistorySnapshot(entry, res.report);
        await recordSnapshots([snapshot], !deferCloudHistory);

        if (!silent) {
          onNotify?.(
            `${domain}: ${res.report.overallStatus.toUpperCase()} (${res.report.http?.statusCode || 'ERR'} • Health ${res.report.healthScore}/100)`,
            res.report.overallStatus === 'down' ? 'error' : 'info'
          );
        }
        return { report: res.report, snapshot };
      } catch (err) {
        if (!silent) {
          onNotify?.(`Failed to probe ${domain}: ${err.message}`, 'error');
        }
        return null;
      } finally {
        setScanningMap((prev) => {
          const next = { ...prev };
          delete next[domain];
          return next;
        });
      }
    },
    [onNotify, recordSnapshots]
  );

  // Scan batch (3 domain paralel) lalu dorong semua snapshot history sekaligus dalam 1 request Cloud!
  const scanDomainBatch = useCallback(
    async (targetList) => {
      if (!targetList || targetList.length === 0) return;
      const queue = [...targetList];
      let done = 0;
      const total = queue.length;
      const batchSnapshots = [];
      setBulkProgress({ done: 0, total });

      const concurrency = 3;
      const workers = Array.from({ length: Math.min(concurrency, total) }, async () => {
        while (queue.length > 0) {
          const nextDomain = queue.shift();
          if (!nextDomain) break;
          const out = await scanSingleDomain(nextDomain, {
            silent: true,
            deferCloudHistory: true,
          });
          if (out?.snapshot) batchSnapshots.push(out.snapshot);
          done += 1;
          setBulkProgress({ done, total });
        }
      });

      await Promise.all(workers);

      if (batchSnapshots.length > 0 && isEditor && editorToken) {
        try {
          await pushCloudMonitorHistory(batchSnapshots, editorToken);
        } catch (err) {
          if (err?.status === 401) onAuthExpired?.();
        }
      }

      setBulkProgress(null);
      onNotify?.(
        `Scan complete for ${total} domain(s) and recorded to history.`,
        'success'
      );
    },
    [scanSingleDomain, isEditor, editorToken, onAuthExpired, onNotify]
  );

  // Auto-refresh interval saat halaman terbuka
  useEffect(() => {
    if (!autoRefreshSec || domains.length === 0) return undefined;
    const timer = setInterval(() => {
      scanDomainBatch(domains.map((d) => d.domain));
    }, autoRefreshSec * 1000);
    return () => clearInterval(timer);
  }, [autoRefreshSec, domains, scanDomainBatch]);

  const handleAddDomains = async (newEntries, autoScan) => {
    if (!isEditor || !editorToken) {
      onOpenAuthModal?.();
      onNotify?.('Sign in to Editor Mode (Admin PIN) to add monitored domains.', 'error');
      return;
    }

    const existingSet = new Set(domains.map((d) => d.domain));
    const uniqueNew = newEntries.filter((e) => !existingSet.has(e.domain));
    if (uniqueNew.length === 0) return;

    const merged = [...uniqueNew, ...domains];
    await persistDomainList(merged);
    onNotify?.(
      `${uniqueNew.length} domain(s) added & synced to Cloud.`,
      'success'
    );

    if (autoScan) {
      scanDomainBatch(uniqueNew.map((e) => e.domain));
    }
  };

  const handleRemoveDomain = async (domain) => {
    if (!isEditor || !editorToken) {
      onOpenAuthModal?.();
      onNotify?.('Sign in to Editor Mode (Admin PIN) to remove monitored domains.', 'error');
      return;
    }

    const nextDomains = domains.filter((d) => d.domain !== domain);
    const nextReports = { ...reports };
    delete nextReports[domain];
    setReports(nextReports);
    saveCachedReports(nextReports);
    if (selectedDomain === domain) setSelectedDomain(null);
    await persistDomainList(nextDomains);
    onNotify?.(`Domain "${domain}" removed from Cloud monitor list.`, 'info');
  };

  const handleQuickInspect = async (e) => {
    e.preventDefault();
    if (!isEditor || !editorToken) {
      onOpenAuthModal?.();
      onNotify?.('Sign in to Editor Mode (Admin PIN) to add new domains.', 'error');
      return;
    }

    const host = normalizeClientHostname(quickDomain);
    if (!host) {
      onNotify?.('Enter a valid domain name (e.g. abyakta-h.id or file.abyakta-h.id).', 'error');
      return;
    }

    setQuickInspecting(true);
    try {
      const exists = domains.some((d) => d.domain === host);
      if (!exists) {
        const nextList = [
          {
            domain: host,
            label: '',
            group: 'General',
            notes: '',
            addedAt: new Date().toISOString(),
          },
          ...domains,
        ];
        await persistDomainList(nextList);
      }
      const out = await scanSingleDomain(host, { silent: true });
      if (out?.report) {
        setSelectedDomain(host);
        setQuickDomain('');
      }
    } finally {
      setQuickInspecting(false);
    }
  };

  const handleClearHistory = async () => {
    setHistoryRecords([]);
    setCloudDailyRollups([]);
    setCloudStorageMeta(null);
    saveCachedHistory([]);
    if (isEditor && editorToken) {
      try {
        await clearCloudMonitorHistory(editorToken);
      } catch (err) {
        if (err?.status === 401) onAuthExpired?.();
      }
    }
    onNotify?.('All domain monitoring history cleared.', 'info');
  };

  const handleCopyClientReportLink = () => {
    const url = new URL(window.location.href);
    url.pathname = '/monitoring';
    url.searchParams.set('view', 'client');
    if (fromDate) url.searchParams.set('from', fromDate);
    else url.searchParams.delete('from');
    if (toDate) url.searchParams.set('to', toDate);
    else url.searchParams.delete('to');
    if (analyticsDomainFilter && analyticsDomainFilter !== 'all') {
      url.searchParams.set('domain', analyticsDomainFilter);
    } else {
      url.searchParams.delete('domain');
    }
    onCopyText(url.toString(), 'Client Report Link');
  };

  // Snapshot terbaru per domain: gabungkan laporan penuh lokal dengan rekap terbaru dari Cloud History
  // agar klien yang membuka halaman dari browser baru langsung melihat status terakhir semua layanan
  const latestHistoryByDomain = useMemo(() => {
    const map = {};
    for (const rec of historyRecords) {
      if (!map[rec.domain]) {
        map[rec.domain] = rec;
      }
    }
    return map;
  }, [historyRecords]);

  // Statistik global Bento Telemetry
  const summary = useMemo(() => {
    let online = 0;
    let warning = 0;
    let down = 0;
    let unscanned = 0;
    let expiringSoon = 0;
    let latencySum = 0;
    let latencyCount = 0;

    for (const d of domains) {
      const r = reports[d.domain];
      const h = latestHistoryByDomain[d.domain];
      const status = r?.overallStatus || h?.overallStatus || null;
      if (!status) {
        unscanned += 1;
        continue;
      }
      if (status === 'online') online += 1;
      else if (status === 'warning') warning += 1;
      else down += 1;

      const lat = r?.http?.latencyMs ?? h?.latencyMs ?? null;
      if (lat !== null && lat !== undefined) {
        latencySum += lat;
        latencyCount += 1;
      }

      const sslDays = r?.ssl?.available ? r.ssl.daysRemaining : h?.sslDaysRemaining ?? null;
      const domDays = r?.rdap?.available ? r.rdap.daysUntilExpiry : h?.domainDaysRemaining ?? null;
      const sslSoon = sslDays !== null && sslDays <= 14;
      const domSoon = domDays !== null && domDays <= 30;
      if (sslSoon || domSoon) expiringSoon += 1;
    }

    return {
      total: domains.length,
      online,
      warning,
      down,
      unscanned,
      expiringSoon,
      avgLatency: latencyCount > 0 ? Math.round(latencySum / latencyCount) : null,
    };
  }, [domains, reports, latestHistoryByDomain]);

  const availableGroups = useMemo(() => {
    const set = new Set(domains.map((d) => d.group || 'General'));
    return ['all', ...Array.from(set)];
  }, [domains]);

  const filteredDomains = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = domains.filter((entry) => {
      if (groupFilter !== 'all' && (entry.group || 'General') !== groupFilter) return false;

      const r = reports[entry.domain];
      const h = latestHistoryByDomain[entry.domain];
      const st = r?.overallStatus || h?.overallStatus || null;
      if (statusFilter === 'online' && st !== 'online') return false;
      if (statusFilter === 'warning' && st !== 'warning') return false;
      if (statusFilter === 'down' && st !== 'down') return false;
      if (statusFilter === 'unscanned' && Boolean(st)) return false;
      if (statusFilter === 'expiring') {
        const sslDays = r?.ssl?.available ? r.ssl.daysRemaining : h?.sslDaysRemaining ?? null;
        const domDays = r?.rdap?.available ? r.rdap.daysUntilExpiry : h?.domainDaysRemaining ?? null;
        const sslSoon = sslDays !== null && sslDays <= 14;
        const domSoon = domDays !== null && domDays <= 30;
        if (!sslSoon && !domSoon) return false;
      }

      if (!q) return true;
      return (
        entry.domain.includes(q) ||
        (entry.label || '').toLowerCase().includes(q) ||
        (entry.group || '').toLowerCase().includes(q) ||
        (r?.dns?.a?.[0]?.value || '').includes(q) ||
        (r?.rdap?.registrar || '').toLowerCase().includes(q)
      );
    });

    if (tableSortBy === 'default') return list;

    return [...list].sort((a, b) => {
      const rA = reports[a.domain];
      const rB = reports[b.domain];
      switch (tableSortBy) {
        case 'domain_asc':
          return a.domain.localeCompare(b.domain);
        case 'health_asc':
          return (rA?.healthScore ?? -1) - (rB?.healthScore ?? -1);
        case 'latency_desc':
          return (rB?.http?.latencyMs ?? -1) - (rA?.http?.latencyMs ?? -1);
        case 'ssl_asc':
          return (rA?.ssl?.daysRemaining ?? 99999) - (rB?.ssl?.daysRemaining ?? 99999);
        case 'rdap_asc':
          return (rA?.rdap?.daysUntilExpiry ?? 99999) - (rB?.rdap?.daysUntilExpiry ?? 99999);
        case 'checked_desc':
          return (
            new Date(rB?.checkedAt || 0).getTime() - new Date(rA?.checkedAt || 0).getTime()
          );
        default:
          return 0;
      }
    });
  }, [domains, reports, latestHistoryByDomain, searchQuery, statusFilter, groupFilter, tableSortBy]);

  const selectedEntry = domains.find((d) => d.domain === selectedDomain) || null;
  const selectedReport = selectedDomain ? reports[selectedDomain] || null : null;

  return (
    <div className="space-y-4">
      {/* Sub-Navigation Bar: Live Domain | Analitik Grafana | Laporan Klien */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
          role="tablist"
          aria-label="Domain Monitoring Views"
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
            <Radar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Live Domain ({domains.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'analytics'}
            onClick={() => handleChangeSubView('analytics')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 font-mono text-[11px] font-bold uppercase tracking-wide transition ${
              subView === 'analytics'
                ? 'bg-lab-500 text-zinc-950 brutal-active'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Analytics &amp; Charts</span>
            <span
              className={`rounded px-1.5 py-0.2 font-mono text-[9px] font-bold tabular-nums ${
                subView === 'analytics'
                  ? 'bg-zinc-950/20 text-zinc-950'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {historyRecords.length}
            </span>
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

        {/* Cloud Sync / Access Status Pill */}
        <div className="flex items-center gap-2">
          {isEditor ? (
            cloudStatus === 'synced' ? (
              <span
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-lime-500/40 bg-lime-500/15 px-3 font-mono text-[10px] font-bold uppercase text-lime-700 dark:text-lime-300"
                title={
                  cloudUpdatedAt
                    ? `Synced to Cloud: ${formatModifiedDate(cloudUpdatedAt)}`
                    : 'Synced to Cloud'
                }
              >
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                <span>CLOUD SYNCED</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => persistDomainList(domains, true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 font-mono text-[10px] font-bold uppercase text-amber-800 hover:bg-amber-500/25 dark:text-amber-300"
              >
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                <span>SYNC CLOUD</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-mono text-[10px] font-bold uppercase text-[var(--text-secondary)] hover:border-lab-500 hover:text-[var(--text-primary)]"
              title="Sign in to Editor Mode with Admin PIN to add or remove monitored domains"
            >
              <Lock className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
              <span>PUBLIC // LOGIN EDITOR</span>
            </button>
          )}
        </div>
      </div>

      {/* VIEW: ANALITIK & GRAFIK atau LAPORAN KLIEN DOMAIN (POV CLIENT) */}
      {subView === 'analytics' || subView === 'client' ? (
        <MonitorAnalyticsView
          mode={subView}
          domains={domains}
          reports={reports}
          historyRecords={historyRecords}
          dailyRollups={cloudDailyRollups}
          storageMeta={cloudStorageMeta}
          fromDate={fromDate}
          toDate={toDate}
          domainFilter={analyticsDomainFilter}
          sortBy={historySortBy}
          onChangeDateRange={handleChangeDateRange}
          onChangeDomainFilter={handleChangeAnalyticsDomain}
          onChangeSortBy={setHistorySortBy}
          onScanNow={() => scanDomainBatch(domains.map((d) => d.domain))}
          onCopyShareLink={handleCopyClientReportLink}
          onClearHistory={handleClearHistory}
          isEditor={isEditor}
          isScanning={Boolean(bulkProgress)}
        />
      ) : (
        <>
          {/* VIEW: LIVE DOMAIN OPERASIONAL (GRAFANA COMMAND DECK) */}
          <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            {/* Compact Command Deck Card */}
            <div className="grafana-panel flex flex-col justify-between p-4 lg:col-span-6">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded border border-lab-500/40 bg-lab-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-lab-600 dark:text-lab-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-lime-400" />
                    EDGE PROBE // 8-LAYER
                  </span>
                </div>

                <h2 className="mt-2 font-display text-lg font-extrabold uppercase tracking-tight text-[var(--text-primary)] sm:text-xl">
                  DOMAIN // SSL &amp; DNS MONITOR
                </h2>
                <p className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                  HTTP/3 • Security Headers • DoH DNS • SPF/DMARC • CT SSL • RDAP
                </p>
              </div>

              {isEditor ? (
                <form onSubmit={handleQuickInspect} className="mt-3.5 flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Globe
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={quickDomain}
                      onChange={(e) => setQuickDomain(e.target.value)}
                      placeholder=">_ add & probe domain (e.g. abyakta-h.id)..."
                      aria-label="Quick add and probe domain"
                      className="h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-8 pr-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={quickInspecting || !quickDomain.trim()}
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-lab-500 bg-lab-500 px-3.5 font-mono text-[11px] font-bold uppercase text-zinc-950 shadow-brutal-sm transition hover:bg-lab-400 disabled:opacity-55"
                  >
                    {quickInspecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>PROBE</span>
                  </button>
                </form>
              ) : (
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2 font-mono text-[11px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-lab-500" aria-hidden="true" />
                    <span>Adding &amp; managing domains requires Editor Mode</span>
                  </span>
                  <button
                    type="button"
                    onClick={onOpenAuthModal}
                    className="inline-flex h-7 items-center gap-1 rounded border border-lab-500 bg-lab-500 px-2.5 text-[10px] font-bold uppercase text-zinc-950 hover:bg-lab-400"
                  >
                    <span>LOGIN</span>
                  </button>
                </div>
              )}
            </div>

            {/* 4 Authentic Grafana Stat Panels */}
            <div className="grid grid-cols-2 gap-3 lg:col-span-6">
              <GrafanaStatPanel
                label="Domains UP"
                value={`${summary.online}/${summary.total}`}
                tone={summary.down > 0 ? 'rose' : summary.warning > 0 ? 'amber' : 'lime'}
                icon={CheckCircle2}
                subtext={`${summary.warning} warn • ${summary.down} down`}
              />

              <GrafanaStatPanel
                label="Avg TTFB"
                value={summary.avgLatency !== null ? summary.avgLatency : '—'}
                unit={summary.avgLatency !== null ? 'ms' : ''}
                tone="orange"
                icon={Clock}
                subtext="Cloudflare Edge probe"
              />

              <GrafanaStatPanel
                label="Expiring Soon"
                value={summary.expiringSoon}
                tone={summary.expiringSoon > 0 ? 'amber' : 'cyan'}
                icon={AlertTriangle}
                subtext="SSL ≤14d or RDAP ≤30d"
              />

              <div className="grafana-panel relative flex flex-col justify-between">
                <div className="h-[2px] w-full bg-[var(--border-strong)]" aria-hidden="true" />
                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      AUTO-POLL
                    </span>
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${bulkProgress ? 'animate-spin text-lab-500' : 'text-[var(--text-secondary)]'}`}
                      aria-hidden="true"
                    />
                  </div>
                  <select
                    aria-label="Auto-poll monitoring interval"
                    value={autoRefreshSec}
                    onChange={(e) => setAutoRefreshSec(Number(e.target.value))}
                    className="mt-1.5 h-8 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 font-mono text-xs font-bold text-[var(--text-primary)] focus:border-lab-500 focus:outline-none"
                  >
                    <option value={0}>MANUAL</option>
                    <option value={60}>EVERY 1M</option>
                    <option value={300}>EVERY 5M</option>
                    <option value={900}>EVERY 15M</option>
                  </select>
                  <p className="mt-1 font-mono text-[10px] text-[var(--text-secondary)]">
                    {bulkProgress ? `Probing ${bulkProgress.done}/${bulkProgress.total}...` : 'Auto-records history'}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Action Toolbar & Filters */}
          <section className="grafana-panel p-3.5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                {isEditor && (
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(true)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-lab-500 bg-lab-500 px-3 font-mono text-[11px] font-bold uppercase text-zinc-950 shadow-brutal-sm transition hover:bg-lab-400"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add / Bulk Import</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={domains.length === 0 || Boolean(bulkProgress)}
                  onClick={() => scanDomainBatch(domains.map((d) => d.domain))}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 font-mono text-[11px] font-bold uppercase text-[var(--text-primary)] transition hover:border-lab-500 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${bulkProgress ? 'animate-spin text-lab-500' : ''}`} aria-hidden="true" />
                  <span>
                    {bulkProgress
                      ? `Probing ${bulkProgress.done}/${bulkProgress.total}…`
                      : `Probe All (${domains.length})`}
                  </span>
                </button>

                {domains.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => exportMonitorReportCsv(domains, reports)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-[10px] font-bold uppercase text-[var(--text-secondary)] hover:border-lab-500 hover:text-[var(--text-primary)]"
                      title="Download latest snapshot as CSV"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportMonitorReportJson(domains, reports, historyRecords)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-[10px] font-bold uppercase text-[var(--text-secondary)] hover:border-lab-500 hover:text-[var(--text-primary)]"
                      title="Download snapshot & history as JSON"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>JSON</span>
                    </button>
                  </>
                )}
              </div>

              {/* Search, Group & Table Sort */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-52 sm:flex-none">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter domain, IP, registrar..."
                    aria-label="Filter monitored domains"
                    className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-8 pr-3 font-mono text-xs text-[var(--text-primary)] focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <ArrowUpDown
                    className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <select
                    aria-label="Sort domain table"
                    value={tableSortBy}
                    onChange={(e) => setTableSortBy(e.target.value)}
                    className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-7 pr-2.5 font-mono text-[11px] font-semibold text-[var(--text-primary)]"
                  >
                    <option value="default">DEFAULT ORDER</option>
                    <option value="checked_desc">RECENTLY PROBED</option>
                    <option value="health_asc">LOWEST HEALTH</option>
                    <option value="latency_desc">HIGHEST TTFB</option>
                    <option value="ssl_asc">SSL EXPIRING SOON</option>
                    <option value="rdap_asc">DOMAIN EXPIRING SOON</option>
                    <option value="domain_asc">DOMAIN (A–Z)</option>
                  </select>
                </div>

                {availableGroups.length > 2 && (
                  <select
                    aria-label="Filter by group"
                    value={groupFilter}
                    onChange={(e) => setGroupFilter(e.target.value)}
                    className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-[11px] font-semibold text-[var(--text-primary)]"
                  >
                    {availableGroups.map((g) => (
                      <option key={g} value={g}>
                        {g === 'all' ? 'ALL GROUPS' : g}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Status Filter Chips */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-3">
              {[
                { key: 'all', label: 'ALL', count: summary.total },
                { key: 'online', label: 'ONLINE', count: summary.online },
                { key: 'warning', label: 'WARN', count: summary.warning },
                { key: 'down', label: 'DOWN', count: summary.down },
                { key: 'expiring', label: 'EXPIRING', count: summary.expiringSoon },
                { key: 'unscanned', label: 'UNPROBED', count: summary.unscanned },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setStatusFilter(f.key)}
                  aria-pressed={statusFilter === f.key}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 font-mono text-[10px] font-bold transition ${
                    statusFilter === f.key
                      ? 'border-lab-500 bg-lab-500 text-zinc-950'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{f.label}</span>
                  <span className="font-mono text-[10px] opacity-85 tabular-nums">{f.count}</span>
                </button>
              ))}
            </div>

            {bulkProgress && (
              <div className="mt-3">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <div
                    className="h-full bg-lab-500 transition-all duration-200"
                    style={{ width: `${Math.round((bulkProgress.done / bulkProgress.total) * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* Main Monitored Domains Table */}
          {domains.length === 0 ? (
            <div className="surface-card flex flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
              <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-lab-500/25 bg-lab-500/10 text-lab-600 dark:text-lab-400">
                <Radar className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="font-display text-base font-bold uppercase text-[var(--text-primary)]">
                No Monitored Domains Yet
              </h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                {isEditor
                  ? 'Click Add / Bulk Import to add one or dozens of domains at once and track SLA graphs, SSL, DNS, security headers, and RDAP expiry.'
                  : 'No domains have been added to Cloud monitoring yet. Sign in to Editor Mode if you manage this portal.'}
              </p>
              {isEditor ? (
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-md border border-lab-500 bg-lab-500 px-4 font-mono text-xs font-bold uppercase text-zinc-950 shadow-brutal-sm hover:bg-lab-400"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Domains Now</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-md border border-lab-500 bg-lab-500 px-4 font-mono text-xs font-bold uppercase text-zinc-950 shadow-brutal-sm hover:bg-lab-400"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  <span>Sign In Editor Mode</span>
                </button>
              )}
            </div>
          ) : filteredDomains.length === 0 ? (
            <div className="grafana-panel p-10 text-center font-mono text-xs text-[var(--text-secondary)]">
              NO DOMAINS MATCH CURRENT FILTERS
            </div>
          ) : (
            <div className="grafana-panel">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      <th className="py-3 pl-4 pr-3 sm:pl-5">Domain &amp; Status</th>
                      <th className="px-3 py-3">HTTP / TTFB</th>
                      <th className="hidden px-3 py-3 md:table-cell">SSL Expiry</th>
                      <th className="hidden px-3 py-3 lg:table-cell">Domain Expiry (RDAP)</th>
                      <th className="hidden px-3 py-3 xl:table-cell">IP / Stack &amp; Sec</th>
                      <th className="py-3 pl-3 pr-4 text-right sm:pr-5">Actions</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                    {filteredDomains.map((entry) => {
                      const r = reports[entry.domain];
                      const h = latestHistoryByDomain[entry.domain];
                      const isBusy = Boolean(scanningMap[entry.domain]);

                      const rowStatus = r?.overallStatus || h?.overallStatus || null;
                      const rowHealth = r?.healthScore ?? h?.healthScore ?? null;
                      const rowHttpCode = r?.http?.statusCode ?? h?.httpStatus ?? null;
                      const rowLatency = r?.http?.latencyMs ?? h?.latencyMs ?? null;
                      const rowHttp3 = r?.http?.fingerprint?.http3Supported ?? h?.http3 ?? false;
                      const rowSslDays = r?.ssl?.available ? r.ssl.daysRemaining : h?.sslDaysRemaining ?? null;
                      const rowDomDays = r?.rdap?.available ? r.rdap.daysUntilExpiry : h?.domainDaysRemaining ?? null;
                      const rowIp = r?.dns?.a?.[0]?.value || h?.ip || null;
                      const rowSecGrade = r?.http?.securityHeaders?.grade || h?.securityGrade || null;
                      const rowStack = r?.http?.fingerprint?.cdn || r?.ipGeo?.org || r?.dns?.dnsProvider || h?.cdn || '—';

                      const statusDot = !rowStatus
                        ? 'bg-slate-400'
                        : rowStatus === 'online'
                          ? 'bg-emerald-500'
                          : rowStatus === 'warning'
                            ? 'bg-amber-500'
                            : 'bg-rose-500';

                      const handleOpenDetail = async () => {
                        if (r) {
                          setSelectedDomain(entry.domain);
                          return;
                        }
                        const out = await scanSingleDomain(entry.domain, { silent: true });
                        if (out?.report) setSelectedDomain(entry.domain);
                      };

                      return (
                        <tr
                          key={entry.domain}
                          onClick={handleOpenDetail}
                          className="cursor-pointer transition-colors hover:bg-[var(--bg-elevated)]/60"
                        >
                          <td className="py-3.5 pl-4 pr-3 sm:pl-5">
                            <div className="flex items-start gap-3">
                              <span
                                className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${statusDot} ${
                                  isBusy ? 'animate-pulse' : ''
                                }`}
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono text-sm font-bold text-[var(--text-primary)]">
                                    {entry.domain}
                                  </span>
                                  <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                                    {entry.group || 'General'}
                                  </span>
                                  {rowHealth !== null && (
                                    <span
                                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                                        rowHealth >= 85
                                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                          : rowHealth >= 60
                                            ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300'
                                            : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                                      }`}
                                    >
                                      {rowHealth}/100
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                                  {entry.label || r?.http?.pageTitle || (h ? `Last checked: ${formatModifiedDate(h.timestamp)}` : 'Click Inspect for live probe')}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-3 py-3.5 font-mono tabular-nums">
                            {isBusy ? (
                              <span className="inline-flex items-center gap-1.5 text-lab-600 dark:text-lab-400">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                <span>Scanning…</span>
                              </span>
                            ) : !rowStatus ? (
                              <span className="text-[var(--text-secondary)]">—</span>
                            ) : rowHttpCode ? (
                              <div>
                                <span
                                  className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                    rowHttpCode < 300
                                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                      : rowHttpCode < 400
                                        ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                                        : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                                  }`}
                                >
                                  HTTP {rowHttpCode}
                                </span>
                                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                                  {rowLatency !== null ? `${rowLatency} ms` : '—'}
                                  {rowHttp3 ? ' • H3' : ''}
                                </p>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/12 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                                <XCircle className="h-3 w-3" aria-hidden="true" />
                                DOWN
                              </span>
                            )}
                          </td>

                          <td className="hidden whitespace-nowrap px-3 py-3.5 font-mono tabular-nums md:table-cell">
                            {rowSslDays !== null ? (
                              <div>
                                <span
                                  className={`inline-flex items-center gap-1 font-bold ${
                                    rowSslDays <= 14
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                >
                                  <Lock className="h-3 w-3" aria-hidden="true" />
                                  {rowSslDays} days
                                </span>
                                <p className="mt-0.5 max-w-[160px] truncate text-[11px] text-[var(--text-secondary)]">
                                  {r?.ssl?.issuer || 'SSL Active'}
                                </p>
                              </div>
                            ) : (
                              <span className="text-[var(--text-secondary)]">—</span>
                            )}
                          </td>

                          <td className="hidden whitespace-nowrap px-3 py-3.5 font-mono tabular-nums lg:table-cell">
                            {rowDomDays !== null ? (
                              <div>
                                <span
                                  className={`font-bold ${
                                    rowDomDays <= 30
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {rowDomDays} days
                                </span>
                                <p className="mt-0.5 max-w-[175px] truncate text-[11px] text-[var(--text-secondary)]">
                                  {r?.rdap?.expiresAt
                                    ? `${r.rdap.expiresAt.slice(0, 10)} • ${r.rdap.registrar || 'RDAP'}`
                                    : 'Recorded in Cloud'}
                                </p>
                              </div>
                            ) : (
                              <span className="text-[var(--text-secondary)]">—</span>
                            )}
                          </td>

                          <td className="hidden whitespace-nowrap px-3 py-3.5 font-mono xl:table-cell">
                            {rowStatus ? (
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                                    {rowIp || '—'}
                                  </span>
                                  {rowSecGrade && (
                                    <span className="inline-flex items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.2 text-[10px] font-bold">
                                      <ShieldCheck className="h-3 w-3 text-lab-500" aria-hidden="true" />
                                      {rowSecGrade}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 max-w-[190px] truncate text-[11px] text-[var(--text-secondary)]">
                                  {rowStack}
                                </p>
                              </div>
                            ) : (
                              <span className="text-[var(--text-secondary)]">—</span>
                            )}
                          </td>

                          <td className="whitespace-nowrap py-3.5 pl-3 pr-4 text-right sm:pr-5">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  scanSingleDomain(entry.domain);
                                }}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
                                title={`Re-probe ${entry.domain}`}
                                aria-label={`Re-probe ${entry.domain}`}
                              >
                                <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin text-lab-500' : ''}`} aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAnalyticsDomainFilter(entry.domain);
                                  handleChangeSubView('client');
                                }}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-lime-600 transition hover:bg-lime-500/15 dark:text-lime-400"
                                title={`Open Client Report for ${entry.domain}`}
                                aria-label={`Client report for ${entry.domain}`}
                              >
                                <FileBarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenDetail();
                                }}
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-lab-500 bg-lab-500 px-2.5 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-lab-400 disabled:opacity-50"
                                title="Inspect DNS, SSL, RDAP, Security Headers, and IP"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">Inspect</span>
                              </button>

                              <a
                                href={`https://${entry.domain}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                                title={`Open https://${entry.domain}`}
                                aria-label={`Open ${entry.domain} in new tab`}
                              >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>

                              {isEditor && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (window.confirm(`Remove "${entry.domain}" from Cloud monitoring?`)) {
                                      handleRemoveDomain(entry.domain);
                                    }
                                  }}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-rose-500 hover:bg-rose-500/10 hover:text-rose-500"
                                  title={`Remove ${entry.domain}`}
                                  aria-label={`Remove ${entry.domain}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modals */}
      {isEditor && (
        <AddDomainModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onAddDomains={handleAddDomains}
          existingDomains={domains}
        />
      )}

      <DomainDetailDrawer
        entry={selectedEntry}
        report={selectedReport}
        isScanning={Boolean(selectedDomain && scanningMap[selectedDomain])}
        onClose={() => setSelectedDomain(null)}
        onRescan={(dom) => scanSingleDomain(dom)}
        onCopyText={onCopyText}
      />
    </div>
  );
}
