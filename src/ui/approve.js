// Ultra-clean 1-click Approval/Reject page (/approve/:token).
// All user-provided fields are strictly HTML-escaped; works without JS via standard POST form.

import { escapeHtml } from "../crypto.js";
import { renderDocument } from "./styles.js";

const APPROVE_CSS = `
.approve-shell { max-width: 600px; margin: 48px auto; padding: 0 18px; }
.meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 16px 0; font-size: 13px; }
.meta-cell { background: #090d13; border: 1px solid var(--border); border-radius: 9px; padding: 10px 12px; }
.meta-cell span { display: block; font-size: 11px; color: var(--dim); text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 3px; }
.actions-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 16px; }
.decision-banner {
  padding: 16px; border-radius: 11px; margin-bottom: 18px; font-weight: 600;
}
.decision-approved { background: var(--emerald-bg); border: 1px solid rgba(16,185,129,0.45); color: #6ee7b7; }
.decision-rejected, .decision-expired { background: var(--rose-bg); border: 1px solid rgba(244,63,94,0.45); color: #fda4af; }
@media (max-width: 560px) { .meta-grid, .actions-row { grid-template-columns: 1fr; } }
`;

export function renderApprovalPage(approval, opts = {}) {
  if (!approval) {
    return renderDocument({
      title: "Approval Not Found — GateKeep MCP",
      body: `
<div class="approve-shell">
  <div class="card" style="text-align:center">
    <h1 style="margin:0 0 8px;font-size:22px">Approval Link Not Found</h1>
    <p class="muted" style="font-size:14px">This 1-click GateKeep approval link is invalid or has been removed.</p>
    <a href="/" class="btn btn-sm" style="margin-top:8px">GateKeep Home</a>
  </div>
</div>`,
      extraCss: APPROVE_CSS,
    });
  }

  const riskPill =
    approval.risk_level === "critical" || approval.risk_level === "high"
      ? "pill-rose"
      : approval.risk_level === "low"
      ? "pill-emerald"
      : "pill-amber";

  const amountStr =
    typeof approval.amount_usd === "number" ? `$${approval.amount_usd.toFixed(2)}` : "—";

  let prettyMeta = "";
  if (approval.metadata_json) {
    try {
      prettyMeta = JSON.stringify(JSON.parse(approval.metadata_json), null, 2);
    } catch {
      prettyMeta = String(approval.metadata_json);
    }
  }

  const flashBanner = opts.flash
    ? `<div class="decision-banner ${approval.status === "approved" ? "decision-approved" : "decision-rejected"}">${escapeHtml(opts.flash)}</div>`
    : approval.status !== "pending"
    ? `<div class="decision-banner ${approval.status === "approved" ? "decision-approved" : "decision-rejected"}">
        Status: ${escapeHtml(String(approval.status).toUpperCase())}
        ${approval.approver ? ` · By ${escapeHtml(approval.approver)}` : ""}
        ${approval.decided_at ? ` · ${escapeHtml(new Date(approval.decided_at).toISOString().replace("T", " ").slice(0, 19))} UTC` : ""}
      </div>`
    : "";

  const formBlock =
    approval.status === "pending"
      ? `
<form method="POST" action="/approve/${escapeHtml(opts.rawToken || "")}">
  <div style="margin-bottom:12px">
    <label class="label" for="approver">Your name / role</label>
    <input class="input" id="approver" name="approver" maxlength="60" placeholder="Alex (Ops Lead)" required />
  </div>
  <div style="margin-bottom:6px">
    <label class="label" for="comment">Comment (returned to the agent, optional)</label>
    <textarea class="textarea" id="comment" name="comment" maxlength="280" placeholder="Reason or instruction for the agent..."></textarea>
  </div>
  <div class="actions-row">
    <button type="submit" name="decision" value="approved" class="btn btn-primary" style="padding:13px 16px;font-size:15px">✓ Approve Action</button>
    <button type="submit" name="decision" value="rejected" class="btn btn-danger" style="padding:13px 16px;font-size:15px">✕ Reject Action</button>
  </div>
</form>`
      : `
<div style="background:#090d13;border:1px solid var(--border);border-radius:10px;padding:12px 14px;font-size:13.5px">
  <div><strong>Approver:</strong> ${escapeHtml(approval.approver || "—")}</div>
  <div style="margin-top:4px"><strong>Comment:</strong> ${escapeHtml(approval.comment || "None")}</div>
</div>`;

  const body = `
<div class="approve-shell">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
    <a href="/" class="brand"><span class="brand-dot">G</span><span>GateKeep <span style="color:var(--emerald)">MCP</span></span></a>
    <span class="pill ${riskPill}">${escapeHtml(String(approval.risk_level).toUpperCase())} RISK</span>
  </div>

  <div class="card">
    ${flashBanner}
    <div style="font-size:12px;color:var(--dim);font-family:var(--mono);margin-bottom:6px">${escapeHtml(approval.id)} · ${escapeHtml(approval.action)}</div>
    <h1 style="margin:0 0 12px;font-size:21px;line-height:1.35">${escapeHtml(approval.summary)}</h1>

    <div class="meta-grid">
      <div class="meta-cell">
        <span>Amount at stake</span>
        <strong class="mono">${escapeHtml(amountStr)}</strong>
      </div>
      <div class="meta-cell">
        <span>Expires (UTC)</span>
        <strong class="mono">${escapeHtml(new Date(approval.expires_at).toISOString().replace("T", " ").slice(0, 19))}</strong>
      </div>
      <div class="meta-cell">
        <span>Agent / Key</span>
        <strong>${escapeHtml(approval.key_label || "default")} (${escapeHtml(approval.key_prefix || "")}...)</strong>
      </div>
      <div class="meta-cell">
        <span>Audit Hash</span>
        <strong class="mono" style="font-size:12px">${escapeHtml(String(approval.audit_hash || "").slice(0, 20))}…</strong>
      </div>
    </div>

    ${prettyMeta ? `<div style="margin:0 0 16px"><span class="label">Context payload</span><pre class="code-box">${escapeHtml(prettyMeta)}</pre></div>` : ""}

    ${formBlock}
  </div>

  <p class="muted" style="text-align:center;font-size:12px;margin-top:16px">
    Secured by GateKeep MCP · Referrer stripped · Tamper-evident SHA-256 audit chain
  </p>
</div>`;

  return renderDocument({
    title: `${approval.status === "pending" ? "Approve Action" : "Decision Recorded"} — GateKeep MCP`,
    body,
    extraCss: APPROVE_CSS,
  });
}
