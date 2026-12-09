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

## Koordinator — verifikasi independen M1 (9 Des 2026 ~21:48–21:50 WIB) — PASS
- Server masih jalan: `GET /api/health` → mode pro, keyConfigured true,
  rpc mainnet. Repo `abditjikahuripan/long-tail-lp-planner` PUBLIC, main,
  commit `311c639`. `git ls-files | grep -i env` → hanya `.env.example`;
  `.env` mode 600; `git grep` nilai key: tidak ada (hanya nama header
  `x-cg-pro-api-key` di server.js).
- `GET /api/pools?mint=BONK` live: top Orca Bonk/SOL
  `5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9`, reserve $191.524,23,
  vol 24h $155.789,01, harga $0,0000019472.
- Hitung-ulang TANGAN independen dari OHLCV mentah (fetch langsung
  CoinGecko, 90 baris, 2026-09-11..2026-12-09): P0 close 2026-11-09 =
  0,0000027968412488707573 — COCOK PERSIS dengan plan. r, IL, HODL, LP,
  IL USD, net semua cocok ≤0,06% (selisih hanya drift harga live
  antar-fetch); fee/day & fees earned COCOK PERSIS (0,00).
  Plan: IL −1,6169% ($13,71), HODL $848,10, LP $834,39, fee/day $2,44,
  earned $73,21, net +$59,49 → Already break-even.
- Flags: FEE_UNKNOWN ✓, VOLUME_COLLAPSE ✓ (vol 24h $155.789 < 50% rata-rata
  7 hari $343.986 — dihitung ulang dari OHLCV: 344.008,76, selisih 0,007%),
  TIDAK ada LOW_LIQUIDITY ✓. Fee mentah dari API saat verifikasi: null
  (bukan 0 seperti temuan builder — API berfluktuasi; mapping 0→null
  tetap benar sebagai pertahanan).
- RPC cross-check: pool exists onchain, owner
  `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc` (Orca Whirlpool),
  6.080.791 lamports; mint 5 decimals, supply cocok.
- `/api/compare` → 8 pool se-pair. UI `/` → 200. Entry date di luar
  jangkauan (2026-01-01) → 400 jujur + rentang 2026-09-11..2026-12-09.
- Grep larangan (Trust Score, decision log, Solana Pay, checkout, narasi)
  di public/ + server.js + README: 0 hit.
- VERDIK: M1 GO. Lanjut M2a (backtest mini 30 hari) + M2b (alert threshold),
  lalu audit independen + screenshot + video + submit target 13 Des.

