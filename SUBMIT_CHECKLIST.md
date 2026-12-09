# Submit Checklist — LP Break-Even Planner (Trading track)

## M1 (this milestone)
- [x] Repo public, new name (`long-tail-lp-planner`), not a fork
- [x] Server runs from README (`npm install && npm start`), `/api/health` mode pro
- [x] Live test: BONK pools, plan, hand re-check vs raw OHLCV (see BUILD_LOG.md)
- [x] Risk flags: FEE_UNKNOWN shown, no LOW_LIQUIDITY on the Bonk/SOL pool
- [x] RPC cross-check shows the pool owner program
- [x] No key in repo (`git ls-files | grep -i env` shows only `.env.example`)
- [x] No Trust Score / memo / narrative dashboard / checkout / QR / "decision log"
## M2 (this milestone)
- [x] Backtest endpoint `/api/backtest` (7–90 days, daily rows + summary + labelled assumptions) + UI chart/table — hand re-check vs raw OHLCV: exact match (see BUILD_LOG.md)
- [x] User-set alert thresholds (`ilAlertPct`, `breakEvenAlertDays`) on `/api/plan` + `/api/backtest` + red banner in UI — all alert branches fired live
- [x] Network-error retry in `cgFetch` (2 extra attempts, 1 s / 3 s backoff) + stale fallback — unit-tested against a stub upstream (see BUILD_LOG.md)
- [x] Screenshots (4, live data, in README)
- [x] Demo video file ≤ 3 min (`lp-break-even-planner-demo.mp4`, 67 s, 1280×900, real screen recording + English narration) — YouTube Unlisted upload + README link replacement still to be done by parent (no browser in this session)
- [ ] Independent audit: GO (M2)
- [ ] Submit before 16 Dec 2026 07:00 WIB (target internal 13 Dec) — VERIFY deadline + submission count live in the browser before submitting
- [ ] Save "Submission created successfully" confirmation
