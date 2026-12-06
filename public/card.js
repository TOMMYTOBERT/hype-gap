// Share cards: a 1200x675 PNG drawn in the browser from the numbers already on the page, nothing new fetched.
const CW = 1200, CH = 675, CX = 64;
const utc = t => new Date(t).toUTCString().slice(5, 22).replace(/^0/, '') + ' UTC';
let ageCard = null, poolCard = null;  // set by the pages when they render

async function canvas() {
  const F = css('--font-display');
  await Promise.all(['400 20px', '600 40px'].map(f => document.fonts.load(`${f} ${F}`).catch(() => {})));
  const cv = document.createElement('canvas');
  cv.width = CW * 2; cv.height = CH * 2;
  const g = cv.getContext('2d');
  g.scale(2, 2);
  g.textBaseline = 'alphabetic';
  g.fillStyle = css('--color-paper'); g.fillRect(0, 0, CW, CH);
  g.set = (size, weight = 400, color = '--color-ink', align = 'left') => { g.font = `${weight} ${size}px ${F}`; g.fillStyle = css(color); g.textAlign = align; };
  return { cv, g };
}
// header (wordmark, time of the data) and footer (where it is from), the same on every card
function frame(g, stamp) {
  g.set(26, 600); g.fillText('Hype Gap', CX, 70);
  g.set(18, 400, '--color-muted', 'right'); g.fillText(stamp, CW - CX, 70);
  g.fillStyle = css('--color-rule'); g.fillRect(CX, 96, CW - 2 * CX, 1); g.fillRect(CX, CH - 72, CW - 2 * CX, 1);
  g.set(18, 500, '--color-ink-2'); g.fillText(location.host + location.pathname.replace(/[^/]*$/, ''), CX, CH - 36);
  g.set(16, 400, '--color-muted', 'right'); g.fillText('Data provided by CoinGecko. On-chain data provided by GeckoTerminal.', CW - CX, CH - 36);
}
function wrap(g, text, x, y, maxW, lh) {
  let line = '';
  for (const w of text.split(' ')) {
    const t = line ? line + ' ' + w : w;
    if (line && g.measureText(t).width > maxW) { g.fillText(line, x, y); y += lh; line = w; } else line = t;
  }
  if (line) g.fillText(line, x, y);
  return y + lh;
}
function download(cv, name) {
  cv.toBlob(b => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  }, 'image/png');
}

// the pool-age finding: two grids of 100 squares, as on the page
async function ageCanvas({ sp, title, scope, stamp }) {
  const h = ageHorizon(sp), { cv, g } = await canvas();
  frame(g, stamp);
  g.set(46, 600); g.fillText(title, CX, 168);
  g.set(21, 400, '--color-ink-2');
  wrap(g, `Share of flagged Solana pools whose liquidity was pulled by the ${h} check. ${scope}. Each square is 1% of the pools in that group.`, CX, 208, CW - 2 * CX, 30);
  const side = (s, x, label, hot) => {
    const k = Math.round(100 * s.pulled / s.n), q = 20, gap = 4;
    for (let i = 0; i < 100; i++) {
      g.fillStyle = css(i < k ? '--color-error' : '--color-paper-3');
      g.fillRect(x + (i % 10) * (q + gap), 268 + Math.floor(i / 10) * (q + gap), q, q);
    }
    g.set(46, 600, hot ? '--color-error' : '--color-ink'); g.fillText(`${k}%`, x, 556);
    const w = g.measureText(`${k}%`).width;
    g.set(20, 400, '--color-ink-2'); g.fillText(label, x + w + 14, 540);
    g.set(18, 400, '--color-muted'); g.fillText(`${num(s.pulled)} of ${num(s.n)} pools`, x + w + 14, 564);
  };
  side(sp[h].new, CX, 'under 1 hour old when flagged', true);
  side(sp[h].older, CW / 2 + 16, 'older when flagged', false);
  return cv;
}

// one pool: its group, the numbers of our last scan and the base rate for its age
async function poolCanvas({ name, group, rank, dex, buyers, sellers, liq, born, at, locked }) {
  const { cv, g } = await canvas();
  frame(g, `Scan of ${utc(at)}`);
  g.set(60, 600); g.fillText(name, CX, 178);
  g.fillStyle = css(group ? `--line-${LINE[group]}` : '--color-muted'); g.fillRect(CX, 206, 16, 16);
  g.set(24, 400, '--color-ink-2');
  g.fillText([group ? GROUPS[group] : 'In no group', rank ? `#${rank} trending` : 'off the trending list', dex && `on ${dex}`].filter(Boolean).join(', '), CX + 28, 222);
  const cols = [['Buyers, 1h', num(buyers)], ['Sellers, 1h', num(sellers)], ['Liquidity', usd(liq)], ['Pool age', born ? span((at - born) / 6e4) : '–']];
  cols.forEach(([l, v], i) => {
    const x = CX + i * (CW - 2 * CX) / 4;
    g.set(18, 400, '--color-muted'); g.fillText(l, x, 290);
    g.set(40, 600, i === 3 && born && at - born < 3600e3 ? '--color-error' : '--color-ink'); g.fillText(v, x, 338);
  });
  const r = ageRisk(born, riskBoard, at, locked);
  if (r) {
    g.fillStyle = css('--color-paper-2'); g.fillRect(CX, 380, CW - 2 * CX, 172);
    g.fillStyle = css(r.bad ? '--color-error' : '--color-rule'); g.fillRect(CX, 380, 6, 172);
    g.set(24, 400, '--color-ink');
    wrap(g, r.html.replace(/<[^>]+>/g, ''), CX + 36, 428, CW - 2 * CX - 72, 36);
    g.set(16, 400, '--color-muted'); g.fillText('Base rate from the Hype Gap track record, not a prediction.', CX + 36, 536);
  }
  return cv;
}

document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-card]');
  if (!b) return;
  const pool = b.dataset.card === 'pool', d = pool ? poolCard : ageCard;
  if (!d) return;
  const cv = await (pool ? poolCanvas(d) : ageCanvas(d));
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  download(cv, pool ? `hype-gap-${slug(d.name)}.png` : `hype-gap-pool-age-${slug(d.stamp)}.png`);
});
