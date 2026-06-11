// ============================================================
// /api/generate — Vercel serverless proxy to the Anthropic API.
// Why: keeps the API key out of the client entirely (set
// ANTHROPIC_API_KEY in Vercel project env vars), enables CORS-free
// calls from the PWA, and gives us one place to clamp the contract.
//
// Privacy invariants:
// - No logging of request or response bodies. Ever.
// - Only the messages/model/max_tokens fields are forwarded —
//   anything else a compromised client sends is dropped.
// - No cookies, no IP storage, no analytics.
// ============================================================

const ALLOWED_MODELS = new Set([
  "claude-sonnet-4-20250514",
]);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: { message: "POST only" } });
    return;
  }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    res.status(503).json({ error: { message: "proxy_not_configured" } });
    return;
  }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || !Array.isArray(body.messages)) {
    res.status(400).json({ error: { message: "bad_request" } });
    return;
  }

  const model = ALLOWED_MODELS.has(body.model) ? body.model : "claude-sonnet-4-20250514";
  const max_tokens = Math.min(Number(body.max_tokens) || 1000, 2000);
  // Forward ONLY the whitelisted shape.
  const payload = { model, max_tokens, messages: body.messages.slice(0, 12) };

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(payload),
    });
    const data = await r.json();
    res.status(r.status).json(data);
  } catch {
    res.status(502).json({ error: { message: "upstream_unreachable" } });
  }
}
