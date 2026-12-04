// Daily report page: reads reports/index.json and reports/<date>.json written by the collector.
const GROUPS = { crowd: 'Real crowd', fewBuyers: 'Few buyers', automated: 'Looks automated', radar: 'Rising, not trending', trendingTop50: 'Trending top 50' };
const LINE = { crowd: 'crowd', fewBuyers: 'few', automated: 'auto', radar: 'radar', trendingTop50: 'base' };
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = v => v == null || !isFinite(v) ? '…' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0)}%`;
const sq = g => `<i class="sq ${g}" aria-hidden="true"></i>`;
const day = d => new Date(d + 'T00:00:00Z').toUTCString().slice(5, 16);
const cls = v => v > 0 ? 'good' : v < 0 ? 'bad' : '';

async function load() {
  const idx = await (await fetch('reports/index.json', { cache: 'no-store' })).json().catch(() => []);
  if (!idx.length) { $('text').textContent = 'No report yet: the first one appears after the first scan.'; return; }
  let d = new URLSearchParams(location.search).get('d');
  if (!idx.some(r => r.date === d)) d = idx.at(-1).date;
  $('days').innerHTML = idx.map(r => r.date === d ? `<span aria-current="page">${day(r.date)}</span>` : `<a href="?d=${r.date}">${day(r.date)}${r.final ? '' : ' (in progress)'}</a>`).join('');
  const r = await (await fetch(`reports/${d}.json`, { cache: 'no-store' })).json();
  $('raw').href = `reports/${d}.json`;
  document.title = `${day(d)}: Hype Gap daily report`;
  $('title').textContent = `${day(d)}${r.final ? '' : ', so far'}`;
  $('text').textContent = r.text || 'Not enough data for this day yet.';
  $('share').textContent = r.top50Share != null ? `${Math.round(r.top50Share * 100)}%` : '…';
  $('share-caption').textContent = `of the top 50 trending pools had fewer than 75 buyers or looked automated, averaged over ${r.scans} scan${r.scans === 1 ? '' : 's'}`;

  const H = ['1h', '6h', '24h'];
  const groups = Object.keys(GROUPS).filter(g => r.track[g]);
  $('results').innerHTML = `<thead><tr><th>Group</th><th class="r">Flagged</th>${H.map(h => `<th class="r">After ${h}</th>`).join('')}</tr></thead><tbody>` +
    (groups.length ? groups.map(g => `<tr><td><span class="grp">${sq(g)}${GROUPS[g]}</span></td><td class="r">${r.track[g].flagged}</td>` + H.map(h => {
      const s = r.track[g].horizons[h];
      return s ? `<td class="r"><span class="${cls(s.medianPct)}">${pct(s.medianPct)}</span>${s.n >= 6 ? ` (${pct(s.lo)} to ${pct(s.hi)})` : ''}, ${Math.round(s.fell50 * 100)}% fell by half, n=${s.n}</td>` : '<td class="r">…</td>';
    }).join('') + '</tr>').join('') : '<tr><td class="state" colspan="5">No flags yet.</td></tr>') + '</tbody>';

  const moves = list => list.length ? '<thead><tr><th>Pool</th><th>Group</th><th class="r">After 24h</th></tr></thead><tbody>' +
    list.map(m => `<tr><td><a href="pool.html?a=${encodeURIComponent(m.address)}">${esc(m.name)}</a></td><td><span class="grp">${sq(m.group)}${GROUPS[m.group]}</span></td><td class="r ${cls(m.pct)}">${pct(m.pct)}</td></tr>`).join('') + '</tbody>'
    : '<tbody><tr><td class="state">No flag from this day has reached its 24h checkpoint yet.</td></tr></tbody>';
  $('best').innerHTML = moves(r.best);
  $('worst').innerHTML = moves(r.worst);

  const p = r.proof;
  if (p) $('proof').innerHTML = `The last proof covering this day: <a href="https://solscan.io/tx/${esc(p.signature)}${p.cluster === 'devnet' ? '?cluster=devnet' : ''}" target="_blank" rel="noopener">${esc(p.signature.slice(0, 10))}…</a> at ${esc(p.at.slice(0, 16).replace('T', ' '))} UTC, covering the first ${p.lines.toLocaleString('en-US')} lines of <a href="ledger.jsonl">the log</a>. <a href="record.html#proof">Check it against the chain</a>.`;
}
load().catch(e => { $('text').textContent = `The report could not be loaded (${e.message}).`; });
