// Method page: fill each step with a live number from the latest scan, counting up once.
function count(el, to) {
  if (still) { el.textContent = num(to); return; }
  const t0 = performance.now(), dur = 900;
  const tick = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3; el.textContent = num(Math.round(to * e)); if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
(async () => {
  try {
    const b = await (await fetch('board.json', { cache: 'no-store' })).json();
    const sum = o => Object.values(o || {}).reduce((n, v) => n + v, 0);
    const p = b.proofs?.at(-1);
    count($('m-scan'), (b.scanned?.trending || 0) + (b.scanned?.screener || 0));
    $('m-scan-unit').textContent = `pools read in the latest scan, ${Math.max(0, minsAgo(b.updatedAt))} min ago`;
    count($('m-sort'), sum(Object.fromEntries(Object.entries(b.groups).map(([k, v]) => [k, v.length]))));
    count($('m-grade'), Object.values(b.track || {}).reduce((n, g) => n + (g.flagged || 0), 0));
    count($('m-prove'), b.proofs?.length || 0);
    if (p) seal(p);
    if (p) $('m-prove-unit').innerHTML = `proofs on Solana mainnet, the last <a href="${explorer(p)}" target="_blank" rel="noopener">${Math.max(0, minsAgo(p.at))} min ago</a>`;
  } catch { for (const id of ['m-scan', 'm-sort', 'm-grade', 'm-prove']) $(id).textContent = '–'; }
})();

// the proof step: the real SHA-256 fingerprint scrambles, then locks in left to right; then its block lands
async function seal(p) {
  const step = $('m-hash').closest('.step'), out = $('m-hash'), hex = '0123456789abcdef', fp = p.sha256;
  await whenIn(step);
  const done = () => { out.textContent = fp; out.classList.add('locked'); };
  if (still) done();
  else await new Promise(res => {
    const t0 = performance.now(), dur = 1600;
    const tick = t => {
      const k = Math.min(1, (t - t0) / dur), fixed = Math.floor(k * fp.length);
      out.textContent = fp.slice(0, fixed) + Array.from({ length: fp.length - fixed }, () => hex[Math.random() * 16 | 0]).join('');
      if (k < 1) requestAnimationFrame(tick); else { done(); res(); }
    };
    requestAnimationFrame(tick);
  });
  let slot = null;
  try { slot = (await rpc('getSignatureStatuses', [[p.signature], { searchTransactionHistory: true }], p.cluster))?.value?.[0]?.slot ?? null; } catch {}
  step.querySelector('.seal').classList.add('landed');
  $('m-block').innerHTML = `Fingerprint of the first ${num(p.lines)} flags, written ${new Date(p.at).toUTCString().slice(17, 22)} UTC${slot ? ` in slot ${num(slot)}` : ''}. <a href="${explorer(p)}" target="_blank" rel="noopener">See the transaction</a>`;
}
