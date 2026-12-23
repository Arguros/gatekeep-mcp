// Cryptographic helpers built strictly on Web Crypto (CSPRNG + SHA-256 + timingSafeEqual).

const encoder = new TextEncoder();

/**
 * Generate a URL-safe random token using crypto.getRandomValues.
 * @param {number} bytes
 * @returns {string}
 */
export function randomHex(bytes = 24) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  let out = "";
  for (let i = 0; i < buf.length; i++) {
    out += buf[i].toString(16).padStart(2, "0");
  }
  return out;
}

/**
 * Generate a new API key with prefix `gk_live_`.
 * @returns {{ raw: string, prefix: string }}
 */
export function generateApiKey() {
  const raw = `gk_live_${randomHex(20)}`;
  return { raw, prefix: raw.slice(0, 14) };
}

/**
 * Generate a short prefixed ID (non-secret identifier).
 * @param {string} prefix
 * @returns {string}
 */
export function generateId(prefix) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

/**
 * SHA-256 digest returned as lowercase hex.
 * @param {string} input
 * @returns {Promise<string>}
 */
export async function sha256Hex(input) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(input));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Constant-time string equality by hashing both sides to fixed 32-byte SHA-256 digests.
 * @param {string} a
 * @param {string} b
 * @returns {Promise<boolean>}
 */
export async function safeEqual(a, b) {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(ha, hb);
}

/**
 * Compute tamper-evident audit chain hash.
 * @param {string} prevHash
 * @param {number} ts
 * @param {string} eventType
 * @param {string} refId
 * @param {string} summary
 * @returns {Promise<string>}
 */
export async function computeAuditHash(prevHash, ts, eventType, refId, summary) {
  return sha256Hex(`${prevHash}|${ts}|${eventType}|${refId}|${summary}`);
}

/**
 * Escape HTML special characters for safe server-side rendering.
 * @param {unknown} val
 * @returns {string}
 */
export function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Return YYYY-MM and YYYY-MM-DD in UTC.
 * @param {number} [nowMs]
 */
export function utcPeriods(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  const nextMonth = new Date(Date.UTC(y, d.getUTCMonth() + 1, 1));
  return {
    month: `${y}-${m}`,
    day: `${y}-${m}-${day}`,
    nextMonthIso: nextMonth.toISOString(),
  };
}
