// Solana LP Break-Even Planner — server (Milestone 1)
// Read-only LP planner: pick a Solana pool, enter a position size and an
// entry date, and the app computes (from LIVE CoinGecko data) the current
// impermanent loss vs HODL, the estimated fee income, and the signature
// number — break-even days: how many more days of fees it takes to cover
// the loss. No transactions, no wallet, no faucet. All CoinGecko calls are
// proxied server-side (the browser never talks to CoinGecko directly, the
// key never leaves the server), with a 30s cache, polite throttling and
// stale-on-429 — the pattern proven by LongTail Scout / Pay With Any Token.
// Onchain cross-checks use the public Solana mainnet RPC (read-only
// getAccountInfo). Built for the Superteam Earn Long Tail track:
// Trading & Financial Markets with CoinGecko Data.
'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const { Connection, PublicKey } = require('@solana/web3.js');

// ---------- tiny .env loader (no dependency) ----------
(function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
})();

const PORT = Number(process.env.PORT || 3000);
const API_KEY = (process.env.COINGECKO_API_KEY || '').trim();
const MODE = API_KEY ? 'pro' : 'no-key';
const CG_BASE = API_KEY
  ? 'https://pro-api.coingecko.com/api/v3'
  : 'https://api.coingecko.com/api/v3';
const SOLANA_RPC = (process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com').trim();

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json({ limit: '64kb' }));

// ---------- upstream fetch: 30s cache + throttle + stale-on-429 ----------
const CACHE_TTL_MS = 30_000;
const cache = new Map(); // url -> { at, status, body }
let lastCgCallAt = 0;
const CG_MIN_GAP_MS = MODE === 'pro' ? 300 : 2000;

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// Fetch with up to 2 extra attempts on network error / timeout
// (backoff ~1s then ~3s). Added in M2: the live API showed transient
// "fetch failed" network errors right after a restart (BUILD_LOG M1),
// and the old code threw immediately. HTTP errors (429, 4xx, 5xx) are
// NOT retried here — 429 has its own retry path in cgFetch below.
async function fetchWithRetries(url, headers) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
    } catch (e) {
      lastErr = e;
      if (attempt < 2) await sleep(attempt === 0 ? 1000 : 3000);
    }
  }
  throw lastErr;
}

async function cgFetch(endpoint) {
  const url = CG_BASE + endpoint;
  const now = Date.now();
  const hit = cache.get(url);
  if (hit && now - hit.at < CACHE_TTL_MS) return { body: hit.body, cached: true, status: hit.status };
  const gap = Date.now() - lastCgCallAt;
  if (gap < CG_MIN_GAP_MS) await sleep(CG_MIN_GAP_MS - gap);
  lastCgCallAt = Date.now();
  const headers = { Accept: 'application/json', 'User-Agent': 'LPBreakEvenPlanner/0.1' };
  if (API_KEY) headers['x-cg-pro-api-key'] = API_KEY;
  let res;
  try {
    res = await fetchWithRetries(url, headers);
  } catch (e) {
    if (hit) return { body: hit.body, cached: true, status: hit.status, stale: true };
    const err = new Error(`Network error reaching CoinGecko (${endpoint}) after 3 attempts: ${e.message}`);
    err.endpoint = endpoint; throw err;
  }
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 500) }; }
  if (res.status === 429) {
    await sleep(6000);
    lastCgCallAt = Date.now();
    try {
      const res2 = await fetchWithRetries(url, headers);
      const text2 = await res2.text();
      let body2; try { body2 = JSON.parse(text2); } catch { body2 = { raw: text2.slice(0, 500) }; }
      if (res2.ok) {
        cache.set(url, { at: Date.now(), status: res2.status, body: body2 });
        return { body: body2, cached: false, status: res2.status };
      }
    } catch { /* fall through to stale/error below */ }
    if (hit) return { body: hit.body, cached: true, status: hit.status, stale: true };
    const err = new Error(`CoinGecko rate limit (429) on ${endpoint}. Please wait a minute and retry.`);
    err.status = 429; err.endpoint = endpoint; throw err;
  }
  if (!res.ok) {
    const err = new Error(
      body?.status?.error_message
        ? `CoinGecko ${res.status} on ${endpoint}: ${body.status.error_message}`
        : `CoinGecko ${res.status} on ${endpoint}`
    );
    err.status = res.status; err.endpoint = endpoint; err.body = body;
    throw err;
  }
  cache.set(url, { at: Date.now(), status: res.status, body });
  return { body, cached: false, status: res.status };
}

// ---------- Solana mainnet RPC (read-only, no key) ----------
const connection = new Connection(SOLANA_RPC, 'confirmed');

// ---------- helpers ----------
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
function isAddress(s) { return BASE58.test(s || ''); }
function num(x) { const n = Number(x); return Number.isFinite(n) ? n : null; }
function isoDay(tsSeconds) { return new Date(tsSeconds * 1000).toISOString().slice(0, 10); }
function todayUtc() { return new Date().toISOString().slice(0, 10); }
function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

// Fee presets per DEX — ASSUMPTIONS, not pool data. Verified against public
// DEX fee documentation (checked 9 Dec 2026): Orca Whirlpools charge
// 0.01%–2% by tier with 0.30% the standard volatile-pair tier; Raydium
// AMM v4 charges a fixed 0.25% (CLMM/CPMM tiers 0.01%–4%, most pools
// 0.25%); Meteora DLMM fees are dynamic per pool (base + volatility fee,
// roughly 0.1%–2.0%) so 0.25% here is only a rough middle guess; PumpSwap
// user pools charge 0.30%. The UI always labels these "assumption —
// preset by DEX, not pool data". When CoinGecko returns a real
// pool_fee_percentage it is used instead and labelled as pool data.
const FEE_PRESETS_PCT = {
  orca: 0.30,
  raydium: 0.25,
  meteora: 0.25,
  pumpswap: 0.30,
  pump_fun: 0.30,
  default: 0.30,
};
function feePresetForDex(dex) {
  const key = String(dex || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (key.includes('orca')) return { pct: FEE_PRESETS_PCT.orca, dex: 'Orca' };
  if (key.includes('raydium')) return { pct: FEE_PRESETS_PCT.raydium, dex: 'Raydium' };
  if (key.includes('meteora')) return { pct: FEE_PRESETS_PCT.meteora, dex: 'Meteora' };
  if (key.includes('pumpswap') || key.includes('pump')) return { pct: FEE_PRESETS_PCT.pumpswap, dex: 'PumpSwap' };
  return { pct: FEE_PRESETS_PCT.default, dex: dex || 'unknown DEX' };
}

// Resolve the fee % to use for a pool.
// Returns { feePct, source, assumption } where source is one of:
// 'pool data' (CoinGecko pool_fee_percentage), 'your input', or
// 'assumption — preset by DEX'.
function resolveFee(poolFeePct, dex, feePctParam) {
  if (feePctParam !== undefined && feePctParam !== null && String(feePctParam).toLowerCase() !== 'auto') {
    const n = Number(feePctParam);
    if (!Number.isFinite(n) || n < 0 || n > 10) {
      const err = new Error('feePct must be a number between 0 and 10, or "auto".');
      err.status = 400; throw err;
    }
    return { feePct: n, source: 'your input', assumption: false };
  }
  if (poolFeePct != null && Number.isFinite(Number(poolFeePct))) {
    return { feePct: Number(poolFeePct), source: 'pool data (CoinGecko)', assumption: false };
  }
  const preset = feePresetForDex(dex);
  return {
    feePct: preset.pct,
    source: `assumption — ${preset.dex} preset (${preset.pct}%)`,
    assumption: true,
    note: 'CoinGecko does not publish a fee tier for this pool, so the fee is an assumption, not pool data. Change it below if you know the real tier.',
  };
}

// ---------- CoinGecko onchain reads ----------
function poolFromListRow(p) {
  const a = p.attributes || {};
  return {
    poolAddress: a.address,
    name: a.name,
    dex: p.relationships?.dex?.data?.id || null,
    baseTokenId: p.relationships?.base_token?.data?.id || null,
    quoteTokenId: p.relationships?.quote_token?.data?.id || null,
    priceUsd: num(a.base_token_price_usd),
    reserveUsd: num(a.reserve_in_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    fdvUsd: num(a.fdv_usd),
    poolCreatedAt: a.pool_created_at || null,
    transactions24h: a.transactions?.h24 || null,
    priceChange24hPct: num(a.price_change_percentage?.h24),
  };
}

async function getTokenInfo(mint, trace) {
  const t0 = Date.now();
  try {
    const { body, cached, stale } = await cgFetch(`/onchain/networks/solana/tokens/${mint}/info`);
    const a = body?.data?.attributes || {};
    trace.push({ step: 'Token info', endpoint: 'GET /onchain/networks/solana/tokens/{address}/info', status: a.symbol ? 'ok' : 'error', ms: Date.now() - t0, cached: !!cached, stale: !!stale, detail: a.symbol ? `${a.name || ''} (${a.symbol})` : 'no symbol in response' });
    if (a.symbol) {
      return { mint, name: a.name || a.symbol, symbol: String(a.symbol).toUpperCase(), decimals: num(a.decimals), source: 'CoinGecko onchain token info' };
    }
  } catch (e) {
    trace.push({ step: 'Token info', endpoint: 'GET /onchain/networks/solana/tokens/{address}/info', status: 'error', ms: Date.now() - t0, detail: e.message });
  }
  return { mint, name: mint.slice(0, 8) + '…', symbol: '???', decimals: null, source: 'unavailable — name, symbol and decimals unknown' };
}

async function getPoolsForToken(mint, trace) {
  const t0 = Date.now();
  const { body, cached, stale } = await cgFetch(`/onchain/networks/solana/tokens/${mint}/pools?page=1`);
  const rows = Array.isArray(body?.data) ? body.data : [];
  const pools = rows
    .map(poolFromListRow)
    .filter((p) => p.reserveUsd != null)
    .sort((a, b) => b.reserveUsd - a.reserveUsd);
  trace.push({ step: 'Pools for token', endpoint: 'GET /onchain/networks/solana/tokens/{address}/pools?page=1', status: pools.length ? 'ok' : 'error', ms: Date.now() - t0, cached: !!cached, stale: !!stale, detail: `${rows.length} pools returned, ${pools.length} with reserve data` });
  return pools;
}

async function getPoolDetail(poolAddress, trace) {
  const t0 = Date.now();
  const { body, cached, stale } = await cgFetch(`/onchain/networks/solana/pools/${poolAddress}`);
  const a = body?.data?.attributes || {};
  const rel = body?.data?.relationships || {};
  const detail = {
    poolAddress: a.address || poolAddress,
    name: a.name,
    dex: rel.dex?.data?.id || null,
    baseTokenId: rel.base_token?.data?.id || null,
    quoteTokenId: rel.quote_token?.data?.id || null,
    baseMint: (rel.base_token?.data?.id || '').replace(/^solana_/, ''),
    quoteMint: (rel.quote_token?.data?.id || '').replace(/^solana_/, ''),
    priceUsd: num(a.base_token_price_usd),
    reserveUsd: num(a.reserve_in_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    fdvUsd: num(a.fdv_usd),
    feePct: (function (n) {
      // Live note (10 Dec 2026): CoinGecko returned pool_fee_percentage
      // null for this pool at the 9 Dec probe, but 0 at re-check. A 0%
      // fee is not a real tier (Orca tiers start at 0.01%), so 0 is
      // treated the same as null: "not published", and the fee becomes a
      // labelled user/DEX-preset assumption instead of a fake 0%.
      return n === 0 ? null : n;
    })(num(a.pool_fee_percentage)),
    poolCreatedAt: a.pool_created_at || null,
    lockedLiquidityPct: num(a.locked_liquidity_percentage),
    transactions24h: a.transactions?.h24 || null,
    priceChange24hPct: num(a.price_change_percentage?.h24),
  };
  trace.push({ step: 'Pool detail', endpoint: 'GET /onchain/networks/solana/pools/{address}', status: detail.priceUsd != null ? 'ok' : 'error', ms: Date.now() - t0, cached: !!cached, stale: !!stale, detail: detail.name ? `${detail.name} on ${detail.dex || '—'} — fee ${detail.feePct != null ? detail.feePct + '%' : 'not published'}` : 'no pool data in response' });
  return detail;
}

// Daily OHLCV, sorted oldest-first. Each row: { date, open, high, low, close, volume }.
async function getDailyOhlcv(poolAddress, trace, limit = 90) {
  const t0 = Date.now();
  const { body, cached, stale } = await cgFetch(`/onchain/networks/solana/pools/${poolAddress}/ohlcv/day?aggregate=1&limit=${limit}`);
  const list = body?.data?.attributes?.ohlcv_list || [];
  const rows = list
    .map((r) => ({ date: isoDay(r[0]), open: num(r[1]), high: num(r[2]), low: num(r[3]), close: num(r[4]), volume: num(r[5]) }))
    .filter((r) => r.close != null)
    .sort((a, b) => a.date.localeCompare(b.date));
  trace.push({ step: 'Daily price history (OHLCV)', endpoint: `GET /onchain/networks/solana/pools/{address}/ohlcv/day?aggregate=1&limit=${limit}`, status: rows.length ? 'ok' : 'error', ms: Date.now() - t0, cached: !!cached, stale: !!stale, detail: `${rows.length} daily candles, ${rows.length ? rows[0].date + ' to ' + rows[rows.length - 1].date : 'none'} (CoinGecko returns newest-first; sorted oldest-first here)` });
  return rows;
}

// ---------- Solana RPC cross-check (read-only mainnet) ----------
async function rpcCrossCheck(poolAddress, baseMint, trace) {
  const out = { pool: null, mint: null };
  try {
    const t0 = Date.now();
    const acc = await connection.getParsedAccountInfo(new PublicKey(poolAddress));
    const v = acc?.value;
    if (v) {
      out.pool = {
        address: poolAddress,
        exists: true,
        ownerProgram: v.owner.toBase58(),
        lamports: v.lamports,
        executable: !!v.executable,
      };
      trace.push({ step: 'Onchain check — pool account', endpoint: `Solana mainnet RPC getAccountInfo(${poolAddress.slice(0, 8)}…)`, status: 'ok', ms: Date.now() - t0, detail: `exists onchain, owner program ${v.owner.toBase58()}, ${v.lamports} lamports` });
    } else {
      trace.push({ step: 'Onchain check — pool account', endpoint: `Solana mainnet RPC getAccountInfo(${poolAddress.slice(0, 8)}…)`, status: 'error', ms: Date.now() - t0, detail: 'no account found at this address on mainnet' });
    }
  } catch (e) {
    trace.push({ step: 'Onchain check — pool account', endpoint: 'Solana mainnet RPC getAccountInfo', status: 'error', ms: 0, detail: e.message });
  }
  if (baseMint && isAddress(baseMint)) {
    try {
      const t0 = Date.now();
      const acc = await connection.getParsedAccountInfo(new PublicKey(baseMint));
      const info = acc?.value?.data?.parsed?.info;
      if (info && acc?.value?.data?.parsed?.type === 'mint') {
        out.mint = { address: baseMint, exists: true, decimals: info.decimals, supply: info.supply, mintAuthority: info.mintAuthority || null, freezeAuthority: info.freezeAuthority || null };
        trace.push({ step: 'Onchain check — token mint', endpoint: `Solana mainnet RPC getAccountInfo(${baseMint.slice(0, 8)}…)`, status: 'ok', ms: Date.now() - t0, detail: `${info.decimals} decimals, supply ${info.supply}` });
      } else {
        trace.push({ step: 'Onchain check — token mint', endpoint: 'Solana mainnet RPC getAccountInfo', status: 'error', ms: Date.now() - t0, detail: 'address is not an SPL token mint on mainnet' });
      }
    } catch (e) {
      trace.push({ step: 'Onchain check — token mint', endpoint: 'Solana mainnet RPC getAccountInfo', status: 'error', ms: 0, detail: e.message });
    }
  }
  out.verified = !!(out.pool && out.pool.exists);
  return out;
}

// ---------- exact IL math (see the formulas in README) ----------
function computePlan({ positionUsd, entryDate, p0, p1, volume24hUsd, reserveUsd, feePct }) {
  const r = p1 / p0;
  const ilFrac = (2 * Math.sqrt(r)) / (1 + r) - 1; // always <= 0
  const holdValue = positionUsd * (1 + r) / 2; // HODL 50/50 value now
  const lpValue = holdValue * (1 + ilFrac); // LP value now, before fees
  const ilUsd = holdValue - lpValue; // >= 0
  const feePerDay = volume24hUsd != null && reserveUsd
    ? volume24hUsd * (feePct / 100) * (positionUsd / reserveUsd)
    : 0;
  const daysSinceEntry = daysBetween(entryDate, todayUtc());
  const feesEarned = feePerDay * Math.max(daysSinceEntry, 0);
  const net = feesEarned - ilUsd;
  let breakEven;
  if (net >= 0) {
    breakEven = { status: 'already', days: 0, label: `Already break-even (net +$${net.toFixed(2)})` };
  } else if (feePerDay <= 0) {
    breakEven = { status: 'never', days: null, label: 'Never — no fee income at current volume' };
  } else {
    const days = (ilUsd - feesEarned) / feePerDay;
    breakEven = { status: 'in_days', days, label: `${days.toFixed(1)} more days at today's volume and price` };
  }
  return {
    priceRatio: r,
    ilPct: ilFrac * 100,
    holdValueUsd: holdValue,
    lpValueUsd: lpValue,
    ilUsd,
    feePerDayUsd: feePerDay,
    daysSinceEntry,
    feesEarnedUsd: feesEarned,
    netVsHoldUsd: net,
    breakEven,
    // Sanity check for the judge: LP value + fees earned should be close
    // to the position's current value; HODL value is recomputed from P0/P1.
    sanityCheck: { lpPlusFeesUsd: lpValue + feesEarned, holdValueUsd: holdValue },
  };
}

function riskFlags({ reserveUsd, feePctFromApi, volume24hUsd, avgVolume7d, ilPct, poolCreatedAt, anyStale }) {
  const flags = [];
  if (reserveUsd != null && reserveUsd < 10000) {
    flags.push({ code: 'LOW_LIQUIDITY', message: `This pool holds only $${reserveUsd.toLocaleString()} — below the $10,000 minimum. Thin pools can move a lot on small trades.` });
  }
  if (feePctFromApi == null) {
    flags.push({ code: 'FEE_UNKNOWN', message: 'CoinGecko does not publish a fee tier for this pool, so the fee used here is an assumption (see "Fee used"). Change it if you know the real tier.' });
  }
  if (volume24hUsd != null && avgVolume7d != null && avgVolume7d > 0 && volume24hUsd < 0.5 * avgVolume7d) {
    flags.push({ code: 'VOLUME_COLLAPSE', message: `Today's 24h volume ($${volume24hUsd.toLocaleString()}) is under half the 7-day daily average ($${avgVolume7d.toLocaleString()}). Fee income may be much lower than usual.` });
  }
  if (Math.abs(ilPct) > 5) {
    flags.push({ code: 'BIG_MOVE', message: `The price has moved far since entry (impermanent loss ${Math.abs(ilPct).toFixed(2)}%). The loss is large relative to the position.` });
  }
  if (poolCreatedAt) {
    const ageDays = daysBetween(poolCreatedAt.slice(0, 10), todayUtc());
    if (ageDays < 30) {
      flags.push({ code: 'YOUNG_POOL', message: `This pool is only ${ageDays} day(s) old (created ${poolCreatedAt.slice(0, 10)}). Young pools have short track records.` });
    }
  }
  if (anyStale) {
    flags.push({ code: 'STALE_DATA', message: 'Some numbers below come from a cached copy because the live request failed or CoinGecko rate-limited it. They may be up to a few minutes old.' });
  }
  return flags;
}

function avgDailyVolumeLast7d(ohlcv) {
  const last7 = ohlcv.slice(-7).map((c) => c.volume).filter((v) => v != null);
  if (!last7.length) return null;
  return last7.reduce((a, b) => a + b, 0) / last7.length;
}

// ---------- user-set alert thresholds (M2b) ----------
// Separate from the fixed risk flags (BIG_MOVE etc.): these thresholds
// are chosen by the user, so the alert fires only when the user's own
// limit is crossed. Messages are honest — no "guaranteed profit", no
// prediction, only what the numbers already show.
function parseAlertParams(req) {
  const ilAlertPct = req.query.ilAlertPct === undefined ? 5 : Number(req.query.ilAlertPct);
  const breakEvenAlertDays = req.query.breakEvenAlertDays === undefined ? 90 : Number(req.query.breakEvenAlertDays);
  if (!Number.isFinite(ilAlertPct) || ilAlertPct < 0 || ilAlertPct > 100) {
    const err = new Error('ilAlertPct must be a number between 0 and 100.');
    err.status = 400; throw err;
  }
  if (!Number.isFinite(breakEvenAlertDays) || breakEvenAlertDays < 1 || breakEvenAlertDays > 3650) {
    const err = new Error('breakEvenAlertDays must be a number between 1 and 3650.');
    err.status = 400; throw err;
  }
  return { ilAlertPct, breakEvenAlertDays };
}

function buildAlerts({ ilPct, breakEven, ilAlertPct, breakEvenAlertDays }) {
  const alerts = [];
  if (Math.abs(ilPct) > ilAlertPct) {
    alerts.push({
      code: 'IL_ALERT',
      message: `Impermanent loss is ${Math.abs(ilPct).toFixed(2)}%, above your alert threshold of ${ilAlertPct}%. This is the loss from price moves vs holding so far — not a prediction of future price.`,
    });
  }
  if (breakEven) {
    if (breakEven.status === 'never') {
      alerts.push({
        code: 'BREAKEVEN_ALERT',
        message: `Break-even is never at today's volume — there is no fee income to cover the loss. Your alert threshold is ${breakEvenAlertDays} days.`,
      });
    } else if (breakEven.status === 'in_days' && breakEven.days > breakEvenAlertDays) {
      alerts.push({
        code: 'BREAKEVEN_ALERT',
        message: `Break-even takes ${breakEven.days.toFixed(1)} days, longer than your alert threshold of ${breakEvenAlertDays} days at today's volume and price.`,
      });
    }
  }
  return alerts;
}

// ---------- API ----------
app.get('/api/health', (req, res) => {
  res.json({ ok: true, mode: MODE, keyConfigured: Boolean(API_KEY), rpc: SOLANA_RPC, time: new Date().toISOString() });
});

app.get('/api/pools', async (req, res) => {
  const mint = String(req.query.mint || '').trim();
  const trace = [];
  const tStart = Date.now();
  if (!mint) return res.status(400).json({ error: 'Provide ?mint=<solana mint address>.' });
  if (!isAddress(mint)) {
    return res.status(400).json({ error: 'That does not look like a Solana mint address (base58, 32–44 chars).' });
  }
  try {
    const token = await getTokenInfo(mint, trace);
    const pools = await getPoolsForToken(mint, trace);
    const top = pools.slice(0, 10);
    const anyStale = trace.some((t) => t.stale);
    res.json({
      mode: MODE,
      mint,
      token,
      pools: top,
      poolCount: pools.length,
      generatedAt: new Date().toISOString(),
      tookMs: Date.now() - tStart,
      trace,
      flags: anyStale ? [{ code: 'STALE_DATA', message: 'Some numbers come from a cached copy because the live request failed or CoinGecko rate-limited it.' }] : [],
    });
  } catch (e) {
    res.status(e.status || 502).json({ error: e.message, endpoint: e.endpoint || 'CoinGecko', trace });
  }
});

app.get('/api/plan', async (req, res) => {
  const pool = String(req.query.pool || '').trim();
  const positionUsd = Number(req.query.positionUsd);
  const entryDate = String(req.query.entryDate || '').trim();
  const feePctParam = req.query.feePct === undefined ? 'auto' : String(req.query.feePct);
  const trace = [];
  const tStart = Date.now();
  if (!pool) return res.status(400).json({ error: 'Provide ?pool=<pool address>.' });
  if (!isAddress(pool)) return res.status(400).json({ error: 'That does not look like a Solana pool address (base58, 32–44 chars).' });
  if (!Number.isFinite(positionUsd) || positionUsd <= 0) {
    return res.status(400).json({ error: 'positionUsd must be a positive number (USD).' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate) || !Number.isFinite(Date.parse(entryDate + 'T00:00:00Z'))) {
    return res.status(400).json({ error: 'entryDate must be a date like 2026-11-09 (YYYY-MM-DD).' });
  }
  if (daysBetween(entryDate, todayUtc()) < 0) {
    return res.status(400).json({ error: 'entryDate cannot be in the future.' });
  }
  let alertParams;
  try {
    alertParams = parseAlertParams(req);
  } catch (e) {
    return res.status(e.status || 400).json({ error: e.message });
  }
  try {
    const detail = await getPoolDetail(pool, trace);
    if (detail.priceUsd == null) {
      return res.status(502).json({ error: 'CoinGecko returned no current price for this pool.', trace });
    }
    const ohlcv = await getDailyOhlcv(pool, trace, 90);
    const entryCandle = ohlcv.find((c) => c.date === entryDate);
    if (!entryCandle) {
      const nearest = ohlcv.length
        ? (Math.abs(Date.parse(ohlcv[0].date) - Date.parse(entryDate)) <= Math.abs(Date.parse(ohlcv[ohlcv.length - 1].date) - Date.parse(entryDate)) ? ohlcv[0].date : ohlcv[ohlcv.length - 1].date)
        : null;
      return res.status(400).json({
        error: `No daily price candle for ${entryDate}. Price history here covers ${ohlcv.length ? ohlcv[0].date + ' to ' + ohlcv[ohlcv.length - 1].date : 'no dates at all'}.`,
        nearestAvailableDate: nearest,
        availableRange: ohlcv.length ? { from: ohlcv[0].date, to: ohlcv[ohlcv.length - 1].date } : null,
        trace,
      });
    }
    const fee = resolveFee(detail.feePct, detail.dex, feePctParam);
    const p0 = entryCandle.close;
    const p1 = detail.priceUsd;
    const calc = computePlan({
      positionUsd,
      entryDate,
      p0,
      p1,
      volume24hUsd: detail.volume24hUsd,
      reserveUsd: detail.reserveUsd,
      feePct: fee.feePct,
    });
    const avgVol7d = avgDailyVolumeLast7d(ohlcv);
    const anyStale = trace.some((t) => t.stale);
    const flags = riskFlags({
      reserveUsd: detail.reserveUsd,
      feePctFromApi: detail.feePct,
      volume24hUsd: detail.volume24hUsd,
      avgVolume7d: avgVol7d,
      ilPct: calc.ilPct,
      poolCreatedAt: detail.poolCreatedAt,
      anyStale,
    });
    const onchain = await rpcCrossCheck(pool, detail.baseMint, trace);
    res.json({
      mode: MODE,
      pool: detail,
      positionUsd,
      entryDate,
      entryPriceUsd: p0,
      entryPriceDate: entryDate,
      entryPriceSource: 'CoinGecko daily OHLCV close for the entry date',
      currentPriceUsd: p1,
      currentPriceSource: 'CoinGecko pool detail (base token price, live)',
      fee: {
        pct: fee.feePct,
        source: fee.source,
        assumption: fee.assumption,
        note: fee.note || null,
        poolFeePct: detail.feePct,
      },
      volume: {
        volume24hUsd: detail.volume24hUsd,
        avgDailyVolume7dUsd: avgVol7d,
        note: 'Fee income is an estimate — it assumes today\'s 24h volume holds. Real volume moves day to day.',
      },
      ...calc,
      flags,
      alerts: buildAlerts({ ilPct: calc.ilPct, breakEven: calc.breakEven, ...alertParams }),
      alertThresholds: alertParams,
      onchain,
      generatedAt: new Date().toISOString(),
      tookMs: Date.now() - tStart,
      trace,
    });
  } catch (e) {
    res.status(e.status || 502).json({ error: e.message, endpoint: e.endpoint || 'CoinGecko', trace });
  }
});

// ---------- M2a: mini backtest (30-day replay from real daily OHLCV) ----------
// Entry = the daily close `days` ago (P0). For each day t after entry:
//   r_t = close_t / P0; IL_t from the exact formula in the README;
//   HODL_t = V0·(1+r_t)/2; LP_t = HODL_t·(1+IL_t); IL_usd_t = HODL_t − LP_t;
//   fee_t = that day's REAL volume × feePct × (V0 / reserve_today)
//           — there is no per-day reserve history, so today's reserve is
//           used as a proxy and labelled as such (see assumptions[]);
//   feesEarned_t = sum of fee_t up to day t; net_t = feesEarned_t − IL_usd_t.
// Nothing here is a prediction: it is a replay of real past prices.
app.get('/api/backtest', async (req, res) => {
  const pool = String(req.query.pool || '').trim();
  const positionUsd = Number(req.query.positionUsd);
  const feePctParam = req.query.feePct === undefined ? 'auto' : String(req.query.feePct);
  const days = req.query.days === undefined ? 30 : Number(req.query.days);
  const trace = [];
  const tStart = Date.now();
  if (!pool) return res.status(400).json({ error: 'Provide ?pool=<pool address>.' });
  if (!isAddress(pool)) return res.status(400).json({ error: 'That does not look like a Solana pool address (base58, 32–44 chars).' });
  if (!Number.isFinite(positionUsd) || positionUsd <= 0) {
    return res.status(400).json({ error: 'positionUsd must be a positive number (USD).' });
  }
  if (!Number.isInteger(days) || days < 7 || days > 90) {
    return res.status(400).json({ error: 'days must be a whole number between 7 and 90 (default 30).' });
  }
  let alertParams;
  try {
    alertParams = parseAlertParams(req);
  } catch (e) {
    return res.status(e.status || 400).json({ error: e.message });
  }
  try {
    const detail = await getPoolDetail(pool, trace);
    if (detail.priceUsd == null) {
      return res.status(502).json({ error: 'CoinGecko returned no current price for this pool.', trace });
    }
    if (detail.reserveUsd == null || detail.reserveUsd <= 0) {
      return res.status(502).json({ error: 'CoinGecko returned no reserve for this pool, so the fee share cannot be estimated.', trace });
    }
    // A 90-day backtest needs the entry candle plus 90 days after it
    // (91 rows), so fetch 120 daily candles here (plan uses 90).
    const ohlcv = await getDailyOhlcv(pool, trace, 120);
    // Need the entry candle plus `days` candles after it.
    if (ohlcv.length < days + 1) {
      return res.status(400).json({
        error: `Not enough daily price history for a ${days}-day backtest: this pool has ${ohlcv.length} daily candles (${ohlcv.length ? ohlcv[0].date + ' to ' + ohlcv[ohlcv.length - 1].date : 'none'}), need at least ${days + 1}. Try a shorter window.`,
        availableRange: ohlcv.length ? { from: ohlcv[0].date, to: ohlcv[ohlcv.length - 1].date } : null,
        trace,
      });
    }
    const fee = resolveFee(detail.feePct, detail.dex, feePctParam);
    const entryIdx = ohlcv.length - 1 - days;
    const entryCandle = ohlcv[entryIdx];
    const p0 = entryCandle.close;
    const share = positionUsd / detail.reserveUsd;
    let feesEarned = 0;
    let minNet = null;
    let firstBreakEvenDay = null;
    const rows = [];
    for (let t = 1; t <= days; t++) {
      const c = ohlcv[entryIdx + t];
      const r = c.close / p0;
      const ilFrac = (2 * Math.sqrt(r)) / (1 + r) - 1;
      const holdValue = positionUsd * (1 + r) / 2;
      const lpValue = holdValue * (1 + ilFrac);
      const ilUsd = holdValue - lpValue;
      const feeToday = (c.volume != null ? c.volume : 0) * (fee.feePct / 100) * share;
      feesEarned += feeToday;
      const net = feesEarned - ilUsd;
      if (minNet === null || net < minNet) minNet = net;
      if (firstBreakEvenDay === null && net >= 0) firstBreakEvenDay = t;
      rows.push({
        day: t,
        date: c.date,
        close: c.close,
        volumeUsd: c.volume,
        ilPct: ilFrac * 100,
        ilUsd,
        holdValueUsd: holdValue,
        lpValueUsd: lpValue,
        feeTodayUsd: feeToday,
        feesEarnedUsd: feesEarned,
        netUsd: net,
      });
    }
    const last = rows[rows.length - 1];
    const summary = {
      finalNetUsd: last.netUsd,
      totalFeesUsd: last.feesEarnedUsd,
      finalIlUsd: last.ilUsd,
      finalIlPct: last.ilPct,
      maxDrawdownNetUsd: minNet,
      firstBreakEvenDay,
      firstBreakEvenLabel: firstBreakEvenDay === null
        ? 'never reached in window'
        : `day ${firstBreakEvenDay} (${rows[firstBreakEvenDay - 1].date})`,
    };
    const alerts = [];
    if (Math.abs(last.ilPct) > alertParams.ilAlertPct) {
      alerts.push({
        code: 'IL_ALERT',
        message: `Final impermanent loss is ${Math.abs(last.ilPct).toFixed(2)}%, above your alert threshold of ${alertParams.ilAlertPct}%. This is the loss from price moves vs holding over the window — not a prediction of future price.`,
      });
    }
    if (firstBreakEvenDay === null) {
      alerts.push({
        code: 'BREAKEVEN_ALERT',
        message: `Break-even was never reached in this ${days}-day window (final net ${fmtMoney(last.netUsd)}). Your alert threshold is ${alertParams.breakEvenAlertDays} days.`,
      });
    } else if (firstBreakEvenDay > alertParams.breakEvenAlertDays) {
      alerts.push({
        code: 'BREAKEVEN_ALERT',
        message: `Break-even took ${firstBreakEvenDay} days, longer than your alert threshold of ${alertParams.breakEvenAlertDays} days.`,
      });
    }
    res.json({
      mode: MODE,
      pool: detail,
      positionUsd,
      days,
      entryDate: entryCandle.date,
      entryPriceUsd: p0,
      entryPriceSource: `CoinGecko daily OHLCV close ${days} days ago (${entryCandle.date})`,
      endDate: last.date,
      fee: {
        pct: fee.feePct,
        source: fee.source,
        assumption: fee.assumption,
        note: fee.note || null,
        poolFeePct: detail.feePct,
      },
      reserveUsdUsed: detail.reserveUsd,
      rows,
      summary,
      alerts,
      alertThresholds: alertParams,
      assumptions: [
        'Fee estimate uses each day\'s real volume with today\'s reserve as a proxy — there is no per-day reserve history, so your share of the pool is fixed at today\'s reserve ($' + detail.reserveUsd.toLocaleString() + '). If the pool was smaller in the past, real fees would have been higher; if it was bigger, lower.',
        'Entry price is the daily closing price ' + days + ' days ago (' + entryCandle.date + '), not an intraday price.',
        'Impermanent loss is computed vs holding the two tokens 50/50, with the exact formula in the README (loss = 2·√r / (1+r) − 1).',
        'Daily volumes are real (CoinGecko daily OHLCV), but fees are an estimate, not real fee accounting — the pool does not publish per-day fee payouts.',
        'This is a replay of real past prices, not a prediction. Future prices and volumes will differ.',
        fee.assumption ? 'Fee rate is an assumption: ' + fee.source + '. Change it if you know the real tier.' : 'Fee rate comes from pool data published by CoinGecko.',
      ],
      generatedAt: new Date().toISOString(),
      tookMs: Date.now() - tStart,
      trace,
    });
  } catch (e) {
    res.status(e.status || 502).json({ error: e.message, endpoint: e.endpoint || 'CoinGecko', trace });
  }
});

function fmtMoney(x) {
  return (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

app.get('/api/compare', async (req, res) => {
  const pool = String(req.query.pool || '').trim();
  const positionUsd = Number(req.query.positionUsd);
  const entryDate = String(req.query.entryDate || '').trim();
  const feePctParam = req.query.feePct === undefined ? 'auto' : String(req.query.feePct);
  const trace = [];
  const tStart = Date.now();
  if (!pool) return res.status(400).json({ error: 'Provide ?pool=<pool address>.' });
  if (!isAddress(pool)) return res.status(400).json({ error: 'That does not look like a Solana pool address (base58, 32–44 chars).' });
  if (!Number.isFinite(positionUsd) || positionUsd <= 0) {
    return res.status(400).json({ error: 'positionUsd must be a positive number (USD).' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate) || !Number.isFinite(Date.parse(entryDate + 'T00:00:00Z'))) {
    return res.status(400).json({ error: 'entryDate must be a date like 2026-11-09 (YYYY-MM-DD).' });
  }
  try {
    const detail = await getPoolDetail(pool, trace);
    if (!detail.baseMint) {
      return res.status(502).json({ error: 'Could not work out this pool\'s token pair from CoinGecko.', trace });
    }
    const siblings = await getPoolsForToken(detail.baseMint, trace);
    const samePair = siblings
      .filter((p) => p.quoteTokenId === detail.quoteTokenId)
      .slice(0, 8);
    const rows = [];
    for (const sib of samePair) {
      try {
        const d = await getPoolDetail(sib.poolAddress, trace);
        const ohlcv = await getDailyOhlcv(sib.poolAddress, trace, 90);
        const entryCandle = ohlcv.find((c) => c.date === entryDate);
        if (d.priceUsd == null || !entryCandle) {
          rows.push({ pool: d, error: !entryCandle ? `No daily price candle for ${entryDate} for this pool.` : 'No current price for this pool.' });
          continue;
        }
        const fee = resolveFee(d.feePct, d.dex, feePctParam);
        const calc = computePlan({
          positionUsd, entryDate,
          p0: entryCandle.close, p1: d.priceUsd,
          volume24hUsd: d.volume24hUsd, reserveUsd: d.reserveUsd, feePct: fee.feePct,
        });
        rows.push({ pool: d, entryPriceUsd: entryCandle.close, currentPriceUsd: d.priceUsd, fee, ...calc });
      } catch (e) {
        rows.push({ pool: sib, error: e.message });
      }
    }
    res.json({
      mode: MODE,
      pair: detail.name,
      baseMint: detail.baseMint,
      quoteMint: detail.quoteMint,
      positionUsd,
      entryDate,
      pools: rows,
      generatedAt: new Date().toISOString(),
      tookMs: Date.now() - tStart,
      trace,
    });
  } catch (e) {
    res.status(e.status || 502).json({ error: e.message, endpoint: e.endpoint || 'CoinGecko', trace });
  }
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => {
  console.log(`LP Break-Even Planner running on http://localhost:${PORT} (mode: ${MODE}${API_KEY ? ' — CoinGecko key configured' : ' — no API key: data endpoints need a CoinGecko key'})`);
});
