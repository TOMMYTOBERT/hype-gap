import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, botReason, metrics } from '../src/classify.mjs';

const pool = (name, h1, extra = {}) => ({
  attributes: {
    address: name + '_addr', name, base_token_price_usd: '1', reserve_in_usd: extra.liq ?? '100000', fdv_usd: extra.fdv ?? '1000000',
    volume_usd: { h1: extra.vol ?? '10000' }, price_change_percentage: { h1: '2' },
    transactions: { h1, h6: extra.h6 ?? { buys: h1.buys * 6 } },
  },
});

test('few buyers / crowd / automated split', () => {
  const g = classify([
    pool('FEW / SOL', { buys: 40, sells: 30, buyers: 20, sellers: 15 }),
    pool('CROWD / SOL', { buys: 900, sells: 300, buyers: 600, sellers: 200 }),
    pool('EVEN / SOL', { buys: 900, sells: 800, buyers: 300, sellers: 280 }, { vol: '200000' }),  // 1.07 buyers per seller: not a crowd
    pool('BOT / SOL', { buys: 2000, sells: 2000, buyers: 1000, sellers: 1001 }, { vol: '40000' }),
    pool('WASH / SOL', { buys: 50, sells: 50, buyers: 90, sellers: 80 }, { vol: '2000000' }),
    pool('SOL / USDC', { buys: 10, sells: 10, buyers: 5, sellers: 5 }),
  ], []);
  assert.deepEqual(g.fewBuyers.map(x => x.name), ['FEW / SOL']);
  assert.deepEqual(g.crowd.map(x => x.name), ['CROWD / SOL']);
  assert.deepEqual(g.automated.map(x => x.name).sort(), ['BOT / SOL', 'WASH / SOL']);
  assert.equal(g.fewBuyers[0].rank, 1);
});

test('radar: accelerating, not trending, sane liquidity only', () => {
  const hot = { buys: 600, sells: 200, buyers: 300, sellers: 100 };
  const g = classify([pool('TREND / SOL', hot)], [
    pool('TREND / SOL', hot, { h6: { buys: 600 } }),             // already trending -> skip
    pool('RISE / SOL', hot, { h6: { buys: 600 } }),              // 600 vs 100/h avg -> 6x
    pool('FLAT / SOL', hot, { h6: { buys: 3600 } }),             // 1x
    pool('BROKEN / SOL', hot, { h6: { buys: 600 }, liq: '5e9' }), // liquidity > fdv
  ]);
  assert.deepEqual(g.radar.map(x => x.name), ['RISE / SOL']);
  assert.equal(g.radar[0].accel, 6);
});

test('botReason is null for a normal pool', () => {
  assert.equal(botReason(metrics(pool('OK / SOL', { buys: 300, sells: 200, buyers: 150, sellers: 120 }))), null);
});

test('pools under $1k liquidity are skipped (broken data)', () => {
  const g = classify([pool('DEAD / SOL', { buys: 10, sells: 10, buyers: 5, sellers: 5 }, { liq: '0.004' })], []);
  assert.equal(Object.values(g).flat().length, 0);
});
