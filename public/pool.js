const GROUPS = { crowd: 'Real crowd', fewBuyers: 'Few buyers', automated: 'Looks automated', radar: 'Rising, not trending' };
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const price = v => v >= 1 ? `$${v.toFixed(2)}` : `$${v.toPrecision(3)}`;

const addr = new URLSearchParams(location.search).get('a') || '';
const valid = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);

function renderFacts(h) {
  const w = h.wallets, t = h.token, rows = [];
  const n = v => Number(v).toLocaleString('en-US');
  if (h.born) {
    const m = (Date.now() - h.born) / 6e4;
    const old = m < 60 ? `${Math.round(m)} min` : m < 2880 ? `${Math.round(m / 60)} hours` : `${Math.round(m / 1440)} days`;
    rows.push(['Pool created', `${new Date(h.born).toUTCString().slice(5, 22)} UTC, ${old} ago`]);
  }
  if (w?.trades) {
    rows.push(['Real-money wallets', `${n(w.wallets)} wallets behind the last ${n(w.trades)} trades over $10 (${w.minutes} min)`]);
    rows.push(['Both sides', `${n(w.both)} of them both bought and sold; ${n(w.buyers)} bought, ${n(w.sellers)} sold`]);
    rows.push(['Top 5 wallets', `${Math.round(w.top5Share * 100)}% of that volume`]);
  }
  if (t?.holders) {
    const g = t.holders24hAgo > 0 ? ` (${t.holders >= t.holders24hAgo ? '+' : '−'}${Math.abs((t.holders / t.holders24hAgo - 1) * 100).toFixed(0)}% from ${n(t.holders24hAgo)} 24h earlier)` : ', tracked by GeckoTerminal for under a day';
    rows.push(['Holders', n(t.holders) + g]);
  }
  if (t?.top10Pct != null) rows.push(['Top 10 holders', `${t.top10Pct.toFixed(1)}% of supply, pool and exchange accounts included`]);
  if (t?.launchpad) rows.push(['Launchpad', t.launchpad === 'graduated' ? 'Graduated from its launchpad' : t.launchpad]);
  if (t?.categories?.length) rows.push(['Categories', t.categories.join(', ')]);
  // onchain identity: full addresses, copyable, on two explorers
  const acct = (a, kind) => `<code class="addr">${esc(a)}</code> <button type="button" class="copy" data-copy="${esc(a)}">Copy</button> <a href="https://solscan.io/${kind}/${esc(a)}" target="_blank" rel="noopener">Solscan</a> <a href="https://explorer.solana.com/address/${esc(a)}" target="_blank" rel="noopener">Solana Explorer</a>`;
  rows.push(['Pool account', null, acct(addr, 'account')]);
  if (t?.address) rows.push(['Token mint', null, acct(t.address, 'token')]);
  if (h.priceSol > 0) rows.push(['Price in SOL', `${h.priceSol.toPrecision(3)} SOL per token at our last scan`]);
  $('facts').innerHTML = rows.map(([k, v, html]) => `<div><dt>${esc(k)}</dt><dd>${html ?? esc(v)}</dd></div>`).join('');
  $('facts').onclick = async e => {
    const b = e.target.closest('.copy'); if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; } catch { b.textContent = 'Select and copy'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 1500);
  };
  $('facts-sec').hidden = false;
}

async function load() {
  if (!valid) { $('title').textContent = 'Unknown pool'; return; }
  $('raw').href = `pools/${addr}.json`;
  $('links').innerHTML = `<a href="https://www.geckoterminal.com/solana/pools/${addr}" target="_blank" rel="noopener">Open on GeckoTerminal</a><a href="https://solscan.io/account/${addr}" target="_blank" rel="noopener">Pool account on Solscan</a>`;
  const r = await fetch(`pools/${addr}.json`, { cache: 'no-store' });
  if (!r.ok) { $('title').textContent = 'No history for this pool'; $('verdict').textContent = 'We keep 48 hours of history for pools on the trending list or the rising list.'; return; }
  const h = await r.json();
  const P = h.points; // [t, rank, buyers, sellers, group, price, liq]
  document.title = `${h.name}: Hype Gap`;
  $('title').textContent = h.name;
  $('dex').textContent = h.dex ? `on ${h.dex}` : '';

  renderFacts(h);
  const last = P.at(-1), first = P[0];
  $('now-buyers').textContent = last[2].toLocaleString('en-US');
  $('now-caption').textContent = `buyers and ${last[3].toLocaleString('en-US')} sellers in the hour before our last scan`;
  const counts = {};
  for (const p of P) if (p[4]) counts[p[4]] = (counts[p[4]] || 0) + 1;
  const mins = Math.round((last[0] - first[0]) / 60e3);
  const span = mins < 90 ? `${mins} min` : `${(mins / 60).toFixed(1)} hours`;
  const now = last[4] ? `<b>${GROUPS[last[4]]}</b> right now` : 'in <b>no group</b> right now';
  const change = first[5] > 0 ? ((last[5] / first[5] - 1) * 100) : null;
  $('verdict').innerHTML = `${now}, with ${last[2].toLocaleString('en-US')} buyers and ${last[3].toLocaleString('en-US')} sellers in the last hour` +
    (last[1] ? ` at #${last[1]} on the trending list.` : ', off the trending list.') +
    ` Seen in ${P.length} scans over ${span}` + (Object.keys(counts).length ? ` (${Object.entries(counts).map(([g, n]) => `${GROUPS[g]}: ${n}`).join(', ')})` : '') +
    (change != null ? `; price ${change >= 0 ? '+' : '−'}${Math.abs(change).toFixed(1)}% since our first scan.` : '.');

  // group strip: one cell per scan, colored by group identity, gray when in no group
  const W = 900, cell = W / P.length;
  const LINE = { crowd: 'crowd', fewBuyers: 'few', automated: 'auto', radar: 'radar' };
  const color = g => g ? css(`--line-${LINE[g]}`) : css('--color-paper-2');
  const summary = Object.keys(counts).length ? Object.entries(counts).map(([g, n]) => `${GROUPS[g]} in ${n} scans`).join(', ') : 'in no group';
  $('strip').innerHTML = `<svg viewBox="0 0 ${W} 28" preserveAspectRatio="none" style="width:100%;height:28px" role="img" aria-label="Group per scan: ${esc(summary)}, out of ${P.length} scans">` +
    P.map((p, i) => `<rect x="${i * cell}" y="0" width="${Math.max(cell - 2, 1)}" height="28" rx="2" fill="${color(p[4])}" data-tip="${esc(new Date(p[0]).toLocaleString('en-US'))}|${esc(p[4] ? GROUPS[p[4]] : 'No group')}|${p[2]} buyers · ${p[3]} sellers${p[1] ? ' · #' + p[1] : ''}"/>`).join('') + '</svg>';
  $('strip-legend').innerHTML = Object.entries(GROUPS).map(([g, l]) => `<span><i class="sq ${g}" aria-hidden="true"></i>${l}</span>`).join('') + `<span><i class="sq" style="background:var(--color-paper-2);outline:1px solid var(--color-rule)" aria-hidden="true"></i>No group</span>`;

  $('scans').innerHTML = '<thead><tr><th>Scan time</th><th>Group</th><th>Trending rank</th><th>Buyers 1h</th><th>Sellers 1h</th><th>Price</th><th>Liquidity</th></tr></thead><tbody>' +
    [...P].reverse().map(p => `<tr><td>${esc(new Date(p[0]).toLocaleString('en-US'))}</td><td>${p[4] ? GROUPS[p[4]] : '–'}</td><td>${p[1] ? '#' + p[1] : '–'}</td><td>${p[2]}</td><td>${p[3]}</td><td>${p[5] > 0 ? price(p[5]) : '–'}</td><td>$${p[6].toLocaleString('en-US')}</td></tr>`).join('') + '</tbody>';

  lineChart($('flow'), { series: [
    { label: 'Buyers (1h)', color: css('--color-buy'), values: P.map(p => [p[0], p[2]]) },
    { label: 'Sellers (1h)', color: css('--color-sell'), values: P.map(p => [p[0], p[3]]) },
  ], integer: true, zero: true, yFmt: v => Math.round(v).toLocaleString('en-US') });
  lineChart($('rank'), { series: [{ label: 'Trending rank', color: css('--color-accent'), values: P.filter(p => p[1]).map(p => [p[0], p[1]]) }], invert: true, integer: true, yFmt: v => '#' + Math.round(v), height: 200 });
  lineChart($('price'), { series: [{ label: 'Price', color: css('--color-ink'), values: P.filter(p => p[5] > 0).map(p => [p[0], p[5]]) }], yFmt: price, height: 200 });
}

const tip = $('tip');
document.addEventListener('pointermove', e => {
  const t = e.target.closest?.('rect[data-tip]');
  if (!t) return;
  tip.innerHTML = t.dataset.tip.split('|').map((l, i) => i ? esc(l) : `<b>${esc(l)}</b>`).join('<br>');
  tip.hidden = false; tip.style.left = Math.min(e.clientX + 14, innerWidth - 270) + 'px'; tip.style.top = e.clientY + 14 + 'px';
});
document.addEventListener('pointerout', e => { if (e.target.closest?.('rect[data-tip]')) tip.hidden = true; });
load().catch(e => { $('title').textContent = 'Could not load this pool'; console.error(e); });
