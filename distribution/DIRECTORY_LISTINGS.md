# GateKeep MCP — Directory Listings Kit (Dual-Rail Distribution)

> **Hosted Endpoint:** `https://gatekeep-mcp.estimalab.workers.dev/mcp`  
> **Website:** `https://gatekeep-mcp.estimalab.workers.dev`  
> **GitHub Repo Target:** `https://github.com/Arguros/gatekeep-mcp`  
> **Manifest:** `https://gatekeep-mcp.estimalab.workers.dev/server.json`  
> **Contact:** `veltro.tools@gmail.com`

---

## 1. Official MCP Registry (`registry.modelcontextprotocol.io`)

Use the repo-root `server.json` (schema `2025-12-11`):

```bash
# After pushing Arguros/gatekeep-mcp to GitHub:
mcp-publisher login github
mcp-publisher validate server.json
mcp-publisher publish
```

- **Namespace:** `io.github.Arguros/gatekeep-mcp`
- **Transport:** `streamable-http`
- **Remote URL:** `https://gatekeep-mcp.estimalab.workers.dev/mcp`
- **Auth header:** `Authorization: Bearer gk_live_...`
- **Note:** `initialize` and `tools/list` respond unauthenticated so automated registry crawlers index all 4 tools and annotations cleanly.

---

## 2. Glama (`glama.ai/mcp/servers`)

- **server_name:** `GateKeep MCP`
- **tagline (<60 chars):** `Human approvals, idempotency locks & budget caps for agents`
- **transport:** `hosted` (or `both` once repo is public with `wrangler.jsonc`)
- **endpoint_url:** `https://gatekeep-mcp.estimalab.workers.dev/mcp`
- **github_url:** `https://github.com/Arguros/gatekeep-mcp`
- **contact_email:** `veltro.tools@gmail.com`
- **categories:** `Security`, `Workflow Automation`, `Developer Tools`, `AI Agents`, `Payments`
- **description:**
  > GateKeep MCP gives Claude, Cursor, n8n, and autonomous AI agents production safety rails in 4 ultra-compact tools (<500 B average responses). Pause sensitive actions (emails, Stripe refunds, CRM updates, prod changes) for 1-click human approval via Web, Slack, Discord, or Telegram. Stop duplicate retries caused by MCP timeouts with atomic Cloudflare D1 idempotency locks. Enforce daily and monthly USD or action-count caps in a single transactional check so neither bucket is debited when a limit fails. Free tier includes 100 gates/month and a 7-day tamper-evident audit log with zero credit card required. Paid plans start at $12/mo Indie and $29/mo Team.
- **key_features:**
  - Request 1-click human approval via Web, Slack, Discord, Telegram, or HTTPS webhooks
  - Poll approval status for free with approver identity, comment, and SHA-256 audit hash
  - Prevent duplicate executions on MCP timeouts with atomic D1 idempotency locks
  - Enforce daily and monthly UTC budget caps transactionally across USD or action counts
  - Keep context overhead minimal with <500 B average JSON responses and standard tool annotations
  - Provision a free API key in 30 seconds with zero credit card required

---

## 3. Smithery (`smithery.ai`)

- **Display Name:** `GateKeep MCP`
- **Connection Type:** Remote Streamable HTTP
- **Endpoint:** `https://gatekeep-mcp.estimalab.workers.dev/mcp`
- **Auth:** Bearer API Key (`Authorization: Bearer gk_live_...`) — free key at `https://gatekeep-mcp.estimalab.workers.dev/#quickstart`
- **Short Summary:** `1-click human approvals (Web/Slack/Discord/Telegram), atomic idempotency locks, and hard budget caps for AI agents. The $12/mo HumanLayer alternative.`
- **Tags:** `human-in-the-loop`, `approvals`, `idempotency`, `budget`, `guardrails`, `slack`, `discord`, `telegram`, `security`

---

## 4. PulseMCP (`pulsemcp.com/submit`)

- **Name:** `GateKeep MCP`
- **URL:** `https://gatekeep-mcp.estimalab.workers.dev`
- **MCP Endpoint:** `https://gatekeep-mcp.estimalab.workers.dev/mcp`
- **Repo:** `https://github.com/Arguros/gatekeep-mcp`
- **Pitch (agent-optimized focus):**
  > Purpose-built safety layer with only 4 tightly scoped tools (`request_approval`, `check_approval_status`, `acquire_idempotency_lock`, `check_and_consume_budget`) instead of bloated REST wrappers. Every response stays strictly under 2 KB (avg 250–450 bytes), runs statelessly on Cloudflare Workers + D1, and solves the three real production failure modes: duplicate side effects on retries, missing 1-click human sign-off, and uncapped spend.

---

## 5. MCPize (`mcpize.com`)

- **Title:** `GateKeep MCP — Approvals, Idempotency & Budget Caps`
- **Category:** `Security & Governance`
- **Transport:** `Streamable HTTP (Remote)`
- **Endpoint:** `https://gatekeep-mcp.estimalab.workers.dev/mcp`
- **Pricing Metadata:** `Freemium — Free (100 gates/mo), Indie ($12/mo), Team ($29/mo)`
- **Verification Note:** Unauthenticated `initialize` and `tools/list` return full schemas + `readOnlyHint`/`destructiveHint`/`openWorldHint` annotations.
