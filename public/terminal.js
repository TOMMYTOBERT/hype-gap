// The terminal: live pool list on the left, the selected pool on the right, the finding on top.
let board = null, group = 'all', selected = null;
const params = new URLSearchParams(location.search);
if (DESC[params.get('g')]) group = params.get('g');
const wide = () => matchMedia('(min-width: 60rem)').matches;

function poolsFor(b, g) {
  if (g !== 'all') return (b.groups[g] || []).map(p => ({ ...p, group: g }));
  return Object.entries(b.groups).flatMap(([k, items]) => items.map(p => ({ ...p, group: k })))
    .sort((x, y) => (x.rank ?? 1e9) - (y.rank ?? 1e9));
}
const ageMin = p => p.born && board ? Math.max(0, (Date.parse(board.updatedAt) - p.born) / 6e4) : null;

// ---------- the finding, always on screen ----------
function renderTicker(b) {
  const a = b.ageSplit?.['24h']?.new.n >= 20 ? b.ageSplit['24h'] : b.ageSplit?.['6h']?.new.n >= 20 ? b.ageSplit['6h'] : b.ageSplit?.['1h'];
  const h = a === b.ageSplit?.['24h'] ? '24h' : a === b.ageSplit?.['6h'] ? '6h' : '1h';
  if (a?.new.n) {
    $('t-age').innerHTML = `<b>${Math.round(100 * a.new.pulled / a.new.n)}%</b> <span>of new pools pulled by the ${h} check, against ${Math.round(100 * a.older.pulled / (a.older.n || 1))}% of older ones</span>`;
    $('t-age').dataset.tip = `Pool age, all groups|${a.new.pulled} of ${a.new.n} pools under 1 hour old when flagged|${a.older.pulled} of ${a.older.n} older pools|Liquidity under $1k at the ${h} check`;
  }
  const c = b.top50 || {};
  if (c.total) $('t-flag').innerHTML = `<b>${(c.fewBuyers || 0) + (c.automated || 0)}/${c.total}</b> <span>top trending with few buyers or bots</span>`;
  const p = b.proofs?.at(-1);
  if (p) $('t-proof').textContent = `Proved on Solana ${Math.max(0, minsAgo(p.at))} min ago`;
  const m = minsAgo(b.updatedAt);
  $('status').classList.toggle('stale', m > 30);
  $('status').firstElementChild.textContent = `Live, scanned ${m < 1 ? 'just now' : m + ' min ago'}`;
}

// ---------- the list ----------
function rowHtml(p) {
  const up = p.priceChangeH1 > 0 ? 'up' : p.priceChangeH1 < 0 ? 'down' : '';
  const m = ageMin(p), fresh = m != null && m < 60;
  return `<li><a class="prow${p.address === selected ? ' on' : ''}" href="pool.html?a=${encodeURIComponent(p.address)}" data-a="${esc(p.address)}"${p.address === selected ? ' aria-current="true"' : ''}>
    <span class="rank">${p.rank ?? '–'}</span>
    <span class="pname"><b>${esc(p.name)}</b><span class="pmeta">${sq(p.group)}${esc(GROUPS[p.group])}${m != null ? `, <span class="${fresh ? 'fresh' : ''}">${span(m)} old</span>` : ''}</span></span>
    <span class="r buyers">${num(p.buyers)}</span>
    <span class="r ${up}">${pct(p.priceChangeH1)}</span>
  </a></li>`;
}

function renderList() {
  if (!board) return;
  const q = $('search').value.trim().toLowerCase();
  for (const btn of document.querySelectorAll('#choice button')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.g === group));
    btn.querySelector('.n').textContent = ` ${poolsFor(board, btn.dataset.g).length}`;
  }
  $('group-desc').textContent = DESC[group];
  let items = poolsFor(board, q ? 'all' : group);
  if (q) items = items.filter(p => p.name.toLowerCase().includes(q) || p.address.toLowerCase() === q);
  $('rows').innerHTML = items.length ? items.map(rowHtml).join('')
    : `<li class="state">${q ? `No pool matching “${esc(q)}” is in a group right now.` : 'No pool is in this group right now.'}</li>`;
  return items;
}

// ---------- the selected pool ----------
function renderKpis(p) {
  const m = ageMin(p);
  const k = [
    ['Buyers, 1h', num(p.buyers), 'big'], ['Sellers, 1h', num(p.sellers)], ['Liquidity', usd(p.liq)],
    ['Price, 1h', pct(p.priceChangeH1), p.priceChangeH1 > 0 ? 'up' : p.priceChangeH1 < 0 ? 'down' : ''],
    ['Pool age', m != null ? span(m) : '–', m != null && m < 60 ? 'fresh' : ''],
    ['Liquidity locked', p.locked == null ? '–' : `${Math.round(p.locked)}%`, p.locked != null && p.locked < 0.5 ? 'down' : ''],
  ];
  $('kpis').innerHTML = k.map(([l, v, c]) => `<div class="${c || ''}"><dt>${l}</dt><dd>${v}</dd></div>`).join('');
  $('d-group').innerHTML = `${sq(p.group)}${esc(GROUPS[p.group])}${p.rank ? `, #${p.rank} trending` : ''}`;
  $('d-why').textContent = [p.why, p.holders].filter(Boolean).join('. ');
}

function select(addr, { push = true } = {}) {
  const p = board && poolsFor(board, 'all').find(x => x.address === addr);
  selected = addr;
  for (const a of document.querySelectorAll('.prow')) {
    const on = a.dataset.a === addr;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  }
  if (p) renderKpis(p); else { $('kpis').innerHTML = ''; $('d-group').textContent = 'Not in a group right now'; $('d-why').textContent = ''; }
  $('title').textContent = p?.name || 'Loading';
  if (push) { const u = new URL(location.href); u.searchParams.set('p', addr); history.replaceState(null, '', u); }
  loadPool(addr).catch(e => { $('verdict').textContent = `Could not load this pool (${e.message}).`; });
}

$('rows').addEventListener('click', e => {
  const a = e.target.closest('.prow');
  if (!a || !wide() || e.metaKey || e.ctrlKey || e.shiftKey) return;  // narrow screens and new tabs open the pool page
  e.preventDefault();
  select(a.dataset.a);
});
// arrow keys move through the list
$('rows').addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const rows = [...document.querySelectorAll('.prow')], i = rows.indexOf(document.activeElement);
  const next = rows[Math.min(rows.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
  if (!next) return;
  e.preventDefault();
  next.focus();
  if (wide()) select(next.dataset.a);
});
$('search').addEventListener('input', renderList);
$('choice').addEventListener('click', e => {
  const btn = e.target.closest('button');
  if (!btn) return;
  group = btn.dataset.g;
  const u = new URL(location.href);
  if (group === 'all') u.searchParams.delete('g'); else u.searchParams.set('g', group);
  history.replaceState(null, '', u);
  renderList();
});

// ---------- wallet panel ----------
$('wallet-open').addEventListener('click', () => $('wallet-dlg').showModal());
$('wallet-close').addEventListener('click', () => $('wallet-dlg').close());
$('wallet-dlg').addEventListener('click', e => {
  const a = e.target.closest('a[data-p]');
  if (!a || !wide()) return;
  e.preventDefault();
  $('wallet-dlg').close();
  select(a.dataset.p);
});

// ---------- load loop ----------
async function load() {
  try {
    const r = await fetch('board.json', { cache: 'no-store' });
    const b = await r.json();
    if (!r.ok || !b.groups) throw new Error(b.error || 'no data yet');
    const first = !board;
    board = b;
    renderTicker(b);
    const items = renderList();
    if (first && wide()) select(params.get('p') || items?.[0]?.address, { push: !!params.get('p') });
    else if (selected) { const p = poolsFor(b, 'all').find(x => x.address === selected); if (p) renderKpis(p); }
  } catch (e) {
    $('status').classList.add('stale');
    $('status').firstElementChild.textContent = 'Data unavailable, retrying';
    if (!board) $('rows').innerHTML = `<li class="state">The latest scan could not be loaded (${esc(e.message)}). It retries every minute.</li>`;
  }
  setTimeout(load, 60e3);
}
load();
