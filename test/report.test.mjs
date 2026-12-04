import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenFacts, holderLine } from '../src/tokens.mjs';
import { addScanToDay, dailyReports, rssFeed } from '../src/report.mjs';

const H = 3600e3, T0 = Date.parse('2026-12-05T00:00:00Z');

test('tokenFacts: holder growth only when the chart reaches back 24h', () => {
  const info = { data: { attributes: { holders: { count: 200, distribution_percentage: { top_10: '40.5' } }, launchpad_details: { completed: true }, categories: ['Pump Fun'] } } };
  const chart = { data: { attributes: { token_holders_list: [[new Date(T0 - 30 * H).toISOString(), 90], [new Date(T0 - 25 * H).toISOString(), 100], [new Date(T0 - H).toISOString(), 190]] } } };
  const f = tokenFacts(info, chart, T0);
  assert.equal(f.holders, 200);
  assert.equal(f.holders24hAgo, 100);
  assert.equal(f.top10Pct, 40.5);
  assert.equal(f.launchpad, 'graduated');
  assert.equal(holderLine(f), '200 holders, +100% in 24h');
  const young = tokenFacts(info, { data: { attributes: { token_holders_list: [[new Date(T0 - H).toISOString(), 150]] } } }, T0);
  assert.equal(young.holders24hAgo, null);
  assert.match(holderLine(young), /under a day/);
});

test('daily report: per-day medians, final flag, escaped RSS', () => {
  const ev = (g, t, p24) => ({ group: g, address: g + t, name: `<${g}>`, t, price: 1, at: { '1h': 1, '24h': p24 } });
  const events = [ev('fewBuyers', T0 + H, 0.4), ev('trendingTop50', T0 + 2 * H, 1.1), ev('crowd', T0 + 3 * H, 1.5)];
  const days = addScanToDay({}, { top50: { total: 50, fewBuyers: 20, automated: 5 } }, T0 + H);
  const reports = dailyReports(events, [{ at: new Date(T0 + 5 * H).toISOString(), signature: 'sig', cluster: 'mainnet-beta', lines: 3 }], days, T0 + 3 * 24 * H);
  const r = reports.find(x => x.date === '2026-12-05');
  assert.equal(r.final, true);
  assert.equal(r.flagged, 2);
  assert.equal(r.top50Share, 0.5);
  assert.equal(r.best[0].pct, 50);
  assert.equal(r.worst[0].pct, -60);
  assert.match(r.text, /50% of the top 50/);
  assert.match(r.text, /few-buyer pools −60%/);
  const feed = rssFeed(reports, 'https://x.example');
  assert.match(feed, /<link>https:\/\/x\.example\/report\.html\?d=2026-12-05<\/link>/);
  assert.doesNotMatch(feed, /<fewBuyers>/);
});
