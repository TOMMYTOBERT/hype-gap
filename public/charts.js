// Tiny SVG line chart with a crosshair + tooltip. One y-axis only.
window.lineChart = function (el, { series, yFmt = v => v, invert = false, height = 220, integer = false, zero = false }) {
  const W = Math.max(320, Math.round(el.clientWidth - 32)) || 900, H = height, L = 64, R = 16, T = 12, B = 26;
  const pts = series.flatMap(s => s.values);
  if (!pts.length) { el.innerHTML = '<div class="collecting">No data yet.</div>'; return; }
  const t0 = Math.min(...pts.map(p => p[0])), t1 = Math.max(...pts.map(p => p[0])) || t0 + 1;
  let y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  if (!invert && y0 > 0 && (zero || y0 < y1 * 0.5)) y0 = 0;
  const x = t => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - R);
  const y = v => invert ? T + ((v - y0) / (y1 - y0)) * (H - T - B) : H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
  const ticks = [...new Set([0, 0.5, 1].map(f => y0 + f * (y1 - y0)).map(v => integer ? Math.round(v) : v))];
  const hh = t => new Date(t).toLocaleString('en-GB', { timeZone: 'UTC', weekday: 'short', hour: '2-digit', minute: '2-digit' }) + ' UTC';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // break the line where consecutive scans are more than 30 min apart
  const path = vals => vals.map((p, i) => `${i && p[0] - vals[i - 1][0] < 30 * 60e3 ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map(s => s.label).join(', '))} over time">
    ${ticks.map(v => `<line class="gridline" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${esc(yFmt(v))}</text>`).join('')}
    <text x="${L}" y="${H - 6}">${esc(hh(t0))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${esc(hh(t1))}</text>
    ${series.map(s => `<path class="line" pathLength="1" d="${path(s.values)}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`).join('')}
    ${series.map(s => { const p = s.values.at(-1); return p ? `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="4" fill="${s.color}" stroke="var(--color-paper-3)" stroke-width="2"/>` : ''; }).join('')}
    <line class="cross" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--color-muted)" stroke-width="1" visibility="hidden"/>
    <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/>
  </svg>`;
  el.innerHTML = (series.length > 1 ? `<div class="legend">${series.map(s => `<span><i class="sq" style="background:${s.color}" aria-hidden="true"></i>${esc(s.label)}</span>`).join('')}</div>` : '') + svg;

  const sv = el.querySelector('svg'), cross = sv.querySelector('.cross'), tip = document.getElementById('tip');
  const times = [...new Set(pts.map(p => p[0]))].sort((a, b) => a - b);
  sv.addEventListener('pointermove', e => {
    const r = sv.getBoundingClientRect(), tx = t0 + ((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (t1 - t0);
    const t = times.reduce((a, b) => Math.abs(b - tx) < Math.abs(a - tx) ? b : a);
    cross.setAttribute('x1', x(t)); cross.setAttribute('x2', x(t)); cross.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${esc(hh(t))}</b><br>` + series.map(s => { const p = s.values.find(q => q[0] === t); return `${esc(s.label)}: ${p ? esc(yFmt(p[1])) : '–'}`; }).join('<br>');
    tip.hidden = false; tip.style.left = Math.min(e.clientX + 14, innerWidth - 270) + 'px'; tip.style.top = e.clientY + 14 + 'px';
  });
  sv.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; });
};
