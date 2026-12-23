// Live end-to-end QA script against https://gatekeep-mcp.estimalab.workers.dev
import assert from "node:assert/strict";

const BASE = process.env.GATEKEEP_URL || "https://gatekeep-mcp.estimalab.workers.dev";

async function mcp(body, apiKey) {
  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
  const res = await fetch(`${BASE}/mcp`, { method: "POST", headers, body: JSON.stringify(body) });
  const text = await res.text();
  return {
    status: res.status,
    bytes: Buffer.byteLength(text, "utf8"),
    json: text ? JSON.parse(text) : null,
  };
}

async function main() {
  // 1. Health & discovery
  const health = await fetch(`${BASE}/health`);
  assert.equal(health.status, 200, `GET /health failed: ${health.status}`);
  console.log("PASS /health:", await health.text());

  const srv = await fetch(`${BASE}/server.json`);
  assert.equal(srv.status, 200, `GET /server.json failed: ${srv.status}`);
  const srvJson = await srv.json();
  assert.equal(srvJson.remotes[0].type, "streamable-http");
  console.log("PASS /server.json:", srvJson.name, srvJson.remotes[0].url);

  // 2. Unauth MCP initialize + tools/list
  const init = await mcp({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-11-25", clientInfo: { name: "qa-live", version: "1.0" }, capabilities: {} },
  });
  assert.equal(init.status, 200);
  assert.equal(init.json.result.protocolVersion, "2025-11-25");
  console.log("PASS MCP initialize:", init.bytes, "bytes");

  const list = await mcp({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.equal(list.status, 200);
  assert.equal(list.json.result.tools.length, 4);
  console.log("PASS MCP tools/list:", list.json.result.tools.map((t) => t.name).join(", "));

  // 3. GET /mcp returns 405
  const getMcp = await fetch(`${BASE}/mcp`);
  assert.equal(getMcp.status, 405);
  console.log("PASS GET /mcp -> 405 stateless Streamable HTTP");

  // 4. Provision key
  const keyRes = await fetch(`${BASE}/api/keys`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ label: "__qa_live_probe__" }),
  });
  assert.equal(keyRes.status, 201, `POST /api/keys failed: ${keyRes.status}`);
  const { api_key: apiKey, key_prefix: keyPrefix } = await keyRes.json();
  console.log("PASS POST /api/keys:", keyPrefix);

  // 5. SSRF block check
  const ssrf = await fetch(`${BASE}/api/me/webhook`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ webhook_type: "generic", webhook_url: "https://127.0.0.1/internal" }),
  });
  assert.equal(ssrf.status, 400);
  console.log("PASS SSRF guard blocked 127.0.0.1");

  // 6. request_approval
  const apr = await mcp(
    {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "request_approval",
        arguments: {
          summary: "QA live probe refund $12",
          action: "stripe.refund",
          risk_level: "high",
          amount_usd: 12,
          ttl_seconds: 300,
        },
      },
    },
    apiKey
  );
  assert.ok(apr.bytes < 2048, `request_approval too big: ${apr.bytes}`);
  const aprData = JSON.parse(apr.json.result.content[0].text);
  assert.equal(aprData.status, "pending");
  console.log("PASS request_approval:", apr.bytes, "bytes", aprData.approval_id);

  // 7. Approve page GET + POST + double-click 409
  const rawToken = aprData.approve_url.split("/approve/")[1];
  const aprPage = await fetch(`${BASE}/approve/${rawToken}`);
  assert.equal(aprPage.status, 200);
  assert.equal(aprPage.headers.get("referrer-policy"), "no-referrer");
  console.log("PASS GET /approve/:token (no-referrer header present)");

  const approvePost = await fetch(`${BASE}/approve/${rawToken}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision: "approved", approver: "QA Bot", comment: "Verified live" }),
  });
  assert.equal(approvePost.status, 200);
  const approveDup = await fetch(`${BASE}/approve/${rawToken}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision: "rejected", approver: "QA Bot" }),
  });
  assert.equal(approveDup.status, 409);
  console.log("PASS POST /approve/:token + duplicate 409 guard");

  // 8. check_approval_status (free, 0 gate consumed)
  const chk = await mcp(
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "check_approval_status", arguments: { approval_id: aprData.approval_id } },
    },
    apiKey
  );
  assert.ok(chk.bytes < 2048);
  const chkData = JSON.parse(chk.json.result.content[0].text);
  assert.equal(chkData.status, "approved");
  console.log("PASS check_approval_status:", chk.bytes, "bytes", chkData.status);

  // 9. Idempotency lock (acquire + conflict)
  const l1 = await mcp(
    {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "acquire_idempotency_lock", arguments: { key: "qa:ord_1", ttl_seconds: 120, owner_hint: "qa-1" } },
    },
    apiKey
  );
  const l2 = await mcp(
    {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: { name: "acquire_idempotency_lock", arguments: { key: "qa:ord_1", ttl_seconds: 120, owner_hint: "qa-2" } },
    },
    apiKey
  );
  assert.ok(l1.bytes < 2048 && l2.bytes < 2048);
  assert.equal(JSON.parse(l1.json.result.content[0].text).acquired, true);
  assert.equal(JSON.parse(l2.json.result.content[0].text).acquired, false);
  console.log("PASS acquire_idempotency_lock:", l1.bytes, "B /", l2.bytes, "B");

  // 10. Budget cap (allow 50/100 day + 50/60 month; block 20 leaving daily=50)
  const b1 = await mcp(
    {
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: { name: "check_and_consume_budget", arguments: { scope: "qa:refunds", amount: 50, daily_limit: 100, monthly_limit: 60 } },
    },
    apiKey
  );
  const b2 = await mcp(
    {
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: { name: "check_and_consume_budget", arguments: { scope: "qa:refunds", amount: 20 } },
    },
    apiKey
  );
  assert.ok(b1.bytes < 2048 && b2.bytes < 2048);
  const b2Data = JSON.parse(b2.json.result.content[0].text);
  assert.equal(b2Data.allowed, false);
  assert.equal(b2Data.daily.spent, 50);
  console.log("PASS check_and_consume_budget:", b1.bytes, "B /", b2.bytes, "B (atomic rollback verified)");

  // 11. CSV gated on Free plan
  const csv = await fetch(`${BASE}/api/audit?format=csv`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  assert.equal(csv.status, 403);
  console.log("PASS GET /api/audit?format=csv -> 403 on Free plan");

  console.log("\nALL LIVE QA CHECKS PASSED! Cleanup prefix:", keyPrefix);
}

main().catch((err) => {
  console.error("LIVE QA FAILED:", err);
  process.exit(1);
});
