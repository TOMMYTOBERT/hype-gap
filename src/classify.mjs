// Splits Solana pools into "is this trend real?" groups, using only numbers
// that come straight from Coingecko / GeckoTerminal pool data.

// Base tokens that are not "trends" (majors, stables, liquid staking).
// shortcut: symbol match, not mint address; upgrade to a mint allow-list if a meme reuses a ticker.
const MAJORS = new Set(['SOL', 'WSOL', 'USDC', 'USDT', 'USDS', 'USD1', 'PYUSD', 'USDG', 'USDE', 'FDUSD', 'EURC', 'WBTC', 'CBBTC', 'WETH', 'ETH',
  'JITOSOL', 'MSOL', 'BSOL', 'JUPSOL', 'INF', 'BNSOL', 'DSOL', 'HSOL', 'VSOL', 'STSOL']);

// Thresholds. Every label shown in the UI says which of these numbers triggered it.
export const RULES = {
  minLiq: 1_000,           // pools under $1k liquidity are dead or broken data: skipped everywhere
  fewBuyersMax: 75,        // trending but under 75 buyers in the last hour
  fewBuyersTopRank: 50,    // ...and in the top 50 of the trending list
  crowdBuyersMin: 200,     // a "real crowd" needs 200+ distinct buyers in the last hour
  crowdRatioMin: 1.2,      // ...and at least 1.2 buyers per seller
  radarBuyersMin: 100,     // under-the-radar pools need 100+ buyers in the last hour
  radarAccelMin: 1.5,      // ...and buys this hour at least 1.5x the 6h hourly average
  radarLiqMin: 10_000,     // ...and at least $10k liquidity
  botVolToLiq: 10,         // 1h volume over 10x the pool's liquidity
  botMinTrades: 500,       // mirror-trading check only for busy pools
  botMaxAvgTrade: 25,      // ...with an average trade under $25
  botMirror: 0.05,         // ...and buyers vs sellers within 5% of each other
};

const num = v => (v == null || v === '' ? 0 : Number(v));

export function baseSymbol(name) {
  return String(name || '').split(' / ')[0].trim().toUpperCase();
}

// Turn one raw pool object (JSON:API "data" item) into the metrics we use.
export function metrics(pool) {
  const a = pool.attributes;
  const h1 = a.transactions?.h1 || {};
  const h6 = a.transactions?.h6 || {};
  const trades = num(h1.buys) + num(h1.sells);
  const vol = num(a.volume_usd?.h1);
  const liq = num(a.reserve_in_usd);
  const buyers = num(h1.buyers), sellers = num(h1.sellers);
  const h6HourlyBuys = num(h6.buys) / 6;
  return {
    address: a.address,
    name: a.name,
    dex: pool.relationships?.dex?.data?.id || null,
    token: pool.relationships?.base_token?.data?.id?.replace(/^solana_/, '') || null,
    priceUsd: num(a.base_token_price_usd),
    priceSol: num(a.base_token_price_native_currency),
    born: Date.parse(a.pool_created_at) || null,  // pool creation time: under 1h old was the strongest sign of a liquidity pull
    fdv: num(a.fdv_usd),
    liq, vol, trades, buyers, sellers,
    buys: num(h1.buys), sells: num(h1.sells),
    avgTrade: trades ? vol / trades : 0,
    perBuyer: buyers ? num(a.volume_usd?.h1) / buyers : 0,
    // buys this hour vs the average hour of the last 6 (counts add up, unique buyers don't)
    accel: h6HourlyBuys > 0 ? num(h1.buys) / h6HourlyBuys : null,
    priceChangeH1: a.price_change_percentage?.h1 != null ? num(a.price_change_percentage.h1) : null,
    major: MAJORS.has(baseSymbol(a.name)),
  };
}

// Why a pool looks automated (null if it doesn't).
export function botReason(m, r = RULES) {
  if (m.liq > 0 && m.vol > r.botVolToLiq * m.liq)
    return `1h volume is ${m.vol / m.liq > 1000 ? 'over 1,000' : (m.vol / m.liq).toFixed(0)}x its liquidity`;
  const total = m.buyers + m.sellers;
  if (m.trades >= r.botMinTrades && m.avgTrade < r.botMaxAvgTrade && total > 0 &&
      Math.abs(m.buyers - m.sellers) / total < r.botMirror)
    return `${m.buyers} buyers vs ${m.sellers} sellers at ~$${m.avgTrade.toFixed(0)} per trade`;
  return null;
}

// trending: array of raw pools in trending order (rank = index + 1)
// universe: raw pools from the screener (busiest pools), may overlap with trending
// searched: Set of pool addresses currently in GeckoTerminal's trending *search*
export function classify(trending, universe, searched = new Set(), r = RULES) {
  const groups = { fewBuyers: [], automated: [], crowd: [], radar: [] };
  const seen = new Set();

  trending.forEach((pool, i) => {
    const m = metrics(pool);
    if (seen.has(m.address)) return;
    seen.add(m.address);
    if (m.major || m.liq < r.minLiq) return;
    const item = { ...m, rank: i + 1, searched: searched.has(m.address) };
    const bot = botReason(m, r);
    if (bot) groups.automated.push({ ...item, why: bot });
    else if (m.buyers < r.fewBuyersMax && item.rank <= r.fewBuyersTopRank)
      groups.fewBuyers.push({ ...item, why: `Only ${m.buyers} buyers, ~$${Math.round(m.perBuyer).toLocaleString('en-US')} of volume each` });
    else if (m.buyers >= r.crowdBuyersMin && m.buyers >= r.crowdRatioMin * m.sellers)
      groups.crowd.push({ ...item, why: m.sellers ? `${(m.buyers / m.sellers).toFixed(1)}x more buyers than sellers` : 'No sellers in the last hour' });
  });

  for (const pool of universe) {
    const m = metrics(pool);
    if (seen.has(m.address)) continue;
    seen.add(m.address);
    // liquidity above the token's whole valuation = broken pool data, skip it
    if (m.major || m.liq < r.radarLiqMin || (m.fdv > 0 && m.liq > m.fdv) || botReason(m, r)) continue;
    if (m.buyers >= r.radarBuyersMin && m.buyers > m.sellers && m.accel != null && m.accel >= r.radarAccelMin)
      groups.radar.push({ ...m, rank: null, searched: searched.has(m.address),
        why: `Buys at ${m.accel.toFixed(1)}x their 6-hour average` });
  }

  groups.fewBuyers.sort((x, y) => x.rank - y.rank);
  groups.automated.sort((x, y) => x.rank - y.rank);
  groups.crowd.sort((x, y) => y.buyers - x.buyers);
  groups.radar.sort((x, y) => y.accel - x.accel);
  return groups;
}
