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

// Solana's own public RPC refuses requests from web pages, so the browser reads mainnet through
// PublicNode's free public RPC first and falls back to Solana's.
const RPC = { devnet: ['https://api.devnet.solana.com'], 'mainnet-beta': ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'] };
// A rate-limited call (429, the wallet check sends ~150) waits and retries the same RPC before falling back.
async function rpc(method, params, cluster = 'mainnet-beta') {
  let last;
  for (const url of RPC[cluster]) {
    for (let i = 0; i < 5; i++) {
      try {
        const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
        if (res.status === 429) { last = new Error('rate limited'); await new Promise(r => setTimeout(r, 400 * 2 ** i + Math.random() * 300)); continue; }
        const r = await res.json();
        if (!r.error) return r.result;
        last = new Error(r.error.message);
      } catch (e) { last = e; }
      break;
    }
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

// reveal on scroll: .reveal elements get .in (and a 'reveal' event) when they first come into view
function watchReveals() {
  if (document.body.classList.contains('doc')) document.querySelectorAll('main section:not(.top):not(.pool-top)').forEach(s => s.classList.add('reveal'));
  const els = document.querySelectorAll('.reveal:not(.in)');
  if (!('IntersectionObserver' in window)) { els.forEach(el => { el.classList.add('in'); el.dispatchEvent(new Event('reveal')); }); return; }
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); e.target.dispatchEvent(new Event('reveal')); io.unobserve(e.target); } }, { threshold: 0.15 });
  els.forEach(el => io.observe(el));
}
const whenIn = el => el.classList.contains('in') ? Promise.resolve() : new Promise(r => el.addEventListener('reveal', r, { once: true }));

// count a figure up from zero to the number already in it ("76%", "−3.8%", "3,313"), once
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
function countUp(el) {
  const m = el?.textContent.trim().match(/^([−+-]?)([\d,]+(?:\.\d+)?)(%?)$/);
  if (!m || still) return;
  const to = parseFloat(m[2].replace(/,/g, '')), dec = (m[2].split('.')[1] || '').length, t0 = performance.now();
  const tick = t => {
    const k = Math.min(1, (t - t0) / 900), v = to * (1 - (1 - k) ** 3);
    el.textContent = m[1] + v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + m[3];
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
const countWhenIn = el => { const r = el?.closest('.reveal'); if (r) whenIn(r).then(() => countUp(el)); else if (el) countUp(el); };

// the pool-age finding uses the longest checkpoint with 100+ pools on both sides (20 let a thin 24h sample take over)
const ageHorizon = sp => ['24h', '6h', '1h'].find(x => sp?.[x]?.new.n >= 100 && sp?.[x]?.older.n >= 100)
  || ['24h', '6h', '1h'].find(x => sp?.[x]?.new.n >= 20 && sp?.[x]?.older.n >= 20);

// what happened to pools of this age that we flagged before: a base rate from our own track record, not a prediction
// `at` is the time of our last scan, so the age matches the rest of the page. A new pool whose locked share is
// known is compared with new pools locked the same way (90%+ or less), once both have 50+ pools at that check.
const LOCKED = 90;
function ageRisk(born, b, at, locked) {
  const h = born && ageHorizon(b?.ageSplit);
  if (!h) return null;
  const x = b.ageSplit[h], fresh = at - born < 3600e3, p = b.pulls;
  const byLock = fresh && locked != null && x.newLocked?.n >= 50 && x.newUnlocked?.n >= 50;
  const s = byLock ? x[locked >= LOCKED ? 'newLocked' : 'newUnlocked'] : x[fresh ? 'new' : 'older'], k = Math.round(100 * s.pulled / s.n);
  const lk = Math.round(locked), head = !fresh ? 'Over 1 hour old.' : !byLock ? 'Under 1 hour old.' : `Under 1 hour old, ${lk ? `${lk}% of its` : 'none of its'} liquidity locked.`;
  const like = byLock ? `new pools we flagged with ${locked >= LOCKED ? `${LOCKED}% or more` : `under ${LOCKED}%`} of their liquidity locked` : 'pools we flagged at this age';
  const when = fresh && p?.newPulled >= 10 && p.newAfterBirthMin != null
    ? ` Those pulled went a median <b>${Math.round(p.newAfterBirthMin)} min after launch</b>; this one was ${Math.round((at - born) / 6e4)} min old at our last scan.` : '';
  return { bad: fresh && k >= 25, html: `<b>${head}</b> Of ${num(s.n)} ${like}, <b>${num(s.pulled)} (${k}%)</b> had their liquidity pulled by the ${h} check.${when}` };
}
let riskBoard = null;  // the board the last risk line used, for the pool card
function renderRisk(born, b, at, locked) {
  riskBoard = b;
  const el = $('d-risk');
  if (!el) return;
  const r = ageRisk(born, b, at, locked);
  el.hidden = !r;
  if (r) { el.innerHTML = r.html; el.classList.toggle('bad', r.bad); }
}

// the pool-age finding as two grids of 100 squares (each square is 1% of pools, red = liquidity pulled)
function renderAgeGrids(sp) {
  sp = sp || {};
  const h = ageHorizon(sp), sec = $('finding');
  if (!h) { sec.hidden = true; return; }
  const draw = (id, s, label) => {
    const k = Math.round(100 * s.pulled / s.n);
    $(id).innerHTML = Array.from({ length: 100 }, (_, i) => i < k ? `<i class="on" style="--k:${i}"></i>` : '<i></i>').join('');
    $(id).setAttribute('aria-label', `${label}: ${k} of 100 squares red, ${s.pulled} of ${s.n} pools had their liquidity pulled`);
    return k;
  };
  const a = sp[h], kn = draw('dots-new', a.new, 'Pools under 1 hour old'), ko = draw('dots-old', a.older, 'Older pools');
  $('cap-new').innerHTML = `<b class="bad">${kn}%</b> of pools <b>under 1 hour old</b> when flagged lost their liquidity by the ${h} check <span>(${a.new.pulled} of ${a.new.n})</span>`;
  $('cap-old').innerHTML = `<b>${ko}%</b> of <b>older pools</b> did <span>(${a.older.pulled} of ${a.older.n})</span>`;
  const ln = $('lock-note'), u = a.newUnlocked, l = a.newLocked, q = s => `${Math.round(100 * s.pulled / s.n)}% (${s.pulled} of ${s.n})`;
  if (ln) { ln.hidden = !(u?.n >= 50 && l?.n >= 50); if (!ln.hidden) ln.innerHTML = `Locked liquidity splits the new pools further: <b class="bad">${q(u)}</b> with under ${LOCKED}% of their liquidity locked were pulled, against <b>${q(l)}</b> with ${LOCKED}% or more locked.`; }
  sec.hidden = false;
}

watchReveals();
