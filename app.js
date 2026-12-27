import { h, img, pic, abPic, tip, hide, toast, modal, api, errText, medal, rank } from './ui.js';
import { t, lang, setLang, heroName, abName, itemName, texts, nf } from './i18n.js';
import { heroes, abilities as A, items as I, patch, builds } from '/duel-arena/shared/data/game.js';
import { MODES, MAX_ITEMS, heroOf, learnable, maxLevel, defaultSkills, bonusPts, talentTiers, buyable, cost, slotless, neutrals, enchants, popularBuild, hasBear, BEAR, goldFor } from '/duel-arena/shared/engine/rules.js';
import { playDuel } from './duel.js';

const app = document.getElementById('app'), top = document.getElementById('top');
const S = { user: null, history: [], mode: localStorage.mode in MODES ? localStorage.mode : 'late', attr: 'any', q: '', iq: '', tab: 'upgrade', hero: null, view: 'heroes', b: null, bear: false };
const store = JSON.parse(localStorage.builds ?? '{}');
const key = () => S.hero + ':' + S.mode;
const blank = hero => ({ hero, items: [], talents: [0, 0, 0, 0], neutral: undefined, ench: undefined, skills: undefined });
function setHero(n) { S.hero = n; S.bear = false; S.b = structuredClone(store[key()] ?? popularBuild(n, S.mode)); S.b.hero = n; if (hasBear(n)) S.b.bear ??= { items: [], talents: [] }; if (!store[key()]) for (const x of [S.b, S.b.bear]) if (x) x.talents = [0, 0, 0, 0]; localStorage.hero = n; }
function keep() { store[key()] = S.b; localStorage.builds = JSON.stringify(store); }
const change = () => { keep(); render(); };

// ---------- шапка ----------
function header() {
  top.replaceChildren(h('button.brand', { onclick: () => go('') }, pic('/duel-arena/icon.svg'), t('title')), h('nav', {}, h('button', { onclick: () => go('coverage') }, t('coverage')), h('button', { onclick: () => go('top') }, t('top'))),
    h('div.right', {}, h('button.lang', { onclick: async () => { await setLang(lang === 'ru' ? 'en' : 'ru'); header(); route(); }, 'aria-label': 'Language' }, lang === 'ru' ? 'EN' : 'RU'),
      S.user ? h('button.me', { onclick: () => go('profile') }, medal(S.user.mmr, lang, 30), h('span', {}, h('b', {}, S.user.name), h('small', {}, nf(S.user.mmr)))) : h('button.primary.small', { onclick: () => auth() }, t('login'))));
}
function auth(after) {
  let reg = false; const box = h('form.auth'), close = modal(box);
  const draw = err => { const vals = [...box.querySelectorAll('input')].map(i => i.value); box.replaceChildren(...[h('h2', {}, t(reg ? 'register' : 'login')), h('p.dim', {}, t('authHint')), h('label', {}, t('name'), h('input', { name: 'name', autocomplete: 'username', maxLength: 20, required: true, value: vals[0] ?? '' })), h('label', {}, t('password'), h('input', { name: 'password', type: 'password', autocomplete: reg ? 'new-password' : 'current-password', required: true, value: vals[1] ?? '' })), err ? h('p.err', { role: 'alert' }, err) : null, h('button.primary', { type: 'submit' }, t(reg ? 'register' : 'login')), h('button.link', { type: 'button', onclick: () => { reg = !reg; draw(); } }, t(reg ? 'login' : 'register'))].filter(Boolean)); box.querySelector('input').focus(); };
  box.onsubmit = async e => { e.preventDefault(); const f = new FormData(box); try { await api(reg ? 'register' : 'login', { name: f.get('name'), password: f.get('password') }); await loadMe(); close(); header(); route(); after?.(); } catch (x) { draw(errText(x)); } };
  draw();
}
async function loadMe() { try { const r = await api('me'); S.user = r.user; S.history = r.history; for (const b of r.builds) store[b.hero + ':' + b.mode] ??= b.data; } catch { S.user = null; } }

// ---------- выбор героя и сборка ----------
function heroGrid() {
  const list = heroes.filter(x => (S.attr === 'any' || x.attr === S.attr) && (!S.q || (heroName(x.name) + x.name.replaceAll('_', ' ')).toLowerCase().includes(S.q.toLowerCase())));
  const byAttr = ['str', 'agi', 'int', 'all'].map(a => [a, list.filter(x => x.attr === a).sort((x, y) => heroName(x.name).localeCompare(heroName(y.name)))]).filter(([, l]) => l.length);
  return byAttr.map(([a, l]) => h('section', {}, h('h3.attr', {}, pic(img.attr(a)), t(a), h('small', {}, l.length)), h('div.hgrid', {}, l.map(x => h('button.hcard', { class: S.hero === x.name ? 'sel' : '', 'aria-label': heroName(x.name), title: heroName(x.name), onclick: () => { setHero(x.name); S.view = 'build'; render(); if (innerWidth < 960) scrollTo(0, 0); if (hasBear(x.name)) bearWarn(); } }, pic(img.hero(x.name)), h('span', {}, heroName(x.name)))))));
}
function bearWarn() { const box = h('div.auth', {}, h('h2', {}, t('bearWarn')), h('p', {}, t('bearWarnText')(nf(goldFor(S.hero, S.mode)))), h('button.primary', { onclick: () => close() }, t('ok'))), close = modal(box); }
const slots = b => b.items.filter(k => !slotless(k));
const budget = () => goldFor(S.hero, S.mode) - cost(S.b.items) - cost(S.b.bear?.items ?? []);
const bag = () => S.bear ? S.b.bear : S.b; // чьи предметы и таланты открыты: героя или медведя
function buy(k) {
  const b = bag(); if (slotless(k)) { if (b.items.includes(k)) { b.items = b.items.filter(x => x !== k); return change(); } } else if (slots(b).length >= MAX_ITEMS) return toast(t('full_'));
  if (I[k].cost > budget()) return toast(t('nogold')); b.items.push(k); change();
}
function shop() {
  const q = S.iq.toLowerCase(), max = budget();
  const l = buyable.filter(k => !slotless(k) && (q ? (itemName(k) + k.replaceAll('_', ' ')).toLowerCase().includes(q) : S.tab === 'upgrade' ? I[k].parts : !I[k].parts)).sort((a, b) => I[a].cost - I[b].cost);
  return l.map(k => tip(h('button.item', { class: I[k].cost > max ? 'poor' : '', 'aria-label': `${itemName(k)}, ${I[k].cost}`, onclick: () => buy(k) }, pic(img.item(k)), h('small', {}, I[k].cost)), k, true));
}
function skillRow(hr, lvl) {
  const L = learnable(hr), sk = S.b.skills ?? defaultSkills(hr, lvl), used = L.reduce((s, a) => s + (sk[a] ?? 0), 0), fixed = lvl >= 22, max = lvl + bonusPts(hr, lvl);
  const rest = hr.abilities.filter(a => !L.includes(a) && A[a] && !A[a].f.includes('hidden') || A[a]?.innate || A[a]?.shard || A[a]?.scepter).filter(a => !L.includes(a) && !/empty|hidden\d/.test(a));
  const set = (a, d) => { const n = { ...sk, [a]: (sk[a] ?? 0) + d }; if (n[a] < 0 || n[a] > maxLevel(a, lvl) || used + d > max) return; S.b.skills = n; change(); };
  return h('div.skills', {}, L.map(a => h('div.skill', {}, tip(h('span.ic', {}, abPic(a)), a), h('div.pips', { 'aria-label': `${sk[a]}/${A[a].max ?? (A[a].ult ? 3 : 4)}` }, Array.from({ length: A[a].max ?? (A[a].ult ? 3 : 4) }, (_, i) => h('i', { class: i < (sk[a] ?? 0) ? 'on' : '' }))), fixed ? null : h('div.pm', {}, h('button', { onclick: () => set(a, -1), disabled: !sk[a], 'aria-label': '−' }, '−'), h('button', { onclick: () => set(a, 1), disabled: used >= max || sk[a] >= maxLevel(a, lvl), 'aria-label': '+' }, '+')))),
    rest.map(a => h('div.skill.extra', { class: (A[a].shard && !S.b.items.includes('aghanims_shard')) || (A[a].scepter && !S.b.items.some(k => k.startsWith('ultimate_scepter'))) ? 'off' : '' }, tip(h('span.ic', {}, abPic(a)), a))), fixed ? null : h('span.dim.pts', {}, `${max - used} ${t('points')}`));
}
function talentTree(hr, lvl) {
  const n = talentTiers(lvl), all = lvl >= 30, b = bag();
  return h('div.talents', {}, [3, 2, 1, 0].filter(i => i < n).map(i => { const btn = c => h('button', { class: all || (b.talents[i] ?? 0) === c ? 'on' : '', disabled: all, 'aria-pressed': String((b.talents[i] ?? 0) === c), onclick: () => { b.talents[i] = c; change(); } }, abName(hr.talents[i * 2 + c])); return h('div.tier', {}, btn(1), h('b', {}, [10, 15, 20, 25][i]), btn(0)); }), all ? h('p.dim', {}, t('allTalents')) : null);
}
// Invoker сам выбирает, какую сферу усилят Scepter и Shard
function aghsRow(b) { const cur = b.aghs ?? [3, 3]; return h('div', {}, ['scepter', 'shard'].map((k, i) => [h('h2', {}, t(k)), h('div.seg', {}, ['quas', 'wex', 'exort'].map((o, j) => h('button', { class: cur[i] === j + 1 ? 'on' : '', 'aria-pressed': String(cur[i] === j + 1), onclick: () => { b.aghs = cur.map((v, n) => n === i ? j + 1 : v); change(); } }, abName('invoker_' + o))))]).flat()); }
function pickRow(list, cur, set) { return h('div.picks', {}, list.map(k => tip(h('button.item', { class: cur === k ? 'sel' : '', 'aria-label': itemName(k), 'aria-pressed': String(cur === k), onclick: () => { set(cur === k ? undefined : k); change(); } }, pic(img.item(k))), k, true))); }
function buildPanel() {
  const hr = heroOf(S.hero), M = MODES[S.mode], b = S.b, w = bag(), sl = slots(w), g = budget();
  const up = (k, label) => tip(h('button.agh', { class: w.items.includes(k) ? 'on' : '', 'aria-pressed': String(w.items.includes(k)), onclick: () => buy(k) }, pic(img.item(k)), h('span', {}, label, h('small', {}, I[k].cost))), k, true);
  return h('div.build', {},
    h('div.bench', { class: 'a-' + hr.attr }, h('video', { src: img.video(hr.name), poster: img.poster(hr.name), autoplay: !matchMedia('(prefers-reduced-motion: reduce)').matches, loop: true, muted: true, playsInline: true, 'aria-hidden': 'true' }),
      h('div.id', {}, h('button.link.mob', { onclick: () => { S.view = 'heroes'; render(); } }, '← ' + t('change')), h('h1', {}, heroName(hr.name)), h('p.lvl', {}, pic(img.attr(hr.attr)), `${t(hr.attr)}, ${M.level} ${t('level')}`), h('div.base', {}, [['str', hr.str, hr.strG], ['agi', hr.agi, hr.agiG], ['int', hr.int, hr.intG]].map(([a, x, y]) => h('span', { title: t(a) }, pic(img.attr(a)), Math.floor(x + y * (M.level - 1)), h('small', {}, `+${+y.toFixed(1)}`)))), skillRow(hr, M.level))),
    hasBear(hr.name) ? h('div.seg.wide.whose', {}, [[false, pic(img.icon(hr.name)), heroName(hr.name)], [true, abPic('lone_druid_spirit_bear'), t('bear')]].map(([v, p, n]) => h('button', { class: S.bear === v ? 'on' : '', 'aria-pressed': String(S.bear === v), onclick: () => { S.bear = v; render(); } }, p, n, h('small', {}, `${slots(v ? b.bear : b).length}/${MAX_ITEMS}`)))) : null,
    h('div.cols', {}, h('section.inv', {}, h('div.head', {}, h('h2', {}, t('items')), h('span.gold.money', { class: g < 0 ? 'bad' : '' }, g === Infinity ? t('unlimited') : `${nf(g)} ${t('left')}`), h('span.sp'), h('button.link', { onclick: () => { const p = popularBuild(S.hero, S.mode); S.b = { ...p, talents: b.talents, skills: b.skills, ...(p.bear && { bear: { ...p.bear, talents: b.bear.talents } }) }; change(); } }, t('popular')), h('button.link', { onclick: () => { if (S.bear) w.items = []; else S.b = { ...blank(S.hero), talents: b.talents, skills: b.skills, bear: b.bear }; change(); } }, t('clear'))),
      h('div.slots', {}, Array.from({ length: MAX_ITEMS }, (_, i) => { const k = sl[i]; return k ? tip(h('button.slot', { 'aria-label': `${itemName(k)} ×`, onclick: () => { let n = -1; w.items = w.items.filter(x => slotless(x) || ++n !== i); change(); } }, pic(img.item(k))), k, true) : h('div.slot', { 'aria-label': t('empty') }); })), h('div.aghs', {}, up('aghanims_shard', t('shard')), up('ultimate_scepter_2', t('scepter'))),
      h('div.shophead', {}, h('div.seg', {}, ['upgrade', 'basics'].map(x => h('button', { class: S.tab === x ? 'on' : '', onclick: () => { S.tab = x; render(); } }, t(x)))), h('input.search', { type: 'search', placeholder: t('findItem'), 'aria-label': t('findItem'), value: S.iq, oninput: e => { S.iq = e.target.value; document.querySelector('.shop').replaceChildren(...shop()); } })), h('div.shop', {}, shop())),
      h('section.side', {}, h('h2', {}, t('talents')), talentTree(S.bear ? BEAR : hr, M.level), S.bear ? h('p.dim', {}, t('bearHint')) : [hr.name === 'invoker' ? aghsRow(b) : null, h('h2', {}, t('neutral')), pickRow(neutrals(S.mode), b.neutral, v => { b.neutral = v; }), h('h2', {}, t('ench')), pickRow(enchants(S.mode, hr), b.ench, v => { b.ench = v; })])));
}
function modes() { return h('div.modes', { role: 'tablist' }, Object.entries(MODES).map(([k, m]) => h('button', { role: 'tab', 'aria-selected': String(S.mode === k), class: S.mode === k ? 'on' : '', onclick: () => { S.mode = localStorage.mode = k; if (S.hero) setHero(S.hero); render(); } }, h('b', {}, t(k)), h('small', {}, `${m.level} ${t('level')}, ${m.gold === Infinity ? t('unlimited') : nf(m.gold) + ' ' + t('gold')}`)))); }
function render() {
  hide(); const y = [document.querySelector('.heroes')?.scrollTop, document.querySelector('.shop')?.scrollTop];
  app.className = 'setup v-' + S.view;
  app.replaceChildren(modes(), h('div.panes', {}, h('aside.heroes', {}, h('div.hfilter', {}, h('input.search', { type: 'search', placeholder: t('search'), 'aria-label': t('search'), value: S.q, oninput: e => { S.q = e.target.value; document.querySelector('.hlist').replaceChildren(...heroGrid()); } }), h('div.seg', {}, ['any', 'str', 'agi', 'int', 'all'].map(a => h('button', { class: S.attr === a ? 'on' : '', title: t(a), 'aria-label': t(a), onclick: () => { S.attr = a; render(); } }, a === 'any' ? t('any') : pic(img.attr(a)))))), h('div.hlist', {}, heroGrid())), S.hero ? buildPanel() : null),
    h('div.cta', {}, h('div.who', {}, S.hero ? pic(img.hero(S.hero)) : null, h('b', {}, S.hero ? heroName(S.hero) : '')), h('button.primary', { onclick: () => fight(false) }, t('vsBot')), h('button.ranked', { onclick: () => fight(true) }, S.user ? medal(S.user.mmr, lang, 22) : null, t('ranked'))));
  const a = document.querySelector('.heroes'), b = document.querySelector('.shop'); if (a && y[0]) a.scrollTop = y[0]; if (b && y[1]) b.scrollTop = y[1];
}
async function fight(ranked) {
  if (budget() < 0) return toast(t('overGold')(nf(-budget()))); // старая сборка могла остаться дороже нового лимита
  if (ranked && !S.user) { toast(t('needLogin')); return auth(() => fight(true)); }
  keep(); if (S.user) api('builds', { mode: S.mode, build: S.b }).catch(() => {});
  try { const r = await api('play', { mode: S.mode, build: S.b, ranked }); hide(); header(); document.body.classList.add('dueling');
    playDuel(app, r.ticket, { again: () => fight(ranked), back: () => { document.body.classList.remove('dueling'); loadMe().then(() => { header(); route(); }); } }); }
  catch (e) { toast(errText(e)); }
}

// ---------- прочие страницы ----------
const ago = at => new Date(at).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function profile() {
  const u = S.user; if (!u) return go(''); const r = rank(u.mmr, lang);
  app.className = 'page'; app.replaceChildren(h('div.phead', {}, medal(u.mmr, lang, 96), h('div', {}, h('h1', {}, u.name), h('p', {}, h('b', {}, r.name), `, ${t('rating').toLowerCase()} ${nf(u.mmr)}`), r.next ? h('div.prog', {}, h('i', { style: `width:${Math.max(3, 100 - (r.next - u.mmr) / 1.54)}%` })) : null, h('p.dim', {}, `${t("wins")}: ${u.wins}, ${t("losses")}: ${u.losses}`)), h('button.link', { onclick: async () => { await api('logout', {}); await loadMe(); header(); go(''); } }, t('logout'))), h('h2', {}, t('history')),
    S.history.length ? h('div.hist', {}, S.history.map(m => h('div', { class: m.result > 0 ? 'w' : m.result < 0 ? 'l' : '' }, pic(img.hero(m.hero)), h('span.vs', {}, 'vs'), pic(img.hero(m.foe)), h('span.grow', {}, h('b', {}, t(m.result > 0 ? 'win' : m.result < 0 ? 'lose' : 'draw')), h('small', {}, `${t(m.mode)}, ${m.foe_name ?? t('bot')}, ${ago(m.at)}`)), m.ranked ? h('b.delta', {}, (m.delta > 0 ? '+' : '') + m.delta) : null))) : h('p.dim', {}, t('noHistory')));
}
async function leaders() { app.className = 'page'; app.replaceChildren(h('h1', {}, t('top'))); const l = await api('top'); app.append(l.length ? h('div.lead', {}, l.map((u, i) => h('div', {}, h('span.n', {}, i + 1), medal(u.mmr, lang, 34), h('b.grow', {}, u.name), h('span.dim', {}, `${u.wins}–${u.losses}`), h('b', {}, nf(u.mmr))))) : h('p.dim', {}, t('noHistory'))); }
async function coverage() {
  const { COVER } = await import('/duel-arena/shared/data/coverage.js'); let f = 'all_', q = '';
  const ST = { 2: 'full', 1: 'partial', 0: 'nope', 3: 'na' }, rows = [...heroes.map(x => ({ n: heroName(x.name), pic: img.hero(x.name), list: [...x.abilities, ...(hasBear(x.name) ? BEAR.abilities : [])].filter(a => COVER.a[a]).map(a => ({ k: a, item: false, c: COVER.a[a] })) })), { n: t('items'), list: Object.keys(I).map(k => ({ k, item: true, c: COVER.i[k] })) }];
  const cnt = { full: 0, partial: 0, nope: 0, na: 0 }; for (const r of rows) for (const x of r.list) cnt[ST[x.c.s]]++; const box = h('div.cov');
  const draw = () => { box.replaceChildren(...rows.map(r => { const l = r.list.filter(x => (f === 'all_' || ST[x.c.s] === f) && (!q || (r.n + (x.item ? itemName(x.k) : abName(x.k))).toLowerCase().includes(q))); return l.length ? h('details', { open: !!q }, h('summary', {}, r.pic ? pic(r.pic) : null, h('b', {}, r.n), h('span.dots', {}, l.slice(0, 40).map(x => h('i', { class: ST[x.c.s] })))), h('ul', {}, l.map(x => h('li', {}, tip(h('span.ic', {}, abPic(x.k, x.item)), x.k, x.item), h('div', {}, h('b', {}, x.item ? itemName(x.k) : abName(x.k)), ' ', h('span.tag', { class: ST[x.c.s] }, t(ST[x.c.s])), x.c.n ? h('p', {}, x.c.n[lang]) : null, x.c.t?.length ? h('p', {}, t('deadTal') + ': ' + x.c.t.map(k => abName(k)).join('; ')) : null, x.c.u?.length ? h('p.dim', {}, t('unused') + ': ' + x.c.u.join(', ')) : null))))) : ''; })); };
  app.className = 'page'; app.replaceChildren(h('h1', {}, t('coverage')), h('p.lead2', {}, `${t('covIntro')} ${patch}.`), h('ul.gen', {}, t('covGen').map(x => h('li', {}, x))), h('div.seg.wide', {}, ['all_', 'full', 'partial', 'nope', 'na'].map(x => h('button', { class: f === x ? 'on' : '', onclick: e => { f = x; for (const b of e.currentTarget.parentNode.children) b.classList.toggle('on', b === e.currentTarget); draw(); } }, t(x), x === 'all_' ? '' : ' ' + cnt[x]))), h('input.search', { type: 'search', placeholder: t('search'), 'aria-label': t('search'), oninput: e => { q = e.target.value.toLowerCase(); draw(); } }), box); draw();
}
function go(p) { if (location.hash.slice(1) === p) route(); else location.hash = p; }
function route() { hide(); if (document.body.classList.contains('dueling')) return; const p = location.hash.slice(1); if (p === 'profile') profile(); else if (p === 'top') leaders(); else if (p === 'coverage') coverage(); else render(); scrollTo(0, 0); }
addEventListener('hashchange', route);
setHero(heroOf(localStorage.hero) ? localStorage.hero : 'phantom_assassin');
await loadMe(); header(); route();
