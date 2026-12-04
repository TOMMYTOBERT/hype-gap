# Hype Gap: is this Solana trend real?

**Trending lists mix attention and money. Hype Gap splits every trending Solana pool by who is actually buying, checks the wallets behind the real-money trades, keeps a forward track record of what happened next, and commits every flag to Solana before it is graded.**

Track: **Analytics, Data & Media** · Built for *Long Tail*, the CoinGecko API × Superteam hackathon on Solana.

![The live board](docs/screenshots/01-board.png)

## What it does

Every 5 minutes (10 when hosted) it reads the 200 Solana pools trending on GeckoTerminal this hour, plus 300 busy pools off the list, and sorts each one by the last hour of real trades:

| Group | Rule (last hour) | In plain words |
|---|---|---|
| **Real crowd** | trending, 200+ distinct buyers, at least 1.2 buyers per seller | many different people are buying |
| **Few buyers** | top 50 trending, under 75 buyers | high on the list, but a few wallets move it |
| **Looks automated** | trending, volume over 10x liquidity, or buyers and sellers mirrored in tiny trades | the trading looks fake |
| **Rising, not trending** | off the list, 100+ buyers, more buyers than sellers, buys 1.5x+ the 6-hour average, $10k+ liquidity | buyers are picking up before it trends |

**Wallet check.** A pool's buyer count includes dust trades of a few cents, which bots use to pad it. So every pool headed for *Real crowd* or *Rising* is checked against its last 300 trades over $10. If 30 or fewer wallets are behind them, it moves to *Looks automated*, with the reason shown (e.g. "Only 11 wallets behind 300 trades over $10 in 12 min, 10 of them both buying and selling"). On 4 Dec this moved 5 of 29 candidates; real crowds showed 130 to 190 wallets.

Then it does what a screener cannot:

1. **Forward track record.** Every pool is logged at its price the moment it enters a group, then priced again 1h, 6h and 24h later, next to the plain trending top 50 as a baseline. Each group shows its median with a 95% range, the share that went up and the share that fell by half. Only a pool's first flag counts, a pool whose liquidity is under $1k at a checkpoint counts as −100% (its last price may still show, but nobody can sell into it), and missed checkpoints are skipped, never estimated.

   **First finding: pool age told more than buyers.** By 18:00 UTC on 4 Dec, 275 of 438 pools that were under 1 hour old when flagged (63%) had their liquidity pulled by the 1h check, against 6 of 135 older pools (4%). That held in every group, real crowds included. The page and the daily report show this split live. From 4 Dec 14:40 UTC every flag also records the share of the pool's liquidity that is locked or burned, so the track record can test forward whether locked new pools get pulled less often (an early look at today's pools suggested they do, but that was measured after the fact, so it is not claimed).
2. **Called, then graded, on Solana.** Each flag is appended to a public log (`ledger.jsonl`). Every 30 minutes the SHA-256 of that log goes into a memo transaction on Solana mainnet, so every flag is public before its first 1h checkpoint. The page lists graded flags next to the transaction that covers each one, and a button downloads the log, hashes it in the browser, reads the memo from the chain and shows whether they match.
3. **History per pool.** Click any pool for 48 hours of its group, buyers vs sellers, trending rank and price, plus what is behind the numbers: when the pool was created, the real-money wallets, holder count and 24h holder growth, top-10 share and launchpad status.
4. **Daily report and RSS.** `report.html` writes up each UTC day in one paragraph (share of the top 50 with few buyers or automated trading, medians 1h / 6h / 24h later, biggest gains and losses, the proof covering it), with a permanent link per day and an RSS feed (`feed.xml`).
5. **Check your wallet.** Connect Phantom, Solflare or Backpack (read-only: only the public address, nothing is signed), or paste any address, and see which of its tokens were flagged in the last 24 hours and whether their liquidity was pulled. Works on the static site: the page derives the wallet's token account for each flagged token and reads those accounts from a public Solana RPC. A link with `?w=<address>` shares a result.
6. **Alerts** (optional). A Telegram channel gets the pools that just entered a group, in plain language.

| Pool history | Track record |
|---|---|
| ![Pool page](docs/screenshots/02-pool.png) | ![Track record](docs/screenshots/03-track-record.png) |

## Setup

Requires **Node.js 20.6+**. No npm dependencies.

```bash
git clone <this repo> && cd <this repo>
cp .env.example .env        # add your CoinGecko Pro API key
npm test                    # 21 tests
npm start                   # http://127.0.0.1:3000, first scan takes ~20 seconds
```

`.env` settings:

| Variable | Needed | What for |
|---|---|---|
| `COINGECKO_API_KEY` | yes | CoinGecko Pro / Analyst key |
| `SOLANA_SECRET_KEY` | no | wallet that writes the hourly proof. Create one with `node scripts/keygen.mjs`, fund it with ~0.01 SOL (a proof costs 0.000005 SOL) |
| `SOLANA_CLUSTER` | no | `mainnet-beta` (default for hosting) or `devnet` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | no | alert channel |
| `SITE_URL` | no | public address, for links in alerts and the RSS feed (set automatically on GitHub Pages) |
| `PORT`, `HOST`, `CYCLE_MINUTES`, `DATA_DIR`, `PROOF_MINUTES` | no | defaults 3000, 127.0.0.1, 5, `data`, 30 |

### Hosting (GitHub Actions + Pages, no server)

`.github/workflows/collect.yml` runs one scan every 10 minutes, keeps the data on a `data` branch and publishes the site to GitHub Pages.
1. Repo **Settings → Secrets and variables → Actions**: add secrets `COINGECKO_API_KEY` and `SOLANA_SECRET_KEY` (optional: `TELEGRAM_BOT_TOKEN`, and variables `TELEGRAM_CHAT_ID`, `SOLANA_CLUSTER`).
2. **Settings → Pages → Source: GitHub Actions.**
3. Push to `main` or run the workflow by hand.

Only one place may write proofs: stop the local server before the hosted collector takes over, and copy `data/` to the `data` branch so the ledger continues.

## How the CoinGecko API is used

All calls are server-side; the key never reaches the browser. About 30 calls per scan (including up to 4 for locked liquidity), plus one per crowd/rising pool for the wallet check (cached 15 minutes, at most 40 per scan) and two per new token for token facts (cached 6 hours, at most 20 tokens per scan).

| Endpoint | Used for |
|---|---|
| `/onchain/networks/solana/trending_pools?duration=1h` (10 pages) | the 200 trending Solana pools and their rank |
| `/onchain/pools/trending_search` | "searched" tag: pools in GeckoTerminal's top searches |
| `/onchain/pools/megafilter?networks=solana` (by 24h tx count, and by 1h price change) | 300 busy pools, to find buyers rising off the trending list |
| `/onchain/networks/solana/pools/multi/{addresses}` | prices for the 1h / 6h / 24h track-record checkpoints, and the locked-liquidity share of each flagged pool |
| `/onchain/networks/solana/pools/{address}/trades?trade_volume_in_usd_greater_than=10` | wallet check: distinct wallets behind the last 300 real-money trades, and how many traded both ways |
| `/onchain/networks/solana/tokens/{mint}/info` | holder count, top-10 share, launchpad status, categories (cached 6h, never decides a group) |
| `/onchain/networks/solana/tokens/{mint}/holders_chart?days=7` | holder growth over the last 24h |

Per pool: last-hour `buys`, `sells`, `buyers`, `sellers`, `volume_usd`, `reserve_in_usd`, `fdv_usd`, `price_change_percentage`, and the 6-hour buy count.

## How Solana is used

- **Onchain data:** every pool, trade count and buyer count is Solana DEX activity (PumpSwap, Raydium, Meteora, Orca and more).
- **A Solana program call every 30 minutes:** the collector signs a transaction to the SPL Memo program (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) holding `hypegap:v1 ledger sha256=<hash> lines=<n> bytes=<b>`. Built without dependencies: ed25519 from `node:crypto`, the transaction serialised by hand (`src/solana.mjs`), tested in `test/solana.test.mjs`.
- **Verification in the browser:** the page reads the transaction back over Solana JSON-RPC (`getTransaction`) and compares the memo with a SHA-256 of the downloaded log, then shows the slot, block time and fee.
- **Wallet check in the browser:** connect a wallet (read-only) or paste an address. The page derives the associated token account for each flagged token (ed25519 program-address derivation in `public/ata.js`, tested against real mainnet accounts) and reads them with `getMultipleAccounts`. The collector records each mint's token program (SPL Token or Token-2022) server-side, so one account per token is enough.
- **RPC note:** Solana's own public RPC refuses requests from web pages, so the browser uses PublicNode's free public RPC (`solana-rpc.publicnode.com`) and falls back to Solana's.
- Proof wallet: [`6JZaPC8mPQWStmguC4FfoegoF6MphpfDE119Q19aqoY7`](https://solscan.io/account/6JZaPC8mPQWStmguC4FfoegoF6MphpfDE119Q19aqoY7). First proof: [`2EZrtC1N…LUpw`](https://solscan.io/tx/2EZrtC1NpZ2FyvnkpE5Eb5tWnawqvN2PyoT8sgmF4MUXBfaAG6sbnejvFjZ4D5LpWSY8ErYT3td6fBpGAMRoLUpw).

### Verify a proof yourself
```bash
curl -s <site>/proofs.json            # pick a proof: sha256, bytes
curl -s <site>/ledger.jsonl | head -c <bytes> | sha256sum
# compare with the memo in the transaction on any Solana explorer
```

## How it is built

```
GeckoTerminal / CoinGecko API ──► src/collector.mjs (every scan)
                                    ├─ src/classify.mjs   groups + the number that decided each one
                                    ├─ src/wallets.mjs    real-money wallet check on crowd / rising pools
                                    ├─ src/tokens.mjs     holders, 24h holder growth, launchpad
                                    ├─ src/report.mjs     daily report pages + RSS
                                    ├─ src/track.mjs      1h / 6h / 24h checkpoints, medians, baseline
                                    ├─ src/history.mjs    48h per-pool series
                                    ├─ src/proof.mjs      append-only ledger, hourly hash ──► src/solana.mjs ──► Solana memo
                                    └─ src/alerts.mjs     Telegram channel (optional)
                                  ▼
                       data/board.json · pools/*.json · ledger.jsonl · proofs.json · reports/*.json · feed.xml
                                  ▼
                       public/ (static pages: board, pool history, daily report, track record, proof check)
```

## Limits, stated plainly

- "Looks automated" is a pattern in the numbers, not proof of wash trading. Buyer counts include bots and bundled wallets.
- Thin pools can jump on one trade; the track record uses medians so one pool cannot swing a group.
- The track record counts flags from 4 Dec 2026 10:22 UTC, when the wallet check went live; earlier flags stay in the ledger but not in the medians. Groups with fewer than 20 priced pools are marked too few to compare.
- The wallet check only sees tokens held in a wallet's associated token accounts (where wallets keep them by default), and only tokens flagged in the last 24 hours.
- Liquidity pulls are timed to the scan interval (5 minutes locally, 10 hosted) and watched for 2 hours after a flag.
- The wallet check looks at the last 300 trades over $10, which can be minutes on a busy pool; the thresholds come from one day of samples.
- Not financial advice.

## Built during the hackathon

All code in this repo was written from 4 December 2026 onwards for the Long Tail hackathon. No earlier code was reused.

---
Data provided by [CoinGecko](https://www.coingecko.com/en/api) · On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com)
