'use strict';
// From the board to the mechanics: which parts meet where, and the World (js/physics.js) that makes of it.
//
// Parts are joined where they meet, as wires are in Circuit Lab. An end of a part that lies
//   on another part's end or middle      is pinned to it,
//   anywhere on a bar, a plate, a block, a wheel or a gear     is pinned to it there,
//   on a slotted bar or a rail           slides along it.
// A spring, damper, rope or cylinder whose end lies on nothing is held by the board there.
// Parts drawn over each other without an end meeting the other are not joined.

const LOOKS = new Set(['pen', 'force', 'moment']);
const NEAR = 0.06;                              // grid steps: ends this near are at the same spot

const toWorldXY = (x, y) => [x * M, -y * M];
const toBoardXY = (x, y) => [x / M, -y / M];

/** The spots where ends meet: [{ x, y, at: [{ c, k }] }] (k: which of the part's points). */
function meetings(comps) {
  const list = [];
  for (const c of comps) {
    const d = TYPES[c.type];
    if (!d || d.annotation || d.drawn || ['ground', 'rail', 'spread', 'tap'].includes(d.type)) continue;      // (these have no ends that join)
    pointsOf(c).forEach(([x, y], k) => {
      if (d.type === 'force' && k) return;       // (an arrow's tip only shows the way)
      let m = list.find((q) => Math.abs(q.x - x) < NEAR && Math.abs(q.y - y) < NEAR);
      if (!m) list.push(m = { x, y, at: [] });
      m.at.push({ c, k });
    });
  }
  return list;
}
/** Is this spot on a body, where an end could be pinned to it? */
function carries(c, x, y) {
  const d = TYPES[c.type];
  if (!d.body || d.type === 'ground') return false;
  if (d.type === 'bar') { const [a, b] = pointsOf(c); return segDist([x, y], a, b) < NEAR; }
  if (d.type === 'ring') { const r = dist2([c.x, c.y], [x, y]), R = gearR(c); return r > R - 0.2 && r < R + 0.8; }
  return d.hit(c, pointsOf(c), x, y, 0.001);
}

function buildWorld(scene) {
  const s = scene.settings, comps = scene.components.filter((c) => TYPES[c.type]);
  const g = Number.isFinite(s.g) ? s.g : 9.81, ga = ((s.gdir || 0) * Math.PI) / 180;       // (gdir: turned from straight down)
  const w = new World({ gx: g * Math.sin(ga), gy: -g * Math.cos(ga), air: s.air || 0, dt: s.dt || 1e-3 });
  const els = new Map(), errors = [], joints = [], meets = meetings(comps);
  const say = (c, msg) => errors.push({ msg: `${c.name || TYPES[c.type].name}: ${msg}`, places: [{ id: c.id, x: c.x, y: c.y }] });

  /* ---- the bodies ---- */
  for (const c of comps) {
    const d = TYPES[c.type], el = { id: c.id, c, def: d, ends: [], P: pointsOf(c) };
    els.set(c.id, el);
    el.long = () => { const P = el.ends.map(pointAt); return Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]); };
    if (!d.body) continue;
    const B = d.body(c), [x, y] = toWorldXY(B.x, B.y), p = c.props;
    const shapes = B.shapes.map((q) => {
      let P = q.p.map(([a, b]) => { const [u, v] = toWorldXY(a, b); return [u - x, v - y]; });
      if (P.length > 2 && polyArea(P).a < 0) { P = P.reverse(); if (q.open) q.open = q.open.map((_, k) => q.open[(2 * P.length - 2 - k) % P.length]); }
      return { r: q.r * M, p: P, open: q.open || null };
    });
    const still = !!(d.still || p.fixed);
    el.body = w.body({ id: c.id, x, y, m: Math.max(1e-4, B.m), I: Math.max(1e-9, B.I * M * M), fixed: still, shapes, mu: p.mu ?? 0.5, e: p.e ?? 0.2,
      collide: d.type === 'ground' || !!p.hits, vx: still ? 0 : +p.vx || 0, vy: still ? 0 : +p.vy || 0, w: still ? 0 : (d.type === 'bar' || d.type === 'plate' ? +p.w : +p.spin) || 0 });
    el.body.c = c; el.x0 = B.x; el.y0 = B.y;
  }

  /* ---- where they meet ---- */
  const together = new Map();                    // bodies joined to each other don't bump into each other
  const joined = (a, b) => { if (!a || !b || a === b) return; for (const [p, q] of [[a, b], [b, a]]) { if (!together.has(p)) together.set(p, new Set()); together.get(p).add(q); } };
  const rails = comps.filter((c) => c.type === 'rail');
  for (const m of meets) {
    const [X, Y] = toWorldXY(m.x, m.y), has = (t) => m.at.filter((q) => q.c.type === t).map((q) => q.c);
    // Bodies with an end (or their middle) here, then those this spot lies on. A lone middle joins nothing: a ball in front of a block.
    const own = m.at.filter((q) => els.get(q.c.id).body).map((q) => els.get(q.c.id)), ends = m.at.filter((q) => !TYPES[q.c.type].body || TYPES[q.c.type].pts);
    const under = [], slots = [];
    if (ends.length || own.length > 1) for (const c of comps) {
      const el = els.get(c.id);
      if (!el.body || own.includes(el) || !carries(c, m.x, m.y)) continue;
      if (c.type === 'bar' && c.props.slot) slots.push(el); else under.push(el);
    } else for (const c of comps) if (c.type === 'bar' && !own.includes(els.get(c.id)) && carries(c, m.x, m.y)) (c.props.slot ? slots : under).push(els.get(c.id));   // (a block or a wheel's middle on a bar)
    m.on = [...under, ...slots].map((e) => e.c.id);            // (what it lies on: moved, it takes along what meets here)
    // A pen or a push only takes hold of what is on top here: it joins nothing.
    if (!own.length ? m.at.every((q) => LOOKS.has(q.c.type)) : own.length === 1 && m.at.every((q) => LOOKS.has(q.c.type) || q.c.id === own[0].id && !TYPES[q.c.type].pts)) {
      const e = own[0] || [...under, ...slots].pop();
      for (const q of m.at) if (LOOKS.has(q.c.type)) els.get(q.c.id).ends[q.k] = e ? bodyPoint(e.body, X, Y) : { b: null, x: X, y: Y };
      if (!own.length) continue;
      under.length = slots.length = 0;
    }
    const here = [...own, ...under], rail = rails.find((c) => { const [a, b] = pointsOf(c); return segDist([m.x, m.y], a, b) < NEAR; });
    const motors = has('motor'), twists = has('twist'), welds = has('weld'), clamps = has('clamp'), rollers = has('roller'), anchors = [...has('anchor'), ...clamps];
    const onBoard = anchors.length || [...motors, ...twists].some((c) => (c.props.mount || 'board') === 'board');
    const at = (el) => (el?.body ? bodyPoint(el.body, X, Y) : { b: null, x: X, y: Y });
    const J = { x: m.x, y: m.y, n: here.length + slots.length + (rail || onBoard || rollers.length ? 1 : 0), els: here, p: at(here[0]), list: [] };
    joints.push(J);
    const joint = (j, ...who) => { w.joints.push(j); J.list.push(j); for (const e of who) if (e) (e.joints ||= []).push(j); return j; };
    for (const q of m.at) els.get(q.c.id).ends[q.k] = at(here[0]);
    if (rail) { (els.get(rail.id).at ||= []).push(J); m.on.push(rail.id); }
    J.covered = m.at.some((q) => TYPES[q.c.type].small && q.c.type !== 'pen');

    // Pins: everything here to the first of them; that one to the board, the rail or the slot.
    const lead = here[0];
    if (!lead) {
      if (motors.length + twists.length) say((motors[0] || twists[0]), 'there is nothing here for it to turn');
      else if (anchors.length + rollers.length && m.at.every((q) => ['anchor', 'clamp', 'roller'].includes(q.c.type))) say(anchors[0] || rollers[0], 'there is nothing here for it to hold');
      continue;
    }
    const free = here.every((e) => !e.body.fixed);
    // (Held by the board, each is pinned to the board itself: the same thing, and less to work out.)
    if (!(onBoard && free)) for (const e of here.slice(1)) if (!(e.body.fixed && lead.body.fixed)) joint({ kind: 'pin', a: at(e), b: at(lead) });
    for (const a of here) for (const b of here) joined(a.body, b.body);
    if (onBoard && free) { const js = here.map((e) => joint({ kind: 'pin', a: at(e), b: at(null) })); for (const c of anchors) els.get(c.id).pins = js; }
    else if (rail && free) {
      const [a, b] = pointsOf(rail), L = dist2(a, b) || 1, [qx, qy] = toWorldXY(...a), ux = (b[0] - a[0]) / L, uy = -(b[1] - a[1]) / L, q = { b: null, x: qx, y: qy };
      joint({ kind: 'line', a: at(lead), b: q, ux, uy });
      if (rail.props.ends !== false) w.limits.push({ kind: 'stop', p: at(lead), q, ux, uy, lo: 0, hi: L * M });
      for (const e of here) if (e.c.type === 'block') joint({ kind: 'angle', ba: e.body, bb: null, off: 0 });
    } else if (rollers.length && free) {
      const c = rollers[0], a = ((c.rot || 0) * Math.PI) / 180;
      els.get(c.id).line = joint({ kind: 'line', a: at(lead), b: at(null), ux: Math.cos(a), uy: -Math.sin(a) });
    }
    for (const e of slots) {
      const [a, b] = pointsOf(e.c), L = dist2(a, b) || 1, q = bodyPoint(e.body, ...toWorldXY(...a));
      if (e.body.fixed && !free) continue;
      joint({ kind: 'line', a: at(lead), b: q, ux: (b[0] - a[0]) / L, uy: -(b[1] - a[1]) / L });
      w.limits.push({ kind: 'stop', p: at(lead), q, ux: (b[0] - a[0]) / L, uy: -(b[1] - a[1]) / L, lo: 0, hi: L * M });
      for (const o of here) { joined(e.body, o.body); if (o.c.type === 'block') joint({ kind: 'angle', ba: o.body, bb: e.body, off: 0 }); }
    }

    /* A weld: nothing here turns against the rest (nor against the board, when it is pinned to it). */
    if (welds.length + clamps.length) {
      const el = els.get((clamps[0] || welds[0]).id);
      for (const e of here.slice(1)) el.weld = joint({ kind: 'angle', ba: e.body, bb: lead.body, off: 0 });
      if ((anchors.length || rail) && free) el.weld = joint({ kind: 'angle', ba: lead.body, bb: null, off: 0 });
      if (here.length + slots.length < 2 && !anchors.length && !rail) say(welds[0] || clamps[0], 'it needs two parts that meet here');
    }

    if (has('pin').length && here.length + slots.length < 2 && !rail && !onBoard && !rollers.length) say(has('pin')[0], 'it needs two parts that lie over each other here');

    /* What turns, and what it is held by: a wheel or gear here first, else the bar drawn first. */
    for (const c of [...motors, ...twists]) {
      const el = els.get(c.id), p = c.props, round = (e) => e.def.round || e.def.gear;
      const order = [...own.filter(round), ...own.filter((e) => !round(e)), ...under].sort((a, b) => a.body.fixed - b.body.fixed);      // (what is fixed can't turn)
      const rotor = order[0], stator = (p.mount || 'board') === 'part' ? [...under, ...order].find((e) => e !== rotor) || null : null;
      if ((p.mount || 'board') === 'part' && !stator) { say(c, 'it is mounted on the part beneath, but there is none'); continue; }
      const ba = rotor.body, bb = stator ? stator.body : null, turning = () => ba.w - (bb ? bb.w : 0), id = c.id;
      if (c.type === 'twist') { const t = makeTwist(ba, bb, p.k, p.c, (p.rest || 0) * Math.PI / 180); w.forces.push(t); el.twist = t; continue; }
      if (p.mode === 'torque') { w.forces.push(makeTorque(ba, bb, () => p.T)); el.motor = { turning, torque: () => p.T }; continue; }
      const om = (p.rpm * Math.PI) / 30;
      if (p.mode === 'speed' && p.max > 0) { const l = { kind: 'motor', id, ba, bb, max: p.max, speed: () => om }; w.limits.push(l); el.motor = { turning, torque: (q) => q.contacts.find((k) => k.src === l)?.rows[0].F || 0 }; continue; }
      const A = (p.amp * Math.PI) / 180, f = 2 * Math.PI * p.f;
      const j = joint({ kind: 'angle', id, ba, bb, off: 0, a0: 0, t0: 0, om });
      if (p.mode === 'swing') j.drive = (t) => [A * Math.sin(f * t), A * f * Math.cos(f * t), -A * f * f * Math.sin(f * t)];
      else { j.drive = (t) => [j.a0 + j.om * (t - j.t0), j.om, 0]; j.carry = (o, t) => { j.a0 = ba.a - (bb ? bb.a : 0); j.t0 = t; void o; }; }
      el.motor = { turning, torque: (q) => q.lam[j.row] };
    }
  }

  /* ---- springs, ropes, cylinders, pushes ---- */
  for (const c of comps) {
    const el = els.get(c.id), p = c.props, e = el.ends, L = c.q?.length ? dist2([0, 0], c.q[0]) * M : 0;
    if (!el.body && !['ground', 'rail', 'text'].includes(c.type)) el.loose = el.P.map((q, k) => !e[k]?.b && !joints.some((j) => j.n && Math.abs(j.x - q[0]) < NEAR && Math.abs(j.y - q[1]) < NEAR));
    if (c.type === 'spring' || c.type === 'damper') {
      if (L < 1e-6) { say(c, 'its ends are at the same spot'); continue; }
      w.forces.push(el.spring = makeSpring(e[0], e[1], c.type === 'spring' ? p.k : 0, p.c, p.relaxed === false ? p.L0 : L));
    } else if (c.type === 'rope') {
      let S = 0;
      el.P.forEach((q, i) => { if (i) S += dist2(q, el.P[i - 1]) * M; });
      // (its points in order: from the first end over the pulleys to the last)
      w.limits.push(el.rope = { kind: 'rope', points: e, L: S + (p.slack || 0) });
    } else if (c.type === 'actuator') {
      if (L < 1e-6) { say(c, 'its ends are at the same spot'); continue; }
      if (p.mode === 'force') { const f = makeSpring(e[0], e[1], 0, 0, L); f.now = ((now) => () => ({ ...now.call(f), F: -p.F }))(f.now); f.energy = null; w.forces.push(f); el.push = () => p.F; continue; }
      if (!e[0].b && !e[1].b) continue;
      const f = 2 * Math.PI * p.f, A = p.s / 2, T = Math.abs(p.s) / p.v, dir = Math.sign(p.s), low = Math.min(0, p.s) + L;
      if (low < 0.01) { say(c, 'the stroke is longer than it is'); continue; }
      const j = { kind: 'dist', a: e[0], b: e[1], drive: p.mode === 'swing' ? (t) => [L + A * (1 - Math.cos(f * t)), A * f * Math.sin(f * t), A * f * f * Math.cos(f * t)] : (t) => { const u = clamp(t / T, 0, 1), k = u * u * (3 - 2 * u); return [L + p.s * k, u < 1 ? (dir * p.v) * 6 * u * (1 - u) : 0, u < 1 ? (dir * p.v / T) * 6 * (1 - 2 * u) : 0]; } };
      w.joints.push(j); el.push = (q) => q.lam[j.row];
    } else if (c.type === 'force') {
      if (e[0]?.b && L > 1e-6) { const F = p.F * M / L; w.forces.push(makePush(e[0], c.q[0][0] * F, -c.q[0][1] * F, p.turns)); }
      else if (!e[0]?.b) say(c, 'its tail is on nothing it could push');
    } else if (c.type === 'moment') {
      if (e[0]?.b) w.forces.push(makeTorque(e[0].b, null, () => p.T)); else say(c, 'there is nothing here for it to turn');
    } else if (c.type === 'spread') {
      // All of it, at its middle: on a rigid bar that is the same.
      const [a, b] = el.P, on = comps.filter((o) => TYPES[o.type].body && o.type !== 'ground' && carries(o, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)).pop(), sum = p.q1 + p.q2;
      if (!on) { say(c, 'it lies on nothing it could load'); continue; }
      const t = Math.abs(sum) > 1e-9 ? (p.q1 + 2 * p.q2) / (3 * sum) : 0.5, X = toWorldXY(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
      w.forces.push(makePush(bodyPoint(els.get(on.id).body, ...X), 0, (-sum / 2) * L, false));
      el.on = on;
    }
  }

  /* ---- gears that mesh, and belts ---- */
  const gears = comps.filter((c) => TYPES[c.type].gear);
  const mesh = (c1, c2, r1, r2, s, id) => { const A = els.get(c1.id).body, B = els.get(c2.id).body; if (A.fixed && B.fixed) return; w.joints.push({ kind: 'gear', id, a: { b: A, x: 0, y: 0 }, b: { b: B, x: 0, y: 0 }, ba: A, bb: B, r1: r1 * M, r2: r2 * M, s }); joined(A, B); };
  for (let i = 0; i < gears.length; i++) for (let j = i + 1; j < gears.length; j++) {
    let a = gears[i], b = gears[j];
    if (TYPES[b.type].inner) [a, b] = [b, a];
    const s = meshes(a, b);
    if (s) mesh(a, b, gearR(a), gearR(b), s, a.id + '|' + b.id);
  }
  for (const c of comps) if (c.type === 'belt') {
    const el = els.get(c.id), P = el.P;
    const ends = P.map(([x, y]) => comps.find((o) => (TYPES[o.type].round || (TYPES[o.type].gear && !TYPES[o.type].inner)) && Math.abs(o.x - x) < NEAR && Math.abs(o.y - y) < NEAR));
    if (!ends[0] || !ends[1] || ends[0] === ends[1]) { say(c, 'its ends belong in the middle of two wheels or gears'); continue; }
    const r = ends.map((o) => (TYPES[o.type].gear ? gearR(o) : o.props.r / M));
    [el.r1, el.r2] = r;
    mesh(ends[0], ends[1], r[0], r[1], c.props.cross ? 1 : -1, c.id);
  }

  /* ---- what may bump into what ---- */
  const solid = w.bodies.filter((b) => b.collide);
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
    const a = solid[i], b = solid[j];
    if ((a.fixed && b.fixed) || together.get(a)?.has(b)) continue;
    w.pairs.push([a, b]);
  }

  w.ready();

  /* ---- water, sand and the like ---- */
  const fills = comps.filter((c) => TYPES[c.type].fill), taps = comps.filter((c) => c.type === 'tap');
  const all = boxAround(comps.length ? comps.map((c) => worldBox(c)).flatMap((q) => [[q[0], q[1]], [q[2], q[3]]]) : [[0, 0]], 25), [x0, y1] = toWorldXY(all[0], all[1]), [x1, y0] = toWorldXY(all[2], all[3]);
  w.room = [x0, y0, x1, y1]; w.fine = s.grain || 0.03;              // (for what is poured in while it runs)
  if (fills.length + taps.length) {
    const F = fills.map((c) => ({ mat: c.type, poly: cleanOutline(pointsOf(c)).map(([x, y]) => toWorldXY(x, y)) })), area = F.reduce((q, f) => q + Math.abs(polyArea(f.poly).a), 0);
    // As fine as asked for, unless that would be more than can be worked out in time.
    const fine = Math.max(s.grain || 0.03, Math.sqrt(area / ((Grains.MOST * Math.sqrt(3)) / 2)));
    w.grains = new Grains(w, fine, F, taps.map((c) => { const [x, y] = toWorldXY(...spot(c, 0.35, 0)), a = ((c.rot || 0) * Math.PI) / 180; return { mat: c.props.mat, x, y, ux: Math.cos(a), uy: -Math.sin(a), speed: c.props.v, width: c.props.wide, shut: !c.props.open }; }), w.room);
  }
  if (w.tooStiff) errors.push({ msg: 'A spring or damper is too stiff for the time step: the motion may be wrong. Make the step smaller', places: [] });
  return { world: w, els, joints, meets, errors, comps };
}

/** Do these two gears mesh as they stand? 1: side by side, −1: one inside the ring, 0: no. (A ring comes first.) */
function meshes(a, b, near = 0.12) {
  const d = Math.hypot(a.x - b.x, a.y - b.y), ra = gearR(a), rb = gearR(b);
  if (Math.abs(a.props.mod - b.props.mod) > 1e-9) return 0;
  if (TYPES[a.type].inner) return !TYPES[b.type].inner && Math.abs(d - (ra - rb)) < near ? -1 : 0;
  return Math.abs(d - (ra + rb)) < near ? 1 : 0;
}

/** After each frame: the forces in the bars and joints, for the colours, the arrows and the readouts. */
function readLoads(net) {
  const w = net.world, list = [];
  for (const el of net.els.values()) { el.axial = 0; el.pushes = 0; }
  const by = new Map([...net.els.values()].filter((e) => e.body).map((e) => [e.body, e]));
  w.loads((b, x, y, fx, fy, src) => {
    const el = by.get(b);
    list.push({ x, y, fx, fy, b, src });
    if (el?.c.type === 'bar' && !b.fixed) {        // the pull along it: what tries to part its two halves, averaged
      const [p, q] = pointsOf(el.c), t = Math.atan2(-(q[1] - p[1]), q[0] - p[0]) + b.a, ux = Math.cos(t), uy = Math.sin(t), s = (x - b.x) * ux + (y - b.y) * uy;
      if (Math.abs(s) > 1e-6) el.axial += 0.5 * Math.sign(s) * (fx * ux + fy * uy);
    }
  });
  for (const el of net.els.values()) {
    if (el.pins) el.force = Math.hypot(el.pins.reduce((s, j) => s + w.lam[j.row], 0), el.pins.reduce((s, j) => s + w.lam[j.row + 1], 0));
    if (el.line) el.force = Math.abs(w.lam[el.line.row]);
    if (el.weld) el.torque = w.lam[el.weld.row];
    if (el.c.type === 'rail') el.force = (el.at || []).reduce((s, J) => s + J.list.filter((j) => j.kind === 'line').reduce((q, j) => q + Math.abs(w.lam[j.row]), 0), 0);
  }
  net.loads = list;
  return list;
}

/** Where a part's points are now, on the board. */
const nowPoints = (el) => (el.ends.length ? el.P.map((p, k) => (el.ends[k] ? toBoardXY(...pointAt(el.ends[k])) : p)) : el.P);
/** How far a body has gone from where it was built: { x, y (its middle now), a (turned, clockwise as seen) }. */
const poseOf = (el) => { const [x, y] = toBoardXY(el.body.x, el.body.y); return { x, y, a: -el.body.a, x0: el.x0, y0: el.y0 }; };
/** A spot on the board now → where on the part, as built. */
const toBuilt = (el, x, y) => { const p = poseOf(el), c = Math.cos(-p.a), s = Math.sin(-p.a), dx = x - p.x, dy = y - p.y; return [p.x0 + c * dx - s * dy, p.y0 + s * dx + c * dy]; };
