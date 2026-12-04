// Associated token account addresses, derived in the browser: the address where a wallet normally
// holds a given token. Lets the wallet check read a few hundred accounts with getMultipleAccounts,
// a call free public RPCs allow from web pages (listing all of a wallet's tokens is blocked).
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';

function b58decode(s) {
  let n = 0n;
  for (const c of s) { const i = B58.indexOf(c); if (i < 0) throw new Error('not base58'); n = n * 58n + BigInt(i); }
  const out = new Uint8Array(32);
  for (let i = 31; i >= 0; i--) { out[i] = Number(n & 255n); n >>= 8n; }
  if (n) throw new Error('longer than 32 bytes');
  return out;
}

function b58encode(bytes) {
  let n = 0n, s = '';
  for (const b of bytes) n = n * 256n + BigInt(b);
  while (n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b) break; s = '1' + s; }
  return s;
}

// ed25519: is this 32-byte string a valid point? A program address must not be one.
const P = 2n ** 255n - 19n, D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;
const mod = a => ((a % P) + P) % P;
function pow(b, e) { let r = 1n; b = mod(b); while (e) { if (e & 1n) r = mod(r * b); b = mod(b * b); e >>= 1n; } return r; }
function isOnCurve(bytes) {
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? bytes[i] & 0x7f : bytes[i]);
  if (y >= P) return false;
  const u = mod(y * y - 1n), v = mod(D * y * y + 1n);
  const x = mod(u * pow(v, 3n) * pow(u * pow(v, 7n), (P - 5n) / 8n));
  const vx2 = mod(v * x * x);
  return vx2 === u || vx2 === mod(-u);
}

async function findProgramAddress(seeds, programId) {
  const tail = [...b58decode(programId), ...new TextEncoder().encode('ProgramDerivedAddress')];
  for (let bump = 255; bump >= 0; bump--) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([...seeds.flatMap(s => [...s]), bump, ...tail])));
    if (!isOnCurve(h)) return b58encode(h);
  }
  throw new Error('no program address');
}

const associatedTokenAddress = (owner, mint, tokenProgram) =>
  findProgramAddress([b58decode(owner), b58decode(tokenProgram), b58decode(mint)], ATA_PROGRAM);
