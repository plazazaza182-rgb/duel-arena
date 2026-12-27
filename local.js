// Телефон: бои считаются прямо в приложении тем же кодом, что и на сервере. Сайт об этом не знает.
import { Matches } from '/duel-arena/server/matches.js';
import { t, lang } from '/duel-arena/i18n.js';
import { MODES } from '/duel-arena/shared/engine/rules.js';
const M = new Matches({ byId: () => undefined, record() {} });
const later = () => { t('err').phone = lang === 'ru' ? 'Аккаунты и рейтинг заработают, когда у игры появится сервер' : 'Accounts and ranked fights will work once the game has a server'; return [400, { error: 'phone' }]; };
function answer(p, b) {
  if (p === 'me') return [200, { user: null, history: [], builds: [] }];
  if (p === 'top') return [200, []];
  if (p === 'play') { if (b.ranked) return later(); const r = Object.hasOwn(MODES, b.mode ?? '') ? M.create({ mode: b.mode, build: b.build }) : { error: 'mode' }; return [r.error ? 400 : 200, r]; }
  const m = /^play\/([\w-]+)\/cmd$/.exec(p); if (m) return [M.command(m[1], b) ? 200 : 404, {}];
  return later();
}
const net = window.fetch.bind(window);
window.fetch = async (url, o) => {
  if (typeof url !== 'string' || !url.startsWith('/api/')) return net(url, o);
  const [status, data] = answer(url.slice(5), o?.body ? JSON.parse(o.body) : {}); return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
};
window.EventSource = class extends EventTarget {
  constructor(url) { super(); setTimeout(() => { if (!this.closed) this.off = M.attach(url.split('/').pop(), (ev, d) => this.dispatchEvent(new MessageEvent(ev, { data: JSON.stringify(d) }))); }); }
  close() { this.closed = true; this.off?.(); }
};
