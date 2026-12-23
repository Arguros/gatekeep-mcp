// Mini-console dashboard (/console) for API key usage, webhook config, approvals, and audit log.

import { renderDocument } from "./styles.js";

const CONSOLE_CSS = `
.grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
.meter { height: 10px; background: #090d13; border: 1px solid var(--border); border-radius: 999px; overflow: hidden; margin: 10px 0 6px; }
.meter > div { height: 100%; background: linear-gradient(90deg, #10b981, #38bdf8); transition: width .25s; }
table.log { width: 100%; border-collapse: collapse; font-size: 12.5px; }
table.log th, table.log td { padding: 9px 10px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: top; }
table.log th { color: var(--muted); font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; }
.row-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
.msg { font-size: 13px; margin-top: 8px; }
.msg.ok { color: #6ee7b7; }
.msg.err { color: #fda4af; }
@media (max-width: 860px) { .grid-2 { grid-template-columns: 1fr; } }
`;

export function renderConsolePage() {
  const body = `
<header class="nav">
  <div class="wrap nav-inner">
    <a href="/" class="brand">
      <span class="brand-dot">G</span>
      <span>GateKeep <span style="color:var(--emerald);font-weight:600">Console</span></span>
    </a>
    <nav class="nav-links">
      <a href="/#quickstart">Get Key</a>
      <a href="/#pricing">Pricing</a>
      <a href="/" class="btn btn-sm">← Back to Docs</a>
    </nav>
  </div>
</header>

<main class="wrap" style="padding-top:34px">
  <div class="card" style="margin-bottom:18px">
    <div class="row-head" style="margin-bottom:10px">
      <div>
        <h1 style="margin:0;font-size:22px">API Key Console</h1>
        <p class="muted" style="margin:4px 0 0;font-size:13.5px">Paste your <code>gk_live_...</code> key to manage webhooks and inspect your tamper-evident audit log.</p>
      </div>
      <span class="pill" id="plan-pill">Not connected</span>
    </div>
    <form id="auth-form" style="display:flex;gap:10px;flex-wrap:wrap">
      <input class="input mono" id="api-key-input" type="password" placeholder="gk_live_..." style="flex:1;min-width:240px" autocomplete="off" />
      <button type="submit" class="btn btn-primary">Load Console</button>
      <button type="button" class="btn" id="clear-key-btn">Clear</button>
    </form>
    <div id="auth-msg" class="msg"></div>
  </div>

  <div id="dashboard" class="hidden">
    <div class="grid-2" style="margin-bottom:18px">
      <div class="card">
        <div class="row-head">
          <h2 style="margin:0;font-size:17px">Monthly Gate Quota</h2>
          <button type="button" class="btn btn-sm" id="refresh-btn">Refresh</button>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:14px">
          <span id="usage-text" class="mono">0 / 100 gates</span>
          <span id="retention-text" class="muted">7d log</span>
        </div>
        <div class="meter"><div id="usage-bar" style="width:0%"></div></div>
        <div style="font-size:12.5px;color:var(--muted);margin-top:8px">
          Key: <code id="key-prefix" class="mono"></code> · Label: <span id="key-label-view"></span><br />
          Resets: <span id="reset-text"></span> UTC · Polling <code>check_approval_status</code> is free.
        </div>
        <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">
          <a href="/#pricing" class="btn btn-primary btn-sm">Upgrade Plan</a>
          <button type="button" class="btn btn-sm" id="export-json-btn">Export JSON</button>
          <button type="button" class="btn btn-sm" id="export-csv-btn">Export CSV (Team)</button>
        </div>
      </div>

      <div class="card">
        <div class="row-head">
          <h2 style="margin:0;font-size:17px">Alert Webhook Channel</h2>
          <span class="pill" id="wh-status-pill">none</span>
        </div>
        <form id="wh-form">
          <div style="margin-bottom:10px">
            <label class="label" for="wh-type">Channel</label>
            <select class="select" id="wh-type">
              <option value="">Disabled (web URL only)</option>
              <option value="slack">Slack Incoming Webhook</option>
              <option value="discord">Discord Webhook</option>
              <option value="telegram">Telegram Bot</option>
              <option value="generic">Generic HTTPS Webhook</option>
            </select>
          </div>
          <div id="wh-url-group" style="margin-bottom:10px">
            <label class="label" for="wh-url">HTTPS Webhook URL</label>
            <input class="input mono" id="wh-url" type="url" placeholder="https://hooks.slack.com/services/..." />
          </div>
          <div id="wh-tg-group" class="hidden" style="margin-bottom:10px">
            <div style="margin-bottom:8px">
              <label class="label" for="tg-token">Telegram Bot Token</label>
              <input class="input mono" id="tg-token" type="password" placeholder="123456:ABC-DEF..." />
            </div>
            <div>
              <label class="label" for="tg-chat">Telegram Chat ID</label>
              <input class="input mono" id="tg-chat" placeholder="-1001234567890" />
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="submit" class="btn btn-primary btn-sm">Save Webhook</button>
            <button type="button" class="btn btn-sm" id="wh-test-btn">Send Test Alert</button>
          </div>
          <div id="wh-msg" class="msg"></div>
        </form>
      </div>
    </div>

    <div class="card" style="margin-bottom:18px;overflow-x:auto">
      <div class="row-head">
        <h2 style="margin:0;font-size:17px">Recent Approvals</h2>
        <span class="muted" style="font-size:12.5px" id="apr-count">0 items</span>
      </div>
      <table class="log">
        <thead>
          <tr><th>ID</th><th>Status</th><th>Risk</th><th>Action / Summary</th><th>Approver</th><th>Webhook</th><th>Audit Hash</th></tr>
        </thead>
        <tbody id="approvals-body"></tbody>
      </table>
    </div>

    <div class="card" style="overflow-x:auto">
      <div class="row-head">
        <h2 style="margin:0;font-size:17px">Tamper-Evident Audit Log</h2>
        <span class="muted" style="font-size:12.5px" id="aud-count">0 events</span>
      </div>
      <table class="log">
        <thead>
          <tr><th>Time (UTC)</th><th>Event</th><th>Ref</th><th>Summary</th><th>Actor</th><th>Hash</th></tr>
        </thead>
        <tbody id="audit-body"></tbody>
      </table>
    </div>
  </div>
</main>
`;

  const script = `
(function() {
  let apiKey = "";
  const input = document.getElementById("api-key-input");
  const authMsg = document.getElementById("auth-msg");
  const dash = document.getElementById("dashboard");

  // Read optional #key=... fragment and immediately clear it from the address bar.
  if (location.hash && location.hash.startsWith("#key=")) {
    const candidate = decodeURIComponent(location.hash.slice(5));
    history.replaceState(null, "", location.pathname);
    if (candidate.startsWith("gk_live_")) {
      apiKey = candidate;
      sessionStorage.setItem("gk_api_key", apiKey);
    }
  } else {
    apiKey = sessionStorage.getItem("gk_api_key") || "";
  }
  if (apiKey) input.value = apiKey;

  function authHeaders() {
    return { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" };
  }

  function td(text, cls) {
    const el = document.createElement("td");
    el.textContent = text == null ? "" : String(text);
    if (cls) el.className = cls;
    return el;
  }

  function statusBadge(status) {
    const el = document.createElement("span");
    const cls = status === "approved" || status === "sent" ? "pill pill-emerald"
      : status === "rejected" || status === "expired" || status === "critical" || status === "high" ? "pill pill-rose"
      : status === "pending" || status === "medium" ? "pill pill-amber" : "pill";
    el.className = cls;
    el.textContent = status;
    return el;
  }

  function syncWhFields() {
    const t = document.getElementById("wh-type").value;
    document.getElementById("wh-url-group").classList.toggle("hidden", !t || t === "telegram");
    document.getElementById("wh-tg-group").classList.toggle("hidden", t !== "telegram");
  }
  document.getElementById("wh-type").addEventListener("change", syncWhFields);

  async function loadAll() {
    if (!apiKey) return;
    authMsg.className = "msg";
    authMsg.textContent = "Loading...";
    try {
      const [meRes, aprRes, audRes] = await Promise.all([
        fetch("/api/me", { headers: authHeaders() }),
        fetch("/api/approvals", { headers: authHeaders() }),
        fetch("/api/audit", { headers: authHeaders() }),
      ]);
      const me = await meRes.json();
      if (!meRes.ok) throw new Error(me.error || "Invalid API key");
      const apr = await aprRes.json();
      const aud = await audRes.json();

      dash.classList.remove("hidden");
      authMsg.className = "msg ok";
      authMsg.textContent = "Connected.";

      const pill = document.getElementById("plan-pill");
      pill.textContent = String(me.plan).toUpperCase() + " PLAN";
      pill.className = me.plan === "team" ? "pill pill-sky" : me.plan === "indie" ? "pill pill-emerald" : "pill";

      document.getElementById("usage-text").textContent = me.gates_used + " / " + me.monthly_gate_limit + " gates";
      document.getElementById("retention-text").textContent = me.retention_days + "d retention";
      const pct = Math.min(100, Math.round((me.gates_used / Math.max(1, me.monthly_gate_limit)) * 100));
      document.getElementById("usage-bar").style.width = pct + "%";
      document.getElementById("key-prefix").textContent = me.key_prefix + "...";
      document.getElementById("key-label-view").textContent = me.label;
      document.getElementById("reset-text").textContent = me.reset_at.slice(0, 10);

      document.getElementById("wh-status-pill").textContent = me.webhook_type ? me.webhook_type + " (configured)" : "none";
      document.getElementById("wh-type").value = me.webhook_type || "";
      document.getElementById("wh-url").placeholder = me.webhook_url_masked || "https://hooks.slack.com/services/...";
      document.getElementById("tg-chat").value = me.telegram_chat_id || "";
      syncWhFields();

      const aprBody = document.getElementById("approvals-body");
      aprBody.innerHTML = "";
      const aRows = apr.approvals || [];
      document.getElementById("apr-count").textContent = aRows.length + " items";
      if (aRows.length === 0) {
        const tr = document.createElement("tr");
        const cell = td("No approvals yet. Call request_approval from Claude or Cursor.", "muted");
        cell.colSpan = 7;
        tr.appendChild(cell);
        aprBody.appendChild(tr);
      } else {
        aRows.forEach((r) => {
          const tr = document.createElement("tr");
          tr.appendChild(td(r.id, "mono"));
          const stTd = document.createElement("td"); stTd.appendChild(statusBadge(r.status)); tr.appendChild(stTd);
          const rkTd = document.createElement("td"); rkTd.appendChild(statusBadge(r.risk_level)); tr.appendChild(rkTd);
          tr.appendChild(td(r.action + " — " + r.summary));
          tr.appendChild(td(r.approver || "—"));
          tr.appendChild(td(r.webhook_status || "none", "mono"));
          tr.appendChild(td((r.audit_hash || "").slice(0, 12), "mono muted"));
          aprBody.appendChild(tr);
        });
      }

      const audBody = document.getElementById("audit-body");
      audBody.innerHTML = "";
      const lRows = aud.events || [];
      document.getElementById("aud-count").textContent = lRows.length + " events";
      if (lRows.length === 0) {
        const tr = document.createElement("tr");
        const cell = td("No audit events in retention window yet.", "muted");
        cell.colSpan = 6;
        tr.appendChild(cell);
        audBody.appendChild(tr);
      } else {
        lRows.forEach((r) => {
          const tr = document.createElement("tr");
          tr.appendChild(td(new Date(r.created_at).toISOString().replace("T", " ").slice(0, 19), "mono muted"));
          tr.appendChild(td(r.event_type, "mono"));
          tr.appendChild(td(r.ref_id || "—", "mono"));
          tr.appendChild(td(r.summary));
          tr.appendChild(td(r.actor || "—"));
          tr.appendChild(td((r.audit_hash || "").slice(0, 12), "mono muted"));
          audBody.appendChild(tr);
        });
      }
    } catch (err) {
      dash.classList.add("hidden");
      authMsg.className = "msg err";
      authMsg.textContent = err.message || "Unable to authenticate.";
    }
  }

  document.getElementById("auth-form").addEventListener("submit", (e) => {
    e.preventDefault();
    apiKey = input.value.trim();
    sessionStorage.setItem("gk_api_key", apiKey);
    loadAll();
  });

  document.getElementById("clear-key-btn").addEventListener("click", () => {
    apiKey = "";
    input.value = "";
    sessionStorage.removeItem("gk_api_key");
    dash.classList.add("hidden");
    authMsg.textContent = "";
  });

  document.getElementById("refresh-btn").addEventListener("click", loadAll);

  document.getElementById("wh-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = document.getElementById("wh-msg");
    msg.className = "msg";
    msg.textContent = "Saving webhook...";
    try {
      const payload = {
        webhook_type: document.getElementById("wh-type").value || null,
        webhook_url: document.getElementById("wh-url").value.trim() || null,
        telegram_bot_token: document.getElementById("tg-token").value.trim() || null,
        telegram_chat_id: document.getElementById("tg-chat").value.trim() || null,
      };
      const res = await fetch("/api/me/webhook", {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save webhook");
      msg.className = "msg ok";
      msg.textContent = "Webhook saved.";
      document.getElementById("wh-url").value = "";
      document.getElementById("tg-token").value = "";
      await loadAll();
    } catch (err) {
      msg.className = "msg err";
      msg.textContent = err.message || "Error saving webhook.";
    }
  });

  document.getElementById("wh-test-btn").addEventListener("click", async () => {
    const msg = document.getElementById("wh-msg");
    msg.className = "msg";
    msg.textContent = "Sending test ping...";
    try {
      const res = await fetch("/api/me/webhook/test", { method: "POST", headers: authHeaders() });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.status || data.error || "Test failed");
      msg.className = "msg ok";
      msg.textContent = "Test delivered (" + data.status + ").";
    } catch (err) {
      msg.className = "msg err";
      msg.textContent = err.message || "Webhook test failed.";
    }
  });

  async function downloadAudit(format) {
    const res = await fetch("/api/audit?format=" + format, { headers: authHeaders() });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Export failed" }));
      alert(err.error || "Export requires Team plan.");
      return;
    }
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "gatekeep-audit." + format;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  document.getElementById("export-json-btn").addEventListener("click", () => downloadAudit("json"));
  document.getElementById("export-csv-btn").addEventListener("click", () => downloadAudit("csv"));

  if (apiKey) loadAll();
})();
`;

  return renderDocument({
    title: "GateKeep MCP — Console & Audit Log",
    description: "Manage GateKeep webhooks, quota usage, approvals, and tamper-evident audit logs.",
    body,
    extraCss: CONSOLE_CSS,
    script,
  });
}
