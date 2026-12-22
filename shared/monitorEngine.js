/**
 * Abyakta Domain Monitor — 8-Layer Edge Intelligence Engine
 * Runtime: Cloudflare Pages Functions (Web Fetch API murni, tanpa dependensi Node.js)
 *
 * Data yang dikumpulkan secara paralel per domain:
 * 1. HTTP/HTTPS Live Probe, Latency TTFB, Redirect Chain, HTTP->HTTPS Force, HTTP/3, Server/CDN, Page Title, robots.txt
 * 2. Security Headers Audit (7 header + Skor & Grade A+..F)
 * 3. Full DNS Records via DoH (A, AAAA, CNAME, NS, MX, TXT, CAA, SOA, _dmarc, DNSSEC)
 * 4. Email Security Audit (SPF, DMARC Policy, Deteksi Mail & DNS Provider)
 * 5. SSL/TLS Certificate Transparency Intelligence (Issuer, Valid From/Until, Sisa Hari, SANs, SHA-256)
 * 6. Domain Registration / RDAP (PANDI .id & Global ICANN: Registrar, Tanggal Daftar/Expired, Sisa Hari, Transfer Lock)
 * 7. IP Geolocation, ASN & Hosting Provider (ipwho.is)
 * 8. Holistic Health Score (0-100) & Daftar Temuan/Peringatan Otomatis
 */

const TWO_LEVEL_TLDS = new Set([
  'co.id', 'ac.id', 'or.id', 'go.id', 'sch.id', 'web.id', 'my.id', 'biz.id', 'net.id', 'ponpes.id', 'desa.id', 'mil.id',
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
  'com.sg', 'edu.sg', 'gov.sg', 'org.sg',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'com.my', 'net.my', 'org.my', 'edu.my', 'gov.my',
  'com.br', 'com.cn', 'com.hk', 'com.tw', 'co.kr', 'co.nz', 'co.in', 'co.za',
]);

const BLOCKED_SUFFIXES = ['.local', '.internal', '.localhost', '.lan', '.arpa', '.localdomain'];

const SECURITY_HEADER_SPECS = [
  {
    key: 'strict-transport-security',
    label: 'HSTS (Strict-Transport-Security)',
    weight: 20,
    advice: 'Aktifkan HSTS agar browser selalu memaksa koneksi HTTPS.',
  },
  {
    key: 'content-security-policy',
    label: 'CSP (Content-Security-Policy)',
    weight: 20,
    advice: 'Tambahkan CSP untuk memitigasi serangan XSS & injeksi skrip.',
  },
  {
    key: 'x-frame-options',
    label: 'X-Frame-Options',
    weight: 15,
    advice: 'Pasang X-Frame-Options: DENY/SAMEORIGIN untuk mencegah clickjacking.',
  },
  {
    key: 'x-content-type-options',
    label: 'X-Content-Type-Options',
    weight: 15,
    advice: 'Setel X-Content-Type-Options: nosniff agar mencegah MIME sniffing.',
  },
  {
    key: 'referrer-policy',
    label: 'Referrer-Policy',
    weight: 12,
    advice: 'Gunakan Referrer-Policy (mis. strict-origin-when-cross-origin).',
  },
  {
    key: 'permissions-policy',
    label: 'Permissions-Policy',
    weight: 10,
    advice: 'Batasi akses fitur browser sensitif (kamera/mikrofon/lokasi) lewat Permissions-Policy.',
  },
  {
    key: 'cross-origin-opener-policy',
    label: 'COOP (Cross-Origin-Opener-Policy)',
    weight: 8,
    advice: 'Pertimbangkan COOP: same-origin untuk isolasi konteks jendela browser.',
  },
];

/* ==========================================================================
 * Validasi Hostname & Ekstraksi Root Domain (Anti-SSRF)
 * ========================================================================== */

export function normalizeHostname(rawInput) {
  if (typeof rawInput !== 'string') return null;
  let s = rawInput.trim().toLowerCase();
  if (!s) return null;

  // Hapus protokol jika pengguna menempel URL penuh
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  // Hapus userinfo jika ada
  s = s.replace(/^[^/@]+@/, '');
  // Ambil hanya host sebelum /, ?, #, atau :port
  s = s.split(/[/?#]/)[0].split(':')[0].replace(/\.+$/, '');

  if (!s || s.length > 253) return null;
  if (s === 'localhost' || BLOCKED_SUFFIXES.some((suf) => s.endsWith(suf))) return null;
  // Tolak IPv4 / IPv6 mentah untuk mencegah SSRF ke jaringan internal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s) || s.includes(':')) return null;

  // Validasi format hostname FQDN standar
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s)) {
    return null;
  }

  return s;
}

export function extractRootDomain(hostname) {
  const parts = hostname.split('.');
  if (parts.length <= 2) return hostname;
  const lastTwo = parts.slice(-2).join('.');
  if (TWO_LEVEL_TLDS.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

function isPrivateIp(ip) {
  if (!ip || typeof ip !== 'string') return true;
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;

  // IPv6 loopback, ULA (fc00::/7), link-local (fe80::/10), multicast (ff00::/8), IPv4-mapped
  if (clean.includes(':')) {
    if (
      clean === '::' ||
      clean === '::1' ||
      clean.startsWith('fc') ||
      clean.startsWith('fd') ||
      clean.startsWith('fe8') ||
      clean.startsWith('fe9') ||
      clean.startsWith('fea') ||
      clean.startsWith('feb') ||
      clean.startsWith('ff')
    ) {
      return true;
    }
    const mapped = clean.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return false;
  }

  const parts = clean.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // Cloud metadata / link-local
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a >= 224) return true; // Multicast & Reserved
  return false;
}

/**
 * Validasi target URL redirect agar tidak bisa melakukan SSRF ke jaringan privat,
 * metadata cloud (169.254.169.254), port non-standar, atau skema selain http/https.
 */
function assertSafePublicRedirectUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL redirect tidak valid.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Protokol redirect tidak diizinkan (${parsed.protocol}).`);
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error(`Port redirect non-standar (${parsed.port}) diblokir demi keamanan.`);
  }
  const safeHost = normalizeHostname(parsed.hostname);
  if (!safeHost) {
    throw new Error('Target redirect menuju host internal/privat diblokir.');
  }
  return parsed.toString();
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 5500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function daysBetweenNow(isoDate) {
  if (!isoDate) return null;
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return null;
  return Math.floor((ts - Date.now()) / 86_400_000);
}

/* ==========================================================================
 * Layer 1: HTTP/HTTPS Live Probe, Redirect Chain, Server/CDN & Security Headers
 * ========================================================================== */

function detectCdnAndStack(headers) {
  const server = headers.get('server') || '';
  const lowerServer = server.toLowerCase();
  const poweredBy = headers.get('x-powered-by') || '';
  const cfRay = headers.get('cf-ray') || '';
  const via = headers.get('via') || '';

  let cdn = null;
  if (cfRay || lowerServer.includes('cloudflare')) cdn = 'Cloudflare';
  else if (headers.get('x-vercel-id') || lowerServer.includes('vercel')) cdn = 'Vercel Edge';
  else if (headers.get('x-nf-request-id') || lowerServer.includes('netlify')) cdn = 'Netlify';
  else if (headers.get('x-amz-cf-id') || via.toLowerCase().includes('cloudfront')) cdn = 'AWS CloudFront';
  else if (headers.get('x-served-by')?.includes('cache-') || lowerServer.includes('fastly')) cdn = 'Fastly';
  else if (lowerServer.includes('github.com')) cdn = 'GitHub Pages';
  else if (headers.get('fly-request-id')) cdn = 'Fly.io';
  else if (lowerServer.includes('akamai')) cdn = 'Akamai';
  else if (lowerServer.includes('gws') || lowerServer.includes('esf')) cdn = 'Google Front End';

  return {
    server: server || null,
    poweredBy: poweredBy || null,
    cdn,
    cfRay: cfRay || null,
    http3Supported: (headers.get('alt-svc') || '').toLowerCase().includes('h3'),
    contentType: headers.get('content-type') || null,
    cacheControl: headers.get('cache-control') || null,
    xCache: headers.get('cf-cache-status') || headers.get('x-cache') || null,
  };
}

function evaluateSecurityHeaders(headers) {
  let score = 0;
  const details = SECURITY_HEADER_SPECS.map((spec) => {
    const val = headers.get(spec.key);
    const present = Boolean(val && val.trim().length > 0);
    if (present) score += spec.weight;
    return {
      key: spec.key,
      label: spec.label,
      present,
      value: present ? val.slice(0, 220) : null,
      weight: spec.weight,
      advice: spec.advice,
    };
  });

  let grade = 'F';
  if (score >= 92) grade = 'A+';
  else if (score >= 80) grade = 'A';
  else if (score >= 65) grade = 'B';
  else if (score >= 45) grade = 'C';
  else if (score >= 25) grade = 'D';

  return { score, grade, details };
}

async function extractHtmlMeta(response) {
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('text/html')) {
    try {
      await response.body?.cancel();
    } catch {
      // ignore
    }
    return { title: null, description: null };
  }

  let htmlChunk = '';
  try {
    const reader = response.body?.getReader();
    if (!reader) return { title: null, description: null };
    const decoder = new TextDecoder('utf-8', { fatal: false });
    let bytesRead = 0;
    const maxBytes = 18 * 1024;

    while (bytesRead < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      htmlChunk += decoder.decode(value, { stream: true });
      if (htmlChunk.toLowerCase().includes('</head>')) break;
    }
    await reader.cancel().catch(() => {});
  } catch {
    // ignore partial stream errors
  }

  const titleMatch = htmlChunk.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? titleMatch[1].replace(/\s+/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim().slice(0, 140)
    : null;

  const descMatch =
    htmlChunk.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    htmlChunk.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
  const description = descMatch ? descMatch[1].replace(/\s+/g, ' ').trim().slice(0, 200) : null;

  return { title, description };
}

async function probeHttp(hostname) {
  const maxHops = 5;
  const redirectChain = [];
  let currentUrl = `https://${hostname}/`;
  let protocol = 'https';
  let finalRes = null;
  let firstHopMs = null;
  let errorMsg = null;
  const totalStart = Date.now();

  const walkUrl = async (startUrl) => {
    let url = startUrl;
    const hops = [];
    let res = null;
    for (let i = 0; i < maxHops; i += 1) {
      const hopStart = Date.now();
      res = await fetchWithTimeout(
        url,
        {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': 'Abyakta-Domain-Monitor/1.0 (+https://file.abyakta-h.id/monitoring)',
            Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
          },
        },
        6000
      );
      const hopMs = Date.now() - hopStart;
      if (firstHopMs === null) firstHopMs = hopMs;

      const location = res.headers.get('location');
      hops.push({
        url,
        status: res.status,
        location: location || null,
        ms: hopMs,
      });

      if (res.status >= 300 && res.status < 400 && location) {
        try {
          await res.body?.cancel();
        } catch {
          // ignore
        }
        const resolvedNext = new URL(location, url).toString();
        url = assertSafePublicRedirectUrl(resolvedNext);
        continue;
      }
      break;
    }
    return { res, hops, finalUrl: url };
  };

  try {
    const out = await walkUrl(currentUrl);
    finalRes = out.res;
    redirectChain.push(...out.hops);
    currentUrl = out.finalUrl;
  } catch (httpsErr) {
    // Fallback ke HTTP jika HTTPS gagal total
    try {
      protocol = 'http';
      firstHopMs = null;
      const out = await walkUrl(`http://${hostname}/`);
      finalRes = out.res;
      redirectChain.push(...out.hops);
      currentUrl = out.finalUrl;
    } catch (httpErr) {
      errorMsg = httpsErr?.name === 'AbortError'
        ? 'Timeout saat menghubungi server (> 6 detik)'
        : httpErr?.message || httpsErr?.message || 'Host tidak dapat dijangkau';
    }
  }

  // Cek HTTP -> HTTPS redirect & ketersediaan robots.txt secara paralel
  const [httpCheckRes, robotsCheckRes] = await Promise.allSettled([
    fetchWithTimeout(
      `http://${hostname}/`,
      {
        method: 'HEAD',
        redirect: 'manual',
        headers: { 'User-Agent': 'Abyakta-Domain-Monitor/1.0' },
      },
      4000
    ),
    finalRes
      ? fetchWithTimeout(
          `${protocol}://${hostname}/robots.txt`,
          {
            method: 'HEAD',
            redirect: 'manual',
            headers: { 'User-Agent': 'Abyakta-Domain-Monitor/1.0' },
          },
          3500
        )
      : Promise.reject(new Error('skip')),
  ]);

  let enforcesHttps = false;
  let httpRedirectStatus = null;
  let httpRedirectTarget = null;
  if (httpCheckRes.status === 'fulfilled') {
    const r = httpCheckRes.value;
    httpRedirectStatus = r.status;
    httpRedirectTarget = r.headers.get('location') || null;
    if (r.status >= 300 && r.status < 400 && httpRedirectTarget?.toLowerCase().startsWith('https://')) {
      enforcesHttps = true;
    }
    try {
      await r.body?.cancel();
    } catch {
      // ignore
    }
  }

  let robotsTxt = false;
  if (robotsCheckRes.status === 'fulfilled') {
    robotsTxt = robotsCheckRes.value.status === 200;
    try {
      await robotsCheckRes.value.body?.cancel();
    } catch {
      // ignore
    }
  }

  if (!finalRes) {
    return {
      reachable: false,
      protocol: 'none',
      httpsAvailable: false,
      enforcesHttps,
      httpRedirectStatus,
      httpRedirectTarget,
      statusCode: null,
      statusText: null,
      latencyMs: null,
      totalMs: Date.now() - totalStart,
      finalUrl: null,
      redirectCount: 0,
      redirectChain: [],
      robotsTxt: false,
      pageTitle: null,
      metaDescription: null,
      fingerprint: {
        server: null,
        poweredBy: null,
        cdn: null,
        cfRay: null,
        http3Supported: false,
        contentType: null,
        cacheControl: null,
        xCache: null,
      },
      securityHeaders: { score: 0, grade: 'F', details: [] },
      error: errorMsg,
    };
  }

  const fingerprint = detectCdnAndStack(finalRes.headers);
  const securityHeaders = evaluateSecurityHeaders(finalRes.headers);
  const { title, description } = await extractHtmlMeta(finalRes);

  return {
    reachable: true,
    protocol: currentUrl.startsWith('https://') ? 'https' : 'http',
    httpsAvailable: protocol === 'https' || currentUrl.startsWith('https://'),
    enforcesHttps,
    httpRedirectStatus,
    httpRedirectTarget,
    statusCode: finalRes.status,
    statusText: finalRes.statusText || null,
    latencyMs: firstHopMs,
    totalMs: Date.now() - totalStart,
    finalUrl: currentUrl,
    redirectCount: Math.max(0, redirectChain.length - 1),
    redirectChain,
    robotsTxt,
    pageTitle: title,
    metaDescription: description,
    fingerprint,
    securityHeaders,
    error: null,
  };
}

/* ==========================================================================
 * Layer 2: DNS Records via DoH + Deteksi Provider & Keamanan Email (SPF/DMARC)
 * ========================================================================== */

async function dohQuery(name, type) {
  const endpoints = [
    {
      url: `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`,
      headers: { Accept: 'application/dns-json' },
    },
    {
      url: `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`,
      headers: { Accept: 'application/json' },
    },
  ];

  for (const ep of endpoints) {
    try {
      const res = await fetchWithTimeout(ep.url, { headers: ep.headers }, 4000);
      if (!res.ok) continue;
      return await res.json();
    } catch {
      // Lanjut ke resolver fallback
    }
  }
  return null;
}

function cleanTxtValue(raw) {
  return String(raw || '')
    .replace(/^"|"$/g, '')
    .replace(/"\s+"/g, '')
    .trim();
}

function detectDnsProvider(nsList) {
  const joined = nsList.map((n) => n.value.toLowerCase()).join(' ');
  if (!joined) return null;
  if (joined.includes('cloudflare.com')) return 'Cloudflare DNS';
  if (joined.includes('awsdns')) return 'Amazon Route 53';
  if (joined.includes('googledomains') || joined.includes('ns-cloud-')) return 'Google Cloud DNS';
  if (joined.includes('digitalocean.com')) return 'DigitalOcean DNS';
  if (joined.includes('dns-parking.com') || joined.includes('hostinger')) return 'Hostinger / Niagahoster';
  if (joined.includes('rumahweb')) return 'Rumahweb DNS';
  if (joined.includes('domainesia')) return 'DomaiNesia DNS';
  if (joined.includes('registrar-servers.com')) return 'Namecheap DNS';
  if (joined.includes('domaincontrol.com')) return 'GoDaddy DNS';
  if (joined.includes('vercel-dns.com')) return 'Vercel DNS';
  if (joined.includes('netlify.com')) return 'Netlify DNS';
  if (joined.includes('azure-dns')) return 'Azure DNS';
  return 'Custom / Registry DNS';
}

function detectMailProvider(mxList) {
  const joined = mxList.map((m) => m.exchange.toLowerCase()).join(' ');
  if (!joined) return null;
  if (joined.includes('google.com') || joined.includes('googlemail.com') || joined.includes('smtp.google')) {
    return 'Google Workspace';
  }
  if (joined.includes('outlook.com') || joined.includes('protection.outlook.com')) {
    return 'Microsoft 365';
  }
  if (joined.includes('mx.cloudflare.net')) return 'Cloudflare Email Routing';
  if (joined.includes('zoho.')) return 'Zoho Mail';
  if (joined.includes('protonmail.ch')) return 'Proton Mail';
  if (joined.includes('mailgun.org')) return 'Mailgun';
  if (joined.includes('improvmx.com')) return 'ImprovMX';
  if (joined.includes('titan.email')) return 'Titan Email';
  if (joined.includes('yandex.')) return 'Yandex Mail';
  return 'Custom / Self-Hosted Mail';
}

async function queryDnsBundle(hostname, rootDomain) {
  const isSub = hostname !== rootDomain;
  const queries = [
    dohQuery(hostname, 'A'),
    dohQuery(hostname, 'AAAA'),
    dohQuery(hostname, 'CNAME'),
    dohQuery(rootDomain, 'NS'),
    dohQuery(rootDomain, 'MX'),
    dohQuery(rootDomain, 'TXT'),
    dohQuery(hostname, 'CAA'),
    dohQuery(rootDomain, 'SOA'),
    dohQuery(`_dmarc.${rootDomain}`, 'TXT'),
  ];

  if (isSub) {
    queries.push(dohQuery(hostname, 'TXT'));
  }

  const results = await Promise.all(queries);
  const [aRes, aaaaRes, cnameRes, nsRes, mxRes, rootTxtRes, caaRes, soaRes, dmarcRes, subTxtRes] = results;

  const extractByType = (res, typeNum) =>
    (res?.Answer || [])
      .filter((r) => r.type === typeNum)
      .map((r) => ({
        value: String(r.data || '').replace(/\.$/, ''),
        ttl: r.TTL ?? null,
      }));

  const a = extractByType(aRes, 1);
  const aaaa = extractByType(aaaaRes, 28);
  const cname = extractByType(cnameRes, 5);
  const ns = extractByType(nsRes, 2);
  const mx = (mxRes?.Answer || [])
    .filter((r) => r.type === 15)
    .map((r) => {
      const parts = String(r.data || '').trim().split(/\s+/);
      return {
        priority: Number(parts[0]) || 0,
        exchange: (parts[1] || parts[0] || '').replace(/\.$/, ''),
        ttl: r.TTL ?? null,
      };
    })
    .sort((x, y) => x.priority - y.priority);

  const rootTxt = (rootTxtRes?.Answer || [])
    .filter((r) => r.type === 16)
    .map((r) => cleanTxtValue(r.data));

  const subTxt = (subTxtRes?.Answer || [])
    .filter((r) => r.type === 16)
    .map((r) => cleanTxtValue(r.data));

  const txt = Array.from(new Set([...rootTxt, ...subTxt]));
  const caa = extractByType(caaRes, 257);

  let soa = null;
  const soaRaw = (soaRes?.Answer || []).find((r) => r.type === 6);
  if (soaRaw?.data) {
    const parts = String(soaRaw.data).trim().split(/\s+/);
    soa = {
      primaryNs: (parts[0] || '').replace(/\.$/, ''),
      adminEmail: (parts[1] || '').replace(/\.$/, '').replace('.', '@'),
      serial: parts[2] || null,
      ttl: soaRaw.TTL ?? null,
    };
  }

  // Analisis Keamanan Email (SPF + DMARC)
  const spfRecord = rootTxt.find((t) => t.toLowerCase().startsWith('v=spf1')) || null;
  let spfStatus = 'missing';
  if (spfRecord) {
    if (spfRecord.includes('-all')) spfStatus = 'strict (-all)';
    else if (spfRecord.includes('~all')) spfStatus = 'softfail (~all)';
    else spfStatus = 'permissive';
  }

  const dmarcRawList = (dmarcRes?.Answer || [])
    .filter((r) => r.type === 16)
    .map((r) => cleanTxtValue(r.data));
  const dmarcRecord = dmarcRawList.find((t) => t.toLowerCase().startsWith('v=dmarc1')) || null;
  let dmarcPolicy = 'missing';
  if (dmarcRecord) {
    const mPol = dmarcRecord.match(/(?:^|;\s*)p=([a-z]+)/i);
    dmarcPolicy = mPol ? mPol[1].toLowerCase() : 'configured';
  }

  let emailScore = 0;
  if (spfRecord) emailScore += spfStatus === 'strict (-all)' ? 50 : 35;
  if (dmarcRecord) {
    if (dmarcPolicy === 'reject') emailScore += 50;
    else if (dmarcPolicy === 'quarantine') emailScore += 40;
    else emailScore += 25;
  }

  const dnssecValid = Boolean(aRes?.AD || nsRes?.AD || soaRes?.AD);
  const rcode = aRes?.Status ?? aaaaRes?.Status ?? null;

  return {
    rcode,
    dnssecValid,
    ipv6Ready: aaaa.length > 0,
    dnsProvider: detectDnsProvider(ns),
    mailProvider: detectMailProvider(mx),
    a,
    aaaa,
    cname,
    ns,
    mx,
    txt,
    caa,
    soa,
    emailSecurity: {
      spfRecord,
      spfStatus,
      dmarcRecord,
      dmarcPolicy,
      score: emailScore,
    },
  };
}

/* ==========================================================================
 * Layer 3: SSL / TLS Certificate Transparency Intelligence (CertSpotter)
 * ========================================================================== */

function certMatchesHost(dnsNames, hostname) {
  if (!Array.isArray(dnsNames)) return false;
  const host = hostname.toLowerCase();
  const hostParts = host.split('.');

  for (const rawName of dnsNames) {
    const name = String(rawName || '').toLowerCase();
    if (name === host) return true;
    if (name.startsWith('*.')) {
      const wildcardBase = name.slice(2);
      const baseParts = wildcardBase.split('.');
      // Wildcard *.example.com cocok dengan sub.example.com (1 level di bawah)
      if (hostParts.length === baseParts.length + 1 && host.endsWith(`.${wildcardBase}`)) {
        return true;
      }
    }
  }
  return false;
}

async function querySslCert(hostname, rootDomain) {
  try {
    const url = `https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(
      rootDomain
    )}&include_subdomains=true&expand=dns_names&expand=issuer`;
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Abyakta-Domain-Monitor/1.0',
        },
      },
      5500
    );

    if (!res.ok) {
      return { available: false, status: 'unknown', error: `CT Log HTTP ${res.status}` };
    }

    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) {
      return { available: false, status: 'unknown', error: 'Belum ada sertifikat di CT Log' };
    }

    const matching = list.filter((c) => !c.revoked && certMatchesHost(c.dns_names, hostname));
    const pool = matching.length > 0 ? matching : list.filter((c) => !c.revoked);

    // Pilih sertifikat yang paling baru (not_after paling jauh di masa depan)
    pool.sort((a, b) => new Date(b.not_after).getTime() - new Date(a.not_after).getTime());
    const best = pool[0] || list[list.length - 1];

    const daysRemaining = daysBetweenNow(best.not_after);
    let status = 'valid';
    if (best.revoked) status = 'revoked';
    else if (daysRemaining !== null && daysRemaining < 0) status = 'expired';
    else if (daysRemaining !== null && daysRemaining <= 14) status = 'expiring_soon';

    const dnsNames = Array.isArray(best.dns_names) ? best.dns_names : [];

    return {
      available: true,
      exactHostMatched: matching.length > 0,
      status,
      issuer: best.issuer?.friendly_name || best.issuer?.name || 'Unknown CA',
      issuerFull: best.issuer?.name || null,
      validFrom: best.not_before || null,
      validUntil: best.not_after || null,
      daysRemaining,
      isWildcard: dnsNames.some((n) => String(n).startsWith('*.')),
      dnsNames: dnsNames.slice(0, 14),
      sha256: best.cert_sha256 || null,
      revoked: Boolean(best.revoked),
      ctRecordsFound: list.length,
    };
  } catch (err) {
    return {
      available: false,
      status: 'unknown',
      error: err?.name === 'AbortError' ? 'Timeout CT Log' : 'Gagal memeriksa CT Log',
    };
  }
}

/* ==========================================================================
 * Layer 4: Domain Registration / WHOIS via RDAP (PANDI .id & Global ICANN)
 * ========================================================================== */

function extractRegistrarFromRdap(rdapJson) {
  const entities = Array.isArray(rdapJson?.entities) ? rdapJson.entities : [];
  for (const ent of entities) {
    const roles = Array.isArray(ent.roles) ? ent.roles.map((r) => String(r).toLowerCase()) : [];
    if (roles.includes('registrar')) {
      const vcard = Array.isArray(ent.vcardArray?.[1]) ? ent.vcardArray[1] : [];
      const fnEntry = vcard.find((row) => Array.isArray(row) && row[0] === 'fn');
      if (fnEntry && fnEntry[3]) return String(fnEntry[3]).trim();
      if (ent.handle) return String(ent.handle);
    }
  }
  return null;
}

async function queryRdap(rootDomain) {
  const endpoints = rootDomain.endsWith('.id')
    ? [
        `https://rdap.pandi.id/rdap/domain/${encodeURIComponent(rootDomain)}`,
        `https://rdap.org/domain/${encodeURIComponent(rootDomain)}`,
      ]
    : [`https://rdap.org/domain/${encodeURIComponent(rootDomain)}`];

  for (const url of endpoints) {
    try {
      const res = await fetchWithTimeout(
        url,
        {
          redirect: 'follow',
          headers: {
            Accept: 'application/rdap+json, application/json',
            'User-Agent': 'Abyakta-Domain-Monitor/1.0',
          },
        },
        5500
      );
      if (!res.ok) continue;
      const data = await res.json();

      const events = Array.isArray(data.events) ? data.events : [];
      const findEvent = (keywords) => {
        const hit = events.find((e) => {
          const action = String(e.eventAction || '').toLowerCase();
          return keywords.some((k) => action.includes(k));
        });
        return hit?.eventDate || null;
      };

      const registeredAt = findEvent(['registration', 'created']);
      const expiresAt = findEvent(['expiration']);
      const lastChangedAt = findEvent(['last changed', 'last update']);
      const statuses = Array.isArray(data.status) ? data.status.map(String) : [];
      const transferLocked = statuses.some((st) =>
        st.toLowerCase().replace(/\s+/g, '').includes('transferprohibited')
      );

      return {
        available: true,
        domain: (data.ldhName || rootDomain).toLowerCase(),
        handle: data.handle || null,
        registrar: extractRegistrarFromRdap(data),
        registeredAt,
        expiresAt,
        daysUntilExpiry: daysBetweenNow(expiresAt),
        lastChangedAt,
        status: statuses,
        transferLocked,
        dnssecSigned: Boolean(data.secureDNS?.delegationSigned),
        nameservers: Array.isArray(data.nameservers)
          ? data.nameservers.map((n) => String(n.ldhName || '').toLowerCase()).filter(Boolean)
          : [],
      };
    } catch {
      // Coba endpoint fallback berikutnya
    }
  }

  return {
    available: false,
    domain: rootDomain,
    registrar: null,
    registeredAt: null,
    expiresAt: null,
    daysUntilExpiry: null,
    lastChangedAt: null,
    status: [],
    transferLocked: false,
    dnssecSigned: false,
    nameservers: [],
  };
}

/* ==========================================================================
 * Layer 5: IP Geolocation, ASN & Hosting Provider (ipwho.is)
 * ========================================================================== */

async function queryIpGeo(ip) {
  if (!ip || isPrivateIp(ip)) return null;
  try {
    const res = await fetchWithTimeout(
      `https://ipwho.is/${encodeURIComponent(ip)}`,
      { headers: { Accept: 'application/json' } },
      4500
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || data.success === false) return null;
    return {
      ip: data.ip || ip,
      country: data.country || null,
      countryCode: data.country_code || null,
      region: data.region || null,
      city: data.city || null,
      asn: data.connection?.asn ? `AS${data.connection.asn}` : null,
      org: data.connection?.org || data.connection?.isp || null,
      isp: data.connection?.isp || null,
      timezone: data.timezone?.id || null,
    };
  } catch {
    return null;
  }
}

/* ==========================================================================
 * Layer 6: Penilaian Kesehatan Menyeluruh (Health Score 0-100 & Alerts)
 * ========================================================================== */

function computeHealthAndAlerts({ http, dns, ssl, rdap }) {
  const alerts = [];
  let score = 100;
  let overallStatus = 'online';

  // 1. Ketersediaan HTTP/HTTPS
  if (!http.reachable) {
    overallStatus = 'down';
    score -= 55;
    alerts.push({
      severity: 'critical',
      category: 'Uptime',
      message: http.error || 'Domain tidak merespons permintaan HTTP/HTTPS.',
    });
  } else if (http.statusCode >= 500) {
    overallStatus = 'down';
    score -= 45;
    alerts.push({
      severity: 'critical',
      category: 'HTTP',
      message: `Server mengembalikan error HTTP ${http.statusCode}.`,
    });
  } else if (http.statusCode >= 400) {
    if (overallStatus === 'online') overallStatus = 'warning';
    score -= 15;
    alerts.push({
      severity: 'warning',
      category: 'HTTP',
      message: `Halaman root merespons HTTP ${http.statusCode} (pastikan apakah ini memang halaman terproteksi/API).`,
    });
  }

  // 2. HTTPS & Redirect
  if (http.reachable && !http.httpsAvailable) {
    if (overallStatus === 'online') overallStatus = 'warning';
    score -= 20;
    alerts.push({
      severity: 'critical',
      category: 'SSL',
      message: 'Situs hanya dapat diakses melalui HTTP tanpa enkripsi HTTPS.',
    });
  } else if (http.reachable && !http.enforcesHttps) {
    score -= 5;
    alerts.push({
      severity: 'info',
      category: 'HTTPS',
      message: 'Permintaan HTTP (port 80) tidak terdeteksi melakukan redirect otomatis ke HTTPS.',
    });
  }

  // 3. Masa Berlaku SSL
  if (ssl.available) {
    if (ssl.status === 'expired' || ssl.status === 'revoked') {
      overallStatus = 'down';
      score -= 30;
      alerts.push({
        severity: 'critical',
        category: 'SSL',
        message: `Sertifikat SSL berstatus ${ssl.status.toUpperCase()}!`,
      });
    } else if (ssl.daysRemaining !== null && ssl.daysRemaining <= 14) {
      if (overallStatus === 'online') overallStatus = 'warning';
      score -= 15;
      alerts.push({
        severity: 'warning',
        category: 'SSL',
        message: `Sertifikat SSL akan kedaluwarsa dalam ${ssl.daysRemaining} hari.`,
      });
    }
  }

  // 4. Masa Berlaku Domain (RDAP)
  if (rdap.available && rdap.daysUntilExpiry !== null) {
    if (rdap.daysUntilExpiry < 0) {
      overallStatus = 'down';
      score -= 35;
      alerts.push({
        severity: 'critical',
        category: 'Domain',
        message: 'Registrasi domain sudah kedaluwarsa menurut data RDAP!',
      });
    } else if (rdap.daysUntilExpiry <= 30) {
      if (overallStatus === 'online') overallStatus = 'warning';
      score -= 15;
      alerts.push({
        severity: 'warning',
        category: 'Domain',
        message: `Registrasi domain akan berakhir dalam ${rdap.daysUntilExpiry} hari (${rdap.expiresAt?.slice(0, 10)}).`,
      });
    }
  }

  // 5. Security Headers
  if (http.reachable && http.securityHeaders.score < 50) {
    score -= 10;
    alerts.push({
      severity: 'warning',
      category: 'Security',
      message: `Skor Security Headers rendah (${http.securityHeaders.grade} • ${http.securityHeaders.score}/100). Pertimbangkan menambah HSTS/CSP/X-Frame-Options.`,
    });
  }

  // 6. DNS & Email Hygiene
  if (dns.a.length === 0 && dns.aaaa.length === 0 && dns.cname.length === 0) {
    overallStatus = 'down';
    score -= 30;
    alerts.push({
      severity: 'critical',
      category: 'DNS',
      message: 'Tidak ditemukan record A, AAAA, maupun CNAME untuk hostname ini.',
    });
  }

  if (!dns.emailSecurity.spfRecord && !dns.emailSecurity.dmarcRecord) {
    score -= 5;
    alerts.push({
      severity: 'info',
      category: 'Email',
      message: 'Record SPF & DMARC belum terpasang pada domain induk (disarankan untuk mencegah email spoofing).',
    });
  }

  if (!rdap.dnssecSigned && !dns.dnssecValid) {
    score -= 3;
    alerts.push({
      severity: 'info',
      category: 'DNSSEC',
      message: 'DNSSEC belum diaktifkan pada domain induk.',
    });
  }

  return {
    overallStatus,
    healthScore: Math.max(0, Math.min(100, Math.round(score))),
    alerts,
  };
}

/* ==========================================================================
 * Entrypoint Inspeksi Lengkap 1 Domain
 * ========================================================================== */

export async function inspectDomainFull(rawDomain) {
  const hostname = normalizeHostname(rawDomain);
  if (!hostname) {
    throw new Error('Format nama domain tidak valid atau tidak diizinkan (gunakan FQDN publik, mis. file.abyakta-h.id).');
  }

  const rootDomain = extractRootDomain(hostname);
  const checkedAt = new Date().toISOString();

  // Layer 1 (DNS dulu untuk mencegah DNS Rebinding / SSRF ke IP privat)
  const dns = await queryDnsBundle(hostname, rootDomain);
  const allResolvedIps = [...dns.a.map((x) => x.value), ...dns.aaaa.map((x) => x.value)];
  if (allResolvedIps.length > 0 && allResolvedIps.some((ip) => isPrivateIp(ip))) {
    throw new Error('Domain mengarah ke alamat IP privat/internal dan diblokir demi keamanan (anti-SSRF).');
  }

  // Jalankan Layer HTTP, SSL, RDAP secara paralel penuh (~1-3 detik total)
  const [http, ssl, rdap] = await Promise.all([
    probeHttp(hostname),
    querySslCert(hostname, rootDomain),
    queryRdap(rootDomain),
  ]);

  // Layer 5: Lookup IP Geolocation & ASN untuk IPv4 pertama yang ditemukan
  const primaryIp = dns.a[0]?.value || null;
  const ipGeo = await queryIpGeo(primaryIp);

  // Layer 6: Evaluasi skor kesehatan menyeluruh & daftar temuan
  const { overallStatus, healthScore, alerts } = computeHealthAndAlerts({
    http,
    dns,
    ssl,
    rdap,
  });

  return {
    hostname,
    rootDomain,
    isSubdomain: hostname !== rootDomain,
    checkedAt,
    overallStatus,
    healthScore,
    alerts,
    http,
    dns,
    ssl,
    rdap,
    ipGeo,
  };
}
