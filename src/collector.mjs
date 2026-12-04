// One collection cycle: fetch trending + busiest Solana pools, classify, update the track record.
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { cg, mapLimit } from './cg.mjs';
import { mintPrograms } from './solana.mjs';
import { classify, metrics, RULES } from './classify.mjs';
import { applyWallets, tradesPath, walletStats } from './wallets.mjs';
import { addEvents, ageSplit, due, fill, markPulls, pullTimes, summary, tokenIndex, watchPulls, RULES_SINCE } from './track.mjs';
import { historyPoints, appendHistory } from './history.mjs';
import { appendLedger, maybeProve } from './proof.mjs';
import { sendAlerts } from './alerts.mjs';
import { infoPath, chartPath, tokenFacts, holderLine } from './tokens.mjs';
import { addScanToDay, dailyReports, rssFeed } from './report.mjs';

const DATA = process.env.DATA_DIR || 'data';
const SNAP = join(DATA, 'snapshots');
// Full per-cycle snapshots are for local runs; the hosted collector keeps only board + events.
const SNAPSHOTS = process.env.SNAPSHOTS !== '0';
const POOLS = join(DATA, 'pools');
mkdirSync(SNAPSHOTS ? SNAP : DATA, { recursive: true });
mkdirSync(POOLS, { recursive: true });

const readJson = (f, dflt) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : dflt);
function writeJson(f, v) {
  writeFileSync(f + '.tmp', JSON.stringify(v));
  renameSync(f + '.tmp', f);
}

const WALLET_TTL = 15 * 60e3, WALLET_MAX_CALLS = 40;
const TOKEN_TTL = 6 * 3600e3, TOKEN_MAX = 20;  // 2 calls per token
const pages = n => Array.from({ length: n }, (_, i) => i + 1);
const MF = '/onchain/pools/megafilter?networks=solana&reserve_in_usd_min=10000';

export async function runCycle() {
  const now = Date.now();
  const [trendingPages, search, txPages, movePages] = await Promise.all([
    mapLimit(pages(10), 5, p => cg(`/onchain/networks/solana/trending_pools?duration=1h&page=${p}`)),
    cg('/onchain/pools/trending_search?pools=10'),
    mapLimit(pages(10), 5, p => cg(`${MF}&sort=h24_tx_count_desc&page=${p}`)),
    mapLimit(pages(5), 5, p => cg(`${MF}&tx_count_min=200&sort=h1_price_change_percentage_desc&page=${p}`)),
  ]);
  const trending = trendingPages.flatMap(r => r.data || []);
  const universe = [...txPages, ...movePages].flatMap(r => r.data || []);
  const searchedPools = (search.data || []).filter(p => p.id.startsWith('solana_'));
  const searched = new Set(searchedPools.map(p => p.attributes.address));

  const groups = classify(trending, universe, searched);

  // Real-money wallet check for the pools we would call a real crowd or rising (cached 15 min).
  const walletCache = readJson(join(DATA, 'wallets.json'), {});
  const candidates = [...groups.crowd, ...groups.radar].map(p => p.address);
  const stale = candidates.filter(a => !(now - (walletCache[a]?.t || 0) < WALLET_TTL)).slice(0, WALLET_MAX_CALLS);
  await mapLimit(stale, 5, async a => {
    try { walletCache[a] = { t: now, ...walletStats((await cg(tradesPath(a))).data || []) }; }
    catch (e) { console.error('trades', a, e.message); }
  });
  for (const a of Object.keys(walletCache)) if (now - walletCache[a].t > 3600e3) delete walletCache[a];
  applyWallets(groups, new Map(candidates.filter(a => walletCache[a]).map(a => [a, walletCache[a]])));
  writeJson(join(DATA, 'wallets.json'), walletCache);

  // Token facts (holders, 24h holder growth, top-10 share, launchpad) for every grouped pool, cached 6h.
  const tokenCache = readJson(join(DATA, 'tokens.json'), {});
  const grouped = ['crowd', 'radar', 'fewBuyers', 'automated'].flatMap(g => groups[g]);  // crowd first: its claim matters most
  const mints = [...new Set(grouped.map(p => p.token).filter(Boolean))];
  await mapLimit(mints.filter(t => !(now - (tokenCache[t]?.t || 0) < TOKEN_TTL)).slice(0, TOKEN_MAX), 5, async t => {
    try {
      const [info, chart] = await Promise.all([cg(infoPath(t)), cg(chartPath(t)).catch(() => null)]);
      tokenCache[t] = { t: now, ...tokenFacts(info, chart, now) };
    } catch (e) { console.error('token', t, e.message); }
  });
  for (const t of Object.keys(tokenCache)) if (now - tokenCache[t].t > 2 * TOKEN_TTL) delete tokenCache[t];
  writeJson(join(DATA, 'tokens.json'), tokenCache);
  for (const p of grouped) if (tokenCache[p.token]) p.holders = holderLine(tokenCache[p.token]);

  // Track record also follows the plain top-50 trending list, as a baseline to compare against.
  const baseline = trending.slice(0, 50).map(metrics).filter(m => !m.major);

  // Share of liquidity locked or burned, read when a pool is flagged (the trending lists leave it out).
  // Recorded with each flag so the track record can test it forward against liquidity pulls.
  const lockTargets = [...grouped, ...baseline];
  const lockAddrs = [...new Set(lockTargets.map(p => p.address))], locked = new Map();
  const lockBatches = [];
  for (let i = 0; i < lockAddrs.length; i += 30) lockBatches.push(lockAddrs.slice(i, i + 30));
  const lockPages = await mapLimit(lockBatches, 3, b => cg(`/onchain/networks/solana/pools/multi/${b.join(',')}`).catch(() => ({ data: [] })));
  for (const p of lockPages.flatMap(r => r.data || []))
    if (p.attributes.locked_liquidity_percentage != null) locked.set(p.attributes.address, Number(p.attributes.locked_liquidity_percentage));
  for (const p of lockTargets) if (locked.has(p.address)) p.locked = locked.get(p.address);
  const events = readJson(join(DATA, 'events.json'), []);

  // checkpoint price per pool; a pool whose liquidity is gone counts as 0 (a full loss), never skipped
  const prices = new Map();
  const priceOf = m => (m.priceUsd > 0 ? (m.liq < RULES.minLiq ? 0 : m.priceUsd) : null);
  const liqs = new Map();  // liquidity now, for the time-to-pull watch
  for (const p of [...trending, ...universe]) {
    const m = metrics(p), v = priceOf(m);
    if (v != null && !prices.has(m.address)) prices.set(m.address, v);
    if (!liqs.has(m.address)) liqs.set(m.address, m.liq);
  }
  const missing = [...new Set([...due(events, now), ...watchPulls(events, now)])].filter(a => !prices.has(a));
  const batches = [];
  for (let i = 0; i < missing.length; i += 30) batches.push(missing.slice(i, i + 30));
  const multi = await mapLimit(batches, 3, b => cg(`/onchain/networks/solana/pools/multi/${b.join(',')}`).catch(() => ({ data: [] })));
  for (const p of multi.flatMap(r => r.data || [])) {
    const m = metrics(p), v = priceOf(m);
    if (v != null) prices.set(m.address, v);
    liqs.set(m.address, m.liq);
  }

  fill(events, now, prices);

  // flags logged before the token mint was stored: look it up (it never changes), a few batches per scan
  const noToken = [...new Set(events.filter(e => !e.token && now - e.t < 7 * 864e5).map(e => e.address))].slice(0, 90);
  const mintOf = new Map();
  for (const p of [...trending, ...universe]) { const m = metrics(p); if (m.token) mintOf.set(m.address, m.token); }
  const needMint = noToken.filter(a => !mintOf.has(a)), mintBatches = [];
  for (let i = 0; i < needMint.length; i += 30) mintBatches.push(needMint.slice(i, i + 30));
  for (const r of await mapLimit(mintBatches, 3, b => cg(`/onchain/networks/solana/pools/multi/${b.join(',')}`).catch(() => ({ data: [] }))))
    for (const p of r.data || []) { const m = metrics(p); if (m.token) mintOf.set(m.address, m.token); }
  for (const e of events) if (!e.token && mintOf.has(e.address)) e.token = mintOf.get(e.address);
  markPulls(events, now, liqs, RULES.minLiq);
  const ledgerFile = join(DATA, 'ledger.jsonl');
  // first run with a ledger: seed it with every flag logged so far, in order
  if (!existsSync(ledgerFile)) appendLedger(ledgerFile, events);
  const before = events.length;
  addEvents(events, { ...groups, trendingTop50: baseline }, now);
  appendLedger(ledgerFile, events.slice(before));
  await sendAlerts(events.slice(before).filter(e => e.group !== 'trendingTop50'));
  const proofs = readJson(join(DATA, 'proofs.json'), []);
  if (await maybeProve({ ledgerFile, proofs, now })) writeJson(join(DATA, 'proofs.json'), proofs);

  const board = {
    updatedAt: new Date(now).toISOString(),
    since: events.length ? new Date(Math.min(...events.map(e => e.t))).toISOString() : null,
    scanned: { trending: trending.length, screener: universe.length },
    searched: searchedPools.map(p => ({ name: p.attributes.name, address: p.attributes.address })),
    groups,
    // how the plain top 50 trending list splits right now (majors excluded)
    top50: (() => {
      const g = new Map(Object.entries(groups).flatMap(([k, v]) => v.map(p => [p.address, k])));
      const c = { total: baseline.length };
      for (const m of baseline) { const k = g.get(m.address) || 'none'; c[k] = (c[k] || 0) + 1; }
      return c;
    })(),
    track: summary(events),
    ageSplit: ageSplit(events),
    pulls: pullTimes(events),
    rulesSince: new Date(RULES_SINCE).toISOString(),
    proofs: proofs.slice(-48),
    calls: gradedCalls(events, proofs),
  };
  // Per-pool history (last 48h) for the detail view: rank, buyers, sellers, group, price.
  const points = historyPoints(trending, groups, now);
  for (const [address, pt] of points) {
    const f = join(POOLS, address + '.json');
    const h = appendHistory(readJson(f, null), pt, now);
    const g = grouped.find(p => p.address === address);
    h.token = g?.token ? { address: g.token, ...tokenCache[g.token] } : readJson(f, null)?.token;
    h.wallets = walletCache[address] || null;
    h.born ??= g?.born ?? null;
    h.priceSol = g?.priceSol ?? h.priceSol ?? null;
    writeJson(f, h);
  }
  // token index for the wallet check on the page: last 24h of flags, plus each mint's token program
  const index = tokenIndex(events, now, 1), mintCache = readJson(join(DATA, 'mints.json'), {});
  const unknown = Object.keys(index).filter(m => !mintCache[m]).slice(0, 3000);
  if (unknown.length) {
    try { Object.assign(mintCache, await mintPrograms(unknown)); } catch (e) { console.error('mint programs', e.message); }
  }
  for (const m of Object.keys(mintCache)) if (!index[m]) delete mintCache[m];
  for (const [m, x] of Object.entries(index)) if (mintCache[m]) x.p = mintCache[m];
  writeJson(join(DATA, 'mints.json'), mintCache);
  writeJson(join(POOLS, '_tokens.json'), index);
  for (const f of readdirSync(POOLS)) {
    if (!f.endsWith('.json') || f.startsWith('_') || points.has(f.slice(0, -5))) continue;
    const h = readJson(join(POOLS, f), null);
    if (!h || now - h.points.at(-1)[0] > 48 * 3600e3) rmSync(join(POOLS, f), { force: true });
  }

  // daily report pages + RSS
  const days = addScanToDay(readJson(join(DATA, 'days.json'), {}), board, now);
  writeJson(join(DATA, 'days.json'), days);
  const reports = dailyReports(events, proofs, days, now);
  mkdirSync(join(DATA, 'reports'), { recursive: true });
  for (const r of reports) writeJson(join(DATA, 'reports', r.date + '.json'), r);
  writeJson(join(DATA, 'reports', 'index.json'), reports.map(r => ({ date: r.date, final: r.final, text: r.text })));
  writeFileSync(join(DATA, 'feed.xml'), rssFeed(reports, (process.env.SITE_URL || '').replace(/\/$/, '')));

  writeJson(join(DATA, 'events.json'), events);
  writeJson(join(DATA, 'board.json'), board);
  if (SNAPSHOTS) writeJson(join(SNAP, board.updatedAt.replace(/[:.]/g, '-') + '.json'), { updatedAt: board.updatedAt, groups });
  return board;
}

// "Called, then graded": recent flags that have reached a checkpoint, each with the first proof
// that covers its ledger line (line i of ledger.jsonl is events[i]), so anyone can see it was
// committed on Solana before it was graded.
function gradedCalls(events, proofs, max = 60) {
  const out = [];
  for (let i = events.length - 1; i >= 0 && out.length < max; i--) {
    const e = events[i];
    if (e.group === 'trendingTop50' || e.at['1h'] == null) continue;
    const p = proofs.find(p => p.signature && p.lines > i);
    out.push({ line: i + 1, group: e.group, name: e.name, address: e.address, t: e.t, price: e.price, at: e.at,
      proof: p ? { at: p.at, signature: p.signature, cluster: p.cluster } : null });
  }
  return out;
}

export const loadBoard = () => readJson(join(DATA, 'board.json'), null);
