// Creates a new Solana wallet for the proof memos. Prints the address and the secret
// (Solana CLI format). Put the secret in .env as SOLANA_SECRET_KEY and in the GitHub secret of the same name.
// Never commit it. This wallet only ever needs a few cents of SOL for fees.
import { newKeypairSecret, keypairFromSecret } from '../src/solana.mjs';

const secret = newKeypairSecret();
console.log(`address: ${keypairFromSecret(secret).address}`);
console.log(`SOLANA_SECRET_KEY=${JSON.stringify(secret)}`);
