'use strict';
// Load analysis: what the bars carry when everything stands still, as in a statics exercise. For every bar the
// shear force, the bending moment, the normal (lengthwise) force and how it bends; for every support, what it holds.
//
// The bars are elastic beams (Euler–Bernoulli) with the joints the scene has: pinned where they meet, stiff where they
// are welded or clamped. That gives a statics book's numbers for anything held just enough, and the right ones too for
// a beam on three supports or built in at both ends, where the stiffness matters. SI units, y up.
//
// What is a load: Force, Spread load and Moment; and the weight of whatever rests on a bar, is pinned to it or hangs
// from it. What is a support: fixed pivots, rollers, clamps, rails, ropes and springs to the board; and what a bar just
// lies on (the ground, anything fixed), which can only push.

const SHOWN = [
  { v: 'V', label: 'Shear force', unit: 'N', color: '#0a84ff' }, { v: 'M', label: 'Bending moment', unit: 'N·m', color: '#ff375f' },
  { v: 'N', label: 'Normal force', unit: 'N', color: '#30b553' }, { v: 'w', label: 'Bending', unit: 'm', color: '#af52de' },
];

const ROUGH = 1e6;                             // N/m

/** Solves A x = b (A: rows). piv: too small a pivot means that it can move. Gives x, or null. */
function solveDense(A, b, piv) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (!(Math.abs(A[p][c]) > piv)) return null;
    if (p !== c) { [A[p], A[c]] = [A[c], A[p]]; [b[p], b[c]] = [b[c], b[p]]; }
    const R = A[c];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / R[c];
      if (!f) continue;
      const Q = A[r];
      for (let k = c; k < n; k++) Q[k] -= f * R[k];
      b[r] -= f * b[c];
    }
  }
  for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r][k] * b[k]; b[r] = s / A[r][r]; }
  return b;
}

class Loads {
  /** net: buildWorld's. own: with the bars' own weight. */
  constructor(scene, net, own) {
    this.net = net; this.notes = []; this.error = null; this.bars = []; this.supports = []; this.weights = [];
    const g = Number.isFinite(scene.settings.g) ? scene.settings.g : 9.81, ga = ((scene.settings.gdir || 0) * Math.PI) / 180;
    this.G = [g * Math.sin(ga), -g * Math.cos(ga)];
    this.comps = scene.components.filter((c) => TYPES[c.type]);
    try { this.model(own); if (this.bars.length) this.work(); } catch (e) { console.error('load analysis', e); this.error = `The analysis failed: ${e.message}`; }
  }
  note(c, msg) { this.notes.push({ msg: `${c.name || TYPES[c.type].name}: ${msg}`, places: [{ id: c.id, x: c.x, y: c.y }] }); }

  /* ---------------- the scene as beams ---------------- */
  model(own) {
    const { comps, G } = this, els = this.net.els, meets = this.net.meets || [], P2 = (x, y) => toWorldXY(x, y);
    const T = this.T = [], R = this.R = [];                    // where things can move (x, y) and turn
    const node = (x, y) => T.push({ x, y, fx: 0, fy: 0 }) - 1, turn = () => R.push({ m: 0 }) - 1;
    this.sticks = [];                                           // two-point pulls: { a, b, k, rope }
    this.rows = [];                                             // what must not move: { terms: [[kind, index, factor]], sup }
    const bars = this.bars = comps.filter((c) => c.type === 'bar' && !c.props.fixed).map((c) => {
      let [a, b] = pointsOf(c).map(([x, y]) => P2(x, y));
      if (b[0] < a[0] - 1e-9 || (Math.abs(b[0] - a[0]) <= 1e-9 && b[1] < a[1])) [a, b] = [b, a];      // (read from left to right)
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
      return { c, a, b, L, ux: (b[0] - a[0]) / L, uy: (b[1] - a[1]) / L, EI: c.props.EI || 1000, at: [], q: [] };
    });
    const byId = new Map(bars.map((b) => [b.c.id, b]));
    const point = (bar, t, tr, rot) => {                        // a spot on a bar that matters
      t = clamp(t, 0, bar.L);
      const had = bar.at.find((p) => Math.abs(p.t - t) < 1e-4);
      if (had) { if (tr !== undefined && had.tr !== tr) this.tieT(had.tr, tr); if (rot !== undefined && had.rot !== rot) this.tieR(had.rot, rot); return had; }
      const p = { t, tr: tr ?? node(bar.a[0] + bar.ux * t, bar.a[1] + bar.uy * t), rot: rot ?? turn() };
      bar.at.push(p);
      return p;
    };
    this.tieT = (i, j) => { this.rows.push({ terms: [['x', i, 1], ['x', j, -1]] }, { terms: [['y', i, 1], ['y', j, -1]] }); };
    this.tieR = (i, j) => { this.rows.push({ terms: [['r', i, 1], ['r', j, -1]] }); };
    const along = (bar, X, Y) => (X - bar.a[0]) * bar.ux + (Y - bar.a[1]) * bar.uy;
    this.point = point; this.along = along;

    /* ---- bodies that aren't bars: they weigh, or (held at two spots or more) are part of the frame ---- */
    const free = comps.filter((c) => TYPES[c.type].body && c.type !== 'bar' && c.type !== 'ground' && !c.props.fixed);
    const weight = new Map(free.map((c) => { const B = els.get(c.id).body; return [c.id, { c, B, m: B.m, fx: B.m * G[0], fy: B.m * G[1], held: [], moment: 0 }]; }));
    const hangers = comps.filter((c) => ['rope', 'spring', 'actuator'].includes(c.type));

    /* ---- where things meet ---- */
    const at = new Map();                                       // meet -> its node
    const memberOf = (m, id) => m.at.some((q) => q.c.id === id) || m.on.includes(id);
    for (const m of meets) {
      const [X, Y] = P2(m.x, m.y), here = bars.filter((b) => memberOf(m, b.c.id)), others = free.filter((c) => memberOf(m, c.id)), has = (t) => m.at.filter((q) => q.c.type === t).map((q) => q.c);
      const hung = hangers.filter((c) => m.at.some((q) => q.c === c)), sups = [...has('anchor'), ...has('clamp'), ...has('motor').filter((c) => c.props.mount !== 'part'), ...has('twist').filter((c) => c.props.mount !== 'part')], rail = comps.find((c) => c.type === 'rail' && m.on.includes(c.id));
      if (!here.length && !hung.length && (!others.length || (others.length < 2 && !sups.length && !rail && !has('roller').length))) continue;      // (a block's middle, with nothing there)
      const slotted = here.filter((b) => b.c.props.slot && !m.at.some((q) => q.c === b.c)), pinned = here.filter((b) => !slotted.includes(b));
      const n = node(X, Y); at.set(m, n);
      const fixedBody = comps.find((c) => TYPES[c.type].body && c.props.fixed && memberOf(m, c.id));
      const stiff = has('weld').length || has('clamp').length ? turn() : undefined;
      for (const b of pinned) { const p = point(b, along(b, X, Y), n, stiff); if (stiff === undefined) p.pin = true; }
      for (const b of slotted) { const p = point(b, along(b, X, Y)); this.rows.push({ terms: [['x', p.tr, -b.uy], ['y', p.tr, b.ux], ['x', n, b.uy], ['y', n, -b.ux]] }); }
      for (const c of others) weight.get(c.id).held.push({ n, X, Y });
      if (sups.length || fixedBody) this.hold(n, [1, 1], sups[0] || fixedBody);
      else if (rail) { const [p, q] = pointsOf(rail), L = dist2(p, q) || 1; this.hold(n, null, rail, [(q[1] - p[1]) / L, (q[0] - p[0]) / L]); }
      else if (has('roller').length) { const c = has('roller')[0], a = ((c.rot || 0) * Math.PI) / 180; this.hold(n, null, c, [Math.sin(a), Math.cos(a)]); }
      if (has('clamp').length || (has('weld').length && (sups.length || rail || fixedBody))) this.holdTurn(stiff, has('clamp')[0] || sups[0] || rail || fixedBody);
      for (const c of has('motor')) if (c.props.mode !== 'torque') { const b = pinned[0]; if (b && c.props.mount !== 'part') this.holdTurn(b.at.find((p) => p.tr === n).rot, c); else if (b && pinned[1]) this.tieR(b.at.find((p) => p.tr === n).rot, pinned[1].at.find((p) => p.tr === n).rot); }
      else if (pinned[0]) R[pinned[0].at.find((p) => p.tr === n).rot].m += c.props.T;
      for (const c of has('twist')) if (pinned[0]) { const r = pinned[0].at.find((p) => p.tr === n).rot; (this.twists ||= []).push({ a: r, b: c.props.mount === 'part' && pinned[1] ? pinned[1].at.find((p) => p.tr === n).rot : -1, k: c.props.k }); }
      for (const c of has('force')) { const b = here[0]; if (!b) continue; const [dx, dy] = c.q[0], L = Math.hypot(dx, dy) || 1; T[n].fx += (c.props.F * dx) / L; T[n].fy -= (c.props.F * dy) / L; }
      for (const c of has('moment')) { const b = pinned[0]; if (b) R[b.at.find((p) => p.tr === n).rot].m += c.props.T; }
    }
    // Pens, forces and moments put along a bar where nothing else is: a meeting of their own (js/build.js) lists the bar in `on`.

    /* ---- ropes, springs and cylinders ---- */
    const nodeOf = (x, y) => { const m = meets.find((q) => Math.abs(q.x - x) < NEAR && Math.abs(q.y - y) < NEAR); return m ? { m, n: at.get(m) } : {}; };
    const solo = (id) => weight.get(id)?.held.length === 1;
    for (const c of hangers) {
      const P = pointsOf(c), E = P.map(([x, y]) => nodeOf(x, y));
      if (E.some((q) => q.n === undefined)) continue;
      if (P.length > 2) { this.note(c, 'a rope over pulleys is left out of the load analysis'); continue; }
      const bodyAt = (e) => free.find((o) => memberOf(e.m, o.id)), structural = (e) => bars.some((b) => memberOf(e.m, b.c.id)) || this.rows.some((r) => r.sup && r.terms.some((t) => t[0] !== 'r' && t[1] === e.n));
      // One thing hanging from it, and held by nothing else: its weight, where the rope begins.
      let done = false;
      for (const [me, up] of [[E[0], E[1]], [E[1], E[0]]]) {
        const o = bodyAt(me);
        if (o && !structural(me) && solo(o.id) && hangers.filter((q) => pointsOf(q).some(([x, y]) => nodeOf(x, y).m === me.m)).length === 1) { const w = weight.get(o.id); w.hangs = { n: up.n, c }; w.held = []; done = true; break; }
      }
      if (done) continue;
      // A loose end is held by the board (as when it runs).
      for (const e of E) if (!bodyAt(e) && !structural(e) && els.get(c.id).loose?.[E.indexOf(e)]) this.hold(e.n, [1, 1], c, null, true);
      this.sticks.push({ a: E[0].n, b: E[1].n, k: c.type === 'spring' ? Math.max(1e-6, c.props.k) : 1e7, rope: c.type === 'rope', c });
    }

    /* ---- forces and moments are at their meetings; loads spread along a bar ---- */
    for (const c of comps) if (c.type === 'spread') {
      const [p, q] = pointsOf(c).map(([x, y]) => P2(x, y)), on = bars.find((b) => [p, q].every(([x, y]) => { const t = along(b, x, y), d = Math.abs(-(x - b.a[0]) * b.uy + (y - b.a[1]) * b.ux); return d < 0.05 && t > -0.05 && t < b.L + 0.05; }));
      if (!on) { this.note(c, 'it doesn’t lie along a bar, so it is left out'); continue; }
      let t0 = along(on, ...p), t1 = along(on, ...q), q0 = c.props.q1, q1 = c.props.q2;
      if (t1 < t0) [t0, t1, q0, q1] = [t1, t0, q1, q0];
      t0 = clamp(t0, 0, on.L); t1 = clamp(t1, 0, on.L);
      if (t1 - t0 < 1e-6) continue;
      point(on, t0); point(on, t1); on.q.push({ t0, t1, q0, q1, dir: [0, -1] });
    }

    /* ---- what rests on what ---- */
    const top = (o, x) => {                                     // the surface of a bar or a body under a spot, or null
      if (o.a) { if (Math.abs(o.ux) < 0.2 || x < Math.min(o.a[0], o.b[0]) - 0.02 || x > Math.max(o.a[0], o.b[0]) + 0.02) return null; return o.a[1] + ((x - o.a[0]) * o.uy) / o.ux + (barWidth * M) / Math.abs(o.ux); }
      const b = worldBox(o), [x0, y1] = P2(b[0], b[1]), [x1] = P2(b[2], b[3]);
      return x >= x0 - 1e-6 && x <= x1 + 1e-6 ? y1 : null;
    };
    const loose = [...weight.values()].filter((w) => !w.hangs && !w.held.length).sort((a, b) => b.B.y - a.B.y);        // (from the top down: each adds to what it stands on)
    for (const w of loose) {
      const low = P2(0, worldBox(w.c)[3])[1], x = w.B.x;
      let best = null, high = -Infinity;
      for (const o of [...bars, ...comps.filter((q) => q !== w.c && (TYPES[q.type].body && q.type !== 'bar'))]) { const y = top(o, x); if (y !== null && Math.abs(y - low) < 0.065 && y > high) { high = y; best = o; } }
      if (!best) { this.note(w.c, 'it rests on nothing, so it is left out'); continue; }
      if (best.a) { const p = point(best, along(best, x, best.a[1] + ((x - best.a[0]) * best.uy) / best.ux)); T[p.tr].fx += w.fx; T[p.tr].fy += w.fy; w.on = best; this.weights.push({ ...w, x, y: high }); }
      else if (weight.has(best.id)) { const o = weight.get(best.id); o.fx += w.fx; o.fy += w.fy; o.moment += (x - o.B.x) * w.fy; }
    }
    for (const w of weight.values()) {
      if (w.hangs) { T[w.hangs.n].fx += w.fx; T[w.hangs.n].fy += w.fy; this.weights.push({ ...w, x: T[w.hangs.n].x, y: T[w.hangs.n].y }); }
      else if (w.held.length === 1) { const h = w.held[0]; T[h.n].fx += w.fx; T[h.n].fy += w.fy; this.weights.push({ ...w, x: h.X, y: h.Y }); }
      else if (w.held.length > 1) {                             // a plate between joints: stiff arms from its middle
        const n = node(w.B.x, w.B.y), r = turn();
        T[n].fx += w.fx; T[n].fy += w.fy; R[r].m += w.moment;
        for (const h of w.held) { const L = Math.hypot(h.X - w.B.x, h.Y - w.B.y); if (L > 1e-6) (this.arms ||= []).push({ a: [w.B.x, w.B.y], b: [h.X, h.Y], L, ux: (h.X - w.B.x) / L, uy: (h.Y - w.B.y) / L, EI: 1e6, at: [{ t: 0, tr: n, rot: r }, { t: L, tr: h.n, rot: turn() }], q: [], hidden: true }); else this.tieT(n, h.n); }
      }
    }
    if (own) for (const b of bars) { const m = (b.c.props.m * Math.hypot(...G)) / b.L; b.q.push({ t0: 0, t1: b.L, q0: m, q1: m, dir: [G[0] / (Math.hypot(...G) || 1), G[1] / (Math.hypot(...G) || 1)] }); }

    /* ---- bars that lie on something: held up there, never down ---- */
    for (const b of bars) {
      const me = placed({ r: barWidth * M, p: els.get(b.c.id).body.shapes[0].p }, els.get(b.c.id).body);
      for (const o of this.net.world.bodies) {
        if (!o.fixed || meets.some((m) => memberOf(m, b.c.id) && memberOf(m, o.c.id))) continue;
        for (const s of o.shapes) {
          const k = collide(placed(s, o), me, 0.03);
          if (!k || k.points.every((p) => p.gap < -0.06)) continue;
          for (const p of k.points) { const q = point(b, along(b, p.x, p.y)); this.hold(q.tr, null, o.c, [k.nx, k.ny], false, true); (this.rough ||= []).push({ n: q.tr, u: [-k.ny, k.nx], sup: this.supports[this.supports.length - 1], row: this.rows[this.rows.length - 1] }); }
        }
      }
      point(b, 0); point(b, b.L);
      b.at.sort((p, q) => p.t - q.t);
    }
  }
  /** Holds a node: both ways, or along one direction (n). push: it can only push that way. */
  hold(n, both, c, dir, loose, push) {
    const sup = { c, n, loose };
    if (both) { this.rows.push({ terms: [['x', n, 1]], sup, k: 'x' }, { terms: [['y', n, 1]], sup, k: 'y' }); }
    else this.rows.push({ terms: [['x', n, dir[0]], ['y', n, dir[1]]], sup, k: 'n', dir, push });
    this.supports.push(sup);
  }
  holdTurn(r, c) { let sup = this.supports.find((s) => s.c === c); if (!sup) this.supports.push(sup = { c }); if (!this.rows.some((q) => q.k === 'm' && q.terms[0][1] === r)) this.rows.push({ terms: [['r', r, 1]], sup, k: 'm' }); }

  /* ---------------- working it out ---------------- */
  work() {
    const { T, R } = this, nT = 2 * T.length, N = nT + R.length, all = [...this.bars, ...(this.arms || [])];
    const used = new Uint8Array(N);
    // The bars cut where anything happens, each piece with its share of the spread loads.
    const parts = this.parts = [];
    for (const b of all) {
      b.parts = [];
      for (let i = 1; i < b.at.length; i++) {
        const p = b.at[i - 1], q = b.at[i], l = q.t - p.t;
        const sum = [0, 0, 0, 0];                               // spread load at its two ends, along and across
        for (const s of b.q) if (s.t0 < q.t - 1e-9 && s.t1 > p.t + 1e-9) {
          const v = (t) => s.q0 + ((s.q1 - s.q0) * (t - s.t0)) / (s.t1 - s.t0 || 1), lx = s.dir[0] * b.ux + s.dir[1] * b.uy, ly = -s.dir[0] * b.uy + s.dir[1] * b.ux;
          sum[0] += v(p.t) * lx; sum[1] += v(q.t) * lx; sum[2] += v(p.t) * ly; sum[3] += v(q.t) * ly;
        }
        const e = { b, p, q, l, qx: [sum[0], sum[1]], qy: [sum[2], sum[3]], EI: b.EI, EA: b.EI * 4e3, dof: [2 * p.tr, 2 * p.tr + 1, nT + p.rot, 2 * q.tr, 2 * q.tr + 1, nT + q.rot] };
        for (const d of e.dof) used[d] = 1;
        b.parts.push(e); parts.push(e);
      }
    }
    for (const s of this.sticks) for (const n of [s.a, s.b]) used[2 * n] = used[2 * n + 1] = 1;
    const off = new Set(), size = Math.max(...parts.map((e) => e.EA / e.l), ...this.sticks.map((s) => s.k), ROUGH);      // (the supports' rows are made as large as the bars': else they would look like nothing)
    let x = null, act = [];
    for (let round = 0; round < 30; round++) {
      // (what can only push or only pull takes part while it does)
      act = this.rows.filter((r) => !off.has(r)); const sticks = this.sticks.filter((s) => !off.has(s)), n = N + act.length;
      const K = Array.from({ length: n }, () => new Float64Array(n)), f = new Float64Array(n);
      for (const e of parts) this.stamp(K, f, e);
      for (const s of sticks) {
        const a = T[s.a], b = T[s.b], L = Math.hypot(b.x - a.x, b.y - a.y) || 1e-9, c = [(b.x - a.x) / L, (b.y - a.y) / L], d = [2 * s.a, 2 * s.a + 1, 2 * s.b, 2 * s.b + 1], v = [-c[0], -c[1], c[0], c[1]];
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) K[d[i]][d[j]] += s.k * v[i] * v[j];
        s.v = v; s.d = d;
      }
      // (what it lies on is rough: it doesn't slide off sideways)
      for (const r of this.rough || []) if (!off.has(r.row)) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) K[2 * r.n + i][2 * r.n + j] += ROUGH * r.u[i] * r.u[j];
      for (const t of this.twists || []) { K[nT + t.a][nT + t.a] += t.k; if (t.b >= 0) { K[nT + t.b][nT + t.b] += t.k; K[nT + t.a][nT + t.b] -= t.k; K[nT + t.b][nT + t.a] -= t.k; } }
      T.forEach((t, i) => { f[2 * i] += t.fx; f[2 * i + 1] += t.fy; }); R.forEach((r, i) => { f[nT + i] += r.m; });
      act.forEach((r, i) => { for (const [k, j, v] of r.terms) { const d = k === 'x' ? 2 * j : k === 'y' ? 2 * j + 1 : nT + j; K[N + i][d] += v * size; K[d][N + i] += v * size; } K[N + i][N + i] = -size * 1e-9; });
      for (let i = 0; i < N; i++) if (!used[i] && !act.some((r) => r.terms.some(([k, j]) => (k === 'x' ? 2 * j : k === 'y' ? 2 * j + 1 : nT + j) === i))) { K[i][i] = 1; f[i] = 0; }
      x = solveDense(K, f, size * 1e-13);
      if (x) for (let i = N; i < n; i++) x[i] *= size;
      if (!x || x.slice(0, N).some((v) => !(Math.abs(v) < 1e4))) { this.error = off.size ? 'It would lift off or tip over: what it lies on can only push' : 'It isn’t held firmly enough: it can still move. Give it another support'; return; }
      // The worst of those that pull where they can only push (or the other way) lets go; then once more.
      let worst = 1e-7, who = null;
      act.forEach((r, i) => { if (r.push && x[N + i] > worst) { worst = x[N + i]; who = r; } });
      for (const s of sticks) if (s.rope) { const F = s.k * s.d.reduce((q, d, i) => q + s.v[i] * x[d], 0); if (-F > worst) { worst = -F; who = s; } }
      if (!who) { for (const s of this.sticks) s.F = off.has(s) ? 0 : s.k * s.d.reduce((q, d, i) => q + s.v[i] * x[d], 0); break; }
      off.add(who); x = null;
    }
    if (!x) { this.error = 'It would lift off or tip over: what it lies on can only push'; return; }
    // What each support holds it with.
    for (const s of this.supports) s.fx = s.fy = s.m = 0;
    act.forEach((r, i) => { if (!r.sup) return; const F = -x[N + i]; if (r.k === 'x') r.sup.fx += F; else if (r.k === 'y') r.sup.fy += F; else if (r.k === 'm') r.sup.m += F; else { r.sup.fx += F * r.dir[0]; r.sup.fy += F * r.dir[1]; } });
    for (const r of this.rough || []) if (!off.has(r.row)) { const F = -ROUGH * (x[2 * r.n] * r.u[0] + x[2 * r.n + 1] * r.u[1]); if (Math.abs(F) > 1e-6) { r.sup.fx += F * r.u[0]; r.sup.fy += F * r.u[1]; } }
    for (const b of this.bars) this.inside(b, x, nT);
    this.span = Math.max(...this.bars.map((b) => b.L));
    this.most = {}; for (const { v } of SHOWN) this.most[v] = Math.max(1e-12, ...this.bars.flatMap((b) => b.s.map((p) => Math.abs(p[v]))));
  }
  stamp(K, f, e) {
    const { l, EI, EA, b, dof: d } = e, c = b.ux, s = b.uy, a = EA / l, k1 = (12 * EI) / l ** 3, k2 = (6 * EI) / l ** 2, k3 = (4 * EI) / l, k4 = (2 * EI) / l;
    const k = [[a, 0, 0, -a, 0, 0], [0, k1, k2, 0, -k1, k2], [0, k2, k3, 0, -k2, k4], [-a, 0, 0, a, 0, 0], [0, -k1, -k2, 0, k1, -k2], [0, k2, k4, 0, -k2, k3]];
    const t = [[c, s, 0, 0, 0, 0], [-s, c, 0, 0, 0, 0], [0, 0, 1, 0, 0, 0], [0, 0, 0, c, s, 0], [0, 0, 0, -s, c, 0], [0, 0, 0, 0, 0, 1]];
    const [qa, qb] = e.qy, [ha, hb] = e.qx, eq = [(l / 6) * (2 * ha + hb), (l / 20) * (7 * qa + 3 * qb), ((l * l) / 60) * (3 * qa + 2 * qb), (l / 6) * (ha + 2 * hb), (l / 20) * (3 * qa + 7 * qb), (-(l * l) / 60) * (2 * qa + 3 * qb)];
    e.k = k; e.t = t; e.eq = eq;
    for (let i = 0; i < 6; i++) { for (let m = 0; m < 6; m++) f[d[i]] += t[m][i] * eq[m]; for (let j = 0; j < 6; j++) { let v = 0; for (let m = 0; m < 6; m++) if (t[m][i]) for (let n = 0; n < 6; n++) v += t[m][i] * k[m][n] * t[n][j]; K[d[i]][d[j]] += v; } }
  }
  /** What runs through a bar, from left to right: s = [{ t, N, V, M, w }], and where each is greatest (marks). */
  inside(b, x, nT) {
    void nT;
    b.s = [];
    let last = null;
    for (const e of b.parts) {
      const u = e.t.map((r) => r.reduce((q, v, i) => q + v * x[e.dof[i]], 0)), S = e.k[0].map((_, i) => e.k[i].reduce((q, v, j) => q + v * u[j], 0) - e.eq[i]);
      const l = e.l, [qa, qb] = e.qy, [ha, hb] = e.qx, dq = (qb - qa) / l, dh = (hb - ha) / l;
      const V = (z) => S[1] + qa * z + (dq * z * z) / 2, Mo = (z) => -S[2] + S[1] * z + (qa * z * z) / 2 + (dq * z ** 3) / 6, Nf = (z) => -S[0] - ha * z - (dh * z * z) / 2;
      // Where the shear passes nought, the moment is at its greatest: that spot is always among those looked at.
      const zs = new Set(); const n = Math.max(2, Math.min(40, Math.ceil((40 * l) / b.L) + 1));
      for (let i = 0; i <= n; i++) zs.add((l * i) / n);
      const A = dq / 2, D = qa * qa - 4 * A * S[1];
      for (const z of Math.abs(A) < 1e-12 ? (Math.abs(qa) > 1e-12 ? [-S[1] / qa] : []) : D >= 0 ? [(-qa + Math.sqrt(D)) / (2 * A), (-qa - Math.sqrt(D)) / (2 * A)] : []) if (z > 1e-9 && z < l - 1e-9) zs.add(z);
      // Bent: the cubic through its ends, and what the load along it adds.
      const w = (z) => { const q = z / l, H1 = 1 - 3 * q * q + 2 * q ** 3, H2 = z * (1 - q) ** 2, H3 = 3 * q * q - 2 * q ** 3, H4 = z * (q * q - q); const add = (qa * z * z * (l - z) ** 2) / (24 * e.EI) + (dq * z * z * (l - z) ** 2 * (2 * l + z)) / (120 * e.EI); return u[1] * H1 + u[2] * H2 + u[4] * H3 + u[5] * H4 + add; };
      for (const z of [...zs].sort((p, q) => p - q)) b.s.push({ t: e.p.t + z, N: Nf(z), V: V(z), M: Mo(z), w: w(z), along: u[0] + ((u[3] - u[0]) * z) / l });
      last = e;
    }
    void last;
    const tiny = (v, k) => Math.abs(v) < 1e-7 * Math.max(1e-6, ...b.s.map((p) => Math.abs(p[k])));
    for (const p of b.s) for (const k of ['N', 'V', 'M']) if (tiny(p[k], k) || Math.abs(p[k]) < 1e-9) p[k] = 0;
    b.marks = {}; for (const { v } of SHOWN) b.marks[v] = marksOf(b.s, v);
  }
  bar(id) { return this.bars.find((b) => b.c.id === id && b.s); }

  /* ---------------- on the board ---------------- */
  draw(ed, g) {
    if (this.error || !this.most) return;
    const ctx = g.ctx, kind = ed.app.loadKind, S = SHOWN.find((s) => s.v === kind), high = clamp(this.span / M / 5, 1.2, 4), col = S.color, s = ed.scale;
    for (const b of this.bars) {
      const side = kind === 'M' && ed.app.settings.tension !== false ? -1 : 1, k = (side * high) / this.most[kind], X = (p, h) => toBoardXY(b.a[0] + b.ux * p.t - b.uy * h * M, b.a[1] + b.uy * p.t + b.ux * h * M);
      const line = b.s.map((p) => X(p, p[kind] * k)), base = [X({ t: 0 }, 0), X({ t: b.L }, 0)];
      if (kind === 'w') {                                       // its bent shape, many times larger than it is
        ctx.save(); ctx.setLineDash([0.35, 0.22]); g.lw *= 1.6; g.poly(line, col); g.lw /= 1.6; ctx.restore();
      } else if (kind === 'N') {                                // pulled blue, pressed red, as while it runs; the greatest, in the middle
        const m = b.s.reduce((q, p) => (Math.abs(p.N) > Math.abs(q) ? p.N : q), 0), c = m > 0 ? '#0a84ff' : '#ff3b30', t = Math.abs(m) / this.most.N;
        ctx.beginPath(); ctx.moveTo(...base[0]); ctx.lineTo(...base[1]); ctx.strokeStyle = c; ctx.lineWidth = barWidth * 1.7; ctx.globalAlpha = t < 1e-6 ? 0 : 0.25 + 0.5 * t; ctx.stroke(); ctx.globalAlpha = 1;
        const [x, y] = [(base[0][0] + base[1][0]) / 2, (base[0][1] + base[1][1]) / 2], text = t < 1e-6 ? '0 N' : fmtQ(m, 'N');
        ctx.save(); ctx.font = `700 ${clamp(s * 0.5, 10, 15) / s}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const w = ctx.measureText(text).width;
        ctx.globalAlpha = 0.9; ctx.fillStyle = g.bg; ctx.beginPath(); ctx.roundRect(x - w / 2 - 4 / s, y - 9 / s, w + 8 / s, 18 / s, 5 / s); ctx.fill(); ctx.globalAlpha = 1; ctx.fillStyle = t < 1e-6 ? ed.colors.muted : c; ctx.fillText(text, x, y); ctx.restore();
        continue;
      } else {
        ctx.beginPath(); ctx.moveTo(...base[0]); for (const p of line) ctx.lineTo(...p); ctx.lineTo(...base[1]); ctx.closePath();
        ctx.globalAlpha = 0.2; ctx.fillStyle = col; ctx.fill(); ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.moveTo(...base[0]); for (const p of line) ctx.lineTo(...p); ctx.lineTo(...base[1]); ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.09, 1.6 / s); ctx.stroke();
      }
      ctx.save(); ctx.font = `600 ${clamp(s * 0.5, 10, 15) / s}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const said = [];                                            // (the greatest first; one that would lie on another is left out)
      for (const m of [...b.marks[kind]].sort((p, q) => Math.abs(q[kind]) - Math.abs(p[kind]))) {
        const v = m[kind], h = v * k, [x, y] = X(m, h + Math.sign(h || 1) * (12 / s)), text = fmtBend(v, S.unit);
        const w = ctx.measureText(text).width;
        if (said.some((q) => Math.abs(q.x - x) < (q.w + w) / 2 + 4 / s && Math.abs(q.y - y) < 14 / s)) continue;
        said.push({ x, y, w });
        ctx.globalAlpha = 0.85; ctx.fillStyle = g.bg; ctx.beginPath(); ctx.roundRect(x - w / 2 - 3 / s, y - 8 / s, w + 6 / s, 16 / s, 4 / s); ctx.fill(); ctx.globalAlpha = 1;
        ctx.fillStyle = col; ctx.fillText(text, x, y);
      }
      ctx.restore();
    }
    // What the supports hold with.
    const top = Math.max(1e-9, ...this.supports.map((q) => Math.hypot(q.fx, q.fy)));
    ctx.save(); ctx.font = `600 ${clamp(s * 0.5, 10, 15) / s}px ${FONT}`; ctx.textBaseline = 'middle';
    for (const q of this.supports) {
      if (q.n === undefined) continue;
      const F = Math.hypot(q.fx, q.fy), [x, y] = toBoardXY(this.T[q.n].x, this.T[q.n].y);
      if (F > top * 1e-6) { const l = 1 + (1.6 * F) / top, ux = q.fx / F, uy = -q.fy / F, gap = 1.5; arrow(g, [x - ux * (l + gap), y - uy * (l + gap)], [x - ux * gap, y - uy * gap], '#ff9500', 1.8); ctx.fillStyle = '#ff9500'; ctx.textAlign = 'left'; ctx.fillText(fmtQ(F, 'N'), x - ux * (l + gap) + 0.25, y - uy * (l + gap) + (uy < 0 ? -0.1 : 0.1)); }
      if (Math.abs(q.m) > 1e-9) { ctx.fillStyle = '#ff9500'; ctx.textAlign = 'right'; ctx.fillText(`${q.m > 0 ? '↺' : '↻'} ${fmtQ(Math.abs(q.m), 'N·m')}`, x - 0.9, y); }
    }
    ctx.restore();
  }

  /* ---------------- the window: one bar, its loads, and its diagrams under each other ---------------- */
  sheet(cv, b, o) {
    const ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.__l10n = true;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const { ink, soft, grid, tip } = o, L = 74, R = 24, pw = W - L - R, X = (t) => L + (t / b.L) * pw, list = SHOWN.filter((s) => s.v !== 'N' || b.s.some((p) => Math.abs(p.N) > 1e-6)), top = 92, bh = (H - top - 26) / list.length;
    const txt = (t, x, y, c, al = 'center', w = 500, size = 11) => { ctx.font = `${w} ${size}px ${FONT}`; ctx.fillStyle = c; ctx.textAlign = al; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y); };
    const line = (x1, y1, x2, y2, c, w = 1) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); };
    const arr = (x, y1, y2, c) => { line(x, y1, x, y2, c, 1.8); const d = Math.sign(y2 - y1); ctx.beginPath(); ctx.moveTo(x, y2); ctx.lineTo(x - 4, y2 - 7 * d); ctx.lineTo(x + 4, y2 - 7 * d); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); };
    // The bar, lying flat, with what acts on it across.
    const y0 = 56;
    ctx.beginPath(); ctx.roundRect(X(0), y0 - 4, pw, 8, 4); ctx.fillStyle = soft; ctx.fill();
    const across = this.onBar(b);
    for (const q of b.q) { const m = Math.max(...b.q.flatMap((s) => [Math.abs(s.q0), Math.abs(s.q1)])) || 1, n = Math.max(2, Math.round((X(q.t1) - X(q.t0)) / 18)); for (let i = 0; i <= n; i++) { const v = q.q0 + ((q.q1 - q.q0) * i) / n, h = (20 * Math.abs(v)) / m; if (h > 5) arr(X(q.t0 + ((q.t1 - q.t0) * i) / n), y0 - 6 - h, y0 - 6, '#ff3b30'); } }
    for (const p of across) {
      const x = X(p.t);
      if (Math.abs(p.F) > 1e-9) { const c = p.held ? '#ff9500' : '#ff3b30'; if (p.F < 0) { arr(x, y0 - 34, y0 - 6, c); const s = fmtQ(-p.F, 'N'); ctx.font = `600 11px ${FONT}`; const w = ctx.measureText(s).width / 2; txt(s, clamp(x, w + 2, W - w - 2), y0 - 43, c, 'center', 600); } else { arr(x, y0 + 30, y0 + 6, c); const s = fmtQ(p.F, 'N'); ctx.font = `600 11px ${FONT}`; const side = x + 8 + ctx.measureText(s).width > W ? -6 : 6; txt(s, x + side, y0 + 27, c, side > 0 ? 'left' : 'right', 600); } }
      if (Math.abs(p.m) > 1e-9) txt(`${p.m > 0 ? '↺' : '↻'} ${fmtQ(Math.abs(p.m), 'N·m')}`, clamp(x, L + 20, W - 50), y0 + 16, p.held ? '#ff9500' : '#ff3b30', 'center', 600);
    }
    // Its diagrams.
    list.forEach((S, i) => {
      const a = top + i * bh, mid = a + bh / 2 + 6, side = S.v === 'M' && o.tension ? -1 : 1, m = Math.max(1e-12, ...b.s.map((p) => Math.abs(p[S.v]))), k = (side * (bh / 2 - 20)) / m;
      line(L, a, W - R, a, grid); line(L, mid, W - R, mid, ink, 1);
      txt(S.label, 8, a + 13, S.color, 'left', 600, 12);
      for (const p of b.at) line(X(p.t), a + 4, X(p.t), a + bh - 2, grid);
      ctx.beginPath(); ctx.moveTo(X(0), mid); for (const p of b.s) ctx.lineTo(X(p.t), mid - p[S.v] * k); ctx.lineTo(X(b.L), mid); ctx.closePath(); ctx.globalAlpha = 0.16; ctx.fillStyle = S.color; if (S.v !== 'w') ctx.fill(); ctx.globalAlpha = 1;
      ctx.beginPath(); if (S.v !== 'w') ctx.moveTo(X(0), mid); b.s.forEach((p, j) => (j || S.v !== 'w' ? ctx.lineTo(X(p.t), mid - p[S.v] * k) : ctx.moveTo(X(p.t), mid - p[S.v] * k))); if (S.v !== 'w') ctx.lineTo(X(b.L), mid); ctx.strokeStyle = S.color; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.stroke();
      // Its numbers, the greatest first: beside a jump, on the side where the value holds; one with no room is left out (the pointer tells it).
      const said = [];
      for (const p of [...b.marks[S.v]].sort((u, v) => Math.abs(v[S.v]) - Math.abs(u[S.v]))) {
        const h = p[S.v] * k, n = b.s.indexOf(p), by = (q) => q && Math.abs(q.t - p.t) < 1e-9 && Math.abs(q[S.v] - p[S.v]) > 1e-9, jump = by(b.s[n - 1]) ? 1 : by(b.s[n + 1]) ? -1 : 0, t = fmtBend(p[S.v], S.unit);
        ctx.font = `600 11px ${FONT}`;
        const w = ctx.measureText(t).width, x = clamp(X(p.t) + jump * (w / 2 + 4), L + w / 2 + 2, W - R - w / 2), y = mid - h - Math.sign(h || 1) * 10;
        if (said.some((q) => Math.abs(q.x - x) < (q.w + w) / 2 + 4 && Math.abs(q.y - y) < 13)) continue;
        said.push({ x, y, w }); txt(t, x, y, S.color, 'center', 600);
      }
    });
    for (const p of b.at) txt(fmtQ(p.t, 'm'), X(p.t), H - 12, soft, 'center', 500, 10.5);
    // The values under the pointer.
    if (o.cursor !== null && o.cursor >= L && o.cursor <= W - R) {
      const t = ((o.cursor - L) / pw) * b.L, p = this.valueAt(b, t), lines = [[`x = ${fmtQ(t, 'm')}`, tip.ink], ...list.map((S) => [`${WB.l10n ? WB.l10n.t(S.label) : S.label}: ${fmtBend(p[S.v], S.unit)}`, S.color])];
      line(o.cursor, top, o.cursor, H - 22, ink); ctx.font = `500 11px ${FONT}`;
      const w = Math.max(...lines.map((q) => ctx.measureText(q[0]).width)) + 16, x = o.cursor + w + 12 > W ? o.cursor - w - 8 : o.cursor + 8;
      ctx.fillStyle = tip.bg; ctx.beginPath(); ctx.roundRect(x, top + 6, w, lines.length * 16 + 10, 7); ctx.fill();
      lines.forEach(([s, c], i) => txt(s, x + 8, top + 19 + i * 16, c, 'left', 600));
    }
  }
  valueAt(b, t) { let i = b.s.findIndex((p) => p.t >= t); if (i < 1) i = 1; const p = b.s[i - 1], q = b.s[i], k = clamp((t - p.t) / (q.t - p.t || 1), 0, 1), o = {}; for (const { v } of SHOWN) o[v] = p[v] + (q[v] - p[v]) * k; return o; }
  /** The forces and moments on a bar at its spots, across it (up is more than nothing): where its diagrams jump. */
  onBar(b) {
    const out = [], e = b.parts;
    b.at.forEach((p, i) => {
      const l = i ? b.s.filter((s) => Math.abs(s.t - p.t) < 1e-9)[0] : null, r = b.s.filter((s) => Math.abs(s.t - p.t) < 1e-9).pop();
      const Vl = i ? l.V : 0, Vr = i < e.length ? r.V : 0, Ml = i ? l.M : 0, Mr = i < e.length ? r.M : 0, F = Vr - Vl, m = -(Mr - Ml);
      const held = this.supports.some((s) => s.n === p.tr);
      out.push({ t: p.t, F: Math.abs(F) < 1e-7 ? 0 : F, m: Math.abs(m) < 1e-7 ? 0 : m, held });
    });
    return out;
  }
  csv(b) {
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`, t = (s) => (WB.l10n ? WB.l10n.t(s) : s);
    return [[q('x (m)'), ...SHOWN.map((s) => q(`${t(s.label)} (${s.unit})`))].join(','), ...b.s.map((p) => [+p.t.toFixed(9), ...SHOWN.map((s) => +p[s.v].toPrecision(9))].join(','))].join('\r\n') + '\r\n';
  }
}
const fmtBend = (v, unit) => (unit === 'm' && Math.abs(v) < 0.1 ? fmtQ(v * 1000, 'mm') : fmtQ(v, unit));
/** The spots of a curve worth a number: its ends, its jumps, and where it is greatest. */
function marksOf(s, k) {
  const most = Math.max(...s.map((p) => Math.abs(p[k])));
  if (!(most > 1e-12)) return [];
  // One entry for a spot, unless the curve jumps there.
  const q = s.filter((p, i) => !i || p.t !== s[i - 1].t || Math.abs(p[k] - s[i - 1][k]) > most * 1e-6), e = most * 1e-9, long = s[s.length - 1].t || 1, out = [];
  let last = -1;
  const put = (i) => {
    const p = q[i], o = last >= 0 ? q[last] : null;
    if (Math.abs(p[k]) < most * 0.004) return;
    // (the far end of a level stretch, or a hair further on: said already)
    if (o && Math.abs(o[k] - p[k]) < most * 0.02 && (p.t - o.t < long * 0.03 || q.slice(last, i + 1).every((r) => Math.abs(r[k] - p[k]) < most * 1e-4))) return;
    out.push(p); last = i;
  };
  for (let i = 0; i < q.length; i++) {
    const a = q[i - 1], p = q[i], b = q[i + 1];
    if (!a || !b || a.t === p.t || b.t === p.t) { put(i); continue; }
    const x = p[k] - a[k], r = b[k] - p[k];
    if ((x > e && r < -e) || (x < -e && r > e) || (Math.abs(x) <= e) !== (Math.abs(r) <= e)) put(i);
  }
  // (too many, on a long curve of many pieces: the greatest)
  return out.length > 14 ? out.sort((p, q) => Math.abs(q[k]) - Math.abs(p[k])).slice(0, 14) : out;
}
