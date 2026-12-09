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

## M2 — 9 Dec 2026 ~22:00–22:15 WIB (builder, dipercepat atas perintah Bos 22:01 WIB)

### M2a — Backtest mini (`GET /api/backtest`)
- Endpoint baru: `?pool=&positionUsd=&feePct=&days=` (7–90, default 30).
  Entry = close `days` lalu (P0); tiap hari t: r_t = close_t/P0, IL_t rumus
  eksak SPEC §2, HODL_t/LP_t/IL_usd_t, fee hari t = volume RIIL hari itu ×
  feePct × (V0 / reserve HARI INI sebagai proksi — tidak ada histori reserve
  harian; diberi label eksplisit di assumptions[]). Response: rows[] (date,
  close, ilPct, ilUsd, feesEarnedUsd, netUsd + hold/lpValueUsd, feeTodayUsd,
  volumeUsd), summary (final net, total fees, final IL, max drawdown net =
  nilai net terendah, firstBreakEvenDay + label "never reached in window"),
  fee {pct, source, assumption}, assumptions[] (6 butir), alerts[],
  trace[]. OHLCV limit dinaikkan ke 120 untuk backtest (butuh entry + 90
  hari = 91 baris; limit 90 membuat days=90 gagal 400 — ditemukan saat uji).
  /api/plan tetap limit 90 (M1 tidak diubah).
- Live 9 Des ~21:55 WIB, pool Bonk/SOL Orca, $1000, fee auto 0,30% Orca
  preset, 30 hari (entry 2026-11-09): final net +$126,08; total fees
  $139,35; final IL −1,56% ($13,27); lowest net +$2,55; first break-even
  hari 1 (2026-11-10). rows 30.
- HITUNG-ULANG TANGAN dari OHLCV mentah (fetch langsung CoinGecko Pro,
  90 baris, script /tmp/handcheck.js — key dibaca dari .env oleh script,
  tidak pernah di-print): P0 COCOK PERSIS (0,0000027968412488707573);
  selisih maks di semua 30 baris × 6 field (close, ilPct, ilUsd,
  feesEarned, net, volume) = 0 (nol, eksak); totalFees 139,348901 vs
  139,348901; minNet 2,554926 vs 2,554926; firstBE 1 vs 1; finalNet
  126,079922 vs 126,079922. MATCH SEMPURNA.
- Validasi live: days=5/100/91 → 400 jujur; positionUsd=0 → 400.
  days=90 jalan (90 rows, entry 2026-09-10, final net +$891,61 auto fee).
- UI: grafik garis SVG (garis net biru + garis nol merah putus-putus,
  sumbu tanggal) + tabel harian scroll (max-height 320px) + ringkasan +
  daftar asumsi + trace.

### M2b — Alert threshold (user bisa atur)
- Param `ilAlertPct` (default 5) + `breakEvenAlertDays` (default 90) di
  /api/plan dan /api/backtest; response tambah `alerts[]` + `alertThresholds`.
  Flags lama (BIG_MOVE dkk.) dipertahankan — alert ini TERPISAH.
  Pesan jujur, tanpa "profit dijamin"/prediksi.
- Semua cabang alert TERBUKTI menyala live:
  - plan IL_ALERT: ilAlertPct=1, IL −1,56% → ["IL_ALERT"]; default 5 → [].
  - plan BREAKEVEN_ALERT (in_days > ambang): entry 2026-11-09, feePct=0,01,
    BE 132,7 hari > 90 → ["BREAKEVEN_ALERT"].
  - backtest BREAKEVEN_ALERT (never): feePct=0, firstBE null, final net
    −$13,07 → ["BREAKEVEN_ALERT"].
  - backtest BREAKEVEN_ALERT (firstBE > ambang): feePct=0,01, days=10,
    firstBE=2 > 1 → ["BREAKEVEN_ALERT"]; days=20 firstBE=4 > 1 → sama.
    (Cabang ini sempat sulit dipicu alami — day-1 net hampir selalu positif
    karena IL hari-1 ≈ $0; ditemukan lewat scan OHLCV mentah /tmp/scan-day1.js
    yang mendaftar 32 jendela dengan net hari-1 negatif.)
  - Validasi: ilAlertPct=200 → 400.
- UI: input angka kedua ambang (default 5 / 90) di step 2 + banner merah
  (`.alert-banner`) di hasil plan DAN backtest bila alert aktif.

### M2d — Ketahanan (retry)
- `cgFetch`: fetch awal dibungkus `fetchWithRetries` (hingga 2x tambahan,
  backoff ~1 dtk lalu ~3 dtk) bila gagal karena network error/timeout;
  bila cache ada → stale (seperti pola 429); bila tidak ada cache dan semua
  retry gagal → error "after 3 attempts" seperti sebelumnya. Retry 429 juga
  memakai `fetchWithRetries`. `.env` asli TIDAK disentuh — uji memakai
  salinan server.js di /tmp/retry-test dengan CG_BASE diganti stub lokal
  (http://127.0.0.1:3999), tanpa key sama sekali (mode demo).
- Uji stub (9 Des ~22:00 WIB):
  - TEST 1 (429): stub balas 429 sekali lalu 200 → /api/pools 200 dalam
    8,29 dtk (sleep 6 dtk + retry). PASS.
  - TEST 2 (network mati + cache kedaluwarsa 31 dtk): stub dimatikan →
    /api/pools 200 STALE dalam 8,43 dtk (retry ~4 dtk × 2 endpoint),
    trace bertanda STALE, flag STALE_DATA. PASS.
  - TEST 3 (network mati, tanpa cache): /api/plan → error "Network error
    reaching CoinGecko (...) after 3 attempts: fetch failed" dalam 4,18 dtk
    (backoff 1+3 dtk). PASS.
- Perbaikan kecil terkait: pesan flag STALE_DATA diubah dari "because
  CoinGecko rate-limited" menjadi "because the live request failed or
  CoinGecko rate-limited it" — karena stale kini juga bisa berasal dari
  network error, bukan hanya 429.

### BUG ditemukan lewat screenshot (diperbaiki sebelum commit)
- "Fee used: undefined%" di hasil plan (screenshot 02 v1): app.js membaca
  `d.fee.feePct`, padahal server mengembalikan `fee.pct` (bentuk reshape di
  /api/plan & /api/backtest). Perbaikan M1 dulu tidak lengkap: ia membetulkan
  compare (yang memang memakai bentuk resolveFee `feePct`) tapi bukan baris
  feeNote plan. Diperbaiki ke `d.fee.pct`; screenshot 02/04 diambil ulang —
  kini "Fee used: 0.3% — assumption — Orca preset (0.3%)". Compare tidak
  berubah (sudah benar). Pelajaran: verifikasi M1 mengecek angka API, bukan
  baris feeNote di UI — screenshot visual menangkapnya.
- Screenshot 04 v1 menampilkan "Loading comparison…" karena skrip menunggu
  `#compareTable tr` yang langsung cocok dengan baris placeholder. Diperbaiki
  (tunggu jumlah baris > 1) dan diambil ulang — tabel 8 pool kini tampil.

### M2d — Screenshot (4 buah, Playwright Firefox headless, data live)
- `build/screenshots/01-pools-bonk.png` — daftar pool BONK (20 pool).
- `build/screenshots/02-plan-result.png` — plan lengkap: Already break-even
  net +$59,97 (saat jepret; angka live bergerak), flags FEE_UNKNOWN +
  VOLUME_COLLAPSE, trace + onchain cross-check.
- `build/screenshots/03-backtest.png` — kurva net + tabel harian + asumsi.
- `build/screenshots/04-compare.png` — 8 pool se-pair + backtest.
  Semua diperiksa visual: tidak ada kunci/API key di frame mana pun.

### M2d — Video demo (67 detik, 1280×900)
- Pipeline = pola Narrative Tracker: Xvfb (:99, 1280×900) + Firefox headed
  (Playwright) + ffmpeg x11grab 15 fps + narasi TTS `/opt/hatch/bin/tts`
  voice Helio (avocado_v2:MAI_03), speed 118 (66,2 dtk).
- v1 GAGAL: Firefox headed butuh ~35 dtk untuk first paint di Xvfb —
  rekaman 90 dtk berisi ~35 dtk layar hitam di awal dan terpotong sebelum
  backtest/compare (driver 110 dtk > rekaman 90 dtk). Dibuang.
- v2 BERHASIL: driver memanaskan browser dulu (buka app → klik BONK →
  daftar pool tampil) BARU spawn ffmpeg dari dalam skrip; durasi rekaman
  67,6 dtk. Frame diperiksa: pool list → plan → kurva backtest → tabel
  compare, semua tampil; tidak ada kunci di frame mana pun.
- Mux: ffmpeg (video copy + narasi AAC, delay 1 dtk) → final 67,2 dtk,
  1280×900, H.264+AAC, 1,63 MB, decode-check PASS (bisa diputar).
- File: `build/lp-break-even-planner-demo.mp4` + salinan di
  `~/workspace/goals/long-tail-trading/lp-break-even-planner-demo.mp4`.
- Naskah narasi (Bahasa Inggris, ditulis agar tahan drift — tanpa angka
  live yang bergerak, kecuali posisi $1.000 yang dikontrol):
  "This is the Solana L P Break-Even Planner. Before you add liquidity to
  a Solana pool, it shows you the real numbers. Pick a token. Let's use
  Bonk, and choose a pool. The biggest Bonk SOL pool on Orca, about a
  hundred and ninety thousand dollars in size. Enter a position of one
  thousand dollars, and an entry date thirty days ago. The entry price
  comes from that day's real closing price, from CoinGecko. The result:
  the loss from price moves versus simply holding, the fee income per day,
  and the key number — how many days until fees cover the loss. Here, the
  fees already covered it. The risk flags are honest. The fee tier is not
  published for this pool, so it is a labelled assumption, not pool data.
  And today's volume is below half the seven-day average. The backtest
  replays the last thirty days, day by day, from real prices — fees
  against the loss, with every assumption labelled. And you can compare
  every pool for the same pair side by side, each with its own break-even
  time. Every number carries its source, and the pool is verified on
  Solana mainnet. No wallet, no transactions. Read-only."
- Upload YouTube Unlisted (channel "Yin & Yang Shorts") + penggantian link
  video di README dilakukan parent lewat browser (builder tidak punya
  browser live). README sudah berisi placeholder "(YouTube link — to be
  added after upload)".

### M2c dilewati — funding devnet belum berhasil saat M2 dibangun; bukan syarat submit.

### Regresi M1 (9 Des ~22:00 WIB, setelah restart server)
- /api/plan pool Bonk/SOL $1000 entry 2026-11-09: IL −1,57%, IL $13,38,
  net +$59,96, Already break-even, flags FEE_UNKNOWN + VOLUME_COLLAPSE,
  onchain verified true. /api/pools, /api/compare, /api/health (mode pro),
  UI / 200 — semua jalan.



## Koordinator — verifikasi independen M2 (9 Des 2026 ~22:13–22:20 WIB) — PASS
- Repo: main `76ac73b` = remote HEAD (ls-remote terkonfirmasi), tree bersih,
  `git ls-files | grep -i env` hanya `.env.example`; `.env` mode 600.
- **Backtest dihitung-ulang TANGAN independen dari OHLCV mentah** (fetch
  langsung CoinGecko, 90 baris, bypass server; script /tmp/verify-backtest.js):
  29 baris settled (2026-11-10..2026-12-08) × 8 field (close, ilPct, ilUsd,
  hold, LP, feeToday, feesEarned, net) — **selisih maks = 0 (NOL, cocok persis)**.
  Selisih awal 0,21% di baris 30 (hari ini) terbukti HANYA drift candle harian
  live (close hari berjalan bergerak antar-fetch) — dibuktikan dengan baca kode
  (backtest pakai OHLCV close, bukan harga live) + run ulang: summary server
  finalIlPct −1,5968568667994565 = hitung-ulang saya persis.
  Angka live saat verifikasi: final net +$126,42; total fees $139,98;
  final IL −1,60% ($13,56); lowest net $2,57; first break-even hari 1.
- **Alert M2b — semua cabang menyala live:** plan ilAlertPct=1 → IL_ALERT;
  plan fee 0,01% → BREAKEVEN_ALERT (BE 133,8 hari > 90); backtest fee 0% →
  BREAKEVEN_ALERT never (final net −$13,52, firstBE null); ilAlertPct=200 → 400.
- **Regresi M1:** plan live IL −1,59%, net +$60,38, Already break-even,
  flags FEE_UNKNOWN + VOLUME_COLLAPSE, onchain verified true; health mode pro.
- **Screenshot (4) diperiksa visual:** 02-plan-result tampil "Fee used: 0.3% —
  assumption — Orca preset (0.3%)" (bug `undefined%` M1 TERBUKTI diperbaiki);
  03-backtest tampil kurva net + tabel harian (day 1 net $2,56 = hitung-ulang
  saya) + 6 asumsi berlabel. Label sumbu kurva ($138,66 / $−12,61) adalah
  batas domain + padding 10% (app.js:188-190), bukan angka data — dicek kode,
  bukan bug. Atribusi "Data by CoinGecko API" di header/footer.
- **Video diperiksa:** 67,2 dtk, 1280×900, H.264+AAC, 1,63 MB, ada audio AAC;
  frame 10 dtk (form posisi) + 60 dtk (tabel compare) diperiksa visual —
  bukan layar hitam, data nyata, TIDAK ADA kunci tampil. Label profil browser
  "JUGGLER ba0…" di toolbar rekaman adalah nama profil Firefox VM, bukan
  rahasia.
- README: screenshot terpasang + placeholder video "(YouTube link — to be added
  after upload)"; SUBMIT_CHECKLIST M2 dicentang kecuali audit + submit;
  BUILD_LOG berisi naskah narasi + catatan M2c dilewati. M2c DILEWATI dengan
  benar (dompet devnet masih 0 — funding retry 10 Des 04:00 WIB).
- VERDIK KOORDINATOR: M2 PASS — lanjut audit independen (bukan builder).

## Audit independen M2 — CONDITIONAL GO (9 Des 2026 ~22:24 WIB) + perbaikan F1–F3
- Auditor independen (bukan builder): fresh clone /tmp/lp-audit-1, server
  demo 3001 + pro 3002. Verdict: CONDITIONAL GO — app GO, README belum.
  Bukti audit: plan + backtest hitung-ulang tangan cocok (baris settled
  selisih 0; drift live ≤0,27%); compare baris ke-2 cocok eksak; 4 cabang
  alert menyala; retry stub 429→200 (8,81 dtk) + upstream mati → 502
  "after 3 attempts"; key 0 match di worktree + git log -p; screenshot +
  video diperiksa visual, tanpa kunci; narasi tidak sempat ditranskripsi
  (audio AAC ada — dicatat jujur).
- Temuan: F1 MAJOR — klaim demo-mode tanpa key SALAH (/api/pools → 401
  public API); F2 MAJOR — setup `cd build` (tidak ada dir build di repo);
  F3 MINOR — README merujuk ../SPEC.md (tidak ada di repo); F4 MINOR —
  placeholder link YouTube (parent).
- Perbaikan koordinator (commit f28edf5, README only): F1 — README kini
  menyatakan "A CoinGecko API key is required" + alasan 401 + cara dapat
  key gratis; F2 — baris `cd build` dihapus; F3 — rumus eksak ditulis
  inline di README (IL, HODL, LP, fee/day, net, break-even). Premis F1
  diverifikasi ulang sendiri oleh koordinator: server demo :3001 tanpa key
  → /api/pools 401 "Requests without API key are not allowed".
- CATATAN INSIDEN: saat pengecekan demo, `pkill -f "node server.js"`
  koordinator ikut mematikan server utama :3000 (pola cocok dengan
  command-line sendiri). Server dinyalakan ulang (nohup node server.js);
  health terverifikasi mode pro, keyConfigured true, 22:25 WIB.
- Status: menunggu re-check independen atas F1–F3 sebelum verdict final GO.

## Re-check #2 — GO (9 Des 2026 ~22:34 WIB, auditor independen #3)
- Fresh clone /tmp/lp-recheck-2, HEAD bb17a88 = ls-remote HEAD. Semua item
  §6.2 FIXED (file verbatim + live-run): .env.example key wajib; asumsi
  backtest "in the README" (juga live di respons API); "demo mode" 0 hit
  (MODE 'no-key', log startup baru); komentar SPEC dibersihkan; F2 tetap
  FIXED; sapu bersih 0 hit (hanya "Demo video" yang sah). Diff bb17a88 vs
  a0fce90 hanya string/komentar (9+/8−), tanpa perubahan kode hitungan.
- Live-run clone BERHASIL (berbeda dengan re-check #1 yang terblokir):
  dengan key :3001 → health pro, pools 200, plan P0 cocok PERSIS dengan
  audit pertama, backtest final net +$126,45; tanpa key :3002 → health
  "no-key", pools 401, UI 200 tanpa data. Key tidak pernah ditampilkan.
- INSIDEN (lagi): auditor re-check memakai `pkill -f "node server.js"`
  saat mematikan server clone — pola yang sama ikut mematikan server utama
  :3000. Auditor langsung menyalakan ulang dari build/; health
  terverifikasi mode pro 22:33 WIB. Koordinator verifikasi ulang 22:34 WIB:
  :3000 hidup, mode pro. PELAJARAN: jangan pernah pakai pkill pola lebar
  untuk server — bunuh berdasarkan PID eksak saja.
- VERDIK FINAL AUDIT: GO. Boleh submit malam ini. Satu-satunya yang masih
  terbuka: F4 link YouTube placeholder (README:124) — urusan parent lewat
  browser, bukan blocker audit.
