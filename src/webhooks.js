// Outbound webhook notifications for Slack, Discord, Telegram, and generic HTTPS endpoints.
// Includes strict SSRF validation to reject non-HTTPS, localhost, and private IP targets.

/**
 * Validate that an outbound webhook URL is a safe public HTTPS URL.
 * @param {string} rawUrl
 * @returns {{ ok: true, url: string } | { ok: false, error: string }}
 */
export function validateWebhookUrl(rawUrl) {
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    return { ok: false, error: "Webhook URL is required." };
  }
  if (rawUrl.length > 512) {
    return { ok: false, error: "Webhook URL exceeds 512 characters." };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "Invalid URL format." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Webhook URL must use HTTPS." };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return { ok: false, error: "Private or local webhook hosts are not allowed." };
  }
  // Block IPv4 private/loopback/link-local literals
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return { ok: false, error: "Private or reserved IP addresses are not allowed." };
    }
  }
  return { ok: true, url: parsed.toString() };
}

/**
 * Mask a webhook URL or secret token for safe display in the console.
 * @param {string | null | undefined} val
 * @returns {string | null}
 */
export function maskSecret(val) {
  if (!val) return null;
  if (val.length <= 16) return "••••••";
  return `${val.slice(0, 12)}•••${val.slice(-4)}`;
}

/**
 * Send approval notification (or decision update / test ping) to the key's configured channel.
 * @param {{
 *   webhook_type: string | null,
 *   webhook_url: string | null,
 *   telegram_bot_token: string | null,
 *   telegram_chat_id: string | null
 * }} config
 * @param {{
 *   kind: "approval_requested" | "approval_decided" | "test",
 *   approval_id?: string,
 *   action?: string,
 *   summary?: string,
 *   risk_level?: string,
 *   amount_usd?: number | null,
 *   approve_url?: string,
 *   expires_at?: string,
 *   status?: string,
 *   approver?: string | null,
 *   comment?: string | null
 * }} payload
 * @returns {Promise<{ ok: boolean, status: string }>}
 */
export async function dispatchWebhook(config, payload) {
  if (!config || !config.webhook_type) {
    return { ok: false, status: "none" };
  }

  const riskBadge =
    payload.risk_level === "critical"
      ? "CRITICAL"
      : payload.risk_level === "high"
      ? "HIGH"
      : payload.risk_level === "low"
      ? "LOW"
      : "MEDIUM";

  const amountPart =
    typeof payload.amount_usd === "number" ? ` · $${payload.amount_usd.toFixed(2)}` : "";

  let title = "[GateKeep] Approval Requested";
  let text = "";
  if (payload.kind === "test") {
    title = "[GateKeep] Webhook Test OK";
    text = "Your GateKeep MCP alert channel is connected and ready for 1-click approvals.";
  } else if (payload.kind === "approval_decided") {
    title = `[GateKeep] ${String(payload.status || "updated").toUpperCase()}: ${payload.action}`;
    text = `${payload.summary}\nApprover: ${payload.approver || "human"}${payload.comment ? `\nNote: ${payload.comment}` : ""}\nID: ${payload.approval_id}`;
  } else {
    title = `[GateKeep · ${riskBadge}${amountPart}] ${payload.action}`;
    text = `${payload.summary}\nReview & Decide (1-click): ${payload.approve_url}\nExpires: ${payload.expires_at}\nID: ${payload.approval_id}`;
  }

  try {
    let targetUrl = "";
    /** @type {unknown} */
    let body = {};

    if (config.webhook_type === "telegram") {
      if (!config.telegram_bot_token || !config.telegram_chat_id) {
        return { ok: false, status: "failed:missing_telegram_config" };
      }
      targetUrl = `https://api.telegram.org/bot${config.telegram_bot_token}/sendMessage`;
      const inlineKeyboard =
        payload.kind === "approval_requested" && payload.approve_url
          ? {
              reply_markup: {
                inline_keyboard: [[{ text: "Review & Approve / Reject", url: payload.approve_url }]],
              },
            }
          : {};
      body = {
        chat_id: config.telegram_chat_id,
        text: `${title}\n\n${text}`,
        disable_web_page_preview: true,
        ...inlineKeyboard,
      };
    } else if (config.webhook_type === "slack") {
      if (!config.webhook_url) return { ok: false, status: "failed:missing_url" };
      const check = validateWebhookUrl(config.webhook_url);
      if (!check.ok) return { ok: false, status: "failed:invalid_url" };
      targetUrl = check.url;
      body = {
        text: `${title}\n${text}`,
        blocks: [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*${title.replace(/[*_~`]/g, "")}*\n${(payload.summary || text).replace(/[<>]/g, "")}`,
            },
          },
          ...(payload.kind === "approval_requested" && payload.approve_url
            ? [
                {
                  type: "actions",
                  elements: [
                    {
                      type: "button",
                      text: { type: "plain_text", text: "Open 1-Click Approval" },
                      style: payload.risk_level === "critical" || payload.risk_level === "high" ? "danger" : "primary",
                      url: payload.approve_url,
                    },
                  ],
                },
              ]
            : []),
        ],
      };
    } else if (config.webhook_type === "discord") {
      if (!config.webhook_url) return { ok: false, status: "failed:missing_url" };
      const check = validateWebhookUrl(config.webhook_url);
      if (!check.ok) return { ok: false, status: "failed:invalid_url" };
      targetUrl = check.url;
      const color =
        payload.kind === "test" || payload.status === "approved"
          ? 0x10b981
          : payload.status === "rejected" || payload.risk_level === "critical"
          ? 0xf43f5e
          : 0xf59e0b;
      body = {
        username: "GateKeep MCP",
        embeds: [
          {
            title,
            description:
              payload.kind === "approval_requested" && payload.approve_url
                ? `${payload.summary}\n\n[Open 1-Click Approval](${payload.approve_url})`
                : text,
            color,
            footer: { text: `GateKeep MCP · ${payload.approval_id || "webhook-check"}` },
          },
        ],
      };
    } else {
      // generic HTTPS webhook
      if (!config.webhook_url) return { ok: false, status: "failed:missing_url" };
      const check = validateWebhookUrl(config.webhook_url);
      if (!check.ok) return { ok: false, status: "failed:invalid_url" };
      targetUrl = check.url;
      body = {
        event: payload.kind,
        title,
        ...payload,
        sent_at: new Date().toISOString(),
      };
    }

    const res = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "GateKeep-MCP/1.0" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return { ok: false, status: `failed:http_${res.status}` };
    }
    return { ok: true, status: `sent:${config.webhook_type}` };
  } catch (err) {
    const msg = err instanceof Error ? err.name : "network_error";
    return { ok: false, status: `failed:${msg}` };
  }
}
