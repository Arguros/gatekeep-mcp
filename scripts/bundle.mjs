// Zero-dependency ESM bundler for GateKeep MCP -> dist/worker.js + gzipped base64 stats.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const ORDER = [
  "src/crypto.js",
  "src/webhooks.js",
  "src/db.js",
  "src/mcp.js",
  "src/ui/styles.js",
  "src/ui/landing.js",
  "src/ui/console.js",
  "src/ui/approve.js",
  "src/index.js",
];

function stripModuleBoilerplate(src, isEntry) {
  let out = src;
  // Remove relative import statements (single or multiline).
  out = out.replace(/^\s*import\s+[\s\S]*?\s+from\s+["']\.[^"']+["'];\s*$/gm, "");
  if (!isEntry) {
    // Strip leading `export ` keywords on declarations for internal modules.
    out = out.replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|class)\b)/gm, "");
  }
  return out.trim();
}

const parts = ORDER.map((file) => {
  const isEntry = file === "src/index.js";
  const raw = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  return `// === ${file} ===\n${stripModuleBoilerplate(raw, isEntry)}`;
});

const bundled = parts.join("\n\n") + "\n";
mkdirSync(new URL("../dist", import.meta.url), { recursive: true });
writeFileSync(new URL("../dist/worker.js", import.meta.url), bundled, "utf8");

const gz = gzipSync(Buffer.from(bundled, "utf8"), { level: 9 });
const b64 = gz.toString("base64");
writeFileSync(new URL("../dist/worker.js.gz.b64", import.meta.url), b64, "utf8");

console.log(JSON.stringify({
  raw_bytes: Buffer.byteLength(bundled, "utf8"),
  gzip_bytes: gz.length,
  b64_chars: b64.length,
}));
