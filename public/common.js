// Shared by every page: group names, formatting, the Solana RPC, the tooltip.
const GROUPS = {
  crowd: 'Real crowd', fewBuyers: 'Few buyers', automated: 'Looks automated',
  radar: 'Rising, not trending', trendingTop50: 'Trending top 50',
};
const DESC = {
  all: 'Every pool in a group, in trending order. Pools rising off the list come last.',
  crowd: 'Many different people are buying: 200+ buyers in the last hour, at least 1.2 buyers for every seller.',
  fewBuyers: 'High on the trending list, but under 75 buyers in the last hour. A few big wallets move it.',
  automated: 'The trading looks fake: volume over 10x the pool’s liquidity in an hour, or the same tiny trades back and forth.',
  radar: 'Not trending yet, but buys this hour are 1.5x or more the 6-hour average.',
};
const LINE = { crowd: 'crowd', fewBuyers: 'few', automated: 'auto', radar: 'radar', trendingTop50: 'base' };

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const css = v => getComputedStyle(document.body).getPropertyValue(v).trim();
const usd = v => v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(0)}K` : `$${v.toFixed(v < 10 ? 2 : 0)}`;
const pct = v => v == null || !isFinite(v) ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0)}%`;
const price = v => v >= 1 ? `$${v.toFixed(2)}` : `$${v.toPrecision(3)}`;
const num = v => Number(v).toLocaleString('en-US');
const minsAgo = iso => Math.round((Date.now() - new Date(iso)) / 60e3);
const sq = g => `<i class="sq ${g}" aria-hidden="true"></i>`;
const span = m => m < 60 ? `${Math.round(m)} min` : m < 2880 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)} days`;
const lockNote = p => p.locked == null ? null : p.locked >= 99.5 ? 'liquidity fully locked' : p.locked < 0.5 ? 'no liquidity locked' : `${Math.round(p.locked)}% of liquidity locked`;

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

// hover layer: any element with data-tip="Title|line|line"
document.addEventListener('pointermove', e => {
  const tip = $('tip');
  if (!tip) return;
  const t = e.target.closest?.('[data-tip]');
  if (!t) { if (!e.target.closest?.('svg')) tip.hidden = true; return; }
  tip.innerHTML = t.dataset.tip.split('|').map((l, i) => i ? esc(l) : `<b>${esc(l)}</b>`).join('<br>');
  tip.hidden = false;
  tip.style.left = Math.min(e.clientX + 14, innerWidth - 290) + 'px';
  tip.style.top = e.clientY + 14 + 'px';
});

// copy buttons: <button class="copy" data-copy="...">
document.addEventListener('click', async e => {
  const b = e.target.closest?.('.copy');
  if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; } catch { b.textContent = 'Select and copy'; }
  setTimeout(() => { b.textContent = 'Copy'; }, 1500);
});
