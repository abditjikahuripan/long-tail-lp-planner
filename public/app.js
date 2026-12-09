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

async function loadPools() {
  const mint = $('mint').value.trim();
  const list = $('poolList');
  if (!mint) { list.innerHTML = '<p class="error">Paste a token address first.</p>'; return; }
  list.innerHTML = '<p>Loading pools…</p>';
  $('step2').hidden = true;
  $('results').hidden = true;
  $('compareResults').hidden = true;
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
  return `pool=${encodeURIComponent(chosenPool)}&positionUsd=${encodeURIComponent($('positionUsd').value)}&entryDate=${encodeURIComponent($('entryDate').value)}&feePct=${encodeURIComponent(feePct)}`;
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
    $('feeNote').textContent = 'Fee used: ' + d.fee.feePct + '% — ' + d.fee.source + '. ' +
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
    $('headline').innerHTML = `<p class="error">${e.message}</p>`;
  }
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
