const $ = (id) => document.getElementById(id);
const fmtUsd = (x) => x == null ? '—' : '$' + Number(x).toLocaleString('en-US', { maximumFractionDigits: 2 });
const fmtPct = (x) => x == null ? '—' : Number(x).toFixed(2) + '%';
const fmtPrice = (x) => {
  if (x == null) return '—';
  if (x === 0) return '$0';
  if (Math.abs(x) < 0.0001) return '$' + Number(x).toPrecision(4);
  return '$' + Number(x).toLocaleString('en-US', { maximumFractionDigits: 6 });
};

let chosenPool = null;
let chosenPoolName = '';

// Default entry date: 30 days ago.
(function () {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  $('entryDate').value = d.toISOString().slice(0, 10);
  $('entryDate').max = new Date().toISOString().slice(0, 10);
})();

document.querySelectorAll('.presets button').forEach((b) => {
  b.addEventListener('click', () => { $('mint').value = b.dataset.mint; loadPools(); });
});
$('findPools').addEventListener('click', loadPools);
$('feeMode').addEventListener('change', () => {
  $('feePct').hidden = $('feeMode').value !== 'custom';
});
$('calculate').addEventListener('click', calculate);
$('compareBtn').addEventListener('click', compare);
$('backtestBtn').addEventListener('click', backtest);

async function loadPools() {
  const mint = $('mint').value.trim();
  const list = $('poolList');
  if (!mint) { list.innerHTML = '<p class="error">Paste a token address first.</p>'; return; }
  list.innerHTML = '<p>Loading pools…</p>';
  $('step2').hidden = true;
  $('results').hidden = true;
  $('compareResults').hidden = true;
  $('backtestResults').hidden = true;
  try {
    const res = await fetch('/api/pools?mint=' + encodeURIComponent(mint));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load pools.');
    if (!data.pools.length) { list.innerHTML = '<p class="error">No pools with reserve data found for this token.</p>'; return; }
    const tokenLabel = data.token.symbol !== '???' ? `${data.token.name} (${data.token.symbol})` : mint;
    list.innerHTML = `<p>Top pools for <strong>${tokenLabel}</strong> — ${data.poolCount} pools found, sorted by size. Click one to use it.</p>` +
      data.pools.map((p) => `
        <button class="pool" data-address="${p.poolAddress}" data-name="${(p.name || p.poolAddress).replace(/"/g, '')}">
          <span class="pool-name">${p.name || p.poolAddress}</span>
          <span class="pool-dex">${p.dex || ''}</span>
          <span>Size: ${fmtUsd(p.reserveUsd)}</span>
          <span>24h volume: ${fmtUsd(p.volume24hUsd)}</span>
          <span>Price: ${fmtPrice(p.priceUsd)}</span>
          <span>Created: ${p.poolCreatedAt ? p.poolCreatedAt.slice(0, 10) : '—'}</span>
        </button>`).join('');
    list.querySelectorAll('.pool').forEach((b) => b.addEventListener('click', () => {
      chosenPool = b.dataset.address;
      chosenPoolName = b.dataset.name;
      list.querySelectorAll('.pool').forEach((x) => x.classList.remove('selected'));
      b.classList.add('selected');
      $('chosenPool').textContent = `Pool: ${chosenPoolName} (${chosenPool})`;
      $('step2').hidden = false;
      $('step2').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
  } catch (e) {
    list.innerHTML = `<p class="error">${e.message}</p>`;
  }
}

function planQuery() {
  const feePct = $('feeMode').value === 'custom' ? $('feePct').value : 'auto';
  return `pool=${encodeURIComponent(chosenPool)}&positionUsd=${encodeURIComponent($('positionUsd').value)}&entryDate=${encodeURIComponent($('entryDate').value)}&feePct=${encodeURIComponent(feePct)}&ilAlertPct=${encodeURIComponent($('ilAlertPct').value)}&breakEvenAlertDays=${encodeURIComponent($('breakEvenAlertDays').value)}`;
}

function backtestQuery() {
  const feePct = $('feeMode').value === 'custom' ? $('feePct').value : 'auto';
  return `pool=${encodeURIComponent(chosenPool)}&positionUsd=${encodeURIComponent($('positionUsd').value)}&feePct=${encodeURIComponent(feePct)}&days=${encodeURIComponent($('btDays').value)}&ilAlertPct=${encodeURIComponent($('ilAlertPct').value)}&breakEvenAlertDays=${encodeURIComponent($('breakEvenAlertDays').value)}`;
}

// Red alert banner (M2b): user-set thresholds only. Empty when no alert.
function alertsHtml(alerts) {
  if (!alerts || !alerts.length) return '';
  return `<div class="alert-banner" role="alert"><strong>⚠ Alert — your threshold was crossed:</strong>` +
    alerts.map((a) => `<p><strong>${a.code.replace(/_/g, ' ')}:</strong> ${a.message}</p>`).join('') + `</div>`;
}

async function calculate() {
  if (!chosenPool) return;
  const resEl = $('results');
  resEl.hidden = false;
  $('headline').innerHTML = '<p>Calculating…</p>';
  $('numbers').innerHTML = '';
  $('flags').innerHTML = '';
  $('trace').innerHTML = '';
  try {
    const res = await fetch('/api/plan?' + planQuery());
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Calculation failed.');
    $('alerts').innerHTML = alertsHtml(d.alerts);
    const be = d.breakEven;
    $('headline').innerHTML = be.status === 'already'
      ? `<p class="good">Already past break-even — fees have covered the loss (net ${fmtUsd(d.netVsHoldUsd)} vs simply holding).</p>`
      : be.status === 'never'
        ? `<p class="bad">Never at today's volume — there is no fee income to cover a ${fmtUsd(d.ilUsd)} loss.</p>`
        : `<p class="big">${be.days.toFixed(1)} days</p><p>until fee income covers the remaining loss of ${fmtUsd(d.ilUsd - d.feesEarnedUsd)}, at today's volume and price.</p>`;
    $('flags').innerHTML = d.flags.length
      ? d.flags.map((f) => `<p class="flag"><strong>${f.code.replace(/_/g, ' ')}:</strong> ${f.message}</p>`).join('')
      : '<p class="good">No risk flags for this position.</p>';
    const rows = [
      ['Price at entry (' + d.entryDate + ', daily close)', fmtPrice(d.entryPriceUsd)],
      ['Price now', fmtPrice(d.currentPriceUsd)],
      ['Price change since entry', fmtPct((d.priceRatio - 1) * 100)],
      ['Loss from price moves (vs holding 50/50)', fmtPct(d.ilPct) + '  →  ' + fmtUsd(d.ilUsd)],
      ['Value if you had just held the tokens', fmtUsd(d.holdValueUsd)],
      ['Value of the liquidity position (before fees)', fmtUsd(d.lpValueUsd)],
      ['Fee income per day (estimate)', fmtUsd(d.feePerDayUsd)],
      ['Days since entry', d.daysSinceEntry],
      ['Fees earned so far (estimate)', fmtUsd(d.feesEarnedUsd)],
      ['Net vs simply holding', fmtUsd(d.netVsHoldUsd)],
      ['Break-even', be.label],
    ];
    $('numbers').innerHTML = rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('');
    $('feeNote').textContent = 'Fee used: ' + d.fee.pct + '% — ' + d.fee.source + '. ' +
      (d.fee.note || '') + ' ' + d.volume.note;
    $('trace').innerHTML = d.trace.map((t) =>
      `<li><strong>${t.step}</strong> — ${t.endpoint} · ${t.status}${t.cached ? ' · cached' : ''}${t.stale ? ' · stale (rate-limited)' : ''} · ${t.ms} ms<br><span class="detail">${t.detail || ''}</span></li>`).join('') +
      `<li>Calculated at ${d.generatedAt} (server time).</li>`;
    const oc = d.onchain;
    $('onchain').textContent = oc.verified
      ? `Pool account exists on Solana mainnet — owner program ${oc.pool.ownerProgram}, ${oc.pool.lamports} lamports.`
        + (oc.mint ? ` Token mint: ${oc.mint.decimals} decimals, supply ${oc.mint.supply}.` : '')
      : 'Onchain check: unverified — the Solana RPC could not be reached or the account was not found. The numbers above still come from CoinGecko.';
    resEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    $('alerts').innerHTML = '';
    $('headline').innerHTML = `<p class="error">${e.message}</p>`;
  }
}

async function backtest() {
  if (!chosenPool) return;
  const sec = $('backtestResults');
  sec.hidden = false;
  $('btSummary').innerHTML = '<p>Running backtest…</p>';
  $('btChart').innerHTML = '';
  $('btTable').innerHTML = '';
  $('btAssumptions').innerHTML = '';
  $('btTrace').innerHTML = '';
  $('btAlerts').innerHTML = '';
  try {
    const res = await fetch('/api/backtest?' + backtestQuery());
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Backtest failed.');
    const s = d.summary;
    $('btWindow').textContent = `${d.days} days (${d.entryDate} → ${d.endDate})`;
    $('btAlerts').innerHTML = alertsHtml(d.alerts);
    const netClass = s.finalNetUsd >= 0 ? 'good' : 'bad';
    $('btSummary').innerHTML = `
      <p>Entry ${d.entryDate} at ${fmtPrice(d.entryPriceUsd)} — position ${fmtUsd(d.positionUsd)}.</p>
      <p class="${netClass}">Final net vs holding: ${fmtUsd(s.finalNetUsd)}</p>
      <p>Total fees earned (estimate): ${fmtUsd(s.totalFeesUsd)} · Final loss from price moves: ${fmtUsd(s.finalIlUsd)} (${fmtPct(s.finalIlPct)})</p>
      <p>Lowest net during the window: ${fmtUsd(s.maxDrawdownNetUsd)} · First break-even: ${s.firstBreakEvenLabel}</p>
      <p class="hint">Fee used: ${d.fee.pct}% — ${d.fee.source}. ${d.fee.note || ''}</p>`;
    $('btChart').innerHTML = netChartSvg(d.rows);
    $('btTable').innerHTML = `<tr><th>Day</th><th>Date</th><th>Close</th><th>Loss %</th><th>Loss $</th><th>Fees so far</th><th>Net vs holding</th></tr>` +
      d.rows.map((r) => `<tr>
        <td>${r.day}</td><td>${r.date}</td><td>${fmtPrice(r.close)}</td>
        <td>${fmtPct(r.ilPct)}</td><td>${fmtUsd(r.ilUsd)}</td>
        <td>${fmtUsd(r.feesEarnedUsd)}</td><td>${fmtUsd(r.netUsd)}</td>
      </tr>`).join('');
    $('btAssumptions').innerHTML = d.assumptions.map((a) => `<li>${a}</li>`).join('');
    $('btTrace').innerHTML = d.trace.map((t) =>
      `<li><strong>${t.step}</strong> — ${t.endpoint} · ${t.status}${t.cached ? ' · cached' : ''}${t.stale ? ' · stale (rate-limited)' : ''} · ${t.ms} ms<br><span class="detail">${t.detail || ''}</span></li>`).join('') +
      `<li>Calculated at ${d.generatedAt} (server time).</li>`;
    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    $('btSummary').innerHTML = `<p class="error">${e.message}</p>`;
  }
}

// Simple SVG line chart: net vs holding over the backtest window, with a
// zero line. No chart library — the points come straight from the API rows.
function netChartSvg(rows) {
  const W = 800, H = 280, L = 70, R = 10, T = 12, B = 30;
  const nets = rows.map((r) => r.netUsd);
  let lo = Math.min(0, ...nets), hi = Math.max(0, ...nets);
  const pad = (hi - lo) * 0.1 || 1;
  lo -= pad; hi += pad;
  const x = (i) => L + (i / Math.max(rows.length - 1, 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const pts = rows.map((r, i) => `${x(i).toFixed(1)},${y(r.netUsd).toFixed(1)}`).join(' ');
  const yZero = y(0);
  const mid = rows[Math.floor(rows.length / 2)];
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Net vs holding over time">
    <line x1="${L}" y1="${yZero}" x2="${W - R}" y2="${yZero}" stroke="#b42318" stroke-width="1.5" stroke-dasharray="6 4"/>
    <text x="${W - R}" y="${yZero - 6}" text-anchor="end" class="axis">zero — break-even line</text>
    <polyline points="${pts}" fill="none" stroke="#1570ef" stroke-width="2"/>
    <text x="4" y="${y(hi) + 12}" class="axis">${fmtUsd(hi)}</text>
    <text x="4" y="${y(lo) + 4}" class="axis">${fmtUsd(lo)}</text>
    <text x="${L}" y="${H - 8}" class="axis">${rows[0].date}</text>
    <text x="${x(Math.floor(rows.length / 2))}" y="${H - 8}" text-anchor="middle" class="axis">${mid.date}</text>
    <text x="${W - R}" y="${H - 8}" text-anchor="end" class="axis">${rows[rows.length - 1].date}</text>
  </svg>
  <p class="hint">Blue line: net vs simply holding (fees earned minus loss from price moves). Red dashed line: zero — above it, the position has beaten holding.</p>`;
}

async function compare() {
  if (!chosenPool) return;
  const sec = $('compareResults');
  sec.hidden = false;
  $('compareTable').innerHTML = '<tr><td>Loading comparison…</td></tr>';
  try {
    const res = await fetch('/api/compare?' + planQuery());
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Comparison failed.');
    const rows = d.pools.map((r) => {
      if (r.error) return `<tr><td>${r.pool.name || r.pool.poolAddress}</td><td>${r.pool.dex || ''}</td><td colspan="4">${r.error}</td></tr>`;
      return `<tr>
        <td>${r.pool.name || r.pool.poolAddress}</td>
        <td>${r.pool.dex || ''}</td>
        <td>${fmtUsd(r.pool.reserveUsd)}</td>
        <td>${fmtUsd(r.pool.volume24hUsd)}</td>
        <td>${r.fee.assumption ? r.fee.feePct + '%*' : r.fee.feePct + '%'}</td>
        <td>${r.breakEven.status === 'already' ? 'Already past break-even' : r.breakEven.status === 'never' ? 'Never' : r.breakEven.days.toFixed(1) + ' days'}</td>
        <td>${fmtUsd(r.netVsHoldUsd)}</td>
      </tr>`;
    }).join('');
    $('compareTable').innerHTML = `<tr><th>Pool</th><th>Exchange</th><th>Size</th><th>24h volume</th><th>Fee rate</th><th>Break-even</th><th>Net vs holding</th></tr>${rows}
      <tr><td colspan="7" class="hint">* Fee rate is an assumption (the pool does not publish one). Same position size ($${$('positionUsd').value}) and entry date (${$('entryDate').value}) for every pool.</td></tr>`;
    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    $('compareTable').innerHTML = `<tr><td class="error">${e.message}</td></tr>`;
  }
}
