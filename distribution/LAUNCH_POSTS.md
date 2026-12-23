# GateKeep MCP — 3 Posts Ciblés Prêts à Publier (Anti-Spam, Value-First)

> **Règle VELTRO :** publier manuellement depuis un compte humain légitime, répondre aux commentaires techniques, zéro lien raccourci, zéro fausse métrique.

---

## Post 1 — `r/mcp` (Angle technique : timeouts MCP, réexécutions en double & token bloat)

**Title:**
`Built a tiny 4-tool remote MCP server to stop timeout retries from double-executing actions (+ 1-click human approvals & budget caps)`

**Body:**
```text
One problem that kept biting people running MCP tools against Stripe, email, or CRM APIs: when a client times out or retries a call, there's no built-in idempotency lock or spend cap — so the agent happily executes the side effect twice.

After HumanLayer shut down its hosted cloud in November, I wanted a dead-simple hosted guardrail layer that didn't jump straight to $79/mo (or dump 5 KB JSON blobs into context).

So I built GateKeep MCP — 4 ultra-compact tools over stateless Streamable HTTP on Cloudflare Workers + D1:

1. `acquire_idempotency_lock` — single-statement SQLite upsert (`ON CONFLICT ... WHERE expires_at <= now RETURNING`). Atomic lock so retries return `action: "skip_duplicate"`.
2. `check_and_consume_budget` — enforces daily + monthly UTC caps in one D1 transaction batch. If the monthly cap fails, the daily bucket is NOT debited. Pass `amount: 0` for a dry-run peek.
3. `request_approval` — creates a 1-click Approve/Reject URL (plus Slack / Discord / Telegram / HTTPS webhook alert). Tokens and API keys are stored SHA-256 hashed only.
4. `check_approval_status` — `readOnlyHint: true`, returns status + approver + comment + tamper-evident SHA-256 audit hash. Polling doesn't count against quota.

Every response is capped under 2 KB (typically 250–450 bytes), and `tools/list` responds unauthenticated with proper `readOnlyHint` / `destructiveHint` / `openWorldHint` annotations.

Free tier is 100 gates/mo (no card) so anyone can poke at it: https://gatekeep-mcp.estimalab.workers.dev/#quickstart
Also self-hostable on your own Cloudflare free tier if you don't want a hosted service.

Curious what other guardrail primitives people actually need in production — per-tool allowlists, approval quorum (2 humans), or automatic retry-with-backoff?
```

---

## Post 2 — `r/ClaudeAI` (Angle post-HumanLayer : alternative à 12 $/mois pour Claude Code & Desktop)

**Title:**
`For anyone missing HumanLayer Cloud: I built a lightweight $12/mo alternative (free tier included) for 1-click approvals in Claude Code & Cursor`

**Body:**
```text
Since HumanLayer retired its hosted cloud after the Factory acquisition, the remaining hosted options mostly jump straight from Free to $79/mo+, which is overkill if you're just running Claude Code, Cursor, or client automations and want a human sanity check before sending emails, issuing refunds, or touching prod.

I put together GateKeep MCP — works as a remote Streamable HTTP MCP server (`claude mcp add --transport http ...`), no local daemon needed:

- **1-click Approve / Reject** from a clean mobile web page, triggered via Slack, Discord, Telegram, or generic HTTPS webhook.
- **Idempotency lock** so Claude retries don't double-send or double-charge.
- **Daily / monthly caps** (USD or action count) that hard-stop when hit.
- **Audit hash chain** so you can prove who approved what and when.

Onboarding takes ~30 seconds (no credit card for Free: 100 gates/mo, polling is free, 7-day log). Indie is $12/mo (2,000 gates, 90-day log) and Team is $29/mo (unlimited + 1yr CSV export).

Link: https://gatekeep-mcp.estimalab.workers.dev

Would love feedback from anyone wiring Claude Code directly to real APIs — especially around the Slack/Telegram UX on mobile.
```

---

## Post 3 — X / IndieHackers / Thread court (Build-in-public factuel)

**Post:**
```text
HumanLayer cloud closed after the Factory acquisition (Nov 4, 2026).
The main hosted alternative jumps from Free → $79/mo ($350/mo Business).

Meanwhile AI agents are still double-firing Stripe refunds & emails on MCP timeouts.

So we shipped GateKeep MCP on Cloudflare Workers + D1 ($0 fixed infra):
• 1-click human approvals (Web, Slack, Discord, Telegram)
• Atomic idempotency locks (single SQL upsert)
• Daily & monthly budget caps (transactional batch)
• 4 tools, <500 B responses, zero token bloat

Free: 100 gates/mo (no card)
Indie: $12/mo (2,000 gates)
Team: $29/mo (unlimited + CSV export)

Try it in 30s: https://gatekeep-mcp.estimalab.workers.dev
```
