// D1 database operations for GateKeep MCP.
// All mutations are parameterized and race-condition free (atomic SQLite UPSERT/UPDATE/batch).

import {
  computeAuditHash,
  generateApiKey,
  generateId,
  randomHex,
  sha256Hex,
  utcPeriods,
} from "./crypto.js";

export const PLAN_LIMITS = {
  free: { label: "Free", price_usd: 0, monthly_gate_limit: 100, retention_days: 7 },
  indie: { label: "Indie", price_usd: 12, monthly_gate_limit: 2000, retention_days: 90 },
  team: { label: "Team", price_usd: 29, monthly_gate_limit: 1_000_000, retention_days: 365 },
};

/**
 * Resolve API key row from a raw `gk_live_...` key.
 * @param {D1Database} db
 * @param {string} rawKey
 */
export async function getApiKeyByRaw(db, rawKey) {
  if (!rawKey || !rawKey.startsWith("gk_live_") || rawKey.length < 24 || rawKey.length > 128) {
    return null;
  }
  const hash = await sha256Hex(rawKey);
  return db
    .prepare(
      `SELECT id, key_prefix, label, email, plan, monthly_gate_limit, retention_days,
              gates_used, billing_month, webhook_type, webhook_url,
              telegram_bot_token, telegram_chat_id, created_at, last_used_at
       FROM api_keys WHERE key_hash = ?`
    )
    .bind(hash)
    .first();
}

/**
 * Create a new Free API key and return the raw secret ONCE.
 * @param {D1Database} db
 * @param {{ label?: string, email?: string | null }} input
 */
export async function createApiKey(db, input = {}) {
  const { raw, prefix } = generateApiKey();
  const hash = await sha256Hex(raw);
  const id = generateId("key");
  const now = Date.now();
  const { month } = utcPeriods(now);
  const label = String(input.label || "default").trim().slice(0, 60) || "default";
  const email = input.email ? String(input.email).trim().slice(0, 120) : null;

  await db
    .prepare(
      `INSERT INTO api_keys
        (id, key_hash, key_prefix, label, email, plan, monthly_gate_limit, retention_days, gates_used, billing_month, created_at)
       VALUES (?, ?, ?, ?, ?, 'free', 100, 7, 0, ?, ?)`
    )
    .bind(id, hash, prefix, label, email, month, now)
    .run();

  return {
    id,
    api_key: raw,
    key_prefix: prefix,
    label,
    plan: "free",
    monthly_gate_limit: 100,
    retention_days: 7,
    billing_month: month,
  };
}

/**
 * Atomically roll over billing month if needed and consume 1 gate quota unit.
 * Returns { allowed: true, gates_used, monthly_gate_limit, gates_remaining, plan }
 * or { allowed: false, gates_used, monthly_gate_limit, plan, reset_at }.
 * @param {D1Database} db
 * @param {string} apiKeyId
 * @param {number} [nowMs]
 */
export async function consumeGateQuota(db, apiKeyId, nowMs = Date.now()) {
  const { month, nextMonthIso } = utcPeriods(nowMs);

  const rollover = db
    .prepare(
      `UPDATE api_keys
       SET gates_used = 0, billing_month = ?
       WHERE id = ? AND billing_month != ?`
    )
    .bind(month, apiKeyId, month);

  const increment = db
    .prepare(
      `UPDATE api_keys
       SET gates_used = gates_used + 1, last_used_at = ?
       WHERE id = ? AND billing_month = ? AND gates_used < monthly_gate_limit
       RETURNING gates_used, monthly_gate_limit, plan`
    )
    .bind(nowMs, apiKeyId, month);

  const results = await db.batch([rollover, increment]);
  const updated = results[1]?.results?.[0];
  if (updated) {
    return {
      allowed: true,
      plan: updated.plan,
      gates_used: updated.gates_used,
      monthly_gate_limit: updated.monthly_gate_limit,
      gates_remaining: Math.max(0, updated.monthly_gate_limit - updated.gates_used),
      reset_at: nextMonthIso,
    };
  }

  const current = await db
    .prepare(`SELECT gates_used, monthly_gate_limit, plan FROM api_keys WHERE id = ?`)
    .bind(apiKeyId)
    .first();

  return {
    allowed: false,
    plan: current?.plan || "free",
    gates_used: current?.gates_used ?? 100,
    monthly_gate_limit: current?.monthly_gate_limit ?? 100,
    gates_remaining: 0,
    reset_at: nextMonthIso,
  };
}

/**
 * Append a tamper-evident hash-chained audit log entry.
 * @param {D1Database} db
 * @param {string} apiKeyId
 * @param {string} eventType
 * @param {string} refId
 * @param {string} summary
 * @param {string} actor
 * @param {number} [nowMs]
 * @returns {Promise<string>} auditHash
 */
export async function appendAuditLog(db, apiKeyId, eventType, refId, summary, actor = "agent", nowMs = Date.now()) {
  const prev = await db
    .prepare(`SELECT audit_hash FROM audit_logs WHERE api_key_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`)
    .bind(apiKeyId)
    .first();
  const prevHash = prev?.audit_hash || "genesis";
  const cleanSummary = String(summary || "").slice(0, 200);
  const cleanRef = String(refId || "").slice(0, 120);
  const auditHash = await computeAuditHash(prevHash, nowMs, eventType, cleanRef, cleanSummary);
  await db
    .prepare(
      `INSERT INTO audit_logs (id, api_key_id, event_type, ref_id, summary, actor, audit_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(generateId("aud"), apiKeyId, eventType, cleanRef, cleanSummary, String(actor || "agent").slice(0, 60), auditHash, nowMs)
    .run();
  return auditHash;
}

/**
 * Create an approval request and store only the SHA-256 hash of its 1-click token.
 * @param {D1Database} db
 * @param {string} apiKeyId
 * @param {{
 *   summary: string,
 *   action: string,
 *   risk_level: "low" | "medium" | "high" | "critical",
 *   amount_usd?: number | null,
 *   ttl_seconds: number,
 *   metadata_json?: string | null,
 *   webhook_status: string
 * }} input
 */
export async function createApproval(db, apiKeyId, input) {
  const now = Date.now();
  const approvalId = generateId("apr");
  const rawToken = randomHex(24);
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = now + input.ttl_seconds * 1000;

  const auditHash = await appendAuditLog(
    db,
    apiKeyId,
    "approval.requested",
    approvalId,
    `${input.action} [${input.risk_level}] ${input.summary}`.slice(0, 200),
    "agent",
    now
  );

  await db
    .prepare(
      `INSERT INTO approvals
        (id, api_key_id, token_hash, summary, action, risk_level, amount_usd, metadata_json, status, audit_hash, webhook_status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
    )
    .bind(
      approvalId,
      apiKeyId,
      tokenHash,
      input.summary,
      input.action,
      input.risk_level,
      typeof input.amount_usd === "number" ? input.amount_usd : null,
      input.metadata_json ?? null,
      auditHash,
      input.webhook_status,
      now,
      expiresAt
    )
    .run();

  return {
    approval_id: approvalId,
    raw_token: rawToken,
    status: "pending",
    risk_level: input.risk_level,
    audit_hash: auditHash,
    created_at: now,
    expires_at: expiresAt,
  };
}

/**
 * Retrieve approval status by approval_id scoped to apiKeyId, auto-expiring if TTL elapsed.
 * @param {D1Database} db
 * @param {string} apiKeyId
 * @param {string} approvalId
 */
export async function getApprovalStatus(db, apiKeyId, approvalId) {
  const row = await db
    .prepare(
      `SELECT id, action, summary, risk_level, amount_usd, status, approver, comment,
              audit_hash, webhook_status, created_at, expires_at, decided_at
       FROM approvals WHERE id = ? AND api_key_id = ?`
    )
    .bind(approvalId, apiKeyId)
    .first();

  if (!row) return null;

  const now = Date.now();
  if (row.status === "pending" && now >= row.expires_at) {
    const expiredHash = await appendAuditLog(
      db,
      apiKeyId,
      "approval.expired",
      row.id,
      `Expired: ${row.action}`,
      "system",
      now
    );
    const updated = await db
      .prepare(
        `UPDATE approvals
         SET status = 'expired', audit_hash = ?, decided_at = ?
         WHERE id = ? AND api_key_id = ? AND status = 'pending'
         RETURNING id, action, summary, risk_level, amount_usd, status, approver, comment,
                   audit_hash, webhook_status, created_at, expires_at, decided_at`
      )
      .bind(expiredHash, now, row.id, apiKeyId)
      .first();
    return updated || row;
  }

  return row;
}

/**
 * Fetch approval record by raw 1-click URL token (for GET /approve/:token).
 * @param {D1Database} db
 * @param {string} rawToken
 */
export async function getApprovalByToken(db, rawToken) {
  if (!rawToken || !/^[0-9a-f]{32,96}$/.test(rawToken)) return null;
  const tokenHash = await sha256Hex(rawToken);
  const row = await db
    .prepare(
      `SELECT a.id, a.api_key_id, a.summary, a.action, a.risk_level, a.amount_usd, a.metadata_json,
              a.status, a.approver, a.comment, a.audit_hash, a.created_at, a.expires_at, a.decided_at,
              k.key_prefix, k.label AS key_label, k.webhook_type, k.webhook_url,
              k.telegram_bot_token, k.telegram_chat_id
       FROM approvals a
       JOIN api_keys k ON k.id = a.api_key_id
       WHERE a.token_hash = ?`
    )
    .bind(tokenHash)
    .first();

  if (!row) return null;

  const now = Date.now();
  if (row.status === "pending" && now >= row.expires_at) {
    const expiredHash = await appendAuditLog(
      db,
      row.api_key_id,
      "approval.expired",
      row.id,
      `Expired: ${row.action}`,
      "system",
      now
    );
    await db
      .prepare(`UPDATE approvals SET status = 'expired', audit_hash = ?, decided_at = ? WHERE id = ? AND status = 'pending'`)
      .bind(expiredHash, now, row.id)
      .run();
    return { ...row, status: "expired", audit_hash: expiredHash, decided_at: now };
  }

  return row;
}

/**
 * Atomically approve or reject a pending request via its 1-click URL token.
 * @param {D1Database} db
 * @param {string} rawToken
 * @param {"approved" | "rejected"} decision
 * @param {string} approver
 * @param {string} comment
 */
export async function decideApprovalByToken(db, rawToken, decision, approver, comment) {
  const existing = await getApprovalByToken(db, rawToken);
  if (!existing) return { ok: false, code: "not_found" };
  if (existing.status !== "pending") {
    return { ok: false, code: "already_decided", approval: existing };
  }

  const now = Date.now();
  const cleanApprover = String(approver || "Human Approver").trim().slice(0, 60) || "Human Approver";
  const cleanComment = String(comment || "").trim().slice(0, 280);
  const tokenHash = await sha256Hex(rawToken);
  const eventType = decision === "approved" ? "approval.approved" : "approval.rejected";
  const nextHash = await computeAuditHash(
    existing.audit_hash,
    now,
    eventType,
    existing.id,
    `${decision} by ${cleanApprover}: ${cleanComment || existing.action}`
  );

  const updated = await db
    .prepare(
      `UPDATE approvals
       SET status = ?, approver = ?, comment = ?, decided_at = ?, audit_hash = ?
       WHERE token_hash = ? AND status = 'pending' AND expires_at > ?
       RETURNING id, api_key_id, summary, action, risk_level, amount_usd, status,
                 approver, comment, audit_hash, created_at, expires_at, decided_at`
    )
    .bind(decision, cleanApprover, cleanComment || null, now, nextHash, tokenHash, now)
    .first();

  if (!updated) {
    const fresh = await getApprovalByToken(db, rawToken);
    return { ok: false, code: "already_decided", approval: fresh || existing };
  }

  await appendAuditLog(
    db,
    updated.api_key_id,
    eventType,
    updated.id,
    `${decision.toUpperCase()} by ${cleanApprover}${cleanComment ? ` — ${cleanComment}` : ""}`,
    cleanApprover,
    now
  );

  return { ok: true, approval: updated, webhookConfig: existing };
}

/**
 * Atomic idempotency lock acquisition using a single SQLite UPSERT ... WHERE expires_at <= now.
 * Prevents duplicate side effects on MCP retries/timeouts.
 * @param {D1Database} db
 * @param {string} apiKeyId
 * @param {{ key: string, ttl_seconds: number, owner_hint?: string, result_summary?: string }} input
 */
export async function acquireIdempotencyLock(db, apiKeyId, input) {
  const now = Date.now();
  const expiresAt = now + input.ttl_seconds * 1000;
  const lockToken = `lck_${randomHex(12)}`;
  const ownerHint = input.owner_hint ? String(input.owner_hint).slice(0, 120) : null;
  const resultSummary = input.result_summary ? String(input.result_summary).slice(0, 280) : null;

  const acquiredRow = await db
    .prepare(
      `INSERT INTO idempotency_locks
         (api_key_id, lock_key, owner_hint, token, result_summary, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (api_key_id, lock_key) DO UPDATE SET
         owner_hint = excluded.owner_hint,
         token = excluded.token,
         result_summary = excluded.result_summary,
         created_at = excluded.created_at,
         expires_at = excluded.expires_at
       WHERE idempotency_locks.expires_at <= ?
       RETURNING token, created_at, expires_at, owner_hint`
    )
    .bind(apiKeyId, input.key, ownerHint, lockToken, resultSummary, now, expiresAt, now)
    .first();

  if (acquiredRow) {
    await appendAuditLog(
      db,
      apiKeyId,
      "lock.acquired",
      input.key,
      `Lock acquired (${input.ttl_seconds}s)${ownerHint ? ` by ${ownerHint}` : ""}`,
      ownerHint || "agent",
      now
    );
    return {
      key: input.key,
      acquired: true,
      lock_token: acquiredRow.token,
      expires_at: new Date(acquiredRow.expires_at).toISOString(),
      action: "proceed",
    };
  }

  const holder = await db
    .prepare(
      `SELECT owner_hint, result_summary, created_at, expires_at
       FROM idempotency_locks WHERE api_key_id = ? AND lock_key = ?`
    )
    .bind(apiKeyId, input.key)
    .first();

  await appendAuditLog(
    db,
    apiKeyId,
    "lock.conflict",
    input.key,
    `Duplicate blocked (held by ${holder?.owner_hint || "previous call"})`,
    ownerHint || "agent",
    now
  );

  const retryAfterS = holder ? Math.max(1, Math.ceil((holder.expires_at - now) / 1000)) : input.ttl_seconds;
  return {
    key: input.key,
    acquired: false,
    held_by: holder?.owner_hint || "previous_call",
    ...(holder?.result_summary ? { previous_summary: holder.result_summary } : {}),
    expires_at: holder ? new Date(holder.expires_at).toISOString() : new Date(expiresAt).toISOString(),
    retry_after_s: retryAfterS,
    action: "skip_duplicate",
  };
}

/**
 * Round to 6 decimal places to avoid IEEE-754 float precision drift on USD sums.
 * @param {number} n
 */
function r6(n) {
  return Math.round(n * 1_000_000) / 1_000_000;
}

/**
 * Atomically check and consume daily and/or monthly budget in a single D1 transaction batch.
 * Neither period is debited if either limit would be exceeded.
 * @param {D1Database} db
 * @param {string} apiKeyId
 * @param {{ scope: string, amount: number, daily_limit?: number | null, monthly_limit?: number | null }} input
 */
export async function checkAndConsumeBudget(db, apiKeyId, input) {
  const now = Date.now();
  const { day, month } = utcPeriods(now);
  const dayKey = `day:${day}`;
  const monthKey = `month:${month}`;
  const amount = r6(input.amount);

  const existing = await db
    .prepare(
      `SELECT period_key, spent, limit_value FROM budgets
       WHERE api_key_id = ? AND scope = ? AND period_key IN (?, ?)`
    )
    .bind(apiKeyId, input.scope, dayKey, monthKey)
    .all();

  let dayRow = null;
  let monthRow = null;
  for (const row of existing.results || []) {
    if (row.period_key === dayKey) dayRow = row;
    if (row.period_key === monthKey) monthRow = row;
  }

  const effDaily =
    typeof input.daily_limit === "number" && input.daily_limit > 0
      ? r6(input.daily_limit)
      : dayRow?.limit_value ?? null;
  const effMonthly =
    typeof input.monthly_limit === "number" && input.monthly_limit > 0
      ? r6(input.monthly_limit)
      : monthRow?.limit_value ?? null;

  if (effDaily === null && effMonthly === null) {
    return {
      ok: false,
      error: "missing_limit",
      message: "Provide daily_limit and/or monthly_limit on the first call for this scope.",
    };
  }

  // Dry-run peek when amount === 0
  if (amount === 0) {
    const dSpent = r6(dayRow?.spent ?? 0);
    const mSpent = r6(monthRow?.spent ?? 0);
    const dailyExceeded = effDaily !== null && dSpent > effDaily;
    const monthlyExceeded = effMonthly !== null && mSpent > effMonthly;
    const allowed = !dailyExceeded && !monthlyExceeded;
    return {
      ok: true,
      scope: input.scope,
      allowed,
      consumed: 0,
      ...(effDaily !== null
        ? { daily: { spent: dSpent, limit: effDaily, remaining: r6(Math.max(0, effDaily - dSpent)) } }
        : {}),
      ...(effMonthly !== null
        ? { monthly: { spent: mSpent, limit: effMonthly, remaining: r6(Math.max(0, effMonthly - mSpent)) } }
        : {}),
      ...(allowed ? {} : { action: "BLOCK_DO_NOT_PROCEED", reason: dailyExceeded ? "daily_limit_exceeded" : "monthly_limit_exceeded" }),
    };
  }

  const txId = generateId("btx");
  /** @type {D1PreparedStatement[]} */
  const stmts = [];

  if (effDaily !== null) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO budgets (api_key_id, scope, period_key, spent, limit_value, last_tx, updated_at)
           VALUES (?, ?, ?, 0, ?, NULL, ?)
           ON CONFLICT (api_key_id, scope, period_key) DO UPDATE SET
             limit_value = excluded.limit_value,
             updated_at = excluded.updated_at`
        )
        .bind(apiKeyId, input.scope, dayKey, effDaily, now)
    );
  }
  if (effMonthly !== null) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO budgets (api_key_id, scope, period_key, spent, limit_value, last_tx, updated_at)
           VALUES (?, ?, ?, 0, ?, NULL, ?)
           ON CONFLICT (api_key_id, scope, period_key) DO UPDATE SET
             limit_value = excluded.limit_value,
             updated_at = excluded.updated_at`
        )
        .bind(apiKeyId, input.scope, monthKey, effMonthly, now)
    );
  }

  let dayUpdateIdx = -1;
  let monthUpdateIdx = -1;

  if (effDaily !== null) {
    dayUpdateIdx = stmts.length;
    stmts.push(
      db
        .prepare(
          `UPDATE budgets
           SET spent = ROUND(spent + ?, 6), last_tx = ?, updated_at = ?
           WHERE api_key_id = ? AND scope = ? AND period_key = ?
             AND ROUND(spent + ?, 6) <= ?
             AND (
               ? IS NULL OR
               ROUND(COALESCE((SELECT spent FROM budgets WHERE api_key_id = ? AND scope = ? AND period_key = ?), 0) + ?, 6) <= ?
             )
           RETURNING spent, limit_value`
        )
        .bind(
          amount, txId, now,
          apiKeyId, input.scope, dayKey,
          amount, effDaily,
          effMonthly,
          apiKeyId, input.scope, monthKey, amount, effMonthly ?? 0
        )
    );
  }

  if (effMonthly !== null) {
    monthUpdateIdx = stmts.length;
    if (effDaily !== null) {
      stmts.push(
        db
          .prepare(
            `UPDATE budgets
             SET spent = ROUND(spent + ?, 6), last_tx = ?, updated_at = ?
             WHERE api_key_id = ? AND scope = ? AND period_key = ?
               AND EXISTS (
                 SELECT 1 FROM budgets
                 WHERE api_key_id = ? AND scope = ? AND period_key = ? AND last_tx = ?
               )
             RETURNING spent, limit_value`
          )
          .bind(
            amount, txId, now,
            apiKeyId, input.scope, monthKey,
            apiKeyId, input.scope, dayKey, txId
          )
      );
    } else {
      stmts.push(
        db
          .prepare(
            `UPDATE budgets
             SET spent = ROUND(spent + ?, 6), last_tx = ?, updated_at = ?
             WHERE api_key_id = ? AND scope = ? AND period_key = ?
               AND ROUND(spent + ?, 6) <= ?
             RETURNING spent, limit_value`
          )
          .bind(amount, txId, now, apiKeyId, input.scope, monthKey, amount, effMonthly)
      );
    }
  }

  const results = await db.batch(stmts);
  const dayUpdated = dayUpdateIdx >= 0 ? results[dayUpdateIdx]?.results?.[0] : null;
  const monthUpdated = monthUpdateIdx >= 0 ? results[monthUpdateIdx]?.results?.[0] : null;
  const allowed = effDaily !== null ? Boolean(dayUpdated) : Boolean(monthUpdated);

  if (allowed) {
    await appendAuditLog(
      db,
      apiKeyId,
      "budget.allowed",
      input.scope,
      `Allowed +${amount} on ${input.scope}`,
      "agent",
      now
    );
    return {
      ok: true,
      scope: input.scope,
      allowed: true,
      consumed: amount,
      ...(dayUpdated
        ? {
            daily: {
              spent: r6(dayUpdated.spent),
              limit: r6(dayUpdated.limit_value),
              remaining: r6(Math.max(0, dayUpdated.limit_value - dayUpdated.spent)),
            },
          }
        : {}),
      ...(monthUpdated
        ? {
            monthly: {
              spent: r6(monthUpdated.spent),
              limit: r6(monthUpdated.limit_value),
              remaining: r6(Math.max(0, monthUpdated.limit_value - monthUpdated.spent)),
            },
          }
        : {}),
    };
  }

  // Re-read current balances to produce an exact refusal reason.
  const latest = await db
    .prepare(
      `SELECT period_key, spent, limit_value FROM budgets
       WHERE api_key_id = ? AND scope = ? AND period_key IN (?, ?)`
    )
    .bind(apiKeyId, input.scope, dayKey, monthKey)
    .all();

  let curDay = null;
  let curMonth = null;
  for (const row of latest.results || []) {
    if (row.period_key === dayKey) curDay = row;
    if (row.period_key === monthKey) curMonth = row;
  }

  const dayFail = effDaily !== null && r6((curDay?.spent ?? 0) + amount) > effDaily;
  const monthFail = effMonthly !== null && r6((curMonth?.spent ?? 0) + amount) > effMonthly;
  const reason = dayFail && monthFail ? "daily_and_monthly_limit_exceeded" : dayFail ? "daily_limit_exceeded" : "monthly_limit_exceeded";

  await appendAuditLog(
    db,
    apiKeyId,
    "budget.blocked",
    input.scope,
    `Blocked +${amount} on ${input.scope} (${reason})`,
    "agent",
    now
  );

  return {
    ok: true,
    scope: input.scope,
    allowed: false,
    requested: amount,
    reason,
    action: "BLOCK_DO_NOT_PROCEED",
    ...(effDaily !== null
      ? {
          daily: {
            spent: r6(curDay?.spent ?? 0),
            limit: effDaily,
            remaining: r6(Math.max(0, effDaily - (curDay?.spent ?? 0))),
          },
        }
      : {}),
    ...(effMonthly !== null
      ? {
          monthly: {
            spent: r6(curMonth?.spent ?? 0),
            limit: effMonthly,
            remaining: r6(Math.max(0, effMonthly - (curMonth?.spent ?? 0))),
          },
        }
      : {}),
  };
}
