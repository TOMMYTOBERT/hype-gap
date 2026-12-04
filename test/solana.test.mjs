import test from 'node:test';
import assert from 'node:assert/strict';
import { verify, createPublicKey, createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { b58encode, b58decode, keypairFromSecret, newKeypairSecret, memoMessage, signedTransaction, MEMO_PROGRAM } from '../src/solana.mjs';
import { appendLedger, ledgerDigest, memoText } from '../src/proof.mjs';

test('base58 round-trips, including leading zeros', () => {
  for (const s of [MEMO_PROGRAM, '11111111111111111111111111111111', 'So11111111111111111111111111111111111111112'])
    assert.equal(b58encode(b58decode(s)), s);
  assert.equal(b58decode(MEMO_PROGRAM).length, 32);
});

test('memo transaction is signed by the payer over the exact message', () => {
  const kp = keypairFromSecret(newKeypairSecret());
  const msg = memoMessage(kp.publicKey, MEMO_PROGRAM /* any 32-byte base58 works as a blockhash */, 'hello');
  assert.deepEqual([...msg.subarray(0, 4)], [1, 0, 1, 2]);
  const { tx, signature } = signedTransaction(kp, msg);
  assert.equal(tx[0], 1);
  const spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(kp.publicKey)]);
  assert.ok(verify(null, Buffer.from(tx.subarray(65)), createPublicKey({ key: spki, format: 'der', type: 'spki' }), Buffer.from(tx.subarray(1, 65))));
  assert.equal(b58encode(tx.subarray(1, 65)), signature);
  assert.ok(Buffer.from(tx).toString().endsWith('hello'));
});

test('ledger digest matches a plain sha256 of the file and changes on any edit', () => {
  const f = join(mkdtempSync(join(tmpdir(), 'hg-')), 'ledger.jsonl');
  appendLedger(f, [{ group: 'crowd', address: 'A', name: 'A / SOL', t: 1, price: 0.5 }]);
  const d1 = ledgerDigest(f);
  assert.equal(d1.sha256, createHash('sha256').update(readFileSync(f)).digest('hex'));
  assert.equal(d1.lines, 1);
  appendLedger(f, [{ group: 'fewBuyers', address: 'B', name: 'B / SOL', t: 2, price: 1 }]);
  assert.notEqual(ledgerDigest(f).sha256, d1.sha256);
  assert.match(memoText(d1, 0), /^hypegap:v1 ledger sha256=[0-9a-f]{64} lines=1 bytes=\d+ at=1970/);
});

import { alertText } from '../src/alerts.mjs';
test('telegram alert lists new flags per group, escapes names, nothing when empty', () => {
  assert.equal(alertText([], 'https://x'), null);
  const t = alertText([{ group: 'automated', name: '<b>X</b> / SOL', address: 'A' }, { group: 'trendingTop50', name: 'Y', address: 'B' }], 'https://x');
  assert.match(t, /Looks automated/);
  assert.match(t, /&lt;b&gt;X&lt;\/b&gt;/);
  assert.match(t, /pool\.html\?a=A/);
  assert.doesNotMatch(t, />Y</);
});
