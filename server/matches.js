// Бои идут на сервере (клиент только показывает), поэтому результат нельзя подделать.
import { randomBytes, randomInt } from 'node:crypto';
import { Duel, TICK } from '../shared/engine/duel.js';
import { heroes } from '../shared/data/game.js';
import { MODES, normalize, popularBuild } from '../shared/engine/rules.js';

export const elo = (a, b, score, k = 40) => Math.round(k * (score - 1 / (1 + 10 ** ((b - a) / 400))));
export class Matches {
  constructor(db, { wait = 20000, maxDuels = 300 } = {}) { Object.assign(this, { db, wait, maxDuels, tickets: new Map(), queue: [], duels: new Set() }); this.timer = setInterval(() => this.loop(), 1000 / 30); this.last = performance.now(); }
  create({ mode, build, ranked, user }) {
    const cfg = normalize(build, mode); if (!cfg) return { error: 'build' };
    if (ranked && !user) return { error: 'login' };
    if (this.duels.size >= this.maxDuels) return { error: 'busy' };
    if (user) for (const p of this.tickets.values()) if (p.user?.id === user.id && !p.done) { if (p.duel) return { error: 'playing', ticket: p.id }; this.leaveQueue(p); this.tickets.delete(p.id); }
    const p = { id: randomBytes(18).toString('base64url'), cfg, mode, ranked: !!ranked, user, born: Date.now(), send: null, backlog: [] };
    this.tickets.set(p.id, p);
    if (!ranked) this.start(p, this.bot(p));
    else {
      const i = this.queue.findIndex(o => o.mode === mode && o.user.id !== user.id);
      if (i >= 0) this.start(this.queue.splice(i, 1)[0], p); else { this.queue.push(p); p.until = Date.now() + this.wait; }
    }
    return { ticket: p.id };
  }
  bot(p) { const pool = heroes.filter(h => h.name !== p.cfg.hero), h = pool[randomInt(pool.length)].name; return { bot: true, cfg: normalize(popularBuild(h, p.mode), p.mode) ?? normalize({ hero: h }, p.mode), mmr: p.user?.mmr ?? 1000 }; }
  leaveQueue(p) { this.queue = this.queue.filter(o => o !== p); }
  start(a, b) {
    const duel = new Duel(a.cfg, b.cfg, { seed: randomInt(2 ** 32 - 1), bots: b.bot ? [1] : [] });
    const D = { duel, p: [a, b], speed: 1, paused: false, acc: -3, frame: 0, solo: !!b.bot }; this.duels.add(D);
    D.p.forEach((p, side) => { if (p.bot) return; p.duel = D; p.side = side; const f = D.p[1 - side]; this.emit(p, 'start', { side, mode: p.mode, ranked: p.ranked, solo: D.solo, foe: { bot: !!f.bot, name: f.user?.name, mmr: f.user?.mmr }, cfg: D.p.map(x => x.cfg), snap: duel.snapshot(side), countdown: 3 }); });
  }
  emit(p, ev, data) { if (p.bot) return; if (p.send) p.send(ev, data); else { p.backlog.push([ev, data]); if (p.backlog.length > 400) p.backlog.shift(); } }
  attach(id, send) {
    const p = this.tickets.get(id); if (!p) return null; p.send = send;
    if (p.duel && !p.backlog.some(b => b[0] === 'start')) { const D = p.duel, f = D.p[1 - p.side]; send('start', { side: p.side, mode: p.mode, ranked: p.ranked, solo: D.solo, foe: { bot: !!f.bot, name: f.user?.name, mmr: f.user?.mmr }, cfg: D.p.map(x => x.cfg), snap: D.duel.snapshot(p.side), countdown: 0 }); }
    for (const b of p.backlog.splice(0)) send(...b);
    return () => { if (p.send === send) p.send = null; if (!p.duel && !p.done) { this.leaveQueue(p); this.tickets.delete(id); } };
  }
  command(id, c) {
    const p = this.tickets.get(id), D = p?.duel; if (!D || typeof c !== 'object' || !c) return false;
    if (c.giveUp) { D.duel.finish(1 - p.side); return true; }
    if (D.solo) { if ([0.5, 1, 2].includes(c.speed)) D.speed = c.speed; if (typeof c.pause === 'boolean') D.paused = c.pause; }
    const cmd = { bear: c.bear === true }; if (typeof c.auto === 'boolean') cmd.auto = c.auto; if (typeof c.stance === 'string') cmd.stance = c.stance;
    if (Number.isInteger(c.focus)) cmd.focus = c.focus;
    if (Number.isInteger(c.use) && c.use >= 0) { cmd.use = c.use; cmd.item = !!c.item; cmd.self = !!c.self; }
    D.duel.command(p.side, cmd); return true;
  }
  loop() {
    const now = performance.now(), dt = Math.min(0.25, (now - this.last) / 1000); this.last = now;
    for (const p of [...this.queue]) if (Date.now() > p.until) { this.leaveQueue(p); this.start(p, this.bot(p)); }
    for (const D of [...this.duels]) {
      try { this.advance(D, dt); } catch (e) { console.error('сбой боя', D.p.map(p => p.cfg.hero), e); this.duels.delete(D); for (const p of D.p) { p.done = true; p.duel = null; this.emit(p, 'fail', {}); } }
    }
    if (Math.random() < 0.002) for (const [id, p] of this.tickets) if (p.done && Date.now() - p.done > 3e5 || (!p.duel && Date.now() - p.born > 36e5)) this.tickets.delete(id);
  }
  advance(D, dt) {
    if (D.paused && !D.duel.over) return; // сдаться можно и на паузе
    D.acc += D.acc < 0 ? dt : dt * D.speed; let n = 0;
    while (D.acc >= TICK && n++ < 20 && !D.duel.over) { D.acc -= TICK; D.duel.step(); }
    if (n) D.dirty = 1;
    if (D.duel.over || (D.dirty && ++D.frame % 3 === 0)) {
      D.dirty = 0; const log = D.duel.drain();
      D.p.forEach((p, side) => { if (p.send) this.emit(p, 'tick', { ...D.duel.snapshot(side), log }); });
    }
    if (D.duel.over) this.end(D);
  }
  end(D) {
    this.duels.delete(D); const { winner, t, timeout } = D.duel.over, mm = D.p.map(p => p.bot ? p.mmr : (this.db.byId(p.user?.id ?? -1)?.mmr ?? 1000));
    D.p.forEach((p, side) => {
      if (p.bot) return;
      const f = D.p[1 - side], result = winner < 0 ? 0 : winner === side ? 1 : -1;
      const delta = p.ranked ? elo(mm[side], mm[1 - side], (result + 1) / 2, f.bot ? 24 : 40) : 0;
      if (p.user) this.db.record(p.user.id, { mode: p.mode, ranked: p.ranked, hero: p.cfg.hero, foe: f.cfg.hero, foeName: f.user?.name ?? null, result, delta, secs: t });
      p.done = Date.now(); p.duel = null;
      this.emit(p, 'end', { result, delta, mmr: p.user ? this.db.byId(p.user.id).mmr : null, t, timeout: !!timeout, dealt: D.duel.heroes.map(h => Math.round(h.dealt ?? 0)) });
    });
  }
  close() { clearInterval(this.timer); }
}
