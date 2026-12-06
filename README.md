# Hype Gap: is this Solana trend real?

**Live: [tommytobert.github.io/hype-gap](https://tommytobert.github.io/hype-gap/)** · **Demo video (2 min): [youtu.be/aIOdOGpUCUg](https://youtu.be/aIOdOGpUCUg)** · Track: **Analytics, Data & Media** · Built for *Long Tail*, the CoinGecko API × Superteam hackathon on Solana.

The trending list is where most memecoin traders look first. Hype Gap checks every trending Solana pool against who is really buying, then keeps a public, forward track record of what happened to each pool it flagged. Every flag is written to Solana before it is graded.

**The finding so far:** the trending list sends traders into pools that are about to be emptied. Of 692 pools that were **under 1 hour old** when we flagged them, **502 (73%) had their liquidity pulled by the 24h check**. Of 220 older pools, 23 (10%). The pulled pools went a median **40 minutes after launch**. Locked liquidity splits the new pools further: with under 90% of their liquidity locked, **60 of 64 (94%)** were pulled; with 90% or more locked, 9 of 57 (16%). It holds in every group, real crowds included. *(Live numbers, 6 Dec 2026 00:57 UTC. The site always shows the current count.)*

![The terminal: live pool list, the selected pool and its risk line](docs/screenshots/01-terminal.png)

## What it does

Every 10 minutes it reads the 200 Solana pools trending on GeckoTerminal this hour, plus 300 busy pools off the list, and sorts each one by the last hour of real trades:

| Group | Rule (last hour) | In plain words |
|---|---|---|
| **Real crowd** | trending, 200+ distinct buyers, at least 1.2 buyers per seller | many different people are buying |
| **Few buyers** | top 50 trending, under 75 buyers | high on the list, but a few wallets move it |
| **Looks automated** | trending, volume over 10x liquidity, or buyers and sellers mirrored in tiny trades | the trading looks fake |
| **Rising, not trending** | off the list, 100+ buyers, more buyers than sellers, buys 1.5x+ the 6-hour average, $10k+ liquidity | buyers are picking up before it trends |

**Wallet check.** Buyer counts include dust trades of a few cents, which bots use to pad them. So every pool headed for *Real crowd* or *Rising* is checked against its last 300 trades over $10. If 30 or fewer wallets are behind them, it moves to *Looks automated*, with the reason shown (for example "Only 11 wallets behind 300 trades over $10 in 12 min, 10 of them both buying and selling").

Then it does what a screener cannot:

1. **A risk line on every pool.** Each pool shows what happened to pools like it that we flagged before. A new pool is compared with new pools whose liquidity was locked the same way (90% or more, or less): *"Under 1 hour old, none of its liquidity locked. Of 64 new pools we flagged with under 90% of their liquidity locked, 60 (94%) had their liquidity pulled by the 24h check. Those pulled went a median 40 min after launch; this one was 40 min old at our last scan."* It is a base rate from our own record, not a prediction, and it turns red when a quarter or more were pulled.
2. **Forward track record** (*Track record* page). Every pool is logged at its price the moment it first enters a group, then priced again 1h, 6h and 24h later, next to the plain trending top 50 as a baseline. Each group shows its median with a 95% range, the share that went up and the share that fell by half. A pool whose liquidity is under $1k at a checkpoint counts as −100% (its last price may still show, but nobody can sell into it). Missed checkpoints are skipped, never estimated.
3. **Called, then graded, on Solana.** Each flag is appended to a public log (`ledger.jsonl`). Every 30 minutes the SHA-256 of that log goes into a memo transaction on Solana mainnet, so every flag is public before its first checkpoint. The track record lists graded flags next to the transaction that covers each one. A button downloads the log, hashes it in the browser, reads the memo from the chain and shows whether they match.
4. **Check your wallet.** *Connect wallet* (Phantom, Solflare or Backpack; read-only, nothing is signed) or paste any address, and see which of its tokens were flagged in the last 24 hours and whether their liquidity was pulled.
5. **History per pool.** 48 hours of a pool's group, buyers vs sellers, trending rank and price, plus what is behind the numbers: pool age, the real-money wallets, holders and 24h holder growth, top-10 share, locked liquidity.
6. **Share cards.** *Save as image* turns the pool-age finding or any pool into a 1200×675 PNG with the numbers, the time and the source on it.
7. **Daily report and RSS.** One paragraph per UTC day with a permanent link (`report.html`), and an RSS feed (`feed.xml`). Optional Telegram alerts for pools that just entered a group.

| Pool page with its risk line | Track record |
|---|---|
| ![Pool page](docs/screenshots/02-pool.png) | ![Track record](docs/screenshots/03-track-record.png) |

![Share card of the pool-age finding](docs/screenshots/04-share-card.png)

## Setup

Requires **Node.js 20.6+**. No npm dependencies.

```bash
git clone https://github.com/TOMMYTOBERT/hype-gap.git && cd hype-gap
cp .env.example .env        # add your CoinGecko Pro API key
npm test                    # 23 tests
npm start                   # http://127.0.0.1:3000, first scan takes ~20 seconds
```

`.env` settings:

| Variable | Needed | What for |
|---|---|---|
| `COINGECKO_API_KEY` | yes | CoinGecko Pro / Analyst key |
| `SOLANA_SECRET_KEY` | no | wallet that writes the proofs. Create one with `node scripts/keygen.mjs` and fund it with ~0.01 SOL (a proof costs 0.000005 SOL) |
| `SOLANA_CLUSTER` | no | `mainnet-beta` (default for hosting) or `devnet` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | no | alert channel |
| `SITE_URL` | no | public address, for links in alerts and the RSS feed (set automatically on GitHub Pages) |
| `PORT`, `HOST`, `CYCLE_MINUTES`, `DATA_DIR`, `PROOF_MINUTES` | no | defaults 3000, 127.0.0.1, 5, `data`, 30 |

### Hosting (GitHub Actions + Pages, no server)

`.github/workflows/collect.yml` runs one scan, keeps the data on a `data` branch and publishes the site to GitHub Pages. GitHub skips many scheduled runs, so each run starts the next one 10 minutes after it began; the schedule only restarts the chain if it ever stops.
1. Repo **Settings → Secrets and variables → Actions**: add secrets `COINGECKO_API_KEY` and `SOLANA_SECRET_KEY` (optional: `TELEGRAM_BOT_TOKEN`, and variables `TELEGRAM_CHAT_ID`, `SOLANA_CLUSTER`).
2. **Settings → Pages → Source: GitHub Actions.**
3. Push to `main` or run the workflow by hand.

Only one place may write proofs: stop the local server before the hosted collector takes over, and copy `data/` to the `data` branch so the ledger continues.

## How the CoinGecko API is used

CoinGecko data decides everything Hype Gap shows. All calls are server-side, and the key never reaches the browser. About 30 calls per scan (including up to 4 for locked liquidity), plus one per crowd or rising pool for the wallet check (cached 15 minutes, at most 40 per scan) and two per new token for token facts (cached 6 hours, at most 20 tokens per scan), plus one per emptied pool to see if its token moved (each pool once, at most 60 per scan).

| Endpoint | Used for |
|---|---|
| `/onchain/networks/solana/trending_pools?duration=1h` (10 pages) | the 200 trending Solana pools and their rank |
| `/onchain/pools/trending_search` | "searched" tag: pools in GeckoTerminal's top searches |
| `/onchain/pools/megafilter?networks=solana` (by 24h tx count, and by 1h price change) | 300 busy pools, to find buyers rising off the trending list |
| `/onchain/networks/solana/pools/multi/{addresses}` | prices for the 1h / 6h / 24h checkpoints, liquidity-pull checks, and the locked-liquidity share of each flagged pool |
| `/onchain/networks/solana/pools/{address}/trades?trade_volume_in_usd_greater_than=10` | wallet check: distinct wallets behind the last 300 real-money trades, and how many traded both ways |
| `/onchain/networks/solana/tokens/{mint}/info` | holder count, top-10 share, launchpad status (cached 6h, never decides a group) |
| `/onchain/networks/solana/tokens/{mint}/holders_chart?days=7` | holder growth over the last 24h |
| `/onchain/networks/solana/tokens/{mint}/pools` | once per emptied pool: does the token trade in another pool now (graduated or migrated, so not a pull) |

Per pool: last-hour `buys`, `sells`, `buyers`, `sellers`, `volume_usd`, `reserve_in_usd`, `fdv_usd`, `price_change_percentage`, `pool_created_at`, and the 6-hour buy count.

## How Solana is used

- **Onchain data:** every pool, trade and buyer count is Solana DEX activity (PumpSwap, Raydium, Meteora, Orca and more).
- **A Solana program call every 30 minutes:** the collector signs a transaction to the SPL Memo program (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) holding `hypegap:v1 ledger sha256=<hash> lines=<n> bytes=<b>`. Built without dependencies: ed25519 from `node:crypto`, the transaction serialised by hand (`src/solana.mjs`), tested in `test/solana.test.mjs`.
- **Verification in the browser:** the page reads the transaction back over Solana JSON-RPC (`getTransaction`), compares the memo with a SHA-256 of the downloaded log, and shows the slot, block time and fee.
- **Wallet connect and check in the browser:** the page derives the associated token account for each flagged token (program-address derivation in `public/ata.js`, tested against real mainnet accounts) and reads them with `getMultipleAccounts`. The collector records each mint's token program (SPL Token or Token-2022), so one account per token is enough.
- **RPC note:** Solana's own public RPC refuses requests from web pages, so the browser uses PublicNode's free public RPC (`solana-rpc.publicnode.com`) and falls back to Solana's.
- Proof wallet: [`6JZaPC8mPQWStmguC4FfoegoF6MphpfDE119Q19aqoY7`](https://solscan.io/account/6JZaPC8mPQWStmguC4FfoegoF6MphpfDE119Q19aqoY7). First proof: [`2EZrtC1N…LUpw`](https://solscan.io/tx/2EZrtC1NpZ2FyvnkpE5Eb5tWnawqvN2PyoT8sgmF4MUXBfaAG6sbnejvFjZ4D5LpWSY8ErYT3td6fBpGAMRoLUpw).

### Verify a proof yourself
```bash
curl -s https://tommytobert.github.io/hype-gap/proofs.json     # pick a proof: sha256, bytes
curl -s https://tommytobert.github.io/hype-gap/ledger.jsonl | head -c <bytes> | sha256sum
# compare with the memo in that transaction on any Solana explorer
```

## How it is built

```
CoinGecko API (onchain / GeckoTerminal data) ──► src/collector.mjs (every scan)
                                    ├─ src/classify.mjs   groups + the number that decided each one
                                    ├─ src/wallets.mjs    real-money wallet check on crowd / rising pools
                                    ├─ src/tokens.mjs     holders, 24h holder growth, launchpad
                                    ├─ src/track.mjs      1h / 6h / 24h checkpoints, liquidity pulls, pool-age split
                                    ├─ src/history.mjs    48h per-pool series
                                    ├─ src/proof.mjs      append-only ledger, hash every 30 min ──► src/solana.mjs ──► Solana memo
                                    ├─ src/report.mjs     daily report pages + RSS
                                    └─ src/alerts.mjs     Telegram channel (optional)
                                  ▼
                       data/board.json · pools/*.json · ledger.jsonl · proofs.json · reports/*.json · feed.xml
                                  ▼
                       public/ (static pages: terminal, pool page, track record, daily report, method)
```

## Limits, stated plainly

- "Looks automated" is a pattern in the numbers, not proof of wash trading. Buyer counts include bots and bundled wallets.
- The risk line is a base rate from pools we flagged before, not a forecast for one pool.
- Thin pools can jump on one trade; the track record uses medians so one pool cannot swing a group.
- The track record counts flags from 4 Dec 2026 10:22 UTC, when the wallet check went live. Groups with fewer than 20 priced pools are marked too few to compare.
- On 4–5 Dec GitHub skipped most scheduled scans (none between 02:04 and 10:31 UTC on 5 Dec). A checkpoint not read within 2 hours is skipped, which is why fewer pools have 6h and 24h readings than 1h ones. Since then each run starts the next one.
- Liquidity pulls are timed to the scan interval (10 minutes) and watched for 2 hours after a flag.
- A pool can also empty because its token moved on: a launchpad graduation (pump.fun, Meteora DBC) or a migration to a new pool. Since 6 Dec every emptied pool's token is looked up once; if another pool of that token holds $1k+, the pool counts as *moved* and is left out of every count. A one-off check on 6 Dec of the 902 new pools counted as pulled until then: about 4% had moved (16 of 104 bonding-curve pools, 3 in a sample of 100 AMM pools). In 609 (68%) the price had not fallen while the pool emptied, so the liquidity was taken out rather than sold down; in 231 (26%) the price fell 90% or more first.
- The wallet check only sees tokens in a wallet's associated token accounts (where wallets keep them by default), and only tokens flagged in the last 24 hours.
- Not financial advice.

## Built during the hackathon

All code in this repo was written from 4 December 2026 onwards for the Long Tail hackathon. No earlier code was reused.

---
Data provided by [CoinGecko](https://www.coingecko.com/en/api) · On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com)
