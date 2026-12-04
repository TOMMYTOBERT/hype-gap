import test from 'node:test';
import assert from 'node:assert/strict';
import { walletStats, walletReason, applyWallets } from '../src/wallets.mjs';

const trade = (w, kind, usd, min) => ({ attributes: { tx_from_address: w, kind, volume_in_usd: String(usd), block_timestamp: new Date(min * 60e3).toISOString() } });
// 10 wallets each buying and selling = a pool trading with itself
const loop = Array.from({ length: 60 }, (_, i) => trade('w' + (Math.floor(i / 2) % 10), i % 2 ? 'buy' : 'sell', 500, i / 30));
// 120 different wallets, mostly buyers
const crowd = Array.from({ length: 120 }, (_, i) => trade('c' + i, i % 4 ? 'buy' : 'sell', 40, i / 20));

test('walletStats counts wallets, sides and span', () => {
  const s = walletStats(loop);
  assert.equal(s.wallets, 10);
  assert.equal(s.both, 10);
  assert.equal(s.minutes, 2);
  assert.equal(walletStats(crowd).wallets, 120);
});

test('walletReason flags self-trading and dust padding, not crowds or thin samples', () => {
  assert.match(walletReason(walletStats(loop)), /Only 10 wallets.*10 of them both/);
  const padded = Array.from({ length: 40 }, (_, i) => trade('p' + (i % 13), 'buy', 20, i * 2));
  assert.match(walletReason(walletStats(padded)), /padded with tiny trades: only 13 wallets/);
  assert.equal(walletReason(walletStats(crowd)), null);
  assert.equal(walletReason(walletStats(loop.slice(0, 10))), null);  // under 30 trades: no verdict
});

test('applyWallets moves contradicted crowd pools to automated', () => {
  const g = { crowd: [{ address: 'A', rank: 5, why: 'x' }, { address: 'B', rank: 2, why: 'y' }], radar: [], automated: [{ address: 'C', rank: 9 }], fewBuyers: [] };
  applyWallets(g, new Map([['A', walletStats(loop)], ['B', walletStats(crowd)]]));
  assert.deepEqual(g.crowd.map(p => p.address), ['B']);
  assert.deepEqual(g.automated.map(p => p.address), ['A', 'C']);
  assert.equal(g.automated[0].demotedFrom, 'crowd');
  assert.match(g.crowd[0].why, /120 wallets traded over \$10/);
});
