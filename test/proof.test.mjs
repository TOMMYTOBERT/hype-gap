import test from 'node:test';
import assert from 'node:assert/strict';
import { gradedCalls } from '../src/proof.mjs';

test('each graded flag gets the first proof whose log already held its line', () => {
  const ev = n => ({ group: 'crowd', address: 'P' + n, name: 'P' + n, t: n, price: 1, at: { '1h': 2 } });
  const events = [ev(1), ev(2), ev(3), { ...ev(4), at: {} }];  // flag 4 has no checkpoint yet: not graded
  const proofs = [{ at: 'a', lines: 2, signature: 'S2' }, { at: 'b', lines: 3, signature: 'S3' }, { at: 'c', lines: 4 }];  // last proof failed
  const calls = gradedCalls(events, proofs);
  assert.deepEqual(calls.map(c => [c.line, c.proof?.signature ?? null]), [[3, 'S3'], [2, 'S2'], [1, 'S2']]);
  assert.equal(gradedCalls([ev(1)], []).at(0).proof, null);  // no proof yet: shown without one, never a wrong one
});
