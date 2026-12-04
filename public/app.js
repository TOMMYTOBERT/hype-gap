// Hype Gap front end: reads board.json (served by server.mjs locally, a static file on GitHub Pages).
const GROUPS = {
  crowd: 'Real crowd', fewBuyers: 'Few buyers', automated: 'Looks automated',
  radar: 'Rising, not trending', trendingTop50: 'Trending top 50',
};
const DESC = {
  all: 'Every pool in a group, in trending order. Pools rising off the list come last. Click a pool for its history.',
  crowd: 'Many different people are buying: 200+ buyers in the last hour, and at least 1.2 buyers for every seller.',
  fewBuyers: 'High on the trending list, but almost nobody is buying: under 75 buyers in the last hour. A few big wallets move it.',
  automated: 'The trading looks fake: far more volume than the pool can hold (over 10x its liquidity in an hour), or the same tiny trades back and forth.',
  radar: 'Not trending yet, but buyers are picking up: buys this hour are 1.5x or more the 6-hour average.',
};
const ORDER = ['crowd', 'fewBuyers', 'automated', 'radar', 'trendingTop50'];
const HORIZONS = ['1h', '6h', '24h'];
const MIN_N = 20;   // a group needs this many re-priced pools before the headline compares medians
const ROWS = 40;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = v => v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(0)}K` : `$${v.toFixed(v < 10 ? 2 : 0)}`;
const pct = v => v == null || !isFinite(v) ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0)}%`;
const minsAgo = iso => Math.round((Date.now() - new Date(iso)) / 60e3);
const stat = (track, g, h) => track[g]?.horizons?.[h];
const range = s => s.n >= 6 ? `95% range ${pct(s.lo)} to ${pct(s.hi)}` : 'range needs 6+ pools';
const sq = g => `<i class="sq ${g}" aria-hidden="true"></i>`;
const LINE = { crowd: 'crowd', fewBuyers: 'few', automated: 'auto', radar: 'radar', trendingTop50: 'base' };

let board = null;
let group = new URLSearchParams(location.search).get('g');
if (!DESC[group]) group = 'all';

// ---------- opening: the live fact and the sign ----------
function pickHorizon(track) {
  for (const h of ['24h', '6h', '1h'])
    if (['crowd', 'fewBuyers', 'trendingTop50'].every(g => (stat(track, g, h)?.n || 0) >= MIN_N)) return h;
  return null;
}

function renderTop(b) {
  const c = b.top50 || {}, t = b.track || {}, h = pickHorizon(t);
  const flagged = (c.fewBuyers || 0) + (c.automated || 0);
  $('sign-figure').textContent = c.total ? `${flagged}/${c.total}` : '–';
  $('sign-caption').textContent = 'of the top trending Solana pools right now have fewer than 75 buyers in the last hour, or look automated.';
  if (h) {
    const s = g => { const x = stat(t, g, h); return `<b>${pct(x.medianPct)}</b> (${Math.round(x.fell50 * 100)}% fell by half)`; };
    const since = new Date(b.rulesSince || b.since).toUTCString().slice(5, 16);
    const a = b.ageSplit?.[h];
    const ageLine = a && a.new.n >= MIN_N && a.older.n >= MIN_N
      ? ` Pool age told more than buyers: <b>${Math.round(100 * a.new.pulled / a.new.n)}%</b> of pools under 1 hour old had their liquidity pulled by then, against ${Math.round(100 * a.older.pulled / a.older.n)}% of older pools.` : '';
    $('headline').innerHTML = `Since ${since}, ${h} after being flagged: real crowd pools moved a median ${s('crowd')}, few-buyer pools ${s('fewBuyers')}, the trending top 50 ${s('trendingTop50')}.${ageLine}`;
  } else {
    const logged = Object.values(t).reduce((n, g) => n + g.flagged, 0);
    $('headline').innerHTML = `Only <b>${c.crowd || 0}</b> of the top ${c.total || 50} trending pools have a real crowd. ` +
      `We have logged <b>${logged.toLocaleString('en-US')}</b> pools${b.since ? ` since ${new Date(b.since).toUTCString().slice(5, 22)} UTC` : ''} to see what happens next.`;
  }
  return h;
}

// ---------- the board ----------
// pool age at the latest scan; new pools are where most liquidity pulls happened
function age(p) {
  if (!p.born || !board) return null;
  const m = Math.max(0, (Date.parse(board.updatedAt) - p.born) / 6e4);
  return m < 60 ? `${Math.round(m)} min` : m < 2880 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)} days`;
}
const lockNote = p => p.locked == null ? null : p.locked >= 99.5 ? 'liquidity fully locked' : p.locked < 0.5 ? 'no liquidity locked' : `${Math.round(p.locked)}% of liquidity locked`;
const sub = p => [age(p) && `pool ${age(p)} old`, lockNote(p), p.holders].filter(Boolean).join(', ');
function poolsFor(b, g) {
  if (g !== 'all') return (b.groups[g] || []).map(p => ({ ...p, group: g }));
  return Object.entries(b.groups).flatMap(([k, items]) => items.map(p => ({ ...p, group: k })))
    .sort((x, y) => (x.rank ?? 1e9) - (y.rank ?? 1e9));
}

function row(p) {
  const up = p.priceChangeH1 > 0 ? 'up' : p.priceChangeH1 < 0 ? 'down' : '';
  return `<tr>
    <td class="r rank">${p.rank ?? '–'}</td>
    <td class="pool"><a href="pool.html?a=${encodeURIComponent(p.address)}">${esc(p.name)}</a>${p.searched ? '<span class="search-tag">searched</span>' : ''}<span class="dex">${esc(p.dex || '')}</span></td>
    <td><span class="grp">${sq(p.group)}${GROUPS[p.group]}</span></td>
    <td class="r buyers">${p.buyers.toLocaleString('en-US')}</td>
    <td class="r sellers">${p.sellers.toLocaleString('en-US')}</td>
    <td class="r hide-s">${usd(p.liq)}</td>
    <td class="r ${up}">${pct(p.priceChangeH1)}</td>
    <td class="why hide-m">${esc(p.why)}${sub(p) ? `<span class="why-sub">${esc(sub(p))}</span>` : ''}</td>
  </tr>`;
}

function renderBoard() {
  if (!board) return;
  const q = $('search').value.trim().toLowerCase();
  for (const btn of document.querySelectorAll('#choice button')) {
    const g = btn.dataset.g;
    btn.setAttribute('aria-pressed', String(g === group));
    btn.querySelector('.n').textContent = ` ${poolsFor(board, g).length}`;
  }
  $('group-desc').textContent = DESC[group];
  let items = poolsFor(board, q ? 'all' : group);
  if (q) items = items.filter(p => p.name.toLowerCase().includes(q) || p.address.toLowerCase() === q);
  $('rows').innerHTML = items.length ? items.slice(0, ROWS).map(row).join('')
    : `<tr><td colspan="8" class="state">${q ? `No pool matching “${esc(q)}” is in a group right now.` : 'No pool is in this group right now. The board refreshes every few minutes.'}</td></tr>`;
  $('results').textContent = q ? `${items.length} pools match “${q}” across all groups.`
    : items.length > ROWS ? `Showing ${ROWS} of ${items.length}. Search to find the rest.` : '';
}

document.addEventListener('input', e => { if (e.target.id === 'search') renderBoard(); });
$('choice').addEventListener('click', e => {
  const btn = e.target.closest('button');
  if (!btn) return;
  group = btn.dataset.g;
  const url = new URL(location.href);
  if (group === 'all') url.searchParams.delete('g'); else url.searchParams.set('g', group);
  history.replaceState(null, '', url);
  renderBoard();
});

// ---------- track record ----------
function renderStats(b, h) {
  const t = b.track || {};
  const horizon = h || [...HORIZONS].reverse().find(x => ORDER.some(g => stat(t, g, x)?.n)) || '1h';
  const any = ORDER.some(g => stat(t, g, horizon));
  $('tiles').innerHTML = ORDER.map(g => {
    const s = stat(t, g, horizon);
    const nowCount = g === 'trendingTop50' ? b.top50?.total : b.groups[g]?.length;
    const body = s
      ? `<div class="value ${s.medianPct > 0 ? 'good' : s.medianPct < 0 ? 'bad' : ''}">${pct(s.medianPct)}</div><div class="sub">${range(s)}<br>${Math.round(s.upShare * 100)}% went up, ${Math.round(s.fell50 * 100)}% fell by half${s.dead ? `, ${s.dead} had their liquidity pulled` : ''}, n=${s.n}${s.n < MIN_N ? ' (too few to compare yet)' : ''}</div>`
      : `<div class="value">${nowCount ?? 0}</div><div class="sub">in the group now, ${t[g]?.flagged || 0} logged</div>`;
    return `<div class="stat ${g === 'trendingTop50' ? 'base' : ''}"><div class="label">${sq(g)}${GROUPS[g]}</div>${body}</div>`;
  }).join('');
  $('tiles-note').textContent = any
    ? `Median price change ${horizon} after a pool was first flagged, with its 95% range. Groups whose ranges overlap are not clearly different. n is the number of pools priced at that checkpoint.`
    : 'Pools in each group now. These turn into results once the first checkpoints are priced, about an hour after logging starts.';
}

function pullLine(b) {
  const p = b.pulls;
  if (!p || p.pulled < 10) return '';
  return ` Timed scan by scan: ${p.pulled} of ${p.watched} pools flagged since 4 Dec 18:00 UTC lost their liquidity within 2 hours, a median <b>${Math.round(p.afterFlagMin)} min</b> after being flagged${p.afterBirthMin != null ? ` and ${Math.round(p.afterBirthMin)} min after the pool was created` : ''}.`;
}

function renderAge(b, horizon) {
  const x = b.ageSplit?.[horizon], el = $('age-split');
  if (!x || x.new.n < 10 || x.older.n < 10) { el.hidden = true; return; }
  const p = s => `<b>${s.pulled} of ${s.n}</b> (${Math.round(100 * s.pulled / s.n)}%)`;
  el.hidden = false;
  el.innerHTML = `Pool age, across all groups: of the pools under 1 hour old when flagged, ${p(x.new)} had their liquidity pulled by the ${horizon} check. Of the older pools, ${p(x.older)}.` +
    (x.newLocked.n >= 10 && x.newUnlocked.n >= 10 ? ` Among the new pools, with 90% or more of their liquidity locked when flagged: ${p(x.newLocked)}; with less: ${p(x.newUnlocked)}.` : '') + pullLine(b);
}

function renderChart(track) {
  const groups = ORDER.filter(g => track[g]);
  $('legend').innerHTML = groups.map(g => `<span>${sq(g)}${GROUPS[g]}</span>`).join('');
  const vals = groups.flatMap(g => HORIZONS.map(h => stat(track, g, h)?.medianPct).filter(v => v != null));
  const max = Math.max(5, ...vals.map(Math.abs));
  $('chart').innerHTML = HORIZONS.map(h => groups.some(g => stat(track, g, h))
    ? `<div class="panel" data-h="${h}"><h3>After ${h}</h3><div class="plot"></div></div>`
    : `<div class="panel"><h3>After ${h}</h3><p class="collecting">No pool has reached its ${h} checkpoint yet.</p></div>`).join('');
  // each plot is drawn at its panel's real width, so 12px labels stay 12px
  for (const el of $('chart').querySelectorAll('.panel[data-h]')) {
    const h = el.dataset.h, plot = el.querySelector('.plot');
    const W = Math.max(260, plot.clientWidth), LABEL = 132, ROW = 30, BAR = 14, PAD = 52;
    const zero = LABEL + (W - LABEL) / 2, half = (W - LABEL) / 2 - PAD;
    const x = v => zero + (v / max) * half, H = groups.length * ROW + 4;
    const marks = groups.map((g, i) => {
      const s = stat(track, g, h), cy = i * ROW + ROW / 2 + 2;
      const label = `<rect x="0" y="${cy - 5}" width="10" height="10" fill="var(--line-${LINE[g]})"/><text x="16" y="${cy + 4}">${esc(GROUPS[g].replace('Rising, not trending', 'Rising'))}</text>`;
      if (!s) return label + `<text x="${zero + 6}" y="${cy + 4}">not yet</text>`;
      const v = s.medianPct, x0 = Math.min(zero, x(v)), w = Math.max(1, Math.abs(x(v) - zero));
      const tipText = `${GROUPS[g]}, after ${h}|Median ${pct(v)}|${range(s)}|${Math.round(s.upShare * 100)}% went up, ${Math.round(s.fell50 * 100)}% fell by half|n = ${s.n} pools`;
      return label + `<rect x="${x0}" y="${cy - BAR / 2}" width="${w}" height="${BAR}" fill="${g === 'trendingTop50' ? 'var(--color-muted)' : 'var(--color-ink)'}"/>` +
        `<text class="val" x="${v >= 0 ? x(v) + 6 : x(v) - 6}" y="${cy + 4}" text-anchor="${v >= 0 ? 'start' : 'end'}">${pct(v)}</text>` +
        `<rect class="hit" x="${LABEL}" y="${cy - ROW / 2}" width="${W - LABEL}" height="${ROW}" data-tip="${esc(tipText)}"/>`;
    }).join('');
    plot.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Median price change after ${h}, per group">` +
      `<line class="zero" x1="${zero}" x2="${zero}" y1="0" y2="${H}"/>${marks}</svg>`;
  }
  $('track').innerHTML = `<thead><tr><th>Group</th><th class="r">Logged</th>${HORIZONS.map(h => `<th class="r">After ${h}</th>`).join('')}</tr></thead><tbody>` +
    groups.map(g => `<tr><td>${GROUPS[g]}</td><td class="r">${track[g].flagged}</td>` +
      HORIZONS.map(h => { const s = stat(track, g, h); return `<td class="r">${s ? `${pct(s.medianPct)} (${pct(s.lo)} to ${pct(s.hi)}), ${Math.round(s.fell50 * 100)}% fell by half, n=${s.n}` : '–'}</td>`; }).join('') + '</tr>').join('') + '</tbody>';
}

// hover layer for the chart
const tip = $('tip');
document.addEventListener('pointermove', e => {
  const t = e.target.closest?.('[data-tip]');
  if (!t) { tip.hidden = true; return; }
  tip.innerHTML = t.dataset.tip.split('|').map((l, i) => i ? esc(l) : `<b>${esc(l)}</b>`).join('<br>');
  tip.hidden = false;
  tip.style.left = Math.min(e.clientX + 14, innerWidth - 290) + 'px';
  tip.style.top = e.clientY + 14 + 'px';
});

// ---------- called, then graded ----------
const change = (e, h) => e.at[h] == null ? '<td class="r">…</td>' : (v => `<td class="r ${v > 0 ? 'good' : v < 0 ? 'bad' : ''}">${pct(v)}</td>`)((e.at[h] / e.price - 1) * 100);
function renderCalls(calls = []) {
  if (!calls.length) return;
  $('calls-table').innerHTML = '<thead><tr><th>Flagged (UTC)</th><th>Pool</th><th>Group</th><th>On Solana</th><th class="r">After 1h</th><th class="r">6h</th><th class="r">24h</th></tr></thead><tbody>' +
    calls.slice(0, 25).map(e => {
      const p = e.proof, mins = p ? Math.round((Date.parse(p.at) - e.t) / 60e3) : null;
      // flags from before the first proof (4 Dec, morning) were committed after their 1h check: say so
      const proof = p ? `<a href="${explorer(p)}" target="_blank" rel="noopener">${mins} min later</a>${mins >= 60 ? ', after the 1h check' : ''}` : 'not yet';
      return `<tr><td>${new Date(e.t).toISOString().slice(5, 16).replace('T', ' ')}</td><td><a href="pool.html?a=${encodeURIComponent(e.address)}">${esc(e.name)}</a></td><td><span class="grp">${sq(e.group)}${GROUPS[e.group]}</span></td><td>${proof}</td>${change(e, '1h')}${change(e, '6h')}${change(e, '24h')}</tr>`;
    }).join('') + '</tbody>';
}

// ---------- proof on Solana ----------
// Solana's own public RPC refuses requests from web pages, so the browser reads mainnet through
// PublicNode's free public RPC first and falls back to Solana's.
const RPC = { devnet: ['https://api.devnet.solana.com'], 'mainnet-beta': ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'] };
async function rpc(method, params, cluster = 'mainnet-beta') {
  let last;
  for (const url of RPC[cluster]) {
    try {
      const r = await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json();
      if (!r.error) return r.result;
      last = new Error(r.error.message);
    } catch (e) { last = e; }
  }
  throw last;
}
const explorer = p => `https://solscan.io/tx/${p.signature}${p.cluster === 'devnet' ? '?cluster=devnet' : ''}`;
function renderProofs(proofs = []) {
  const last = proofs.at(-1);
  $('verify').disabled = !last;
  if (!last) return;
  $('proof-latest').innerHTML = `${esc(new Date(last.at).toUTCString().slice(5, 22))} UTC, ${last.lines.toLocaleString('en-US')} flags, on Solana ${esc(last.cluster)}. <a href="${explorer(last)}" target="_blank" rel="noopener">View the transaction</a>`;
  $('proofs').innerHTML = '<thead><tr><th>Time (UTC)</th><th class="r">Flags</th><th>Fingerprint</th><th>Transaction</th></tr></thead><tbody>' +
    [...proofs].reverse().slice(0, 12).map(p => `<tr><td>${esc(p.at.slice(0, 16).replace('T', ' '))}</td><td class="r">${p.lines.toLocaleString('en-US')}</td><td><code>${esc(p.sha256.slice(0, 16))}…</code></td><td><a href="${explorer(p)}" target="_blank" rel="noopener">${esc(p.signature.slice(0, 10))}…</a></td></tr>`).join('') + '</tbody>';
}
async function verifyLatest() {
  const p = board?.proofs?.at(-1), out = $('verify-result');
  if (!p) return;
  out.textContent = 'Downloading the log and reading the transaction from Solana…';
  try {
    const buf = (await (await fetch('ledger.jsonl', { cache: 'no-store' })).arrayBuffer()).slice(0, p.bytes);
    const local = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
    const r = { result: await rpc('getTransaction', [p.signature, { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }], p.cluster) };
    const memo = (r.result?.meta?.logMessages || []).find(l => l.includes('hypegap:v1')) || '';
    const chain = memo.match(/sha256=([0-9a-f]{64})/)?.[1];
    if (!chain) out.textContent = 'Could not read the memo from Solana right now. Try again, or open the transaction link.';
    else if (chain === local && buf.byteLength === p.bytes) {
      const t = r.result, when = t.blockTime ? new Date(t.blockTime * 1000).toUTCString().slice(5, 25) + ' UTC' : null;
      out.textContent = `Match. The log’s first ${p.bytes.toLocaleString('en-US')} bytes hash to ${local.slice(0, 16)}…, the same as the memo on Solana: slot ${t.slot.toLocaleString('en-US')}${when ? `, ${when}` : ''}, fee ${(t.meta.fee / 1e9).toFixed(6)} SOL.`;
    }
    else out.textContent = `No match: the log hashes to ${local.slice(0, 16)}…, the chain says ${chain.slice(0, 16)}….`;
  } catch (e) { out.textContent = `Check failed: ${e.message}`; }
}
$('verify').addEventListener('click', verifyLatest);

// ---------- load loop ----------
async function load() {
  const status = $('status');
  try {
    const r = await fetch('board.json', { cache: 'no-store' });
    const b = await r.json();
    if (!r.ok || !b.groups) throw new Error(b.error || 'no data yet');
    board = b;
    const h = renderTop(b);
    renderBoard();
    renderStats(b, h);
    renderAge(b, h || [...HORIZONS].reverse().find(x => b.ageSplit?.[x]) || '1h');
    renderChart(b.track || {});
    renderProofs(b.proofs);
    renderCalls(b.calls);
    const m = minsAgo(b.updatedAt);
    status.classList.toggle('stale', m > 30);
    status.firstElementChild.textContent = `Live, updated ${m < 1 ? 'just now' : m + ' min ago'}`;
  } catch (e) {
    status.classList.add('stale');
    status.firstElementChild.textContent = 'Data unavailable, retrying';
    if (!board) $('rows').innerHTML = `<tr><td colspan="8" class="state">The latest scan could not be loaded (${esc(e.message)}). It retries every minute.</td></tr>`;
  }
  setTimeout(load, 60e3);
}
load();
