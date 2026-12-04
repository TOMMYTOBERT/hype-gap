// Hype Gap server: serves the pages and /board.json. Collects every CYCLE_MINUTES.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { runCycle, loadBoard } from './src/collector.mjs';
import { callsMade } from './src/cg.mjs';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const CYCLE_MS = Number(process.env.CYCLE_MINUTES || 5) * 60e3;
const PUBLIC = resolve('public');
const POOLS = resolve(process.env.DATA_DIR || 'data', 'pools');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

let board = loadBoard();
let lastError = null;

async function cycle() {
  try {
    board = await runCycle();
    lastError = null;
    console.log(`[${board.updatedAt}] cycle ok, ${callsMade} API calls so far`);
  } catch (e) {
    lastError = e.message;
    console.error('cycle failed:', e.message);
  }
}
// the next scan starts only when this one is done, so two scans never write the same files at once
(async function loop() { await cycle(); setTimeout(loop, CYCLE_MS); })();

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/board.json') {
    res.writeHead(board ? 200 : 503, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify(board ? { ...board, nextInMs: CYCLE_MS, lastError } : { error: lastError || 'first scan still running' }));
  }
  const dataFile = url.pathname === '/ledger.jsonl' || url.pathname === '/proofs.json' || url.pathname === '/feed.xml' ||
    /^\/reports\/(index|\d{4}-\d{2}-\d{2})\.json$/.test(url.pathname);  // fixed names only: no path traversal
  if (dataFile) {
    try {
      const body = await readFile(resolve(process.env.DATA_DIR || 'data', url.pathname.slice(1)));
      const type = url.pathname.endsWith('.json') ? 'application/json' : url.pathname.endsWith('.xml') ? 'application/rss+xml; charset=utf-8' : 'text/plain; charset=utf-8';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      return res.end(body);
    } catch { res.writeHead(404); return res.end(); }
  }
  const pool = url.pathname.match(/^\/pools\/([1-9A-HJ-NP-Za-km-z]{32,44}|_tokens)\.json$/); // base58 Solana address, or the token index
  if (pool) {
    try {
      const body = await readFile(join(POOLS, pool[1] + '.json'));
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(body);
    } catch { res.writeHead(404); return res.end('{}'); }
  }
  try {
    const file = normalize(join(PUBLIC, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
    if (!file.startsWith(PUBLIC + sep)) { res.writeHead(403); return res.end(); }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('not found');
  }
}).listen(PORT, HOST, () => console.log(`Hype Gap on http://${HOST}:${PORT}`));
