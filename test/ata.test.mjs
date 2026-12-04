import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// public/ata.js is a plain browser script: run it in a context with the browser globals it uses
const ctx = vm.createContext({ crypto: globalThis.crypto, TextEncoder });
vm.runInContext(readFileSync(new URL('../public/ata.js', import.meta.url), 'utf8'), ctx);
const owner = '6ydPTAPjTfuiX58cceYx9Yp79FQTdhAcKvAV2iBLtWV2';

test('associated token addresses match real accounts on Solana mainnet (both token programs)', async () => {
  assert.equal(await vm.runInContext(`associatedTokenAddress('${owner}', 'Dg7vgLgKvtYcCbzkVZZxMKBqnusT9rzfdmrnQiFiTy6N', 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')`, ctx),
    '2VZnnAQ7567RdFvomgvvzXmWq5jpyFfJku1oxPzuzeyn');
  assert.equal(await vm.runInContext(`associatedTokenAddress('${owner}', '9TKbd3VFaMSXsEAicD9JVQWpWwAoLi4fSgWmZL2cpump', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')`, ctx),
    '4XpThqwAfYHdD2nNTKE1YB3ntsTByBPvE5SPbemySdsK');
});

test('base58 round-trips and wallet addresses are on the curve', () => {
  assert.equal(vm.runInContext(`b58encode(b58decode('${owner}'))`, ctx), owner);
  assert.equal(vm.runInContext(`isOnCurve(b58decode('${owner}'))`, ctx), true);
});
