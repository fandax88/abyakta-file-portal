const DOMAINS_STORAGE_KEY = 'abyakta_monitor_domains_v1';
const REPORTS_STORAGE_KEY = 'abyakta_monitor_reports_v1';
const HISTORY_STORAGE_KEY = 'abyakta_monitor_history_v1';
const MAX_LOCAL_HISTORY = 2500;

/**
 * Normalisasi nama domain di sisi klien (menghapus protokol, path, port, spasi).
 */
export function normalizeClientHostname(rawInput) {
  if (typeof rawInput !== 'string') return null;
  let s = rawInput.trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  s = s.replace(/^[^/@]+@/, '');
  s = s.split(/[/?#]/)[0].split(':')[0].replace(/\.+$/, '');
  if (!s || s.length > 253) return null;
  if (s === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(s) || s.includes(':')) return null;
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s)) return null;
  return s;
}

/**
 * Mem-parse input massal (multi-baris, mendukung format `domain.com` atau `domain.com | Label`).
 */
export function parseBulkDomainInput(rawText, defaultGroup = 'General') {
  const lines = String(rawText || '').split(/\r?\n/);
  const seen = new Set();
  const valid = [];
  const invalid = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (trimmed.includes('|') || trimmed.includes(',')) {
      const sep = trimmed.includes('|') ? '|' : ',';
      const parts = trimmed.split(sep).map((p) => p.trim());
      const domain = normalizeClientHostname(parts[0]);
      if (domain) {
        if (!seen.has(domain)) {
          seen.add(domain);
          valid.push({
            domain,
            label: (parts[1] || '').slice(0, 60),
            group: (parts[2] || defaultGroup || 'General').slice(0, 32),
            notes: '',
            addedAt: new Date().toISOString(),
          });
        }
      } else {
        invalid.push(trimmed);
      }
    } else {
      const tokens = trimmed.split(/\s+/);
      for (const tok of tokens) {
        const domain = normalizeClientHostname(tok);
        if (domain) {
          if (!seen.has(domain)) {
            seen.add(domain);
            valid.push({
              domain,
              label: '',
              group: defaultGroup || 'General',
              notes: '',
              addedAt: new Date().toISOString(),
            });
          }
        } else {
          invalid.push(tok);
        }
      }
    }
  }

  return { valid, invalid };
}

/* ==========================================================================
 * Penyimpanan Lokal (Daftar Domain, Snapshot Terakhir, & Riwayat Time-Series)
 * ========================================================================== */

export function getCachedDomains() {
  try {
    const raw = localStorage.getItem(DOMAINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedDomains(domains) {
  try {
    localStorage.setItem(DOMAINS_STORAGE_KEY, JSON.stringify(domains));
  } catch {
    // Abaikan jika storage penuh
  }
}

export function getCachedReports() {
  try {
    const raw = localStorage.getItem(REPORTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveCachedReports(reportsMap) {
  try {
    localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(reportsMap));
  } catch {
    // Abaikan
  }
}

export function getCachedHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedHistory(records) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(records.slice(0, MAX_LOCAL_HISTORY)));
  } catch {
    // Abaikan
  }
}

export function mergeHistoryRecords(existingList, incomingList) {
  const map = new Map();
  for (const r of existingList || []) {
    if (r?.id) map.set(r.id, r);
  }
  for (const r of incomingList || []) {
    if (r?.id) map.set(r.id, r);
  }
  return Array.from(map.values())
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, MAX_LOCAL_HISTORY);
}

/**
 * Mengonversi hasil inspeksi penuh (1 domain) menjadi 1 titik data time-series ringkas.
 */
export function createHistorySnapshot(entry, report) {
  const ts = report.checkedAt || new Date().toISOString();
  const topIncident =
    report.overallStatus !== 'online'
      ? report.alerts?.find((a) => a.severity === 'critical' || a.severity === 'warning')?.message ||
        report.http?.error ||
        `Status ${report.overallStatus.toUpperCase()}`
      : null;

  return {
    id: `chk-${new Date(ts).getTime()}-${report.hostname}-${Math.random().toString(36).slice(2, 6)}`,
    domain: report.hostname,
    rootDomain: report.rootDomain || report.hostname,
    label: entry?.label || '',
    group: entry?.group || 'General',
    timestamp: ts,
    overallStatus: report.overallStatus || 'down',
    healthScore: report.healthScore ?? 0,
    httpStatus: report.http?.statusCode ?? null,
    latencyMs: report.http?.latencyMs ?? null,
    httpsEnforced: Boolean(report.http?.enforcesHttps),
    http3: Boolean(report.http?.fingerprint?.http3Supported),
    securityScore: report.http?.securityHeaders?.score ?? 0,
    securityGrade: report.http?.securityHeaders?.grade || 'F',
    emailScore: report.dns?.emailSecurity?.score ?? 0,
    sslDaysRemaining: report.ssl?.available ? report.ssl.daysRemaining : null,
    domainDaysRemaining: report.rdap?.available ? report.rdap.daysUntilExpiry : null,
    cdn: report.http?.fingerprint?.cdn || report.http?.fingerprint?.server || null,
    ip: report.dns?.a?.[0]?.value || null,
    alertsCount: Array.isArray(report.alerts) ? report.alerts.length : 0,
    incidentSummary: topIncident,
  };
}

/* ==========================================================================
 * API Client (Cloudflare Pages Functions)
 * ========================================================================== */

async function parseJsonOrThrow(res) {
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Invalid server response (HTTP ${res.status}).`);
  }
  if (!res.ok || data?.ok === false) {
    const err = new Error(data?.error || `Request failed (HTTP ${res.status}).`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function fetchCloudMonitorDomains() {
  const res = await fetch('/api/monitor/domains', { method: 'GET' });
  return parseJsonOrThrow(res);
}

export async function saveCloudMonitorDomains(domains, token) {
  const res = await fetch('/api/monitor/domains', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ domains }),
  });
  return parseJsonOrThrow(res);
}

export async function inspectDomainApi(domain) {
  const res = await fetch('/api/monitor/inspect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ domain }),
  });
  return parseJsonOrThrow(res);
}

export async function fetchCloudMonitorHistory({ from = '', to = '', domain = '', sort = 'desc' } = {}) {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (domain && domain !== 'all') params.set('domain', domain);
  if (sort) params.set('sort', sort);
  const qs = params.toString();
  const res = await fetch(`/api/monitor/history${qs ? `?${qs}` : ''}`, { method: 'GET' });
  return parseJsonOrThrow(res);
}

export async function pushCloudMonitorHistory(records, token) {
  const res = await fetch('/api/monitor/history', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ records }),
  });
  return parseJsonOrThrow(res);
}

export async function clearCloudMonitorHistory(token) {
  const res = await fetch('/api/monitor/history', {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return parseJsonOrThrow(res);
}

/* ==========================================================================
 * API Client & Analitik Infrastruktur Lokal & CCTV (/api/monitor/infra)
 * ========================================================================== */

export async function fetchCloudInfraTelemetry({ from = '', to = '', sort = 'desc', token = '' } = {}) {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (sort) params.set('sort', sort);
  const qs = params.toString();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`/api/monitor/infra${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    headers,
  });
  return parseJsonOrThrow(res);
}

export async function clearCloudInfraHistory(token) {
  const res = await fetch('/api/monitor/infra', {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return parseJsonOrThrow(res);
}

export const DEFAULT_INFRA_SETTINGS = {
  hiddenServers: [],
  maintenanceServers: [],
  maintenanceNotes: {},
  hiddenDrives: [],
  autoHideOfflineDrives: false,
};

export function normalizeInfraSettings(raw) {
  return {
    hiddenServers: Array.isArray(raw?.hiddenServers) ? raw.hiddenServers : [],
    maintenanceServers: Array.isArray(raw?.maintenanceServers) ? raw.maintenanceServers : [],
    maintenanceNotes:
      raw?.maintenanceNotes && typeof raw.maintenanceNotes === 'object' ? raw.maintenanceNotes : {},
    hiddenDrives: Array.isArray(raw?.hiddenDrives)
      ? raw.hiddenDrives.map((d) => String(d).trim().replace(/\\+$/, '').toUpperCase())
      : [],
    autoHideOfflineDrives: Boolean(raw?.autoHideOfflineDrives),
  };
}

export async function saveCloudInfraSettings(settings, token) {
  const res = await fetch('/api/monitor/infra/settings', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ settings: normalizeInfraSettings(settings) }),
  });
  return parseJsonOrThrow(res);
}

const INFRA_EVENT_WEIGHT = {
  server_down: 0,
  cctv_stopped: 1,
  server_recovery: 2,
  cctv_recovery: 3,
  manual: 4,
  startup: 5,
  routine: 6,
};

export function filterAndSortInfraHistory(
  records,
  { fromDate = '', toDate = '', serverFilter = 'all', eventFilter = 'all', sortBy = 'timestamp_desc' } = {}
) {
  const fromMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
  const toMs = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;

  const filtered = (records || []).filter((rec) => {
    const t = new Date(rec.timestamp).getTime();
    if (fromMs !== null && !Number.isNaN(fromMs) && t < fromMs) return false;
    if (toMs !== null && !Number.isNaN(toMs) && t > toMs) return false;

    if (eventFilter === 'incidents') {
      const isInc =
        rec.eventType === 'server_down' ||
        rec.eventType === 'cctv_stopped' ||
        rec.eventType === 'server_recovery' ||
        rec.eventType === 'cctv_recovery' ||
        (rec.serversDown || 0) > 0 ||
        rec.cctv?.status === 'STOPPED';
      if (!isInc) return false;
    } else if (eventFilter && eventFilter !== 'all' && rec.eventType !== eventFilter) {
      return false;
    }

    if (serverFilter && serverFilter !== 'all') {
      const hasSrv = (rec.servers || []).some((s) => s.name === serverFilter);
      if (!hasSrv) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    const tA = new Date(a.timestamp).getTime();
    const tB = new Date(b.timestamp).getTime();
    switch (sortBy) {
      case 'timestamp_asc':
        return tA - tB;
      case 'latency_desc':
        return (b.avgLatencyMs ?? -1) - (a.avgLatencyMs ?? -1);
      case 'latency_asc':
        return (a.avgLatencyMs ?? 999999) - (b.avgLatencyMs ?? 999999);
      case 'incident_first': {
        const wA = INFRA_EVENT_WEIGHT[a.eventType] ?? 9;
        const wB = INFRA_EVENT_WEIGHT[b.eventType] ?? 9;
        return wA !== wB ? wA - wB : tB - tA;
      }
      case 'timestamp_desc':
      default:
        return tB - tA;
    }
  });
}

/**
 * Menghitung KPI SLA, daftar server, seri grafik ping latency per server,
 * dan ketersediaan harian untuk Infrastruktur & CCTV D-ViewCam.
 * Menghormati pengaturan Hide Server, Maintenance Mode, dan Hide Drive Offline.
 */
export function computeInfraAnalytics(filteredHistory, latestSnapshot, rawSettings = null) {
  const settings = normalizeInfraSettings(rawSettings);
  const hiddenSrvSet = new Set(settings.hiddenServers);
  const maintSrvSet = new Set(settings.maintenanceServers);
  const hiddenDriveSet = new Set(settings.hiddenDrives);
  const autoHideOffline = settings.autoHideOfflineDrives;

  const history = Array.isArray(filteredHistory) ? filteredHistory : [];
  const allServerNamesSet = new Set();
  for (const s of latestSnapshot?.servers || []) {
    if (s?.name) allServerNamesSet.add(s.name);
  }
  for (const h of history) {
    for (const s of h?.servers || []) {
      if (s?.name) allServerNamesSet.add(s.name);
    }
  }
  const allServerNames = Array.from(allServerNamesSet);
  const serverNames = allServerNames.filter((name) => !hiddenSrvSet.has(name));
  const hiddenServerNames = allServerNames.filter((name) => hiddenSrvSet.has(name));

  let totalServerProbes = 0;
  let totalServerUp = 0;
  let cctvSamples = 0;
  let cctvRecordingSamples = 0;
  let incidentCount = 0;
  const allLatencies = [];

  const perServerMap = new Map();
  const dailyMap = new Map();

  for (const name of allServerNames) {
    const latestMatch = latestSnapshot?.servers?.find((s) => s.name === name) || null;
    const isMaintenance = maintSrvSet.has(name);
    const isHidden = hiddenSrvSet.has(name);
    perServerMap.set(name, {
      name,
      ip: latestMatch?.ip ?? null,
      latestStatus: latestMatch?.status || null,
      effectiveStatus: isMaintenance ? 'MAINTENANCE' : latestMatch?.status || null,
      isMaintenance,
      maintenanceNote: settings.maintenanceNotes?.[name] || '',
      isHidden,
      latestLatencyMs: latestMatch?.latencyMs ?? null,
      downDuration: latestMatch?.downDuration || null,
      checks: 0,
      up: 0,
      down: 0,
      latencySum: 0,
      latencyCount: 0,
      maxLatency: 0,
    });
  }

  for (const rec of history) {
    const activeServersInRec = (rec.servers || []).filter((s) => !hiddenSrvSet.has(s.name));
    const activeDownCount = activeServersInRec.filter(
      (s) => s.status === 'DOWN' && !maintSrvSet.has(s.name)
    ).length;

    const isIncident =
      rec.eventType === 'cctv_stopped' ||
      activeDownCount > 0 ||
      rec.cctv?.status === 'STOPPED';
    if (isIncident) incidentCount += 1;

    if (rec.cctv?.status === 'RECORDING' || rec.cctv?.status === 'STOPPED') {
      cctvSamples += 1;
      if (rec.cctv.status === 'RECORDING') cctvRecordingSamples += 1;
    }

    const dateKey = getLocalDateKey(rec.timestamp);
    const dayBucket = dateKey
      ? dailyMap.get(dateKey) || {
          date: dateKey,
          shortDate: formatShortDateLabel(dateKey),
          serverChecks: 0,
          serverUp: 0,
          cctvChecks: 0,
          cctvRecording: 0,
          incidents: 0,
          latencySum: 0,
          latencyCount: 0,
        }
      : null;

    if (dayBucket && isIncident) dayBucket.incidents += 1;
    if (dayBucket && (rec.cctv?.status === 'RECORDING' || rec.cctv?.status === 'STOPPED')) {
      dayBucket.cctvChecks += 1;
      if (rec.cctv.status === 'RECORDING') dayBucket.cctvRecording += 1;
    }

    for (const s of rec.servers || []) {
      const stat = perServerMap.get(s.name);
      if (stat) {
        stat.checks += 1;
        if (s.status === 'UP') stat.up += 1;
        else stat.down += 1;
        if (s.latencyMs !== null && s.latencyMs !== undefined) {
          stat.latencySum += s.latencyMs;
          stat.latencyCount += 1;
          stat.maxLatency = Math.max(stat.maxLatency, s.latencyMs);
        }
      }

      // Server yang disembunyikan atau sedang Maintenance tidak memengaruhi KPI/SLA keseluruhan
      if (hiddenSrvSet.has(s.name) || maintSrvSet.has(s.name)) continue;

      totalServerProbes += 1;
      if (s.status === 'UP') totalServerUp += 1;
      if (s.latencyMs !== null && s.latencyMs !== undefined) {
        allLatencies.push(s.latencyMs);
      }

      if (dayBucket) {
        dayBucket.serverChecks += 1;
        if (s.status === 'UP') dayBucket.serverUp += 1;
        if (s.latencyMs !== null && s.latencyMs !== undefined) {
          dayBucket.latencySum += s.latencyMs;
          dayBucket.latencyCount += 1;
        }
      }
    }

    if (dateKey && dayBucket) {
      dailyMap.set(dateKey, dayBucket);
    }
  }

  const allServerStats = Array.from(perServerMap.values()).map((st) => ({
    ...st,
    uptimePct:
      st.checks > 0
        ? Number(((st.up / st.checks) * 100).toFixed(2))
        : st.latestStatus === 'UP'
          ? 100
          : st.latestStatus === 'DOWN'
            ? 0
            : null,
    avgLatencyMs:
      st.latencyCount > 0 ? Number((st.latencySum / st.latencyCount).toFixed(1)) : st.latestLatencyMs,
  }));

  const serverStats = allServerStats.filter((st) => !st.isHidden);
  const hiddenServerStats = allServerStats.filter((st) => st.isHidden);

  const dailyAvailabilitySeries = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      shortDate: d.shortDate,
      serverSlaPct: d.serverChecks > 0 ? Number(((d.serverUp / d.serverChecks) * 100).toFixed(1)) : 100,
      cctvSlaPct: d.cctvChecks > 0 ? Number(((d.cctvRecording / d.cctvChecks) * 100).toFixed(1)) : 0,
      incidents: d.incidents,
      avgLatencyMs: d.latencyCount > 0 ? Number((d.latencySum / d.latencyCount).toFixed(1)) : 0,
    }));

  // Seri kronologis Ping Latency per Server (hanya server yang tidak disembunyikan)
  const chrono = [...history].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
  const multiDay = dailyAvailabilitySeries.length > 1;
  const step = chrono.length > 90 ? Math.ceil(chrono.length / 90) : 1;
  const latencyTrendSeries = chrono
    .filter((_, idx) => idx % step === 0 || idx === chrono.length - 1)
    .map((rec) => {
      const point = {
        label: formatTimePointLabel(rec.timestamp, multiDay),
        timestamp: rec.timestamp,
        avgLatencyMs: rec.avgLatencyMs,
        serversUp: rec.serversUp,
        serversDown: rec.serversDown,
      };
      for (const s of rec.servers || []) {
        if (hiddenSrvSet.has(s.name)) continue;
        point[s.name] = s.status === 'UP' ? s.latencyMs : null;
      }
      return point;
    });

  // Filter Drive CCTV: pisahkan drive tampil vs tersembunyi (manual atau autoHideOfflineDrives)
  const allDrives = (latestSnapshot?.cctv?.drives || []).map((d) => {
    const driveKey = String(d.drive || '').trim().replace(/\\+$/, '').toUpperCase();
    const isManuallyHidden = hiddenDriveSet.has(driveKey);
    const isAutoHiddenOffline = autoHideOffline && !d.online;
    return {
      ...d,
      driveKey,
      isManuallyHidden,
      isAutoHiddenOffline,
      isHidden: isManuallyHidden || isAutoHiddenOffline,
    };
  });

  const visibleDrives = allDrives.filter((d) => !d.isHidden);
  const hiddenDrivesList = allDrives.filter((d) => d.isHidden);

  const visibleOfflineDrives = (latestSnapshot?.cctv?.offlineDrives || []).filter((d) => {
    const key = String(d || '').trim().replace(/\\+$/, '').toUpperCase();
    if (hiddenDriveSet.has(key)) return false;
    if (autoHideOffline) return false;
    return true;
  });

  const driveChartData = visibleDrives.map((d) => ({
    drive: d.drive,
    online: d.online,
    usedGb: d.usedGb ?? 0,
    freeGb: d.freeGb ?? 0,
    totalGb: d.totalGb ?? 0,
    usedPct: d.usedPct ?? 0,
    freePct: d.freePct ?? 0,
  }));

  const visibleLatestUp = serverStats.filter((s) => !s.isMaintenance && s.latestStatus === 'UP').length;
  const visibleLatestDown = serverStats.filter((s) => !s.isMaintenance && s.latestStatus === 'DOWN').length;
  const visibleLatestMaintenance = serverStats.filter((s) => s.isMaintenance).length;
  const visibleActiveCount = visibleLatestUp + visibleLatestDown;

  const overallServerSlaPct =
    totalServerProbes > 0
      ? Number(((totalServerUp / totalServerProbes) * 100).toFixed(2))
      : visibleActiveCount > 0
        ? Number(((visibleLatestUp / visibleActiveCount) * 100).toFixed(2))
        : serverStats.length > 0
          ? 100
          : null;

  const overallCctvSlaPct =
    cctvSamples > 0
      ? Number(((cctvRecordingSamples / cctvSamples) * 100).toFixed(2))
      : latestSnapshot?.cctv?.status === 'RECORDING'
        ? 100
        : latestSnapshot?.cctv?.status === 'STOPPED'
          ? 0
          : null;

  const avgPingMs =
    allLatencies.length > 0
      ? Number((allLatencies.reduce((a, b) => a + b, 0) / allLatencies.length).toFixed(1))
      : latestSnapshot?.avgLatencyMs ?? null;

  const visibleOnlineDrives = visibleDrives.filter((d) => d.online && d.freeGb !== null);
  const computedFreeGb =
    visibleOnlineDrives.length > 0
      ? Number(visibleOnlineDrives.reduce((acc, d) => acc + (d.freeGb || 0), 0).toFixed(1))
      : latestSnapshot?.cctv?.totalFreeGb ?? null;
  const computedCapacityGb =
    visibleOnlineDrives.length > 0
      ? Number(visibleOnlineDrives.reduce((acc, d) => acc + (d.totalGb || 0), 0).toFixed(1))
      : latestSnapshot?.cctv?.totalCapacityGb ?? null;

  return {
    serverNames,
    hiddenServerNames,
    serverStats,
    hiddenServerStats,
    allDrives,
    visibleDrives,
    hiddenDrivesList,
    visibleOfflineDrives,
    dailyAvailabilitySeries,
    latencyTrendSeries,
    driveChartData,
    summary: {
      totalPushRecords: history.length,
      overallServerSlaPct,
      overallCctvSlaPct,
      avgPingMs,
      incidentCount,
      latestServersUp: visibleLatestUp,
      latestServersDown: visibleLatestDown,
      latestServersMaintenance: visibleLatestMaintenance,
      latestServersTotal: serverStats.length,
      hiddenServersCount: hiddenServerStats.length,
      hiddenDrivesCount: hiddenDrivesList.length,
      latestCctvStatus: latestSnapshot?.cctv?.status || 'UNKNOWN',
      totalFreeGb: computedFreeGb,
      totalCapacityGb: computedCapacityGb,
    },
  };
}

export function exportInfraHistoryCsv(records, { fromDate, toDate, includeIp = false } = {}) {
  const headers = [
    'Push Timestamp',
    'Agent Source',
    'Event Type',
    'Event Message',
    'Nodes UP',
    'Nodes DOWN',
    'Avg Ping (ms)',
    'CCTV Status',
    'Active Drive',
    'CCTV Idle (min)',
    'Total Free Pool (GB)',
    'Node Details',
  ];

  const rows = (records || []).map((rec) => {
    const srvDetails = (rec.servers || [])
      .map((s) => {
        const ipPart = includeIp && s.ip ? ` [${s.ip}]` : '';
        const latPart = s.latencyMs !== null && s.latencyMs !== undefined ? ` ${s.latencyMs}ms` : '';
        return `${s.name}${ipPart}: ${s.status}${latPart}`;
      })
      .join(' | ');

    return [
      rec.timestamp,
      rec.source || '',
      rec.eventType || 'routine',
      rec.eventMessage || '',
      rec.serversUp ?? 0,
      rec.serversDown ?? 0,
      rec.avgLatencyMs ?? '',
      rec.cctv?.status || '',
      rec.cctv?.activeDrive || '',
      rec.cctv?.idleMinutes ?? '',
      rec.cctv?.totalFreeGb ?? '',
      srvDetails,
    ];
  });

  const tag = `${fromDate || 'start'}_${toDate || 'now'}`;
  const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
  triggerDownload(csv, `abyakta-infra-cctv-${tag}.csv`, 'text/csv;charset=utf-8;');
}

/* ==========================================================================
 * Utilitas Filter Rentang Tanggal, Pengurutan & Agregasi Analitik Grafik
 * ========================================================================== */

export function toLocalDateInputValue(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPresetDateRange(presetKey) {
  const now = new Date();
  const to = toLocalDateInputValue(now);
  if (presetKey === 'all') return { from: '', to: '' };
  if (presetKey === 'today') return { from: to, to };

  const days = presetKey === '7d' ? 6 : presetKey === '30d' ? 29 : 89;
  const start = new Date(now);
  start.setDate(start.getDate() - days);
  return { from: toLocalDateInputValue(start), to };
}

function getLocalDateKey(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return toLocalDateInputValue(d);
}

function formatShortDateLabel(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' }).format(dt);
}

function formatTimePointLabel(isoString, multiDay) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  if (multiDay) {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  }
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d);
}

const STATUS_SEVERITY_WEIGHT = { down: 0, warning: 1, online: 2 };

export function filterAndSortHistory(
  records,
  { fromDate = '', toDate = '', domainFilter = 'all', statusFilter = 'all', sortBy = 'timestamp_desc' }
) {
  const fromMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
  const toMs = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;

  const filtered = (records || []).filter((r) => {
    if (domainFilter && domainFilter !== 'all' && r.domain !== domainFilter) return false;
    if (statusFilter && statusFilter !== 'all' && r.overallStatus !== statusFilter) return false;
    const t = new Date(r.timestamp).getTime();
    if (fromMs !== null && !Number.isNaN(fromMs) && t < fromMs) return false;
    if (toMs !== null && !Number.isNaN(toMs) && t > toMs) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    const tA = new Date(a.timestamp).getTime();
    const tB = new Date(b.timestamp).getTime();
    switch (sortBy) {
      case 'timestamp_asc':
        return tA - tB;
      case 'latency_desc':
        return (b.latencyMs ?? -1) - (a.latencyMs ?? -1);
      case 'latency_asc':
        return (a.latencyMs ?? 999999) - (b.latencyMs ?? 999999);
      case 'health_asc':
        return (a.healthScore ?? 0) - (b.healthScore ?? 0);
      case 'health_desc':
        return (b.healthScore ?? 0) - (a.healthScore ?? 0);
      case 'status_severity': {
        const diff =
          (STATUS_SEVERITY_WEIGHT[a.overallStatus] ?? 3) -
          (STATUS_SEVERITY_WEIGHT[b.overallStatus] ?? 3);
        return diff !== 0 ? diff : tB - tA;
      }
      case 'domain_asc':
        return a.domain.localeCompare(b.domain) || tB - tA;
      case 'timestamp_desc':
      default:
        return tB - tA;
    }
  });

  return sorted;
}

/**
 * Menghitung seluruh metrik SLA & dataset untuk 6 grafik interaktif POV Klien.
 */
export function computeAnalyticsBundle(filteredRecords, domains, reportsMap) {
  const totalChecks = filteredRecords.length;
  let onlineChecks = 0;
  let warningChecks = 0;
  let downChecks = 0;
  const latencies = [];
  let healthSum = 0;
  let secSum = 0;
  let emailSum = 0;
  let httpsCount = 0;
  let sslHealthyCount = 0;
  let sslMeasuredCount = 0;

  const incidents = [];
  const dailyMap = new Map();
  const perDomainMap = new Map();

  for (const r of filteredRecords) {
    if (r.overallStatus === 'online') onlineChecks += 1;
    else if (r.overallStatus === 'warning') warningChecks += 1;
    else downChecks += 1;

    if (r.overallStatus !== 'online') {
      incidents.push(r);
    }

    if (r.latencyMs !== null && r.latencyMs !== undefined) {
      latencies.push(r.latencyMs);
    }
    healthSum += Number(r.healthScore) || 0;
    secSum += Number(r.securityScore) || 0;
    emailSum += Number(r.emailScore) || 0;
    if (r.httpsEnforced) httpsCount += 1;
    if (r.sslDaysRemaining !== null && r.sslDaysRemaining !== undefined) {
      sslMeasuredCount += 1;
      if (r.sslDaysRemaining > 14) sslHealthyCount += 1;
    }

    // Agregasi harian
    const dateKey = getLocalDateKey(r.timestamp);
    if (dateKey) {
      const bucket = dailyMap.get(dateKey) || {
        date: dateKey,
        shortDate: formatShortDateLabel(dateKey),
        online: 0,
        warning: 0,
        down: 0,
        total: 0,
        latencySum: 0,
        latencyCount: 0,
        maxLatency: 0,
        healthSum: 0,
      };
      bucket.total += 1;
      if (r.overallStatus === 'online') bucket.online += 1;
      else if (r.overallStatus === 'warning') bucket.warning += 1;
      else bucket.down += 1;
      if (r.latencyMs !== null && r.latencyMs !== undefined) {
        bucket.latencySum += r.latencyMs;
        bucket.latencyCount += 1;
        bucket.maxLatency = Math.max(bucket.maxLatency, r.latencyMs);
      }
      bucket.healthSum += Number(r.healthScore) || 0;
      dailyMap.set(dateKey, bucket);
    }

    // Agregasi per domain
    const dStat = perDomainMap.get(r.domain) || {
      domain: r.domain,
      label: r.label || '',
      checks: 0,
      online: 0,
      warning: 0,
      down: 0,
      latencySum: 0,
      latencyCount: 0,
      healthSum: 0,
      secSum: 0,
      lastTimestamp: r.timestamp,
      lastStatus: r.overallStatus,
    };
    dStat.checks += 1;
    if (r.overallStatus === 'online') dStat.online += 1;
    else if (r.overallStatus === 'warning') dStat.warning += 1;
    else dStat.down += 1;
    if (r.latencyMs !== null && r.latencyMs !== undefined) {
      dStat.latencySum += r.latencyMs;
      dStat.latencyCount += 1;
    }
    dStat.healthSum += Number(r.healthScore) || 0;
    dStat.secSum += Number(r.securityScore) || 0;
    if (new Date(r.timestamp) > new Date(dStat.lastTimestamp)) {
      dStat.lastTimestamp = r.timestamp;
      dStat.lastStatus = r.overallStatus;
    }
    perDomainMap.set(r.domain, dStat);
  }

  // Hitung Avg, Min, Max, P95 Latency
  latencies.sort((a, b) => a - b);
  const avgLatency =
    latencies.length > 0
      ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length)
      : null;
  const minLatency = latencies.length > 0 ? latencies[0] : null;
  const maxLatency = latencies.length > 0 ? latencies[latencies.length - 1] : null;
  const p95Latency =
    latencies.length > 0
      ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))]
      : null;

  // SLA Uptime: Online + Warning (tetap reachable) vs Down, plus Strict Online %
  const reachableChecks = onlineChecks + warningChecks;
  const slaUptimePct =
    totalChecks > 0 ? Number(((reachableChecks / totalChecks) * 100).toFixed(2)) : null;
  const healthyPct =
    totalChecks > 0 ? Number(((onlineChecks / totalChecks) * 100).toFixed(2)) : null;

  const avgHealthScore = totalChecks > 0 ? Math.round(healthSum / totalChecks) : 0;
  const avgSecurityScore = totalChecks > 0 ? Math.round(secSum / totalChecks) : 0;
  const avgEmailScore = totalChecks > 0 ? Math.round(emailSum / totalChecks) : 0;

  // 1. Daily SLA Series (urut kronologis)
  const dailySlaSeries = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((b) => ({
      date: b.date,
      shortDate: b.shortDate,
      online: b.online,
      warning: b.warning,
      down: b.down,
      total: b.total,
      uptimePct: b.total > 0 ? Number((((b.online + b.warning) / b.total) * 100).toFixed(1)) : 0,
      avgLatency: b.latencyCount > 0 ? Math.round(b.latencySum / b.latencyCount) : 0,
      maxLatency: b.maxLatency,
      avgHealthScore: b.total > 0 ? Math.round(b.healthSum / b.total) : 0,
    }));

  // 2. Chronological Latency Series (urut lama -> baru, downsample ringan bila > 90 titik)
  const chrono = [...filteredRecords].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
  const multiDay = dailySlaSeries.length > 1;
  const step = chrono.length > 90 ? Math.ceil(chrono.length / 90) : 1;
  const latencySeries = chrono
    .filter((_, idx) => idx % step === 0 || idx === chrono.length - 1)
    .map((r) => ({
      label: formatTimePointLabel(r.timestamp, multiDay),
      timestamp: r.timestamp,
      domain: r.domain,
      latencyMs: r.latencyMs ?? 0,
      healthScore: r.healthScore ?? 0,
      httpStatus: r.httpStatus,
      status: r.overallStatus,
    }));

  // 3. Status Distribution (Donut)
  const statusDistribution = [
    { name: 'Healthy (OK)', key: 'online', value: onlineChecks, color: '#a3e635' },
    { name: 'Warning', key: 'warning', value: warningChecks, color: '#facc15' },
    { name: 'Down / Critical', key: 'down', value: downChecks, color: '#f43f5e' },
  ].filter((x) => x.value > 0);

  // 4. Per-Domain Comparison
  const domainComparison = Array.from(perDomainMap.values())
    .map((d) => {
      const latest = reportsMap?.[d.domain];
      return {
        domain: d.domain,
        label: d.label || domains.find((x) => x.domain === d.domain)?.label || '',
        checks: d.checks,
        online: d.online,
        warning: d.warning,
        down: d.down,
        uptimePct: d.checks > 0 ? Number((((d.online + d.warning) / d.checks) * 100).toFixed(2)) : 0,
        avgLatency: d.latencyCount > 0 ? Math.round(d.latencySum / d.latencyCount) : 0,
        avgHealthScore: d.checks > 0 ? Math.round(d.healthSum / d.checks) : 0,
        avgSecurityScore: d.checks > 0 ? Math.round(d.secSum / d.checks) : 0,
        sslDays: latest?.ssl?.available ? latest.ssl.daysRemaining : null,
        domainDays: latest?.rdap?.available ? latest.rdap.daysUntilExpiry : null,
        lastStatus: d.lastStatus,
        lastTimestamp: d.lastTimestamp,
      };
    })
    .sort((a, b) => a.avgHealthScore - b.avgHealthScore);

  // 5. 6-Dimension Service Quality Radar (0-100 per dimensi)
  const latencyScore =
    avgLatency === null
      ? 0
      : avgLatency <= 200
        ? 100
        : avgLatency <= 500
          ? 85
          : avgLatency <= 1000
            ? 65
            : avgLatency <= 2000
              ? 40
              : 20;
  const sslScore =
    sslMeasuredCount > 0 ? Math.round((sslHealthyCount / sslMeasuredCount) * 100) : 0;
  const httpsReadinessScore =
    totalChecks > 0 ? Math.round((httpsCount / totalChecks) * 100) : 0;

  const serviceQualityRadar = [
    { metric: 'Uptime SLA', score: slaUptimePct !== null ? Math.round(slaUptimePct) : 0 },
    { metric: 'Speed', score: latencyScore },
    { metric: 'Security Hdr', score: avgSecurityScore },
    { metric: 'SSL Valid', score: sslScore },
    { metric: 'Email Auth', score: avgEmailScore },
    { metric: 'HTTPS Force', score: httpsReadinessScore },
  ];

  // 6. SSL & Domain Registration Expiry Timeline
  const expiryTimeline = domains
    .map((entry) => {
      const rep = reportsMap?.[entry.domain];
      if (!rep) return null;
      const sslDays = rep.ssl?.available && rep.ssl.daysRemaining !== null ? rep.ssl.daysRemaining : null;
      const domainDays =
        rep.rdap?.available && rep.rdap.daysUntilExpiry !== null ? rep.rdap.daysUntilExpiry : null;
      if (sslDays === null && domainDays === null) return null;
      return {
        domain: entry.domain,
        sslDays: sslDays ?? 0,
        domainDays: domainDays ?? 0,
        hasSsl: sslDays !== null,
        hasDomain: domainDays !== null,
      };
    })
    .filter(Boolean)
    .sort((a, b) => Math.min(a.sslDays || 9999, a.domainDays || 9999) - Math.min(b.sslDays || 9999, b.domainDays || 9999));

  return {
    slaSummary: {
      totalChecks,
      onlineChecks,
      warningChecks,
      downChecks,
      slaUptimePct,
      healthyPct,
      avgLatency,
      minLatency,
      maxLatency,
      p95Latency,
      avgHealthScore,
      avgSecurityScore,
      avgEmailScore,
      incidentCount: incidents.length,
    },
    incidents,
    dailySlaSeries,
    latencySeries,
    statusDistribution,
    domainComparison,
    serviceQualityRadar,
    expiryTimeline,
  };
}

/* ==========================================================================
 * Ekspor Laporan CSV & JSON (Snapshot Terakhir & Riwayat Rentang Tanggal)
 * ========================================================================== */

function triggerDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Mitigasi CSV Formula Injection (DDE): netralkan awalan =, +, -, @, tab, atau CR
const escapeCsv = (v) => {
  const str = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function exportMonitorReportCsv(domains, reportsMap) {
  const headers = [
    'Domain',
    'Label',
    'Group',
    'Status',
    'Health Score',
    'HTTP Status',
    'Latency (ms)',
    'HTTPS Enforced',
    'HTTP/3',
    'CDN / Server',
    'Security Grade',
    'Security Score',
    'IPv4',
    'IPv6 Ready',
    'ISP / Org',
    'Country',
    'DNS Provider',
    'Mail Provider',
    'SPF',
    'DMARC Policy',
    'DNSSEC',
    'SSL Issuer',
    'SSL Valid Until',
    'SSL Days Left',
    'Registrar',
    'Domain Expires',
    'Domain Days Left',
    'Last Checked',
  ];

  const rows = domains.map((entry) => {
    const r = reportsMap[entry.domain];
    if (!r) return [entry.domain, entry.label, entry.group, 'UNSCANNED'];
    return [
      entry.domain,
      entry.label || '',
      entry.group || 'General',
      r.overallStatus?.toUpperCase() || '',
      r.healthScore ?? '',
      r.http?.statusCode ?? '',
      r.http?.latencyMs ?? '',
      r.http?.enforcesHttps ? 'Yes' : 'No',
      r.http?.fingerprint?.http3Supported ? 'Yes' : 'No',
      r.http?.fingerprint?.cdn || r.http?.fingerprint?.server || '',
      r.http?.securityHeaders?.grade || '',
      r.http?.securityHeaders?.score ?? '',
      r.dns?.a?.map((x) => x.value).join('; ') || '',
      r.dns?.ipv6Ready ? 'Yes' : 'No',
      r.ipGeo?.org || r.ipGeo?.isp || '',
      r.ipGeo?.country || '',
      r.dns?.dnsProvider || '',
      r.dns?.mailProvider || '',
      r.dns?.emailSecurity?.spfStatus || '',
      r.dns?.emailSecurity?.dmarcPolicy || '',
      r.rdap?.dnssecSigned || r.dns?.dnssecValid ? 'Enabled' : 'Disabled',
      r.ssl?.issuer || '',
      r.ssl?.validUntil?.slice(0, 10) || '',
      r.ssl?.daysRemaining ?? '',
      r.rdap?.registrar || '',
      r.rdap?.expiresAt?.slice(0, 10) || '',
      r.rdap?.daysUntilExpiry ?? '',
      r.checkedAt || '',
    ];
  });

  const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
  triggerDownload(
    csv,
    `abyakta-domain-snapshot-${toLocalDateInputValue()}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export function exportFilteredHistoryCsv(records, { fromDate, toDate, domainFilter }) {
  const headers = [
    'Check Timestamp',
    'Domain',
    'Label',
    'Group',
    'Status',
    'Health Score',
    'HTTP Status',
    'Latency (ms)',
    'Security Grade',
    'Security Score',
    'Email Score',
    'SSL Days Left',
    'Domain Days Left',
    'CDN / Server',
    'IPv4',
    'Incident Note',
  ];

  const rows = records.map((r) => [
    r.timestamp,
    r.domain,
    r.label || '',
    r.group || 'General',
    r.overallStatus?.toUpperCase() || '',
    r.healthScore ?? '',
    r.httpStatus ?? '',
    r.latencyMs ?? '',
    r.securityGrade || '',
    r.securityScore ?? '',
    r.emailScore ?? '',
    r.sslDaysRemaining ?? '',
    r.domainDaysRemaining ?? '',
    r.cdn || '',
    r.ip || '',
    r.incidentSummary || '',
  ]);

  const tag = [domainFilter && domainFilter !== 'all' ? domainFilter : 'all', fromDate || 'start', toDate || 'now'].join('_');
  const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
  triggerDownload(csv, `abyakta-sla-report-${tag}.csv`, 'text/csv;charset=utf-8;');
}

export function exportMonitorReportJson(domains, reportsMap, historyRecords = []) {
  const payload = {
    exportedAt: new Date().toISOString(),
    totalDomains: domains.length,
    totalHistoryRecords: historyRecords.length,
    domains: domains.map((d) => ({
      ...d,
      latestReport: reportsMap[d.domain] || null,
    })),
    history: historyRecords,
  };
  triggerDownload(
    JSON.stringify(payload, null, 2),
    `abyakta-domain-monitor-${toLocalDateInputValue()}.json`,
    'application/json'
  );
}
