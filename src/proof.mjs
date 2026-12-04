// Tamper-evidence for the track record.
// ledger.jsonl is append-only: one line per pool, written the moment it is flagged (group, pool, time, price).
// Every PROOF_MINUTES (default 30, so every flag is on Solana before its first 1h checkpoint) the SHA-256 of the whole file goes onchain in a memo. Anyone can download the file,
// hash its first `bytes` bytes and compare: a flag added, removed or edited afterwards changes the hash.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { sendMemo } from './solana.mjs';

export const ledgerLine = e => JSON.stringify({ g: e.group, a: e.address, n: e.name, t: e.t, p: e.price }) + '\n';

export function appendLedger(file, newEvents) {
  if (newEvents.length) appendFileSync(file, newEvents.map(ledgerLine).join(''));
}

export function ledgerDigest(file) {
  const buf = existsSync(file) ? readFileSync(file) : Buffer.alloc(0);
  let lines = 0;
  for (const b of buf) if (b === 10) lines++;
  return { sha256: createHash('sha256').update(buf).digest('hex'), bytes: buf.length, lines };
}

export const memoText = (d, now) => `hypegap:v1 ledger sha256=${d.sha256} lines=${d.lines} bytes=${d.bytes} at=${new Date(now).toISOString()}`;

// Commits the ledger if a proof is due. Never throws: a failed proof is recorded and retried next cycle.
export async function maybeProve({ ledgerFile, proofs, now, env = process.env }) {
  const secret = env.SOLANA_SECRET_KEY;
  if (!secret) return null;
  const every = Number(env.PROOF_MINUTES || 30) * 60e3;
  const last = proofs.findLast(p => p.signature);
  if (last && now - Date.parse(last.at) < every) return null;
  const d = ledgerDigest(ledgerFile);
  if (!d.bytes || (last && last.sha256 === d.sha256)) return null;
  const cluster = env.SOLANA_CLUSTER || 'devnet';
  try {
    const r = await sendMemo({ secret, cluster, text: memoText(d, now), rpcUrl: env.SOLANA_RPC_URL });
    const proof = { at: new Date(now).toISOString(), ...d, cluster, signature: r.signature, wallet: r.address };
    proofs.push(proof);
    return proof;
  } catch (e) {
    console.error('proof failed:', e.message);
    return null;
  }
}

// "Called, then graded": recent flags that have reached a checkpoint, each with the first proof
// that covers its ledger line (line i of ledger.jsonl is events[i]), so anyone can see it was
// committed on Solana before it was graded.
export function gradedCalls(events, proofs, max = 60) {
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
