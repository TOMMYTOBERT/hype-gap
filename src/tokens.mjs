// Token facts for the pool page and the daily report: holder count, holder growth over 24h,
// top-10 share and launchpad status. Supporting detail only: in the 4 Dec test these did not
// separate the groups on their own, so they never decide a group.
const num = v => (v == null || v === '' ? null : Number(v));

export const infoPath = t => `/onchain/networks/solana/tokens/${t}/info`;
export const chartPath = t => `/onchain/networks/solana/tokens/${t}/holders_chart?days=7`;

export function tokenFacts(info, chart, now) {
  const a = info?.data?.attributes || {};
  const pts = (chart?.data?.attributes?.token_holders_list || []).map(([t, n]) => [Date.parse(t), Number(n)]);
  // holders ~24h ago = the last chart point at least 24h old; none if GeckoTerminal started tracking later
  const ago = pts.filter(([t]) => t <= now - 24 * 3600e3).at(-1);
  const holders = num(a.holders?.count) ?? pts.at(-1)?.[1] ?? null;
  const lp = a.launchpad_details;
  return {
    holders,
    holders24hAgo: ago ? ago[1] : null,
    trackedSince: pts.length ? pts[0][0] : null,
    top10Pct: num(a.holders?.distribution_percentage?.top_10),
    launchpad: lp ? (lp.completed ? 'graduated' : `${Math.round(num(lp.graduation_percentage) || 0)}% to graduation`) : null,
    categories: (a.categories || []).slice(0, 3),
  };
}

// "holders +89% in 24h" style line, or null
export function holderLine(f) {
  if (!f?.holders) return null;
  if (f.holders24hAgo > 0) {
    const g = (f.holders / f.holders24hAgo - 1) * 100;
    return `${f.holders.toLocaleString('en-US')} holders, ${g >= 0 ? '+' : '−'}${Math.abs(g).toFixed(0)}% in 24h`;
  }
  return `${f.holders.toLocaleString('en-US')} holders, tracked for under a day`;
}
