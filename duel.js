import { h, img, pic, abPic, tip, hide, api, medal, modal } from './ui.js';
import { t, lang, heroName, abName, itemName, nf } from './i18n.js';
import { items as ITEMS } from '/duel-arena/shared/data/game.js';
const BEAR = 'lone_druid_bear1', KEYS = ['Q', 'W', 'E', 'D', 'F', 'R'], CODE = { KeyQ: 0, KeyW: 1, KeyE: 2, KeyD: 3, KeyF: 4, KeyR: 5 };
export function playDuel(app, ticket, { again, back }) {
  let side = 0, cfg, snap, over = false, names = [], lastLog = {}, alt = false, speed = 1, paused = false, foe, es, els = {}, R = {}, solo = false, auto = localStorage.auto === '1';
  const cmd = c => api(`play/${ticket}/cmd`, c).catch(() => {});
  const L = t('L'), nm = id => names[id] ?? '?';
  const what = e => e.ab ? (e.it ? itemName(e.ab) : abName(e.ab)) : L.attack;
  function leave() { es?.close(); removeEventListener('keydown', key); removeEventListener('keyup', keyup); }
  function waiting() { app.className = 'duel wait'; app.replaceChildren(h('div.queue', {}, h('div.swords'), h('h1', {}, t('searching')), h('p.dim', {}, t('searchHint')), h('button', { onclick: () => { leave(); back(); } }, t('cancel')))); }
  // ---------- разметка ----------
  function fighter(s) {
    const c = cfg[s], me = s === side, E = {}; els[s] = E;
    return h('section.fighter', { class: me ? 'me' : 'foe' }, E.port = h('div.port', {}, h('video', { src: img.video(c.hero), poster: img.poster(c.hero), autoplay: !matchMedia('(prefers-reduced-motion: reduce)').matches, loop: true, muted: true, playsInline: true, 'aria-hidden': 'true' }), E.state = h('div.state'), E.fx = h('div.fx', { 'aria-hidden': 'true' }), E.cast = h('div.castbar', {}, h('i'), h('span'))),
      h('div.plate', {}, h('div.nm', {}, h('b', {}, heroName(c.hero)), h('small', {}, me ? t('you') : foe.bot ? t('bot') : foe.name, !me && foe.mmr ? h('span', {}, ' ', nf(foe.mmr)) : null)), h('div.bar.hp', {}, E.ghost = h('i.ghost'), E.hp = h('i'), E.sh = h('i.shield'), E.hpT = h('span')), h('div.bar.mp', {}, E.mp = h('i'), E.mpT = h('span')), E.mods = h('div.mods'), E.st = h('div.stats'), me ? null : h('div.foekit', {}, E.ab = h('div.kab'), E.it = h('div.kit'))), E.pets = h('div.pets'));
  }
  function build(d) {
    hide(); side = d.side; cfg = d.cfg; foe = d.foe; solo = d.solo; snap = d.snap; over = false; els = {}; R = { me: { ab: [], it: [] }, bear: { ab: [], it: [] } }; const pal = cfg[side].bear;
    app.className = 'duel'; const order = [side, 1 - side];
    app.replaceChildren(h('div.lane', {}, els.track = h('div.track'), els.clock = h('b.clock', {}, '0:00')), h('div.field', {}, fighter(order[0]), h('section.center', {}, h('h2', {}, t('log')), els.log = h('ol.log', { 'aria-label': t('log') })), fighter(order[1])),
      h('div.dock', {}, h('div.stance', {}, [['attack', 'A'], ['hold', 'S'], ['retreat', 'X']].map(([k, b]) => els['s_' + k] = h('button', { onclick: () => cmd({ stance: k }) }, t(k), h('kbd', {}, b)))), R.me.abs = h('div.abs'), R.me.items = h('div.its'), h('div.misc', {}, els.auto = h('button.auto', { class: auto ? 'on' : '', 'aria-pressed': String(auto), title: t('autoHint'), onclick: toggleAuto }, t('auto'), h('kbd', {}, 'Z')), solo ? h('div.seg', { 'aria-label': t('speed') }, [0.5, 1, 2].map(s => h('button', { class: s === speed ? 'on' : '', onclick: e => { speed = s; cmd({ speed: s }); for (const b of e.currentTarget.parentNode.children) b.classList.toggle('on', b === e.currentTarget); } }, '×' + s))) : null, solo ? els.pause = h('button', { onclick: togglePause }, t('pause')) : null, h('button.quiet', { onclick: () => cmd({ giveUp: true }) }, t('giveUp'))), !pal ? null : els.bear = h('div.bearrow', {}, h('div.bid', { title: t('bearKeys') }, abPic('lone_druid_spirit_bear'), h('div', {}, h('b', {}, t('bear'), h('kbd', {}, 'Shift+')), h('div.bar.hp', {}, els.bhp = h('i'), els.bhpT = h('span')), h('div.bar.mp', {}, els.bmp = h('i')))), h('div.seg', {}, [['attack', 'A'], ['come', 'X']].map(([k, b]) => els['b_' + k] = h('button', { onclick: () => cmd({ bear: true, stance: k === 'come' ? 'retreat' : 'attack' }) }, t(k), h('kbd', {}, b)))), R.bear.abs = h('div.abs'), R.bear.items = h('div.its'))));
    if (auto) cmd({ auto });
    if (solo && speed !== 1) cmd({ speed }); paused = false;
    if (d.countdown) { let n = d.countdown; const c = h('div.count', {}, n); app.append(c); const i = setInterval(() => { n--; if (n > 0) c.textContent = n; else { c.textContent = t('fight'); clearInterval(i); setTimeout(() => c.remove(), 700); } }, 1000); }
    draw(snap);
  }
  function togglePause() { paused = !paused; cmd({ pause: paused }); els.pause.textContent = t(paused ? 'resume' : 'pause'); app.classList.toggle('paused', paused); }
  function toggleAuto() { auto = !auto; localStorage.auto = auto ? '1' : ''; cmd({ auto }); els.auto.classList.toggle('on', auto); els.auto.setAttribute('aria-pressed', auto); }
  // ---------- кнопки ----------
  function btn(a, item, i, bear) {
    const use = self => cmd({ use: a.i, item, self, bear });
    const b = tip(h('button.act', { class: (a.p ? 'pas ' : '') + (item ? 'it' : 'ab'), 'aria-label': item ? itemName(a.n) : abName(a.n), onclick: e => use(e.altKey), oncontextmenu: e => { e.preventDefault(); if (e.pointerType !== 'touch') use(true); } }, abPic(a.n, item), h('i.sweep'), h('b.cd'), h('small.ch'), a.p ? null : h('kbd', {}, item ? i + 1 : KEYS[i] ?? ''), a.mc ? h('small.mc', {}, a.mc) : null), a.n, item); b._a = a; return b;
  }
  function buttons(me, r = R.me, bear = false) {
    const s = me.ab.map(a => a.n + a.p).join() + '|' + me.it.map(a => a.n).join();
    if (s !== r.sig) { r.sig = s; hide(); let n = 0; const act = me.ab.filter(a => !a.p), pas = me.ab.filter(a => a.p); r.ab = [...act.map(a => btn(a, false, n++, bear)), ...pas.map(a => btn(a, false, 9, bear))]; n = 0; const use = me.it.filter(a => !a.p), pi = me.it.filter(a => a.p && !/^(aghanims_shard|ultimate_scepter_2)$/.test(a.n)); r.it = [...use.map(a => btn(a, true, n++, bear)), ...pi.map(a => btn(a, true, 9, bear))]; r.abs.replaceChildren(...r.ab); r.items.replaceChildren(...r.it); }
    for (const [list, src] of [[r.ab, me.ab], [r.it, me.it]]) for (const b of list) { const a = src.find(x => x.i === b._a.i); if (!a) continue; b._a = a; const cd = a.cd > 0.05; b.classList.toggle('cooling', cd); b.classList.toggle('nomana', a.no === 'mana'); b.classList.toggle('locked', a.no === 'silence' || a.no === 'cc' || a.no === 'root' || a.no === 'cond'); b.classList.toggle('on', !!a.on); b.querySelector('.cd').textContent = cd ? (a.cd >= 10 ? Math.ceil(a.cd) : a.cd.toFixed(1)) : ''; b.style.setProperty('--p', cd && a.max ? Math.min(1, a.cd / a.max) : 0); b.querySelector('.ch').textContent = a.ch ?? ''; }
  }
  // ---------- кадр ----------
  function draw(s) {
    snap = s; const H = [0, 1].map(i => s.u.find(u => u.side === i && u.s)); for (const u of s.u) names[u.id] = u.s ? heroName(u.n) : u.n === BEAR ? t('bear') + (u.ill ? '′' : '') : u.h ? heroName(u.n) + '′' : u.by ? (Object.hasOwn(ITEMS, u.by) ? itemName : abName)(u.by) : u.n;
    els.clock.textContent = `${Math.floor(s.t / 60)}:${String(Math.floor(s.t % 60)).padStart(2, '0')}`;
    H.forEach((u, i) => {
      const E = els[i], p = u.hp / u.mh * 100; E.hp.style.width = E.ghost.style.width = p + '%'; E.mp.style.width = (u.mm ? u.mp / u.mm * 100 : 0) + '%'; E.sh.style.width = Math.min(100, (u.bar ?? 0) / u.mh * 100) + '%';
      E.hpT.textContent = `${nf(u.hp)} / ${nf(u.mh)}` + (u.bar ? ` +${nf(u.bar)}` : ''); E.mpT.textContent = `${nf(u.mp)} / ${nf(u.mm)}`;
      const st = u.st.filter(k => t('st')[k]); E.state.textContent = st.slice(0, 2).map(k => t('st')[k]).join(', '); E.state.className = 'state ' + (st.some(k => ['stun', 'hex', 'sleep', 'silence', 'root', 'disarm', 'fear', 'taunt', 'break', 'mute', 'leash'].includes(k)) ? 'bad' : st.length ? 'good' : ''); E.port.classList.toggle('inv', u.st.includes('invis')); E.port.classList.toggle('gone', u.st.includes('banish')); E.port.classList.toggle('dead', !u.a); E.port.classList.toggle('stunned', st.includes('stun'));
      const c = u.c ?? u.ch; E.cast.classList.toggle('show', !!c); if (c) { E.cast.lastChild.textContent = u.ch?.[2] ? itemName(c[0]) : abName(c[0]); E.cast.firstChild.style.width = u.ch ? u.ch[1] * 100 + '%' : '100%'; }
      const ms = u.m.map(m => m.join()).join('|').replace(/\.\d/g, ''); if (E.msig !== ms) { E.msig = ms; E.mods.replaceChildren(...u.m.slice(0, 14).map(([n, left, st, bad, it]) => h('span.mod', { class: bad ? 'bad' : '', title: it ? itemName(n) : abName(n) }, abPic(n, it), st ? h('b', {}, st) : null, left ? h('small', {}, Math.ceil(left)) : null))); }
      const q = u.s, ss = [q.dmg, q.as, q.arm, q.mr, q.ms, q.ev].join(); if (E.ssig !== ss) { E.ssig = ss; E.st.replaceChildren(...[['damage', q.dmg], ['as', q.as], ['armor', q.arm], ['mr', q.mr + '%'], ['ms', q.ms], ...(q.ev ? [['evasion', q.ev + '%']] : [])].map(([k, v]) => h('span', {}, h('small', {}, t(k)), h('b', {}, v)))); }
      if (E.ab) { const ks = u.ab.map(a => a.n + (a.cd > 0.05 ? Math.ceil(a.cd) : '')).join() + u.it.map(a => a.n + (a.cd > 0.05 ? Math.ceil(a.cd) : '')).join(); if (E.ksig !== ks) { E.ksig = ks; const k = (a, it) => tip(h('span.k', { class: a.cd > 0.05 ? 'cooling' : '' }, abPic(a.n, it), a.cd > 0.05 ? h('b', {}, Math.ceil(a.cd)) : null), a.n, it); hide(); E.ab.replaceChildren(...u.ab.map(a => k(a, false))); E.it.replaceChildren(...u.it.map(a => k(a, true))); } }
      const pets = s.u.filter(x => x.side === i && !x.s), ps = pets.map(x => x.id + ':' + Math.round(x.hp / x.mh * 20)).join(); if (E.psig !== ps) { E.psig = ps; E.pets.replaceChildren(...pets.slice(0, 12).map(x => h('button.pet', { title: names[x.id] + (x.it?.length ? ': ' + x.it.map(a => itemName(a.n)).join(', ') : ''), disabled: i === side, onclick: () => cmd({ focus: x.id, stance: 'attack' }) }, x.h && x.n !== BEAR ? pic(img.hero(x.n)) : abPic(x.n === BEAR ? 'lone_druid_spirit_bear' : x.by, Object.hasOwn(ITEMS, x.by)), h('i', { style: `width:${x.hp / x.mh * 100}%` })))); }
    });
    // линия боя: положение, дальность атаки, снаряды
    const X = x => (side ? 3000 - x : x) / 30; const me = H[side], f = H[1 - side], K = [];
    const lo = Math.max(0, me.x - me.s.rng - 48), hi = Math.min(3000, me.x + me.s.rng + 48);
    K.push(h('i.reach', { style: `left:${Math.min(X(lo), X(hi))}%;width:${(hi - lo) / 30}%` }));
    for (const x of s.u) if (!x.s) K.push(h('i.mini', { class: x.side === side ? 'me' : 'foe', style: `left:${X(x.x)}%` }));
    for (const p of s.p) K.push(h('i.shot', { class: p[2] === side ? 'me' : 'foe', style: `left:${X(p[0])}%` }));
    els.track.querySelectorAll(':scope>i').forEach(e => e.remove()); els.track.append(...K);
    for (const u of [f, me]) { const w = u === me ? 'me' : 'foe'; els['tk' + w] ??= els.track.appendChild(h('span.tok', { class: w }, pic(img.icon(u.n)))); if (els['tk' + w].parentNode !== els.track) els.track.append(els['tk' + w]); els['tk' + w].style.left = X(u.x) + '%'; els['tk' + w].classList.toggle('inv', u.st.includes('invis')); }
    els.dist ??= els.track.appendChild(h('b.dist')); if (els.dist.parentNode !== els.track) els.track.append(els.dist); els.dist.textContent = Math.abs(me.x - f.x); els.dist.style.left = (X(me.x) + X(f.x)) / 2 + '%';
    for (const k of ['attack', 'hold', 'retreat']) els['s_' + k].classList.toggle('on', me.or === k);
    buttons(me);
    if (els.bear) {
      const b = s.u.find(u => u.side === side && u.n === BEAR && u.ab); els.bear.classList.toggle('dead', !b); els.bhp.style.width = b ? b.hp / b.mh * 100 + '%' : 0; els.bhpT.textContent = b ? `${nf(b.hp)} / ${nf(b.mh)}` : 0;
      if (b) { els.bmp.style.width = b.mp / b.mm * 100 + '%'; els.b_attack.classList.toggle('on', b.or !== 'retreat'); els.b_come.classList.toggle('on', b.or === 'retreat'); buttons(b, R.bear, true); }
    }
  }
  // ---------- журнал и эффекты ----------
  function line(cls, text, e, key) {
    const who = snap.u.find(u => u.id === (e.src ?? e.tgt)), mine = (who?.side ?? side) === side, li = h('li', { class: `${cls} ${mine ? 'me' : 'foe'}` }, h('time', {}, e.t.toFixed(1)), e.ab ? abPic(e.ab, e.it) : who && !who.s && !who.h && who.by ? abPic(who.by, Object.hasOwn(ITEMS, who.by)) : pic(img.icon(who?.n ?? cfg[side].hero)), h('span', {}, text));
    const stick = els.log.scrollHeight - els.log.scrollTop - els.log.clientHeight < 40; els.log.append(li); while (els.log.children.length > 160) els.log.firstChild.remove(); if (stick) els.log.scrollTop = 1e6; if (key) lastLog[key] = { li, t: e.t, n: e.amt }; return li;
  }
  function float(id, text, cls, big) { const u = snap.u.find(x => x.id === id); if (!u?.s) return; const fx = els[u.side].fx; if (fx.children.length > 14) fx.firstChild.remove(); const e = h('b', { class: cls, style: `left:${18 + Math.random() * 58}%;top:${26 + Math.random() * 34}%;font-size:${big}px` }, text); fx.append(e); e.addEventListener('animationend', () => e.remove()); }
  function flash(id, n, it) { const u = snap.u.find(x => x.id === id); if (!u?.s) return; const e = h('span.spell', {}, abPic(n, it)); els[u.side].fx.append(e); e.addEventListener('animationend', () => e.remove()); }
  function event(e) {
    const n = nf(e.amt ?? 0), merge = (k, mk) => { const l = lastLog[k]; if (l && e.t - l.t < 1.3 && l.li.isConnected) { l.n += e.amt; l.li.querySelector('span').textContent = mk(nf(l.n)); return true; } return false; };
    if (e.k === 'dmg') {
      if (e.amt < 0.5) return; const heroHit = snap.u.find(x => x.id === e.tgt)?.s; float(e.tgt, '-' + n, e.crit ? 'crit' : e.type, Math.min(46, 15 + Math.sqrt(e.amt) * 0.95)); if (heroHit && e.amt > 0) { const p = els[snap.u.find(x => x.id === e.tgt).side].port; p.classList.remove('hit'); void p.offsetWidth; p.classList.add('hit'); }
      const mk = v => e.type === 'hp' || !e.src ? L.self(nm(e.tgt), v, what(e)) : e.ab ? L.dmg(nm(e.src), nm(e.tgt), v, what(e)) : (e.crit ? L.crit : L.hit)(nm(e.src), nm(e.tgt), v), key = 'd' + e.src + e.tgt + e.ab;
      if ((e.ab || !snap.u.find(x => x.id === e.src)?.s) && merge(key, mk)) return; line('dmg ' + (e.crit ? 'crit' : e.type), mk(n), e, key);
    } else if (e.k === 'heal') { if (e.amt > 8) float(e.tgt, '+' + n, 'heal', 18); const s = e.ab ? what(e) : e.ls === 1 ? L.ls : e.ls === 2 ? L.sls : '', mk = v => L.heal(nm(e.tgt), v, s), key = 'h' + e.tgt + s; if (merge(key, mk)) return; line('heal', mk(n), e, key); }
    else if (e.k === 'mana' || e.k === 'burn') { const mk = v => L[e.k](nm(e.tgt), v, what(e)), key = e.k + e.tgt + e.ab; if (!merge(key, mk)) line('mana', mk(n), e, key); }
    else if (e.k === 'cast') { flash(e.src, e.ab, e.it); line('cast', L.cast(nm(e.src), what(e)), e); }
    else if (e.k === 'cc') { float(e.tgt, t('st')[e.st] ?? e.st, 'ccf', 20); line('cc', L.cc(nm(e.tgt), t('st')[e.st] ?? e.st, e.dur, what(e)), e); }
    else if (e.k === 'miss') { float(e.tgt, lang === 'ru' ? 'мимо' : 'miss', 'miss', 16); line('miss', L.miss(nm(e.src), nm(e.tgt)), e); }
    else if (e.k === 'buff') line('buff', L.buff(nm(e.tgt), what(e), e.dur), e);
    else if (e.k === 'purge') line('buff', L.purge(nm(e.tgt), what(e)), e);
    else if (e.k === 'absorb') { const mk = v => L.absorb(nm(e.tgt), v), key = 'a' + e.tgt; if (!merge(key, mk)) line('buff', mk(n), { ...e, src: e.tgt }, key); }
    else if (e.k === 'summon') line('cast', (e.ill ? L.ill : L.summon)(nm(e.src), what(e), e.n), e);
    else if (e.k === 'block' || e.k === 'reflect') line('buff', L[e.k](nm(e.src), what(e)), e);
    else if (e.k === 'revive' || e.k === 'death' || e.k === 'spirit') line('death', L[e.k](nm(e.tgt)), { ...e, src: e.tgt, ab: undefined });
  }
  function end(d) {
    over = true; leave(); const w = d.result > 0 ? 'win' : d.result < 0 ? 'lose' : 'draw';
    const btns = h('div.row', {}, h('button.primary', { onclick: () => { again(); } }, t('rematch')), h('button', { onclick: back }, t('toSetup')));
    app.append(h('div.result', { class: w, role: 'dialog', 'aria-label': t(w) }, h('div.card', {}, h('h1', {}, t(w)), h('div.pair', {}, [side, 1 - side].map(s => h('div', {}, pic(img.hero(cfg[s].hero)), h('b', {}, nf(d.dealt[s])), h('small', {}, t('dealt'))))), h('p', {}, `${t('time')}: ${Math.round(d.t)} ${t('secs')}`), d.timeout ? h('p.dim', {}, t('timeout')) : null, d.mmr !== null && d.delta !== 0 ? h('div.mm', {}, medal(d.mmr, lang, 56), h('b', {}, nf(d.mmr)), h('span', { class: d.delta > 0 ? 'up' : 'down' }, (d.delta > 0 ? '+' : '') + d.delta)) : null, btns))); btns.firstChild.focus();
  }
  // ---------- управление ----------
  function key(e) {
    if (e.target.matches('input') || over || !snap || e.ctrlKey || e.metaKey) return; if (e.key === 'Alt') { alt = true; e.preventDefault(); return; }
    const press = b => { if (b && !b._a.p) { cmd({ use: b._a.i, item: b.classList.contains('it'), self: e.altKey, bear }); b.classList.add('press'); setTimeout(() => b.classList.remove('press'), 120); } };
    const bear = e.shiftKey && !!els.bear, r = bear ? R.bear : R.me;
    if (e.repeat) return; if (e.code in CODE) { press(r.ab[CODE[e.code]]); e.preventDefault(); } else if (/^Digit[1-9]$/.test(e.code)) { press(r.it[+e.code[5] - 1]); e.preventDefault(); } else if (e.code === 'KeyA') cmd({ stance: 'attack', bear }); else if (e.code === 'KeyS' && !bear) cmd({ stance: 'hold' }); else if (e.code === 'KeyX') cmd({ stance: 'retreat', bear }); else if (e.code === 'KeyZ') toggleAuto(); else if (e.code === 'Space' && solo) { e.preventDefault(); togglePause(); }
  }
  const keyup = e => { if (e.key === 'Alt') alt = false; };
  addEventListener('keydown', key); addEventListener('keyup', keyup); waiting();
  es = new EventSource('/api/play/' + ticket);
  es.addEventListener('start', e => build(JSON.parse(e.data)));
  es.addEventListener('tick', e => { const d = JSON.parse(e.data); if (!cfg) return; draw(d); for (const x of d.log) event(x); });
  es.addEventListener('end', e => end(JSON.parse(e.data)));
  es.addEventListener('fail', () => { leave(); modal(h('p', {}, t('failed'))); back(); });
}
