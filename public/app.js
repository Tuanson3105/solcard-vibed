const els = {
  balanceStat: document.getElementById("balanceStat"),
  feeStat: document.getElementById("feeStat"),
  modePill: document.getElementById("modePill"),
  resetBtn: document.getElementById("resetBtn"),
  checkoutForm: document.getElementById("checkoutForm"),
  cardLabel: document.getElementById("cardLabel"),
  amountUsdc: document.getElementById("amountUsdc"),
  feePercent: document.getElementById("feePercent"),
  calcLoad: document.getElementById("calcLoad"),
  calcFee: document.getElementById("calcFee"),
  calcTotal: document.getElementById("calcTotal"),
  pendingBox: document.getElementById("pendingBox"),
  pendingId: document.getElementById("pendingId"),
  solanaPayUrl: document.getElementById("solanaPayUrl"),
  simulatePayBtn: document.getElementById("simulatePayBtn"),
  webhookList: document.getElementById("webhookList"),
  cardsEmpty: document.getElementById("cardsEmpty"),
  cardsList: document.getElementById("cardsList")
};

let activePaymentId = null;
const revealedCards = new Set();

function updateFeeCalc() {
  const amt = Math.max(5, Number(els.amountUsdc.value || 0));
  const feePct = Math.min(3, Math.max(0, Number(els.feePercent.value || 0)));
  const fee = (amt * feePct) / 100;
  els.calcLoad.textContent = `$${amt.toFixed(2)} USDC`;
  els.calcFee.textContent = `$${fee.toFixed(2)} USDC (${feePct}%)`;
  els.calcTotal.textContent = `$${(amt + fee).toFixed(2)} USDC`;
}

els.amountUsdc.addEventListener("input", updateFeeCalc);
els.feePercent.addEventListener("input", updateFeeCalc);

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function refreshState() {
  const state = await api("GET", "/api/state");
  els.balanceStat.textContent = `$${Number(state.balance_usdc).toFixed(2)}`;
  els.feeStat.textContent = `$${Number(state.fee_revenue_usdc).toFixed(2)}`;
  els.modePill.textContent =
    state.mode === "local_simulator"
      ? "Local Vibed Sandbox"
      : state.mode === "vibed_sandbox"
      ? "Live Vibed Sandbox API"
      : "Live Vibed Production";

  // Webhooks
  if (!state.webhooks.length) {
    els.webhookList.innerHTML = `<li class="muted">Issue a virtual card to see verified webhook events here.</li>`;
  } else {
    els.webhookList.innerHTML = state.webhooks
      .slice(0, 5)
      .map(
        (w) =>
          `<li><span><strong>${w.event}</strong> (${w.signature_preview || w.id})</span><span class="green">${
            w.signature_valid ? "HMAC VERIFIED" : "INVALID"
          }</span></li>`
      )
      .join("");
  }

  // Cards
  if (!state.cards.length) {
    els.cardsEmpty.classList.remove("hidden");
    els.cardsList.innerHTML = "";
    return;
  }

  els.cardsEmpty.classList.add("hidden");
  els.cardsList.innerHTML = state.cards
    .map((card) => {
      const isRevealed = revealedCards.has(card.id);
      const isFrozen = card.status === "frozen";
      return `
      <div class="vcard-wrap">
        <div class="vcard-visual ${isFrozen ? "frozen" : ""}">
          <div class="vcard-top">
            <span class="vcard-label">${escapeHtml(card.label)}</span>
            <span class="status-badge ${isFrozen ? "frozen" : ""}">${card.status.toUpperCase()} VIRTUAL CARD</span>
          </div>
          <div class="vcard-pan">${isRevealed ? card.pan_full : card.pan_masked}</div>
          <div class="vcard-meta">
            <span>EXP ${card.expiry} • CVV ${isRevealed ? card.cvv : "•••"}</span>
            <strong>Balance: $${Number(card.balance_usdc).toFixed(2)} USDC</strong>
          </div>
        </div>

        <div class="vcard-actions">
          <button class="btn btn-ghost btn-sm" data-act="reveal" data-id="${card.id}">${isRevealed ? "Hide Details" : "Reveal Virtual Card"}</button>
          <button class="btn btn-ghost btn-sm" data-act="topup" data-id="${card.id}">+ Top-Up $20</button>
          <button class="btn btn-ghost btn-sm" data-act="spend" data-id="${card.id}">Simulate $9.99 Spend + 3DS</button>
          <button class="btn btn-danger btn-sm" data-act="${isFrozen ? "unfreeze" : "freeze"}" data-id="${card.id}">${isFrozen ? "Unfreeze" : "Freeze Virtual Card"}</button>
        </div>

        <div class="vcard-details">
          <div class="mini-box">
            <h4>3DS OTP &amp; Apple/Google Pay Code</h4>
            <div class="tx-row"><span>Wallet Provisioning</span><strong class="mono">${card.wallet_code}</strong></div>
            ${card.otp_codes
              .slice(0, 2)
              .map((o) => `<div class="tx-row"><span>${escapeHtml(o.merchant)}</span><strong class="green mono">${o.code}</strong></div>`)
              .join("")}
          </div>
          <div class="mini-box">
            <h4>Recent Virtual Card Activity</h4>
            ${card.transactions
              .slice(0, 3)
              .map(
                (t) =>
                  `<div class="tx-row"><span>${escapeHtml(t.merchant)}</span><strong class="${t.amount_usdc >= 0 ? "green" : ""}">${
                    t.amount_usdc >= 0 ? "+" : ""
                  }$${Number(t.amount_usdc).toFixed(2)}</strong></div>`
              )
              .join("")}
          </div>
        </div>
      </div>`;
    })
    .join("");
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

els.checkoutForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const payment = await api("POST", "/api/vibed/api/v1/payments", {
      card_label: els.cardLabel.value.trim(),
      amount_usdc: Number(els.amountUsdc.value),
      fee_percent: Number(els.feePercent.value)
    });
    activePaymentId = payment.id;
    els.pendingId.textContent = payment.id;
    els.solanaPayUrl.textContent = payment.solana_pay_url;
    els.pendingBox.classList.remove("hidden");
  } catch (err) {
    alert(err.message);
  }
});

els.simulatePayBtn.addEventListener("click", async () => {
  if (!activePaymentId) return;
  try {
    await api("POST", `/api/vibed/sandbox/payments/${activePaymentId}/pay`, {});
    els.pendingBox.classList.add("hidden");
    activePaymentId = null;
    await refreshState();
  } catch (err) {
    alert(err.message);
  }
});

els.cardsList.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const { act, id } = btn.dataset;
  try {
    if (act === "reveal") {
      if (revealedCards.has(id)) revealedCards.delete(id);
      else revealedCards.add(id);
      return refreshState();
    }
    if (act === "topup") {
      await api("POST", `/api/vibed/api/v1/cards/${id}/topup`, { amount_usdc: 20, fee_percent: Number(els.feePercent.value) });
    } else if (act === "spend") {
      await api("POST", `/api/vibed/sandbox/cards/${id}/transactions`, { amount_usdc: 9.99, merchant: "Cursor / AI Cloud" });
    } else if (act === "freeze" || act === "unfreeze") {
      await api("POST", `/api/vibed/api/v1/cards/${id}/${act}`, {});
    }
    await refreshState();
  } catch (err) {
    alert(err.message);
  }
});

els.resetBtn.addEventListener("click", async () => {
  await api("POST", "/api/vibed/sandbox/reset", {});
  revealedCards.clear();
  els.pendingBox.classList.add("hidden");
  await refreshState();
});

updateFeeCalc();
refreshState();
