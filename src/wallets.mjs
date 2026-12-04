// Real-money wallet check. The pool's own buyer count includes dust trades of a few cents,
// which bots use to pad it. So for every pool we would call "real crowd" or "rising" we read
// its last 300 trades over $10 and count the wallets behind them.
// Live test on 4 Dec 2026: pools that look automated had 10-21 such wallets, every one of them
// both buying and selling; real crowds had 94-179, with different wallets on each side.

export const WALLET_RULES = {
  minUsd: 10,          // a trade counts as real money above $10
  minTrades: 30,       // below this the sample is too thin to judge, so the pool keeps its label
  fewWallets: 30,      // 30 or fewer wallets behind all those trades...
  bothSides: 0.8,      // ...and 80%+ of them both bought and sold = trading with itself
};

export const tradesPath = address =>
  `/onchain/networks/solana/pools/${address}/trades?trade_volume_in_usd_greater_than=${WALLET_RULES.minUsd}`;

// trades: raw `data` items from the trades endpoint
export function walletStats(trades) {
  const by = new Map();
  let first = Infinity, last = -Infinity;
  for (const { attributes: a } of trades) {
    const w = by.get(a.tx_from_address) || { buy: false, sell: false, usd: 0 };
    if (a.kind === 'buy') w.buy = true; else w.sell = true;
    w.usd += Number(a.volume_in_usd) || 0;
    by.set(a.tx_from_address, w);
    const t = Date.parse(a.block_timestamp);
    if (t < first) first = t;
    if (t > last) last = t;
  }
  const ws = [...by.values()], total = ws.reduce((s, w) => s + w.usd, 0);
  const top5 = ws.map(w => w.usd).sort((x, y) => y - x).slice(0, 5).reduce((s, v) => s + v, 0);
  return {
    trades: trades.length,
    wallets: ws.length,
    buyers: ws.filter(w => w.buy).length,
    sellers: ws.filter(w => w.sell).length,
    both: ws.filter(w => w.buy && w.sell).length,
    top5Share: total ? top5 / total : 0,
    minutes: trades.length ? Math.max(1, Math.round((last - first) / 60e3)) : 0,
  };
}

// Why the wallets contradict the pool's buyer count (null if they don't).
export function walletReason(w, r = WALLET_RULES) {
  if (!w || w.trades < r.minTrades || w.wallets > r.fewWallets) return null;
  const span = `${w.trades} trades over $${r.minUsd} in ${w.minutes} min`;
  if (w.both >= r.bothSides * w.wallets) return `Only ${w.wallets} wallets behind ${span}, ${w.both} of them both buying and selling`;
  return `Buyer count padded with tiny trades: only ${w.wallets} wallets behind ${span}`;
}

// Moves crowd / radar pools whose real-money wallets say otherwise into "automated".
// Every pool that was checked keeps its wallet numbers, so the page can show them.
export function applyWallets(groups, stats) {
  for (const g of ['crowd', 'radar']) {
    const keep = [];
    for (const p of groups[g]) {
      const w = stats.get(p.address);
      if (w) p.wallets = w;
      const why = walletReason(w);
      if (why) groups.automated.push({ ...p, why, demotedFrom: g });
      else {
        if (w && w.trades >= WALLET_RULES.minTrades) p.why += `; ${w.wallets} wallets traded over $${WALLET_RULES.minUsd}`;
        keep.push(p);
      }
    }
    groups[g] = keep;
  }
  groups.automated.sort((x, y) => (x.rank ?? 1e9) - (y.rank ?? 1e9));
  return groups;
}
