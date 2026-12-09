# Solana LP Break-Even Planner

Before you add liquidity to a Solana pool, see the real numbers: how much
you would have lost to price moves (impermanent loss vs simply holding),
how much fees pay you back, and — the key question — **how many days until
the fees cover the loss?**

Built for the Superteam Earn Long Tail track: **Trading & Financial Markets
with CoinGecko Data**. Built from scratch during the hackathon (10 Dec 2026).
Read-only: no wallet, no transactions, no funds ever move.

## How it works

1. Pick a pool — choose a token (SOL / BONK / JUP / USDC presets, or paste
   any Solana token address) and pick one of its top pools.
2. Enter your position size (USD) and entry date. The entry price is the
   closing price on that date, from real daily price history.
3. The app computes, from live data:
   - price now vs price at entry, and the impermanent loss vs holding 50/50
   - fee income per day (today's 24h volume × fee rate × your share of the pool)
   - fees earned since entry, net position vs holding, and **break-even days**
   - risk flags: low liquidity, unknown fee tier, volume collapse, big price
     move, young pool, stale data
   - an onchain cross-check: the pool account and token mint are verified
     on Solana mainnet (read-only RPC).
   - **your own alert thresholds**: warn when the loss passes a % you choose,
     or when break-even takes longer than a number of days you choose
   - **30-day backtest**: replay the pool day by day from real daily prices —
     loss vs holding and estimated fees per day, with a net-vs-holding curve
     and every assumption labelled

## Setup

```bash
cp .env.example .env
# Put your CoinGecko API key in .env (COINGECKO_API_KEY=...)
npm install
npm start
# Open http://localhost:3000
```

**A CoinGecko API key is required.** The onchain endpoints this app uses
reject requests without a key (HTTP 401 from the public API), so without a
key the server starts but every data endpoint fails honestly instead of
showing numbers. Get a free key at https://www.coingecko.com/en/api
(free plan) and put it in `.env`. `.env` is git-ignored and must never be
committed.

## How Coingecko API is used

All CoinGecko calls are proxied server-side (the browser never talks to
CoinGecko, the key never leaves the server), with a 30-second cache,
polite throttling (300 ms gap with a key, 2 s without one), retry on
network errors (up to 2 extra attempts, ~1 s then ~3 s backoff), one retry
after a 429, and stale-on-error fallback when a cached copy exists. Every
number in the UI carries a trace of the exact endpoint, status, timing and
cache state that produced it.

| Need | Endpoint |
|---|---|
| Token info | `GET /onchain/networks/solana/tokens/{mint}/info` |
| Top pools for a token | `GET /onchain/networks/solana/tokens/{mint}/pools?page=1` |
| Pool detail (price, reserve, volume, fee tier) | `GET /onchain/networks/solana/pools/{pool_address}` |
| Daily price history (entry price) | `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/day?aggregate=1&limit=90` |

The fee tier (`pool_fee_percentage`) is not always published — for the
Bonk/SOL Orca pool it is `null`. When it is null the fee is **not** invented:
the user picks from a labelled DEX preset (Orca 0.30%, Raydium 0.25%,
Meteora ~0.25% dynamic, PumpSwap 0.30% — typical rates from public DEX
fee documentation) or types their own rate, and the UI labels it
"assumption — preset by DEX, not pool data". Fee income is an estimate
based on today's 24h volume, labelled as such.

Data by CoinGecko API — attribution appears in the header, footer and next
to every price shown.

## How Solana is used

- The pools, prices and volumes are real Solana onchain data from CoinGecko.
- **Onchain cross-check (read-only, mainnet):** for every plan the server
  calls `getAccountInfo` on the public Solana mainnet RPC
  (`https://api.mainnet-beta.solana.com`) for the pool address (shows the
  owner program and lamports — proof the pool really exists onchain) and
  for the token mint (decimals and supply). If the RPC cannot be reached,
  the result is labelled "unverified — RPC unreachable" and the CoinGecko
  numbers are still shown.
- No wallet connection, no signing, no transactions, no devnet faucet:
  paper-trading-style read-only analysis is explicitly allowed by the
  track FAQ ("Mainnet or devnet? Either. Paper trading is fine as well.").

## API

- `GET /api/health` — `{ ok, mode, keyConfigured, rpc, time }`
- `GET /api/pools?mint=` — token info + top 10 pools by reserve + trace
- `GET /api/plan?pool=&positionUsd=&entryDate=&feePct=&ilAlertPct=&breakEvenAlertDays=`
  — full calculation (IL, HODL value, LP value, fee/day, fees earned, net vs HODL,
  break-even days) + risk flags + onchain cross-check + trace.
  `feePct` is a number (0–10) or `auto` (pool fee if published, else DEX preset).
  `ilAlertPct` (default 5) and `breakEvenAlertDays` (default 90) are your own
  alert thresholds — the response adds an `alerts[]` array when they are crossed
  (`IL_ALERT`, `BREAKEVEN_ALERT`). The fixed risk flags are separate from these
  user-set alerts.
- `GET /api/backtest?pool=&positionUsd=&feePct=&days=&ilAlertPct=&breakEvenAlertDays=`
  — 30-day mini backtest (default 30, range 7–90): entry is the daily close
  `days` ago; for each day after entry it replays the exact IL formula against
  that day's real close and adds that day's real volume × fee % × your share
  of the pool. Returns daily `rows[]` (date, close, IL %, IL $, fees earned,
  net), a `summary` (final net, total fees, final IL, lowest net, first
  break-even day or "never reached in window"), `assumptions[]` (including the
  labelled proxy: each day's real volume with **today's reserve as a proxy**,
  since there is no per-day reserve history), `alerts[]`, and `trace`.
- `GET /api/compare?pool=&positionUsd=&entryDate=&feePct=` — same pair,
  every pool compared side by side with its own break-even days.

## Screenshots

Live app, real data (Bonk/SOL Orca pool, 9 Dec 2026):

![Pool list for BONK](screenshots/01-pools-bonk.png)
![Plan result: break-even, flags, trace](screenshots/02-plan-result.png)
![Backtest: net curve and daily table](screenshots/03-backtest.png)
![Compare pools for the same pair](screenshots/04-compare.png)

## Demo video

[Watch the demo on YouTube (Unlisted)](https://www.youtube.com/watch?v=fBfL-a_XqrY)

The demo video file is in this repo: `lp-break-even-planner-demo.mp4`
(67 s, 1280×900) — a real screen recording of the live app with English
narration: pick the BONK pool → $1,000 position, entry 30 days ago →
plan result (break-even days) → 30-day backtest → compare pools.

## Honesty policy

- Every assumption is labelled as an assumption. Nothing is guessed silently.
- No price predictions: all projections use today's price and volume.
- No fabricated results: every number comes from the live API/RPC or from
  the exact formulas below, which a judge can re-check by hand.
  - Impermanent loss vs holding 50/50: `IL = 2·√r / (1+r) − 1`, where
    `r = price now / price at entry` (always ≤ 0; 0 only if r = 1).
  - HODL value now: `H = V0 · (1+r) / 2`; LP value now (before fees):
    `L = H · (1 + IL)`; loss in USD: `H − L`.
  - Fee income per day (estimate): `24h volume × fee rate × (your USD /
    pool reserve)`. Fees earned: `fee/day × days since entry`.
  - Net vs holding: `fees earned − loss`. Break-even days: `remaining loss /
    fee per day` (or "Already break-even" if net ≥ 0, "Never" if there is no
    fee income).
