// Track record: every time a pool first lands in a group we store its price,
// then read the price again 1h, 6h and 24h later. Nothing is estimated:
// a checkpoint we could not price in time stays empty and is not counted.

// Flags made before the current rules (the real-money wallet check went live at this moment) stay in
// the ledger, but are left out of the medians so one track record never mixes two rule sets.
export const RULES_SINCE = Date.parse('2026-12-04T10:22:00Z');

export const HORIZONS = { '1h': 3600e3, '6h': 6 * 3600e3, '24h': 24 * 3600e3 };
const GRACE = 2 * 3600e3;          // a checkpoint may be filled up to 2h late, then it's skipped
const REFLAG_AFTER = 24 * 3600e3;  // the same pool in the same group counts again only after 24h

export function addEvents(events, groups, now) {
  const last = new Map();
  for (const e of events) {
    const k = e.group + ':' + e.address;
    if (!last.has(k) || last.get(k) < e.t) last.set(k, e.t);
  }
  let added = 0;
  for (const [group, items] of Object.entries(groups)) {
    for (const it of items) {
      const k = group + ':' + it.address;
      if (!(it.priceUsd > 0) || (last.has(k) && now - last.get(k) < REFLAG_AFTER)) continue;
      events.push({ group, address: it.address, name: it.name, t: now, price: it.priceUsd, at: {},
        ...(it.born ? { born: it.born } : {}), ...(it.locked != null ? { locked: it.locked } : {}), ...(it.token ? { token: it.token } : {}) });
      last.set(k, now);
      added++;
    }
  }
  return added;
}

// Addresses that have a checkpoint due now and still unfilled.
export function due(events, now) {
  const out = new Set();
  for (const e of events)
    for (const [h, ms] of Object.entries(HORIZONS))
      if (e.at[h] == null && now >= e.t + ms && now <= e.t + ms + GRACE) out.add(e.address);
  return out;
}

export function fill(events, now, prices) {
  let n = 0;
  for (const e of events)
    for (const [h, ms] of Object.entries(HORIZONS))
      if (e.at[h] == null && now >= e.t + ms && now <= e.t + ms + GRACE && prices.get(e.address) >= 0) {
        e.at[h] = prices.get(e.address);
        n++;
      }
  return n;
}

const median = s => (s.length % 2 ? s[s.length >> 1] : (s[(s.length >> 1) - 1] + s[s.length >> 1]) / 2);

// 95% range for the median without assuming a distribution: the order statistics
// at ranks n/2 ± 0.98·√n of the sorted sample (normal approximation to the binomial).
export function medianRange(sorted) {
  const n = sorted.length, d = 0.98 * Math.sqrt(n);
  // ranks (1-based) round(n/2 - d) and round(1 + n/2 + d); n=10 gives the 2nd and 9th values
  return [sorted[Math.max(0, Math.round(n / 2 - d) - 1)], sorted[Math.min(n - 1, Math.round(1 + n / 2 + d) - 1)]];
}

// 95% Wilson interval for a share k/n.
export function wilson(k, n, z = 1.96) {
  const p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

// Per group and horizon: median % change with its 95% range, share that went up, share that fell 50%+.
// Liquidity pulls by pool age. Each pool counts once (its first flag in any group); "new" means
// under 1h old when flagged. A pull is a checkpoint where the pool's liquidity was under $1k.
export const NEW_POOL = 3600e3;
export const LOCKED = 90;  // % of liquidity locked or burned
export function ageSplit(events, since = RULES_SINCE) {
  const out = {}, seen = new Set();
  for (const e of events) {
    if (e.t < since || e.born == null || e.moved || seen.has(e.address)) continue;
    seen.add(e.address);
    const k = e.t - e.born < NEW_POOL ? 'new' : 'older';
    for (const h of Object.keys(HORIZONS)) {
      if (e.at[h] == null) continue;
      const o = (out[h] ??= { new: { n: 0, pulled: 0 }, older: { n: 0, pulled: 0 }, newLocked: { n: 0, pulled: 0 }, newUnlocked: { n: 0, pulled: 0 } });
      // new pools also split by the share of liquidity locked or burned when flagged (recorded from 4 Dec 14:40 UTC)
      const keys = [k, ...(k === 'new' && e.locked != null ? [e.locked >= LOCKED ? 'newLocked' : 'newUnlocked'] : [])];
      for (const key of keys) { o[key].n++; if (e.at[h] === 0) o[key].pulled++; }
    }
  }
  return out;
}

// Only a pool's first flag in a group counts, so one pool that keeps re-entering cannot dominate.
// A pool whose liquidity vanished was priced at 0 (-100%), so dead pools count as losses.
export function summary(events, since = RULES_SINCE) {
  const out = {}, seen = new Set();
  for (const e of events) {
    if (e.t < since || e.moved) continue;
    const g = (out[e.group] ??= { flagged: 0, horizons: {} });
    g.flagged++;
    const k = e.group + ':' + e.address;
    if (seen.has(k)) continue;
    seen.add(k);
    for (const h of Object.keys(HORIZONS)) {
      if (e.at[h] == null) continue;
      (g.horizons[h] ??= []).push((e.at[h] / e.price - 1) * 100);
    }
  }
  for (const g of Object.values(out))
    for (const [h, xs] of Object.entries(g.horizons)) {
      const s = xs.sort((a, b) => a - b), n = s.length, fell = s.filter(x => x <= -50).length;
      const [lo, hi] = medianRange(s), [fLo, fHi] = wilson(fell, n);
      g.horizons[h] = { n, medianPct: median(s), lo, hi, upShare: s.filter(x => x > 0).length / n,
        fell50: fell / n, fell50Lo: fLo, fell50Hi: fHi, dead: s.filter(x => x === -100).length };
    }
  return out;
}

// Time to pull: for 2 hours after a flag, every scan checks the pool's liquidity and records the first
// scan where it is under $1k. Times are as precise as the scan interval (5 or 10 minutes).
export const PULL_SINCE = Date.parse('2026-12-04T18:00:00Z');
export const PULL_WATCH = 2 * 3600e3;
export const watchPulls = (events, now) =>
  new Set(events.filter(e => e.t >= PULL_SINCE && e.pulledAt == null && now - e.t <= PULL_WATCH).map(e => e.address));

export function markPulls(events, now, liq, minLiq = 1000) {
  let n = 0;
  for (const e of events)
    if (e.t >= PULL_SINCE && e.pulledAt == null && now - e.t <= PULL_WATCH && liq.has(e.address) && liq.get(e.address) < minLiq) { e.pulledAt = now; n++; }
  return n;
}

// A pool can empty because its token moved on: a launchpad graduation or a migration to a new pool.
// That is not a pull. The collector looks up each emptied pool's token once and stores `moved`
// (true when another pool of the token holds $1k+); moved pools are left out of every count.
const emptied = e => e.pulledAt != null || Object.values(e.at).some(v => v === 0);
export function movedToCheck(events, now, days = 7) {
  const out = new Map();
  for (const e of events)
    if (e.moved == null && e.token && now - e.t <= days * 864e5 && emptied(e)) (out.get(e.token) ?? out.set(e.token, []).get(e.token)).push(e);
  return out;  // mint -> emptied events not yet checked
}

// Per pool (first flag), minutes from flag to pull and from pool creation to pull.
export function pullTimes(events) {
  const seen = new Set(), flag = [], born = [], newBorn = [];
  let watched = 0;
  for (const e of events) {
    if (e.t < PULL_SINCE || e.moved || seen.has(e.address)) continue;
    seen.add(e.address);
    watched++;
    if (e.pulledAt == null) continue;
    flag.push((e.pulledAt - e.t) / 6e4);
    if (e.born) born.push((e.pulledAt - e.born) / 6e4);
    if (e.born && e.t - e.born < NEW_POOL) newBorn.push((e.pulledAt - e.born) / 6e4);  // new when flagged
  }
  const med = xs => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return median(s); };
  return { watched, pulled: flag.length, afterFlagMin: med(flag), afterBirthMin: med(born), newPulled: newBorn.length, newAfterBirthMin: med(newBorn) };
}

// Token index for the wallet check: every token whose pool was flagged in the last `days` days, keyed by
// mint. Keeps the most recently flagged pool, whether any flag of that pool saw its liquidity pulled,
// and the latest checkpoint of its first flag in the window.
export function tokenIndex(events, now, days = 7) {
  const out = {};
  for (const e of events) {
    if (!e.token || now - e.t > days * 864e5) continue;
    const x = (out[e.token] ??= { a: e.address, n: e.name, g: e.group, t: e.t, last: e.t, b: e.born ?? null, pulled: false, h: null, pct: null });
    if (e.t >= x.last) Object.assign(x, { a: e.address, n: e.name, g: e.group, last: e.t, b: e.born ?? x.b });
    if (!e.moved && emptied(e)) x.pulled = true;
    if (e.t <= x.t) {
      x.t = e.t;
      const h = ['24h', '6h', '1h'].find(k => e.at[k] != null);
      if (h) { x.h = h; x.pct = Math.round((e.at[h] / e.price - 1) * 1000) / 10; }
    }
  }
  return out;
}
