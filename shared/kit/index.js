// Реестр описаний способностей и предметов + автоматические характеристики.
import { ITEMS } from './items.js';
import { HEROES1 } from './heroes1.js';
import { HEROES2 } from './heroes2.js';
import { HEROES3 } from './heroes3.js';
import { HEROES4 } from './heroes4.js';
import { HEROES5 } from './heroes5.js';
import { HEROES6 } from './heroes6.js';
import { HEROES7 } from './heroes7.js';
export const KIT = { ...HEROES1, ...HEROES2, ...HEROES3, ...HEROES4, ...HEROES5, ...HEROES6, ...HEROES7 };
export const ITEM_KIT = ITEMS;

// Стандартные ключи предметов в файлах игры → характеристики движка
export const STAT_KEYS = {
  bonus_damage: 'dmg', bonus_hp: 'hp', bonus_strength: 'str', bonus_str: 'str', bonus_agility: 'agi', bonus_agi: 'agi', bonus_intellect: 'int', bonus_intelligence: 'int', bonus_int: 'int',
  bonus_all_stats: 'all', bonus_stats: 'all', all_stats: 'all', bonus_all_attributes: 'all', bonus_attack_speed: 'as', attack_speed: 'as', bonus_armor: 'armor', armor: 'armor',
  bonus_health: 'hp', bonus_mana: 'mp', bonus_health_regen: 'hpr', health_regen: 'hpr', bonus_regen: 'hpr', hp_regen: 'hpr', bonus_hp_regen: 'hpr', bonus_mana_regen: 'mpr', mana_regen: 'mpr',
  bonus_movement_speed: 'ms', bonus_movement: 'ms', movement_speed: 'ms', bonus_magical_armor: 'mr', bonus_magic_resistance: 'mr', bonus_magic_resist: 'mr', magic_resist: 'mr', bonus_spell_resist: 'mr', magic_resistance: 'mr',
  bonus_evasion: 'evasion', evasion: 'evasion', spell_amp: 'spellAmp', bonus_spell_amp: 'spellAmp', status_resistance: 'sr', slow_resistance: 'slowRes', slow_resist: 'slowRes', bonus_slow_resist: 'slowRes', cast_range_bonus: 'castRange', bonus_cast_range: 'castRange',
  hp_regen_amp: 'restore', health_restoration: 'restore', health_restoration_amp: 'restore', bonus_cooldown: 'cdr', mana_regen_multiplier: 'mprAmp', bonus_mana_regen_pct: 'mprAmp', spell_lifesteal: 'spellLifesteal', lifesteal_percent: 'lifesteal', lifesteal: 'lifesteal',
  bonus_aoe: 'aoe', base_attack_range: 'rangeR', attack_range_bonus: 'range', movement_speed_percent_bonus: 'msPct', bonus_attack_range: 'range', bonus_base_damage: 'baseDmg',
};
export function itemStats(a) {
  const out = {}, skip = new Set(a.kit.noStat ?? []);
  if (a.kit.stats) Object.assign(out, a.kit.stats(a));
  for (const k in a.d.v) if (STAT_KEYS[k] && !skip.has(k) && !(a.kit.src ?? '').includes(k)) { const s = STAT_KEYS[k], v = a.v(k); if (v) out[s] = (out[s] ?? 0) + v; }
  return out;
}
const T = { hp: 'hp', mp: 'mp', strength: 'str', agility: 'agi', intelligence: 'int', all_stats: 'all', movement_speed: 'ms', armor: 'armor', attack_damage: 'dmg', attack_speed: 'as', hp_regen: 'hpr', mp_regen: 'mpr', attack_range: 'range', magic_resistance: 'mr', attack_base_damage: 'baseDmg', cleave: 'cleave', lifesteal: 'lifesteal', spell_aoe: 'aoe', evasion: 'evasion', cast_range: 'castRange', spell_lifesteal: 'spellLifesteal', mana_reduction: 'manaRed', spell_amplify: 'spellAmp', cooldown_reduction: 'cdr' };
export const NO_DUEL_TALENT = /night_vision/;
export function GENERIC(name, v) {
  const n = name.replace('special_bonus_', '');
  if (n === 'unique_beastmaster_5') return { props: { ms: 15 } };
  if (n === 'unique_beastmaster_6') return { props: { hp: 300 } };
  const E = { unique_enchantress_enchant_armor: { armor: 5 }, unique_enchantress_enchant_attackspeed: { as: 30 }, unique_enchantress_enchant_health_damage: { hp: 200, dmg: 30 } }[n];
  if (E) return { props: E };
  if (n === 'unique_faceless_void_4') return { brk: 1, take: e => { if (e.src && !e.hpLoss && e.tgt.g.rnd() * 100 < 20) e.stop = 1; } };
  if (n.startsWith('unique')) return null;
  const key = Object.keys(T).sort((a, b) => b.length - a.length).find(k => n.startsWith(k)); if (!key) return null;
  const raw = Object.values(v)[0], val = Array.isArray(raw) ? raw[0] : raw?.b?.[0] ?? parseFloat(n.slice(key.length + 1).replace('_', '.'));
  return { props: { [T[key]]: val } };
}
