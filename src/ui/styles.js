// Shared CSS design system for GateKeep MCP (dev-first dark obsidian, zero external fonts/CDNs).

export const BASE_CSS = `
:root {
  --bg: #080b10;
  --surface: #0f141c;
  --surface-2: #151c27;
  --border: #1f2a38;
  --border-hi: #2f4056;
  --text: #e6edf5;
  --muted: #8ea0b5;
  --dim: #5d7087;
  --emerald: #10b981;
  --emerald-bg: rgba(16, 185, 129, 0.12);
  --amber: #f59e0b;
  --amber-bg: rgba(245, 158, 11, 0.12);
  --rose: #f43f5e;
  --rose-bg: rgba(244, 63, 94, 0.12);
  --sky: #38bdf8;
  --sky-bg: rgba(56, 189, 248, 0.12);
  --font: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}
*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--bg);
  background-image:
    radial-gradient(ellipse 80% 45% at 50% -10%, rgba(16, 185, 129, 0.12), transparent 60%),
    linear-gradient(rgba(255,255,255,0.018) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,0.018) 1px, transparent 1px);
  background-size: 100% 100%, 40px 40px, 40px 40px;
  color: var(--text);
  font-family: var(--font);
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}
a { color: var(--emerald); text-decoration: none; }
a:hover { text-decoration: underline; }
code, pre { font-family: var(--mono); }
.wrap { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
.nav {
  position: sticky; top: 0; z-index: 40;
  background: rgba(8, 11, 16, 0.85);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border);
}
.nav-inner {
  display: flex; align-items: center; justify-content: space-between;
  height: 64px; gap: 16px;
}
.brand {
  display: flex; align-items: center; gap: 10px;
  font-weight: 700; font-size: 16px; color: var(--text); letter-spacing: -0.02em;
}
.brand:hover { text-decoration: none; }
.brand-dot {
  width: 28px; height: 28px; border-radius: 8px;
  background: linear-gradient(135deg, #10b981, #059669);
  display: grid; place-items: center; color: #04130d; font-weight: 900; font-size: 14px;
  box-shadow: 0 0 20px rgba(16,185,129,0.28);
}
.nav-links { display: flex; align-items: center; gap: 22px; font-size: 14px; color: var(--muted); }
.nav-links a { color: var(--muted); }
.nav-links a:hover { color: var(--text); text-decoration: none; }
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  border-radius: 9px; padding: 10px 18px; font-size: 14px; font-weight: 600;
  border: 1px solid var(--border-hi); background: var(--surface-2); color: var(--text);
  cursor: pointer; transition: border-color .15s, background .15s, transform .1s;
  font-family: var(--font);
}
.btn:hover { border-color: #425a78; background: #1c2635; text-decoration: none; }
.btn:active { transform: translateY(1px); }
.btn:disabled { opacity: 0.55; cursor: not-allowed; }
.btn-primary {
  background: var(--emerald); color: #03150e; border-color: var(--emerald);
}
.btn-primary:hover { background: #34d399; border-color: #34d399; }
.btn-danger {
  background: var(--rose-bg); color: #fda4af; border-color: rgba(244, 63, 94, 0.45);
}
.btn-danger:hover { background: rgba(244, 63, 94, 0.24); }
.btn-sm { padding: 7px 12px; font-size: 13px; border-radius: 7px; }
.pill {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;
  border: 1px solid var(--border-hi); background: var(--surface); color: var(--muted);
}
.pill-emerald { color: #6ee7b7; border-color: rgba(16,185,129,0.35); background: var(--emerald-bg); }
.pill-amber { color: #fcd34d; border-color: rgba(245,158,11,0.35); background: var(--amber-bg); }
.pill-rose { color: #fda4af; border-color: rgba(244,63,94,0.35); background: var(--rose-bg); }
.pill-sky { color: #7dd3fc; border-color: rgba(56,189,248,0.35); background: var(--sky-bg); }
.card {
  background: var(--surface); border: 1px solid var(--border);
  border-radius: 14px; padding: 24px; min-width: 0;
}
.input, .select, .textarea {
  width: 100%; background: #090d13; border: 1px solid var(--border-hi);
  color: var(--text); border-radius: 9px; padding: 10px 12px;
  font-size: 14px; font-family: var(--font); outline: none;
}
.input:focus, .select:focus, .textarea:focus { border-color: var(--emerald); }
.textarea { resize: vertical; min-height: 76px; }
.label { display: block; font-size: 12px; font-weight: 600; color: var(--muted); margin-bottom: 6px; }
.code-box {
  position: relative; background: #070a0f; border: 1px solid var(--border);
  border-radius: 10px; padding: 14px 16px; overflow-x: auto; max-width: 100%;
  font-size: 12.5px; line-height: 1.55; color: #c7d6e6; margin: 0;
}
.hidden { display: none !important; }
.muted { color: var(--muted); }
.mono { font-family: var(--mono); }
.footer {
  border-top: 1px solid var(--border); margin-top: 72px; padding: 28px 0 40px;
  color: var(--dim); font-size: 13px;
}
@media (max-width: 780px) {
  .nav-links .hide-sm { display: none; }
  .wrap { padding: 0 16px; }
  .card { padding: 18px; }
}
`;

export function renderDocument({ title, description, body, extraCss = "", script = "" }) {
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description || "Human-in-the-loop approvals, idempotency locks, and budget caps for MCP & AI agents.")}" />
  <style>${BASE_CSS}${extraCss}</style>
</head>
<body>
${body}
${script ? `<script>${script}</script>` : ""}
</body>
</html>`;
}
