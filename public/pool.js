// One pool in detail: verdict, facts, group strip, charts. Used by pool.html (the permalink) and by the
// terminal's detail pane, which have the same element ids; elements a page does not have are skipped.
const fill = (id, f) => { const el = $(id); if (el) f(el); };

function renderFacts(h, addr) {
  const w = h.wallets, t = h.token, rows = [];
  if (h.born) rows.push(['Pool created', `${new Date(h.born).toUTCString().slice(5, 22)} UTC, ${span((Date.now() - h.born) / 6e4)} ago`]);
  if (w?.trades) {
    rows.push(['Real-money wallets', `${num(w.wallets)} wallets behind the last ${num(w.trades)} trades over $10 (${w.minutes} min)`]);
    rows.push(['Both sides', `${num(w.both)} of them both bought and sold; ${num(w.buyers)} bought, ${num(w.sellers)} sold`]);
    rows.push(['Top 5 wallets', `${Math.round(w.top5Share * 100)}% of that volume`]);
  }
  if (t?.holders) {
    const g = t.holders24hAgo > 0 ? ` (${t.holders >= t.holders24hAgo ? '+' : '−'}${Math.abs((t.holders / t.holders24hAgo - 1) * 100).toFixed(0)}% from ${num(t.holders24hAgo)} 24h earlier)` : ', tracked by GeckoTerminal for under a day';
    rows.push(['Holders', num(t.holders) + g]);
  }
  if (t?.top10Pct != null) rows.push(['Top 10 holders', `${t.top10Pct.toFixed(1)}% of supply, pool and exchange accounts included`]);
  if (t?.launchpad) rows.push(['Launchpad', t.launchpad === 'graduated' ? 'Graduated from its launchpad' : t.launchpad]);
  if (t?.categories?.length) rows.push(['Categories', t.categories.join(', ')]);
  // onchain identity: full addresses, copyable, on two explorers
  const acct = (a, kind) => `<code class="addr">${esc(a)}</code> <button type="button" class="copy" data-copy="${esc(a)}">Copy</button> <a href="https://solscan.io/${kind}/${esc(a)}" target="_blank" rel="noopener">Solscan</a> <a href="https://explorer.solana.com/address/${esc(a)}" target="_blank" rel="noopener">Solana Explorer</a>`;
  rows.push(['Pool account', null, acct(addr, 'account')]);
  if (t?.address) rows.push(['Token mint', null, acct(t.address, 'token')]);
  if (h.priceSol > 0) rows.push(['Price in SOL', `${h.priceSol.toPrecision(3)} SOL per token at our last scan`]);
  fill('facts', el => { el.innerHTML = rows.map(([k, v, html]) => `<div><dt>${esc(k)}</dt><dd>${html ?? esc(v)}</dd></div>`).join(''); });
  fill('facts-sec', el => { el.hidden = false; });
}

let poolSeq = 0;  // ignore a slow response for a pool that is no longer selected
async function loadPool(addr) {
  const seq = ++poolSeq;
  poolCard = null;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) { fill('title', el => { el.textContent = 'Unknown pool'; }); return; }
  fill('raw', el => { el.href = `pools/${addr}.json`; });
  fill('links', el => { el.innerHTML = `<a href="https://www.geckoterminal.com/solana/pools/${addr}" target="_blank" rel="noopener">GeckoTerminal</a><a href="https://solscan.io/account/${addr}" target="_blank" rel="noopener">Solscan</a><a href="pool.html?a=${addr}">Permalink</a><button type="button" class="linkbtn" data-card="pool" hidden>Save as image</button>`; });
  const r = await fetch(`pools/${addr}.json`, { cache: 'no-store' });
  if (seq !== poolSeq) return;
  if (!r.ok) {
    fill('verdict', el => { el.textContent = 'No history for this pool yet. We keep 48 hours of history for pools on the trending or rising list.'; });
    for (const id of ['flow', 'rank', 'price', 'strip']) fill(id, el => { el.innerHTML = '<div class="collecting">No history yet.</div>'; });
    return;
  }
  const h = await r.json();
  if (seq !== poolSeq) return;
  const P = h.points; // [t, rank, buyers, sellers, group, price, liq]
  if (document.body.dataset.page === 'pool') document.title = `${h.name}: Hype Gap`;
  fill('title', el => { el.textContent = h.name; });
  fill('dex', el => { el.textContent = h.dex ? `on ${h.dex}` : ''; });

  renderFacts(h, addr);
  poolCard = { name: h.name, group: P.at(-1)[4], rank: P.at(-1)[1], dex: h.dex, buyers: P.at(-1)[2], sellers: P.at(-1)[3], liq: P.at(-1)[6], born: h.born, at: P.at(-1)[0],
    locked: typeof board === 'object' && board ? Object.values(board.groups || {}).flat().find(x => x.address === addr)?.locked : undefined };  // the terminal's board; the pool page fills it below
  fill('links', el => { const b = el.querySelector('[data-card]'); if (b) b.hidden = false; });
  if (document.body.dataset.page === 'pool' && h.born) fetch('board.json', { cache: 'no-store' }).then(r => r.json()).then(b => { const locked = Object.values(b.groups || {}).flat().find(x => x.address === addr)?.locked; poolCard.locked = locked; renderRisk(h.born, b, h.points.at(-1)[0], locked); }).catch(() => {});
  const last = P.at(-1), first = P[0];
  fill('now-buyers', el => { el.textContent = num(last[2]); if (document.body.dataset.page === 'pool') countWhenIn(el); });
  fill('now-caption', el => { el.textContent = `buyers and ${num(last[3])} sellers in the hour before our last scan`; });
  const counts = {};
  for (const p of P) if (p[4]) counts[p[4]] = (counts[p[4]] || 0) + 1;
  const mins = Math.round((last[0] - first[0]) / 60e3);
  const now = last[4] ? `<b>${GROUPS[last[4]]}</b> right now` : 'in <b>no group</b> right now';
  const change = first[5] > 0 ? ((last[5] / first[5] - 1) * 100) : null;
  fill('verdict', el => {
    el.innerHTML = `${now}` + (last[1] ? `, #${last[1]} on the trending list.` : ', off the trending list.') +
      ` Seen in ${P.length} scans over ${mins < 90 ? `${mins} min` : `${(mins / 60).toFixed(1)} hours`}` +
      (Object.keys(counts).length ? ` (${Object.entries(counts).map(([g, n]) => `${GROUPS[g]}: ${n}`).join(', ')})` : '') +
      (change != null ? `; price ${pct(change)} since our first scan.` : '.');
  });

  // group strip: one cell per scan, colored by group identity, gray when in no group
  const W = 900, cell = W / P.length;
  const color = g => g ? css(`--line-${LINE[g]}`) : css('--color-paper-2');
  const summary = Object.keys(counts).length ? Object.entries(counts).map(([g, n]) => `${GROUPS[g]} in ${n} scans`).join(', ') : 'in no group';
  fill('strip', el => {
    el.innerHTML = `<svg viewBox="0 0 ${W} 24" preserveAspectRatio="none" style="width:100%;height:24px" role="img" aria-label="Group per scan: ${esc(summary)}, out of ${P.length} scans">` +
      P.map((p, i) => `<rect style="--k:${i}" x="${i * cell}" y="0" width="${Math.max(cell - 2, 1)}" height="24" fill="${color(p[4])}" data-tip="${esc(new Date(p[0]).toUTCString().slice(5, 22))} UTC|${esc(p[4] ? GROUPS[p[4]] : 'No group')}|${p[2]} buyers, ${p[3]} sellers${p[1] ? ', #' + p[1] : ''}"/>`).join('') + '</svg>';
  });
  fill('strip-legend', el => {
    el.innerHTML = Object.entries(GROUPS).filter(([g]) => g !== 'trendingTop50').map(([g, l]) => `<span>${sq(g)}${l}</span>`).join('') + `<span><i class="sq none" aria-hidden="true"></i>No group</span>`;
  });
  fill('scans', el => {
    el.innerHTML = '<thead><tr><th>Scan (UTC)</th><th>Group</th><th>Trending rank</th><th>Buyers 1h</th><th>Sellers 1h</th><th>Price</th><th>Liquidity</th></tr></thead><tbody>' +
      [...P].reverse().map(p => `<tr><td>${esc(new Date(p[0]).toUTCString().slice(5, 22))}</td><td>${p[4] ? GROUPS[p[4]] : '–'}</td><td>${p[1] ? '#' + p[1] : '–'}</td><td>${p[2]}</td><td>${p[3]}</td><td>${p[5] > 0 ? price(p[5]) : '–'}</td><td>$${num(p[6])}</td></tr>`).join('') + '</tbody>';
  });

  const small = document.body.dataset.page === 'terminal' ? 170 : 200;
  fill('flow', el => lineChart(el, { series: [
    { label: 'Buyers (1h)', color: css('--color-buy'), values: P.map(p => [p[0], p[2]]) },
    { label: 'Sellers (1h)', color: css('--color-sell'), values: P.map(p => [p[0], p[3]]) },
  ], integer: true, zero: true, yFmt: v => Math.round(v).toLocaleString('en-US'), height: document.body.dataset.page === 'terminal' ? 190 : 220 }));
  fill('rank', el => lineChart(el, { series: [{ label: 'Trending rank', color: css('--color-accent'), values: P.filter(p => p[1]).map(p => [p[0], p[1]]) }], invert: true, integer: true, yFmt: v => '#' + Math.round(v), height: small }));
  fill('price', el => lineChart(el, { series: [{ label: 'Price', color: css('--color-ink'), values: P.filter(p => p[5] > 0).map(p => [p[0], p[5]]) }], yFmt: price, height: small }));
}

if (document.body.dataset.page === 'pool')
  loadPool(new URLSearchParams(location.search).get('a') || '').catch(e => { $('title').textContent = 'Could not load this pool'; console.error(e); });
