// Симуляция дуэли. Не зависит от браузера и сервера: одинаковый код для сайта, сервера и телефона.
import { heroes as HEROES, units as UNITS, items as ITEMS, abilities as ABIL } from '../data/game.js';
import { Unit, Ability, armorMult, clamp } from './unit.js';
import { KIT, ITEM_KIT, GENERIC, itemStats } from '../kit/index.js';
import { botThink } from './bot.js';
import { levelsFor } from './rules.js';

export const TICK = 1 / 30, ARENA = 3000, TIME_LIMIT = 120;
const heroByName = Object.fromEntries(HEROES.map(h => [h.name, h]));
const prdC = new Map();
// Псевдослучайное распределение Dota: шанс растёт с каждой неудачей
function prdConst(p) {
  if (p <= 0) return 0; if (p >= 1) return 1;
  const key = Math.round(p * 1e4); if (prdC.has(key)) return prdC.get(key);
  let lo = 0, hi = p;
  for (let i = 0; i < 40; i++) {
    const c = (lo + hi) / 2; let on = 0, avg = 0;
    for (let n = 1, N = Math.ceil(1 / c); n <= N; n++) { const q = Math.min(1, n * c) * (1 - on); on += q; avg += n * q; }
    if (1 / avg > p) hi = c; else lo = c;
  }
  prdC.set(key, lo); return lo;
}

export class Duel {
  constructor(a, b, { seed = 1, bots = [] } = {}) {
    Object.assign(this, { KIT, nightUntil: 0, t: 0, units: [], heroes: [], timers: [], zones: [], projs: [], events: [], nextId: 1, over: null, UNITS, seed: seed >>> 0 || 1 });
    this.bots = new Set(bots); this.auto = new Set(); // auto: двигает игрок, способности и предметы жмёт бот
    [a, b].forEach((c, side) => {
      const u = this.makeHero(side, c); this.heroes[side] = u; this.units.push(u);
      u.x = side ? ARENA / 2 + 500 : ARENA / 2 - 500;
    });
    for (const u of this.heroes) { this.setup(u); u.calc(true); u.hp = u.s.hp; u.mp = u.s.mp; }
    for (const u of this.heroes) u.fire('spawn', {});
  }
  rnd() { // mulberry32
    let t = this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  prd(ab, pct, key = '') {
    if (ab.u?.s.luck) pct *= Math.max(0, 1 + ab.u.s.luck / 100);
    const c = prdConst(pct / 100), k = '_prd' + key; ab[k] = (ab[k] ?? 0) + 1;
    if (this.rnd() < c * ab[k]) { ab[k] = 0; return true; } return false;
  }
  log(e) { this.events.push({ t: +this.t.toFixed(2), ...e }); }

  // ---------- создание бойцов ----------
  makeHero(side, c) {
    const base = heroByName[c.hero];
    if (!base) throw new Error('нет героя ' + c.hero);
    const u = new Unit(this, side, base, { hero: true, lvl: c.level, ranged: base.proj > 0, cfg: c });
    const items = (c.items ?? []).filter(Boolean);
    u.scepter = items.some(i => /^ultimate_scepter/.test(i)); u.shard = !!c.shard || items.includes('aghanims_shard');
    u.talents = new Set((c.talents ?? []).map(t => t.replace('special_bonus_', '')));
    return u;
  }
  setup(u) {
    const c = u.cfg, L = c.lv ? { lv: c.lv, attr: 0 } : levelsFor(u.base, c.level, c.skills);
    u.attrPts = L.attr;
    u.calc(true);
    for (const name of u.base.abilities) {
      const d = ABIL[name]; if (!d) continue;
      const lvl = L.lv[name] ?? 0;
      if ((d.scepter && !u.scepter) || (d.shard && !u.shard)) continue;
      const a = new Ability(u, name, lvl, false, KIT[name]);
      if (!lvl) { a.unlearned = true; }
      a.hidden = !lvl || (d.f.includes('hidden') && !d.scepter && !d.shard) || !!KIT[name]?.hidden;
      u.abs.push(a);
    }
    for (const t of u.base.talents) if (u.talents.has(t.replace('special_bonus_', ''))) {
      const g = GENERIC(t, ABIL[t]?.v ?? {}); if (g) this.addMod(u, { id: t, perm: 1, hiddenIcon: 1, ...g });
    }
    const list = [...(c.items ?? []).filter(Boolean)];
    if (c.neutral) list.push(c.neutral); if (c.ench) list.push(c.ench);
    for (const n of list) this.giveItem(u, n, c);
    for (const a of u.abs) if (!a.unlearned) this.initAbility(a);
  }
  giveItem(u, n, c = {}) {
    const a = new Ability(u, n, ITEMS[n]?.lvl ?? 1, true, ITEM_KIT[n]);
    if (/^enhancement_/.test(n)) { a.lvl = c.enchLvl ?? 1; const b = u.items.find(i => i.name === 'enchanters_bauble'); if (b) a.boost = 1 + b.v('enchantment_bonus_base') / 100; }
    u.items.push(a);
    const props = itemStats(a);
    if (Object.keys(props).length) this.addMod(u, { id: 'item:' + n, multi: 1, perm: 1, hiddenIcon: 1, props, ab: a, isItemStat: 1 });
    this.initAbility(a);
    return a;
  }
  initAbility(a) {
    const k = a.kit;
    if (k.init) k.init(a);
    if (k.set) k.set(a);
    if (k.p) { let p = typeof k.p === 'function' ? k.p(a) : k.p; for (const m of Array.isArray(p) ? p : [p]) if (m) a.pm = this.addMod(a.u, { id: a.name, src: a.u, ab: a, perm: 1, passive: 1, brk: !!a.d.brk && !a.isItem, hiddenIcon: 1, ...m }); }
    if (k.orb) { a.auto = true; const o = k.orb; this.addMod(a.u, { id: a.name + ':orb', src: a.u, ab: a, perm: 1, hiddenIcon: 1,
      pre: atk => { if (!a.auto || atk.noProc || atk.src.ill || !this.orbReady(a)) return; atk.orbs.push(a); o.pre?.(a, atk); a.u.mp -= a.mana; if (a.v('AbilityCooldown') > 0) a.cd = a.cooldown; if (a.maxCh) a.ch--; },
      hit: atk => { if (atk.orbs.includes(a)) o.hit?.(a, atk.tgt, atk); } }); }
    if (k.aura) this.addMod(a.u, { id: a.name + ':aura', src: a.u, ab: a, perm: 1, hiddenIcon: 1, brk: !!a.d.brk && !a.isItem, every: 0.2, tick: () => { const o = k.aura(a); if (!o) return; const r = o.r ?? 99999; for (const t of o.ally ? a.allies(r) : a.foes(r)) if (!o.heroOnly || t.hero) this.addMod(t, { id: a.name + ':aura:fx', src: a.u, ab: a, dur: 0.5, debuff: !o.ally, disp: 'no', noRes: 1, ...o.mod }); } });
    if (k.toggleOn && a.f.has('toggle')) this.toggle(a, true);
  }
  orbReady(a) { return a.cd <= 0 && a.u.mp >= a.mana && !a.u.st.silence && (!a.maxCh || a.ch > 0) && !a.unlearned; }

  // ---------- модификаторы ----------
  addMod(u, m) {
    if (!u.alive && !m.perm) return null;
    const src = m.src;
    m.debuff ??= false;
    if (m.debuff && src && src.side !== u.side) {
      if (u.st.invuln && !m.pierceInvuln) return null;
      m.pierce ??= !!m.ab?.d.pierce;
      if (u.st.bkb && !m.pierce && m.st && !m.keep) return null; // контроль без пробивания не накладывается
      if (m.dur && !m.noRes) m.dur *= Math.max(0, 1 - u.s.sr / 100) * (1 + (src.s?.debuffAmp ?? 0) / 100);
    }
    m.disp ??= m.ab?.d.disp ?? 'yes';
    m.u = u; m.born = this.t;
    if (m.dur !== undefined) m.end_ = this.t + m.dur;
    if (m.every) m.next = this.t + (m.first ?? m.every);
    if (m.max && m.stacks === undefined) m.stacks = 1;
    const old = !m.multi && u.mods.find(o => o.id === m.id && (o.src === src || !m.perSrc));
    if (old) {
      if (m.max) { old.stacks = Math.min(m.max, (old.stacks ?? 1) + (m.stacks ?? 1)); if (m.dur !== undefined) old.end_ = Math.max(old.end_ ?? 0, m.end_); if (m.props) old.props = m.props; return old; }
      if (m.weak && old.power > m.power) { return old; }
      if (m.dur !== undefined && !m.replace) { m.end_ = Math.max(m.end_, old.end_ ?? 0); }
      if (old.every && m.every && m.keepTick !== false) m.next = old.next;
      if (m.barrier && m.addBarrier) m.barrier.amt += old.barrier?.amt ?? 0;
      u.mods[u.mods.indexOf(old)] = m;
      if (old.end && m.replace) old.end(old);
    } else u.mods.push(m);
    if (m.debuff && src && m.dur) { u.fire('debuffed', { m, src }); }
    const ctrl = m.st && Object.keys(m.st).find(k => ['stun', 'hex', 'root', 'silence', 'disarm', 'taunt', 'fear', 'sleep', 'banish', 'break', 'mute', 'leash'].includes(k));
    if (ctrl && m.debuff && !old && m.dur > 0.05) this.log({ k: 'cc', src: src?.id, tgt: u.id, ab: m.ab?.name, it: m.ab?.isItem, st: ctrl, dur: +m.dur.toFixed(1) });
    else if (!m.debuff && !old && m.dur > 1 && !m.quiet && !m.hiddenIcon && u.hero) this.log({ k: 'buff', src: src?.id, tgt: u.id, ab: m.ab?.name, it: m.ab?.isItem, dur: +m.dur.toFixed(1) });
    if (m.start) m.start(m);
    u.calc();
    if (u.cc || (u.held && (u.casting || u.chan)) || (u.st.silence && u.chan && !u.chan.ab.isItem)) this.interrupt(u);
    return m;
  }
  removeMod(m, why = 'end') {
    const i = m.u.mods.indexOf(m); if (i < 0) return;
    m.u.mods.splice(i, 1); m.why = why; m.end?.(m); if (m.u.alive) m.u.calc();
  }
  purge(u, strong, side = 'debuff', by) {
    let n = 0;
    for (const m of [...u.mods]) if (!m.perm && !!m.debuff === (side === 'debuff') && m.disp !== 'no' && (strong || m.disp === 'yes')) { this.removeMod(m, 'purge'); n++; }
    if (n && by) this.log({ k: 'purge', src: by.u.id, tgt: u.id, ab: by.name, it: by.isItem, n });
    return n;
  }
  interrupt(u) {
    if (u.casting) { u.casting = null; }
    if (u.chan) { const c = u.chan; u.chan = null; c.done?.(false); }
    u.swing = null;
  }

  // ---------- урон и лечение ----------
  damage(e) {
    const { src, tgt: u, ab } = e;
    if (!u.alive || !(e.amt > 0) || this.over) return 0;
    if ((u.st.invuln || u.st.banish) && !e.hpLoss && !e.force) return 0;
    const s = u.s, enemy = src && src.side !== u.side;
    e.raw = e.amt;
    const pierce = e.pierce ?? !!ab?.d.pierce;
    if (u.st.bkb && !e.attack && !pierce && !e.hpLoss && (e.type === 'pure' || e.reflect)) return 0;
    if (u.pips) { u.pipHp = 0; }
    if (!e.hpLoss) {
      if (src) {
        if (!e.attack && !e.reflect && !e.noAmp) e.amt *= 1 + ((src.pal ? src : src.master)?.s.spellAmp ?? 0) / 100;
        src.fire('deal', e);
        if (!e.reflect) e.amt *= src.s.out ?? 1;
      }
      u.fire('take', e);
      if (!(e.amt > 0) || e.stop) return 0;
      if (e.type === 'physical') {
        if (u.st.ethereal && !src?.st.hitsEthereal) return 0;
        if (e.block && !e.atk?.noBlock) e.amt = Math.max(0, e.amt - e.block);
        e.amt *= armorMult(s.armor - (e.armorPen ?? 0)) * (1 + s.incPhys / 100);
      } else if (e.type === 'magical') e.amt *= Math.max(0, 1 - s.mr / 100) * (1 + s.incMag / 100);
      else e.amt *= 1 + s.incPure / 100;
      e.amt *= s.inc;
      if (u.dmgTaken) e.amt *= u.dmgTaken;
    }
    if (u.st.healDmg && !e.hpLoss) { this.heal(u, e.amt, u.st.healDmg.ab); return 0; }
    // барьеры
    if (!e.hpLoss) for (const m of [...u.mods]) if (m.barrier && !m.hideBar && e.amt > 0 && (m.barrier.type === 'all' || m.barrier.type === e.type)) {
      const cut = Math.min(m.barrier.amt, e.amt * (m.barrier.pct ?? 1)); m.barrier.amt -= cut; e.amt -= cut; e.absorbed = (e.absorbed ?? 0) + cut; m.absorbed?.(cut, e);
      if (m.barrier.amt <= 0.01 && !m.barrier.keep) this.removeMod(m, 'broken');
    }
    for (const m of [...u.mods]) if (m.delay && e.amt > 0 && !e.hpLoss) { m.delay(e.amt, e); e.amt = 0; }
    if (e.absorbed) this.log({ k: 'absorb', src: src?.id, tgt: u.id, ab: ab?.name, it: ab?.isItem, amt: Math.round(e.absorbed) });
    let amt = e.amt;
    const floor = Math.max(s.minHp, e.nonLethal ? 1 : 0);
    if (floor && u.hp - amt < floor) amt = Math.max(0, u.hp - floor);
    u.hp -= amt; e.done = amt;
    if (amt > 0) {
      if (u.taken) u.taken += amt; else u.taken = amt;
      if (src) { src.master.dealt = (src.master.dealt ?? 0) + (u.hero && !u.ill ? amt : 0); }
      this.log({ k: 'dmg', src: src?.id, tgt: u.id, ab: ab?.name, it: ab?.isItem, amt, type: e.hpLoss ? 'hp' : e.type, atk: e.attack && !e.sub ? 1 : 0, crit: e.crit ? Math.round(e.crit) : 0, dot: e.dot ? 1 : 0, refl: e.reflect ? 1 : 0 });
      if (!e.hpLoss) { u.lastHurt = this.t; if (enemy && src.master === u.foe && !e.dot) u.lastHeroHurt = this.t; }
      for (const m of [...u.mods]) if (m.breakOnDmg && !e.hpLoss && (typeof m.breakOnDmg !== 'function' || m.breakOnDmg(e)) && this.t > m.born + (m.grace ?? 0)) this.removeMod(m, 'dmg');
      // вампиризм
      if (src?.alive && enemy && !e.reflect && !e.hpLoss && e.type !== 'pure' && !u.st.ward) {
        const real = Math.min(amt, amt + Math.max(0, u.hp)), non = u.hero && !u.ill;
        if (e.attack && !e.noLs && e.type === 'physical' && (src.s.lifesteal || e.ls)) this.heal(src, real * (src.s.lifesteal + (e.ls ?? 0)) / 100 * (non ? 1 : 0.6), null, { ls: 1 });
        else if (!e.attack || e.type === 'magical') { const by = src.pal ? src : src.master; if (by.s.spellLifesteal && !u.ill) this.heal(by, real * by.s.spellLifesteal / 100 * (non ? 1 : 0.2), null, { ls: 2 }); }
      }
    }
    u.fire('hurt', e); if (src) src.fire('dealt', e);
    if (u.hp <= 0 && u.alive) this.die(u, e);
    return amt;
  }
  heal(u, amt, ab, o = {}) {
    if (!u.alive || !(amt > 0) || u.st.noHeal) return 0;
    if (!o.ls && !o.regen && ab) amt *= 1 + (ab.u.s.healAmp ?? 0) / 100;
    amt *= Math.max(0, 1 + u.s.restore / 100);
    const ev = u.fire('healed', { amt, ab }); amt = ev.amt;
    if (!(amt > 0)) return 0;
    const r = Math.min(amt, u.s.hp - u.hp); u.hp += Math.max(0, r);
    if (r > 0.5) this.log({ k: 'heal', src: ab?.u.id ?? u.id, tgt: u.id, ab: ab?.name, it: ab?.isItem, amt: r, ls: o.ls ?? 0, dot: o.dot ? 1 : 0 });
    if (amt > r) u.fire('overheal', { amt: amt - Math.max(0, r) });
    return r;
  }
  giveMana(u, amt, ab) { const r = clamp(amt, 0, Math.max(0, u.s.mp - u.mp)); u.mp += r; if (r > 1 && ab) this.log({ k: 'mana', src: ab.u.id, tgt: u.id, ab: ab.name, it: ab.isItem, amt: r }); return r; }
  burn(u, amt, ab) { if (u.st.bkb && !ab?.d.pierce && !ab?.passive) return 0; const r = Math.min(Math.max(0, amt), u.mp); u.mp -= r; if (r > 1) this.log({ k: 'burn', src: ab?.u.id, tgt: u.id, ab: ab?.name, it: ab?.isItem, amt: r, dot: 1 }); return r; }
  spend(u, mana, ab) { if (u.noMana && mana > 0) this.damage({ src: u, tgt: u, amt: mana, type: 'magical', ab, nonLethal: 1, noAmp: 1, self: 1 }); u.mp = Math.max(0, u.mp - mana); u.fire('spent', { mana, ab }); }
  die(u, e) {
    const ev = u.fire('dying', { e }); if (ev.saved) { if (u.hp <= 0) u.hp = 1; return; }
    u.hp = 0; u.alive = false; u.swing = u.casting = null; if (u.chan) { const c = u.chan; u.chan = null; c.done?.(false); }
    u.fire('died', { e }); u.onDeath?.(u, e);
    for (const o of this.units) if (o.alive && o !== u) o.fire('anyDeath', { u, e });
    if (u.hero && !u.ill && u === this.heroes[u.side] || u.vital) { this.log({ k: 'death', tgt: u.id, src: e?.src?.id, ab: e?.ab?.name, it: e?.ab?.isItem }); this.finish(1 - u.side); }
    else { u.goneAt = this.t; if (u.pal) this.log({ k: 'death', tgt: u.id }); }
  }
  kill(u, src, ab) { this.log({ k: 'dmg', src: src?.id, tgt: u.id, ab: ab?.name, amt: u.hp, type: 'pure' }); u.hp = 0; this.die(u, { src, ab, instakill: 1 }); }
  finish(w) { if (this.over) return; const [a, b] = this.heroes; this.over = { winner: !a.alive && !b.alive ? -1 : w, t: +this.t.toFixed(1) }; }

  // ---------- атаки ----------
  attack(u, t, o = {}) {
    if (!u.alive || !t?.alive || t.st.banish) return null;
    const crits = [], atk = { src: u, tgt: t, ab: null, mul: 1, bonus: 0, crit: 0, extra: [], orbs: [], fx: [], potency: o.potency ?? (u.ill ? (u.illPot ?? 20) + (u.s.potency - 100) : u.s.potency), ...o, noProc: o.noProc ?? false };
    if (!atk.noProc) { u.fire('pre', atk); }
    if (atk.critSuppress) atk.crit = 0;
    const land = () => this.landAttack(atk);
    if (!o.instant && u.ranged && !atk.melee) { const sp = u.s.projSpeed; this.projs.push({ from: u.x, x: u.x, t, sp, born: this.t, fn: land, atk, ab: null, src: u }); }
    else land();
    return atk;
  }
  landAttack(atk) {
    const { src: u, tgt: t } = atk;
    if (!t.alive || t.st.banish || (t.st.invuln)) return false;
    const E = (t.s.evasion || 0) / 100, B = (u.s.miss || 0) / 100;
    if (!atk.sure && !u.st.cantMiss) {
      const p = 1 - (1 - E) * (1 - B);
      if (p > 0 && this.rnd() < p && !(u.s.acc && this.rnd() * 100 < u.s.acc)) { this.log({ k: 'miss', src: u.id, tgt: t.id }); u.fire('missed', atk); t.fire('dodged', atk); return false; }
    }
    if (t.st.ethereal || t.st.atkImmune) { if (!atk.pierceEth && !u.st.hitsEthereal) { this.log({ k: 'miss', src: u.id, tgt: t.id, imm: 1 }); return false; } }
    if (t.pips) {
      t.pips -= (u.hero && !u.ill ? 1 : 0.25) * (t.fragile && !u.ranged ? 2 : 1);
      this.log({ k: 'pip', src: u.id, tgt: t.id }); t.hp = Math.max(0, t.pips / t.maxPips * t.s.hp);
      if (t.pips <= 0) this.die(t, { src: u, attack: 1 }); return true;
    }
    t.fire('attacked', atk);
    if (atk.stop) return false;
    let roll = this.rnd(); for (let i = 1; i < (u.dice ?? 1); i++) roll = Math.max(roll, this.rnd());
    let base = u.s.baseDmg + (roll * 2 - 1) * u.s.spread + roll * (u.diceMax ?? 0); if (atk.maxRoll) base = u.s.baseDmg + u.s.spread;
    let d = (base + u.s.bonusDmg + atk.bonus) * atk.mul * (1 + u.s.outAtk / 100);
    if (atk.flat !== undefined) d = atk.flat;
    if (atk.crit) d *= atk.crit / 100;
    if (!u.hero && !u.ill) atk.creep = 1;
    if (t.hero && !t.ranged && !t.ill) { atk.block = Math.max(atk.block ?? 0, this.prd(t, 50, 'block') ? 16 : 0); }
    const ev = { src: u, tgt: t, amt: d, type: atk.type ?? 'physical', attack: 1, crit: atk.crit ? d : 0, ab: atk.ab, block: atk.block, noLs: atk.noProc || atk.noLs, atk, ls: atk.ls, armorPen: atk.armorPen };
    const hp0 = t.hp;
    atk.done = this.damage(ev);
    for (const x of atk.extra) if (t.alive) this.damage({ src: u, tgt: t, amt: x.amt, type: x.type, ab: x.ab, attack: x.spell ? 0 : 1, sub: 1, noAmp: 1, pierce: x.pierce });
    for (const fn of atk.fx) if (t.alive) fn(t);
    if (!atk.noProc) { if (u.alive) u.fire('hit', atk); t.fire('struck', atk); }
    if (u.s.cleave && !u.ranged && !atk.noCleave) for (const o of this.units) if (o !== t && o.alive && o.side === t.side && Math.abs(o.x - t.x) < 400) this.damage({ src: u, tgt: o, amt: d * u.s.cleave / 100, type: 'physical', attack: 1, noLs: 1, sub: 1, armorPen: 0 });
    return true;
  }
  projectile(ab, t, speed, fn, o = {}) { this.projs.push({ from: o.from ?? ab.u.x, x: o.from ?? ab.u.x, t, sp: speed || 900, born: this.t, fn, ab, src: ab.u, spell: 1, noDodge: o.noDodge }); }

  // ---------- движение ----------
  push(u, delta, dur, ab, o = {}) {
    if (!u.alive || (u.st.bkb && u.side !== ab?.u.side && !ab?.d.pierce && !o.pierce) || u.st.noPush || u.fixed) return;
    if (u.side !== ab?.u.side) delta *= 1 - ((u.kbRed ?? 0) * 100 + u.s.kbRed) / 100;
    if (u.side !== ab?.u.side) u.force = { v: delta / dur, end: this.t + dur, fn: o.fn };
    else u.force = { v: delta / dur, end: this.t + dur, fn: o.fn };
    if (o.stun !== false && u.side !== ab?.u.side) this.addMod(u, { id: ab.name + ':kb', src: ab.u, ab, debuff: true, dur, st: { stun: 1 }, disp: 'no', noRes: 1 });
  }
  dash(u, x, speed, fn, o = {}) {
    const goal = clamp(x, 0, ARENA), dur = Math.max(1 / 30, Math.abs(goal - u.x) / speed);
    u.force = { v: (goal - u.x) / dur, end: this.t + dur, fn, own: 1 };
    if (goal !== u.x) u.face = Math.sign(goal - u.x);
    this.addMod(u, { id: 'dash', src: u, ab: o.ab, dur, quiet: 1, hiddenIcon: 1, disp: 'no', st: { dashing: 1, ...o.st } });
    if (o.st?.invuln || o.st?.banish) u.disjoint = this.t;
    return dur;
  }
  teleport(u, x) { u.x = clamp(x, 0, ARENA); u.disjoint = this.t; u.force = null; }

  // ---------- призыв и иллюзии ----------
  illusion(owner, of, n, dur, out, inc, ab, o = {}) {
    const res = [];
    for (let i = 0; i < n; i++) {
      const u = new Unit(this, owner.side, of.base, { hero: true, ill: true, lvl: of.lvl, ranged: of.ranged, attrPts: of.attrPts, talents: of.talents, scepter: of.scepter, shard: of.shard, attrOverride: of.attrOverride, rangeOverride: of.rangeOverride, dmgTaken: (100 + inc) / 100, expires: this.t + dur, by: ab?.name, summoner: owner, ...o.opt });
      u.x = clamp(of.x + (o.dx ?? (i % 2 ? 80 : -80)), 0, ARENA);
      for (const it of of.items) { u.items.push(it); }
      for (const m of of.mods) if (m.isItemStat || (m.perm && (m.ill || (m.props && !m.every && !m.noIll)))) u.mods.push({ ...m, u, ...(m.ill ? {} : { pre: null, hit: null, hurt: null, take: null, struck: null, dying: null, tick: null, every: 0, deal: null, dealt: null, attacked: null, cast: null }) });
      u.mods.push({ id: 'illusion', perm: 1, hiddenIcon: 1, u, props: { outAtk: out - 100 }, ...o.mod });
      u.calc(true); u.hp = u.s.hp * of.hp / of.s.hp; u.mp = of.mp;
      this.units.push(u); res.push(u);
    }
    if (n) this.log({ k: 'summon', src: owner.id, ab: ab?.name, it: ab?.isItem, n, ill: 1 });
    return res;
  }
  summon(owner, o, ab) {
    const res = [], n = Math.round(o.n ?? 1);
    for (let i = 0; i < n; i++) {
      const base = { name: o.name, str: 0, agi: 0, int: 0, hp: 100, hpr: 0, mp: 0, dmin: 0, dmax: 0, bat: 1, as: 100, ap: 0.3, range: 128, proj: 0, armor: 0, mr: 0, ms: 300, ...o.base };
      const u = new Unit(this, owner.side, base, { summon: true, ranged: base.proj > 0, ward: !!o.ward, fixed: !!(o.ward || o.fixed), pips: o.pips ?? 0, maxPips: o.pips ?? 0, expires: o.dur ? this.t + o.dur : Infinity, by: ab?.name, summoner: owner, onDeath: o.onDeath, noAtk: o.noAtk || !base.dmax, lvl: owner.lvl, icon: o.icon ?? ab?.name });
      u.x = clamp((o.at ?? owner.x) + (o.spread ?? 60) * (i - (n - 1) / 2), 0, ARENA);
      this.units.push(u);
      if (o.mr !== undefined) u.base.mr = o.mr;
      if (o.st) u.mods.push({ id: 'st', perm: 1, hiddenIcon: 1, u, st: o.st });
      if (o.mods) for (const m of o.mods) u.mods.push({ perm: 1, hiddenIcon: 1, src: owner, ab, u, ...(m.every ? { next: this.t + m.every } : {}), ...m });
      u.calc(true); res.push(u);
    }
    if (!o.silent) this.log({ k: 'summon', src: owner.id, ab: ab?.name, it: ab?.isItem, n });
    return res;
  }
  // Полная копия героя под управлением ИИ (Tempest Double, клоны Meepo)
  clone(owner, dur, ab, o = {}) {
    const u = new Unit(this, owner.side, owner.base, { hero: true, clone: true, lvl: owner.lvl, ranged: owner.ranged, cfg: { ...owner.cfg, ...o.cfg }, talents: owner.talents, scepter: owner.scepter, shard: owner.shard, expires: dur ? this.t + dur : Infinity, by: ab.name, summoner: owner, vital: !!o.vital });
    u.x = clamp(owner.x + (o.dx ?? 100), 0, ARENA); this.setup(u); u.calc(true); this.units.push(u);
    if (o.hp) u.hp = u.s.hp * o.hp; if (o.mp !== undefined) u.mp = u.s.mp * o.mp;
    this.log({ k: 'summon', src: owner.id, ab: ab.name, n: 1 });
    return u;
  }

  // Отдельный боец со своими предметами, талантами и способностями (медведь Lone Druid). cfg: { items, talents, lv, neutral }
  companion(owner, base, cfg, ab, x) {
    const u = new Unit(this, owner.side, { str: 0, agi: 0, int: 0, ...base }, { hero: true, pal: true, lvl: owner.lvl, cfg, by: ab.name, icon: ab.name, summoner: owner, expires: Infinity });
    u.scepter = cfg.items.some(i => /^ultimate_scepter/.test(i)); u.shard = cfg.items.includes('aghanims_shard');
    u.talents = new Set([...owner.talents, ...cfg.talents.map(t => t.replace('special_bonus_', ''))]); // таланты хозяина усиливают и общие способности
    u.x = clamp(x, 0, ARENA); this.setup(u); u.calc(true); this.units.push(u);
    return u;
  }

  // ---------- применение способностей ----------
  blocked(u, a) { // причина, по которой нельзя применить
    if (this.over || !u.alive) return 'over';
    if (a.passive || a.unlearned) return 'passive';
    if (!a.ready) return 'cd';
    if (!u.noMana && u.mp < a.mana && !(a.f.has('toggle') && a.on)) return 'mana';
    if (!a.anytime && (a.isItem ? u.st.mute : u.st.silence)) return 'silence';
    if (a.kit.can && !a.kit.can(a)) return 'cond';
    if ((a.f.has('rootDisables') || a.kit.moves) && (u.st.root || u.st.leash?.pierce)) return 'root'; // с 7.42 рывкам мешает только привязь, пробивающая защиту
    return null;
  }
  command(side, c) {
    const me = this.heroes[side], u = c.bear ? me?.bear : me; if (!me?.alive || this.over) return;
    if (typeof c.auto === 'boolean') { this.auto[c.auto ? 'add' : 'delete'](side); if (!c.auto) for (const x of [me, me.bear]) if (x) x.isBot = 0; }
    if (!u?.alive) return;
    if (c.stance && ['attack', 'hold', 'retreat'].includes(c.stance)) { u.order.stance = c.stance; u.order.cast = null; if (c.stance !== 'attack') u.swing = null; }
    if (c.focus !== undefined) { const t = this.units.find(x => x.id === c.focus && x.alive && x.side !== side); for (const x of [me, me.bear]) if (x) x.order.focus = t ?? null; }
    if (c.use !== undefined) { const a = c.item ? u.items[c.use] : u.abs[c.use]; if (a && a.visible) this.queue(u, a, !!c.self); }
  }
  queue(u, a, self) {
    if (a.kit.orb && !a.kit.go) { a.auto = !a.auto; return; }
    if (a.unlearned || a.passive) return;
    if (u.chan?.ab === a && a.kit.release) { this.interrupt(u); return; } // повторное нажатие отпускает заряд
    if (a.anytime && u.held) { if (!this.blocked(u, a)) this.fire(u, a, u, u.x); return; }
    if (a.f.has('toggle')) { if (!a.on && this.blocked(u, a)) return; if (u.held) return; this.toggle(a, !a.on); return; }
    if (this.blocked(u, a)) return;
    if (a.f.has('immediate') && !u.held) { this.begin(u, a, self); return; }
    u.order.cast = { a, self, at: this.t };
  }
  toggle(a, on) {
    if (a.on === on) return; a.on = on;
    if (on) { a.kit.on?.(a); if (a.kit.tog) { const m = a.kit.tog(a); a.tm = this.addMod(a.u, { id: a.name + ':on', src: a.u, ab: a, perm: 1, ...m }); } this.log({ k: 'cast', src: a.u.id, ab: a.name, it: a.isItem }); }
    else { if (a.tm) this.removeMod(a.tm); a.kit.offT?.(a); }
    if (a.v('AbilityCooldown') > 0) a.cd = a.cooldown;
  }
  aim(u, a, self) { // кому или куда применяется
    if ((self && !a.kit.noSelf) || a.kit.self || a.f.has('notarget') || (a.d.team === 'friendly' && !a.kit.enemy)) return u;
    const f = u.order.focus; let t = f?.alive && !f.untargetable ? f : this.autoTarget(u);
    if (u.st.taunt) t = u.st.taunt.src;
    return t;
  }
  autoTarget(u) { // герой соперника, а если его нельзя достать — ближайшее его существо
    const f = u.foe, ok = t => t.alive && !t.st.banish && !t.st.invuln && this.visible(u, t); if (ok(f)) return f;
    let best = f, d = 1e9; for (const t of this.units) if (t.side !== u.side && t !== f && ok(t) && u.dist(t) < d) { d = u.dist(t); best = t; } return best;
  }
  begin(u, a, self) {
    a.alt = !!self;
    const t = this.aim(u, a, self), cp = a.v('AbilityCastPoint') * Math.max(0, 1 - (u.s.castSpeed ?? 0) / 100) * (a.kit.cp ?? 1);
    if (u.casting || u.chan) { if (!a.f.has('immediate')) this.interrupt(u); }
    u.swing = null;
    if (t !== u && u.dirTo(t) !== u.face && !(u.faceLock > this.t)) { u.face = u.dirTo(t); }
    if (cp > 0.01 && !a.f.has('immediate')) u.casting = { a, t, end: this.t + cp, x: t.x }; else this.fire(u, a, t, t.x);
  }
  fire(u, a, t, x) {
    u.casting = null;
    if (this.blocked(u, a)) return;
    const mana = a.mana;
    this.spend(u, mana, a);
    if (a.maxCh) { a.ch--; if (a.restore <= 0) a.restore = a.restoreTime; a.cd = Math.max(a.v('AbilityChargeRestoreTime') ? a.v('AbilityCooldown') : 0, 0.25); }
    else { if (a.itemCh) a.ch--; a.cd = a.kit.noCd ? 0 : a.cooldown; }
    if (a.d.sharedCd) for (const i of u.items) if (i !== a && i.d.sharedCd === a.d.sharedCd) i.cd = Math.max(i.cd, a.cd);
    u.lastAct = this.t;
    this.log({ k: 'cast', src: u.id, tgt: t !== u ? t.id : undefined, ab: a.name, it: a.isItem });
    if (!a.kit.keepInvis) this.breakInvis(u);
    a.castX = x;
    const ev = { a, t, mana }; u.fire('cast', ev); if (u.foe) u.foe.fire('enemyCast', ev);
    this.apply(a, t, x);
    if (!a.isItem || a.kit.go) u.lastCast = a;
  }
  apply(a, t, x) {
    const k = a.kit, u = a.u; if (!k.go && !k.ch) return;
    const tgtd = a.f.has('unit') && t.side !== u.side;
    const run = () => { if (!t.alive && tgtd) return; if (tgtd && this.spellBlock(a, t)) return; k.go?.(a, t, x); if (k.ch && u.alive) this.channel(a, t, x); };
    const sp = k.proj && (typeof k.proj === 'string' ? a.v(k.proj) : k.proj);
    if (sp && t !== u) this.projectile(a, t, sp, run); else if (tgtd && t.st.untargetable && !k.force) return; else run();
  }
  spellBlock(a, t) {
    if (a.kit.unblock) return false;
    const ev = t.fire('targeted', { a, block: false, reflect: false });
    if (ev.reflect && !a.reflected) {
      this.log({ k: 'reflect', src: t.id, tgt: a.u.id, ab: a.name });
      const c = Object.create(a); c.u = t; c.reflected = true; Object.defineProperty(c, 'has', { value: n => a.has(n) });
      try { a.kit.go?.(c, a.u, a.u.x); } catch (e) { if (typeof process !== 'undefined' && process.env?.DUEL_STRICT) throw e; }
    }
    if (ev.block) this.log({ k: 'block', src: t.id, tgt: a.u.id, ab: a.name, it: a.isItem });
    return ev.block;
  }
  channel(a, t, x) {
    const c = a.kit.ch(a, t, x); if (!c) return;
    const dur = c.dur ?? a.v('AbilityChannelTime'); const u = a.u;
    const m = { ab: a, t, start: this.t, end: this.t + dur, every: c.every ?? 0.25, next: this.t + (c.first ?? c.every ?? 0.25), tick: c.tick, done: full => { if (m.mod) this.removeMod(m.mod); c.done?.(full, Math.min(1, (this.t - m.start) / dur)); } };
    u.chan = m; m.free = c.free; m.walk = c.walk;
    if (c.st) m.mod = this.addMod(u, { id: a.name + ':chan', src: u, ab: a, perm: 1, hiddenIcon: 1, disp: 'no', st: c.st });
  }
  breakInvis(u) { for (const m of [...u.mods]) if (m.st?.invis && !m.keepInvis) this.removeMod(m, 'act'); }

  // ---------- шаг симуляции ----------
  visible(u, t) { return !t.st.invis || t.st.reveal; }
  act(u) {
    const now = this.t;
    if (u.force) { u.x = clamp(u.x + u.force.v * TICK, 0, ARENA); if (now >= u.force.end - 1e-6) { const f = u.force; u.force = null; f.fn?.(); } }
    if (!u.alive) return;
    if (u.cc) { this.interrupt(u); return; }
    if (u.st.dashing) { u.swing = null; return; }
    if (u.held && (u.casting || u.chan)) this.interrupt(u);
    if (u.fixed && u.noAtk) return;
    if (u.casting) { const c = u.casting; if ((c.a.isItem ? u.st.mute : u.st.silence)) { u.casting = null; return; } if (now >= c.end - 1e-6) this.fire(u, c.a, c.t, c.t.st.invis && !c.t.st.reveal ? c.x : c.t.x); return; }
    if (u.chan) { const c = u.chan; while (u.chan === c && c.tick && now >= c.next - 1e-6 && c.next <= c.end + 1e-6) { c.next += c.every; c.tick(); } if (u.chan === c && now >= c.end - 1e-6) { u.chan = null; c.done(true); } if (u.chan === c && !c.free) { if (c.walk && !u.st.root && u.order.stance !== 'hold') { const s = u.order.stance === 'retreat' ? -u.dirTo(u.foe) : u.dist(u.foe) > 120 ? u.dirTo(u.foe) : 0; u.x = clamp(u.x + s * u.s.ms * c.walk * TICK, 0, ARENA); } return; } }
    if (u.st.fear) { this.walk(u, -(Math.sign((u.st.fear.src ?? u.foe).x - u.x) || 1)); return; }
    const o = u.order;
    if (o.cast && !u.st.taunt) {
      const { a, self } = o.cast;
      if (this.blocked(u, a) || now - o.cast.at > 6) o.cast = null;
      else {
        const t = this.aim(u, a, self);
        if (t !== u && a.f.has('unit') && (t.untargetable || !this.visible(u, t) || !t.alive)) { o.cast = null; }
        else if (t === u || a.kit.global || u.dist(t) <= a.castRange + 48 || a.kit.far?.(a, t)) { o.cast = null; this.begin(u, a, self); return; }
        else if (!u.st.root && !u.fixed) { this.walk(u, u.dirTo(t)); return; }
      }
    }
    let t = o.focus?.alive ? o.focus : u.target?.alive ? u.target : this.autoTarget(u); if (u.st.taunt) t = u.st.taunt.src;
    let stance = u.st.taunt || !u.hero ? 'attack' : u.ill || u.clone ? 'attack' : o.stance;
    if (u.pal && stance === 'retreat') { if (u.dist(u.summoner) > 150) { this.walk(u, u.dirTo(u.summoner)); return; } stance = 'hold'; } // «ко мне»
    if (stance === 'retreat' && u.st.runGun && !u.swing) { const f = u.st.runGun.tgt; if (f?.alive && u.dist(f) <= u.s.range + 48 && now >= u.nextAtk && !u.st.disarm && this.visible(u, f) && !f.untargetable) { u.nextAtk = now + u.s.period; this.breakInvisAtk(u, () => this.attack(u, f)); } }
    if (stance === 'retreat') { this.walk(u, u.x <= 0 || u.x >= ARENA ? 0 : -(Math.sign(u.foe.x - u.x) || 1)); return; }
    const seen = this.visible(u, t) && !t.st.banish && t.alive;
    const canHit = seen && !t.st.invuln && !t.st.untargetable && !u.noAtk && !u.st.disarm && (!u.st.ethereal || u.st.hitsEthereal) && !((t.st.ethereal || t.st.atkImmune) && !u.st.hitsEthereal);
    const reach = u.s.range + 48;
    if (u.swing) { if (!canHit || u.dist(u.swing.t) > reach + 250) { u.swing = null; } else if (now >= u.swing.end - 1e-6) { const sw = u.swing; u.swing = null; u.nextAtk = sw.start + u.s.period; this.breakInvisAtk(u, () => this.attack(u, sw.t, sw.o)); } return; }
    if (seen && u.dist(t) <= reach) {
      if (!(u.faceLock > this.t)) u.face = u.dirTo(t);
      if (canHit && now >= u.nextAtk - 1e-6) { u.swing = { t, start: now, end: now + u.s.ap }; }
    } else if (stance === 'attack' && !u.fixed && (seen || u.st.taunt)) this.walk(u, u.dirTo(t));
  }
  breakInvisAtk(u, fn) { const inv = u.mods.filter(m => m.st?.invis && !m.keepInvis); fn(); for (const m of inv) this.removeMod(m, 'attack'); }
  walk(u, dir) {
    if (!dir || u.st.root || u.fixed) return;
    if (u.face !== dir && !(u.faceLock > this.t)) { u.face = dir; u.turnEnd = this.t + Math.PI / ((u.base.turn || 0.6) / 0.03); }
    if (this.t < u.turnEnd) return;
    const d = u.s.ms * TICK; u.x = clamp(u.x + dir * d, 0, ARENA); u.moved = (u.moved ?? 0) + d;
  }
  step() {
    if (this.over) return;
    this.t += TICK; const now = this.t;
    for (const side of this.bots) botThink(this, this.heroes[side]);
    for (const side of this.auto) if (!this.bots.has(side)) botThink(this, this.heroes[side], true);
    for (const u of this.units) if (u.alive) { if (u.clone) botThink(this, u); else if (u.pal && (this.bots.has(u.side) || this.auto.has(u.side))) botThink(this, u, !this.bots.has(u.side)); }
    for (const u of [...this.units]) {
      if (!u.alive) continue;
      if (u.expires <= now) { u.alive = false; u.onExpire?.(u); u.goneAt = now; if (u.onDeath && !u.ill) u.onDeath(u, null); continue; }
      for (const m of [...u.mods]) {
        if (!u.mods.includes(m)) continue;
        if (m.every) while (now >= m.next - 1e-6 && (m.end_ === undefined || m.next <= m.end_ + 1e-6) && u.alive) { m.next += m.every; if (u.active(m) && !(u.st.bkb && m.debuff && !m.pierce)) m.tick?.(m); }
        if (m.end_ !== undefined && now >= m.end_ - 1e-6) this.removeMod(m);
      }
      if (!u.alive) continue;
      u.calc();
      if (!u.st.noHeal && u.s.hpr) { const r = u.s.hpr * TICK * Math.max(0, 1 + (u.s.hpr > 0 ? u.s.restore : 0) / 100); u.hp = clamp(u.hp + r, Math.min(u.hp, 1), u.s.hp); }
      u.mp = clamp(u.mp + u.s.mpr * TICK, 0, u.s.mp);
      if (!u.ill) for (const a of [...u.abs, ...u.items]) {
        if (a.cd > 0 && !a.frozen) a.cd = Math.max(0, a.cd - TICK * (a.cdRate ?? 1));
        if (a.maxCh && a.ch < a.maxCh) { if (!(a.restore > 0)) a.restore = a.restoreTime; a.restore -= TICK; if (a.restore <= 0) { a.ch++; a.restore = 0; } }
      }
    }
    for (const u of [...this.units]) if (u.alive) this.act(u);
    for (const p of [...this.projs]) {
      const tx = p.t.x;
      if (!p.noDodge && p.t.disjoint > p.born) { p.dead = 1; p.t.fire('disjointed', { p }); continue; }
      const d = p.sp * TICK; if (Math.abs(tx - p.x) <= d + 24) { p.dead = 1; p.x = tx; if (p.t.alive) p.fn(p); } else p.x += Math.sign(tx - p.x) * d;
    }
    this.projs = this.projs.filter(p => !p.dead);
    for (const z of [...this.zones]) {
      while (now >= z.next - 1e-6 && z.next <= z.end + 1e-6) { z.next += z.every; z.fn?.(z); }
      if (now >= z.end - 1e-6) { z.dead = 1; z.stop?.(z); }
    }
    this.zones = this.zones.filter(z => !z.dead);
    const due = this.timers.filter(x => x.at <= now + 1e-6); this.timers = this.timers.filter(x => x.at > now + 1e-6);
    for (const x of due) x.fn();
    this.units = this.units.filter(u => u.alive || u === this.heroes[u.side]);
    if (!this.over && now >= TIME_LIMIT) { const [a, b] = this.heroes, d = a.hpPct - b.hpPct; this.over = { winner: Math.abs(d) < 0.01 ? -1 : d > 0 ? 0 : 1, t: TIME_LIMIT, timeout: 1 }; }
  }
  run() { while (!this.over) this.step(); return this.over; }

  // ---------- снимок для экрана ----------
  snapshot(side) {
    const r = Math.round, ev = this.events;
    const view = u => {
      const own = side === undefined || u.side === side, hid = !own && u.st.invis && !u.st.reveal;
      const o = { id: u.id, side: u.side, n: u.name, hp: r(u.hp), mh: r(u.s.hp), mp: r(u.mp), mm: r(u.s.mp), x: r(u.x), f: u.face, st: Object.keys(u.st), a: u.alive ? 1 : 0 };
      if (hid) o.x = r(u.seenX); else u.seenX = u.x;
      if (u.casting) o.c = [u.casting.a.name, +(u.casting.end - this.t).toFixed(2)];
      if (u.chan) o.ch = [u.chan.ab.name, +((u.chan.end - this.t) / (u.chan.end - u.chan.start)).toFixed(2), u.chan.ab.isItem ? 1 : 0];
      const mods = []; let bar = 0;
      for (const m of u.mods) { if (m.barrier && !m.hideBar) bar += m.barrier.amt; if (!m.hiddenIcon || (m.stacks > 0 && m.show)) mods.push([m.ab?.name ?? m.id, m.end_ ? +(m.end_ - this.t).toFixed(1) : 0, m.stacks ? r(m.stacks) : 0, m.debuff ? 1 : 0, m.ab?.isItem ? 1 : 0]); }
      o.m = mods; if (bar) o.bar = r(bar);
      if (u === this.heroes[u.side] || u.pal) {
        const s = u.s; if (!u.pal) o.s = { dmg: r(s.dmg), as: r(s.as), arm: +s.armor.toFixed(1), mr: r(s.mr), ms: r(s.ms), str: s.str, agi: s.agi, int: s.int, rng: r(s.range), ev: r(s.evasion), amp: +s.spellAmp.toFixed(1), hpr: +s.hpr.toFixed(1), mpr: +s.mpr.toFixed(1) };
        const ab = a => ({ n: a.name, cd: +a.cd.toFixed(1), mc: r(a.mana), ch: a.maxCh || a.itemCh ? a.ch : undefined, on: a.on || (a.kit.orb && a.auto) ? 1 : 0, p: a.passive && !a.kit.orb ? 1 : 0, l: a.lvl, no: own && !a.passive ? (u.chan?.ab === a && a.kit.release ? undefined : this.blocked(u, a) ?? (u.held && !a.anytime ? 'cc' : undefined)) : undefined, max: +(a.cooldown || 0).toFixed(1) });
        o.ab = u.abs.map((a, i) => a.visible && !a.unlearned ? { i, ...ab(a) } : null).filter(Boolean);
        o.it = u.items.map((a, i) => ({ i, ...ab(a) }));
        o.or = own ? u.order.stance : undefined; o.dealt = r(u.dealt ?? 0); if (own && this.auto.has(side)) o.auto = 1;
      }
      if (u !== this.heroes[u.side]) { o.ill = u.ill ? 1 : 0; o.by = u.icon ?? u.by; o.h = u.hero ? 1 : 0; }
      return o;
    };
    return { t: +this.t.toFixed(2), u: this.units.map(view), over: this.over, p: this.projs.map(p => [r(p.x), p.ab?.name ?? 0, p.src.side, p.ab?.isItem ? 1 : 0]) };
  }
  drain() { const e = this.events; this.events = []; return e; }
}
