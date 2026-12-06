import test from 'node:test';
import assert from 'node:assert/strict';
import { addEvents, due, fill, summary, ageSplit, markPulls, movedToCheck, pullTimes, tokenIndex, watchPulls } from '../src/track.mjs';

const H = 3600e3;
test('events are logged once per 24h, filled at checkpoints, summarised', () => {
  const ev = [];
  const groups = { crowd: [{ address: 'A', name: 'A', priceUsd: 1 }, { address: 'B', name: 'B', priceUsd: 2 }] };
  assert.equal(addEvents(ev, groups, 0), 2);
  assert.equal(addEvents(ev, groups, H), 0);                   // no re-flag within 24h
  assert.deepEqual([...due(ev, 0.5 * H)], []);
  assert.deepEqual([...due(ev, H)].sort(), ['A', 'B']);
  fill(ev, H, new Map([['A', 1.5], ['B', 1]]));
  fill(ev, 9 * H, new Map([['A', 3]]));                        // 6h checkpoint missed (past 2h grace)
  const s = summary(ev, 0).crowd;
  assert.equal(s.flagged, 2);
  assert.equal(s.horizons['1h'].n, 2);
  assert.equal(s.horizons['1h'].medianPct, 0);                 // +50% and -50%
  assert.equal(s.horizons['1h'].upShare, 0.5);
  assert.equal(s.horizons['6h'], undefined);
});

import { historyPoints, appendHistory } from '../src/history.mjs';
test('history keeps 48h and records group + rank', () => {
  const pool = (name, addr) => ({ attributes: { address: addr, name, base_token_price_usd: '1', reserve_in_usd: '5000', volume_usd: { h1: '1' }, transactions: { h1: { buyers: 3, sellers: 2 } } } });
  const pts = historyPoints([pool('X / SOL', 'x'), pool('SOL / USDC', 's')], { crowd: [{ address: 'x' }], radar: [] }, 100 * H);
  assert.deepEqual([...pts.keys()], ['x']);
  assert.deepEqual(pts.get('x').pt, [100 * H, 1, 3, 2, 'crowd', 1, 5000]);
  const h = appendHistory({ points: [[10 * H], [60 * H]] }, pts.get('x'), 100 * H);
  assert.equal(h.points.length, 2);   // the 10h point is older than 48h
});

test('summary: first flag per pool, dead pools as losses, ranges', async () => {
  const { summary, medianRange, wilson } = await import('../src/track.mjs');
  const ev = (a, p1) => ({ group: 'crowd', address: a, t: 0, price: 1, at: { '1h': p1 } });
  const events = [ev('a', 2), ev('a', 9), ev('b', 0), ...Array.from({ length: 20 }, (_, i) => ev('x' + i, 1 + i / 100))];
  const s = summary(events, 0).crowd;
  assert.equal(s.flagged, 23);
  assert.equal(s.horizons['1h'].n, 22);          // the second flag of 'a' is ignored
  assert.equal(s.horizons['1h'].dead, 1);
  assert.ok(Math.abs(s.horizons['1h'].fell50 - 1 / 22) < 1e-9);
  const h = s.horizons['1h'];
  assert.ok(h.lo <= h.medianPct && h.medianPct <= h.hi);
  assert.deepEqual(medianRange([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).map(Number), [2, 9]);
  const [lo, hi] = wilson(5, 50);
  assert.ok(lo > 0.04 && lo < 0.05 && hi > 0.21 && hi < 0.22);
});

test('ageSplit counts each pool once and splits liquidity pulls by pool age', () => {
  const t = Date.parse('2026-12-05T00:00Z'), hr = 3600e3;
  const ev = [
    { group: 'crowd', address: 'A', t, born: t - 10 * 60e3, locked: 0, price: 1, at: { '1h': 0 } },        // new, unlocked, pulled
    { group: 'radar', address: 'A', t: t + 1, born: t - 10 * 60e3, price: 1, at: { '1h': 0 } }, // same pool again: ignored
    { group: 'crowd', address: 'B', t, born: t - 30 * 60e3, locked: 100, price: 1, at: { '1h': 1.2 } },       // new, survived
    { group: 'fewBuyers', address: 'C', t, born: t - 48 * hr, price: 1, at: { '1h': 0.9 } },     // older
    { group: 'fewBuyers', address: 'D', t, price: 1, at: { '1h': 0 } },                          // no age: skipped
  ];
  assert.deepEqual(ageSplit(ev, 0)['1h'], { new: { n: 2, pulled: 1 }, older: { n: 1, pulled: 0 }, newLocked: { n: 1, pulled: 0 }, newUnlocked: { n: 1, pulled: 1 } });
});

test('moved pools (token trades elsewhere) are checked once and never count as pulled', () => {
  const t = Date.parse('2026-12-05T00:00Z'), m = 60e3;
  const ev = [
    { group: 'crowd', address: 'A', token: 'MA', t, born: t - 10 * m, price: 1, at: { '1h': 0 } },   // emptied
    { group: 'crowd', address: 'B', token: 'MB', t, born: t - 10 * m, price: 1, at: { '1h': 0 } },   // emptied
    { group: 'crowd', address: 'C', token: 'MC', t, born: t - 10 * m, price: 1, at: { '1h': 1 } },   // alive: not checked
  ];
  assert.deepEqual([...movedToCheck(ev, t + 2 * 3600e3).keys()], ['MA', 'MB']);
  ev[0].moved = true; ev[1].moved = false;
  assert.equal(movedToCheck(ev, t + 2 * 3600e3).size, 0);
  assert.deepEqual(ageSplit(ev, 0)['1h'].new, { n: 2, pulled: 1 });
  const idx = tokenIndex(ev, t + 2 * 3600e3);
  assert.equal(idx.MA.pulled, false);
  assert.equal(idx.MB.pulled, true);
});

test('time to pull: first scan under $1k within 2h of a flag, median minutes', () => {
  const t = Date.parse('2026-12-05T00:00Z'), m = 60e3;
  const ev = [
    { group: 'crowd', address: 'A', t, born: t - 20 * m, price: 1, at: {} },
    { group: 'radar', address: 'B', t, born: t - 40 * m, price: 1, at: {} },
    { group: 'automated', address: 'C', t, price: 1, at: {} },
    { group: 'crowd', address: 'D', t, born: t - 120 * m, price: 1, at: {} },  // 2h old when flagged: not new
  ];
  assert.deepEqual([...watchPulls(ev, t + 5 * m)], ['A', 'B', 'C', 'D']);
  markPulls(ev, t + 10 * m, new Map([['A', 50], ['B', 5000], ['D', 0]]));
  markPulls(ev, t + 30 * m, new Map([['A', 0], ['B', 10]]));          // A keeps its first time
  markPulls(ev, t + 3 * 3600e3, new Map([['C', 0]]));                  // past the 2h watch: ignored
  assert.equal(ev[0].pulledAt, t + 10 * m);
  assert.equal(ev[2].pulledAt, undefined);
  assert.deepEqual(pullTimes(ev), { watched: 4, pulled: 3, afterFlagMin: 10, afterBirthMin: 70, newPulled: 2, newAfterBirthMin: 50 });
});

test('tokenIndex: one entry per mint, latest pool, pulled if any flag lost its liquidity', () => {
  const t = Date.parse('2026-12-05T00:00Z'), H = 3600e3;
  const ev = [
    { group: 'crowd', address: 'P1', token: 'M', name: 'X / SOL', t, born: t - 600e3, price: 2, at: { '1h': 1 } },
    { group: 'automated', address: 'P2', token: 'M', name: 'X / SOL', t: t + H, price: 1, at: { '1h': 0 } },
    { group: 'fewBuyers', address: 'P3', token: 'N', name: 'Y / SOL', t: t - 8 * 864e5, price: 1, at: {} },  // older than 7 days
    { group: 'radar', address: 'P4', name: 'no mint', t, price: 1, at: {} },
  ];
  const idx = tokenIndex(ev, t + 2 * H);
  assert.deepEqual(Object.keys(idx), ['M']);
  assert.deepEqual(idx.M, { a: 'P2', n: 'X / SOL', g: 'automated', t, last: t + H, b: t - 600e3, pulled: true, h: '1h', pct: -50 });
});
