// Поведение бота: выбирает способности и предметы по их назначению (ai в описании способности).
const NUM = { heal: 1, save: 1, buff: 1, nuke: 1, gap: 1, dispel: 1, never: 1, summon: 1, mana: 1, escape: 1, close: 1 };
export function aiKind(a) {
  if (a.kit.ai && NUM[a.kit.ai]) return a.kit.ai;
  if (a.f.has('notarget')) return a.d.team === 'enemy' ? 'close' : 'buff';
  if (a.d.team === 'friendly' && !a.kit.enemy) return 'buff';
  return 'nuke';
}
// auto: режим «Авто» — куда идти и кого бить, решает игрок, бот только нажимает способности и предметы
export function botThink(g, u, auto) {
  if (u.alive && u.held) for (const a of u.abs) if (a.anytime && !a.unlearned && !a.hidden && !g.blocked(u, a)) g.queue(u, a);
  if (!u.alive || u.held || g.t < (u.botAt ?? 0.4)) return;
  u.botAt = g.t + 0.2; u.isBot = 1;
  const foe = u.foe.st.spirit ? u.foe.bear : u.foe; if (!foe.alive) return; // друид спрятан в медведе — цель медведь
  const far = u.dist(foe), seen = g.visible(u, foe), range = u.s.range + 48, low = u.hpPct;
  if (!auto) {
    u.order.stance = foe.st.atkImmune && far < 250 && !u.ranged ? 'hold' : 'attack';
    u.order.focus = g.units.find(t => t.alive && t.side !== u.side && t.pips && u.dist(t) < range) ?? null;
  }
  if (u.casting || u.order.cast || u.chan) return;
  const all = [...u.items, ...u.abs];
  for (const a of all) {
    if (a.passive || a.unlearned || a.hidden || (!a.kit.go && !a.kit.ch && !a.kit.tog && !a.kit.on)) continue;
    if (a.f.has('toggle')) { const want = a.kit.want ? a.kit.want(a, foe, far) : seen && far < (a.kit.near ?? 700); if (want !== a.on && !(want && g.blocked(u, a))) g.toggle(a, want); continue; }
    if (g.blocked(u, a)) continue;
    const k = aiKind(a); let go = false, self = false;
    if (a.kit.when) go = a.kit.when(a, foe, far);
    else if (k === 'nuke') {
      const r = Math.min(a.castRange + 48, a.kit.reach ?? 1e5), bad = foe.st.bkb && !a.d.pierce && a.color !== 'physical';
      const wait = (a.kit.cc && (foe.cc && ccLeft(g, foe) > 0.35)) || foe.untargetable || (foe.has('item:reflect') || foe.st.reflecting);
      go = seen && !bad && !wait && (far <= r || (a.castRange < 700 && far <= r + 150));
    } else if (k === 'close') { const r = a.kit.r ? (typeof a.kit.r === 'string' ? a.v(a.kit.r) : a.kit.r) : a.v('radius') || a.v('AbilityCastRange') || 300; go = seen && far <= r * 0.9 + 24 && !foe.st.invuln && !(foe.st.bkb && !a.d.pierce) && !(a.kit.cc && ccLeft(g, foe) > 0.35); }
    else if (k === 'buff') { go = seen && far <= Math.max(range + 150, a.kit.near ?? 0); self = true; }
    else if (k === 'summon') go = far < 1200;
    else if (k === 'heal') { go = low < 65; self = true; }
    else if (k === 'save') { go = low < 40; self = true; }
    else if (k === 'escape') { go = low < 30 && far < 500; self = true; }
    else if (k === 'dispel') { go = !!(u.st.silence || u.st.root || u.st.disarm || u.mods.some(m => m.debuff && m.disp === 'yes' && m.props?.slow > 25)); self = true; }
    else if (k === 'mana') go = u.s.mp - u.mp > (a.kit.amount ?? 200);
    else if (k === 'gap') go = seen && far > range + 200 && far <= a.castRange + range && !u.ranged;
    self = self && a.d.team !== 'enemy';
    if (go && auto && u.order.stance !== 'attack') { // игрок стоит или отходит: не бежим и не прыгаем к сопернику ради заклинания
      const t = g.aim(u, a, self); if ((a.kit.moves && k !== 'escape') || k === 'gap' || (t !== u && !a.kit.global && u.dist(t) > a.castRange + 48)) continue;
    }
    if (go) { g.queue(u, a, self); if (u.order.cast || u.casting) return; }
  }
}
const ccLeft = (g, u) => { let r = 0; for (const k of ['stun', 'hex', 'sleep', 'banish']) if (u.st[k]?.end_) r = Math.max(r, u.st[k].end_ - g.t); return r; };
