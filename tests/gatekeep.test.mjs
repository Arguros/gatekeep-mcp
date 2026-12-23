// End-to-end unit & integration tests for GateKeep MCP using Node 22 built-in SQLite (mirrors D1 API).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import worker from "../src/index.js";
import { validateWebhookUrl } from "../src/webhooks.js";

const SCHEMA_SQL = readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8");

function createMockD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(SCHEMA_SQL);

  function wrapStmt(sql, boundArgs = []) {
    return {
      sql,
      boundArgs,
      bind(...args) {
        return wrapStmt(sql, args);
      },
      async first() {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...boundArgs);
        return row ? { ...row } : null;
      },
      async all() {
        const stmt = sqlite.prepare(sql);
        const rows = stmt.all(...boundArgs).map((r) => ({ ...r }));
        return { results: rows, success: true };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        if (/\bRETURNING\b/i.test(sql)) {
          const rows = stmt.all(...boundArgs).map((r) => ({ ...r }));
          return { results: rows, success: true };
        }
        const info = stmt.run(...boundArgs);
        return { success: true, meta: { changes: Number(info.changes) } };
      },
    };
  }

  return {
    prepare(sql) {
      return wrapStmt(sql);
    },
    async batch(stmts) {
      sqlite.exec("BEGIN;");
      try {
        const out = [];
        for (const s of stmts) {
          const ps = sqlite.prepare(s.sql);
          if (/\bRETURNING\b/i.test(s.sql)) {
            const rows = ps.all(...s.boundArgs).map((r) => ({ ...r }));
            out.push({ results: rows, success: true });
          } else {
            const info = ps.run(...s.boundArgs);
            out.push({ results: [], success: true, meta: { changes: Number(info.changes) } });
          }
        }
        sqlite.exec("COMMIT;");
        return out;
      } catch (e) {
        sqlite.exec("ROLLBACK;");
        throw e;
      }
    },
    _raw: sqlite,
  };
}

function createMockKV() {
  const store = new Map();
  return {
    async get(k) {
      return store.has(k) ? store.get(k) : null;
    },
    async put(k, v) {
      store.set(k, String(v));
    },
    async delete(k) {
      store.delete(k);
    },
  };
}

function createEnv() {
  return {
    DB: createMockD1(),
    CACHE: createMockKV(),
    PUBLIC_BASE_URL: "https://gatekeep-mcp.estimalab.workers.dev",
    CONTACT_EMAIL: "veltro.tools@gmail.com",
    LEMON_SQUEEZY_INDIE_URL: "",
    LEMON_SQUEEZY_TEAM_URL: "",
  };
}

function createCtx() {
  const pending = [];
  return {
    waitUntil(p) {
      pending.push(p);
    },
    async flush() {
      await Promise.all(pending);
    },
  };
}

async function callMcp(env, ctx, body, apiKey) {
  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
  const req = new Request("https://gatekeep-mcp.estimalab.workers.dev/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const res = await worker.fetch(req, env, ctx);
  const text = await res.text();
  return { status: res.status, text, bytes: Buffer.byteLength(text, "utf8"), json: text ? JSON.parse(text) : null };
}

describe("GateKeep MCP — full suite", () => {
  it("blocks SSRF private/http webhook URLs and allows HTTPS webhooks", () => {
    assert.equal(validateWebhookUrl("http://hooks.slack.com/x").ok, false);
    assert.equal(validateWebhookUrl("https://localhost/hook").ok, false);
    assert.equal(validateWebhookUrl("https://127.0.0.1/hook").ok, false);
    assert.equal(validateWebhookUrl("https://169.254.169.254/latest/meta-data").ok, false);
    assert.equal(validateWebhookUrl("https://192.168.1.1/hook").ok, false);
    assert.equal(validateWebhookUrl("https://10.0.0.5/hook").ok, false);
    assert.equal(validateWebhookUrl("https://hooks.slack.com/services/T00/B00/XXX").ok, true);
  });

  it("answers unauthenticated initialize, notifications/initialized, and tools/list with annotations", async () => {
    const env = createEnv();
    const ctx = createCtx();

    const init = await callMcp(env, ctx, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-11-25", clientInfo: { name: "test", version: "1.0" }, capabilities: {} },
    });
    assert.equal(init.status, 200);
    assert.equal(init.json.result.protocolVersion, "2025-11-25");
    assert.equal(init.json.result.serverInfo.name, "gatekeep-mcp");

    const notif = await callMcp(env, ctx, { jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(notif.status, 202);

    const list = await callMcp(env, ctx, { jsonrpc: "2.0", id: 2, method: "tools/list" });
    assert.equal(list.status, 200);
    const tools = list.json.result.tools;
    assert.equal(tools.length, 4);
    const statusTool = tools.find((t) => t.name === "check_approval_status");
    assert.equal(statusTool.annotations.readOnlyHint, true);
    assert.equal(statusTool.annotations.destructiveHint, false);
    const reqTool = tools.find((t) => t.name === "request_approval");
    assert.equal(reqTool.annotations.openWorldHint, true);
    assert.equal(reqTool.annotations.destructiveHint, false);
  });

  it("provisions key, enforces auth, runs full approval lifecycle, double-click safety, and keeps responses <2KB", async () => {
    const env = createEnv();
    const ctx = createCtx();

    // Unauth tool call blocked
    const unauth = await callMcp(env, ctx, {
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "acquire_idempotency_lock", arguments: { key: "k1" } },
    });
    assert.equal(unauth.json.result.isError, true);

    // Create free API key
    const keyRes = await worker.fetch(
      new Request("https://gatekeep-mcp.estimalab.workers.dev/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.1" },
        body: JSON.stringify({ label: "qa-agent", email: "qa@example.com" }),
      }),
      env,
      ctx
    );
    assert.equal(keyRes.status, 201);
    const keyData = await keyRes.json();
    assert.match(keyData.api_key, /^gk_live_/);
    const apiKey = keyData.api_key;

    // 1. request_approval
    const reqApr = await callMcp(
      env,
      ctx,
      {
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: {
          name: "request_approval",
          arguments: {
            summary: "Refund customer <script>alert(1)</script> $49",
            action: "stripe.refund",
            risk_level: "high",
            amount_usd: 49,
            ttl_seconds: 600,
          },
        },
      },
      apiKey
    );
    assert.ok(reqApr.bytes < 2048, `Response too large: ${reqApr.bytes}`);
    const aprPayload = JSON.parse(reqApr.json.result.content[0].text);
    assert.equal(aprPayload.status, "pending");
    assert.equal(aprPayload.gates_remaining, 99);
    const rawToken = aprPayload.approve_url.split("/approve/")[1];

    // 2. GET /approve/:token renders escaped HTML (zero XSS)
    const pageRes = await worker.fetch(
      new Request(`https://gatekeep-mcp.estimalab.workers.dev/approve/${rawToken}`),
      env,
      ctx
    );
    assert.equal(pageRes.status, 200);
    assert.equal(pageRes.headers.get("Referrer-Policy"), "no-referrer");
    const pageHtml = await pageRes.text();
    assert.ok(!pageHtml.includes("<script>alert(1)</script>"));
    assert.ok(pageHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));

    // 3. POST approve
    const form = new URLSearchParams({ decision: "approved", approver: "Yolan", comment: "Confirmed" });
    const postRes = await worker.fetch(
      new Request(`https://gatekeep-mcp.estimalab.workers.dev/approve/${rawToken}`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      }),
      env,
      ctx
    );
    assert.equal(postRes.status, 200);

    // Second POST rejected cleanly as already decided
    const post2 = await worker.fetch(
      new Request(`https://gatekeep-mcp.estimalab.workers.dev/approve/${rawToken}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "rejected", approver: "Attacker" }),
      }),
      env,
      ctx
    );
    assert.equal(post2.status, 409);

    // 4. check_approval_status is free (does not burn gate quota)
    const chk = await callMcp(
      env,
      ctx,
      {
        jsonrpc: "2.0",
        id: 12,
        method: "tools/call",
        params: { name: "check_approval_status", arguments: { approval_id: aprPayload.approval_id } },
      },
      apiKey
    );
    assert.ok(chk.bytes < 2048);
    const chkPayload = JSON.parse(chk.json.result.content[0].text);
    assert.equal(chkPayload.status, "approved");
    assert.equal(chkPayload.approver, "Yolan");
    assert.equal(chkPayload.comment, "Confirmed");
  });

  it("enforces atomic idempotency locks & dual-period transactional budgets + paywall at 100 gates", async () => {
    const env = createEnv();
    const ctx = createCtx();

    const keyRes = await worker.fetch(
      new Request("https://gatekeep-mcp.estimalab.workers.dev/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.2" },
        body: JSON.stringify({ label: "budget-test" }),
      }),
      env,
      ctx
    );
    const { api_key: apiKey } = await keyRes.json();

    // Idempotency lock: 1st acquires, 2nd skips duplicate
    const l1 = await callMcp(
      env,
      ctx,
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "acquire_idempotency_lock", arguments: { key: "charge:ord_1", ttl_seconds: 300, owner_hint: "run-a" } },
      },
      apiKey
    );
    assert.ok(l1.bytes < 2048);
    assert.equal(JSON.parse(l1.json.result.content[0].text).acquired, true);

    const l2 = await callMcp(
      env,
      ctx,
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "acquire_idempotency_lock", arguments: { key: "charge:ord_1", ttl_seconds: 300, owner_hint: "run-b" } },
      },
      apiKey
    );
    assert.ok(l2.bytes < 2048);
    const l2p = JSON.parse(l2.json.result.content[0].text);
    assert.equal(l2p.acquired, false);
    assert.equal(l2p.action, "skip_duplicate");
    assert.equal(l2p.held_by, "run-a");

    // Budget caps: allow 60/100 daily & 60/80 monthly; reject 30 (exceeds monthly 80, leaves daily at 60!)
    const b1 = await callMcp(
      env,
      ctx,
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "check_and_consume_budget", arguments: { scope: "stripe:refunds", amount: 60, daily_limit: 100, monthly_limit: 80 } },
      },
      apiKey
    );
    const b1p = JSON.parse(b1.json.result.content[0].text);
    assert.equal(b1p.allowed, true);
    assert.equal(b1p.daily.spent, 60);
    assert.equal(b1p.monthly.spent, 60);

    const b2 = await callMcp(
      env,
      ctx,
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "check_and_consume_budget", arguments: { scope: "stripe:refunds", amount: 30 } },
      },
      apiKey
    );
    assert.ok(b2.bytes < 2048);
    const b2p = JSON.parse(b2.json.result.content[0].text);
    assert.equal(b2p.allowed, false);
    assert.equal(b2p.reason, "monthly_limit_exceeded");
    assert.equal(b2p.daily.spent, 60, "Daily bucket must NOT be debited when monthly cap fails!");
    assert.equal(b2p.monthly.spent, 60);

    // Simulate quota reached (100/100) and verify clean paywall response
    env.DB._raw.prepare("UPDATE api_keys SET gates_used = 100").run();
    const blocked = await callMcp(
      env,
      ctx,
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "acquire_idempotency_lock", arguments: { key: "after_cap" } },
      },
      apiKey
    );
    assert.ok(blocked.bytes < 2048);
    assert.equal(blocked.json.result.isError, true);
    const bp = JSON.parse(blocked.json.result.content[0].text);
    assert.equal(bp.error, "quota_exceeded");
    assert.match(bp.upgrade_url, /#pricing/);
  });

  it("serves landing, console, server.json, health, and enforces CSV export gating", async () => {
    const env = createEnv();
    const ctx = createCtx();

    const landing = await worker.fetch(new Request("https://gatekeep-mcp.estimalab.workers.dev/"), env, ctx);
    assert.equal(landing.status, 200);
    assert.match(await landing.text(), /\$12\/mo HumanLayer/);

    const consoleRes = await worker.fetch(new Request("https://gatekeep-mcp.estimalab.workers.dev/console"), env, ctx);
    assert.equal(consoleRes.status, 200);

    const serverJson = await worker.fetch(new Request("https://gatekeep-mcp.estimalab.workers.dev/server.json"), env, ctx);
    assert.equal(serverJson.status, 200);
    const sj = await serverJson.json();
    assert.equal(sj.remotes[0].type, "streamable-http");

    const keyRes = await worker.fetch(
      new Request("https://gatekeep-mcp.estimalab.workers.dev/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.3" },
        body: "{}",
      }),
      env,
      ctx
    );
    const { api_key: apiKey } = await keyRes.json();

    const csvFree = await worker.fetch(
      new Request("https://gatekeep-mcp.estimalab.workers.dev/api/audit?format=csv", {
        headers: { Authorization: `Bearer ${apiKey}` },
      }),
      env,
      ctx
    );
    assert.equal(csvFree.status, 403);
  });
});
