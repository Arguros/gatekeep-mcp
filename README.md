# GateKeep MCP

**The $12/mo HumanLayer Alternative** — Human-in-the-loop 1-click approvals, atomic idempotency locks, and hard budget caps for Claude, Cursor, n8n, and AI agents.

- **Hosted Streamable HTTP Endpoint:** `https://gatekeep-mcp.estimalab.workers.dev/mcp`
- **Get a Free API Key (30 seconds, no card):** `https://gatekeep-mcp.estimalab.workers.dev/#quickstart`
- **Web Console & Audit Log:** `https://gatekeep-mcp.estimalab.workers.dev/console`
- **MCP Registry Manifest:** `https://gatekeep-mcp.estimalab.workers.dev/server.json`
- **Contact:** `veltro.tools@gmail.com`

---

## Why GateKeep Exists

- **HumanLayer cloud retired** after its acquisition by Factory (Nov 2026).
- **gotoHuman jumps** straight from Free to **$79/mo Team** ($350/mo Business).
- **MCP timeouts cause duplicate side effects** — agents retry email sends, Stripe refunds, CRM updates, and production mutations without atomic locks or spend caps.

GateKeep solves all three in **4 ultra-compact MCP tools** running on Cloudflare Workers + D1 + KV (every response strictly `<2 KB`, typically 250–450 bytes).

---

## Quickstart (30 seconds)

1. Generate a free `gk_live_...` API key at [gatekeep-mcp.estimalab.workers.dev/#quickstart](https://gatekeep-mcp.estimalab.workers.dev/#quickstart) (100 gates/month, 7-day audit log, no credit card).
2. Connect your client:

### Claude Code
```bash
claude mcp add --transport http gatekeep https://gatekeep-mcp.estimalab.workers.dev/mcp \
  --header "Authorization: Bearer gk_live_YOUR_KEY"
```

### Cursor (`~/.cursor/mcp.json` or `.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "gatekeep": {
      "url": "https://gatekeep-mcp.estimalab.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer gk_live_YOUR_KEY"
      }
    }
  }
}
```

### n8n / Make / curl (REST wrapper)
```bash
curl -X POST "https://gatekeep-mcp.estimalab.workers.dev/api/tools/acquire_idempotency_lock" \
  -H "Authorization: Bearer gk_live_YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{"key":"refund:ch_123","ttl_seconds":300,"owner_hint":"n8n-run-1"}'
```

---

## Tools (4 total, zero token bloat)

| Tool | Annotations | What it does |
| :--- | :--- | :--- |
| `request_approval` | `readOnlyHint: false`, `destructiveHint: false`, `openWorldHint: true` | Creates a 1-click approval card, dispatches Slack/Discord/Telegram/HTTPS webhook if configured, returns `approval_id` and secret `approve_url`. |
| `check_approval_status` | `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true` | Returns `pending` / `approved` / `rejected` / `expired`, approver, comment, and SHA-256 `audit_hash`. **Free (0 gates).** |
| `acquire_idempotency_lock` | `readOnlyHint: false`, `destructiveHint: false` | Single-statement atomic D1 upsert lock that stops duplicate retries/timeouts (`action: "proceed"` vs `"skip_duplicate"`). |
| `check_and_consume_budget` | `readOnlyHint: false`, `destructiveHint: false` | Atomic dual-period (daily + monthly UTC) cap enforcement in a single D1 transaction batch. Pass `amount: 0` for a read-only peek. |

---

## Pricing

| Plan | Price | Gates / mo | Audit Log | Features |
| :--- | :---: | :---: | :---: | :--- |
| **Free** | **$0/mo** | 100 | 7 days | 1-click web approvals, webhooks, locks, budget caps |
| **Indie** | **$12/mo** | 2,000 | 90 days | Slack, Discord, Telegram, generic HTTPS webhooks |
| **Team** | **$29/mo** | Unlimited | 1 year | Exportable CSV/JSON audit log, REST API, direct support |

---

## Security & Architecture

- **Zero plaintext secrets in DB:** API keys (`gk_live_...`) and 1-click approval tokens are stored strictly as SHA-256 hashes.
- **SSRF protection:** Webhook configuration blocks non-HTTPS schemes, localhost, and private/link-local IP ranges.
- **XSS & Referrer safety:** All approval page inputs are HTML-escaped, and `/approve/:token` sends `Referrer-Policy: no-referrer` and `X-Frame-Options: DENY`.
- **Tamper-evident audit chain:** Every event links to the previous SHA-256 hash.
- **Self-hostable:** Deploy directly to your own Cloudflare account (`wrangler.jsonc` + `migrations/0001_init.sql`).

## Local Tests

```bash
npm test
```

Runs end-to-end tests against Node 22 built-in SQLite mirroring the Cloudflare D1 schema and atomic batch semantics.

---

Built by **VELTRO** · Contact: `veltro.tools@gmail.com`
