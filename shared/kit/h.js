// Общие заготовки для описаний способностей героев.
export const na = (ru, en) => ({ na: { ru, en } });
export const nt = (ru, en) => ({ note: { ru, en } });
export const X = x => Math.min(3000, Math.max(0, x));
// Точка рывка: к цели (стрелки держат дистанцию), а при применении на себя — прочь от соперника
export const goal = (a, t, x, r) => {
  const u = a.u, d = Math.sign(u.foe.x - u.x) || u.face;
  if (t === u) { const back = u.x - d * r; return back >= 0 && back <= 3000 ? back : X(Math.abs(X(back) - u.x) > r * 0.6 ? back : u.x + d * r); }
  const dist = Math.abs(x - u.x), keep = u.ranged ? Math.max(0, u.s.range - 60) : 60;
  return dist <= keep ? u.x : u.x + Math.sign(x - u.x) * Math.min(r, dist - keep);
};
export const crit = (c, m) => a => ({ ill: 1, pre: k => { if (a.prd(a.v(c))) k.crit = Math.max(k.crit, a.v(m)); } });
export const gap = (a, f, d) => d > a.u.s.range + 150 && !a.u.ranged || a.u.hpPct < 25 && a.u.ranged && d < 400;
// Урон всем в точке после задержки
export const boom = (a, x, delay, r, fn) => a.after(delay, () => a.hit(r, fn, x));
export const invis = (a, dur, fade, more = {}) => a.after(fade, () => a.u.alive && a.buff({ dur, disp: 'no', ...more, st: { invis: 1, phased: 1, ...more.st } }));
// Существо из файлов игры со своими поправками
export const pet = (a, name, o = {}) => a.summon({ name, ...o, base: { ...(name && a.unitDef(name)), ...o.base } });
export const flat = v => ({ dmin: v, dmax: v });
export const swap = (a, b, on) => { if (!b) return; a.hidden = on; b.hidden = !on; };
export const every = (a, r, props, o = {}) => ({ ally: 0, r, mod: { props, ...o } });
// Независимые стаки: у каждого свой срок. live(m) — сколько ещё действует
export const live = m => (m.ends = m.ends.filter(e => e > m.u.g.t)).length;
export const stk = (a, t, id, dur, spec, n = 1) => { let m = t.has(id); if (!m) { a.mod(t, { id, dur, ...spec, ends: [] }); m = t.has(id); if (!m) return; } for (let i = 0; i < n; i++) m.ends.push(a.g.t + dur); m.end_ = a.g.t + dur; m.stacks = live(m); m.flat = 1; m.show = 1; return m; };
// Чужие способности (Rubick, Morphling): ошибка в чужом описании не должна ронять бой
const safe = f => typeof f !== 'function' ? f : (...x) => { try { return f(...x); } catch (e) { if (globalThis.process?.env?.DUEL_STRICT) throw e; } };
const HOOKS = ['tick', 'pre', 'hit', 'attacked', 'struck', 'missed', 'dodged', 'deal', 'take', 'hurt', 'dealt', 'healed', 'cast', 'targeted', 'dying', 'end'];
const wrap = o => { if (!o) return o; o = { ...o }; for (const k of HOOKS) if (o[k]) o[k] = safe(o[k]); return o; };
export const borrow = (u, list) => {
  const A = u.abs[0].constructor;
  return list.map(([name, lvl]) => {
    const k = { ...u.g.KIT[name] };
    for (const f of ['go', 'when', 'ch', 'can', 'on', 'offT', 'init']) if (k[f]) k[f] = safe(k[f]);
    if (typeof k.p === 'function') { const p = k.p; k.p = a => { const r = safe(p)(a); return Array.isArray(r) ? r.map(wrap) : wrap(r); }; }
    const a = new A(u, name, lvl, false, k); a.stolen = 1; a.hidden = a.hid0 = a.d.f.includes('hidden') || !!k.hidden;
    u.abs.push(a); u.g.initAbility(a); a.hid0 = a.hidden; return a;
  });
};
export const giveBack = (u, l) => { for (const a of l) { if (a.on) u.g.toggle(a, false); for (const m of [...u.mods]) if (m.ab === a && m.perm) u.g.removeMod(m, 'gone'); a.hidden = a.unlearned = true; } if (u.chan && l.includes(u.chan.ab)) u.g.interrupt(u); u.calc(); };
