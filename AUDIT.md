# AUDIT — Solana LP Break-Even Planner (Long Tail: Trading)

**Verdict (RE-CHECK #2, 9 Des 2026 22:31–22:35 WIB): GO** — semua item perbaikan §6.2 terverifikasi FIXED dari fresh clone `bb17a88` (file verbatim + live-run clone dengan dan tanpa key), dan tidak ada temuan baru setingkat MAJOR. Detail di §7 di bawah. Verdict re-check #1 (NO-GO, 22:28 WIB) dipertahankan sebagai catatan di bawah dan TIDAK dihapus.

**Verdict (RE-CHECK 9 Des 2026 22:28 WIB): NO-GO** — F1 dan F3 hanya diperbaiki sebagian: klaim demo-mode palsu masih hidup verbatim di `.env.example:3-4` dan string asumsi backtest di `server.js:704` (tampil di UI) masih merujuk `SPEC §2` yang tidak ada di repo. Perbaiki 3 baris itu (±5 menit, tanpa ubah kode hitungan), lalu re-check ulang sebelum submit. Detail di §6 di bawah. Verdict audit pertama (CONDITIONAL GO, 22:16–22:23 WIB) dipertahankan sebagai catatan di bawah dan TIDAK dihapus.

**Verdict audit pertama: CONDITIONAL GO** — boleh submit setelah F1 + F2 diperbaiki di README (edit dokumen saja, hitungan menit; tidak ada perubahan kode yang dibutuhkan). F3 sebaiknya ikut diperbaiki dalam edit yang sama. F4 (link YouTube) diselesaikan saat/sesudah upload video.

- **Auditor:** independen (bukan builder M1/M2, belum pernah menyentuh kode ini). Mata segar, semua angka dihitung ulang sendiri.
- **Waktu audit:** 9 Des 2026, 22:16–22:23 WIB (15:16–15:23 UTC).
- **Sumber kebenaran:** fresh clone `https://github.com/abditjikahuripan/long-tail-lp-planner` ke `/tmp/lp-audit-1` (BUKAN `build/` lokal).
- **Repo:** publik, main `2b778d2fe4b1d20fbfdfe212028e68443fa8bd8f` (terkonfirmasi via `git ls-remote` HEAD = `2b778d2`; clone anonim tanpa auth berhasil).
- **Spesifikasi acuan:** `SPEC.md` §2 (rumus IL eksak) + `SK_COMPLIANCE_STUDY.md` (dibaca sebelum menguji).
- **Server audit:** clone + `npm install` (121 packages, 13 dtk), dua mode — demo port 3001 (tanpa `.env`) dan pro port 3002 (key disalin dari `build/.env` lewat shell `grep … >> .env`, nilai key TIDAK PERNAH ditampilkan di mana pun). Server port 3000 milik builder/koordinator tidak disentuh.
- **Pool uji:** Bonk/SOL Orca `5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9`, posisi $1.000, entry 2026-11-09 (30 hari lalu).

---

## 1. Ringkasan hasil

Angka-angka inti **benar**: P0 cocok persis dengan OHLCV mentah; backtest baris 1–29 cocok **eksak (selisih 0)** di 8 field; satu baris compare cocok eksak; semua cabang alert M2b menyala live; retry M2d terbukti lawan stub; tidak ada kunci bocor (0 match byte-level di seluruh clone termasuk `git log -p`, PNG, dan MP4); tidak ada fitur terlarang. Dua temuan MAJOR murni dokumentasi di README — mode demo tanpa key ternyata **tidak jalan sama sekali** (CoinGecko 401) padahal README menjanjikannya, dan langkah setup `cd build` salah (tidak ada direktori `build/` di repo). Keduanya menyentuh jalur juri ("judge can run it from the README"), jadi verdict bukan GO polos — tapi perbaikannya edit README 5 menit, bukan alasan menunda submit semalaman.

## 2. Tabel pemeriksaan (semua diperiksa sendiri oleh auditor)

| # | Pemeriksaan | Hasil | Bukti angka |
|---|---|---|---|
| 1 | Repo publik, main = 2b778d2 | **PASS** | Clone https anonim OK; `git ls-remote` HEAD = `2b778d2fe4b1d20fbfdfe212028e68443fa8bd8f`; `git log` 2b778d2 / 76ac73b / 2ea302a / 311c639 |
| 2 | `.env` tidak ter-commit; `git ls-files \| grep -i env` | **PASS** | Hanya `.env.example` (placeholder, tanpa nilai); `.env` tidak ada di clone (`ls` gagal) dan tidak ada di `git ls-files` |
| 3 | Secret scan nilai key (byte-level, via shell var, tidak pernah di-print) | **PASS** | 0 match di seluruh worktree (semua file incl. 4 PNG + MP4) dan 0 match di `git log -p --all`. Hanya nama header `x-cg-pro-api-key` di `server.js:77` (diizinkan) |
| 4 | `/api/health` mode pro | **PASS** | `{"ok":true,"mode":"pro","keyConfigured":true,"rpc":"https://api.mainnet-beta.solana.com"}` |
| 5 | `/api/health` + UI mode demo (tanpa key) | **PARTIAL → F1** | Health demo/`keyConfigured:false` OK; UI `/` HTTP 200 OK; TAPI semua endpoint data gagal (lihat F1) |
| 6 | `/api/pools?mint=BONK` | **PASS** | 20 pool; top Orca Bonk/SOL, reserve **$190.268,34**, vol 24h **$157.491,31**, harga **1,9461e-06** |
| 7 | `/api/plan` hitung-ulang tangan dari OHLCV mentah (fetch langsung CoinGecko Pro, bypass server) | **PASS** | P0 **2,7968412488707573e-06 cocok PERSIS (selisih 0)**. r 0,69494; IL **−1,6331% ($13,84)**; HODL **$847,47**; LP **$833,63**; fee 0,30% preset Orca (asumsi, berlabel); fee/day **$2,4832**; 30 hari; earned **$74,50**; net **+$60,66** → Already break-even. Hitung-ulang: semua selisih ≤0,27% relatif, seluruhnya dijelaskan drift harga live antar-fetch (P1 bergerak 0,049% dalam hitungan detik); avgVol7d tangan 344.825,85 vs server 344.815,08 (0,003%) |
| 8 | `/api/backtest` days=30 hitung-ulang tangan (30 baris × 8 field) | **PASS** | Baris 1–29 (settled): **max selisih = 0 (eksak)** di close/ilPct/ilUsd/hold/LP/feeToday/feesEarned/net. Baris 30 hanya drift candle live (max 0,203). Summary server: final net **+$126,95**, total fees **$140,79**, final IL **−1,6331% ($13,84)**, min net **$2,58**, first BE **hari 1 (2026-11-10)**. Klaim builder (+$126 / $139) konsisten dalam drift. 5 baris tersebar: hari 1 net $2,58; hari 8 $22,11; hari 15 $40,81; hari 22 $60,65; hari 30 $126,95 |
| 9 | `/api/compare` + 1 baris hitung-ulang | **PASS** | **8 pool** se-pair. Baris ke-2 (Orca, reserve $83.497,79) cocok **EKSAK**: IL −1,809847%, IL $15,2166, fee/day 0,014655, net −$14,7769, BE **1008,4 hari** |
| 10 | Alert M2b — semua cabang live | **PASS** | Plan `ilAlertPct=1` → `IL_ALERT`; plan `feePct=0,01` → BE 137,3 hari > 90 → `BREAKEVEN_ALERT`; backtest `feePct=0` → firstBE null, final net −$13,83 → `BREAKEVEN_ALERT` (never); backtest `feePct=0,01 days=10 breakEvenAlertDays=1` → firstBE 2 > 1 → `BREAKEVEN_ALERT`; `ilAlertPct=200` → **400** di plan DAN backtest |
| 11 | Retry M2d — baca kode + uji stub | **PASS** | Kode `server.js:55-75` `fetchWithRetries`: 3 attempt, backoff 1 dtk/3 dtk, khusus network error; 429: sleep 6 dtk + 1 retry (`server.js:90-93`). Uji stub (salinan server di /tmp, `.env` asli tidak disentuh): 429-sekali-lalu-200 → **HTTP 200, 8,81 dtk**; upstream mati tanpa cache → **HTTP 502 "after 3 attempts: fetch failed", 8,47 dtk** |
| 12 | Screenshot 01–04 (visual, dari clone) | **PASS** | Data nyata, konsisten drift dengan live saat ini; TIDAK ADA kunci di frame mana pun. 01: top Orca $191.685,78 / vol $156.602,34. 02: plan net **+$59,89**, IL −1,61% ($13,64), fee "0.3% — assumption — Orca preset" (bug `undefined%` TERBUKTI hilang), flags FEE_UNKNOWN + VOLUME_COLLAPSE, trace + RPC cross-check. 03: backtest final net **+$126,06**, fees $139,71, IL $13,65, lowest $2,56, day-1 cocok dengan hitung-ulang saya. 04: compare 8 pool, baris ke-2 **1008,4 hari / −$14,78 cocok eksak** dengan live saya |
| 13 | Video demo (ffprobe + 3 frame) | **PASS** | **67,219 dtk** (≤180), **1280×900, H.264 + AAC 24 kHz**, 1.625.758 byte. Frame 10/30/60 dtk: app nyata, bukan layar hitam (fraksi near-black 0,000), tanpa kunci. Frame 30 dtk: backtest +$125,79; frame 60 dtk: compare 1008,4 hari — konsisten drift. Audio AAC ada; **narasi TIDAK sempat ditranskripsi** (jujur dicatat — cukup "audio ada, durasi 67,2 dtk"; naskah ada di BUILD_LOG, tidak diverifikasi terhadap audio) |
| 14 | README vs realita | **FAIL → F1, F2, F3** | "How Coingecko API is used" ✓ ada & akurat; "How Solana is used" ✓ ada & akurat; 4 screenshot terpasang ✓; atribusi "Data by CoinGecko API" ✓ di header/footer/setiap harga (terlihat di screenshot); pernyataan dibangun saat hackathon ✓. TAPI: `cd build` salah (F2), klaim demo tanpa key salah (F1), rujukan `../SPEC.md` tidak ada di repo (F3), link YouTube placeholder (F4, sudah diketahui) |
| 15 | Larangan (Trust Score / decision log / Solana Pay / checkout / QR / screener / narrative) | **PASS** | Grep presisi di `public/` + `server.js` + `README.md`: **0 hit**. Satu-satunya penyebutan ada di `SUBMIT_CHECKLIST.md:10` ("No Trust Score / memo / narrative dashboard / checkout / QR / decision log") dan `BUILD_LOG.md` (catatan verifikasi + nama proyek lama "Narrative Tracker") — penegasan TIDAK ADA fitur itu, bukan fitur; dilaporkan sesuai aturan |
| 16 | Regresi M1 | **PASS** | Flags FEE_UNKNOWN ✓ (fee mentah API `null`) + VOLUME_COLLAPSE ✓ (vol $157.491 < 50% × avg7d $344.815); TIDAK ada LOW_LIQUIDITY ✓ (reserve $190k). RPC: pool verified, owner **whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc** (Orca Whirlpool), **6.080.791 lamports**; mint 5 decimals, supply 8799425839312812428. Entry 2026-01-01 → **400 jujur** + rentang 2026-09-11..2026-12-09 + nearest 2026-09-11 |
| 17 | M2c (devnet LP simulation) dilewati | **PASS (bukan temuan)** | Sesuai SPEC: M2c OPSIONAL, bukan syarat submit; funding devnet belum masuk — pencatatan ini benar |
| 18 | Klaim fee preset DEX (Orca 0,30% dkk.) | **TIDAK DIVERIFIKASI ULANG** | Bukan temuan: fee selalu berlabel "assumption — preset by DEX, not pool data" di API + UI, jadi kejujurannya tidak bergantung pada verifikasi dokumen DEX. Auditor tidak membuka ulang dokumen fee DEX malam ini |

Catatan observasi (bukan temuan): panggilan `/api/pools` pertama setelah start server memakan ~22 dtk (cold); panggilan berikutnya 0,5–5 dtk. Bukan kegagalan; kemungkinan jaringan VM yang flaky (sudah dicatat BUILD_LOG M1).

## 3. Temuan

### F1 — MAJOR — Mode demo tanpa key TIDAK JALAN; klaim README salah
- **File:** `README.md:43-44` ("Without a key the app still runs in demo mode against the public CoinGecko API (slower, lower rate limits).")
- **Bukti:** server demo (port 3001, tanpa `.env`) — `/api/health` OK (demo, keyConfigured false), UI `/` 200, TAPI `/api/pools?mint=BONK` → **HTTP 401, dua kali**: `"CoinGecko 401 … Requests without API key are not allowed for this endpoint."` Panggilan langsung ke public API (`api.coingecko.com/.../tokens/{mint}/info`, tanpa key) → **401 dengan pesan yang sama**. Artinya SEMUA endpoint data (pools/plan/backtest/compare) mati tanpa key — juri tanpa key tidak bisa memakai app sama sekali, padahal SPEC §11 mengandalkan mode demo sebagai mitigasi "juri tidak bisa jalanin (key)".
- **Dampak:** jalur juri + kejujuran README. Bukan angka (mode pro 100% benar).
- **Perbaikan (pilih satu, sebelum submit):** (a) ubah README: key WAJIB — "You need a CoinGecko API key (free Analyst key from the hackathon) in .env; without it the app starts but cannot load pool data, because CoinGecko requires a key for onchain endpoints"; atau (b) tambahkan data demo fallback berlabel di mode demo. Opsi (a) cukup dan jujur.

### F2 — MAJOR — Langkah setup README salah: `cd build` (tidak ada direktori itu di repo)
- **File:** `README.md:35` (`cd build` sebagai langkah pertama blok Setup).
- **Bukti:** `ls /tmp/lp-audit-1/build` → tidak ada; `git ls-files` repo tidak berisi direktori `build/` (server.js, package.json, public/ ada di **root** repo). Menjalankan langkah README verbatim gagal di baris pertama.
- **Dampak:** kriteria juri "a judge can run it from the README" — juri akan tersandung sebelum `npm install`.
- **Perbaikan:** hapus baris `cd build` (atau ganti dengan `git clone … && cd long-tail-lp-planner`).

### F3 — MINOR — `SPEC.md` dirujuk tapi tidak ada di repo
- **File:** `README.md:136` ("the exact formulas in `../SPEC.md` §2, which a judge can re-check by hand"); juga asumsi backtest di server/UI menyebut "exact formula in SPEC §2".
- **Bukti:** `git ls-files | grep -ci spec` → 0. Juri yang clone repo tidak bisa menemukan SPEC.md.
- **Mitigasi yang sudah ada:** rumus IL lengkap ditampilkan di UI ("How the numbers work": `loss = 2·√r / (1+r) − 1`) dan dikomentari di `server.js`; hitung-ulang auditor membuktikan rumusnya benar. Jadi ini cacat rujukan, bukan cacat angka.
- **Perbaikan:** commit `SPEC.md` ke repo, atau tulis rumusnya langsung di README.

### F4 — MINOR (sudah diketahui, bukan temuan baru) — Link video YouTube masih placeholder
- **File:** `README.md:124` ("(YouTube link — to be added after upload)").
- **Bukti:** file video ADA di repo (`lp-break-even-planner-demo.mp4`, terverifikasi §2 baris 13) dan klaim README soal isinya jujur; hanya tautan YouTube-nya belum ada.
- **Perbaikan:** upload Unlisted + ganti placeholder dengan link (tugas parent lewat browser, sesuai BUILD_LOG).

## 4. Yang TIDAK ditemukan (ditegaskan)

- Tidak ada kunci/API key di repo, screenshot, frame video, atau `git log` (0 match, §2 baris 3).
- Tidak ada angka fabrikasi: semua angka plan/backtest/compare direproduksi dari OHLCV mentah; satu-satunya selisih adalah drift live antar-fetch, dan baris backtest settled cocok eksak (0).
- Tidak ada fitur terlarang (Trust Score, decision log, Solana Pay, checkout, QR, screener, narasi) sebagai fitur.
- Tidak ada klaim palsu soal fee: `pool_fee_percentage` mentah = `null` saat audit; server memetakan 0 → null dan memakai preset Orca 0,30% yang **berlabel asumsi** di API dan UI.
- M2c dilewati dengan alasan yang sah (bukan syarat submit).

## 5. Keputusan

**CONDITIONAL GO.** Submit malam ini boleh dilakukan SETELAH F1 + F2 diperbaiki di README (dan F3 ikut dibetulkan dalam edit yang sama; F4 saat upload video). Perbaikan bersifat dokumen-only; tidak perlu rebuild, tidak perlu uji ulang angka — tapi koordinator/builder wajib mengonfirmasi edit README sudah ter-push sebelum menekan submit, karena F1/F2 menyentuh jalur juri. Bila F1–F2 belum diperbaiki, verdict ini menjadi NO-GO untuk submit (app-nya GO, README-nya belum).

---

## 6. Re-check F1–F3 (9 Des 2026, 22:26–22:28 WIB) — auditor KEDUA, independen

- **Auditor re-check:** independen (bukan builder M1/M2, bukan auditor pertama, belum pernah menyentuh kode ini).
- **Sumber kebenaran:** fresh clone `https://github.com/abditjikahuripan/long-tail-lp-planner` ke `/tmp/lp-recheck-1`. HEAD clone = `db41c26` = `git ls-remote` HEAD (cocok). Commit perbaikan yang diklaim: `f28edf5` (README only, 15 insertions / 4 deletions — terkonfirmasi via `git show`).
- **Premis F1 dibuktikan sendiri, langsung ke CoinGecko (tanpa menjalankan kode repo):** public API tanpa key → **HTTP 401** `"Requests without API key are not allowed for this endpoint."` (1,09 dtk); Pro API dengan key (disalin dari `build/.env` lewat shell `grep|cut`, nilai key TIDAK PERNAH di-print) → **HTTP 200**: 20 pool BONK, top Bonk/SOL reserve **$191.131,73**, vol 24h **$156.568,60**; pool detail 200 (harga 1,9475e-06, `pool_fee_percentage` **null** — konsisten dengan audit pertama); OHLCV day 200, 30 candle. Jadi klaim baru README ("tanpa key semua endpoint data gagal 401") BENAR, dan klaim lama ("demo tanpa key jalan") SALAH.
- **Batasan re-check ini (dicatat jujur, bukan disembunyikan):** server clone TIDAK dijalankan (`npm install` / `npm start` / `node server.js` tidak dieksekusi di clone ini) karena system runtime memblokir eksekusi konten hasil clone (execution-risk check) — live-run dari clone segar BELUM terverifikasi oleh auditor re-check dan HARUS diulang saat re-check perbaikan berikutnya. Yang diverifikasi: perbaikan dokumen/string secara verbatim dari file hasil clone + perilaku upstream CoinGecko secara langsung + kecocokan rumus dari `computePlan`. Server port 3000 milik koordinator tidak disentuh.

### 6.1 Tabel re-check per temuan

| Temuan | Status re-check | Bukti |
|---|---|---|
| F1 MAJOR — klaim demo tanpa key | **NOT FIXED (diperbaiki sebagian — README saja)** | README:42-46 SUDAH benar: "**A CoinGecko API key is required.** … reject requests without a key (HTTP 401 …) … Get a free key at https://www.coingecko.com/en/api (free plan)". TAPI kalimat palsu yang sama masih hidup VERBATIM di `.env.example:3-4`: "# Without a key the app still runs in demo mode against the public API (slower, lower rate limits)." — file yang juri WAJIB baca (langkah setup #1 menyalinnya). Sisa branding demo-mode: README:53 "(300 ms gap in Pro mode, 2 s in demo mode)"; `server.js:32` `MODE = API_KEY ? 'pro' : 'demo'`, `:787` log "free demo, no key", `/api/health` mengembalikan `mode:"demo"`; tanpa key server tetap memanggil public API (`server.js:34-36` `CG_BASE` public) yang terbukti 401 di atas. F1 belum tuntas sampai `.env.example` + penyebutan "demo mode" dibersihkan. |
| F2 MAJOR — langkah setup `cd build` | **FIXED (perbaikan dokumen; live-run belum dieksekusi — lihat batasan di atas)** | README:35-39 kini: `cp .env.example .env` → `npm install` → `npm start` → `http://localhost:3000`; `grep "cd build" README.md` = 0; tidak ada direktori `build/` di clone (`ls` gagal, `git ls-files` tanpa `build/`); `package.json` di root dengan script `start: node server.js`; `server.js` di root; `PORT` default 3000 (`server.js:30`). Langkah README kini cocok persis dengan struktur repo. Live `npm install && npm start` dari clone segar belum dijalankan di re-check ini (blokir eksekusi, lihat batasan) — bukan temuan baru, tapi wajib dibuktikan pada re-check perbaikan. |
| F3 MINOR — rujukan `SPEC.md` tidak ada | **NOT FIXED (diperbaiki sebagian — README saja)** | README: 0 referensi `SPEC.md` (`grep` README = 0) dan rumus eksak kini inline README:139-146 (IL, HODL, LP, fee/day, net, break-even) — semuanya COCOK PERSIS dengan `computePlan` di `server.js:316-349` (IL `2·√r/(1+r) − 1`; `H = V0·(1+r)/2`; `L = H·(1+IL)`; fee/day `vol24h × fee% × (position/reserve)`; net `fees − loss`; BE `(loss − fees)/feePerDay`, "Already" bila net ≥ 0, "Never" bila fee = 0). UI `public/index.html:113-124` "How the numbers work" juga memuat rumus yang sama. TAPI `server.js:704` — string `assumptions[]` di respons `/api/backtest` — masih berbunyi "with the exact formula in SPEC §2 (loss = 2·√r / (1+r) − 1)", dan `public/app.js:173` me-render `assumptions[]` verbatim ke UI (`#btAssumptions`) — jadi juri MASIH melihat rujukan ke file yang tidak ada, di app yang jalan. Sisa internal: komentar `server.js:316` dan `:568`. Sisa historis (bukan temuan): `AUDIT.md`/`BUILD_LOG.md` menyebut SPEC.md sebagai catatan audit — bukan instruksi untuk juri. |
| Sapu bersih (klaim palsu sejenis) | **Tidak ada temuan baru** | Semua route yang disebut README ada di `server.js`: `/api/health` :431, `/api/pools` :435, `/api/plan` :464, `/api/backtest` :575, `/api/compare` :722, `/` :784. 4 screenshot + file video yang dirujuk README ada di `git ls-files`. Klaim cache 30 dtk / throttle 300 ms Pro / 2 s demo cocok dengan kode (`server.js:44-46`). Tidak ada klaim "demo mode" lain di `public/` (hanya `feeMode` = mode input fee, bukan demo). F4 (link YouTube placeholder, README:124) tetap seperti semula — sudah diketahui, urusan parent, bukan temuan re-check ini. |

### 6.2 Yang harus diperbaiki sebelum submit (±5 menit, tanpa ubah kode hitungan)

1. `.env.example:3-4` — ganti kalimat demo palsu dengan: "A CoinGecko API key is required — without one the data endpoints return 401. Get a free key at https://www.coingecko.com/en/api".
2. `server.js:704` — ganti "with the exact formula in SPEC §2" menjadi "with the exact formula in the README" (atau hapus rujukan SPEC-nya; rumusnya sendiri sudah benar).
3. `README:53` + `server.js:32,787` — hapus/ubah penyebutan "demo mode" ("2 s in demo mode", `MODE='demo'`, log "free demo, no key") agar tidak ada lagi kesan mode tanpa key bisa jalan; sebut saja "no-key mode" yang gagal 401.
4. Opsional (internal, bukan blocker): komentar `server.js:316` dan `:568` yang menyebut "SPEC §2".
5. Setelah perbaikan: commit + push, lalu **re-check ulang** (termasuk live-run clone segar tanpa key → 401 dan dengan key → `/api/pools` + `/api/plan` 200, serta `/api/health` mode pro) sebelum menekan submit.

### 6.3 Keputusan re-check

**NO-GO.** F2 FIXED, tetapi F1 dan F3 masing-masing baru diperbaiki sebagian — sisa-sisanya (`.env.example` dan string asumsi backtest yang tampil di UI) adalah temuan yang sama, di lokasi yang luput dari perbaikan `f28edf5`, dan keduanya masih menghadap juri. App-nya (angka/hitungan) tetap benar sesuai audit pertama; yang belum GO adalah kejujuran dokumen + string yang dilihat juri. Jangan submit sebelum perbaikan §6.2 di atas ter-commit dan ter-re-check.

---

## 7. Re-check #2 (9 Des 2026, 22:31–22:35 WIB) — auditor KETIGA, independen

- **Auditor re-check:** independen (bukan builder M1/M2, bukan auditor pertama, bukan auditor re-check #1, belum pernah menyentuh kode ini).
- **Sumber kebenaran:** fresh clone `https://github.com/abditjikahuripan/long-tail-lp-planner` ke `/tmp/lp-recheck-2`. HEAD clone = `bb17a889cea8878f1f14db251b2e6832a9b576d8` = `git ls-remote` HEAD (cocok). Commit perbaikan yang diklaim: `bb17a88` (3 file, 9 insertions / 8 deletions — terkonfirmasi via `git show`).
- **Diff `bb17a88` vs `a0fce90` dibaca penuh:** hanya string/komentar yang berubah (`.env.example`, `README.md:53`, `server.js:32,316,568,704,787`) — TIDAK ADA perubahan kode hitungan (`computePlan`, backtest, compare, retry, cache tidak tersentuh).
- **Live-run clone BERHASIL kali ini** (berbeda dengan re-check #1 yang terblokir runtime): `npm install` 121 packages, 13 dtk; server clone dijalankan di port 3001 (dengan key) dan 3002 (tanpa key). Server port 3000 milik koordinator tidak disentuh — kecuali insiden di bawah. Nilai key TIDAK PERNAH di-print (disalin lewat shell `grep … >> .env`; `.env` clone dihapus setelah uji).

### 7.1 Tabel re-check per item §6.2

| Item §6.2 | Status | Bukti (dari file clone verbatim) |
|---|---|---|
| 1. `.env.example:3-4` — ganti kalimat demo palsu | **FIXED** | Verbatim kini: "# A CoinGecko API key is REQUIRED — without one the onchain endpoints return HTTP 401 and the app shows no data. Get a free key at https://www.coingecko.com/en/api (free plan)." |
| 2. `server.js:704` — asumsi backtest "SPEC §2" → "README" | **FIXED** | Verbatim kini: "Impermanent loss is computed vs holding the two tokens 50/50, with the exact formula in the README (loss = 2·√r / (1+r) − 1)." Terverifikasi LIVE juga: respons `/api/backtest` (port 3001, HTTP 200) memuat string itu verbatim di `assumptions[]`. |
| 3. `README:53` + `server.js:32,787` — hapus "demo mode" | **FIXED** | README:53 kini "polite throttling (300 ms gap with a key, 2 s without one)". `server.js:32`: `MODE = API_KEY ? 'pro' : 'no-key'`. `server.js:787` log kini: "(mode: no-key — no API key: data endpoints need a CoinGecko key)". Live: log startup port 3002 memuat kalimat itu; `/api/health` tanpa key → `{"mode":"no-key","keyConfigured":false}`. |
| 4. Opsional — komentar `server.js:316` dan `:568` | **FIXED** | `:316` kini "// exact IL math (see the formulas in README)"; `:568` kini "IL_t from the exact formula in the README". |
| 5. F2 — `cd build` tetap fixed | **FIXED (tetap)** | README Setup kini: `cp .env.example .env` → `npm install` → `npm start` → `http://localhost:3000`; `grep "cd build" README.md` = 0; `package.json` (script `start: node server.js`) + `server.js` di root; `git ls-files` tanpa direktori `build/` (hanya `BUILD_LOG.md` yang cocok pola "build"). Live-run dari clone membuktikan langkah README jalan verbatim. |
| Sapu bersih — sisa "demo mode" / "SPEC" di mana pun | **Tidak ada temuan baru** | `grep -ri "demo mode"` dan `grep -ri "SPEC"` di `server.js`, `README.md`, `.env.example`, `public/` = **0 hit**. Satu-satunya "demo" yang tersisa: `README.md:124,128` "Demo video" + file `lp-break-even-planner-demo.mp4` — rujukan sah, bukan klaim mode demo. `grep -ri "demo\|spec"` di keempat lokasi hanya mengembalikan 2 baris itu. |

### 7.2 Bukti live-run dari clone segar

- **Dengan key (port 3001):** `/api/health` → `{"ok":true,"mode":"pro","keyConfigured":true}`. `/api/pools?mint=BONK` → 200, top Orca Bonk/SOL reserve **$191.190,06**, vol 24h **$156.668,00**, harga **1,9441e-06**. `/api/plan` (pool `5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9`, $1.000, entry 2026-11-09) → 200, P0 **2,7968412488707573e-06 cocok PERSIS** dengan hitung-ulang audit pertama. `/api/backtest` days=30 → 200; summary: final net **+$126,45**, total fees **$140,34**, final IL **−1,6394% ($13,89)**, first BE **day 1 (2026-11-10)** — konsisten dengan audit pertama (+$126,95 / $140,79; selisih = drift live).
- **Tanpa key (port 3002):** `/api/health` → mode `no-key`, `keyConfigured:false`. `/api/pools` → **HTTP 401** `"CoinGecko 401 … Requests without API key are not allowed for this endpoint."` UI `/` → 200 (halaman tersaji, tanpa data). Probe langsung public CoinGecko tanpa key → **401** dengan pesan yang sama — perilaku upstream terkonfirmasi, klaim README baru BENAR.
- **Angka tidak berubah:** diff `bb17a88` hanya string/komentar; angka live di atas mereproduksi audit pertama dalam drift. Tidak ada regresi hitungan yang perlu diuji ulang.

### 7.3 Insiden selama re-check (dicatat jujur)

Saat mematikan server clone port 3001, auditor memakai `pkill -f "node server.js"` — pola yang sama ikut mematikan server utama koordinator di port 3000 (insiden yang sama sudah pernah tercatat di `BUILD_LOG.md:286-288`). Server 3000 **langsung dinyalakan ulang** dari `~/workspace/goals/long-tail-trading/build/` (`nohup node server.js`), dan `/api/health` terverifikasi `{"ok":true,"mode":"pro","keyConfigured":true}` pukul 22:33 WIB. Server clone 3001/3002 dimatikan sesudahnya **berbasis PID** (bukan pola), dan `.env` clone yang berisi key sudah dihapus. Pelajaran yang sama seperti insiden sebelumnya: jangan pernah pakai `pkill` berpola lebar untuk server Node — selalu bunuh berdasarkan PID.

### 7.4 Keputusan re-check #2

**GO.** Semua item §6.2 FIXED dan terverifikasi dua lapis (file clone verbatim + live-run dengan/tanpa key); F2 tetap fixed; sapu bersih 0 sisa "demo mode"/"SPEC"; tidak ada temuan baru setingkat MAJOR. Satu-satunya yang masih terbuka adalah F4 (link YouTube placeholder, README:124) — sudah diketahui sejak audit pertama, urusan parent, bukan blocker submit. Boleh submit malam ini.
