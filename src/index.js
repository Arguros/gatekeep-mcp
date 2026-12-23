// GateKeep MCP — Cloudflare Worker entry point.
// Serves Streamable HTTP MCP (/mcp), REST API (/api/*), 1-click approvals (/approve/:token),
// Landing Page (/), Console (/console), and Registry Discovery (/server.json, /.well-known/mcp.json).

import {
  createApiKey,
  decideApprovalByToken,
  getApiKeyByRaw,
  getApprovalByToken,
} from "./db.js";
import { generateId, utcPeriods } from "./crypto.js";
import { executeTool, extractApiKey, handleMcpRequest, mcpCorsHeaders } from "./mcp.js";
import { renderApprovalPage } from "./ui/approve.js";
import { renderConsolePage } from "./ui/console.js";
import { renderLandingPage } from "./ui/landing.js";
import { dispatchWebhook, maskSecret, validateWebhookUrl } from "./webhooks.js";

function baseSecurityHeaders(extra = {}) {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    ...extra,
  };
}

function jsonResponse(data, status = 200, cors = false) {
  const headers = baseSecurityHeaders({
    "Content-Type": "application/json; charset=utf-8",
    ...(cors ? mcpCorsHeaders() : {}),
  });
  return new Response(JSON.stringify(data), { status, headers });
}

function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: baseSecurityHeaders({
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    }),
  });
}

/**
 * Lightweight KV-backed rate limiter used only on unauthenticated mutating endpoints
 * to preserve KV Free Tier writes (1,000/day).
 * @param {KVNamespace} kv
 * @param {string} bucket
 * @param {string} ip
 * @param {number} maxPerHour
 */
async function checkHourlyRateLimit(kv, bucket, ip, maxPerHour) {
  const hour = Math.floor(Date.now() / 3_600_000);
  const key = `rl:${bucket}:${ip}:${hour}`;
  const raw = await kv.get(key);
  const count = raw ? Number(raw) : 0;
  if (Number.isFinite(count) && count >= maxPerHour) {
    return false;
  }
  await kv.put(key, String((Number.isFinite(count) ? count : 0) + 1), { expirationTtl: 3600 });
  return true;
}

/**
 * Safely escape CSV cells and neutralize formula injection (`=`, `+`, `-`, `@`).
 * @param {unknown} v
 */
function csvCell(v) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function readBoundedJson(request, maxBytes = 16384) {
  const len = Number(request.headers.get("content-length") || "0");
  if (len > maxBytes) return { ok: false, error: "Payload too large." };
  const text = await request.text();
  if (text.length > maxBytes) return { ok: false, error: "Payload too large." };
  if (!text) return { ok: true, data: {} };
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "JSON object expected." };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, error: "Invalid JSON body." };
  }
}

export default {
  /**
   * @param {Request} request
   * @param {Env} env
   * @param {ExecutionContext} ctx
   */
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const baseUrl = (env.PUBLIC_BASE_URL || url.origin).replace(/\/+$/, "");
    const contactEmail = env.CONTACT_EMAIL || "veltro.tools@gmail.com";
    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";

    try {
      // 1. Streamable HTTP MCP endpoint
      if (path === "/mcp" || path === "/mcp/") {
        return await handleMcpRequest(request, env, ctx);
      }

      // 2. CORS preflight for REST API
      if (path.startsWith("/api/") && request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: mcpCorsHeaders() });
      }

      // 3. Health check
      if (path === "/health" && request.method === "GET") {
        return jsonResponse({ ok: true, service: "gatekeep-mcp", version: "1.0.0", ts: new Date().toISOString() }, 200, true);
      }

      // 4. Discovery manifests (Official MCP Registry server.json & .well-known)
      if ((path === "/server.json" || path === "/.well-known/mcp.json") && request.method === "GET") {
        return jsonResponse(
          {
            $schema: "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
            name: "io.github.Arguros/gatekeep-mcp",
            title: "GateKeep MCP",
            description:
              "Human-in-the-loop 1-click approvals (Web/Slack/Discord/Telegram), atomic idempotency locks, and daily/monthly budget caps for AI agents.",
            version: "1.0.0",
            repository: {
              url: "https://github.com/Arguros/gatekeep-mcp",
              source: "github",
            },
            websiteUrl: baseUrl,
            remotes: [
              {
                type: "streamable-http",
                url: `${baseUrl}/mcp`,
                headers: [
                  {
                    name: "Authorization",
                    description: "Bearer gk_live_... API key (free 100 gates/mo at " + baseUrl + "/#quickstart)",
                    isRequired: true,
                    isSecret: true,
                  },
                ],
              },
            ],
          },
          200,
          true
        );
      }

      // 5. Create Free API Key (rate-limited via KV: 8 keys/hr/IP)
      if (path === "/api/keys" && request.method === "POST") {
        const allowed = await checkHourlyRateLimit(env.CACHE, "signup", clientIp, 8);
        if (!allowed) {
          return jsonResponse({ error: "Rate limit exceeded. Try again in an hour." }, 429, true);
        }
        const parsed = await readBoundedJson(request, 2048);
        if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400, true);
        const email = parsed.data.email ? String(parsed.data.email).trim() : null;
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return jsonResponse({ error: "Invalid email address." }, 400, true);
        }
        const created = await createApiKey(env.DB, {
          label: parsed.data.label,
          email,
        });
        console.log(JSON.stringify({ event: "api_key_created", key_prefix: created.key_prefix }));
        return jsonResponse(
          {
            ...created,
            endpoints: { mcp: `${baseUrl}/mcp`, console: `${baseUrl}/console` },
            snippets: {
              claude_code: `claude mcp add --transport http gatekeep ${baseUrl}/mcp --header "Authorization: Bearer ${created.api_key}"`,
              cursor_json: {
                mcpServers: {
                  gatekeep: { url: `${baseUrl}/mcp`, headers: { Authorization: `Bearer ${created.api_key}` } },
                },
              },
            },
          },
          201,
          true
        );
      }

      // 6. Waitlist / Upgrade reservation (rate-limited via KV: 10/hr/IP)
      if (path === "/api/waitlist" && request.method === "POST") {
        const allowed = await checkHourlyRateLimit(env.CACHE, "waitlist", clientIp, 10);
        if (!allowed) {
          return jsonResponse({ error: "Rate limit exceeded. Please try again later." }, 429, true);
        }
        const parsed = await readBoundedJson(request, 2048);
        if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400, true);
        const email = String(parsed.data.email || "").trim().slice(0, 120);
        const plan = parsed.data.plan === "team" ? "team" : "indie";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return jsonResponse({ error: "Valid email address is required." }, 400, true);
        }
        const note = String(parsed.data.note || "").trim().slice(0, 160);
        const prefix = String(parsed.data.api_key_prefix || "").trim().slice(0, 20) || null;
        await env.DB.prepare(
          `INSERT INTO waitlist (id, email, plan, api_key_prefix, note, created_at) VALUES (?, ?, ?, ?, ?, ?)`
        )
          .bind(generateId("wl"), email, plan, prefix, note || null, Date.now())
          .run();
        console.log(JSON.stringify({ event: "waitlist_joined", plan }));
        return jsonResponse({ ok: true, plan }, 201, true);
      }

      // 7. Authenticated REST endpoints
      if (path.startsWith("/api/")) {
        const rawKey = extractApiKey(request);
        const keyRow = await getApiKeyByRaw(env.DB, rawKey);
        if (!keyRow) {
          return jsonResponse({ error: "Valid Bearer gk_live_... API key required." }, 401, true);
        }

        // REST wrapper for the 4 MCP tools (for n8n / Make / curl)
        const toolMatch = path.match(/^\/api\/tools\/([a-z_]+)$/);
        if (toolMatch && request.method === "POST") {
          const parsed = await readBoundedJson(request, 16384);
          if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400, true);
          const result = await executeTool(toolMatch[1], parsed.data, keyRow, env, ctx);
          return jsonResponse(result.payload, result.isError ? 400 : 200, true);
        }

        if (path === "/api/me" && request.method === "GET") {
          const { month, nextMonthIso } = utcPeriods();
          const effectiveUsed = keyRow.billing_month === month ? keyRow.gates_used : 0;
          return jsonResponse(
            {
              key_prefix: keyRow.key_prefix,
              label: keyRow.label,
              plan: keyRow.plan,
              gates_used: effectiveUsed,
              monthly_gate_limit: keyRow.monthly_gate_limit,
              retention_days: keyRow.retention_days,
              billing_month: month,
              reset_at: nextMonthIso,
              webhook_type: keyRow.webhook_type,
              webhook_url_masked: maskSecret(keyRow.webhook_url),
              telegram_chat_id: keyRow.telegram_chat_id || null,
            },
            200,
            true
          );
        }

        if (path === "/api/me/webhook" && request.method === "PATCH") {
          const parsed = await readBoundedJson(request, 4096);
          if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400, true);
          const rawType = parsed.data.webhook_type;
          if (rawType === null || rawType === "") {
            await env.DB.prepare(
              `UPDATE api_keys SET webhook_type = NULL, webhook_url = NULL, telegram_bot_token = NULL, telegram_chat_id = NULL WHERE id = ?`
            )
              .bind(keyRow.id)
              .run();
            return jsonResponse({ ok: true, webhook_type: null }, 200, true);
          }
          if (!["slack", "discord", "telegram", "generic"].includes(String(rawType))) {
            return jsonResponse({ error: "webhook_type must be slack, discord, telegram, or generic." }, 400, true);
          }
          const whType = String(rawType);
          if (whType === "telegram") {
            const botToken = String(parsed.data.telegram_bot_token || keyRow.telegram_bot_token || "").trim();
            const chatId = String(parsed.data.telegram_chat_id || keyRow.telegram_chat_id || "").trim();
            if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
              return jsonResponse({ error: "Invalid Telegram bot token format." }, 400, true);
            }
            if (!/^-?\d{4,20}$/.test(chatId)) {
              return jsonResponse({ error: "Invalid Telegram chat ID." }, 400, true);
            }
            await env.DB.prepare(
              `UPDATE api_keys SET webhook_type = 'telegram', webhook_url = NULL, telegram_bot_token = ?, telegram_chat_id = ? WHERE id = ?`
            )
              .bind(botToken, chatId, keyRow.id)
              .run();
            return jsonResponse({ ok: true, webhook_type: "telegram" }, 200, true);
          }

          const urlToSave = String(parsed.data.webhook_url || keyRow.webhook_url || "").trim();
          const check = validateWebhookUrl(urlToSave);
          if (!check.ok) {
            return jsonResponse({ error: check.error }, 400, true);
          }
          await env.DB.prepare(
            `UPDATE api_keys SET webhook_type = ?, webhook_url = ?, telegram_bot_token = NULL, telegram_chat_id = NULL WHERE id = ?`
          )
            .bind(whType, check.url, keyRow.id)
            .run();
          return jsonResponse({ ok: true, webhook_type: whType }, 200, true);
        }

        if (path === "/api/me/webhook/test" && request.method === "POST") {
          const res = await dispatchWebhook(keyRow, { kind: "test" });
          return jsonResponse(res, res.ok ? 200 : 400, true);
        }

        if (path === "/api/approvals" && request.method === "GET") {
          const cutoff = Date.now() - keyRow.retention_days * 86_400_000;
          const rows = await env.DB.prepare(
            `SELECT id, action, summary, risk_level, amount_usd, status, approver, comment,
                    audit_hash, webhook_status, created_at, expires_at, decided_at
             FROM approvals
             WHERE api_key_id = ? AND created_at >= ?
             ORDER BY created_at DESC LIMIT 100`
          )
            .bind(keyRow.id, cutoff)
            .all();
          return jsonResponse({ approvals: rows.results || [], retention_days: keyRow.retention_days }, 200, true);
        }

        if (path === "/api/audit" && request.method === "GET") {
          const format = url.searchParams.get("format") || "json";
          const cutoff = Date.now() - keyRow.retention_days * 86_400_000;
          const rows = await env.DB.prepare(
            `SELECT id, event_type, ref_id, summary, actor, audit_hash, created_at
             FROM audit_logs
             WHERE api_key_id = ? AND created_at >= ?
             ORDER BY created_at DESC LIMIT 200`
          )
            .bind(keyRow.id, cutoff)
            .all();
          const events = rows.results || [];

          if (format === "csv") {
            if (keyRow.plan !== "team") {
              return jsonResponse(
                { error: "CSV audit export is available on the Team plan ($29/mo)." },
                403,
                true
              );
            }
            const header = "timestamp_utc,event_type,ref_id,summary,actor,audit_hash\n";
            const body = events
              .map((r) =>
                [
                  new Date(r.created_at).toISOString(),
                  r.event_type,
                  r.ref_id,
                  r.summary,
                  r.actor,
                  r.audit_hash,
                ]
                  .map(csvCell)
                  .join(",")
              )
              .join("\n");
            return new Response(header + body, {
              status: 200,
              headers: baseSecurityHeaders({
                ...mcpCorsHeaders(),
                "Content-Type": "text/csv; charset=utf-8",
                "Content-Disposition": 'attachment; filename="gatekeep-audit.csv"',
              }),
            });
          }

          return jsonResponse({ events, retention_days: keyRow.retention_days }, 200, true);
        }

        return jsonResponse({ error: "Not found" }, 404, true);
      }

      // 8. 1-Click Approval Page (/approve/:token)
      const approveMatch = path.match(/^\/approve\/([0-9a-f]{32,96})$/);
      if (approveMatch) {
        const rawToken = approveMatch[1];
        if (request.method === "GET") {
          const row = await getApprovalByToken(env.DB, rawToken);
          return htmlResponse(renderApprovalPage(row, { rawToken }), row ? 200 : 404);
        }
        if (request.method === "POST") {
          const allowed = await checkHourlyRateLimit(env.CACHE, "approve", clientIp, 120);
          if (!allowed) {
            return htmlResponse(renderApprovalPage(null), 429);
          }
          const ct = request.headers.get("Content-Type") || "";
          let decision = "";
          let approver = "";
          let comment = "";
          if (ct.includes("application/json")) {
            const parsed = await readBoundedJson(request, 2048);
            if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);
            decision = String(parsed.data.decision || "");
            approver = String(parsed.data.approver || "");
            comment = String(parsed.data.comment || "");
          } else {
            const form = await request.formData();
            decision = String(form.get("decision") || "");
            approver = String(form.get("approver") || "");
            comment = String(form.get("comment") || "");
          }
          if (decision !== "approved" && decision !== "rejected") {
            const row = await getApprovalByToken(env.DB, rawToken);
            if (ct.includes("application/json")) {
              return jsonResponse({ error: "decision must be 'approved' or 'rejected'." }, 400);
            }
            return htmlResponse(
              renderApprovalPage(row, { rawToken, flash: "Invalid decision submitted." }),
              400
            );
          }
          const outcome = await decideApprovalByToken(env.DB, rawToken, decision, approver, comment);
          if (!outcome.ok && outcome.code === "not_found") {
            return ct.includes("application/json")
              ? jsonResponse({ error: "Not found" }, 404)
              : htmlResponse(renderApprovalPage(null), 404);
          }
          if (!outcome.ok && outcome.code === "already_decided") {
            return ct.includes("application/json")
              ? jsonResponse({ ok: false, error: "already_decided", status: outcome.approval.status }, 409)
              : htmlResponse(
                  renderApprovalPage(outcome.approval, {
                    rawToken,
                    flash: `Already ${String(outcome.approval.status).toUpperCase()} — no duplicate action taken.`,
                  }),
                  200
                );
          }

          // Notify Slack/Discord/Telegram of final human decision asynchronously.
          if (outcome.webhookConfig?.webhook_type) {
            ctx.waitUntil(
              dispatchWebhook(outcome.webhookConfig, {
                kind: "approval_decided",
                approval_id: outcome.approval.id,
                action: outcome.approval.action,
                summary: outcome.approval.summary,
                status: outcome.approval.status,
                approver: outcome.approval.approver,
                comment: outcome.approval.comment,
              })
            );
          }

          if (ct.includes("application/json")) {
            return jsonResponse({
              ok: true,
              approval_id: outcome.approval.id,
              status: outcome.approval.status,
              approver: outcome.approval.approver,
              audit_hash: outcome.approval.audit_hash.slice(0, 24),
            });
          }
          return htmlResponse(
            renderApprovalPage(
              { ...outcome.approval, key_label: outcome.webhookConfig.key_label, key_prefix: outcome.webhookConfig.key_prefix },
              { rawToken, flash: `Decision recorded: ${outcome.approval.status.toUpperCase()}. Agent can now resume.` }
            )
          );
        }
      }

      // 9. Console UI
      if (path === "/console" || path === "/console/") {
        return htmlResponse(renderConsolePage());
      }

      // 10. Landing Page
      if (path === "/" && request.method === "GET") {
        return htmlResponse(
          renderLandingPage({
            baseUrl,
            contactEmail,
            indieCheckoutUrl: env.LEMON_SQUEEZY_INDIE_URL || "",
            teamCheckoutUrl: env.LEMON_SQUEEZY_TEAM_URL || "",
          })
        );
      }

      return jsonResponse({ error: "Not found" }, 404);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(JSON.stringify({ event: "unhandled_error", path, method: request.method, error: msg }));
      return jsonResponse({ error: "Internal server error" }, 500, true);
    }
  },
};
