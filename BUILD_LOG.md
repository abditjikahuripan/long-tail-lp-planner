# BUILD_LOG — LP Break-Even Planner

## M1 — 10 Dec 2026 ~00:00 WIB (builder)

- Scaffold per SPEC §8: server.js, package.json (express + @solana/web3.js only),
  public/index.html + app.js + style.css (UI in English, no jargon),
  .env.example, .gitignore, README.md, SUBMIT_CHECKLIST.md, BUILD_LOG.md.
- CoinGecko key copied from Pay With Any Token `.env` via shell grep append
  (value never printed); build/.env mode 600, gitignored.
- Fee presets verified against public DEX fee docs (9 Dec 2026 search):
  Orca 0.30% (standard volatile tier), Raydium 0.25% (AMM v4 fixed),
  Meteora dynamic (~0.25% rough middle guess, labelled as such),
  PumpSwap 0.30%. All labelled "assumption — preset by DEX" when the pool
  publishes no fee tier.
- OHLCV limit raised to 90 days for /api/plan (SPEC §3.4 allows raising the
  limit) so entry dates up to 90 days back are accepted.
- Live test results: (filled in after testing below)
- Live test, 10 Dec 2026 ~00:00 WIB (server on localhost:3000):
  - `/api/health` → mode pro, keyConfigured true, rpc mainnet-beta.
  - `/api/pools?mint=BONK` → 20 pools; top: Bonk/SOL Orca
    5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9, reserve $191.124,31,
    vol 24h $156.521,45, price $0,0000019404 (live numbers move).
  - `/api/plan` pool itu, $1000, masuk 2026-11-09, fee auto:
    P0 $0,00000279684 (close 2026-11-09), P1 $0,00000195142, r 0,69772,
    IL −1,5978% ($13,56), HODL $848,86, LP $835,30, fee 0,30% Orca
    preset (assumption, labelled), fee/day $2,434, 30 hari, fees $73,02,
    net +$59,46 → Already break-even. Flags: FEE_UNKNOWN, VOLUME_COLLAPSE
    (vol 24h $155.282 < 50% avg 7 hari $343.923). NO LOW_LIQUIDITY.
    RPC: pool exists, owner whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc
    (Orca Whirlpool program), 6.080.791 lamports; mint 5 decimals.
  - Hand re-check from RAW OHLCV (direct CoinGecko call, 90 rows):
    close 2026-11-09 = 2,7968412488707573e-06 = P0 plan. Recomputed by
    hand: IL −1,5978442854%, IL $13,563475, H $848,860865, L $835,297390,
    fee/day $2,434005, earned $73,020158, net $59,456683 — matches plan
    output to 6+ decimals. MATCH.
  - `/api/compare` same pool/position/date → 8 pools same pair, break-even
    from "Already" to 996,0 days; one Raydium CLMM pool has a real published
    fee (0,25% from pool data).
  - UI `/` → HTTP 200. Out-of-range entry date (2026-01-01) → honest 400
    with nearest available date 2026-09-11 (OHLCV covers 2026-09-11..12-09).
- FINDING (live API changed vs 9 Dec probe): pool_fee_percentage for the
  Bonk/SOL Orca pool is now 0, not null. A 0% fee is not a real tier
  (Orca tiers start at 0,01%), so server.js maps 0 → null ("not
  published") and the fee becomes the labelled Orca 0,30% preset
  assumption; FEE_UNKNOWN fires. Without this fix the app would have
  reported fee/day $0 and "Never" break-even — a fake zero.
- FINDING: two transient "fetch failed" network errors to CoinGecko right
  after a server restart (empty cache); retry seconds later succeeded.
  Public ping also returned 000 once while Pro ping returned 401 — flaky
  VM network, not an app bug. Consider adding a retry on network error
  in M2 (currently retry only covers 429).
- BUG FOUND + FIXED (by test, before push): public/app.js read
  `fee.pct` but the server returns `fee.feePct` — the fee line in the UI
  and the compare table would have shown "undefined%". Fixed to
  `fee.feePct` in both places.

