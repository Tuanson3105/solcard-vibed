# SolCard Studio — Branded Solana Virtual Card Checkout (Vibed Cards API)

> **Vibed Cards Hackathon ($25,000 USDC — Cards Track)**
> Built on the **Vibed White-Label Cards API** • Zero-Dependency Node.js Backend • Server-Side `VIBED_API_KEY` + `Idempotency-Key` + HMAC-SHA256 Webhooks • MIT License

## What SolCard Studio Does
**SolCard Studio** turns the **Vibed White-Label Cards API** into a clean, self-hosted **Solana USDC Virtual Card** checkout & management portal for creators, DAOs, and Web3 communities:
- **Solana Pay USDC Checkout (`POST /api/v1/payments`)**: Users pay directly in USDC on Solana (Card Load + customizable 0–3% creator fee) with zero operator pre-funding.
- **Full Virtual Card Lifecycle**: Issue a **virtual card**, reveal card details (`GET /api/v1/cards/{id}?reveal=true`), top up (`POST /api/v1/cards/{id}/topup`), freeze/unfreeze, inspect **3DS OTP codes** (`GET /api/v1/cards/{id}/codes`), and view **Apple Pay / Google Pay** provisioning codes (`POST /api/v1/cards/{id}/wallet-code`).
- **Production Security Built-In**: Keeps `VIBED_API_KEY` strictly server-side, attaches UUID `Idempotency-Key` + `client_ref` on every write, and verifies `X-Vibed-Signature` webhooks via timing-safe HMAC-SHA256.
- **Zero-Friction Local Sandbox Simulator**: Runs out of the box with a $1,000 USDC simulated balance when `VIBED_API_KEY` is unset, and switches seamlessly to live Vibed Sandbox (`vbd_test_...`) or Production when `VIBED_API_KEY` is configured.

---

## Quickstart (Zero Dependencies)

```bash
# 1. Start SolCard Studio (uses built-in Node.js http/https/crypto only)
node server.js

# 2. Open http://localhost:3457
```

### Connect Your Real Vibed Sandbox Key (`$0` Required)
1. Get a free sandbox key (`vbd_test_...`, includes $1,000 test balance) at [vibed.cards/developers](https://vibed.cards/developers).
2. Run with your key:
   ```bash
   # PowerShell
   $env:VIBED_API_KEY="vbd_test_your_key_here"
   $env:VIBED_WEBHOOK_SECRET="whsec_your_secret_here"
   node server.js
   ```

---

## Hackathon Write-Up & Application Notes
See [`WRITEUP.md`](./WRITEUP.md) for the short submission write-up, ≤ 3-minute demo script, and ready-to-paste answers for `https://vibed.cards/hackathon#apply`.

## License
MIT License.
