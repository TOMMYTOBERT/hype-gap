// Daily report: one page per UTC day, written from the same events and proofs as the board,
// plus an RSS feed. A day is final once every flag from it has passed its 24h checkpoint.
import { ageSplit, summary, RULES_SINCE, HORIZONS } from './track.mjs';

const DAY = 24 * 3600e3;
const NAMES = { crowd: 'real-crowd pools', fewBuyers: 'few-buyer pools', automated: 'automated-looking pools', radar: 'rising pools', trendingTop50: 'the trending top 50' };
const pct = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0)}%`;
const fmtDay = d => new Date(d + 'T00:00:00Z').toUTCString().slice(5, 16);

// days: { 'YYYY-MM-DD': { scans, flaggedTop50, top50 } } accumulated by the collector each scan
export function addScanToDay(days, board, now) {
  const d = new Date(now).toISOString().slice(0, 10), t = board.top50 || {};
  const x = (days[d] ??= { scans: 0, flaggedTop50: 0, top50: 0 });
  x.scans++;
  x.flaggedTop50 += (t.fewBuyers || 0) + (t.automated || 0);
  x.top50 += t.total || 0;
  return days;
}

export function dailyReports(events, proofs, days, now) {
  const first = new Date(RULES_SINCE).toISOString().slice(0, 10);
  const out = [];
  for (let start = Date.parse(first + 'T00:00:00Z'); start <= now; start += DAY) {
    const date = new Date(start).toISOString().slice(0, 10);
    const dayEvents = events.filter(e => e.t >= Math.max(start, RULES_SINCE) && e.t < start + DAY);
    const track = summary(dayEvents);
    const final = now > start + DAY + HORIZONS['24h'] + 2 * 3600e3;
    const moves = dayEvents.filter(e => e.group !== 'trendingTop50' && e.at['24h'] != null)
      .map(e => ({ name: e.name, address: e.address, group: e.group, pct: (e.at['24h'] / e.price - 1) * 100 }))
      .sort((a, b) => b.pct - a.pct);
    const proof = proofs.filter(p => p.signature && Date.parse(p.at) < start + DAY + 3600e3).at(-1) || null;
    const scan = days[date];
    out.push({
      date, final, track,
      flagged: dayEvents.filter(e => e.group !== 'trendingTop50').length,
      top50Share: scan?.top50 ? scan.flaggedTop50 / scan.top50 : null,
      scans: scan?.scans || 0,
      best: moves.slice(0, 3), worst: moves.slice(-3).reverse(),
      proof: proof && { at: proof.at, signature: proof.signature, cluster: proof.cluster, lines: proof.lines },
      ages: ageSplit(dayEvents),
      text: reportText(date, track, scan, final, ageSplit(dayEvents)),
    });
  }
  return out;
}

export function reportText(date, track, scan, final, ages = {}) {
  const parts = [];
  if (scan?.top50) parts.push(`On ${fmtDay(date)}, ${Math.round(scan.flaggedTop50 / scan.top50 * 100)}% of the top 50 trending Solana pools had fewer than 75 buyers or looked automated, averaged over ${scan.scans} scan${scan.scans === 1 ? '' : 's'}.`);
  const h = ['24h', '6h', '1h'].find(h => ['fewBuyers', 'trendingTop50'].every(g => track[g]?.horizons[h]?.n));
  if (h) {
    const s = g => { const x = track[g]?.horizons[h]; return x ? `${NAMES[g]} ${pct(x.medianPct)} (n=${x.n}, ${Math.round(x.fell50 * 100)}% fell by half)` : null; };
    parts.push(`${h} after being flagged, the median move was: ` + ['crowd', 'fewBuyers', 'automated', 'trendingTop50'].map(s).filter(Boolean).join('; ') + '.');
  }
  const a = ages['24h'] || ages['1h'], ah = ages['24h'] ? '24h' : '1h';
  if (a?.new.n && a.older.n) parts.push(`By the ${ah} check, ${a.new.pulled} of ${a.new.n} pools that were under 1 hour old when flagged had their liquidity pulled, against ${a.older.pulled} of ${a.older.n} older pools.`);
  if (!final) parts.push('Still collecting: this day is final once every flag has passed its 24h checkpoint.');
  return parts.join(' ');
}

const x = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

export function rssFeed(reports, site = '') {
  const items = reports.filter(r => r.final).reverse().map(r => {
    const link = `${site}/report.html?d=${r.date}`;
    return `<item><title>Hype Gap daily report, ${x(fmtDay(r.date))}</title><link>${x(link)}</link><guid isPermaLink="true">${x(link)}</guid>` +
      `<pubDate>${new Date(Date.parse(r.date) + 2 * DAY).toUTCString()}</pubDate><description>${x(r.text)}</description></item>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Hype Gap: is this Solana trend real?</title><link>${x(site + '/')}</link>` +
    `<description>Daily: how many trending Solana pools have real buyers, and what happened to them after 24 hours. Data provided by CoinGecko / GeckoTerminal.</description>\n${items}\n</channel></rss>\n`;
}
