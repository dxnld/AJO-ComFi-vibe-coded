# AJO ComFi — Autonomous Ajo Circles & Celo `USD₮ ↔ cNGN` Settlement Corridor

**AJO ComFi** is a micro-finance rotating savings (Ajo / Esusu / ROSCA) web application and autonomous Celo settlement agent built for Nigerian savers, market traders, and diaspora contributors.

Members form structured savings circles, build an objective on-time **Ajo Score** (300–850), fund and withdraw in **cNGN on Celo Mainnet (`Chain ID 42220`)**, quote live **`USD₮ ↔ cNGN`** liquidity on **Textile FX**, and route on-chain payouts with **ERC-8021 transaction attribution** and **ERC-8004 agent discovery**.

---

## Hackathon Track Alignment (`Agents Open for Business`)

| Requirement | Implementation | Code / Endpoint |
| :--- | :--- | :--- |
| **Stablecoin Corridors (Textile FX)** | Live `USD₮ ↔ cNGN` RFQ preview & ticker integration on Celo Mainnet (`42220`) | `src/celo/textile.service.ts`, `GET /celo/fx/rate`, `POST /celo/fx/quote` |
| **Celo Mainnet (`42220`) `cNGN` Rail** | Separate **Add money → Celo cNGN** (HD deposit addresses + 10-block finality scanner) & **Withdraw → Celo cNGN** (`ERC-20` payouts) | `src/celo/celo.service.ts`, `GET /celo/deposit-address`, `POST /celo/withdraw` |
| **ERC-8021 Transaction Attribution** | Official `@celo/attribution-tags` (`toDataSuffix`) appended to outgoing `cNGN` calldata | `src/celo/celo.service.ts` (`CELO_BUILDER_TAG`) |
| **ERC-8004 Agent Trust & Discovery** | Live EIP-8004 registration manifest, A2A agent card, and on-chain `IdentityRegistry` verification (`ownerOf` / `tokenURI`) | `src/celo/agent.service.ts`, `/.well-known/agent-registration.json`, `/.well-known/agent-card.json` |
| **Autonomous Ajo Settlement Agent** | Monitors circle cycle completions, computes live `USD₮` equivalent pot value via Textile FX, and executes tagged `cNGN` payouts | `src/celo/agent.service.ts`, `src/communities/contribution.service.ts`, `POST /celo/agent/evaluate` |

---

## Celo Mainnet (`42220`) Verified Contracts

- **`cNGN` (Compliant Naira Stablecoin)**: `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f`
- **`USD₮` (Tether on Celo)**: `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e`
- **Textile FX `LimitOrderReactor`**: `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3`
- **Textile FX `FeeController`**: `0x356f4FBe18893997D2F893AE8860eD6060b4521d`
- **Uniswap `Permit2`**: `0x000000000022D473030F116dDEE9F6B43aC78BA3`
- **ERC-8004 `IdentityRegistry`**: `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`
- **ERC-8004 `ReputationRegistry`**: `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63`

---

## Architecture Overview

- **Backend**: NestJS + TypeScript (`src/`) with Prisma (`prisma/schema.prisma`, plus an automatic in-memory store fallback when `DATABASE_URL` is omitted for ephemeral previews).
- **Frontend**: React 19 + Vite + Tailwind CSS (`client/`), bundled and served together on port `3000`.
- **Auth & Security**: Email OTP verification (`/auth/send-otp`, `/auth/verify-otp`), JWT sessions, scrypt-hashed 6-digit transaction PIN (`PinGuard`), KYC tier single/daily limits (`src/kyc/limits.ts`), and zero private keys exposed in the frontend.
- **Corridor UX**:
  - **Add money → Celo cNGN**: Shows dedicated HD `0x` deposit address + live **Textile FX (`USD₮ → cNGN`)** quote preview calculator and one-click Textile FX Celo swap link.
  - **Withdraw → Celo cNGN**: Sends `cNGN` on Celo Mainnet with ERC-8021 attribution suffix and shows live `USD₮` equivalent via Textile FX.
  - **Wallet → AJO Settlement & FX Agent**: Displays ERC-8004 identity status (`8004scan.io` verification), ERC-8021 attribution tag status, live Textile FX rate/liquidity, **"Run Corridor & Circle Check"**, and settlement log with Celoscan links.

---

## Local Setup & Verification

1. **Install & configure environment**:
   ```bash
   cp .env.example .env
   npm install
   ```
   Configure `CELO_BUILDER_TAG`, `CELO_MASTER_MNEMONIC`, `CELO_TREASURY_PRIVATE_KEY`, and `CELO_ERC8004_AGENT_ID` in `.env` (never commit secrets).

2. **Typecheck & build**:
   ```bash
   npx prisma generate
   npm run build
   ```

3. **Run in development / production**:
   ```bash
   npm run dev   # starts backend + Vite frontend on http://localhost:3000
   ```

4. **Verify Celo & Agent endpoints**:
   - `GET /.well-known/agent-registration.json`
   - `GET /.well-known/agent-card.json`
   - `GET /celo/fx/rate`
   - `POST /celo/fx/quote` with `{"direction":"USDT_TO_CNGN","amount":10}`
   - `GET /celo/agent/status`
