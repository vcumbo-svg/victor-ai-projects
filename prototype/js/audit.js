// audit.js
// Append-only audit log for override actions, with a running hash chain to make
// tampering evident. Also provides filtering and CSV/JSON export.
//
// This module is environment-agnostic: hashing uses Web Crypto (`crypto.subtle`)
// which is present in modern browsers and in Node 18+ (via node:crypto webcrypto),
// so the same code path is exercised by the browser app and the Node tests.

const GENESIS_HASH = '0'.repeat(64);

/** Fields that participate in the hash. Order is fixed and canonical. */
const HASHED_FIELDS = [
  'seq',
  'timestamp',
  'actorName',
  'actorRole',
  'action',
  'routeId',
  'asset',
  'reason',
  'status',
  'requestId',
];

async function getSubtle() {
  if (globalThis.crypto && globalThis.crypto.subtle) return globalThis.crypto.subtle;
  // Node fallback (browsers never reach this branch).
  const nodeCrypto = await import('node:crypto');
  return nodeCrypto.webcrypto.subtle;
}

/** Canonical string used as the hash input for an event. */
export function canonicalString(event, prevHash) {
  const parts = HASHED_FIELDS.map((f) => `${f}=${event[f] ?? ''}`);
  parts.push(`prevHash=${prevHash}`);
  return parts.join('|');
}

/** Compute the SHA-256 hex digest for an event given the previous hash. */
export async function computeHash(event, prevHash) {
  const subtle = await getSubtle();
  const data = new TextEncoder().encode(canonicalString(event, prevHash));
  const digest = await subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Append a new event to `log`, returning a NEW array. The input log is never
 * mutated in place (append-only), and the caller keeps no way to edit prior
 * rows. `data` supplies the human fields; seq/timestamp/hash are derived.
 */
export async function appendEvent(log, data, now = new Date()) {
  const prev = log[log.length - 1];
  const prevHash = prev ? prev.hash : GENESIS_HASH;
  const event = {
    seq: (prev ? prev.seq : 0) + 1,
    timestamp: (data.timestamp ? new Date(data.timestamp) : now).toISOString(),
    actorName: data.actorName || '',
    actorRole: data.actorRole || '',
    action: data.action || '',
    routeId: data.routeId || '',
    asset: data.asset || '',
    reason: data.reason || '',
    status: data.status || '',
    requestId: data.requestId || '',
  };
  event.prevHash = prevHash;
  event.hash = await computeHash(event, prevHash);
  return [...log, event];
}

/**
 * Verify the integrity of the whole chain. Returns
 * { valid, brokenAt } where brokenAt is the seq of the first bad row, or null.
 */
export async function verifyChain(log) {
  let prevHash = GENESIS_HASH;
  for (const event of log) {
    if (event.prevHash !== prevHash) {
      return { valid: false, brokenAt: event.seq, reason: 'prevHash mismatch' };
    }
    const expected = await computeHash(event, prevHash);
    if (expected !== event.hash) {
      return { valid: false, brokenAt: event.seq, reason: 'hash mismatch' };
    }
    prevHash = event.hash;
  }
  return { valid: true, brokenAt: null };
}

/**
 * Filter events. All filters are optional:
 *  - from / to: ISO date strings (inclusive by day)
 *  - actor: substring match on actor name (case-insensitive)
 *  - action: exact action id
 *  - route: substring match on routeId or asset (case-insensitive)
 *  - query: free-text match across actor, route, asset, reason
 */
export function filterEvents(log, filters = {}) {
  const { from, to, actor, action, route, query } = filters;
  const fromTs = from ? new Date(from + 'T00:00:00').getTime() : null;
  const toTs = to ? new Date(to + 'T23:59:59.999').getTime() : null;
  const actorLc = actor ? actor.toLowerCase() : null;
  const routeLc = route ? route.toLowerCase() : null;
  const queryLc = query ? query.toLowerCase() : null;

  return log.filter((e) => {
    const ts = new Date(e.timestamp).getTime();
    if (fromTs !== null && ts < fromTs) return false;
    if (toTs !== null && ts > toTs) return false;
    if (actorLc && !e.actorName.toLowerCase().includes(actorLc)) return false;
    if (action && e.action !== action) return false;
    if (routeLc && !(`${e.routeId} ${e.asset}`.toLowerCase().includes(routeLc))) return false;
    if (queryLc) {
      const hay = `${e.actorName} ${e.actorRole} ${e.action} ${e.routeId} ${e.asset} ${e.reason} ${e.status}`.toLowerCase();
      if (!hay.includes(queryLc)) return false;
    }
    return true;
  });
}

const CSV_COLUMNS = [
  'seq',
  'timestamp',
  'actorName',
  'actorRole',
  'action',
  'routeId',
  'asset',
  'reason',
  'status',
  'requestId',
  'prevHash',
  'hash',
];

function csvCell(value) {
  const s = String(value ?? '');
  if (/[",\n]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

/** Serialize events to CSV (RFC-4180-ish, quotes escaped). */
export function toCSV(log) {
  const header = CSV_COLUMNS.join(',');
  const rows = log.map((e) => CSV_COLUMNS.map((c) => csvCell(e[c])).join(','));
  return [header, ...rows].join('\n');
}

/** Serialize events to pretty JSON. */
export function toJSON(log) {
  return JSON.stringify(log, null, 2);
}

export { GENESIS_HASH };
