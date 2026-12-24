# SolCard Studio — Hackathon Write-Up & Application Answers

## Ready-to-Paste Application Answers (`https://vibed.cards/hackathon#apply`)
- **Track / White-label**: Cards (`White-Label Cards API`)
- **Team Size**: Solo
- **What will you build?**:
  > SolCard Studio is a branded Solana USDC virtual card checkout and management web app built on the Vibed White-Label Cards API. Creators and Web3 communities can set a custom 0–3% load fee, generate instant Solana Pay USDC checkout links (`POST /api/v1/payments`), issue and reveal virtual cards, top up, freeze/unfreeze, inspect 3DS OTP & Apple/Google Pay provisioning codes, and verify HMAC-SHA256 webhooks—all through a secure, zero-dependency server-side backend.
- **Public GitHub Repo**: `https://github.com/Tuanson3105/solcard-vibed`

## 2-Minute Demo Video Script
1. **0:00–0:20**: Show SolCard Studio running at `http://localhost:3457`, highlighting the $1,000 sandbox balance, 0–3% custom creator fee calculator, and server-side Vibed Cards API architecture.
2. **0:20–0:50**: Enter a $50 virtual card load with a 1.5% fee → click **Generate Solana Pay Checkout Link** → show the generated `solana:` USDC checkout URL → click **Simulate Solana USDC Payment**.
3. **0:50–1:30**: Show the newly issued **virtual card**, verified `HMAC VERIFIED` `card.issued` webhook event, and live creator fee revenue (`$0.75`). Click **Reveal Virtual Card**, **+ Top-Up $20**, **Simulate $9.99 Spend + 3DS** (showing the live 3DS OTP code & Apple/Google Pay code), and **Freeze Virtual Card**.
4. **1:30–2:00**: Show `server.js` handling `VIBED_API_KEY`, `Idempotency-Key`, and `X-Vibed-Signature` HMAC verification, plus the MIT GitHub repo ready for any Solana community to deploy.
