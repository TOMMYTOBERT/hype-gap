// Wallet check: which of a wallet's tokens Hype Gap flagged in the last 24 hours.
// Read-only: it uses the public address only and never asks the wallet to sign. For each flagged token
// it derives the wallet's token account address (ata.js) and reads those accounts from a public Solana
// RPC (rpc() in common.js); the address goes to that RPC, not to us. Uses GROUPS, $, esc, sq, rpc (common.js) and board (terminal.js).
const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
const isAddress = s => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const walletProvider = () => window.phantom?.solana || window.solflare || window.backpack?.solana || window.solana || null;

// shortcut: only finds tokens held in the wallet's associated token accounts (where wallets keep them by default)
// The public RPC allows 10 accounts per call, so the calls go out 4 at a time.
async function heldMints(owner, index, progress) {
  const PROG = { k: TOKEN_PROGRAMS[0], z: TOKEN_PROGRAMS[1] }, pairs = [];
  for (const [mint, x] of Object.entries(index))
    for (const prog of x.p ? [PROG[x.p]] : TOKEN_PROGRAMS) pairs.push({ mint, account: await associatedTokenAddress(owner, mint, prog) });
  const batches = [];
  for (let i = 0; i < pairs.length; i += 10) batches.push(pairs.slice(i, i + 10));
  const held = new Set();
  let done = 0, next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < batches.length) {
      const batch = batches[next++];
      const r = await rpc('getMultipleAccounts', [batch.map(p => p.account), { encoding: 'jsonParsed', commitment: 'confirmed' }]);
      r.value.forEach((acc, j) => {
        const info = acc?.data?.parsed?.info;
        if (info && info.mint === batch[j].mint && info.owner === owner && Number(info.tokenAmount.uiAmount) > 0) held.add(info.mint);
      });
      progress(++done, batches.length);
    }
  }));
  return [...held];
}

async function checkWallet(owner) {
  const out = $('wallet-status'), table = $('wallet-table');
  table.hidden = true;
  if (!isAddress(owner)) { out.textContent = 'That is not a Solana address. It should be 32 to 44 letters and digits.'; return; }
  try {
    const index = await fetch('pools/_tokens.json', { cache: 'no-store' }).then(r => (r.ok ? r.json() : {}));
    const flagged = Object.keys(index);
    if (!flagged.length) { out.textContent = 'The list of flagged tokens is not ready yet. Try again in a few minutes.'; return; }
    out.textContent = `Checking ${flagged.length.toLocaleString('en-US')} flagged tokens against this address on Solana…`;
    const mints = await heldMints(owner, index, (d, n) => { out.textContent = `Checking ${flagged.length.toLocaleString('en-US')} flagged tokens against this address on Solana… ${Math.round(100 * d / n)}%`; });
    const live = new Set(Object.values(board?.groups || {}).flat().map(p => p.address));
    const hits = mints.filter(m => index[m]).map(m => ({ mint: m, ...index[m] })).sort((x, y) => Number(y.pulled) - Number(x.pulled) || y.last - x.last);
    const short = `${owner.slice(0, 4)}…${owner.slice(-4)}`;
    if (!hits.length) { out.textContent = `${short} holds none of the ${flagged.length.toLocaleString('en-US')} tokens flagged in the last 24 hours.`; return; }
    const pulled = hits.filter(h => h.pulled).length;
    out.textContent = `${short} holds ${hits.length} of the tokens flagged in the last 24 hours` + (pulled ? `; ${pulled} of their pools had their liquidity pulled.` : '.');
    const when = t => new Date(t).toUTCString().slice(5, 22);
    const ageAt = h => { if (!h.b) return '–'; const m = (h.t - h.b) / 6e4; return m < 60 ? `${Math.round(m)} min` : m < 2880 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)} days`; };
    const status = h => h.pulled ? '<b class="bad">Liquidity pulled</b>' : live.has(h.a) ? 'On the board now' : 'Not on the board now';
    table.innerHTML = '<thead><tr><th>Pool</th><th>Status</th><th class="r">Since first flag</th><th>Last group</th><th>First flagged (UTC)</th><th class="r">Pool age then</th></tr></thead><tbody>' +
      hits.map(h => `<tr><td><a href="./?p=${encodeURIComponent(h.a)}" data-p="${esc(h.a)}">${esc(h.n)}</a><span class="dex">mint ${esc(h.mint.slice(0, 4))}…${esc(h.mint.slice(-4))}</span></td><td>${status(h)}</td><td class="r ${h.pct > 0 ? 'good' : h.pct < 0 ? 'bad' : ''}">${h.pct == null ? '–' : `${h.pct > 0 ? '+' : ''}${h.pct}% after ${h.h}`}</td>` +
        `<td><span class="grp">${sq(h.g)}${esc(GROUPS[h.g] || h.g)}</span></td><td>${when(h.t)}</td><td class="r">${ageAt(h)}</td></tr>`).join('') + '</tbody>';
    table.hidden = false;
  } catch (e) { out.textContent = `Could not read this address from Solana right now (${e.message}). Try again in a minute.`; }
}

$('wallet-form').addEventListener('submit', e => { e.preventDefault(); checkWallet($('wallet-addr').value.trim()); });
$('wallet-connect').addEventListener('click', async () => {
  const w = walletProvider();
  if (!w) { $('wallet-status').textContent = 'No Solana wallet found in this browser. Paste an address instead.'; return; }
  try {
    const { publicKey } = await w.connect();
    const owner = publicKey.toString();
    $('wallet-addr').value = owner;
    checkWallet(owner);
  } catch { $('wallet-status').textContent = 'The wallet did not connect. You can paste the address instead.'; }
});

// a link with ?w=<address> runs the check on load, so a result can be shared
const sharedWallet = new URLSearchParams(location.search).get('w');
if (sharedWallet) { $('wallet-dlg')?.showModal(); $('wallet-addr').value = sharedWallet; checkWallet(sharedWallet.trim()); }
