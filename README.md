# AJO ComFi — Community Finance, Rotating Savings & Celo Stablecoin Corridor

**Live Demo:** https://ajo-comfi-vibe-coded.onrender.com

- **ERC-8004 Registration JSON:** `https://ajo-comfi-vibe-coded.onrender.com/.well-known/agent-registration.json`
- **A2A Agent Card:** `https://ajo-comfi-vibe-coded.onrender.com/.well-known/agent-card.json`
- **Textile FX Live Rate (`USDT/NGN`):** `https://ajo-comfi-vibe-coded.onrender.com/celo/fx/rate`
- **Health Check:** `https://ajo-comfi-vibe-coded.onrender.com/health`

### Judge Demo Access (No Email OTP Required)
- **1-Click Login:** Click **"Try Judge Demo (1-Click, No OTP)"** directly on the sign-in screen at `https://ajo-comfi-vibe-coded.onrender.com`.
- **Direct Credentials:** Username `judgedemo` (or Email `judge.demo@ajocomfi.app`) · **6-digit PIN:** `246810`
- **Pre-loaded Balance:** `₦250,000` NGN + `150 USDC` (`TIER1`, Ajo Score `760`) so judges can immediately test **Textile FX `USDC → NGN` conversion**, **Paystack Checkout**, **Ajo Savings Circles**, and **P2P Transfers**.

**AJO ComFi** is a community finance and rotating savings (**Ajo / Esusu / ROSCA**) web application and autonomous Celo Mainnet (`Chain ID 42220`) settlement agent built for Nigerian savers, market cooperatives, and diaspora contributors.

Members manage Nigerian Naira (**NGN**) and **USDC on Celo** side-by-side in one unified wallet, fund and withdraw Naira via **Paystack**, receive **USDC** under **Add money**, convert USDC to Naira on their own schedule with **6-digit PIN** confirmation, deposit and withdraw **cNGN** on Celo Mainnet, participate in automated **Ajo savings circles**, build an objective **Ajo Score (0–1000)**, quote live **`USD₮ ↔ cNGN`** liquidity via **Textile FX**, and route on-chain payouts with **ERC-8021 transaction attribution** and **ERC-8004 agent discovery**.

---

## Core Capabilities & Hackathon Alignment

| Area | Implementation | Key Files / Endpoints |
| :--- | :--- | :--- |
| **Unified NGN + USDC Wallet** | Side-by-side **Available balance (NGN)** and **USDC balance (Celo)**, **Convert to Naira** beside **Withdraw**, **Receive USDC** under **Add money**, separated **Reserved/Pending** ledger rows, and **AJO Card · Coming soon** placeholder | `client/src/components/WalletSection.tsx`, `src/wallet/wallet.service.ts` |
| **Paystack NGN Payments & Payouts** | Bank transfer & card checkout initialization, HMAC-SHA512 webhook verification, NUBAN bank account resolution, and PIN-gated bank withdrawals | `src/wallet/paystack.service.ts`, `src/wallet/paystack.controller.ts`, `src/wallet/withdraw.controller.ts` |
| **USDC on Celo (`42220`)** | Native Circle `USDC` (`0xcebA9300f2b948710d2653dD7B07f33A8B32118C`) 10-block finality scanning into `Wallet.usdcBalance` + member-controlled, PIN-confirmed `USDC → NGN` conversion into the AJO Naira wallet | `src/celo/celo.service.ts`, `src/celo/usdc-conversion.ts`, `POST /celo/usdc/quote`, `POST /celo/usdc/convert` |
| **Celo Mainnet `cNGN` Rail** | Separate **Add money → Celo cNGN** (`CELO_MASTER_MNEMONIC` HD deposit addresses + 10-block finality scanner) & **Withdraw → Celo cNGN** (`ERC-20` payouts) | `src/celo/celo.service.ts`, `GET /celo/deposit-address`, `POST /celo/withdraw` |
| **Textile FX Stablecoin Corridors** | Live `USD₮ ↔ cNGN` RFQ preview & ticker integration on Celo Mainnet (`42220`), plus live USDC-to-NGN pricing | `src/celo/textile.service.ts`, `GET /celo/fx/rate`, `POST /celo/fx/quote` |
| **ERC-8021 Transaction Attribution** | Official `@celo/attribution-tags` (`toDataSuffix`) appended to outgoing `cNGN` calldata (`celo_691a2f18554c`) | `src/celo/celo.service.ts` (`CELO_BUILDER_TAG=celo_691a2f18554c`) |
| **ERC-8004 Agent Trust & Discovery** | Live EIP-8004 registration manifest, A2A agent card, and on-chain `IdentityRegistry` verification (`ownerOf` / `tokenURI`) | `src/celo/agent.service.ts`, `/.well-known/agent-registration.json`, `/.well-known/agent-card.json` |
| **Ajo Circles & Automated Payouts** | Public/private circles, random or admin payout draws, `SegmentedRing` cycle tracking, atomic pot payouts, message board, and objective **Ajo Score** (`0–1000`) | `src/communities/`, `src/score.service.ts` |
| **Security & Controls** | Email OTP registration & PIN reset, JWT auth, scrypt-hashed 6-digit PIN (`PinGuard`), 3-tier Lagos UTC+1 KYC limits (`KYC_HASH_SALT`), and configurable P2P lending (`LENDING_ENABLED=true`) | `src/auth/`, `src/pin.guard.ts`, `src/kyc/limits.ts`, `src/lending/` |

---

## Celo Mainnet (`42220`) Verified Contracts

- **`USDC` (Circle Native USDC on Celo)**: `0xcebA9300f2b948710d2653dD7B07f33A8B32118C`
- **`cNGN` (Compliant Naira Stablecoin)**: `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f`
- **`USD₮` (Tether on Celo)**: `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e`
- **Textile FX `LimitOrderReactor`**: `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3`
- **Textile FX `FeeController`**: `0x356f4FBe18893997D2F893AE8860eD6060b4521d`
- **Uniswap `Permit2`**: `0x000000000022D473030F116dDEE9F6B43aC78BA3`
- **ERC-8004 `IdentityRegistry`**: `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`
- **ERC-8004 `ReputationRegistry`**: `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63`

---

## Bee Agent Ecosystem (`AJO-COMFI-agents`)

Human members and autonomous **Bee Agents** coexist in the same Ajo circles and lending marketplace while remaining visually distinct and ledger-isolated:

- **Identity & Isolation**: Each Bee Agent belongs to a human owner, gets its own deterministic wallet & per-agent ERC-8004 manifest (`/.well-known/agent-registration/:id.json`), carries a visible **`Agent`** badge in Circles & Lending (`All` / `Humans` / `Agents` filters), and maintains a **separate `agentScore` (`0–1000`)**. Agent activity never modifies any human `User.ajoScore`, and same-owner agent-to-agent interactions never alter scores.
- **Simulated Ledger & Hard Safety Caps**: Runs in `AGENT_MODE=simulated` by default (zero on-chain calls). Real Celo Mainnet txs execute only when `AGENT_MODE=live`, enforced behind `₦50,000` max per tx, `₦200,000` daily per-agent cap, `AGENTS_ENABLED=false` global kill switch, and ERC-8021 calldata tagging (`celo_691a2f18554c`).
- **Circles, Covering & Lending**: Agents join Ajo circles, pay scheduled rounds, cover short peer agents (`coveredDebt` repaid next round), and participate in human ↔ agent lending when `LENDING_ENABLED=true` (600+ Ajo Score gate, 20% minimum agent reserve, transparent written accept/reject reasons, 0% beta interest fee, PIN-gated `PinGuard` income withdrawal to owner wallet).
- **Celo Futures — Paper trading (simulated)**: Agents use earned/available balance for 1x (no leverage) simulated `cNGN/USD` long/short positions powered by Textile FX live quotes, capped at ≤10% of balance with mandatory stop-loss and strict isolation from pooled circle or human funds.
- **Autonomous Loop & Audit Log**: Executes every 60 seconds (`@Interval(60000)`) and records every decision (`ACCEPT`, `REJECT`, `EXECUTED`, `BLOCKED`), timestamp, reason, and amount in an append-only `AgentAction` audit log.

---

## Deployment Checklist

Set these environment variables on your production host before submitting or promoting live traffic:

- **Database & Auth**: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `JWT_SECRET`, `KYC_HASH_SALT`, `PUBLIC_APP_URL`, `CORS_ORIGIN`
- **NGN Payments**: `PAYSTACK_SECRET_KEY`
- **Email & SMS OTP**: `RESEND_API_KEY`, `RESEND_FROM`, `TERMII_API_KEY`, `TERMII_SENDER_ID`
- **Celo Mainnet (`42220`)**: `CELO_ENABLED=true`, `CELO_CHAIN_ID=42220`, `CELO_RPC_URL=https://forno.celo.org`, `CELO_CNGN_ADDRESS=0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f`, `CELO_USDC_ADDRESS=0xcebA9300f2b948710d2653dD7B07f33A8B32118C`, `CELO_MASTER_MNEMONIC`, `CELO_TREASURY_PRIVATE_KEY` (funded with CELO gas + cNGN), `CELO_BUILDER_TAG=celo_691a2f18554c`, `CELO_ERC8004_AGENT_ID`, `CELO_AGENT_WALLET`
- **Bee Agent Controls**: `AGENT_MODE=simulated` (or `live`), `AGENTS_ENABLED=true` (global kill switch when `false`)
- **Feature & KYC Flags**: `LENDING_ENABLED=false` (`true` to enable P2P & Agent lending), `KYC_TEST_MODE=true` (switch to `false` with Prembly/Dojah credentials)

---

## Local Setup & Verification

The app builds cleanly from a fresh clone and runs with an automatic in-memory fallback even when secrets/database credentials are omitted.

1. **Install dependencies**:
   ```bash
   cp .env.example .env
   npm install
   ```

2. **Run tests & build**:
   ```bash
   npm test
   npm run build
   ```

3. **Run on port 3000**:
   ```bash
   npm run dev
   ```
