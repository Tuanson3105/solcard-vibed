const http = require("http");
const https = require("https");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 3457);
const VIBED_API_BASE = (process.env.VIBED_API_BASE || "https://vibed.cards").replace(/\/$/, "");
const VIBED_API_KEY = (process.env.VIBED_API_KEY || "").trim();
const VIBED_WEBHOOK_SECRET = (process.env.VIBED_WEBHOOK_SECRET || "whsec_local_sandbox_demo").trim();
const PUBLIC_DIR = path.join(__dirname, "public");

// Built-in local sandbox state (active when VIBED_API_KEY is not set)
// Mirrors Vibed's free sandbox ($1,000 test balance + virtual card lifecycle)
let localSandbox = createInitialSandbox();

function createInitialSandbox() {
  return {
    balance_usdc: 1000.0,
    fee_revenue_usdc: 0.0,
    cards: [],
    payments: [],
    webhooks: []
  };
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload, null, 2));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) reject(new Error("Payload too large"));
    });
    req.on("end", () => resolve(raw));
    req.on("error", reject);
  });
}

function proxyToVibed(method, apiPath, bodyObj, idempotencyKey) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${VIBED_API_BASE}${apiPath}`);
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const headers = {
      Authorization: `Bearer ${VIBED_API_KEY}`,
      Accept: "application/json"
    };
    if (payload) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(payload);
    }
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

    const req = https.request(
      url,
      { method, headers },
      (resp) => {
        let data = "";
        resp.on("data", (c) => (data += c));
        resp.on("end", () => {
          try {
            resolve({ status: resp.statusCode || 200, data: JSON.parse(data || "{}") });
          } catch {
            resolve({ status: resp.statusCode || 200, data: { raw: data } });
          }
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function verifyWebhookSignature(rawBody, signatureHeader) {
  if (!signatureHeader) return false;
  const expected = crypto
    .createHmac("sha256", VIBED_WEBHOOK_SECRET)
    .update(rawBody)
    .digest("hex");
  const cleanSig = signatureHeader.replace(/^sha256=/i, "").trim();
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(cleanSig, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function makeCardNumber() {
  const rand4 = () => String(Math.floor(1000 + Math.random() * 9000));
  return `4242 ${rand4()} ${rand4()} ${rand4()}`;
}

async function handleApi(req, res, pathname) {
  const rawBody = await readBody(req);
  let body = {};
  if (rawBody) {
    try {
      body = JSON.parse(rawBody);
    } catch {
      return sendJson(res, 400, { error: "Invalid JSON body" });
    }
  }

  const mode = VIBED_API_KEY
    ? VIBED_API_KEY.startsWith("vbd_test_")
      ? "vibed_sandbox"
      : "vibed_live"
    : "local_simulator";

  // 1. Status & config
  if (req.method === "GET" && pathname === "/api/status") {
    return sendJson(res, 200, {
      mode,
      api_base: VIBED_API_BASE,
      sandbox_balance_usdc: localSandbox.balance_usdc,
      fee_revenue_usdc: localSandbox.fee_revenue_usdc,
      cards_count: localSandbox.cards.length,
      payments_count: localSandbox.payments.length
    });
  }

  // 2. Webhook receiver (HMAC-SHA256 X-Vibed-Signature verification)
  if (req.method === "POST" && pathname === "/api/webhooks/vibed") {
    const sig = req.headers["x-vibed-signature"] || "";
    const valid = verifyWebhookSignature(rawBody, String(sig));
    const entry = {
      id: `evt_${crypto.randomBytes(4).toString("hex")}`,
      received_at: new Date().toISOString(),
      signature_valid: valid,
      event: body.type || "card.updated",
      payload: body
    };
    localSandbox.webhooks.unshift(entry);
    return sendJson(res, valid ? 200 : 401, entry);
  }

  // 3. If live Vibed API key is configured, forward directly to Vibed Cards API
  if (VIBED_API_KEY && pathname.startsWith("/api/vibed/")) {
    const targetPath = pathname.replace(/^\/api\/vibed/, "");
    const idem = req.method !== "GET" ? crypto.randomUUID() : null;
    try {
      const result = await proxyToVibed(req.method, targetPath, req.method === "GET" ? null : body, idem);
      return sendJson(res, result.status, result.data);
    } catch (err) {
      return sendJson(res, 502, { error: `Vibed API error: ${err.message}` });
    }
  }

  // 4. Local Vibed Sandbox Simulator (mirrors exact Vibed Cards API endpoints)
  if (req.method === "GET" && pathname === "/api/state") {
    return sendJson(res, 200, { mode, ...localSandbox });
  }

  // POST /api/vibed/api/v1/payments — Create Solana Pay USDC checkout for a virtual card
  if (req.method === "POST" && pathname === "/api/vibed/api/v1/payments") {
    const amount = Math.max(5, Number(body.amount_usdc || 25));
    const feePct = Math.min(3, Math.max(0, Number(body.fee_percent ?? 1.5)));
    const creatorFee = Number(((amount * feePct) / 100).toFixed(2));
    const totalUsdc = Number((amount + creatorFee).toFixed(2));
    const id = `pay_${crypto.randomBytes(4).toString("hex")}`;
    const payment = {
      id,
      client_ref: body.client_ref || `solcard_${Date.now()}`,
      card_label: body.card_label || "Solana Virtual Card",
      load_amount_usdc: amount,
      fee_percent: feePct,
      creator_fee_usdc: creatorFee,
      total_usdc: totalUsdc,
      status: "pending",
      checkout_url: `https://vibed.cards/checkout/${id}`,
      solana_pay_url: `solana:VibedPay1111111111111111111111111111111111?amount=${totalUsdc}&spl-token=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&reference=${id}&label=SolCard%20Virtual%20Card`,
      created_at: new Date().toISOString()
    };
    localSandbox.payments.unshift(payment);
    return sendJson(res, 201, payment);
  }

  // POST /api/vibed/sandbox/payments/:id/pay — Simulate Solana USDC payment & issue virtual card
  const payMatch = pathname.match(/^\/api\/vibed\/sandbox\/payments\/([^/]+)\/pay$/);
  if (req.method === "POST" && payMatch) {
    const payment = localSandbox.payments.find((p) => p.id === payMatch[1]);
    if (!payment) return sendJson(res, 404, { error: "Payment not found" });
    if (payment.status === "paid") return sendJson(res, 200, { payment, note: "Already paid" });
    if (localSandbox.balance_usdc < payment.total_usdc) {
      return sendJson(res, 400, { error: "Insufficient sandbox USDC balance" });
    }

    payment.status = "paid";
    localSandbox.balance_usdc = Number((localSandbox.balance_usdc - payment.total_usdc).toFixed(2));
    localSandbox.fee_revenue_usdc = Number((localSandbox.fee_revenue_usdc + payment.creator_fee_usdc).toFixed(2));

    const pan = makeCardNumber();
    const card = {
      id: `crd_${crypto.randomBytes(4).toString("hex")}`,
      label: payment.card_label,
      type: "virtual card",
      network: "Visa Virtual Card",
      status: "active",
      balance_usdc: payment.load_amount_usdc,
      pan_masked: `•••• •••• •••• ${pan.slice(-4)}`,
      pan_full: pan,
      expiry: "12/29",
      cvv: String(Math.floor(100 + Math.random() * 899)),
      wallet_code: `APAY-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
      otp_codes: [
        { code: String(Math.floor(100000 + Math.random() * 899999)), merchant: "OpenAI / Cloud", created_at: new Date().toISOString() }
      ],
      transactions: [
        {
          id: `tx_${crypto.randomBytes(3).toString("hex")}`,
          merchant: "Solana USDC Initial Load",
          amount_usdc: payment.load_amount_usdc,
          type: "credit",
          created_at: new Date().toISOString()
        }
      ],
      created_at: new Date().toISOString()
    };
    localSandbox.cards.unshift(card);

    // Emit signed webhook event
    const evtBody = JSON.stringify({ type: "card.issued", payment_id: payment.id, card_id: card.id, balance_usdc: card.balance_usdc });
    const sig = crypto.createHmac("sha256", VIBED_WEBHOOK_SECRET).update(evtBody).digest("hex");
    localSandbox.webhooks.unshift({
      id: `evt_${crypto.randomBytes(4).toString("hex")}`,
      received_at: new Date().toISOString(),
      signature_valid: verifyWebhookSignature(evtBody, sig),
      event: "card.issued",
      signature_preview: `sha256=${sig.slice(0, 18)}...`
    });

    return sendJson(res, 200, { payment, card });
  }

  // POST /api/vibed/api/v1/cards/:id/topup
  const topupMatch = pathname.match(/^\/api\/vibed\/api\/v1\/cards\/([^/]+)\/topup$/);
  if (req.method === "POST" && topupMatch) {
    const card = localSandbox.cards.find((c) => c.id === topupMatch[1]);
    if (!card) return sendJson(res, 404, { error: "Virtual card not found" });
    const amount = Math.max(5, Number(body.amount_usdc || 20));
    const fee = Number(((amount * Number(body.fee_percent ?? 1.5)) / 100).toFixed(2));
    if (localSandbox.balance_usdc < amount + fee) return sendJson(res, 400, { error: "Insufficient sandbox balance" });

    localSandbox.balance_usdc = Number((localSandbox.balance_usdc - amount - fee).toFixed(2));
    localSandbox.fee_revenue_usdc = Number((localSandbox.fee_revenue_usdc + fee).toFixed(2));
    card.balance_usdc = Number((card.balance_usdc + amount).toFixed(2));
    card.transactions.unshift({
      id: `tx_${crypto.randomBytes(3).toString("hex")}`,
      merchant: "Solana USDC Top-Up",
      amount_usdc: amount,
      type: "credit",
      created_at: new Date().toISOString()
    });
    return sendJson(res, 200, card);
  }

  // POST /api/vibed/api/v1/cards/:id/freeze or /unfreeze
  const freezeMatch = pathname.match(/^\/api\/vibed\/api\/v1\/cards\/([^/]+)\/(freeze|unfreeze)$/);
  if (req.method === "POST" && freezeMatch) {
    const card = localSandbox.cards.find((c) => c.id === freezeMatch[1]);
    if (!card) return sendJson(res, 404, { error: "Virtual card not found" });
    card.status = freezeMatch[2] === "freeze" ? "frozen" : "active";
    return sendJson(res, 200, card);
  }

  // POST /api/vibed/sandbox/cards/:id/transactions — Simulate a merchant spend + 3DS OTP
  const txMatch = pathname.match(/^\/api\/vibed\/sandbox\/cards\/([^/]+)\/transactions$/);
  if (req.method === "POST" && txMatch) {
    const card = localSandbox.cards.find((c) => c.id === txMatch[1]);
    if (!card) return sendJson(res, 404, { error: "Virtual card not found" });
    if (card.status !== "active") return sendJson(res, 400, { error: "Virtual card is frozen" });
    const spend = Number(body.amount_usdc || 9.99);
    if (card.balance_usdc < spend) return sendJson(res, 400, { error: "Insufficient virtual card balance" });

    card.balance_usdc = Number((card.balance_usdc - spend).toFixed(2));
    const merchant = body.merchant || "AWS / Cloud AI Credits";
    card.transactions.unshift({
      id: `tx_${crypto.randomBytes(3).toString("hex")}`,
      merchant,
      amount_usdc: -spend,
      type: "debit",
      created_at: new Date().toISOString()
    });
    card.otp_codes.unshift({
      code: String(Math.floor(100000 + Math.random() * 899999)),
      merchant,
      created_at: new Date().toISOString()
    });
    return sendJson(res, 200, card);
  }

  // POST /api/vibed/sandbox/reset
  if (req.method === "POST" && pathname === "/api/vibed/sandbox/reset") {
    localSandbox = createInitialSandbox();
    return sendJson(res, 200, { ok: true, ...localSandbox });
  }

  return sendJson(res, 404, { error: "Unknown API route" });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || "/", `http://localhost:${PORT}`);
  const pathname = parsedUrl.pathname;

  if (pathname.startsWith("/api/")) {
    return handleApi(req, res, pathname);
  }

  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const filePath = path.resolve(PUBLIC_DIR, rel);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      return res.end("Not Found");
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`SolCard Studio (Vibed Cards API) running at http://localhost:${PORT}`);
});
