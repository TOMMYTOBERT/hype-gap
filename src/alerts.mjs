// Optional Telegram channel: after each scan, post the pools that just entered a group.
// Needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID (a channel the bot is admin of). Silent when unset.

const LABEL = {
  crowd: 'Real crowd: many different people are buying',
  automated: 'Looks automated: the trading looks fake',
  fewBuyers: 'Few buyers: trending, but almost nobody is buying',
  radar: 'Rising: buyers are picking up before it trends',
};
const MAX_PER_GROUP = 5;

const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export function alertText(newFlags, siteUrl) {
  const byGroup = {};
  for (const e of newFlags) if (LABEL[e.group]) (byGroup[e.group] ??= []).push(e);
  const parts = Object.keys(LABEL).filter(g => byGroup[g]).map(g => {
    const items = byGroup[g].slice(0, MAX_PER_GROUP).map(e => {
      const name = esc(e.name);
      return siteUrl ? `• <a href="${siteUrl}/pool.html?a=${e.address}">${name}</a>` : `• ${name}`;
    });
    const more = byGroup[g].length > MAX_PER_GROUP ? `\n  and ${byGroup[g].length - MAX_PER_GROUP} more` : '';
    return `<b>${LABEL[g]}</b>\n${items.join('\n')}${more}`;
  });
  if (!parts.length) return null;
  return `${parts.join('\n\n')}\n\n${siteUrl ? `<a href="${siteUrl}">Live board</a> · ` : ''}Data: CoinGecko / GeckoTerminal. Not financial advice.`;
}

export async function sendAlerts(newFlags, env = process.env) {
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat, SITE_URL: site } = env;
  if (!token || !chat) return false;
  const text = alertText(newFlags, site?.replace(/\/$/, ''));
  if (!text) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true }),
    });
    if (!res.ok) console.error('telegram:', res.status, (await res.text()).slice(0, 200));
    return res.ok;
  } catch (e) {
    console.error('telegram:', e.message);
    return false;
  }
}
