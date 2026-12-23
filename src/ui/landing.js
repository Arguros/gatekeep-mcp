// Landing page for GateKeep MCP — developer-first, 30-second onboarding, zero friction.

import { escapeHtml } from "../crypto.js";
import { renderDocument } from "./styles.js";

const LANDING_CSS = `
.hero { padding: 64px 0 36px; text-align: center; }
.hero h1 {
  font-size: clamp(32px, 5vw, 54px); line-height: 1.08; letter-spacing: -0.035em;
  margin: 18px auto 16px; max-width: 820px; font-weight: 800;
}
.hero h1 .accent {
  background: linear-gradient(90deg, #34d399, #38bdf8);
  -webkit-background-clip: text; background-clip: text; color: transparent;
}
.hero p.lead {
  font-size: clamp(16px, 2vw, 19px); color: var(--muted);
  max-width: 680px; margin: 0 auto 28px;
}
.hero-ctas { display: flex; justify-content: center; gap: 12px; flex-wrap: wrap; }
.gap-strip {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px;
  margin: 38px auto 0; max-width: 920px; text-align: left;
}
.gap-item {
  background: rgba(15,20,28,0.85); border: 1px solid var(--border);
  border-radius: 11px; padding: 14px 16px; font-size: 13px;
}
.gap-item strong { display: block; color: var(--text); margin-bottom: 3px; font-size: 13.5px; }
.section { padding: 52px 0 0; }
.section-head { margin-bottom: 24px; }
.section-head h2 { font-size: 28px; letter-spacing: -0.025em; margin: 0 0 8px; }
.section-head p { margin: 0; color: var(--muted); font-size: 15px; }
.quickstart-grid { display: grid; grid-template-columns: minmax(0, 380px) minmax(0, 1fr); gap: 20px; align-items: start; }
.tabs { display: flex; gap: 6px; margin-bottom: 12px; flex-wrap: wrap; }
.tab {
  padding: 6px 12px; border-radius: 7px; font-size: 12.5px; font-weight: 600;
  border: 1px solid var(--border); background: #090d13; color: var(--muted); cursor: pointer;
}
.tab.active { color: #03150e; background: var(--emerald); border-color: var(--emerald); }
.key-reveal {
  margin-top: 14px; padding: 12px; border-radius: 9px;
  border: 1px solid rgba(16,185,129,0.4); background: rgba(16,185,129,0.08);
}
.key-value {
  display: flex; gap: 8px; align-items: center; margin-top: 8px;
}
.key-value code {
  flex: 1; background: #070a0f; border: 1px solid var(--border);
  padding: 8px 10px; border-radius: 7px; font-size: 12px; word-break: break-all; color: #6ee7b7;
}
.tools-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.tool-card .code-box { white-space: pre-wrap; word-break: break-word; font-size: 12px; }
.tool-card h3 {
  margin: 0 0 6px; font-size: 16px; font-family: var(--mono); color: #6ee7b7;
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
}
.tool-card p { margin: 0 0 12px; font-size: 13.5px; color: var(--muted); }
.badges { display: flex; gap: 6px; flex-wrap: wrap; }
.pricing-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.plan-card { display: flex; flex-direction: column; justify-content: space-between; }
.plan-card.featured {
  border-color: rgba(16,185,129,0.6);
  box-shadow: 0 0 36px rgba(16,185,129,0.1);
}
.price { font-size: 36px; font-weight: 800; letter-spacing: -0.03em; margin: 10px 0 4px; }
.price span { font-size: 14px; font-weight: 500; color: var(--muted); }
.plan-list { list-style: none; padding: 0; margin: 16px 0 22px; font-size: 13.5px; color: var(--muted); }
.plan-list li { padding: 5px 0; border-bottom: 1px solid rgba(255,255,255,0.04); }
.plan-list li:last-child { border-bottom: none; }
.table-wrap { overflow-x: auto; }
table.cmp { width: 100%; border-collapse: collapse; font-size: 13.5px; }
table.cmp th, table.cmp td {
  padding: 12px 14px; border-bottom: 1px solid var(--border); text-align: left;
}
table.cmp th { color: var(--muted); font-weight: 600; font-size: 12.5px; text-transform: uppercase; letter-spacing: 0.04em; }
.modal-backdrop {
  position: fixed; inset: 0; background: rgba(4,7,11,0.78);
  display: grid; place-items: center; z-index: 80; padding: 16px;
}
.modal { width: 100%; max-width: 440px; }
.msg { font-size: 13px; margin-top: 10px; }
.msg.ok { color: #6ee7b7; }
.msg.err { color: #fda4af; }
@media (max-width: 900px) {
  .gap-strip, .quickstart-grid, .tools-grid, .pricing-grid { grid-template-columns: 1fr; }
}
`;

export function renderLandingPage({ baseUrl, contactEmail, indieCheckoutUrl, teamCheckoutUrl }) {
  const safeBase = escapeHtml(baseUrl);
  const safeMcpUrl = escapeHtml(`${baseUrl}/mcp`);
  const safeEmail = escapeHtml(contactEmail);

  const clientConfigJson = JSON.stringify({
    baseUrl,
    mcpUrl: `${baseUrl}/mcp`,
    indieCheckoutUrl: indieCheckoutUrl || "",
    teamCheckoutUrl: teamCheckoutUrl || "",
  }).replace(/</g, "\\u003c");

  const body = `
<header class="nav">
  <div class="wrap nav-inner">
    <a href="/" class="brand">
      <span class="brand-dot">G</span>
      <span>GateKeep <span style="color:var(--emerald);font-weight:600">MCP</span></span>
    </a>
    <nav class="nav-links">
      <a href="#quickstart" class="hide-sm">Quickstart</a>
      <a href="#tools" class="hide-sm">Tools</a>
      <a href="#pricing" class="hide-sm">Pricing</a>
      <a href="/console">Console</a>
      <a href="#quickstart" class="btn btn-primary btn-sm">Get Free Key</a>
    </nav>
  </div>
</header>

<main class="wrap">
  <section class="hero">
    <span class="pill pill-emerald">Streamable HTTP MCP · Cloudflare Edge · &lt;500 B responses</span>
    <h1>The <span class="accent">$12/mo HumanLayer</span> Alternative</h1>
    <p class="lead">
      Human-in-the-loop approvals, atomic idempotency locks, and hard budget caps for
      Claude, Cursor &amp; AI agents. Stop duplicate retries and rogue actions in 30 seconds.
    </p>
    <div class="hero-ctas">
      <a href="#quickstart" class="btn btn-primary">Generate Free API Key (No Card)</a>
      <a href="/console" class="btn">Open Key Console</a>
      <a href="/server.json" class="btn">View server.json</a>
    </div>

    <div class="gap-strip">
      <div class="gap-item">
        <strong style="color:#fda4af">HumanLayer Cloud retired</strong>
        <span class="muted">Acquired by Factory on Nov 4, 2026; hosted service closed.</span>
      </div>
      <div class="gap-item">
        <strong style="color:#fcd34d">gotoHuman jumps to $79/mo</strong>
        <span class="muted">Team starts at $79/mo and Business at $350/mo — no indie tier.</span>
      </div>
      <div class="gap-item">
        <strong style="color:#6ee7b7">GateKeep: Free → $12 → $29</strong>
        <span class="muted">4 compact tools, 1-click Web/Slack/Discord/Telegram gates &amp; D1 locks.</span>
      </div>
    </div>
  </section>

  <section id="quickstart" class="section">
    <div class="section-head">
      <h2>30-Second Quickstart</h2>
      <p>Generate a free API key immediately (100 gates/month, 7-day tamper-evident audit log, no credit card).</p>
    </div>
    <div class="quickstart-grid">
      <div class="card">
        <form id="key-form">
          <div style="margin-bottom:12px">
            <label class="label" for="key-label">Workspace / Agent label</label>
            <input class="input" id="key-label" name="label" maxlength="60" placeholder="claude-prod-agent" />
          </div>
          <div style="margin-bottom:14px">
            <label class="label" for="key-email">Email (optional — updates &amp; upgrade receipts)</label>
            <input class="input" id="key-email" name="email" type="email" maxlength="120" placeholder="you@company.com" />
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%" id="key-btn">Create Free API Key</button>
          <div id="key-msg" class="msg"></div>
        </form>

        <div id="key-reveal" class="key-reveal hidden">
          <div style="font-size:12.5px;font-weight:700;color:#6ee7b7">Save this key now — shown only once</div>
          <div class="key-value">
            <code id="raw-key"></code>
            <button type="button" class="btn btn-sm" id="copy-key-btn">Copy</button>
          </div>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary btn-sm" id="live-demo-btn">⚡ Try Live 1-Click Approval (5s)</button>
            <a id="open-console-link" href="/console" class="btn btn-sm">Configure Slack / Discord / Telegram →</a>
          </div>
          <div id="demo-box" class="hidden" style="margin-top:10px;padding:10px;border-radius:8px;background:#070a0f;border:1px solid var(--border);font-size:12.5px">
            <div id="demo-status" class="muted">Waiting for human decision...</div>
            <div style="margin-top:6px"><a id="demo-link" href="#" target="_blank" rel="noopener" style="font-weight:700">Open 1-Click Approval Card ↗</a></div>
          </div>
        </div>
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px">
          <div class="tabs" style="margin-bottom:0">
            <button type="button" class="tab active" data-tab="claude">Claude Code</button>
            <button type="button" class="tab" data-tab="cursor">Cursor mcp.json</button>
            <button type="button" class="tab" data-tab="http">n8n / curl HTTP</button>
          </div>
          <button type="button" class="btn btn-sm" id="copy-snippet-btn">Copy Snippet</button>
        </div>
        <pre class="code-box" id="snippet-box"></pre>
        <p class="muted" style="font-size:12.5px;margin:10px 0 0">
          Remote endpoint: <code class="mono" style="color:var(--text)">${safeMcpUrl}</code> · Stateless Streamable HTTP (JSON-RPC 2.0)
        </p>
      </div>
    </div>
  </section>

  <section id="tools" class="section">
    <div class="section-head">
      <h2>4 Ultra-Compact MCP Tools</h2>
      <p>Every tool response stays under 2 KB (typically 250–450 bytes) with Claude Connectors-compliant annotations.</p>
    </div>
    <div class="tools-grid">
      <div class="card tool-card">
        <h3>
          <span>request_approval</span>
          <span class="badges"><span class="pill pill-sky">openWorld</span><span class="pill">non-destructive</span></span>
        </h3>
        <p>Creates a 1-click human approval card, triggers Slack / Discord / Telegram / HTTPS webhook, and returns an <code>approval_id</code> + secret URL.</p>
        <pre class="code-box">{"approval_id":"apr_8f1c...","status":"pending","risk_level":"high","approve_url":"${safeBase}/approve/...","webhook":"queued:slack","gates_remaining":99}</pre>
      </div>

      <div class="card tool-card">
        <h3>
          <span>check_approval_status</span>
          <span class="badges"><span class="pill pill-emerald">readOnly</span><span class="pill pill-emerald">idempotent</span></span>
        </h3>
        <p>Returns <code>pending</code>, <code>approved</code>, <code>rejected</code>, or <code>expired</code>, approver name, comment, and SHA-256 audit hash. Polling is free (0 gates).</p>
        <pre class="code-box">{"approval_id":"apr_8f1c...","status":"approved","approver":"Alex","comment":"Ship it","decided_at":"2026-12-23T07:05:12Z","audit_hash":"9e4a1f..."}</pre>
      </div>

      <div class="card tool-card">
        <h3>
          <span>acquire_idempotency_lock</span>
          <span class="badges"><span class="pill pill-amber">atomic D1</span><span class="pill">non-destructive</span></span>
        </h3>
        <p>Single-statement atomic SQLite upsert lock stops duplicate Stripe charges, emails, or CRM writes caused by MCP timeouts &amp; retries.</p>
        <pre class="code-box">{"key":"refund:ch_123","acquired":false,"held_by":"run-42","retry_after_s":241,"action":"skip_duplicate","gates_remaining":97}</pre>
      </div>

      <div class="card tool-card">
        <h3>
          <span>check_and_consume_budget</span>
          <span class="badges"><span class="pill pill-amber">transactional</span><span class="pill">USD / count</span></span>
        </h3>
        <p>Enforces daily &amp; monthly UTC caps in one D1 transaction batch. Neither bucket is debited if either limit would fail. Pass <code>amount: 0</code> to peek.</p>
        <pre class="code-box">{"scope":"stripe:refunds","allowed":false,"reason":"daily_limit_exceeded","action":"BLOCK_DO_NOT_PROCEED","daily":{"spent":75,"limit":100,"remaining":25}}</pre>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="section-head">
      <h2>Market Comparison</h2>
      <p>Built specifically for indie builders and lean teams running production AI agents.</p>
    </div>
    <div class="card table-wrap" style="padding:0">
      <table class="cmp">
        <thead>
          <tr>
            <th>Capability</th>
            <th style="color:#6ee7b7">GateKeep MCP</th>
            <th>HumanLayer Cloud</th>
            <th>gotoHuman</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Hosted Cloud Status</td>
            <td><span class="pill pill-emerald">Live (Edge)</span></td>
            <td><span class="pill pill-rose">Retired (Nov 2026)</span></td>
            <td>Live</td>
          </tr>
          <tr>
            <td>Entry Paid Tier</td>
            <td><strong>$12/mo Indie</strong> · $29/mo Team</td>
            <td>—</td>
            <td>$79/mo Team ($350/mo Business)</td>
          </tr>
          <tr>
            <td>1-Click Approvals (Web + Chat)</td>
            <td>Web, Slack, Discord, Telegram</td>
            <td>—</td>
            <td>Web / Slack</td>
          </tr>
          <tr>
            <td>Atomic Idempotency Locks</td>
            <td>Yes (D1 single-statement)</td>
            <td>No</td>
            <td>No</td>
          </tr>
          <tr>
            <td>Daily / Monthly Budget Caps</td>
            <td>Yes (atomic batch tx)</td>
            <td>No</td>
            <td>No</td>
          </tr>
          <tr>
            <td>MCP Token Footprint</td>
            <td>&lt;500 B avg (&lt;2 KB hard cap)</td>
            <td>—</td>
            <td>Larger form schemas</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <section id="pricing" class="section">
    <div class="section-head">
      <h2>Simple, Predictable Pricing</h2>
      <p>Start free with zero card required. Upgrade only when your agents hit real volume.</p>
    </div>
    <div class="pricing-grid">
      <div class="card plan-card">
        <div>
          <span class="pill">Free</span>
          <div class="price">$0<span> / month</span></div>
          <p class="muted" style="font-size:13px;margin:0">Test real safety gates in minutes.</p>
          <ul class="plan-list">
            <li>100 gates / month (polling is free)</li>
            <li>7-day tamper-evident audit log</li>
            <li>1-click web approvals + webhook alerts</li>
            <li>Atomic idempotency locks &amp; budget caps</li>
          </ul>
        </div>
        <a href="#quickstart" class="btn" style="width:100%">Start Free</a>
      </div>

      <div class="card plan-card featured">
        <div>
          <span class="pill pill-emerald">Indie · Most Popular</span>
          <div class="price">$12<span> / month</span></div>
          <p class="muted" style="font-size:13px;margin:0">Built for solo builders &amp; client automations.</p>
          <ul class="plan-list">
            <li>2,000 gates / month</li>
            <li>90-day audit log retention</li>
            <li>Slack, Discord, Telegram &amp; HTTPS webhooks</li>
            <li>Priority email support</li>
          </ul>
        </div>
        <button type="button" class="btn btn-primary" style="width:100%" data-upgrade="indie">Upgrade to Indie — $12/mo</button>
      </div>

      <div class="card plan-card">
        <div>
          <span class="pill pill-sky">Team</span>
          <div class="price">$29<span> / month</span></div>
          <p class="muted" style="font-size:13px;margin:0">Production agents, compliance &amp; exports.</p>
          <ul class="plan-list">
            <li>Unlimited gates (fair use)</li>
            <li>1-year exportable CSV / JSON audit log</li>
            <li>All webhook channels + REST API</li>
            <li>Direct support (${safeEmail})</li>
          </ul>
        </div>
        <button type="button" class="btn" style="width:100%" data-upgrade="team">Upgrade to Team — $29/mo</button>
      </div>
    </div>
  </section>
</main>

<div id="upgrade-modal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="modal-title">
  <div class="card modal">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <h3 id="modal-title" style="margin:0;font-size:18px">Reserve Paid Tier</h3>
      <button type="button" class="btn btn-sm" id="modal-close">✕</button>
    </div>
    <p class="muted" style="font-size:13.5px;margin:0 0 14px" id="modal-desc">
      Lemon Squeezy checkout is launching now. Leave your email to lock early pricing and get your upgrade link immediately when live.
    </p>
    <form id="waitlist-form">
      <input type="hidden" id="wl-plan" value="indie" />
      <div style="margin-bottom:10px">
        <label class="label" for="wl-email">Work email</label>
        <input class="input" id="wl-email" type="email" required placeholder="you@company.com" />
      </div>
      <div style="margin-bottom:12px">
        <label class="label" for="wl-note">Expected monthly gate volume / tools (optional)</label>
        <input class="input" id="wl-note" maxlength="160" placeholder="e.g. Claude + n8n, Stripe refunds" />
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%" id="wl-submit">Join Priority Upgrade List</button>
      <div id="wl-msg" class="msg"></div>
    </form>
  </div>
</div>

<footer class="footer">
  <div class="wrap" style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap">
    <div>GateKeep MCP · Built by <strong>VELTRO</strong></div>
    <div style="display:flex;gap:18px;flex-wrap:wrap">
      <a href="/console">Console</a>
      <a href="/health">Health</a>
      <a href="/server.json">server.json</a>
      <a href="mailto:${safeEmail}">${safeEmail}</a>
    </div>
  </div>
</footer>
`;

  const script = `
(function() {
  const CFG = ${clientConfigJson};
  let currentKey = "YOUR_GK_LIVE_KEY";
  let currentTab = "claude";

  function snippetFor(tab, key) {
    if (tab === "claude") {
      return 'claude mcp add --transport http gatekeep ' + CFG.mcpUrl + ' \\\\\\n  --header "Authorization: Bearer ' + key + '"';
    }
    if (tab === "cursor") {
      return JSON.stringify({
        mcpServers: {
          gatekeep: {
            url: CFG.mcpUrl,
            headers: { Authorization: "Bearer " + key }
          }
        }
      }, null, 2);
    }
    return 'curl -X POST "' + CFG.baseUrl + '/api/tools/acquire_idempotency_lock" \\\\\\n  -H "Authorization: Bearer ' + key + '" \\\\\\n  -H "Content-Type: application/json" \\\\\\n  -d \\'{"key":"refund:ch_123","ttl_seconds":300,"owner_hint":"n8n-run-1"}\\'';
  }

  const snippetBox = document.getElementById("snippet-box");
  function renderSnippet() {
    snippetBox.textContent = snippetFor(currentTab, currentKey);
  }
  renderSnippet();

  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-tab]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentTab = btn.getAttribute("data-tab") || "claude";
      renderSnippet();
    });
  });

  document.getElementById("copy-snippet-btn").addEventListener("click", async (e) => {
    await navigator.clipboard.writeText(snippetBox.textContent || "");
    const t = e.target;
    const prev = t.textContent;
    t.textContent = "Copied!";
    setTimeout(() => { t.textContent = prev; }, 1400);
  });

  document.getElementById("copy-key-btn").addEventListener("click", async (e) => {
    await navigator.clipboard.writeText(document.getElementById("raw-key").textContent || "");
    const t = e.target;
    t.textContent = "Copied!";
    setTimeout(() => { t.textContent = "Copy"; }, 1400);
  });

  let demoTimer = null;
  document.getElementById("live-demo-btn").addEventListener("click", async () => {
    if (!currentKey.startsWith("gk_live_")) return;
    const btn = document.getElementById("live-demo-btn");
    const box = document.getElementById("demo-box");
    const st = document.getElementById("demo-status");
    const link = document.getElementById("demo-link");
    if (demoTimer) { clearInterval(demoTimer); demoTimer = null; }
    btn.disabled = true;
    box.classList.remove("hidden");
    st.textContent = "Creating real D1 approval gate...";
    try {
      const res = await fetch("/api/tools/request_approval", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + currentKey },
        body: JSON.stringify({
          summary: "Issue $49.00 Stripe refund for order #ORD-4821",
          action: "stripe.refund",
          risk_level: "high",
          amount_usd: 49,
          ttl_seconds: 600,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || "Demo request failed");
      link.href = data.approve_url;
      st.textContent = "PENDING (" + data.approval_id + ") — click the link below and Approve/Reject to see live polling:";
      let polls = 0;
      demoTimer = setInterval(async () => {
        polls++;
        if (polls > 40) { clearInterval(demoTimer); demoTimer = null; return; }
        try {
          const r = await fetch("/api/tools/check_approval_status", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": "Bearer " + currentKey },
            body: JSON.stringify({ approval_id: data.approval_id }),
          });
          const s = await r.json();
          if (s.status && s.status !== "pending") {
            clearInterval(demoTimer);
            demoTimer = null;
            st.textContent = "DECIDED: " + String(s.status).toUpperCase() + (s.approver ? " by " + s.approver : "") + " · audit " + s.audit_hash;
            st.style.color = s.status === "approved" ? "#6ee7b7" : "#fda4af";
          }
        } catch {}
      }, 2500);
    } catch (err) {
      st.textContent = err.message || "Error running demo.";
      st.style.color = "#fda4af";
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("key-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("key-btn");
    const msg = document.getElementById("key-msg");
    btn.disabled = true;
    msg.className = "msg";
    msg.textContent = "Provisioning key...";
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: document.getElementById("key-label").value.trim(),
          email: document.getElementById("key-email").value.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create API key");
      currentKey = data.api_key;
      document.getElementById("raw-key").textContent = data.api_key;
      document.getElementById("open-console-link").href = "/console#key=" + encodeURIComponent(data.api_key);
      document.getElementById("key-reveal").classList.remove("hidden");
      renderSnippet();
      msg.className = "msg ok";
      msg.textContent = "Free API key ready (100 gates/mo, 7d audit log).";
    } catch (err) {
      msg.className = "msg err";
      msg.textContent = err.message || "Error creating key.";
    } finally {
      btn.disabled = false;
    }
  });

  const modal = document.getElementById("upgrade-modal");
  document.querySelectorAll("[data-upgrade]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const plan = btn.getAttribute("data-upgrade") || "indie";
      if (plan === "indie" && CFG.indieCheckoutUrl) {
        window.open(CFG.indieCheckoutUrl, "_blank", "noopener");
        return;
      }
      if (plan === "team" && CFG.teamCheckoutUrl) {
        window.open(CFG.teamCheckoutUrl, "_blank", "noopener");
        return;
      }
      document.getElementById("wl-plan").value = plan;
      document.getElementById("modal-title").textContent =
        plan === "team" ? "Upgrade to Team ($29/mo)" : "Upgrade to Indie ($12/mo)";
      document.getElementById("wl-msg").textContent = "";
      modal.classList.remove("hidden");
    });
  });

  document.getElementById("modal-close").addEventListener("click", () => modal.classList.add("hidden"));
  modal.addEventListener("click", (e) => { if (e.target === modal) modal.classList.add("hidden"); });

  document.getElementById("waitlist-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("wl-submit");
    const msg = document.getElementById("wl-msg");
    btn.disabled = true;
    msg.className = "msg";
    msg.textContent = "Saving...";
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan: document.getElementById("wl-plan").value,
          email: document.getElementById("wl-email").value.trim(),
          note: document.getElementById("wl-note").value.trim(),
          api_key_prefix: currentKey.startsWith("gk_live_") ? currentKey.slice(0, 14) : "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to join waitlist");
      msg.className = "msg ok";
      msg.textContent = "Reserved! We'll email your Lemon Squeezy checkout link as soon as it opens.";
    } catch (err) {
      msg.className = "msg err";
      msg.textContent = err.message || "Request failed.";
    } finally {
      btn.disabled = false;
    }
  });
})();
`;

  return renderDocument({
    title: "GateKeep MCP — The $12/mo HumanLayer Alternative for AI Agents",
    description:
      "Human-in-the-loop 1-click approvals, atomic idempotency locks, and budget caps for Claude, Cursor & AI agents. Free 100 gates/mo.",
    body,
    extraCss: LANDING_CSS,
    script,
  });
}
