// Compact per-pool time series: one point per cycle, kept for 48 hours.
import { metrics } from './classify.mjs';

export const KEEP_MS = 48 * 3600e3;
// point = [time, trendingRank|null, buyers1h, sellers1h, group|null, priceUsd, liquidityUsd]

export function historyPoints(trending, groups, now) {
  const groupOf = new Map();
  for (const [g, items] of Object.entries(groups)) for (const it of items) groupOf.set(it.address, g);
  const out = new Map();
  trending.forEach((pool, i) => {
    const m = metrics(pool);
    if (m.major || out.has(m.address)) return;
    out.set(m.address, { name: m.name, dex: m.dex, pt: [now, i + 1, m.buyers, m.sellers, groupOf.get(m.address) ?? null, m.priceUsd, Math.round(m.liq)] });
  });
  for (const it of groups.radar || [])
    if (!out.has(it.address))
      out.set(it.address, { name: it.name, dex: it.dex, pt: [now, null, it.buyers, it.sellers, 'radar', it.priceUsd, Math.round(it.liq)] });
  return out;
}

export function appendHistory(prev, { name, dex, pt }, now) {
  const points = (prev?.points || []).filter(p => now - p[0] <= KEEP_MS);
  points.push(pt);
  return { name, dex, points };
}
