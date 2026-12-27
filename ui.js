import { t, abName, itemName, texts } from './i18n.js';
import { abilities as A, items as I } from '/duel-arena/shared/data/game.js';
const CDN = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/';
export const img = { hero: n => `${CDN}images/dota_react/heroes/${n}.png`, icon: n => `${CDN}images/dota_react/heroes/icons/${n}.png`, item: n => `${CDN}images/dota_react/items/${n}.png`, ab: n => `${CDN}images/dota_react/abilities/${n}.png`, video: n => `${CDN}videos/dota_react/heroes/renders/${n}.webm`, poster: n => `${CDN}videos/dota_react/heroes/renders/${n}.png`, innate: `${CDN}images/dota_react/icons/innate_icon.png`, attr: a => `${CDN}images/dota_react/icons/hero_${{ str: 'strength', agi: 'agility', int: 'intelligence', all: 'universal' }[a]}.png` };
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) if (v === undefined || v === null || v === false) continue; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className += ' ' + v; else if (k === 'style') e.style.cssText = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  e.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false)); return e;
}
export const pic = (src, alt = '', cls = '') => h('img', { src, alt, class: cls, loading: 'lazy', draggable: false, onerror() { if (this.src !== img.innate) this.src = img.innate; } });
export const abPic = (n, item, cls) => pic(item ? img.item(n) : img.ab(n), '', cls);
let tm; export function toast(s) { const e = document.getElementById('toast'); e.textContent = s; e.classList.add('show'); clearTimeout(tm); tm = setTimeout(() => e.classList.remove('show'), 2600); }
export function modal(content, onclose) {
  const layer = document.getElementById('layer'), back = document.activeElement;
  const close = () => { layer.replaceChildren(); document.removeEventListener('keydown', key); back?.focus?.(); onclose?.(); };
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  layer.replaceChildren(h('div.shade', { onclick: e => { if (e.target === e.currentTarget) close(); } }, h('div.modal', { role: 'dialog', 'aria-modal': 'true' }, h('button.x', { onclick: close, 'aria-label': t('close') }, '×'), content)));
  layer.querySelector('input,button:not(.x)')?.focus(); return close;
}
// Всплывающая подсказка: наведение мышью или долгое нажатие на телефоне
let tipEl, hold;
export function tip(el, n, item) {
  const show = () => {
    hide(); const x = texts(n, item), d = (item ? I : A)[n] ?? { f: [], v: {} }, v = k => { const e = d.v[k]; const a = Array.isArray(e) ? e : e?.b; return a && a.some(Boolean) ? [...new Set(a)].join('/') : null; };
    tipEl = h('div.tip', { role: 'tooltip' }, h('b', {}, x[0]), h('div.tipmeta', {}, item && d.cost ? h('span.gold', {}, d.cost) : null, d.f.includes('passive') ? h('span', {}, t('passive')) : null, d.innate ? h('span', {}, t('innate')) : null, v('AbilityManaCost') ? h('span.manac', {}, `${t('mana')} ${v('AbilityManaCost')}`) : null, v('AbilityCooldown') ? h('span', {}, `${t('cd')} ${v('AbilityCooldown')}`) : null),
      item ? stats(d) : null, x[1] ? h('p', {}, x[1]) : null, x[2] ? h('p.up', {}, h('i', {}, t('shard') + ': '), x[2]) : null, x[3] ? h('p.up', {}, h('i', {}, t('scepter') + ': '), x[3]) : null);
    document.body.append(tipEl); const r = el.getBoundingClientRect(), b = tipEl.getBoundingClientRect(); let top = r.top - b.height - 8; if (top < 8) top = Math.min(innerHeight - b.height - 8, r.bottom + 8);
    tipEl.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, r.left + r.width / 2 - b.width / 2)) + 'px'; tipEl.style.top = Math.max(8, top) + 'px';
  };
  el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { clearTimeout(hold); hold = setTimeout(show, 180); } });
  el.addEventListener('pointerleave', hide); el.addEventListener('pointerdown', e => { hide(); if (e.pointerType !== 'mouse') hold = setTimeout(() => { show(); el.dataset.held = 1; }, 450); });
  el.addEventListener('pointerup', () => { clearTimeout(hold); if (el.dataset.held) setTimeout(() => { delete el.dataset.held; }, 50); });
  el.addEventListener('click', e => { if (el.dataset.held) { e.stopImmediatePropagation(); e.preventDefault(); } }, true); return el;
}
export function hide() { clearTimeout(hold); tipEl?.remove(); tipEl = null; }
addEventListener('scroll', hide, true); addEventListener('pointerdown', () => tipEl && hide(), true);
const SN = { bonus_damage: 'damage', bonus_strength: 'str', bonus_agility: 'agi', bonus_intellect: 'int', bonus_armor: 'armor', bonus_attack_speed: 'as', bonus_magical_armor: 'mr', bonus_health_regen: 'hpr', bonus_evasion: 'evasion', spell_amp: 'spellAmp', bonus_movement_speed: 'ms' };
function stats(d) { const l = Object.entries(SN).map(([k, n]) => { const e = d.v[k], v = (Array.isArray(e) ? e : e?.b)?.[0]; return v ? h('span', {}, `${v > 0 ? '+' : ''}${v} ${t(n).toLowerCase()}`) : null; }).filter(Boolean); return l.length ? h('div.tipstats', {}, l) : null; }
export async function api(path, data) { const r = await fetch('/api/' + path, data ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) } : {}); const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error ?? 'server'), j); return j; }
export const errText = e => t('err')[e.error ?? e.message] ?? t('err').server;
const MEDAL = { ru: ['Рекрут', 'Страж', 'Рыцарь', 'Герой', 'Легенда', 'Властелин', 'Божество', 'Титан'], en: ['Herald', 'Guardian', 'Crusader', 'Archon', 'Legend', 'Ancient', 'Divine', 'Immortal'] };
export function rank(mmr, lang) { const m = Math.min(7, Math.floor(mmr / 770)), s = m === 7 ? 0 : Math.min(5, 1 + Math.floor((mmr % 770) / 154)); return { m, s, name: MEDAL[lang][m] + (s ? ' ' + 'I'.repeat(s).replace('IIIII', 'V').replace('IIII', 'IV') : ''), next: m === 7 ? null : (m * 5 + s) * 154 }; }
const MC = ['#8a7a62', '#9c8d74', '#5f9c8f', '#4f9a4c', '#c7a23c', '#c95b38', '#4e8fd1', '#e2c25a'];
export function medal(mmr, lang, size = 44) { const r = rank(mmr, lang), c = MC[r.m]; const e = h('span.medal', { title: r.name }); e.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 2l17 7v14c0 11-7 19-17 23C14 42 7 34 7 23V9z" fill="${c}"/><path d="M24 7l12.500 5.200V23c0 8.500-5.200 14.500-12.500 18C16.700 37.500 11.500 31.500 11.500 23V12.200z" fill="#12191b" opacity=".55"/><path d="${['M24 14l7 12H17z', 'M17 15h14v6l-7 11-7-11z', 'M22 13h4v7h7v4h-7v10h-4V24h-7v-4h7z', 'M24 12l4 8 8 1-6 6 2 9-8-5-8 5 2-9-6-6 8-1z', 'M16 32V17l8 6 8-6v15z', 'M24 11l9 8-3 14H18l-3-14z', 'M24 11c6 5 8 9 8 13a8 8 0 01-16 0c0-4 2-8 8-13z', 'M14 31l-2-14 7 6 5-10 5 10 7-6-2 14z'][r.m]}" fill="${c}"/>${Array.from({ length: r.s }, (_, i) => `<circle cx="${24 + (i - (r.s - 1) / 2) * 7}" cy="44" r="2.300" fill="#f0d489"/>`).join('')}</svg>`; return e; }
