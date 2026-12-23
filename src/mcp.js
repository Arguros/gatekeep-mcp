// Streamable HTTP MCP (JSON-RPC 2.0) server handler + 4 ultra-compact tools (<2 KB responses).

import {
  acquireIdempotencyLock,
  appendAuditLog,
  checkAndConsumeBudget,
  consumeGateQuota,
  createApproval,
  getApiKeyByRaw,
  getApprovalStatus,
} from "./db.js";
import { dispatchWebhook } from "./webhooks.js";

export const SUPPORTED_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
];

export const SERVER_INFO = {
  name: "gatekeep-mcp",
  title: "GateKeep MCP",
  version: "1.0.0",
};

/**
 * Tool definitions with MCP annotations (readOnlyHint / destructiveHint / idempotentHint / openWorldHint).
 * Kept compact to minimize LLM context token bloat.
 */
export const MCP_TOOLS = [
  {
    name: "request_approval",
    description:
      "Create a 1-click human approval gate for a sensitive action (emails, payments, prod changes). Dispatches Slack/Discord/Telegram webhook if configured. Returns approval_id and secure approve_url.",
    inputSchema: {
      type: "object",
      properties: {
        summary: { type: "string", maxLength: 280, description: "Short summary of what needs approval." },
        action: { type: "string", maxLength: 120, description: "Action slug, e.g. stripe.refund or email.send." },
        risk_level: {
          type: "string",
          enum: ["low", "medium", "high", "critical"],
          default: "medium",
          description: "Risk classification shown on the approval card.",
        },
        amount_usd: { type: "number", minimum: 0, description: "Optional USD amount at stake." },
        ttl_seconds: {
          type: "integer",
          minimum: 60,
          maximum: 604800,
          default: 3600,
          description: "Expiry window in seconds (default 3600).",
        },
        metadata: {
          type: "object",
          description: "Optional compact key/value context (<=1024 bytes serialized).",
        },
      },
      required: ["summary", "action"],
      additionalProperties: false,
    },
    annotations: {
      title: "Request Human Approval",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  {
    name: "check_approval_status",
    description:
      "Check status (pending, approved, rejected, expired) of a GateKeep approval by approval_id, including approver, comment, and tamper-evident audit_hash. Free (does not consume gate quota).",
    inputSchema: {
      type: "object",
      properties: {
        approval_id: { type: "string", maxLength: 64, description: "The apr_... ID returned by request_approval." },
      },
      required: ["approval_id"],
      additionalProperties: false,
    },
    annotations: {
      title: "Check Approval Status",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: "acquire_idempotency_lock",
    description:
      "Atomically acquire a time-limited idempotency lock in D1 to prevent duplicate execution on MCP retries or timeouts. If acquired is false, skip the duplicate action.",
    inputSchema: {
      type: "object",
      properties: {
        key: { type: "string", minLength: 1, maxLength: 160, description: "Unique action key, e.g. refund:ch_123." },
        ttl_seconds: {
          type: "integer",
          minimum: 10,
          maximum: 86400,
          default: 300,
          description: "Lock duration in seconds (default 300).",
        },
        owner_hint: { type: "string", maxLength: 120, description: "Optional caller/run identifier." },
        result_summary: { type: "string", maxLength: 280, description: "Optional short note returned on duplicates." },
      },
      required: ["key"],
      additionalProperties: false,
    },
    annotations: {
      title: "Acquire Idempotency Lock",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
  {
    name: "check_and_consume_budget",
    description:
      "Atomically enforce daily and/or monthly caps (USD or action count) per scope. Neither bucket is debited if either cap would be exceeded. Pass amount=0 for a dry-run peek.",
    inputSchema: {
      type: "object",
      properties: {
        scope: { type: "string", minLength: 1, maxLength: 100, description: "Budget scope, e.g. stripe:refunds." },
        amount: { type: "number", minimum: 0, description: "Amount to consume (0 = read-only check)." },
        daily_limit: { type: "number", exclusiveMinimum: 0, description: "Daily UTC cap (updates cap if set)." },
        monthly_limit: { type: "number", exclusiveMinimum: 0, description: "Monthly UTC cap (updates cap if set)." },
      },
      required: ["scope", "amount"],
      additionalProperties: false,
    },
    annotations: {
      title: "Check & Consume Budget",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
];

/**
 * Extract raw API key from Authorization Bearer header, X-API-Key header, or `?api_key=` query param.
 * @param {Request} request
 */
export function extractApiKey(request) {
  const auth = request.headers.get("Authorization");
  if (auth && /^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, "").trim();
  }
  const xKey = request.headers.get("X-API-Key");
  if (xKey) return xKey.trim();
  try {
    const u = new URL(request.url);
    const q = u.searchParams.get("api_key");
    if (q) return q.trim();
  } catch {
    // ignore malformed URL
  }
  return "";
}

/**
 * Execute one of the 4 GateKeep tools with validation, quota enforcement, and compact response shaping.
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 * @param {any} keyRow
 * @param {Env} env
 * @param {ExecutionContext} ctx
 * @returns {Promise<{ isError: boolean, payload: Record<string, unknown> }>}
 */
export async function executeTool(toolName, args, keyRow, env, ctx) {
  const baseUrl = (env.PUBLIC_BASE_URL || "https://gatekeep-mcp.estimalab.workers.dev").replace(/\/+$/, "");

  const quotaErrorPayload = (quota) => ({
    error: "quota_exceeded",
    message: `Monthly free quota reached (${quota.gates_used}/${quota.monthly_gate_limit}). Upgrade to continue immediately.`,
    plan: quota.plan,
    gates_used: quota.gates_used,
    monthly_limit: quota.monthly_gate_limit,
    reset_at: quota.reset_at,
    upgrade_url: `${baseUrl}/#pricing`,
    plans: {
      indie: "$12/mo — 2,000 gates, 90d logs",
      team: "$29/mo — unlimited gates, 1yr CSV/JSON export",
    },
  });

  if (toolName === "check_approval_status") {
    const approvalId = typeof args.approval_id === "string" ? args.approval_id.trim() : "";
    if (!approvalId || approvalId.length > 64) {
      return { isError: true, payload: { error: "invalid_args", message: "approval_id is required (max 64 chars)." } };
    }
    const row = await getApprovalStatus(env.DB, keyRow.id, approvalId);
    if (!row) {
      return { isError: true, payload: { error: "not_found", message: `Approval ${approvalId} not found.` } };
    }
    return {
      isError: false,
      payload: {
        approval_id: row.id,
        status: row.status,
        approver: row.approver || null,
        comment: row.comment || null,
        decided_at: row.decided_at ? new Date(row.decided_at).toISOString() : null,
        expires_at: new Date(row.expires_at).toISOString(),
        audit_hash: row.audit_hash.slice(0, 24),
      },
    };
  }

  if (toolName === "request_approval") {
    const summary = typeof args.summary === "string" ? args.summary.trim() : "";
    const action = typeof args.action === "string" ? args.action.trim() : "";
    if (!summary || summary.length > 280) {
      return { isError: true, payload: { error: "invalid_args", message: "summary required (1..280 chars)." } };
    }
    if (!action || action.length > 120) {
      return { isError: true, payload: { error: "invalid_args", message: "action required (1..120 chars)." } };
    }
    const riskLevel = ["low", "medium", "high", "critical"].includes(String(args.risk_level || "medium"))
      ? String(args.risk_level || "medium")
      : "medium";
    const amountUsd =
      typeof args.amount_usd === "number" && Number.isFinite(args.amount_usd) && args.amount_usd >= 0
        ? Math.round(args.amount_usd * 100) / 100
        : null;
    const ttlRaw = typeof args.ttl_seconds === "number" ? Math.floor(args.ttl_seconds) : 3600;
    const ttlSeconds = Math.min(604800, Math.max(60, Number.isFinite(ttlRaw) ? ttlRaw : 3600));

    let metadataJson = null;
    if (args.metadata !== undefined && args.metadata !== null) {
      if (typeof args.metadata !== "object" || Array.isArray(args.metadata)) {
        return { isError: true, payload: { error: "invalid_args", message: "metadata must be a JSON object." } };
      }
      metadataJson = JSON.stringify(args.metadata);
      if (metadataJson.length > 1024) {
        return { isError: true, payload: { error: "invalid_args", message: "metadata exceeds 1024 bytes serialized." } };
      }
    }

    const quota = await consumeGateQuota(env.DB, keyRow.id);
    if (!quota.allowed) {
      await appendAuditLog(env.DB, keyRow.id, "quota.exceeded", "request_approval", "Monthly gate quota reached", "system");
      return { isError: true, payload: quotaErrorPayload(quota) };
    }

    const hasWebhook = Boolean(keyRow.webhook_type);
    const created = await createApproval(env.DB, keyRow.id, {
      summary,
      action,
      risk_level: /** @type {"low"|"medium"|"high"|"critical"} */ (riskLevel),
      amount_usd: amountUsd,
      ttl_seconds: ttlSeconds,
      metadata_json: metadataJson,
      webhook_status: hasWebhook ? `queued:${keyRow.webhook_type}` : "none",
    });

    const approveUrl = `${baseUrl}/approve/${created.raw_token}`;
    const expiresIso = new Date(created.expires_at).toISOString();

    if (hasWebhook) {
      ctx.waitUntil(
        (async () => {
          const res = await dispatchWebhook(keyRow, {
            kind: "approval_requested",
            approval_id: created.approval_id,
            action,
            summary,
            risk_level: riskLevel,
            amount_usd: amountUsd,
            approve_url: approveUrl,
            expires_at: expiresIso,
          });
          await env.DB.prepare(`UPDATE approvals SET webhook_status = ? WHERE id = ?`)
            .bind(res.status, created.approval_id)
            .run();
          await appendAuditLog(
            env.DB,
            keyRow.id,
            res.ok ? "webhook.sent" : "webhook.failed",
            created.approval_id,
            res.status,
            "system"
          );
        })()
      );
    }

    return {
      isError: false,
      payload: {
        approval_id: created.approval_id,
        status: "pending",
        risk_level: created.risk_level,
        approve_url: approveUrl,
        expires_at: expiresIso,
        webhook: hasWebhook ? `queued:${keyRow.webhook_type}` : "none",
        audit_hash: created.audit_hash.slice(0, 24),
        gates_remaining: quota.gates_remaining,
      },
    };
  }

  if (toolName === "acquire_idempotency_lock") {
    const key = typeof args.key === "string" ? args.key.trim() : "";
    if (!key || key.length > 160) {
      return { isError: true, payload: { error: "invalid_args", message: "key required (1..160 chars)." } };
    }
    const ttlRaw = typeof args.ttl_seconds === "number" ? Math.floor(args.ttl_seconds) : 300;
    const ttlSeconds = Math.min(86400, Math.max(10, Number.isFinite(ttlRaw) ? ttlRaw : 300));
    const ownerHint = typeof args.owner_hint === "string" ? args.owner_hint.trim().slice(0, 120) : undefined;
    const resultSummary =
      typeof args.result_summary === "string" ? args.result_summary.trim().slice(0, 280) : undefined;

    const quota = await consumeGateQuota(env.DB, keyRow.id);
    if (!quota.allowed) {
      await appendAuditLog(env.DB, keyRow.id, "quota.exceeded", "acquire_idempotency_lock", "Monthly gate quota reached", "system");
      return { isError: true, payload: quotaErrorPayload(quota) };
    }

    const res = await acquireIdempotencyLock(env.DB, keyRow.id, {
      key,
      ttl_seconds: ttlSeconds,
      owner_hint: ownerHint,
      result_summary: resultSummary,
    });

    return {
      isError: false,
      payload: { ...res, gates_remaining: quota.gates_remaining },
    };
  }

  if (toolName === "check_and_consume_budget") {
    const scope = typeof args.scope === "string" ? args.scope.trim() : "";
    if (!scope || scope.length > 100) {
      return { isError: true, payload: { error: "invalid_args", message: "scope required (1..100 chars)." } };
    }
    if (typeof args.amount !== "number" || !Number.isFinite(args.amount) || args.amount < 0) {
      return { isError: true, payload: { error: "invalid_args", message: "amount must be a number >= 0." } };
    }
    const dailyLimit =
      typeof args.daily_limit === "number" && Number.isFinite(args.daily_limit) && args.daily_limit > 0
        ? args.daily_limit
        : null;
    const monthlyLimit =
      typeof args.monthly_limit === "number" && Number.isFinite(args.monthly_limit) && args.monthly_limit > 0
        ? args.monthly_limit
        : null;

    // Dry-run peek (amount === 0) is free to inspect; consuming > 0 counts as 1 gate.
    let quota = null;
    if (args.amount > 0) {
      quota = await consumeGateQuota(env.DB, keyRow.id);
      if (!quota.allowed) {
        await appendAuditLog(env.DB, keyRow.id, "quota.exceeded", "check_and_consume_budget", "Monthly gate quota reached", "system");
        return { isError: true, payload: quotaErrorPayload(quota) };
      }
    }

    const res = await checkAndConsumeBudget(env.DB, keyRow.id, {
      scope,
      amount: args.amount,
      daily_limit: dailyLimit,
      monthly_limit: monthlyLimit,
    });

    if (!res.ok) {
      return { isError: true, payload: { error: res.error, message: res.message } };
    }

    const { ok: _ok, ...clean } = res;
    return {
      isError: false,
      payload: quota ? { ...clean, gates_remaining: quota.gates_remaining } : clean,
    };
  }

  return { isError: true, payload: { error: "unknown_tool", message: `Unknown tool: ${toolName}` } };
}

/**
 * Handle a single JSON-RPC 2.0 MCP message.
 * @param {any} msg
 * @param {Request} request
 * @param {Env} env
 * @param {ExecutionContext} ctx
 * @returns {Promise<{ isNotification: boolean, response?: any }>}
 */
async function handleRpcMessage(msg, request, env, ctx) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return {
      isNotification: false,
      response: { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32600, message: "Invalid JSON-RPC Request" } },
    };
  }

  const isNotification = msg.id === undefined;
  const id = msg.id ?? null;

  if (msg.method === "notifications/initialized" || msg.method === "notifications/cancelled") {
    return { isNotification: true };
  }

  if (msg.method === "ping") {
    return { isNotification, response: { jsonrpc: "2.0", id, result: {} } };
  }

  if (msg.method === "initialize") {
    const requestedVersion = msg.params?.protocolVersion;
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
      ? requestedVersion
      : SUPPORTED_PROTOCOL_VERSIONS[0];
    return {
      isNotification,
      response: {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: SERVER_INFO,
          instructions:
            "Use GateKeep before sensitive actions: acquire_idempotency_lock to stop duplicate retries, check_and_consume_budget for caps, and request_approval + check_approval_status for 1-click human sign-off.",
        },
      },
    };
  }

  if (msg.method === "tools/list") {
    return {
      isNotification,
      response: {
        jsonrpc: "2.0",
        id,
        result: { tools: MCP_TOOLS },
      },
    };
  }

  if (msg.method === "resources/list") {
    return { isNotification, response: { jsonrpc: "2.0", id, result: { resources: [] } } };
  }

  if (msg.method === "prompts/list") {
    return { isNotification, response: { jsonrpc: "2.0", id, result: { prompts: [] } } };
  }

  if (msg.method === "tools/call") {
    const toolName = msg.params?.name;
    const toolArgs = msg.params?.arguments && typeof msg.params.arguments === "object" ? msg.params.arguments : {};
    if (typeof toolName !== "string") {
      return {
        isNotification,
        response: { jsonrpc: "2.0", id, error: { code: -32602, message: "Missing tool name." } },
      };
    }

    const baseUrl = (env.PUBLIC_BASE_URL || "https://gatekeep-mcp.estimalab.workers.dev").replace(/\/+$/, "");
    const rawKey = extractApiKey(request);
    if (!rawKey) {
      const payload = {
        error: "auth_required",
        message: `Missing GateKeep API key. Pass Authorization: Bearer gk_live_... or X-API-Key. Generate a free key in 30s at ${baseUrl}/#quickstart`,
      };
      return {
        isNotification,
        response: {
          jsonrpc: "2.0",
          id,
          result: { isError: true, content: [{ type: "text", text: JSON.stringify(payload) }] },
        },
      };
    }

    const keyRow = await getApiKeyByRaw(env.DB, rawKey);
    if (!keyRow) {
      const payload = {
        error: "invalid_api_key",
        message: `API key not recognized. Create a free key at ${baseUrl}/#quickstart`,
      };
      return {
        isNotification,
        response: {
          jsonrpc: "2.0",
          id,
          result: { isError: true, content: [{ type: "text", text: JSON.stringify(payload) }] },
        },
      };
    }

    const result = await executeTool(toolName, toolArgs, keyRow, env, ctx);
    // Keep MCP response strictly compact (<2 KB) — single JSON text payload avoids doubling tokens.
    return {
      isNotification,
      response: {
        jsonrpc: "2.0",
        id,
        result: {
          isError: result.isError,
          content: [{ type: "text", text: JSON.stringify(result.payload) }],
        },
      },
    };
  }

  return {
    isNotification,
    response: { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${msg.method}` } },
  };
}

/**
 * Build standard CORS headers for Streamable HTTP MCP.
 * @returns {Record<string, string>}
 */
export function mcpCorsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-API-Key, MCP-Protocol-Version, Mcp-Session-Id",
    "Access-Control-Max-Age": "86400",
    "X-Content-Type-Options": "nosniff",
  };
}

/**
 * Main entry point for `/mcp` Streamable HTTP endpoint.
 * @param {Request} request
 * @param {Env} env
 * @param {ExecutionContext} ctx
 */
export async function handleMcpRequest(request, env, ctx) {
  const headers = mcpCorsHeaders();

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (request.method === "DELETE") {
    return new Response(null, { status: 204, headers });
  }
  if (request.method === "GET") {
    return new Response(
      JSON.stringify({
        error: "method_not_allowed",
        message: "GateKeep MCP uses stateless Streamable HTTP over POST /mcp.",
      }),
      {
        status: 405,
        headers: { ...headers, "Allow": "POST, DELETE, OPTIONS", "Content-Type": "application/json" },
      }
    );
  }
  if (request.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: { ...headers, "Allow": "POST, DELETE, OPTIONS" } });
  }

  // Guard against oversized payloads (MCP tool calls are tiny).
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > 65536) {
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Payload too large (max 64KB)." } }),
      { status: 413, headers: { ...headers, "Content-Type": "application/json" } }
    );
  }

  let body;
  try {
    const raw = await request.text();
    if (raw.length > 65536) {
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Payload too large (max 64KB)." } }),
        { status: 413, headers: { ...headers, "Content-Type": "application/json" } }
      );
    }
    body = JSON.parse(raw);
  } catch {
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: invalid JSON." } }),
      { status: 400, headers: { ...headers, "Content-Type": "application/json" } }
    );
  }

  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > 20) {
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batch size must be 1..20." } }),
        { status: 400, headers: { ...headers, "Content-Type": "application/json" } }
      );
    }
    const responses = [];
    for (const item of body) {
      const res = await handleRpcMessage(item, request, env, ctx);
      if (!res.isNotification && res.response) {
        responses.push(res.response);
      }
    }
    if (responses.length === 0) {
      return new Response(null, { status: 202, headers });
    }
    return new Response(JSON.stringify(responses), {
      status: 200,
      headers: { ...headers, "Content-Type": "application/json" },
    });
  }

  const res = await handleRpcMessage(body, request, env, ctx);
  if (res.isNotification) {
    return new Response(null, { status: 202, headers });
  }
  return new Response(JSON.stringify(res.response), {
    status: 200,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}
