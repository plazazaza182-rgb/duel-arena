// Боец (герой, иллюзия, существо): характеристики, модификаторы, состояния.
import { items as ITEMS, abilities as ABIL } from '../data/game.js';

// Свойства, которые перемножаются как независимые шансы/сопротивления: 1 - Π(1 - x)
const MULT = new Set(['mr', 'sr', 'evasion', 'miss', 'cdr', 'slowRes', 'restore', 'acc', 'manaRed', 'unrestore']);
const HARD = ['stun', 'hex', 'banish', 'sleep'];
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const armorMult = a => 1 - 0.06 * a / (1 + 0.06 * Math.abs(a));

export class Unit {
  constructor(g, side, base, opt = {}) {
    Object.assign(this, { g, side, base, name: base.name, lvl: 1, hero: false, x: 0, face: side ? -1 : 1, mods: [], abs: [], items: [], alive: true, order: { stance: 'attack' }, nextAtk: 0, swing: null, casting: null, chan: null, force: null, disjoint: -1, turnEnd: 0, seenX: 0, lastHurt: -99, lastAct: -99 }, opt);
    this.id = g.nextId++;
    this.s = {}; this.st = {};
  }
  get foe() { return this.g.heroes[1 - this.side]; }
  get master() { return this.g.heroes[this.side]; }
  get hpPct() { return this.hp / this.s.hp * 100; }
  get missing() { return this.s.hp - this.hp; }
  has(id) { return this.mods.find(m => m.id === id); }
  ab(name) { return this.abs.find(a => a.name === name); }
  item(name) { return this.items.find(a => a && a.name === name); }
  dist(o) { return Math.abs(this.x - (typeof o === 'number' ? o : o.x)); }
  dirTo(o) { return Math.sign((typeof o === 'number' ? o : o.x) - this.x) || this.face; }
  facing(o) { return this.dirTo(o) === this.face; }
  get cc() { return this.st.stun || this.st.hex || this.st.sleep || this.st.banish; }
  get held() { return this.cc || this.st.fear || this.st.taunt; } // не слушается игрока
  get untargetable() { return this.st.banish || this.st.invuln || this.st.untargetable; }
  get canSee() { return !this.st.invis || this.st.reveal; }
  active(m) { return !(m.brk && this.st.break) && !(m.off && m.off()); }

  // Пересчёт всех характеристик по формулам игры
  calc(init) {
    const b = this.base, st = {}, p = {};
    for (const m of this.mods) if (m.st && !(m.off && m.off())) for (const k in m.st) { const v = typeof m.st[k] === 'function' ? m.st[k](m) : m.st[k]; if (v && !(m.brk && this.st.break && k !== 'break')) st[k] = m; }
    if (st.bkb) for (const k in st) { const m = st[k]; if (m.debuff && !m.pierce && k !== 'bkb') { const alt = this.mods.find(o => o !== m && o.st?.[k] && (!o.debuff || o.pierce)); if (alt) st[k] = alt; else delete st[k]; } }
    if (st.hex) st.silence = st.mute = st.disarm = st.hex;
    if (st.unstoppable) for (const k of ['stun', 'hex', 'root', 'silence', 'disarm', 'mute', 'leash', 'fear', 'taunt', 'sleep', 'break']) delete st[k];
    this.st = st;
    const mu = {}, sum = k => p[k] ?? 0;
    let msFix = null, bat = null, slow = 0, msMin = 0, asCap = 700, incoming = 1, outgoing = 1, minHp = 0, msLimit = 550, msTop = 1e4, asMul = 1;
    for (const m of this.mods) {
      if (!m.props || !this.active(m) || (st.bkb && m.debuff && !m.pierce)) continue;
      const n = m.stacks ?? 1;
      for (const k in m.props) {
        let v = m.props[k];
        if (typeof v === 'function') v = v(m); else if (m.stacks !== undefined && !m.flat) v *= n;
        if (!v && v !== 0) continue;
        if (MULT.has(k)) mu[k] = (mu[k] ?? 1) * (1 - v / 100);
        else if (k === 'msFix') msFix = Math.max(msFix ?? 0, v);
        else if (k === 'msMin') msMin = Math.max(msMin, v);
        else if (k === 'msTop') msTop = Math.min(msTop, v);
        else if (k === 'msCap') msLimit = Math.max(msLimit, v);
        else if (k === 'bat') bat = Math.min(bat ?? 99, v);
        else if (k === 'inc') incoming *= Math.max(0, 1 + v / 100);
        else if (k === 'out') outgoing *= Math.max(0, 1 + v / 100);
        else if (k === 'asMul') asMul *= 1 + v / 100;
        else if (k === 'minHp') minHp = Math.max(minHp, v);
        else if (k === 'slow') slow += v;
        else p[k] = (p[k] ?? 0) + v;
      }
    }
    const M = k => (1 - (mu[k] ?? 1)) * 100, s = {};
    if (this.hero) {
      const L = this.lvl - 1, all = sum('all') + (this.attrPts ?? 0) * 2;
      for (const a of ['str', 'agi', 'int']) {
        s[a + 'Base'] = b[a] + (b[a + 'G'] + sum(a + 'Gain')) * L;
        s[a] = Math.max(0, Math.floor((s[a + 'Base'] + (this.attrPts ?? 0) * 2 + sum(a) + all - (this.attrPts ?? 0) * 2) * (1 + (sum(a + 'Pct') + sum('allPct')) / 100)));
      }
    } else s.str = s.agi = s.int = 0;
    const attr = this.attrOverride ?? b.attr;
    const fromAttr = !this.hero ? 0 : attr === 'all' ? Math.floor((s.str + s.agi + s.int) * (0.45 + sum('uniDmg'))) : s[attr];
    s.hp = Math.max(1, (b.hp + s.str * (this.hero ? 20 + sum('hpPerStr') : 0) + sum('hp')) * (1 + sum('hpPct') / 100));
    s.mp = this.noMana ? 0 : Math.max(0, ((b.mp ?? 0) + s.int * (this.hero ? 12 + sum('mpPerInt') : 0) + sum('mp')) * (1 + sum('mpPct') / 100));
    s.restore = clamp(M('restore') - M('unrestore'), -100, 100);
    s.hpr = ((b.hpr ?? 0) + s.str * 0.1 + sum('hpr') + s.hp * sum('hprPct') / 100) * (1 + sum('hprAmp') / 100);
    s.mpr = ((b.mpr ?? 0) + s.int * 0.05 + sum('mpr') + s.mp * sum('mprPct') / 100) * (1 + sum('mprAmp') / 100);
    s.baseDmg = ((b.dmin + b.dmax) / 2 + sum('baseDmg') + fromAttr) * (1 + sum('baseDmgPct') / 100);
    s.spread = (b.dmax - b.dmin) / 2;
    s.bonusDmg = sum('dmg') + s.baseDmg * sum('dmgPct') / 100;
    s.dmg = Math.max(0, s.baseDmg + s.bonusDmg);
    s.as = clamp((b.as + (this.hero ? s.agi : 0) + sum('as')) * (1 + sum('asPct') / 100) * asMul, 20, sum('asNoCap') ? 1e4 : asCap);
    s.bat = (bat ?? b.bat) * (1 + sum('batPct') / 100) + sum('batFlat');
    s.period = s.bat / (s.as / 100);
    s.ap = (p.ap ?? b.ap) / (s.as / 100);
    s.range = (this.rangeOverride ?? b.range) + sum('range') + (this.ranged ? sum('rangeR') : 0);
    s.armor = (b.armor + s.agi / 6 + sum('armorBase')) * (1 + sum('armorPct') / 100) + sum('armor');
    if (sum('armorBonusPct')) s.armor += s.armor * sum('armorBonusPct') / 100;
    const mrBase = ((b.mr + (this.hero ? s.int * 0.125 : 0)) * (1 + sum('mrBasePct') / 100) + sum('mrBase')) / 100;
    s.mr = (1 - (1 - mrBase) * (mu.mr ?? 1) * (1 - sum('mrAdd') / 100)) * 100;
    s.sr = clamp(M('sr') + sum('srAdd'), -100, 100);
    s.slowRes = M('slowRes'); s.evasion = clamp(M('evasion') + sum('evasionAdd'), 0, 100); s.miss = M('miss'); s.acc = M('acc');
    s.cdr = M('cdr'); s.manaRed = M('manaRed') + sum('manaCost');
    s.spellAmp = sum('spellAmp') + (this.hero ? s.int * sum('spellAmpPerInt') : 0); s.castRange = sum('castRange'); s.castRangePct = sum('castRangePct'); s.aoe = sum('aoe'); s.healAmp = sum('healAmp'); s.debuffAmp = sum('debuffAmp');
    s.lifesteal = sum('lifesteal'); s.spellLifesteal = sum('spellLifesteal'); s.potency = 100 + sum('potency');
    s.inc = incoming; s.out = outgoing; s.incMag = sum('incMag'); s.incPhys = sum('incPhys'); s.incPure = sum('incPure'); s.outAtk = sum('outAtk'); s.minHp = minHp; s.luck = sum('luck'); s.kbRed = clamp(sum('kbRed'), -100, 100); s.itemCdr = sum('itemCdr');
    s.projSpeed = (b.proj || 900) + sum('projSpeed'); s.castSpeed = sum('castSpeed'); s.crit = 0; s.cleave = sum('cleave');
    const slowEff = slow * (1 - s.slowRes / 100), msBase = b.ms + sum('msBase');
    s.ms = clamp((msBase + sum('ms')) * Math.max(0, 1 + (sum('msPct') - slowEff) / 100), Math.max(100 * (1 + s.slowRes / 100), msMin), sum('noMsCap') ? 1e4 : msLimit);
    if (msFix !== null) s.ms = msFix;
    s.ms = Math.min(s.ms, msTop);
    if (this.speedLock) s.ms = b.ms;
    const old = this.s; this.s = s;
    if (init) { this.hp = s.hp; this.mp = s.mp; } else {
      if (old.hp && old.hp !== s.hp) this.hp = clamp(this.hp * s.hp / old.hp, 1, s.hp);
      if (old.mp && old.mp !== s.mp) this.mp = clamp(this.mp * s.mp / old.mp, 0, s.mp);
    }
  }
  fire(hook, ev) {
    for (const m of [...this.mods]) if (m[hook] && this.active(m) && !(this.st.bkb && m.debuff && !m.pierce)) m[hook](ev, m);
    return ev;
  }
}

// Экземпляр способности или предмета в бою
export class Ability {
  constructor(u, name, lvl, isItem, kit) {
    this.u = u; this.g = u.g; this.name = name; this.lvl = lvl; this.isItem = isItem; this.kit = kit ?? {};
    this.d = (isItem ? ITEMS[name] : ABIL[name]) ?? { f: [], v: {} };
    this.f = new Set(this.kit.f ?? this.d.f);
    this.cd = 0; this.on = false; this.auto = false; this.hidden = false;
    this.color = this.kit.type ?? this.d.dt ?? 'magical';
    this.maxCh = this.kit.noCh ? 0 : this.v('AbilityCharges') || (this.d.v?.max_charges?.m && this.v('max_charges')) || 0; this.ch = isItem && this.d.charges ? this.d.charges : this.maxCh;
    if (this.maxCh > 0) this.restore = 0; else this.maxCh = 0;
    if (!this.maxCh && isItem && this.d.charges) this.itemCh = true;
  }
  get scepter() { return this.u.scepter; }
  get shard() { return this.u.shard; }
  has(t) { return this.u.talents?.has(t) ?? false; }
  // Значение из файлов игры с учётом уровня, талантов, скипетра и осколка
  v(k, def = 0) {
    const e = this.d.v[k]; if (e === undefined) return def;
    const arr = Array.isArray(e) ? e : e.b, at = a => a[Math.min(Math.max(this.lvl, 1), a.length) - 1];
    let x = at(arr);
    if (e.lu) x += e.lu[0] * Math.floor(this.u.lvl / e.lu[1]); // рост с уровнем героя
    if (e.req && !this.u[e.req]) x = 0;
    if (e.m) for (const t in e.m) if (t === 'scepter' || t === 'shard' ? this.u[t] : this.has(t)) {
      const w = at(e.m[t].split(/\s+/)), n = parseFloat(w.replace(/[=x]/, ''));
      x = w[0] === '=' ? n : w[0] === 'x' ? x * n : w.endsWith('%') ? x * (1 + n / 100) : x + n;
    }
    if (e.aoe && !this.isItem && x > 0) x = x * (1 + (this.u.aoePct ?? 0) / 100) + (this.u.s.aoe ?? 0);
    return x > 0 && this.boost ? x * this.boost : x;
  }
  get passive() { const k = this.kit; return (this.f.has('passive') && !(k.go || k.ch)) || !!(k.activeIf && !this.u[k.activeIf]); }
  // Значения другой способности того же уровня (например, способности призванного существа)
  q(name, lvl) { return (this.qs ??= {})[name] ??= new Ability(this.u, name, lvl ?? this.lvl, false, {}); }
  sub(name, lvl) { const b = this.u.ab(name); if (b) { b.lvl = lvl ?? this.lvl; b.unlearned = false; } return b; }
  // Срабатывание без команды игрока: бесплатно, с обычным эффектом
  trigger(t = this.u, cd) { this.log('cast', { tgt: t !== this.u ? t.id : undefined, it: this.isItem }); if (cd) this.cd = this.cooldown; this.kit.go(this, t, t.x); }
  get castRange() { const r = this.v('AbilityCastRange') + (this.kit.rk ? this.v(this.kit.rk) : 0); return r > 0 ? (r + (this.u.s.castRange ?? 0)) * (1 + (this.u.s.castRangePct ?? 0) / 100) : 99999; }
  get mana() { return Math.max(0, this.v(this.kit.manaKey ?? 'AbilityManaCost') * (1 - (this.u.s.manaRed ?? 0) / 100) * (this.stolen && this.u.talents?.has('unique_rubick_6') ? 0.6 : 1)); }
  get cooldown() { return (this.v(this.kit.cdKey ?? 'AbilityCooldown') - this.v('scepter_cooldown_reduction')) * (1 - (this.u.s.cdr ?? 0) / 100) * (this.isItem ? 1 - (this.u.s.itemCdr ?? 0) / 100 : 1); }
  get restoreTime() { return (this.v('AbilityChargeRestoreTime') || this.v('charge_restore_time') || this.v('AbilityCooldown')) * (1 - (this.u.s.cdr ?? 0) / 100); }
  get anytime() { return !!this.kit.anytime?.(this); } // можно применять под контролем
  get ready() { return this.cd <= 0 && (!(this.maxCh || this.itemCh) || this.ch > 0); }
  get visible() { return !this.hidden; }

  // ---------- помощники для описания способностей ----------
  foes(r, at = this.u.x) { return this.g.units.filter(t => t.alive && t.side !== this.u.side && !t.st.banish && !t.st.invuln && Math.abs(t.x - at) <= r + 24); }
  allies(r, at = this.u.x) { return this.g.units.filter(t => t.alive && t.side === this.u.side && !t.st.banish && Math.abs(t.x - at) <= r + 24); }
  hit(r, fn, at) { const l = this.foes(r, at); l.forEach(fn); return l; }
  dmg(t, amt, type, o) { return this.g.damage({ src: this.u, tgt: t, amt, type: type ?? this.color, ab: this, ...o }); }
  heal(t, amt, o) { return this.g.heal(t, amt, this, o); }
  mod(t, spec) { return this.g.addMod(t, { src: this.u, ab: this, id: this.name, ...spec }); }
  debuff(t, spec) { return this.mod(t, { debuff: true, ...spec }); }
  stun(t, dur, o) { return dur > 0 && this.debuff(t, { id: this.name + ':stun', dur, st: { stun: 1 }, disp: 'yes_strong', ...o }); }
  slow(t, pct, dur, o = {}) { return this.debuff(t, { id: this.name + ':slow', dur, ...o, props: { slow: Math.abs(pct), ...o.props } }); }
  state(t, st, dur, o) { return this.debuff(t, { id: this.name + ':' + st, dur, st: { [st]: 1 }, ...o }); }
  dot(t, dps, dur, o = {}) { const every = o.every ?? 1; return this.debuff(t, { id: this.name + ':dot', dur, every, tick: (m) => this.dmg(m.u, dps * every, o.type, { dot: 1 }), ...o }); }
  buff(spec) { return this.mod(this.u, spec); }
  after(sec, fn) { this.g.timers.push({ at: this.g.t + sec, fn }); }
  zone(o) { const z = { at: this.u.x, every: 0.5, next: this.g.t + (o.first ?? o.every ?? 0.5), end: this.g.t + o.dur, ab: this, ...o }; if (o.first === 0) z.next = this.g.t; this.g.zones.push(z); return z; }
  proj(t, speed, fn, o) { this.g.projectile(this, t, speed, fn, o); }
  // Линейный снаряд по направлению к точке: задевает всех на пути
  wave(at, speed, len, width, fn, o = {}) {
    const from = this.u.x, dir = Math.sign(at - from) || this.u.face, seen = new Set(), t0 = this.g.t;
    const z = this.zone({ dur: len / speed + 0.05, every: 1 / 30, first: 0, at: from, silent: 1, fn: z => { const pos = Math.min(len, (this.g.t - t0) * speed); z.at = from + dir * pos; for (const u of this.g.units) if (u.alive && (o.any || u.side !== this.u.side) && u !== this.u && !seen.has(u) && !u.st.banish && !u.st.invuln) { const d = (u.x - from) * dir; if (d >= -width / 2 && d <= pos + width / 2 + 24) { seen.add(u); fn(u, seen.size); if (o.first) z.end = 0; if (o.first) return; } } }, stop: o.end });
    return z;
  }
  kb(t, dist, dur, o = {}) { return this.g.push(t, dist * (o.dir ?? (Math.sign(t.x - (o.from ?? this.u.x)) || this.u.face)), dur, this, o); }
  blink(x) { this.g.teleport(this.u, x); }
  dash(x, speed, fn, o = {}) { return this.g.dash(this.u, x, speed, fn, o); }
  attack(t, o) { return this.g.attack(this.u, t, { ab: this, ...o }); }
  purge(t, strong, side) { return this.g.purge(t, strong, side ?? (t.side === this.u.side ? 'debuff' : 'buff'), this); }
  prd(pct, key = '') { return this.g.prd(this, pct, key); }
  illus(n, dur, out, inc, o) { return this.g.illusion(this.u, this.u, n, dur, out, inc, this, o); }
  summon(o) { return this.g.summon(this.u, o, this); }
  unitDef(name) { return this.g.UNITS[name]; }
  log(k, o) { this.g.log({ k, src: this.u.id, ab: this.name, ...o }); }
}
