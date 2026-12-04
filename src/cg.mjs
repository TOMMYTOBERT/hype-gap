// Minimal Coingecko Pro client. Runs server-side only; the key never reaches the browser.
const BASE = process.env.COINGECKO_BASE_URL || 'https://pro-api.coingecko.com/api/v3';
const KEY = process.env.COINGECKO_API_KEY;

export let callsMade = 0;

export async function cg(path, { retries = 3 } = {}) {
  if (!KEY) throw new Error('COINGECKO_API_KEY is not set (copy .env.example to .env)');
  for (let attempt = 0; ; attempt++) {
    callsMade++;
    const res = await fetch(BASE + path, { headers: { 'x-cg-pro-api-key': KEY, accept: 'application/json' } });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      await new Promise(r => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    const body = await res.text().catch(() => '');
    throw new Error(`Coingecko ${res.status} on ${path.split('?')[0]}: ${body.slice(0, 200)}`);
  }
}

// Run fn over items with at most `limit` in flight.
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}
