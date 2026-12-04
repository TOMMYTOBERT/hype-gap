// Track record page: the finding, group results, graded calls, proof on Solana. Reads board.json.
const ORDER = ['crowd', 'fewBuyers', 'automated', 'radar', 'trendingTop50'];
const HORIZONS = ['1h', '6h', '24h'];
const MIN_N = 20;   // a group needs this many re-priced pools before the headline compares medians
const stat = (track, g, h) => track[g]?.horizons?.[h];
const range = s => s.n >= 6 ? `95% range ${pct(s.lo)} to ${pct(s.hi)}` : 'range needs 6+ pools';
let board = null, drawn = false;  // drawn: animate counts and bars on the first render only

function pickHorizon(track) {
  for (const h of ['24h', '6h', '1h'])
    if (['crowd', 'fewBuyers', 'trendingTop50'].every(g => (stat(track, g, h)?.n || 0) >= MIN_N)) return h;
  return null;
}

function renderTop(b) {
  const t = b.track || {}, h = pickHorizon(t);
  if (h) {
    const s = g => { const x = stat(t, g, h); return `<b>${pct(x.medianPct)}</b> (${Math.round(x.fell50 * 100)}% fell by half)`; };
    const since = new Date(b.rulesSince || b.since).toUTCString().slice(5, 16);
    $('headline').innerHTML = `Since ${since}, ${h} after being flagged: real crowd pools moved a median ${s('crowd')}, few-buyer pools ${s('fewBuyers')}, the trending top 50 ${s('trendingTop50')}.`;
  }
  const a = b.ageSplit?.[h || '1h'];
  if (a?.new.n) {
    $('sign-figure').textContent = `${Math.round(100 * a.new.pulled / a.new.n)}%`;
    $('sign-caption').textContent = `of pools under 1 hour old when flagged had their liquidity pulled by the ${h || '1h'} check. Older pools: ${Math.round(100 * a.older.pulled / (a.older.n || 1))}%.`;
  }
  return h;
}

function renderStats(b, h) {
  const t = b.track || {};
  const horizon = h || [...HORIZONS].reverse().find(x => ORDER.some(g => stat(t, g, x)?.n)) || '1h';
  $('tiles').innerHTML = ORDER.map(g => {
    const s = stat(t, g, horizon);
    const body = s
      ? `<div class="value ${s.medianPct > 0 ? 'good' : s.medianPct < 0 ? 'bad' : ''}">${pct(s.medianPct)}</div><div class="sub">${range(s)}<br>${Math.round(s.upShare * 100)}% went up, ${Math.round(s.fell50 * 100)}% fell by half${s.dead ? `, ${s.dead} had their liquidity pulled` : ''}, n=${s.n}${s.n < MIN_N ? ' (too few to compare yet)' : ''}</div>`
      : `<div class="value">–</div><div class="sub">${t[g]?.flagged || 0} logged, not priced yet</div>`;
    return `<div class="stat ${g === 'trendingTop50' ? 'base' : ''}"><div class="label">${sq(g)}${GROUPS[g]}</div>${body}</div>`;
  }).join('');
  $('tiles-note').textContent = `Median price change ${horizon} after a pool was first flagged, with its 95% range. Groups whose ranges overlap are not clearly different. n is the number of pools priced at that checkpoint.`;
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
      return label + `<rect class="${drawn ? '' : 'grow'}" style="transform-origin: ${v >= 0 ? 'left' : 'right'} center" x="${x0}" y="${cy - BAR / 2}" width="${w}" height="${BAR}" fill="${g === 'trendingTop50' ? 'var(--color-muted)' : 'var(--color-ink)'}"/>` +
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

const change = (e, h) => e.at[h] == null ? '<td class="r">…</td>' : (v => `<td class="r ${v > 0 ? 'good' : v < 0 ? 'bad' : ''}">${pct(v)}</td>`)((e.at[h] / e.price - 1) * 100);
function renderCalls(calls = []) {
  if (!calls.length) return;
  $('calls-table').innerHTML = '<thead><tr><th>Flagged (UTC)</th><th>Pool</th><th>Group</th><th>On Solana</th><th class="r">After 1h</th><th class="r">6h</th><th class="r">24h</th></tr></thead><tbody>' +
    calls.slice(0, 25).map(e => {
      const p = e.proof, mins = p ? Math.round((Date.parse(p.at) - e.t) / 60e3) : null;
      // flags from before the first proof (4 Dec, morning) were committed after their 1h check: say so
      const proof = p ? `<a href="${explorer(p)}" target="_blank" rel="noopener">${mins} min later</a>${mins >= 60 ? ', after the 1h check' : ''}` : 'not yet';
      return `<tr><td>${new Date(e.t).toISOString().slice(5, 16).replace('T', ' ')}</td><td><a href="./?p=${encodeURIComponent(e.address)}">${esc(e.name)}</a></td><td><span class="grp">${sq(e.group)}${GROUPS[e.group]}</span></td><td>${proof}</td>${change(e, '1h')}${change(e, '6h')}${change(e, '24h')}</tr>`;
    }).join('') + '</tbody>';
}

function renderProofs(proofs = []) {
  const last = proofs.at(-1);
  $('verify').disabled = !last;
  if (!last) return;
  $('proof-latest').innerHTML = `${esc(new Date(last.at).toUTCString().slice(5, 22))} UTC, ${num(last.lines)} flags, on Solana ${esc(last.cluster)}. <a href="${explorer(last)}" target="_blank" rel="noopener">View the transaction</a>`;
  $('proofs').innerHTML = '<thead><tr><th>Time (UTC)</th><th class="r">Flags</th><th>Fingerprint</th><th>Transaction</th></tr></thead><tbody>' +
    [...proofs].reverse().slice(0, 12).map(p => `<tr><td>${esc(p.at.slice(0, 16).replace('T', ' '))}</td><td class="r">${num(p.lines)}</td><td><code>${esc(p.sha256.slice(0, 16))}…</code></td><td><a href="${explorer(p)}" target="_blank" rel="noopener">${esc(p.signature.slice(0, 10))}…</a></td></tr>`).join('') + '</tbody>';
}

async function verifyLatest() {
  const p = board?.proofs?.at(-1), out = $('verify-result');
  if (!p) return;
  out.textContent = 'Downloading the log and reading the transaction from Solana…';
  try {
    const buf = (await (await fetch('ledger.jsonl', { cache: 'no-store' })).arrayBuffer()).slice(0, p.bytes);
    const local = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
    const t = await rpc('getTransaction', [p.signature, { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }], p.cluster);
    const memo = (t?.meta?.logMessages || []).find(l => l.includes('hypegap:v1')) || '';
    const chain = memo.match(/sha256=([0-9a-f]{64})/)?.[1];
    if (!chain) out.textContent = 'Could not read the memo from Solana right now. Try again, or open the transaction link.';
    else if (chain === local && buf.byteLength === p.bytes) {
      const when = t.blockTime ? new Date(t.blockTime * 1000).toUTCString().slice(5, 25) + ' UTC' : null;
      out.textContent = `Match. The log’s first ${num(p.bytes)} bytes hash to ${local.slice(0, 16)}…, the same as the memo on Solana: slot ${num(t.slot)}${when ? `, ${when}` : ''}, fee ${(t.meta.fee / 1e9).toFixed(6)} SOL.`;
    } else out.textContent = `No match: the log hashes to ${local.slice(0, 16)}…, the chain says ${chain.slice(0, 16)}….`;
  } catch (e) { out.textContent = `Check failed: ${e.message}`; }
}
$('verify').addEventListener('click', verifyLatest);

async function load() {
  try {
    const r = await fetch('board.json', { cache: 'no-store' });
    const b = await r.json();
    if (!r.ok || !b.groups) throw new Error(b.error || 'no data yet');
    board = b;
    const h = renderTop(b);
    renderAgeGrids(b.ageSplit);
    ageCard = { sp: b.ageSplit, title: 'Pool age told more than buyers', scope: `Every pool flagged since ${utc(b.rulesSince || b.since)}`, stamp: `Data to ${utc(b.updatedAt)}` };
    renderStats(b, h);
    renderAge(b, h || [...HORIZONS].reverse().find(x => b.ageSplit?.[x]) || '1h');
    renderChart(b.track || {});
    renderProofs(b.proofs);
    renderCalls(b.calls);
    if (!drawn) { countWhenIn($('sign-figure')); document.querySelectorAll('.stat .value').forEach(countWhenIn); drawn = true; }
  } catch (e) { $('headline').textContent = `The track record could not be loaded (${e.message}). It retries every minute.`; }
  setTimeout(load, 60e3);
}
load();
