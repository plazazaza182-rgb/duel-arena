// Правила дуэли: режимы, прокачка, бюджет, сборка бота. Общие для сайта и сервера.
import { heroes, abilities as A, items as I, builds, units } from '../data/game.js';

export const MODES = {
  early: { level: 10, gold: 6000, tier: 1 },
  mid: { level: 18, gold: 15000, tier: 3 },
  late: { level: 30, gold: 30000, tier: 4 },
  free: { level: 30, gold: Infinity, tier: 4 },
};
export const MAX_ITEMS = 6;
// Медведь Lone Druid: отдельный боец со своими слотами и талантами, золото общее
export const BEAR = { name: 'lone_druid_bear1', ...units.lone_druid_bear1 }, hasBear = hero => hero === 'lone_druid';
// На 30 уровне у друида с медведем свой общий лимит, даже в режиме без ограничений
export const goldFor = (hero, mode) => hasBear(hero) && MODES[mode].level === 30 ? 35000 : MODES[mode].gold;
// Способности с общим уровнем прокачки
const SHARED = { nevermore_shadowraze2: 'nevermore_shadowraze1', nevermore_shadowraze3: 'nevermore_shadowraze1', morphling_morph_str: 'morphling_morph_agi', troll_warlord_whirling_axes_melee: 'troll_warlord_whirling_axes_ranged', dark_willow_terrorize: 'dark_willow_bedlam', jakiro_liquid_ice: 'jakiro_liquid_fire', oracle_diviners_deck: 'oracle_false_promise', kez_falcon_rush: 'kez_echo_slash', kez_talon_toss: 'kez_grappling_claw', kez_shodo_sai: 'kez_kazurai_katana', kez_ravens_veil: 'kez_raptor_dance' };
export const heroOf = n => heroes.find(h => h.name === n);
export function learnable(h) {
  return h.abilities.filter(a => { const d = A[a]; return d && !d.f.includes('nolearn') && !d.innate && !d.scepter && !d.shard && !d.f.includes('hidden') && !SHARED[a]; });
}
export function maxLevel(a, heroLvl) {
  const d = A[a], cap = d.max ?? (d.ult ? 3 : 4);
  if (d.reqLvl || d.ult) { const q = d.reqLvl ?? 6, st = d.lvlStep ?? 6; return Math.max(0, Math.min(cap, heroLvl < q ? 0 : 1 + Math.floor((heroLvl - q) / st))); }
  return Math.min(cap, Math.ceil(heroLvl / (d.lvlStep ?? 2)));
}
// Invoker получает лишнее очко сфер на 6, 12 и 18 уровнях
export const bonusPts = (h, lvl) => h.name === 'invoker' ? Math.min(3, Math.floor(lvl / 6)) : 0;
export function defaultSkills(h, lvl) {
  const L = learnable(h), out = Object.fromEntries(L.map(a => [a, 0])); let pts = lvl + bonusPts(h, lvl);
  const give = (a, n) => { const k = Math.min(n, pts, maxLevel(a, lvl) - out[a]); if (k > 0) { out[a] += k; pts -= k; } };
  for (const a of L.filter(a => A[a].ult)) give(a, 9);
  const basic = L.filter(a => !A[a].ult);
  for (const a of basic) give(a, 1);
  for (const a of basic) give(a, 9);
  return out;
}
export function levelsFor(h, lvl, skills) {
  const def = defaultSkills(h, lvl), lv = {}; let used = 0;
  const src = skills && validSkills(h, lvl, skills) ? skills : def;
  for (const a of learnable(h)) { lv[a] = src[a] ?? 0; used += lv[a]; }
  for (const a in SHARED) if (lv[SHARED[a]] !== undefined) lv[a] = lv[SHARED[a]];
  const ult = Math.max(0, ...learnable(h).filter(a => A[a].ult).map(a => lv[a]));
  const top = Math.max(1, ...Object.values(lv));
  for (const a of h.abilities) if (lv[a] === undefined && A[a]) {
    const d = A[a], cap = d.max ?? (d.innate ? 4 : 4);
    lv[a] = d.innate ? Math.min(cap, 1 + ult) : d.link && lv[d.link] !== undefined ? lv[d.link] : (d.scepter || d.shard) ? cap : Math.min(cap, cap <= 3 ? Math.max(1, ult) : top);
  }
  return { lv, attr: Math.min(7, Math.max(0, lvl - used)) };
}
export function validSkills(h, lvl, s) {
  const L = learnable(h); let sum = 0;
  if (!s || typeof s !== 'object') return false;
  for (const a of L) { const n = s[a] ?? 0; if (!Number.isInteger(n) || n < 0 || n > maxLevel(a, lvl)) return false; sum += n; }
  return sum <= lvl + bonusPts(h, lvl);
}
// Таланты: пары по 2 на 10/15/20/25; после 27..30 открываются и вторые
export const talentTiers = lvl => [10, 15, 20, 25].filter(x => lvl >= x).length;
export function talentsFor(h, lvl, pick) { // pick: массив 0/1 по уровням
  const n = talentTiers(lvl), extra = [27, 28, 29, 30].filter(x => lvl >= x).length, out = [];
  for (let i = 0; i < n; i++) { const c = pick?.[i] ? 1 : 0; out.push(h.talents[i * 2 + c]); if (i < extra) out.push(h.talents[i * 2 + 1 - c]); }
  return out;
}
export const buyable = Object.keys(I).filter(k => I[k].cost > 0);
export const cost = list => list.reduce((s, k) => s + (I[k]?.cost ?? 0), 0);
export const slotless = k => k === 'aghanims_shard' || k === 'ultimate_scepter_2';
export function neutrals(mode) { const t = MODES[mode].tier; return Object.keys(I).filter(k => I[k].tier === t); }
export function enchants(mode, h) {
  const t = MODES[mode].tier, at = { str: 'strength', agi: 'agility', int: 'intellect', all: 'universal' }[h.attr];
  return Object.keys(I).filter(k => { const e = I[k].ench?.[t]; return e && e.attr.some(a => a === 'global' || a.startsWith(at.slice(0, 5)) || (h.attr === 'all' && a === 'all')); });
}
// Проверка и приведение сборки от клиента (граница доверия на сервере)
export function normalize(c, mode) {
  const M = MODES[mode], h = heroOf(c?.hero); if (!M || !h) return null;
  const bag = l => (Array.isArray(l) ? l : []).filter(k => typeof k === 'string' && Object.hasOwn(I, k) && I[k].cost > 0);
  const items = bag(c.items), pets = hasBear(h.name) ? bag(c.bear?.items) : [], picks = t => Array.isArray(t) ? t : [];
  if (cost(items) + cost(pets) > goldFor(h.name, mode)) return null;
  for (const l of [items, pets]) if (l.filter(k => !slotless(k)).length > MAX_ITEMS || l.some((k, i) => slotless(k) && l.indexOf(k) !== i)) return null;
  const aghs = h.name === 'invoker' ? [0, 1].map(i => [1, 2, 3].includes(c.aghs?.[i]) ? c.aghs[i] : 3) : undefined; // Quas, Wex или Exort для Scepter и Shard
  return {
    hero: h.name, level: M.level, items, aghs, shard: items.includes('aghanims_shard'),
    skills: validSkills(h, M.level, c.skills) ? c.skills : undefined, talents: talentsFor(h, M.level, picks(c.talents)),
    bear: hasBear(h.name) ? { items: pets, talents: talentsFor(BEAR, M.level, picks(c.bear?.talents)) } : undefined,
    neutral: neutrals(mode).includes(c.neutral) ? c.neutral : undefined, ench: enchants(mode, h).includes(c.ench) ? c.ench : undefined, enchLvl: I[c.ench]?.ench?.[M.tier]?.lv ?? 1,
  };
}
const SKIP = new Set(['ward_sentry', 'tpscroll', 'smoke_of_deceit', 'dust', 'clarity', 'tango', 'flask', 'enchanted_mango', 'faerie_fire', 'blood_grenade', 'gem', 'bottle', 'hand_of_midas', 'infused_raindrop', 'quelling_blade', 'magic_stick', 'branches', 'boots', 'ultimate_scepter_2', 'aghanims_shard']);
// Популярные предметы героя (OpenDota), уложенные в бюджет режима
export function popularBuild(hero, mode, rnd = Math.random) {
  const M = MODES[mode], h = heroOf(hero), list = (builds[hero] ?? []).filter(([k]) => !SKIP.has(k));
  const talents = () => [0, 1, 2, 3].map(() => rnd() < 0.5 ? 0 : 1), gold = goldFor(hero, mode), total = gold === Infinity ? 40000 : gold;
  // Медведь дерётся вплотную, поэтому большая часть золота и предметов идёт ему
  const pet = hasBear(hero) ? fill(list.filter(([k]) => k !== 'dragon_lance'), mode, total * 0.6) : null;
  const items = fill(pet ? list.filter(([k]) => !pet.includes(k) || mode === 'early' || /boots|treads/.test(k)) : list, mode, pet ? total - cost(pet) : total);
  const pickOf = a => a.length ? a[Math.floor(rnd() * a.length)] : undefined;
  return { hero, items, talents: talents(), ...(pet && { bear: { items: pet, talents: talents() } }), neutral: pickOf(neutrals(mode)), ench: pickOf(enchants(mode, h)) };
}
function fill(list, mode, gold) {
  const comp = new Set(), addParts = k => { for (const q of I[k]?.parts ?? []) { const p = q.replace('item_', ''); if (!comp.has(p)) { comp.add(p); addParts(p); } } };
  let out = [], boots = false;
  const isBoots = k => /boots|treads|greaves|sabatons|travel/.test(k);
  const minCost = { early: 400, mid: 1300, late: 2000, free: 3500 }[mode];
  for (const [k] of list) {
    const c = I[k].cost; if (out.length >= MAX_ITEMS) break;
    if (c > gold || out.includes(k) || comp.has(k) || (isBoots(k) ? boots : c < minCost || (mode !== 'early' && !I[k].parts && k !== 'blink'))) continue; // после ранней игры детали не берём
    const before = new Set(comp); addParts(k); if (out.some(o => comp.has(o) && !before.has(o))) { const i = out.findIndex(o => comp.has(o)); gold += I[out[i]].cost; out.splice(i, 1); }
    out.push(k); gold -= c; if (isBoots(k)) boots = true;
  }
  if (gold >= 1400 && mode !== 'early') out.push('aghanims_shard');
  return out;
}
