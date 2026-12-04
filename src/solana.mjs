// Minimal Solana client for one job: write a memo transaction that commits a hash onchain.
// No dependencies: ed25519 signing comes from node:crypto, the wire format is built by hand.
import { createPrivateKey, createPublicKey, sign, generateKeyPairSync } from 'node:crypto';

export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
export const RPC = {
  devnet: 'https://api.devnet.solana.com',
  'mainnet-beta': 'https://api.mainnet-beta.solana.com',
};

// ---------- base58 ----------
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function b58encode(bytes) {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = '';
  while (n > 0n) { out = ALPHABET[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b !== 0) break; out = '1' + out; }
  return out;
}
export function b58decode(str) {
  let n = 0n;
  for (const c of str) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) throw new Error('invalid base58');
    n = n * 58n + BigInt(i);
  }
  const bytes = [];
  while (n > 0n) { bytes.unshift(Number(n % 256n)); n /= 256n; }
  for (const c of str) { if (c !== '1') break; bytes.unshift(0); }
  return Uint8Array.from(bytes);
}

// ---------- keys (Solana CLI format: JSON array of 64 bytes = 32-byte seed + 32-byte public key) ----------
const PKCS8_ED25519 = Buffer.from('302e020100300506032b657004220420', 'hex');
export function keypairFromSecret(secret) {
  const bytes = Uint8Array.from(typeof secret === 'string' ? JSON.parse(secret) : secret);
  if (bytes.length !== 64) throw new Error('SOLANA_SECRET_KEY must be a JSON array of 64 numbers');
  const privateKey = createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, bytes.subarray(0, 32)]), format: 'der', type: 'pkcs8' });
  const pub = createPublicKey(privateKey).export({ format: 'der', type: 'spki' }).subarray(-32);
  if (!Buffer.from(pub).equals(Buffer.from(bytes.subarray(32)))) throw new Error('SOLANA_SECRET_KEY public half does not match its seed');
  return { privateKey, publicKey: Uint8Array.from(pub), address: b58encode(pub) };
}
export function newKeypairSecret() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32);
  const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  return [...seed, ...pub];
}

// ---------- wire format ----------
const shortvec = n => { const out = []; do { let b = n & 0x7f; n >>= 7; if (n) b |= 0x80; out.push(b); } while (n); return out; };

// Legacy message: payer (signer, writable) + memo program (readonly), one instruction with no accounts.
export function memoMessage(payer, blockhash, text) {
  const data = Buffer.from(text, 'utf8');
  if (data.length > 560) throw new Error('memo too long');
  return Uint8Array.from([
    1, 0, 1,                                          // 1 signature, 0 readonly signed, 1 readonly unsigned
    ...shortvec(2), ...payer, ...b58decode(MEMO_PROGRAM),
    ...b58decode(blockhash),
    ...shortvec(1), 1, ...shortvec(0), ...shortvec(data.length), ...data,
  ]);
}

export function signedTransaction(kp, message) {
  const sig = sign(null, Buffer.from(message), kp.privateKey);
  return { tx: Uint8Array.from([...shortvec(1), ...sig, ...message]), signature: b58encode(sig) };
}

// ---------- RPC ----------
async function rpc(url, method, params) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const body = await res.json();
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result;
}

export async function sendMemo({ secret, cluster = 'devnet', text, rpcUrl }) {
  const url = rpcUrl || RPC[cluster];
  if (!url) throw new Error(`unknown cluster ${cluster}`);
  const kp = keypairFromSecret(secret);
  const balance = (await rpc(url, 'getBalance', [kp.address, { commitment: 'confirmed' }])).value;
  if (balance < 10_000) {
    if (cluster !== 'devnet') throw new Error(`wallet ${kp.address} has ${balance} lamports; send it ~0.01 SOL`);
    await rpc(url, 'requestAirdrop', [kp.address, 1e9]).catch(e => { throw new Error(`devnet airdrop failed (${e.message}); fund ${kp.address} at faucet.solana.com`); });
    await new Promise(r => setTimeout(r, 15_000));
  }
  const { value: { blockhash } } = await rpc(url, 'getLatestBlockhash', [{ commitment: 'finalized' }]);
  const { tx, signature } = signedTransaction(kp, memoMessage(kp.publicKey, blockhash, text));
  await rpc(url, 'sendTransaction', [Buffer.from(tx).toString('base64'), { encoding: 'base64', preflightCommitment: 'confirmed' }]);
  return { signature, address: kp.address, cluster };
}

// Which token program owns each mint ('k' = SPL Token, 'z' = Token-2022). The browser's wallet check uses it
// to derive one token account per mint instead of two. Server-side only: Solana's public RPC refuses web pages.
export async function mintPrograms(mints, cluster = 'mainnet-beta') {
  const out = {};
  for (let i = 0; i < mints.length; i += 100) {
    const batch = mints.slice(i, i + 100);
    const r = await rpc(RPC[cluster], 'getMultipleAccounts', [batch, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } }]);
    r.value.forEach((acc, j) => {
      if (acc?.owner === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb') out[batch[j]] = 'z';
      else if (acc?.owner === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA') out[batch[j]] = 'k';
    });
  }
  return out;
}
