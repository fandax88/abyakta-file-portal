/**
 * Abyakta Lab Repository — Serverless Backend API
 * Runtime: Cloudflare Pages Functions (Edge Workers Runtime)
 * Route: /api/[[route]]
 *
 * Fitur Utama:
 * - Autentikasi Service Account Google OAuth2 (JWT RS256) menggunakan Web Crypto API murni (`crypto.subtle`)
 * - Caching Access Token di memori isolate hingga mendekati kedaluwarsa
 * - Stateless HMAC-SHA256 Admin Session Token untuk Editor Mode (aman di seluruh edge isolate)
 * - Resumable Upload Session Initiator (meneruskan header `Origin` agar browser dapat upload file besar langsung ke Google Drive tanpa kena batas ukuran body Cloudflare Workers)
 *
 * Environment Variables (Cloudflare Pages Secrets):
 * - GOOGLE_CLIENT_EMAIL
 * - GOOGLE_PRIVATE_KEY
 * - GOOGLE_ROOT_FOLDER_ID
 * - ADMIN_PIN
 */

import { inspectDomainFull, normalizeHostname } from '../../shared/monitorEngine.js';

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_DRIVE_API = 'https://www.googleapis.com/drive/v3';
const GOOGLE_DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';
const MONITOR_CONFIG_FILENAME = '_abyakta_domains_config.json';
const MONITOR_HISTORY_FILENAME = '_abyakta_monitor_history.json';
const MONITOR_INFRA_FILENAME = '_abyakta_infra_telemetry.json';
const HIDDEN_SYSTEM_FILENAMES = new Set([
  MONITOR_CONFIG_FILENAME,
  MONITOR_HISTORY_FILENAME,
  MONITOR_INFRA_FILENAME,
]);
const MAX_CLOUD_HISTORY_RECORDS = 2500;
const MAX_CLOUD_DOMAIN_ROLLUP_DAYS = 730; // 2 years of daily domain rollups
const MAX_CLOUD_DOMAIN_INCIDENTS = 500;
const MAX_CLOUD_INFRA_HISTORY = 2500;
const MAX_CLOUD_INFRA_ROLLUP_DAYS = 730; // 2 years of daily infra/CCTV rollups
const MAX_CLOUD_INFRA_INCIDENTS = 600;
const ROLLUP_TZ_OFFSET_MS = 7 * 60 * 60 * 1000; // Asia/Jakarta (UTC+7) daily bucket alignment
const AGENT_STALE_THRESHOLD_MINUTES = 15;
const MAX_JSON_BODY_BYTES = 512 * 1024; // 512 KB batas aman payload JSON
const MAX_PUSH_BODY_BYTES = 256 * 1024; // 256 KB batas aman push webhook

// In-isolate sliding window rate limiter & cache ancestor folder (anti-IDOR + anti-bruteforce)
const rateLimitBuckets = new Map();
const verifiedRootDescendantCache = new Map(); // itemId -> expiresAtMs
const ROOT_CACHE_TTL_MS = 5 * 60 * 1000;

function getClientIpKey(request) {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'local'
  );
}

function enforceRateLimit(request, bucketName, maxHits, windowMs) {
  const now = Date.now();
  const key = `${bucketName}:${getClientIpKey(request)}`;
  const entry = rateLimitBuckets.get(key);
  if (!entry || now >= entry.resetAt) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    // Bersihkan bucket lama jika terlalu besar agar memori isolate tetap rendah
    if (rateLimitBuckets.size > 500) {
      for (const [k, v] of rateLimitBuckets.entries()) {
        if (now >= v.resetAt) rateLimitBuckets.delete(k);
      }
    }
    return;
  }
  entry.count += 1;
  if (entry.count > maxHits) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    throw new HttpError(
      429,
      `Too many requests. Please try again in ${retryAfterSec} seconds.`,
      { retryAfterSec }
    );
  }
}

function resetRateLimit(request, bucketName) {
  const key = `${bucketName}:${getClientIpKey(request)}`;
  rateLimitBuckets.delete(key);
}

async function parseJsonBodyBounded(request, maxBytes = MAX_JSON_BODY_BYTES) {
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > maxBytes) {
    throw new HttpError(413, `Payload size exceeds the safe limit (${Math.round(maxBytes / 1024)} KB).`);
  }
  const rawText = await request.text();
  if (encoder.encode(rawText).byteLength > maxBytes) {
    throw new HttpError(413, `Payload size exceeds the safe limit (${Math.round(maxBytes / 1024)} KB).`);
  }
  try {
    return rawText ? JSON.parse(rawText) : {};
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.');
  }
}

function sanitizeSafeItemName(rawName, label = 'Name') {
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  if (!name) {
    throw new HttpError(400, `${label} cannot be empty.`);
  }
  if (name.length > 200) {
    throw new HttpError(400, `${label} is too long (maximum 200 characters).`);
  }
  if (/[\x00-\x1f\x7f/\\]/.test(name) || name === '.' || name === '..') {
    throw new HttpError(400, `${label} contains disallowed characters.`);
  }
  if (HIDDEN_SYSTEM_FILENAMES.has(name)) {
    throw new HttpError(403, `${label} conflicts with a protected system configuration file.`);
  }
  return name;
}

/**
 * Mitigasi IDOR Google Drive:
 * Memastikan itemId/folderId benar-benar berada di dalam hierarki GOOGLE_ROOT_FOLDER_ID
 * (mencegah enumerasi atau penghapusan file pribadi di luar root repository).
 */
async function assertDriveItemWithinRoot(accessToken, itemId, rootFolderId, { allowRoot = true, blockSystemFiles = false } = {}) {
  if (itemId === rootFolderId) {
    if (!allowRoot) {
      throw new HttpError(400, 'The primary repository root folder cannot be modified or deleted.');
    }
    return { id: rootFolderId, name: 'Root Repository' };
  }

  const cacheKey = `${rootFolderId}:${itemId}`;
  const cached = verifiedRootDescendantCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    if (blockSystemFiles && HIDDEN_SYSTEM_FILENAMES.has(cached.name)) {
      throw new HttpError(403, 'Internal system files cannot be deleted.');
    }
    return cached.meta;
  }

  let currentId = itemId;
  let targetMeta = null;
  const visited = new Set();

  for (let depth = 0; depth < 12; depth += 1) {
    if (visited.has(currentId)) break;
    visited.add(currentId);

    const metaParams = new URLSearchParams({
      fields: 'id,name,mimeType,parents,trashed',
      supportsAllDrives: 'true',
    });
    const metaRes = await fetch(
      `${GOOGLE_DRIVE_API}/files/${encodeURIComponent(currentId)}?${metaParams.toString()}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!metaRes.ok) {
      if (metaRes.status === 404) {
        throw new HttpError(404, 'Folder or file not found in the repository.');
      }
      throw new HttpError(403, 'Access to Google Drive item was denied.');
    }

    const meta = await metaRes.json();
    if (depth === 0) {
      targetMeta = meta;
      if (meta.trashed) {
        throw new HttpError(404, 'Folder or file has already been deleted.');
      }
      if (blockSystemFiles && HIDDEN_SYSTEM_FILENAMES.has(meta.name)) {
        throw new HttpError(403, 'Internal configuration files cannot be deleted.');
      }
    }

    const parents = Array.isArray(meta.parents) ? meta.parents : [];
    if (parents.includes(rootFolderId)) {
      verifiedRootDescendantCache.set(cacheKey, {
        meta: targetMeta,
        name: targetMeta?.name || '',
        expiresAt: Date.now() + ROOT_CACHE_TTL_MS,
      });
      return targetMeta;
    }

    if (parents.length === 0) break;
    currentId = parents[0];
  }

  throw new HttpError(
    403,
    'Access denied: folder or file is outside the authorized repository root directory.'
  );
}
const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 jam

// Cache Access Token Google per isolate untuk menghemat latency OAuth2
let cachedGoogleToken = {
  clientEmail: null,
  accessToken: null,
  expiresAt: 0,
};

const encoder = new TextEncoder();

/* ==========================================================================
 * Utilitas Base64URL & Kriptografi (Web Crypto API Murni)
 * ========================================================================== */

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64UrlEncodeBytes(bytes) {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlEncodeString(str) {
  return base64UrlEncodeBytes(encoder.encode(str));
}

function base64UrlDecodeToString(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64url.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Mengonversi PEM PKCS#8 `GOOGLE_PRIVATE_KEY` menjadi CryptoKey RSASSA-PKCS1-v1_5.
 * Mendukung format newline ter-escape (`\n`) maupun multiline langsung dari Cloudflare Dashboard.
 */
async function importServiceAccountPrivateKey(rawPem) {
  if (!rawPem || typeof rawPem !== 'string') {
    throw new Error('GOOGLE_PRIVATE_KEY is not configured.');
  }

  let normalized = rawPem.trim();
  // Hapus tanda kutip pembungkus jika tidak sengaja ikut tersalin dari JSON/.env
  if (
    (normalized.startsWith('"') && normalized.endsWith('"')) ||
    (normalized.startsWith("'") && normalized.endsWith("'"))
  ) {
    normalized = normalized.slice(1, -1);
  }

  normalized = normalized.replace(/\\n/g, '\n');

  if (!normalized.includes('BEGIN PRIVATE KEY')) {
    throw new Error(
      'Invalid GOOGLE_PRIVATE_KEY format. Ensure you copied the entire "private_key" block (PKCS#8 -----BEGIN PRIVATE KEY-----) from your Service Account JSON file.'
    );
  }

  const base64Body = normalized
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');

  let binaryString;
  try {
    binaryString = atob(base64Body);
  } catch {
    throw new Error('Failed to Base64-decode GOOGLE_PRIVATE_KEY.');
  }

  const derBytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    derBytes[i] = binaryString.charCodeAt(i);
  }

  return crypto.subtle.importKey(
    'pkcs8',
    derBytes.buffer,
    {
      name: 'RSASSA-PKCS1-v1_5',
      hash: 'SHA-256',
    },
    false,
    ['sign']
  );
}

/**
 * Membuat Access Token Google OAuth2:
 * - Prioritas 1: OAuth2 Refresh Token (`GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` + `GOOGLE_REFRESH_TOKEN`)
 *   -> Menggunakan kuota penyimpanan Google Drive pribadi milik Anda sendiri (cocok untuk @gmail.com / My Drive!).
 * - Prioritas 2: Service Account JWT RS256 (`GOOGLE_CLIENT_EMAIL` + `GOOGLE_PRIVATE_KEY`)
 *   -> Cocok untuk folder di dalam Google Workspace Shared Drive (Drive Bersama).
 */
async function getGoogleAccessToken(env) {
  const oauthClientId = env.GOOGLE_CLIENT_ID?.trim();
  const oauthClientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  const oauthRefreshToken = env.GOOGLE_REFRESH_TOKEN?.trim();

  const nowMs = Date.now();

  // Mode 1: OAuth2 Refresh Token (Menggunakan kuota Google Drive akun pribadi Anda)
  if (oauthClientId && oauthClientSecret && oauthRefreshToken) {
    const cacheKey = `oauth:${oauthClientId}`;
    if (
      cachedGoogleToken.accessToken &&
      cachedGoogleToken.clientEmail === cacheKey &&
      cachedGoogleToken.expiresAt > nowMs + 60_000
    ) {
      return cachedGoogleToken.accessToken;
    }

    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: oauthClientId,
        client_secret: oauthClientSecret,
        refresh_token: oauthRefreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text();
      throw new HttpError(
        502,
        `Failed to exchange GOOGLE_REFRESH_TOKEN for an Access Token (${tokenRes.status}): ${safeParseGoogleError(errBody)}`
      );
    }

    const tokenData = await tokenRes.json();
    cachedGoogleToken = {
      clientEmail: cacheKey,
      accessToken: tokenData.access_token,
      expiresAt: nowMs + (Number(tokenData.expires_in) || 3600) * 1000,
    };

    return tokenData.access_token;
  }

  // Mode 2: Service Account JWT RS256 (Web Crypto API murni)
  const clientEmail = env.GOOGLE_CLIENT_EMAIL?.trim();
  const privateKeyPem = env.GOOGLE_PRIVATE_KEY;

  if (!clientEmail || !privateKeyPem) {
    throw new HttpError(
      500,
      'Incomplete Google credentials: configure (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN) for personal My Drive, or (GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY) for a Shared Drive.'
    );
  }

  if (
    cachedGoogleToken.accessToken &&
    cachedGoogleToken.clientEmail === clientEmail &&
    cachedGoogleToken.expiresAt > nowMs + 60_000
  ) {
    return cachedGoogleToken.accessToken;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const jwtHeader = { alg: 'RS256', typ: 'JWT' };
  const jwtClaimSet = {
    iss: clientEmail,
    scope: GOOGLE_DRIVE_SCOPE,
    aud: GOOGLE_TOKEN_URL,
    iat: nowSec,
    exp: nowSec + 3600,
  };

  const signingInput = `${base64UrlEncodeString(JSON.stringify(jwtHeader))}.${base64UrlEncodeString(
    JSON.stringify(jwtClaimSet)
  )}`;

  const cryptoKey = await importServiceAccountPrivateKey(privateKeyPem);
  const signatureBuffer = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    encoder.encode(signingInput)
  );

  const jwtAssertion = `${signingInput}.${base64UrlEncodeBytes(new Uint8Array(signatureBuffer))}`;

  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwtAssertion,
    }),
  });

  if (!tokenRes.ok) {
    const errBody = await tokenRes.text();
    throw new HttpError(
      502,
      `Failed to obtain Google OAuth2 token (${tokenRes.status}): ${safeParseGoogleError(errBody)}`
    );
  }

  const tokenData = await tokenRes.json();
  cachedGoogleToken = {
    clientEmail,
    accessToken: tokenData.access_token,
    expiresAt: nowMs + (Number(tokenData.expires_in) || 3600) * 1000,
  };

  return tokenData.access_token;
}

/* ==========================================================================
 * Autentikasi Editor Mode (Stateless HMAC-SHA256 Session Token)
 * ========================================================================== */

function getAdminHmacKey(env) {
  const adminPin = env.ADMIN_PIN ? String(env.ADMIN_PIN) : '';
  if (!adminPin) {
    throw new HttpError(500, 'ADMIN_PIN is not configured in Cloudflare Pages Environment Variables.');
  }
  const secretMaterial = `abyakta-editor-v1:${adminPin}:${env.GOOGLE_CLIENT_ID || env.GOOGLE_CLIENT_EMAIL || 'default'}`;
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secretMaterial),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

async function verifyPinConstantTime(inputPin, expectedPin) {
  const ephemeralKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode('abyakta-pin-compare-key'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const [sigA, sigB] = await Promise.all([
    crypto.subtle.sign('HMAC', ephemeralKey, encoder.encode(String(inputPin ?? ''))),
    crypto.subtle.sign('HMAC', ephemeralKey, encoder.encode(String(expectedPin ?? ''))),
  ]);
  return timingSafeEqualBytes(new Uint8Array(sigA), new Uint8Array(sigB));
}

async function createEditorToken(env) {
  const key = await getAdminHmacKey(env);
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    role: 'editor',
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const encodedPayload = base64UrlEncodeString(JSON.stringify(payload));
  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(encodedPayload));
  const encodedSig = base64UrlEncodeBytes(new Uint8Array(sigBuffer));
  return {
    token: `${encodedPayload}.${encodedSig}`,
    expiresAt: payload.exp * 1000,
  };
}

async function requireEditorAuth(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if (!match) {
    throw new HttpError(401, 'Access denied: Editor Mode session not found. Please enter the Admin PIN again.');
  }

  const [encodedPayload, encodedSig] = match[1].split('.');
  const key = await getAdminHmacKey(env);
  const expectedSigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(encodedPayload));
  const expectedSigStr = base64UrlEncodeBytes(new Uint8Array(expectedSigBuf));

  const validSig = timingSafeEqualBytes(encoder.encode(encodedSig), encoder.encode(expectedSigStr));
  if (!validSig) {
    throw new HttpError(401, 'Editor Mode session is invalid or Admin PIN has changed. Please sign in again.');
  }

  let payload;
  try {
    payload = JSON.parse(base64UrlDecodeToString(encodedPayload));
  } catch {
    throw new HttpError(401, 'Invalid session token format.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec || payload.role !== 'editor') {
    throw new HttpError(401, 'Editor Mode session has expired. Please enter the Admin PIN again.');
  }

  return payload;
}

async function isEditorAuthenticated(request, env) {
  try {
    await requireEditorAuth(request, env);
    return true;
  } catch {
    return false;
  }
}

async function requirePushAuth(request, env) {
  const pushKeyHeader = request.headers.get('X-Monitor-Key')?.trim() || '';
  const expectedKey = String(env.MONITOR_PUSH_KEY || env.ADMIN_PIN || '').trim();

  if (pushKeyHeader && expectedKey) {
    const matched = await verifyPinConstantTime(pushKeyHeader, expectedKey);
    if (matched) return { mode: 'monitor_key' };
  }

  if (await isEditorAuthenticated(request, env)) {
    return { mode: 'editor_token' };
  }

  if (!expectedKey) {
    throw new HttpError(500, 'ADMIN_PIN / MONITOR_PUSH_KEY is not configured in Cloudflare Pages Secrets.');
  }

  throw new HttpError(
    401,
    'Push authentication rejected: verify that X-Monitor-Key matches ADMIN_PIN (or MONITOR_PUSH_KEY).'
  );
}

/* ==========================================================================
 * Utilitas Validasi & Respons JSON
 * ========================================================================== */

class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function isValidDriveId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(id);
}

function getRootFolderId(env) {
  const rootId = env.GOOGLE_ROOT_FOLDER_ID?.trim();
  if (!rootId || !isValidDriveId(rootId)) {
    throw new HttpError(
      500,
      'GOOGLE_ROOT_FOLDER_ID is not configured or has an invalid Folder ID format in Cloudflare Pages.'
    );
  }
  return rootId;
}

function safeParseGoogleError(rawText) {
  try {
    const parsed = JSON.parse(rawText);
    if (parsed?.error?.message) return parsed.error.message;
    if (parsed?.error_description) return parsed.error_description;
    return rawText.slice(0, 300);
  } catch {
    return (rawText || 'Unknown error').slice(0, 300);
  }
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      ...extraHeaders,
    },
  });
}

/* ==========================================================================
 * Handler Endpoint API
 * ========================================================================== */

/**
 * GET /api/files?folderId=...
 * Mengambil daftar subfolder & file dari Google Drive API v3 beserta webContentLink.
 */
async function handleListFiles(request, env) {
  const url = new URL(request.url);
  const rootFolderId = getRootFolderId(env);
  const rawFolderId = url.searchParams.get('folderId')?.trim();
  const targetFolderId = !rawFolderId || rawFolderId === 'root' ? rootFolderId : rawFolderId;

  if (!isValidDriveId(targetFolderId)) {
    throw new HttpError(400, 'Invalid folderId parameter.');
  }

  const accessToken = await getGoogleAccessToken(env);

  // Mitigasi IDOR: pastikan targetFolderId berada di dalam GOOGLE_ROOT_FOLDER_ID
  let folderName = 'Root Repository';
  if (targetFolderId !== rootFolderId) {
    const verifiedMeta = await assertDriveItemWithinRoot(accessToken, targetFolderId, rootFolderId, {
      allowRoot: true,
    });
    if (verifiedMeta?.name) folderName = verifiedMeta.name;
  }

  const listParams = new URLSearchParams({
    q: `'${targetFolderId}' in parents and trashed = false`,
    fields:
      'nextPageToken,files(id,name,mimeType,size,modifiedTime,webContentLink,webViewLink,fileExtension,md5Checksum)',
    orderBy: 'folder,name',
    pageSize: '1000',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const listRes = await fetch(`${GOOGLE_DRIVE_API}/files?${listParams.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!listRes.ok) {
    const errText = await listRes.text();
    if (listRes.status === 404) {
      throw new HttpError(
        404,
        'Folder not found or not shared with the repository Google Drive account.'
      );
    }
    throw new HttpError(
      listRes.status,
      `Google Drive API error (${listRes.status}): ${safeParseGoogleError(errText)}`
    );
  }

  const listData = await listRes.json();

  const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  const rawFiles = Array.isArray(listData.files) ? listData.files : [];

  const items = rawFiles
    .filter(
      (item) =>
        item.name !== MONITOR_CONFIG_FILENAME &&
        item.name !== MONITOR_HISTORY_FILENAME &&
        item.name !== MONITOR_INFRA_FILENAME
    )
    .map((item) => {
      const isFolder = item.mimeType === FOLDER_MIME_TYPE;
      const directLink = isFolder
        ? null
        : item.webContentLink || `https://drive.google.com/uc?id=${encodeURIComponent(item.id)}&export=download`;

      return {
        id: item.id,
        name: item.name,
        mimeType: item.mimeType,
        isFolder,
        size: item.size ? Number(item.size) : null,
        modifiedTime: item.modifiedTime || null,
        fileExtension: item.fileExtension || null,
        md5Checksum: item.md5Checksum || null,
        webContentLink: directLink,
        webViewLink: item.webViewLink || null,
      };
    })
    .sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return collator.compare(a.name, b.name);
    });

  return jsonResponse({
    ok: true,
    folder: {
      id: targetFolderId,
      name: folderName,
      isRoot: targetFolderId === rootFolderId,
    },
    items,
  });
}

/**
 * POST /api/auth
 * Memvalidasi ADMIN_PIN dan mengembalikan token sesi Editor Mode.
 */
async function handleAuth(request, env) {
  if (!env.ADMIN_PIN) {
    throw new HttpError(500, 'ADMIN_PIN is not configured in Cloudflare Pages Environment Variables.');
  }

  // Mitigasi Brute-Force: maksimal 8 percobaan login per 10 menit per IP
  enforceRateLimit(request, 'auth_pin', 8, 10 * 60 * 1000);

  const body = await parseJsonBodyBounded(request, 8 * 1024);

  const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';
  if (!pin) {
    throw new HttpError(400, 'Admin PIN is required.');
  }

  const isMatch = await verifyPinConstantTime(pin, String(env.ADMIN_PIN).trim());
  if (!isMatch) {
    throw new HttpError(401, 'Invalid Admin PIN.');
  }

  resetRateLimit(request, 'auth_pin');
  const session = await createEditorToken(env);
  return jsonResponse({
    ok: true,
    token: session.token,
    expiresAt: session.expiresAt,
  });
}

/**
 * POST /api/upload-init
 * Menginisiasi Google Drive Resumable Upload Session URI untuk upload file berukuran besar langsung dari browser.
 */
async function handleUploadInit(request, env) {
  await requireEditorAuth(request, env);

  const body = await parseJsonBodyBounded(request, 32 * 1024);

  const fileName = sanitizeSafeItemName(body?.fileName, 'File name');
  const mimeType =
    typeof body?.mimeType === 'string' && body.mimeType.trim()
      ? body.mimeType.trim().slice(0, 120)
      : 'application/octet-stream';
  const fileSize = body?.fileSize !== undefined ? Number(body.fileSize) : undefined;
  const rootFolderId = getRootFolderId(env);
  const rawFolderId = typeof body?.folderId === 'string' ? body.folderId.trim() : '';
  const targetFolderId = !rawFolderId || rawFolderId === 'root' ? rootFolderId : rawFolderId;

  if (!isValidDriveId(targetFolderId)) {
    throw new HttpError(400, 'Invalid target folderId.');
  }
  if (fileSize !== undefined && (!Number.isFinite(fileSize) || fileSize < 0)) {
    throw new HttpError(400, 'Invalid file size (fileSize).');
  }

  const accessToken = await getGoogleAccessToken(env);
  await assertDriveItemWithinRoot(accessToken, targetFolderId, rootFolderId, { allowRoot: true });

  // PENTING: Teruskan header `Origin` dari browser ke Google Drive API agar Google menyertakan
  // header `Access-Control-Allow-Origin` pada Resumable Session URI yang dikembalikan.
  const requestOrigin = request.headers.get('Origin') || new URL(request.url).origin;

  const initHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': mimeType,
    Origin: requestOrigin,
  };

  if (fileSize !== undefined) {
    initHeaders['X-Upload-Content-Length'] = String(Math.floor(fileSize));
  }

  const uploadParams = new URLSearchParams({
    uploadType: 'resumable',
    supportsAllDrives: 'true',
    fields: 'id,name,mimeType,size,modifiedTime,webContentLink,webViewLink',
  });

  const initRes = await fetch(`${GOOGLE_DRIVE_UPLOAD_API}/files?${uploadParams.toString()}`, {
    method: 'POST',
    headers: initHeaders,
    body: JSON.stringify({
      name: fileName,
      parents: [targetFolderId],
    }),
  });

  if (!initRes.ok) {
    const errText = await initRes.text();
    const parsedErr = safeParseGoogleError(errText);
    if (initRes.status === 403 && parsedErr.toLowerCase().includes('storagequotaexceeded')) {
      throw new HttpError(
        403,
        'Storage quota exceeded (storageQuotaExceeded). Ensure the target folder is on a Shared Drive or that the Google Drive account has sufficient storage quota.'
      );
    }
    throw new HttpError(
      initRes.status,
      `Failed to initiate Resumable Upload session (${initRes.status}): ${parsedErr}`
    );
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new HttpError(502, 'Google Drive API did not return a Location header for Resumable Upload.');
  }

  return jsonResponse({
    ok: true,
    uploadUrl,
    folderId: targetFolderId,
  });
}

/**
 * POST /api/folders
 * Membuat subfolder baru di Google Drive API v3.
 */
async function handleCreateFolder(request, env) {
  await requireEditorAuth(request, env);

  const body = await parseJsonBodyBounded(request, 16 * 1024);

  const name = sanitizeSafeItemName(body?.name, 'Folder name');
  const rootFolderId = getRootFolderId(env);
  const rawParentId = typeof (body?.parentId ?? body?.folderId) === 'string'
    ? (body.parentId ?? body.folderId).trim()
    : '';
  const targetParentId = !rawParentId || rawParentId === 'root' ? rootFolderId : rawParentId;

  if (!isValidDriveId(targetParentId)) {
    throw new HttpError(400, 'Invalid parent folderId.');
  }

  const accessToken = await getGoogleAccessToken(env);
  await assertDriveItemWithinRoot(accessToken, targetParentId, rootFolderId, { allowRoot: true });

  const params = new URLSearchParams({
    supportsAllDrives: 'true',
    fields: 'id,name,mimeType,modifiedTime',
  });

  const createRes = await fetch(`${GOOGLE_DRIVE_API}/files?${params.toString()}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      name,
      mimeType: FOLDER_MIME_TYPE,
      parents: [targetParentId],
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new HttpError(
      createRes.status,
      `Failed to create folder (${createRes.status}): ${safeParseGoogleError(errText)}`
    );
  }

  const created = await createRes.json();
  return jsonResponse(
    {
      ok: true,
      folder: {
        id: created.id,
        name: created.name,
        mimeType: created.mimeType,
        isFolder: true,
        size: null,
        modifiedTime: created.modifiedTime || new Date().toISOString(),
      },
    },
    201
  );
}

/**
 * DELETE /api/files/:id  (dan alias POST/DELETE /api/delete)
 * Memindahkan file atau folder ke Trash di Google Drive API v3.
 */
async function handleDeleteItem(request, env, routeId = null) {
  await requireEditorAuth(request, env);

  let targetId = routeId;
  if (!targetId) {
    const url = new URL(request.url);
    targetId = url.searchParams.get('id')?.trim() || null;
    if (!targetId && request.headers.get('Content-Type')?.includes('application/json')) {
      try {
        const body = await request.json();
        if (typeof body?.id === 'string') targetId = body.id.trim();
      } catch {
        // Abaikan jika body kosong
      }
    }
  }

  if (!targetId || !isValidDriveId(targetId)) {
    throw new HttpError(400, 'Invalid file or folder ID.');
  }

  const rootFolderId = getRootFolderId(env);
  if (targetId === rootFolderId) {
    throw new HttpError(400, 'The primary repository root folder cannot be deleted.');
  }

  const accessToken = await getGoogleAccessToken(env);
  // Pastikan item yang akan dihapus benar-benar berada di dalam root repository & bukan file sistem
  await assertDriveItemWithinRoot(accessToken, targetId, rootFolderId, {
    allowRoot: false,
    blockSystemFiles: true,
  });
  const params = new URLSearchParams({ supportsAllDrives: 'true' });

  const trashRes = await fetch(
    `${GOOGLE_DRIVE_API}/files/${encodeURIComponent(targetId)}?${params.toString()}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );

  if (!trashRes.ok) {
    const errText = await trashRes.text();
    const parsedErr = safeParseGoogleError(errText);
    if (trashRes.status === 403) {
      throw new HttpError(
        403,
        `Permission denied by Google Drive: the account can only delete items uploaded via this portal or inside a Shared Drive (${parsedErr}).`
      );
    }
    throw new HttpError(trashRes.status, `Failed to delete item (${trashRes.status}): ${parsedErr}`);
  }

  return jsonResponse({
    ok: true,
    deletedId: targetId,
  });
}

/* ==========================================================================
 * Handler Domain Monitoring (/api/monitor/domains & /api/monitor/inspect)
 * ========================================================================== */

async function findHiddenDriveFile(accessToken, rootFolderId, filename) {
  const params = new URLSearchParams({
    q: `'${rootFolderId}' in parents and name = '${filename}' and trashed = false`,
    fields: 'files(id,name,modifiedTime)',
    pageSize: '1',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const res = await fetch(`${GOOGLE_DRIVE_API}/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.files?.[0] || null;
}

async function writeHiddenJsonToDrive(accessToken, rootFolderId, filename, payloadObj) {
  const payloadStr = JSON.stringify(payloadObj);
  const existing = await findHiddenDriveFile(accessToken, rootFolderId, filename);

  if (existing) {
    const patchRes = await fetch(
      `${GOOGLE_DRIVE_UPLOAD_API}/files/${encodeURIComponent(existing.id)}?uploadType=media&supportsAllDrives=true`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: payloadStr,
      }
    );
    if (!patchRes.ok) {
      const errText = await patchRes.text();
      throw new HttpError(
        patchRes.status,
        `Failed to update ${filename} in Cloud (${patchRes.status}): ${safeParseGoogleError(errText)}`
      );
    }
    return existing.id;
  }

  const boundary = `abyakta_json_${Date.now()}`;
  const metadata = JSON.stringify({
    name: filename,
    mimeType: 'application/json',
    parents: [rootFolderId],
  });
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${payloadStr}\r\n` +
    `--${boundary}--`;

  const createRes = await fetch(
    `${GOOGLE_DRIVE_UPLOAD_API}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new HttpError(
      createRes.status,
      `Failed to create ${filename} in Cloud (${createRes.status}): ${safeParseGoogleError(errText)}`
    );
  }
  const created = await createRes.json();
  return created.id;
}

async function readHiddenJsonFromDrive(accessToken, rootFolderId, filename) {
  const fileMeta = await findHiddenDriveFile(accessToken, rootFolderId, filename);
  if (!fileMeta) return { data: null, modifiedTime: null };

  const dlRes = await fetch(
    `${GOOGLE_DRIVE_API}/files/${encodeURIComponent(fileMeta.id)}?alt=media&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!dlRes.ok) {
    throw new HttpError(502, `Failed to read ${filename} from Cloud (${dlRes.status}).`);
  }
  try {
    const data = await dlRes.json();
    return { data, modifiedTime: fileMeta.modifiedTime || null };
  } catch {
    return { data: null, modifiedTime: fileMeta.modifiedTime || null };
  }
}

function sanitizeHistoryEntries(rawEntries) {
  if (!Array.isArray(rawEntries)) return [];
  const clean = [];
  for (const e of rawEntries) {
    const domain = normalizeHostname(e?.domain);
    if (!domain) continue;
    const ts = e?.timestamp ? new Date(e.timestamp) : null;
    if (!ts || Number.isNaN(ts.getTime())) continue;

    clean.push({
      id: typeof e.id === 'string' && e.id.trim() ? e.id.trim().slice(0, 80) : `chk-${ts.getTime()}-${domain}`,
      domain,
      rootDomain: typeof e.rootDomain === 'string' ? e.rootDomain.slice(0, 253) : domain,
      label: typeof e.label === 'string' ? e.label.slice(0, 60) : '',
      group: typeof e.group === 'string' ? e.group.slice(0, 32) : 'General',
      timestamp: ts.toISOString(),
      overallStatus: ['online', 'warning', 'down'].includes(e.overallStatus) ? e.overallStatus : 'down',
      healthScore: Number.isFinite(Number(e.healthScore)) ? Math.max(0, Math.min(100, Math.round(Number(e.healthScore)))) : 0,
      httpStatus: e.httpStatus !== null && e.httpStatus !== undefined ? Number(e.httpStatus) : null,
      latencyMs: e.latencyMs !== null && e.latencyMs !== undefined ? Math.max(0, Math.round(Number(e.latencyMs))) : null,
      httpsEnforced: Boolean(e.httpsEnforced),
      http3: Boolean(e.http3),
      securityScore: Number.isFinite(Number(e.securityScore)) ? Math.round(Number(e.securityScore)) : 0,
      securityGrade: typeof e.securityGrade === 'string' ? e.securityGrade.slice(0, 4) : 'F',
      emailScore: Number.isFinite(Number(e.emailScore)) ? Math.round(Number(e.emailScore)) : 0,
      sslDaysRemaining: e.sslDaysRemaining !== null && e.sslDaysRemaining !== undefined ? Number(e.sslDaysRemaining) : null,
      domainDaysRemaining: e.domainDaysRemaining !== null && e.domainDaysRemaining !== undefined ? Number(e.domainDaysRemaining) : null,
      cdn: typeof e.cdn === 'string' ? e.cdn.slice(0, 40) : null,
      ip: typeof e.ip === 'string' ? e.ip.slice(0, 45) : null,
      alertsCount: Number.isFinite(Number(e.alertsCount)) ? Number(e.alertsCount) : 0,
      incidentSummary: typeof e.incidentSummary === 'string' ? e.incidentSummary.slice(0, 180) : null,
    });
  }
  return clean;
}

function toRollupDateKey(isoTimestamp) {
  const ts = new Date(isoTimestamp).getTime();
  if (Number.isNaN(ts)) return null;
  const shifted = new Date(ts + ROLLUP_TZ_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sanitizeDomainRollups(rawRollups) {
  if (!Array.isArray(rawRollups)) return [];
  const byDate = new Map();
  for (const item of rawRollups) {
    const date = typeof item?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : null;
    if (!date) continue;
    const rawDomains = item?.domains && typeof item.domains === 'object' ? item.domains : {};
    const domains = {};
    for (const [domKey, stat] of Object.entries(rawDomains)) {
      const domain = normalizeHostname(domKey);
      if (!domain || !stat || typeof stat !== 'object') continue;
      const total = Math.max(0, Math.round(Number(stat.total) || 0));
      if (total <= 0) continue;
      domains[domain] = {
        label: typeof stat.label === 'string' ? stat.label.slice(0, 60) : '',
        total,
        online: Math.max(0, Math.round(Number(stat.online) || 0)),
        warning: Math.max(0, Math.round(Number(stat.warning) || 0)),
        down: Math.max(0, Math.round(Number(stat.down) || 0)),
        latencySum: Math.max(0, Math.round(Number(stat.latencySum) || 0)),
        latencyCount: Math.max(0, Math.round(Number(stat.latencyCount) || 0)),
        minLatencyMs: Number.isFinite(Number(stat.minLatencyMs)) ? Math.max(0, Math.round(Number(stat.minLatencyMs))) : null,
        maxLatencyMs: Number.isFinite(Number(stat.maxLatencyMs)) ? Math.max(0, Math.round(Number(stat.maxLatencyMs))) : 0,
        healthSum: Math.max(0, Math.round(Number(stat.healthSum) || 0)),
        secSum: Math.max(0, Math.round(Number(stat.secSum) || 0)),
        emailSum: Math.max(0, Math.round(Number(stat.emailSum) || 0)),
        httpsCount: Math.max(0, Math.round(Number(stat.httpsCount) || 0)),
        sslMeasured: Math.max(0, Math.round(Number(stat.sslMeasured) || 0)),
        sslHealthy: Math.max(0, Math.round(Number(stat.sslHealthy) || 0)),
      };
    }
    if (Object.keys(domains).length > 0) {
      byDate.set(date, { date, domains });
    }
  }
  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-MAX_CLOUD_DOMAIN_ROLLUP_DAYS);
}

function foldDomainRecordsIntoRollups(existingRollups, newRecords) {
  const byDate = new Map();
  for (const r of sanitizeDomainRollups(existingRollups)) {
    byDate.set(r.date, {
      date: r.date,
      domains: Object.fromEntries(Object.entries(r.domains).map(([k, v]) => [k, { ...v }])),
    });
  }

  for (const rec of newRecords || []) {
    const dateKey = toRollupDateKey(rec.timestamp);
    if (!dateKey || !rec.domain) continue;
    let dayEntry = byDate.get(dateKey);
    if (!dayEntry) {
      dayEntry = { date: dateKey, domains: {} };
      byDate.set(dateKey, dayEntry);
    }
    let st = dayEntry.domains[rec.domain];
    if (!st) {
      st = {
        label: rec.label || '',
        total: 0,
        online: 0,
        warning: 0,
        down: 0,
        latencySum: 0,
        latencyCount: 0,
        minLatencyMs: null,
        maxLatencyMs: 0,
        healthSum: 0,
        secSum: 0,
        emailSum: 0,
        httpsCount: 0,
        sslMeasured: 0,
        sslHealthy: 0,
      };
      dayEntry.domains[rec.domain] = st;
    }
    if (rec.label) st.label = rec.label;
    st.total += 1;
    if (rec.overallStatus === 'online') st.online += 1;
    else if (rec.overallStatus === 'warning') st.warning += 1;
    else st.down += 1;
    if (rec.latencyMs !== null && rec.latencyMs !== undefined && Number.isFinite(Number(rec.latencyMs))) {
      const lat = Math.max(0, Math.round(Number(rec.latencyMs)));
      st.latencySum += lat;
      st.latencyCount += 1;
      st.minLatencyMs = st.minLatencyMs === null ? lat : Math.min(st.minLatencyMs, lat);
      st.maxLatencyMs = Math.max(st.maxLatencyMs, lat);
    }
    st.healthSum += Number(rec.healthScore) || 0;
    st.secSum += Number(rec.securityScore) || 0;
    st.emailSum += Number(rec.emailScore) || 0;
    if (rec.httpsEnforced) st.httpsCount += 1;
    if (rec.sslDaysRemaining !== null && rec.sslDaysRemaining !== undefined) {
      st.sslMeasured += 1;
      if (Number(rec.sslDaysRemaining) > 14) st.sslHealthy += 1;
    }
  }

  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-MAX_CLOUD_DOMAIN_ROLLUP_DAYS);
}

/**
 * GET /api/monitor/history?from=YYYY-MM-DD&to=YYYY-MM-DD&domain=...&sort=desc|asc
 * Mengambil log riwayat pemantauan (time-series) + 2-year daily rollups + incident archive.
 */
async function handleGetMonitorHistory(request, env) {
  const url = new URL(request.url);
  const fromParam = url.searchParams.get('from')?.trim() || '';
  const toParam = url.searchParams.get('to')?.trim() || '';
  const domainParam = normalizeHostname(url.searchParams.get('domain') || '');
  const sortDir = url.searchParams.get('sort') === 'asc' ? 'asc' : 'desc';

  const rootFolderId = getRootFolderId(env);
  const accessToken = await getGoogleAccessToken(env);
  const { data, modifiedTime } = await readHiddenJsonFromDrive(
    accessToken,
    rootFolderId,
    MONITOR_HISTORY_FILENAME
  );

  const allRecords = sanitizeHistoryEntries(data?.records || []);
  const allRollups =
    Array.isArray(data?.dailyRollups) && data.dailyRollups.length > 0
      ? sanitizeDomainRollups(data.dailyRollups)
      : foldDomainRecordsIntoRollups([], allRecords);
  const allIncidents =
    Array.isArray(data?.incidents) && data.incidents.length > 0
      ? sanitizeHistoryEntries(data.incidents)
      : allRecords.filter((r) => r.overallStatus !== 'online').slice(0, MAX_CLOUD_DOMAIN_INCIDENTS);

  let records = allRecords;
  let dailyRollups = allRollups;
  let incidents = allIncidents;

  if (domainParam) {
    records = records.filter((r) => r.domain === domainParam);
    incidents = incidents.filter((r) => r.domain === domainParam);
    dailyRollups = dailyRollups
      .map((day) =>
        day.domains[domainParam]
          ? { date: day.date, domains: { [domainParam]: day.domains[domainParam] } }
          : null
      )
      .filter(Boolean);
  }
  if (fromParam) {
    const fromMs = new Date(`${fromParam}T00:00:00.000Z`).getTime();
    if (!Number.isNaN(fromMs)) {
      records = records.filter((r) => new Date(r.timestamp).getTime() >= fromMs);
      incidents = incidents.filter((r) => new Date(r.timestamp).getTime() >= fromMs);
    }
    dailyRollups = dailyRollups.filter((d) => d.date >= fromParam);
  }
  if (toParam) {
    const toMs = new Date(`${toParam}T23:59:59.999Z`).getTime();
    if (!Number.isNaN(toMs)) {
      records = records.filter((r) => new Date(r.timestamp).getTime() <= toMs);
      incidents = incidents.filter((r) => new Date(r.timestamp).getTime() <= toMs);
    }
    dailyRollups = dailyRollups.filter((d) => d.date <= toParam);
  }

  records.sort((a, b) => {
    const diff = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
    return sortDir === 'asc' ? diff : -diff;
  });

  return jsonResponse({
    ok: true,
    total: records.length,
    updatedAt: data?.updatedAt || modifiedTime,
    records,
    dailyRollups,
    incidents,
    storage: {
      tier: 'hybrid_rollup_v2',
      rawCount: allRecords.length,
      rawCap: MAX_CLOUD_HISTORY_RECORDS,
      rollupDays: allRollups.length,
      rollupCapDays: MAX_CLOUD_DOMAIN_ROLLUP_DAYS,
      incidentCount: allIncidents.length,
      incidentCap: MAX_CLOUD_DOMAIN_INCIDENTS,
      oldestRollupDate: allRollups[0]?.date || null,
    },
  });
}

/**
 * POST /api/monitor/history (Protected by Admin PIN Bearer Token)
 * Menggabungkan & menyimpan snapshot riwayat pengecekan baru ke Cloud (Tier 1 Raw + Tier 2 Daily Rollup + Tier 3 Incidents).
 */
async function handleAppendMonitorHistory(request, env) {
  await requireEditorAuth(request, env);

  const body = await parseJsonBodyBounded(request, MAX_JSON_BODY_BYTES);

  const incoming = sanitizeHistoryEntries(body?.records);
  if (incoming.length === 0) {
    throw new HttpError(400, 'No valid history records to save.');
  }

  const rootFolderId = getRootFolderId(env);
  const accessToken = await getGoogleAccessToken(env);
  const { data } = await readHiddenJsonFromDrive(
    accessToken,
    rootFolderId,
    MONITOR_HISTORY_FILENAME
  );

  const existing = sanitizeHistoryEntries(data?.records || []);
  const existingIds = new Set(existing.map((item) => item.id));
  const trulyNew = incoming.filter((item) => !existingIds.has(item.id));

  // Bootstrap Tier 2 rollups from existing v1 records if migrating
  const baseRollups =
    Array.isArray(data?.dailyRollups) && data.dailyRollups.length > 0
      ? sanitizeDomainRollups(data.dailyRollups)
      : foldDomainRecordsIntoRollups([], existing);
  const nextRollups = foldDomainRecordsIntoRollups(baseRollups, trulyNew);

  // Merge Tier 3 dedicated incident archive
  const baseIncidents =
    Array.isArray(data?.incidents) && data.incidents.length > 0
      ? sanitizeHistoryEntries(data.incidents)
      : existing.filter((r) => r.overallStatus !== 'online');
  const incidentMap = new Map();
  for (const inc of baseIncidents) incidentMap.set(inc.id, inc);
  for (const item of trulyNew) {
    if (item.overallStatus !== 'online') incidentMap.set(item.id, item);
  }
  const nextIncidents = Array.from(incidentMap.values())
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, MAX_CLOUD_DOMAIN_INCIDENTS);

  const mergedMap = new Map();
  for (const item of existing) mergedMap.set(item.id, item);
  for (const item of incoming) mergedMap.set(item.id, item);

  const merged = Array.from(mergedMap.values())
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, MAX_CLOUD_HISTORY_RECORDS);

  const updatedAt = new Date().toISOString();
  await writeHiddenJsonToDrive(accessToken, rootFolderId, MONITOR_HISTORY_FILENAME, {
    version: 2,
    updatedAt,
    records: merged,
    dailyRollups: nextRollups,
    incidents: nextIncidents,
  });

  return jsonResponse({
    ok: true,
    total: merged.length,
    rollupDays: nextRollups.length,
    incidentCount: nextIncidents.length,
    updatedAt,
  });
}

/**
 * DELETE /api/monitor/history (Protected by Admin PIN Bearer Token)
 * Menghapus log riwayat pemantauan di Cloud (Tier 1 + Tier 2 + Tier 3).
 */
async function handleClearMonitorHistory(request, env) {
  await requireEditorAuth(request, env);
  const rootFolderId = getRootFolderId(env);
  const accessToken = await getGoogleAccessToken(env);
  const updatedAt = new Date().toISOString();
  await writeHiddenJsonToDrive(accessToken, rootFolderId, MONITOR_HISTORY_FILENAME, {
    version: 2,
    updatedAt,
    records: [],
    dailyRollups: [],
    incidents: [],
  });
  return jsonResponse({ ok: true, total: 0, rollupDays: 0, incidentCount: 0, updatedAt });
}

async function findMonitorConfigFileId(accessToken, rootFolderId) {
  return findHiddenDriveFile(accessToken, rootFolderId, MONITOR_CONFIG_FILENAME);
}

function sanitizeDomainEntries(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const clean = [];

  for (const entry of rawList) {
    const rawHost = typeof entry === 'string' ? entry : entry?.domain;
    const domain = normalizeHostname(rawHost);
    if (!domain || seen.has(domain)) continue;
    seen.add(domain);
    clean.push({
      domain,
      label: typeof entry?.label === 'string' ? entry.label.trim().slice(0, 60) : '',
      group: typeof entry?.group === 'string' ? entry.group.trim().slice(0, 32) : 'General',
      notes: typeof entry?.notes === 'string' ? entry.notes.trim().slice(0, 200) : '',
      addedAt: typeof entry?.addedAt === 'string' ? entry.addedAt : new Date().toISOString(),
    });
    if (clean.length >= 150) break;
  }

  return clean;
}

/**
 * GET /api/monitor/domains
 * Membaca daftar domain terpantau yang tersimpan di Cloud (Google Drive).
 */
async function handleGetMonitorDomains(env) {
  const rootFolderId = getRootFolderId(env);
  const accessToken = await getGoogleAccessToken(env);
  const fileMeta = await findMonitorConfigFileId(accessToken, rootFolderId);

  if (!fileMeta) {
    return jsonResponse({
      ok: true,
      domains: [],
      updatedAt: null,
      source: 'cloud',
    });
  }

  const dlRes = await fetch(
    `${GOOGLE_DRIVE_API}/files/${encodeURIComponent(fileMeta.id)}?alt=media&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!dlRes.ok) {
    throw new HttpError(502, `Failed to read domain monitoring config (${dlRes.status}).`);
  }

  let parsed = { domains: [], updatedAt: fileMeta.modifiedTime || null };
  try {
    parsed = await dlRes.json();
  } catch {
    parsed = { domains: [], updatedAt: fileMeta.modifiedTime || null };
  }

  return jsonResponse({
    ok: true,
    domains: sanitizeDomainEntries(parsed.domains),
    updatedAt: parsed.updatedAt || fileMeta.modifiedTime || null,
    source: 'cloud',
  });
}

/**
 * PUT /api/monitor/domains (Protected by Admin PIN Bearer Token)
 * Menyimpan/memperbarui daftar domain monitoring langsung ke Cloud tanpa menyentuh server.
 */
async function handleSaveMonitorDomains(request, env) {
  await requireEditorAuth(request, env);

  let body;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.');
  }

  const cleanDomains = sanitizeDomainEntries(body?.domains);
  const updatedAt = new Date().toISOString();
  const payloadStr = JSON.stringify(
    {
      version: 1,
      updatedAt,
      domains: cleanDomains,
    },
    null,
    2
  );

  const rootFolderId = getRootFolderId(env);
  const accessToken = await getGoogleAccessToken(env);
  const existing = await findMonitorConfigFileId(accessToken, rootFolderId);

  if (existing) {
    const patchRes = await fetch(
      `${GOOGLE_DRIVE_UPLOAD_API}/files/${encodeURIComponent(existing.id)}?uploadType=media&supportsAllDrives=true`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: payloadStr,
      }
    );
    if (!patchRes.ok) {
      const errText = await patchRes.text();
      throw new HttpError(
        patchRes.status,
        `Failed to update domain list in Cloud (${patchRes.status}): ${safeParseGoogleError(errText)}`
      );
    }
  } else {
    // Buat file baru menggunakan multipart upload Google Drive v3
    const boundary = `abyakta_mon_${Date.now()}`;
    const metadata = JSON.stringify({
      name: MONITOR_CONFIG_FILENAME,
      mimeType: 'application/json',
      parents: [rootFolderId],
    });
    const multipartBody =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadata}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${payloadStr}\r\n` +
      `--${boundary}--`;

    const createRes = await fetch(
      `${GOOGLE_DRIVE_UPLOAD_API}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
    if (!createRes.ok) {
      const errText = await createRes.text();
      throw new HttpError(
        createRes.status,
        `Failed to save new domain list to Cloud (${createRes.status}): ${safeParseGoogleError(errText)}`
      );
    }
  }

  return jsonResponse({
    ok: true,
    domains: cleanDomains,
    updatedAt,
    source: 'cloud',
  });
}

/**
 * POST /api/monitor/inspect
 * Mengumpulkan seluruh data live (HTTP, Security Headers, DNS, SPF/DMARC, SSL CT, RDAP, IP/ASN) untuk 1 domain.
 */
async function handleInspectDomain(request) {
  enforceRateLimit(request, 'monitor_inspect', 45, 60 * 1000);
  const body = await parseJsonBodyBounded(request, 8 * 1024);

  const rawDomain = typeof body?.domain === 'string' ? body.domain.trim() : '';
  if (!rawDomain) {
    throw new HttpError(400, 'Domain parameter is required.');
  }

  try {
    const report = await inspectDomainFull(rawDomain);
    return jsonResponse({ ok: true, report });
  } catch (err) {
    throw new HttpError(400, err?.message || 'Failed to inspect domain.');
  }
}

/* ==========================================================================
 * Handler Infrastruktur Lokal & CCTV Push Webhook (/api/monitor/push & /api/monitor/infra)
 * ========================================================================== */

const VALID_INFRA_EVENTS = new Set([
  'routine',
  'server_down',
  'server_recovery',
  'cctv_stopped',
  'cctv_recovery',
  'manual',
  'startup',
]);

function roundNum(val, decimals = 1) {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

function sanitizeInfraServers(rawServers) {
  if (!Array.isArray(rawServers)) return [];
  const clean = [];
  for (const s of rawServers.slice(0, 50)) {
    const name = typeof s?.name === 'string' ? s.name.trim().slice(0, 80) : '';
    if (!name) continue;
    const rawStatus = String(s?.status || '').toUpperCase();
    const status = rawStatus === 'UP' || rawStatus === 'ONLINE' ? 'UP' : 'DOWN';
    const lat = s?.latencyMs !== null && s?.latencyMs !== undefined ? roundNum(s.latencyMs, 1) : null;
    clean.push({
      name,
      // Zero-IP policy: local/LAN IPs are never stored or exposed to the web
      ip: null,
      status,
      latencyMs: lat !== null && lat >= 0 ? lat : null,
      downDuration: typeof s?.downDuration === 'string' && s.downDuration.trim() ? s.downDuration.trim().slice(0, 40) : null,
    });
  }
  return clean;
}

function sanitizeInfraCctv(rawCctv, includeDrives = true) {
  if (!rawCctv || typeof rawCctv !== 'object') return null;
  const rawStatus = String(rawCctv.status || '').toUpperCase();
  const status = rawStatus === 'RECORDING' ? 'RECORDING' : rawStatus === 'STOPPED' ? 'STOPPED' : 'UNKNOWN';

  const offlineDrives = Array.isArray(rawCctv.offlineDrives)
    ? rawCctv.offlineDrives
      .filter((d) => typeof d === 'string' && d.trim())
      .map((d) => d.trim().slice(0, 20))
      .slice(0, 20)
    : [];

  const base = {
    status,
    activeDrive: typeof rawCctv.activeDrive === 'string' && rawCctv.activeDrive.trim() ? rawCctv.activeDrive.trim().slice(0, 20) : '-',
    lastWrite: typeof rawCctv.lastWrite === 'string' && rawCctv.lastWrite.trim() ? rawCctv.lastWrite.trim().slice(0, 40) : null,
    idleMinutes: rawCctv.idleMinutes !== null && rawCctv.idleMinutes !== undefined ? roundNum(rawCctv.idleMinutes, 1) : null,
    stopDuration: typeof rawCctv.stopDuration === 'string' && rawCctv.stopDuration.trim() ? rawCctv.stopDuration.trim().slice(0, 40) : null,
    totalFreeGb: rawCctv.totalFreeGb !== null && rawCctv.totalFreeGb !== undefined ? roundNum(rawCctv.totalFreeGb, 1) : null,
    totalCapacityGb: rawCctv.totalCapacityGb !== null && rawCctv.totalCapacityGb !== undefined ? roundNum(rawCctv.totalCapacityGb, 1) : null,
    offlineDrives,
  };

  if (includeDrives && Array.isArray(rawCctv.drives)) {
    base.drives = rawCctv.drives.slice(0, 24).map((d) => {
      const totalGb = d?.totalGb !== null && d?.totalGb !== undefined ? roundNum(d.totalGb, 1) : null;
      const freeGb = d?.freeGb !== null && d?.freeGb !== undefined ? roundNum(d.freeGb, 1) : null;
      const usedGb =
        d?.usedGb !== null && d?.usedGb !== undefined
          ? roundNum(d.usedGb, 1)
          : totalGb !== null && freeGb !== null
            ? roundNum(Math.max(0, totalGb - freeGb), 1)
            : null;
      const freePct =
        d?.freePct !== null && d?.freePct !== undefined
          ? roundNum(d.freePct, 1)
          : totalGb && freeGb !== null
            ? roundNum((freeGb / totalGb) * 100, 1)
            : null;
      const usedPct =
        d?.usedPct !== null && d?.usedPct !== undefined
          ? roundNum(d.usedPct, 1)
          : freePct !== null
            ? roundNum(Math.max(0, 100 - freePct), 1)
            : null;

      return {
        drive: typeof d?.drive === 'string' ? d.drive.trim().slice(0, 20) : '-',
        online: Boolean(d?.online),
        freeGb,
        totalGb,
        usedGb,
        freePct,
        usedPct,
      };
    });
  }

  return base;
}

function sanitizeInfraSnapshot(raw, includeDrives = true) {
  const rawTs = raw?.timestamp ? new Date(raw.timestamp) : new Date();
  const validTs = Number.isNaN(rawTs.getTime()) ? new Date() : rawTs;
  const isoTs = validTs.toISOString();

  const servers = sanitizeInfraServers(raw?.servers);
  const cctv = sanitizeInfraCctv(raw?.cctv, includeDrives);

  const serversUp = servers.filter((s) => s.status === 'UP').length;
  const serversDown = servers.length - serversUp;
  const upLatencies = servers
    .filter((s) => s.status === 'UP' && s.latencyMs !== null)
    .map((s) => s.latencyMs);
  const avgLatencyMs =
    upLatencies.length > 0
      ? roundNum(upLatencies.reduce((acc, v) => acc + v, 0) / upLatencies.length, 1)
      : null;

  const rawEvent = typeof raw?.eventType === 'string' ? raw.eventType.trim().toLowerCase() : 'routine';
  const eventType = VALID_INFRA_EVENTS.has(rawEvent) ? rawEvent : 'routine';

  return {
    id:
      typeof raw?.id === 'string' && raw.id.trim()
        ? raw.id.trim().slice(0, 80)
        : `infra-${validTs.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
    source: typeof raw?.source === 'string' && raw.source.trim() ? raw.source.trim().slice(0, 60) : 'Local Monitor Agent',
    timestamp: isoTs,
    eventType,
    eventMessage:
      typeof raw?.eventMessage === 'string' && raw.eventMessage.trim()
        ? redactIpAddressesInText(raw.eventMessage.trim().slice(0, 240))
        : null,
    botUptime: typeof raw?.botUptime === 'string' && raw.botUptime.trim() ? raw.botUptime.trim().slice(0, 40) : null,
    serversTotal: servers.length,
    serversUp,
    serversDown,
    avgLatencyMs,
    servers,
    cctv,
  };
}

function redactIpAddressesInText(text) {
  if (typeof text !== 'string') return text;
  return text.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP redacted]');
}

function normalizeDriveKey(drive) {
  return String(drive || '').trim().replace(/\\+$/, '').toUpperCase().slice(0, 20);
}

function sanitizeInfraSettings(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const dedupeStrings = (arr, max, transform = (s) => s) => {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      if (typeof item !== 'string') continue;
      const val = transform(item.trim().slice(0, 80));
      if (!val || seen.has(val)) continue;
      seen.add(val);
      out.push(val);
      if (out.length >= max) break;
    }
    return out;
  };

  const hiddenServers = dedupeStrings(obj.hiddenServers, 50);
  const maintenanceServers = dedupeStrings(obj.maintenanceServers, 50);
  const hiddenDrives = dedupeStrings(obj.hiddenDrives, 24, normalizeDriveKey);
  const autoHideOfflineDrives = Boolean(obj.autoHideOfflineDrives);

  const maintenanceNotes = {};
  if (obj.maintenanceNotes && typeof obj.maintenanceNotes === 'object') {
    for (const [k, v] of Object.entries(obj.maintenanceNotes)) {
      const key = String(k || '').trim().slice(0, 80);
      const val = typeof v === 'string' ? v.trim().slice(0, 140) : '';
      if (key && val && maintenanceServers.includes(key)) {
        maintenanceNotes[key] = val;
      }
    }
  }

  return {
    hiddenServers,
    maintenanceServers,
    maintenanceNotes,
    hiddenDrives,
    autoHideOfflineDrives,
  };
}

/**
 * Menghapus seluruh IP internal / publik serta item yang disembunyikan admin (hiddenServers & hiddenDrives)
 * dari payload infrastruktur saat diakses publik (Non-Editor) agar tidak bocor di UI maupun DevTools.
 */
function maskInfraSnapshotForPublic(snapshot, settings = null) {
  if (!snapshot || typeof snapshot !== 'object') return null;

  const hiddenSrvSet = new Set(settings?.hiddenServers || []);
  const maintSrvSet = new Set(settings?.maintenanceServers || []);
  const hiddenDriveSet = new Set((settings?.hiddenDrives || []).map(normalizeDriveKey));
  const autoHideOffline = Boolean(settings?.autoHideOfflineDrives);

  const visibleServers = Array.isArray(snapshot.servers)
    ? snapshot.servers
      .filter((s) => !hiddenSrvSet.has(s.name))
      .map((s) => ({
        ...s,
        ip: null,
        maintenance: maintSrvSet.has(s.name),
      }))
    : [];

  const serversUp = visibleServers.filter((s) => s.status === 'UP').length;
  const serversDown = visibleServers.filter((s) => s.status === 'DOWN' && !s.maintenance).length;
  const upLatencies = visibleServers
    .filter((s) => s.status === 'UP' && s.latencyMs !== null)
    .map((s) => s.latencyMs);
  const avgLatencyMs =
    upLatencies.length > 0
      ? roundNum(upLatencies.reduce((acc, v) => acc + v, 0) / upLatencies.length, 1)
      : null;

  let safeCctv = snapshot.cctv ? { ...snapshot.cctv } : null;
  if (safeCctv) {
    if (Array.isArray(safeCctv.drives)) {
      safeCctv.drives = safeCctv.drives.filter((d) => {
        const key = normalizeDriveKey(d.drive);
        if (hiddenDriveSet.has(key)) return false;
        if (autoHideOffline && !d.online) return false;
        return true;
      });
    }
    if (Array.isArray(safeCctv.offlineDrives)) {
      safeCctv.offlineDrives = safeCctv.offlineDrives.filter((d) => {
        const key = normalizeDriveKey(d);
        if (hiddenDriveSet.has(key)) return false;
        if (autoHideOffline) return false;
        return true;
      });
    }
  }

  return {
    ...snapshot,
    eventMessage: snapshot.eventMessage ? redactIpAddressesInText(snapshot.eventMessage) : null,
    serversTotal: visibleServers.length,
    serversUp,
    serversDown,
    avgLatencyMs,
    servers: visibleServers,
    cctv: safeCctv,
  };
}

function isInfraIncidentSnapshot(snapshot) {
  if (!snapshot) return false;
  return (
    snapshot.eventType === 'server_down' ||
    snapshot.eventType === 'server_recovery' ||
    snapshot.eventType === 'cctv_stopped' ||
    snapshot.eventType === 'cctv_recovery' ||
    (snapshot.serversDown || 0) > 0 ||
    snapshot.cctv?.status === 'STOPPED'
  );
}

function sanitizeInfraDailyRollups(rawRollups) {
  if (!Array.isArray(rawRollups)) return [];
  const byDate = new Map();
  for (const item of rawRollups) {
    const date = typeof item?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : null;
    if (!date) continue;
    const samples = Math.max(0, Math.round(Number(item.samples) || 0));
    if (samples <= 0) continue;

    const servers = {};
    if (item.servers && typeof item.servers === 'object') {
      for (const [srvNameRaw, stat] of Object.entries(item.servers)) {
        const srvName = String(srvNameRaw || '').trim().slice(0, 80);
        if (!srvName || !stat || typeof stat !== 'object') continue;
        const checks = Math.max(0, Math.round(Number(stat.checks) || 0));
        if (checks <= 0) continue;
        servers[srvName] = {
          checks,
          up: Math.max(0, Math.round(Number(stat.up) || 0)),
          down: Math.max(0, Math.round(Number(stat.down) || 0)),
          latencySum: roundNum(Math.max(0, Number(stat.latencySum) || 0), 1) ?? 0,
          latencyCount: Math.max(0, Math.round(Number(stat.latencyCount) || 0)),
          minLatencyMs:
            stat.minLatencyMs !== null && stat.minLatencyMs !== undefined
              ? roundNum(Math.max(0, Number(stat.minLatencyMs)), 1)
              : null,
          maxLatencyMs: roundNum(Math.max(0, Number(stat.maxLatencyMs) || 0), 1) ?? 0,
        };
      }
    }

    byDate.set(date, {
      date,
      samples,
      incidents: Math.max(0, Math.round(Number(item.incidents) || 0)),
      cctvChecks: Math.max(0, Math.round(Number(item.cctvChecks) || 0)),
      cctvRecording: Math.max(0, Math.round(Number(item.cctvRecording) || 0)),
      cctvFreeGbSum: roundNum(Math.max(0, Number(item.cctvFreeGbSum) || 0), 1) ?? 0,
      cctvFreeGbCount: Math.max(0, Math.round(Number(item.cctvFreeGbCount) || 0)),
      cctvMinFreeGb:
        item.cctvMinFreeGb !== null && item.cctvMinFreeGb !== undefined
          ? roundNum(Math.max(0, Number(item.cctvMinFreeGb)), 1)
          : null,
      cctvTotalCapacityGb:
        item.cctvTotalCapacityGb !== null && item.cctvTotalCapacityGb !== undefined
          ? roundNum(Math.max(0, Number(item.cctvTotalCapacityGb)), 1)
          : null,
      servers,
    });
  }

  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-MAX_CLOUD_INFRA_ROLLUP_DAYS);
}

function foldInfraSnapshotsIntoRollups(existingRollups, snapshots) {
  const byDate = new Map();
  for (const r of sanitizeInfraDailyRollups(existingRollups)) {
    byDate.set(r.date, {
      ...r,
      servers: Object.fromEntries(Object.entries(r.servers).map(([k, v]) => [k, { ...v }])),
    });
  }

  for (const snap of snapshots || []) {
    const dateKey = toRollupDateKey(snap?.timestamp);
    if (!dateKey) continue;

    let day = byDate.get(dateKey);
    if (!day) {
      day = {
        date: dateKey,
        samples: 0,
        incidents: 0,
        cctvChecks: 0,
        cctvRecording: 0,
        cctvFreeGbSum: 0,
        cctvFreeGbCount: 0,
        cctvMinFreeGb: null,
        cctvTotalCapacityGb: null,
        servers: {},
      };
      byDate.set(dateKey, day);
    }

    day.samples += 1;
    if (
      snap.eventType === 'cctv_stopped' ||
      (snap.serversDown || 0) > 0 ||
      snap.cctv?.status === 'STOPPED'
    ) {
      day.incidents += 1;
    }

    if (snap.cctv?.status === 'RECORDING' || snap.cctv?.status === 'STOPPED') {
      day.cctvChecks += 1;
      if (snap.cctv.status === 'RECORDING') day.cctvRecording += 1;
    }
    if (snap.cctv?.totalFreeGb !== null && snap.cctv?.totalFreeGb !== undefined) {
      const freeGb = Number(snap.cctv.totalFreeGb);
      if (Number.isFinite(freeGb) && freeGb >= 0) {
        day.cctvFreeGbSum = roundNum(day.cctvFreeGbSum + freeGb, 1) ?? day.cctvFreeGbSum;
        day.cctvFreeGbCount += 1;
        day.cctvMinFreeGb =
          day.cctvMinFreeGb === null ? roundNum(freeGb, 1) : roundNum(Math.min(day.cctvMinFreeGb, freeGb), 1);
      }
    }
    if (snap.cctv?.totalCapacityGb !== null && snap.cctv?.totalCapacityGb !== undefined) {
      const cap = roundNum(snap.cctv.totalCapacityGb, 1);
      if (cap !== null && cap > 0) day.cctvTotalCapacityGb = cap;
    }

    for (const s of snap.servers || []) {
      if (!s?.name) continue;
      let st = day.servers[s.name];
      if (!st) {
        st = {
          checks: 0,
          up: 0,
          down: 0,
          latencySum: 0,
          latencyCount: 0,
          minLatencyMs: null,
          maxLatencyMs: 0,
        };
        day.servers[s.name] = st;
      }
      st.checks += 1;
      if (s.status === 'UP') st.up += 1;
      else st.down += 1;
      if (s.latencyMs !== null && s.latencyMs !== undefined && Number.isFinite(Number(s.latencyMs))) {
        const lat = roundNum(Math.max(0, Number(s.latencyMs)), 1);
        if (lat !== null) {
          st.latencySum = roundNum(st.latencySum + lat, 1) ?? st.latencySum;
          st.latencyCount += 1;
          st.minLatencyMs = st.minLatencyMs === null ? lat : Math.min(st.minLatencyMs, lat);
          st.maxLatencyMs = Math.max(st.maxLatencyMs, lat);
        }
      }
    }
  }

  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-MAX_CLOUD_INFRA_ROLLUP_DAYS);
}

function maskInfraDailyRollupForPublic(rollup, settings = null) {
  if (!rollup || typeof rollup !== 'object') return null;
  const hiddenSrvSet = new Set(settings?.hiddenServers || []);
  const servers = {};
  for (const [name, stat] of Object.entries(rollup.servers || {})) {
    if (hiddenSrvSet.has(name)) continue;
    servers[name] = stat;
  }
  return {
    ...rollup,
    servers,
  };
}

/**
 * POST /api/monitor/push
 * Endpoint Push Webhook satu arah (Outbound HTTPS) dari agen lokal (Server CCTV / Router Monitor).
 * Tiered Storage v2:
 *   Tier 1: Raw 5-min history (cap 2500)
 *   Tier 2: Daily Rollup Archive (cap 730 days / 2 years)
 *   Tier 3: Dedicated Incident Archive (cap 600 events)
 */
async function handlePushInfraTelemetry(request, env) {
  enforceRateLimit(request, 'monitor_push', 60, 60 * 1000);
  await requirePushAuth(request, env);

  const body = await parseJsonBodyBounded(request, MAX_PUSH_BODY_BYTES);

  if (!body || typeof body !== 'object') {
    throw new HttpError(400, 'Infrastructure telemetry payload cannot be empty.');
  }

  const latestSnapshot = sanitizeInfraSnapshot(body, true);
  if (latestSnapshot.servers.length === 0 && !latestSnapshot.cctv) {
    throw new HttpError(400, 'Payload must include at least `servers` or `cctv` telemetry.');
  }

  // Versi ringkas untuk history time-series (tanpa daftar drives lengkap agar file Cloud tetap ringan)
  const historyEntry = {
    ...latestSnapshot,
    cctv: latestSnapshot.cctv
      ? {
        status: latestSnapshot.cctv.status,
        activeDrive: latestSnapshot.cctv.activeDrive,
        lastWrite: latestSnapshot.cctv.lastWrite,
        idleMinutes: latestSnapshot.cctv.idleMinutes,
        stopDuration: latestSnapshot.cctv.stopDuration,
        totalFreeGb: latestSnapshot.cctv.totalFreeGb,
        totalCapacityGb: latestSnapshot.cctv.totalCapacityGb,
        offlineDrives: latestSnapshot.cctv.offlineDrives,
      }
      : null,
  };

  const rootFolderId = getRootFolderId(env);
  const accessToken = await getGoogleAccessToken(env);
  const { data } = await readHiddenJsonFromDrive(accessToken, rootFolderId, MONITOR_INFRA_FILENAME);

  const existingHistory = Array.isArray(data?.history)
    ? data.history.map((item) => sanitizeInfraSnapshot(item, false))
    : [];
  const mergedMap = new Map();
  for (const item of existingHistory) {
    if (item?.id) mergedMap.set(item.id, item);
  }
  const isNewEntry = !mergedMap.has(historyEntry.id);
  mergedMap.set(historyEntry.id, historyEntry);

  const mergedHistory = Array.from(mergedMap.values())
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, MAX_CLOUD_INFRA_HISTORY);

  // Tier 2: Bootstrap dailyRollups from existing v1 history if migrating, then fold new entry
  const baseRollups =
    Array.isArray(data?.dailyRollups) && data.dailyRollups.length > 0
      ? sanitizeInfraDailyRollups(data.dailyRollups)
      : foldInfraSnapshotsIntoRollups([], existingHistory);
  const nextRollups = isNewEntry
    ? foldInfraSnapshotsIntoRollups(baseRollups, [historyEntry])
    : baseRollups;

  // Tier 3: Dedicated Incident Archive (persists incidents for months/years)
  const baseIncidents =
    Array.isArray(data?.incidents) && data.incidents.length > 0
      ? data.incidents.map((item) => sanitizeInfraSnapshot(item, false))
      : existingHistory.filter(isInfraIncidentSnapshot);
  const incidentMap = new Map();
  for (const inc of baseIncidents) {
    if (inc?.id) incidentMap.set(inc.id, inc);
  }
  if (isInfraIncidentSnapshot(historyEntry)) {
    incidentMap.set(historyEntry.id, historyEntry);
  }
  const nextIncidents = Array.from(incidentMap.values())
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, MAX_CLOUD_INFRA_INCIDENTS);

  const existingSettings = sanitizeInfraSettings(data?.settings);
  const updatedAt = new Date().toISOString();
  await writeHiddenJsonToDrive(accessToken, rootFolderId, MONITOR_INFRA_FILENAME, {
    version: 2,
    updatedAt,
    settings: existingSettings,
    latest: latestSnapshot,
    history: mergedHistory,
    dailyRollups: nextRollups,
    incidents: nextIncidents,
  });

  return jsonResponse({
    ok: true,
    receivedAt: updatedAt,
    id: latestSnapshot.id,
    eventType: latestSnapshot.eventType,
    serversUp: latestSnapshot.serversUp,
    serversDown: latestSnapshot.serversDown,
    cctvStatus: latestSnapshot.cctv?.status || null,
    totalHistory: mergedHistory.length,
    rollupDays: nextRollups.length,
    incidentCount: nextIncidents.length,
  });
}

/**
 * GET /api/monitor/infra?from=YYYY-MM-DD&to=YYYY-MM-DD&sort=desc|asc
 * Mengambil status live, raw history, 2-year daily rollups, dan incident archive.
 * KEAMANAN: Zero-IP & menyembunyikan hiddenServers/hiddenDrives bila bukan Editor Mode.
 */
async function handleGetInfraTelemetry(request, env) {
  const url = new URL(request.url);
  const fromParam = url.searchParams.get('from')?.trim() || '';
  const toParam = url.searchParams.get('to')?.trim() || '';
  const sortDir = url.searchParams.get('sort') === 'asc' ? 'asc' : 'desc';

  const editorAuthed = await isEditorAuthenticated(request, env);
  const rootFolderId = getRootFolderId(env);
  const accessToken = await getGoogleAccessToken(env);
  const { data, modifiedTime } = await readHiddenJsonFromDrive(
    accessToken,
    rootFolderId,
    MONITOR_INFRA_FILENAME
  );

  const settings = sanitizeInfraSettings(data?.settings);
  const rawLatest = data?.latest ? sanitizeInfraSnapshot(data.latest, true) : null;
  const allHistory = Array.isArray(data?.history)
    ? data.history.map((item) => sanitizeInfraSnapshot(item, false))
    : [];
  const allRollups =
    Array.isArray(data?.dailyRollups) && data.dailyRollups.length > 0
      ? sanitizeInfraDailyRollups(data.dailyRollups)
      : foldInfraSnapshotsIntoRollups([], allHistory);
  const allIncidents =
    Array.isArray(data?.incidents) && data.incidents.length > 0
      ? data.incidents.map((item) => sanitizeInfraSnapshot(item, false))
      : allHistory.filter(isInfraIncidentSnapshot).slice(0, MAX_CLOUD_INFRA_INCIDENTS);

  let history = allHistory;
  let dailyRollups = allRollups;
  let incidents = allIncidents;

  if (fromParam) {
    const fromMs = new Date(`${fromParam}T00:00:00.000Z`).getTime();
    if (!Number.isNaN(fromMs)) {
      history = history.filter((r) => new Date(r.timestamp).getTime() >= fromMs);
      incidents = incidents.filter((r) => new Date(r.timestamp).getTime() >= fromMs);
    }
    dailyRollups = dailyRollups.filter((d) => d.date >= fromParam);
  }
  if (toParam) {
    const toMs = new Date(`${toParam}T23:59:59.999Z`).getTime();
    if (!Number.isNaN(toMs)) {
      history = history.filter((r) => new Date(r.timestamp).getTime() <= toMs);
      incidents = incidents.filter((r) => new Date(r.timestamp).getTime() <= toMs);
    }
    dailyRollups = dailyRollups.filter((d) => d.date <= toParam);
  }

  history.sort((a, b) => {
    const diff = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
    return sortDir === 'asc' ? diff : -diff;
  });

  const lastPushAt = rawLatest?.timestamp || data?.updatedAt || modifiedTime || null;
  const staleMinutes = lastPushAt
    ? Math.max(0, Math.round((Date.now() - new Date(lastPushAt).getTime()) / 60000))
    : null;
  const agentOnline = staleMinutes !== null && staleMinutes <= AGENT_STALE_THRESHOLD_MINUTES;

  const safeLatest = editorAuthed ? rawLatest : maskInfraSnapshotForPublic(rawLatest, settings);
  const safeHistory = editorAuthed
    ? history
    : history.map((item) => maskInfraSnapshotForPublic(item, settings));
  const safeRollups = editorAuthed
    ? dailyRollups
    : dailyRollups.map((item) => maskInfraDailyRollupForPublic(item, settings));
  const safeIncidents = editorAuthed
    ? incidents
    : incidents.map((item) => maskInfraSnapshotForPublic(item, settings));

  return jsonResponse({
    ok: true,
    isEditor: editorAuthed,
    updatedAt: data?.updatedAt || modifiedTime || null,
    lastPushAt,
    staleMinutes,
    staleThresholdMinutes: AGENT_STALE_THRESHOLD_MINUTES,
    agentOnline,
    settings,
    latest: safeLatest,
    totalHistory: safeHistory.length,
    history: safeHistory,
    dailyRollups: safeRollups,
    incidents: safeIncidents,
    storage: {
      tier: 'hybrid_rollup_v2',
      rawCount: allHistory.length,
      rawCap: MAX_CLOUD_INFRA_HISTORY,
      rollupDays: allRollups.length,
      rollupCapDays: MAX_CLOUD_INFRA_ROLLUP_DAYS,
      incidentCount: allIncidents.length,
      incidentCap: MAX_CLOUD_INFRA_INCIDENTS,
      oldestRollupDate: allRollups[0]?.date || null,
    },
  });
}

/**
 * PUT /api/monitor/infra/settings (Protected by Admin PIN Bearer Token)
 * Menyimpan pengaturan Hide Server, Maintenance Mode Server, dan Hide Drive Offline di Cloud.
 */
async function handleSaveInfraSettings(request, env) {
  await requireEditorAuth(request, env);

  const body = await parseJsonBodyBounded(request, 64 * 1024);

  const nextSettings = sanitizeInfraSettings(body?.settings ?? body);
  const rootFolderId = getRootFolderId(env);
  const accessToken = await getGoogleAccessToken(env);
  const { data } = await readHiddenJsonFromDrive(accessToken, rootFolderId, MONITOR_INFRA_FILENAME);

  const updatedAt = new Date().toISOString();
  await writeHiddenJsonToDrive(accessToken, rootFolderId, MONITOR_INFRA_FILENAME, {
    version: 2,
    updatedAt,
    settings: nextSettings,
    latest: data?.latest || null,
    history: Array.isArray(data?.history) ? data.history : [],
    dailyRollups: Array.isArray(data?.dailyRollups) ? data.dailyRollups : [],
    incidents: Array.isArray(data?.incidents) ? data.incidents : [],
  });

  return jsonResponse({
    ok: true,
    settings: nextSettings,
    updatedAt,
  });
}

/**
 * DELETE /api/monitor/infra (Protected by Admin PIN Bearer Token)
 * Menghapus log telemetri infrastruktur & CCTV di Cloud (tetap mempertahankan pengaturan Hide/Maintenance).
 */
async function handleClearInfraTelemetry(request, env) {
  await requireEditorAuth(request, env);
  const rootFolderId = getRootFolderId(env);
  const accessToken = await getGoogleAccessToken(env);
  const { data } = await readHiddenJsonFromDrive(accessToken, rootFolderId, MONITOR_INFRA_FILENAME);
  const existingSettings = sanitizeInfraSettings(data?.settings);
  const updatedAt = new Date().toISOString();
  await writeHiddenJsonToDrive(accessToken, rootFolderId, MONITOR_INFRA_FILENAME, {
    version: 2,
    updatedAt,
    settings: existingSettings,
    latest: null,
    history: [],
    dailyRollups: [],
    incidents: [],
  });
  return jsonResponse({ ok: true, totalHistory: 0, rollupDays: 0, incidentCount: 0, updatedAt });
}

/**
 * GET /api/health
 * Memeriksa kesiapan variabel environment tanpa membocorkan nilai rahasia.
 */
async function handleHealth(request, env) {
  const hasOAuth =
    Boolean(env.GOOGLE_CLIENT_ID?.trim()) &&
    Boolean(env.GOOGLE_CLIENT_SECRET?.trim()) &&
    Boolean(env.GOOGLE_REFRESH_TOKEN?.trim());
  const hasServiceAccount =
    Boolean(env.GOOGLE_CLIENT_EMAIL?.trim()) &&
    Boolean(env.GOOGLE_PRIVATE_KEY?.includes('PRIVATE KEY'));

  const ready =
    (hasOAuth || hasServiceAccount) &&
    isValidDriveId(env.GOOGLE_ROOT_FOLDER_ID?.trim()) &&
    Boolean(env.ADMIN_PIN && String(env.ADMIN_PIN).trim().length > 0);

  // Detail konfigurasi internal hanya ditampilkan bila caller terautentikasi sebagai Editor
  const editorAuthed = await isEditorAuthenticated(request, env);
  if (editorAuthed) {
    return jsonResponse(
      {
        ok: ready,
        status: ready ? 'healthy' : 'degraded',
        checks: {
          authMode: hasOAuth ? 'oauth_refresh_token' : hasServiceAccount ? 'service_account' : 'unconfigured',
          GOOGLE_AUTH_CONFIGURED: hasOAuth || hasServiceAccount,
          GOOGLE_ROOT_FOLDER_ID: isValidDriveId(env.GOOGLE_ROOT_FOLDER_ID?.trim()),
          ADMIN_PIN: Boolean(env.ADMIN_PIN && String(env.ADMIN_PIN).trim().length > 0),
        },
      },
      ready ? 200 : 503
    );
  }

  return jsonResponse({ ok: ready, status: ready ? 'healthy' : 'degraded' }, ready ? 200 : 503);
}

/* ==========================================================================
 * Entrypoint Cloudflare Pages Functions
 * ========================================================================== */

export async function onRequest(context) {
  const { request, env, params } = context;
  const method = request.method.toUpperCase();

  // Preflight CORS ketat (hanya izinkan same-origin agar tidak terbuka untuk origin sembarangan)
  if (method === 'OPTIONS') {
    const selfOrigin = new URL(request.url).origin;
    const reqOrigin = request.headers.get('Origin');
    const allowOrigin = reqOrigin && reqOrigin === selfOrigin ? reqOrigin : selfOrigin;
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': allowOrigin,
        Vary: 'Origin',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Monitor-Key',
        'Access-Control-Max-Age': '86400',
      },
    });
  }

  const segments = Array.isArray(params.route)
    ? params.route.filter(Boolean)
    : typeof params.route === 'string'
      ? params.route.split('/').filter(Boolean)
      : [];

  try {
    // GET /api/health
    if (segments.length === 1 && segments[0] === 'health' && method === 'GET') {
      return await handleHealth(request, env);
    }

    // GET /api/files
    if (segments.length === 1 && segments[0] === 'files' && method === 'GET') {
      return await handleListFiles(request, env);
    }

    // DELETE /api/files/:id
    if (segments.length === 2 && segments[0] === 'files' && method === 'DELETE') {
      return await handleDeleteItem(request, env, segments[1]);
    }

    // Alias: DELETE atau POST /api/delete
    if (segments.length === 1 && segments[0] === 'delete' && (method === 'DELETE' || method === 'POST')) {
      return await handleDeleteItem(request, env, null);
    }

    // POST /api/auth
    if (segments.length === 1 && segments[0] === 'auth' && method === 'POST') {
      return await handleAuth(request, env);
    }

    // POST /api/upload-init
    if (segments.length === 1 && segments[0] === 'upload-init' && method === 'POST') {
      return await handleUploadInit(request, env);
    }

    // POST /api/folders
    if (segments.length === 1 && segments[0] === 'folders' && method === 'POST') {
      return await handleCreateFolder(request, env);
    }

    // GET /api/monitor/domains
    if (segments.length === 2 && segments[0] === 'monitor' && segments[1] === 'domains' && method === 'GET') {
      return await handleGetMonitorDomains(env);
    }

    // PUT /api/monitor/domains
    if (segments.length === 2 && segments[0] === 'monitor' && segments[1] === 'domains' && method === 'PUT') {
      return await handleSaveMonitorDomains(request, env);
    }

    // POST /api/monitor/inspect
    if (segments.length === 2 && segments[0] === 'monitor' && segments[1] === 'inspect' && method === 'POST') {
      return await handleInspectDomain(request);
    }

    // GET /api/monitor/history
    if (segments.length === 2 && segments[0] === 'monitor' && segments[1] === 'history' && method === 'GET') {
      return await handleGetMonitorHistory(request, env);
    }

    // POST /api/monitor/history
    if (segments.length === 2 && segments[0] === 'monitor' && segments[1] === 'history' && method === 'POST') {
      return await handleAppendMonitorHistory(request, env);
    }

    // DELETE /api/monitor/history
    if (segments.length === 2 && segments[0] === 'monitor' && segments[1] === 'history' && method === 'DELETE') {
      return await handleClearMonitorHistory(request, env);
    }

    // POST /api/monitor/push (Outbound Webhook dari Agen Lokal CCTV/Router)
    if (segments.length === 2 && segments[0] === 'monitor' && segments[1] === 'push' && method === 'POST') {
      return await handlePushInfraTelemetry(request, env);
    }

    // GET /api/monitor/infra (Status Live & Riwayat Infrastruktur + Server-side IP Masking)
    if (segments.length === 2 && segments[0] === 'monitor' && segments[1] === 'infra' && method === 'GET') {
      return await handleGetInfraTelemetry(request, env);
    }

    // DELETE /api/monitor/infra (Reset Riwayat Infrastruktur — Editor Only)
    if (segments.length === 2 && segments[0] === 'monitor' && segments[1] === 'infra' && method === 'DELETE') {
      return await handleClearInfraTelemetry(request, env);
    }

    // PUT /api/monitor/infra/settings (Hide Server, Maintenance Mode, Hide Drive — Editor Only)
    if (
      segments.length === 3 &&
      segments[0] === 'monitor' &&
      segments[1] === 'infra' &&
      segments[2] === 'settings' &&
      method === 'PUT'
    ) {
      return await handleSaveInfraSettings(request, env);
    }

    return jsonResponse(
      {
        ok: false,
        error: `Endpoint not found: ${method} /api/${segments.join('/')}`,
      },
      404
    );
  } catch (err) {
    if (err instanceof HttpError) {
      const extraHeaders =
        err.status === 429 && err.details?.retryAfterSec
          ? { 'Retry-After': String(err.details.retryAfterSec) }
          : {};
      return jsonResponse({ ok: false, error: err.message, details: err.details }, err.status, extraHeaders);
    }
    console.error('[Abyakta API Unhandled Error]', err);
    return jsonResponse(
      {
        ok: false,
        error: err?.message || 'An internal server error occurred.',
      },
      500
    );
  }
}

