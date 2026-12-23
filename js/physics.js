'use strict';
// The mechanics: rigid bodies in a plane, joined by exact joints, with springs, dampers, ropes, motors,
// gears, contacts and friction. Nothing here knows about the page: js/build.js makes a World from a scene.
//
// Units are SI (metres, kilograms, seconds, radians), y points up, angles grow anticlockwise.
//
// A step has two halves:
//   1. The smooth part: fourth-order Runge–Kutta. In each of its four stages the joints' forces are found by
//      solving for the accelerations that keep every joint together (J M⁻¹ Jᵀ λ = …), so a pendulum or a linkage
//      is exact, not springy. Afterwards what little drift is left is taken out of the positions and speeds.
//   2. The one-sided part: contacts, friction, taut ropes, end stops and motors that can stall. Each is an
//      impulse within limits, found by going round them again and again (projected Gauss–Seidel). They act
//      through the joints: an impulse on a linkage moves the whole linkage, as it would.
// What the one-sided forces were in the last step is applied through the smooth half of the next one, so a
// block at rest on a slope is at rest, and doesn't creep.

const PH = {
  SLOP: 1e-4,            // m: contacts may overlap this much (so they don't flicker)
  MARGIN: 4e-3,          // m: contacts are looked for from this far apart
  BOUNCE: 0.05,          // m/s: slower impacts don't bounce
  ITER: 40,
  MAX_SUB: 60,
};

class Body {
  constructor(o) {
    Object.assign(this, { x: 0, y: 0, a: 0, vx: 0, vy: 0, w: 0, m: 1, I: 1, fixed: false, shapes: [], mu: 0.5, e: 0.2, collide: false, id: '' }, o);
    this.im = this.fixed ? 0 : 1 / this.m; this.iI = this.fixed ? 0 : 1 / this.I;
    this.r = 0;
    for (const s of this.shapes) for (const [x, y] of s.p) this.r = Math.max(this.r, Math.hypot(x, y) + s.r);
    this.i = -1;
  }
}
/** A point fixed in a body (local coordinates), or in the board (body null: x, y are where it is). */
const bodyPoint = (b, x, y) => {
  if (!b) return { b: null, x, y };
  const c = Math.cos(b.a), s = Math.sin(b.a), dx = x - b.x, dy = y - b.y;
  return { b, x: c * dx + s * dy, y: -s * dx + c * dy };
};
const pointAt = (p) => {
  const b = p.b;
  if (!b) return [p.x, p.y];
  const c = Math.cos(b.a), s = Math.sin(b.a);
  return [b.x + c * p.x - s * p.y, b.y + s * p.x + c * p.y];
};
const pointVel = (p) => {
  const b = p.b;
  if (!b) return [0, 0];
  const c = Math.cos(b.a), s = Math.sin(b.a), rx = c * p.x - s * p.y, ry = s * p.x + c * p.y;
  return [b.vx - b.w * ry, b.vy + b.w * rx];
};

class World {
  constructor(o = {}) {
    this.gx = o.gx ?? 0; this.gy = o.gy ?? -9.81; this.air = o.air || 0;
    this.dt = o.dt || 1e-3;
    this.t = 0;
    this.bodies = [];
    this.joints = [];         // exact: { kind: 'pin' | 'angle' | 'line' | 'dist' | 'gear', … }
    this.forces = [];         // springs and the like: { add(world, t) }
    this.limits = [];         // one-sided: { kind: 'rope' | 'stop' | 'motor', … }
    this.pairs = [];          // bodies that may touch
    this.contacts = [];
    this.error = null;
    this.hand = null;         // the pointer pulling a body: { p, x, y }
  }
  body(o) { const b = new Body(o); this.bodies.push(b); return b; }

  /** After everything was added: numbers what moves, and makes room. */
  ready() {
    this.dyn = this.bodies.filter((b) => !b.fixed);
    this.dyn.forEach((b, i) => { b.i = i; });
    const n = this.n = this.dyn.length * 3;
    let m = 0;
    for (const j of this.joints) { j.row = m; m += j.kind === 'pin' ? 2 : 1; }
    this.m = m;
    this.q = new Float64Array(n); this.v = new Float64Array(n); this.f = new Float64Array(n);
    this.im = new Float64Array(n);
    this.dyn.forEach((b, i) => { this.im[3 * i] = this.im[3 * i + 1] = b.im; this.im[3 * i + 2] = b.iI; });
    // Each row of J touches two bodies at most: (A: x, y, turn) and (B: x, y, turn).
    this.ra = new Int32Array(m).fill(-1); this.rb = new Int32Array(m).fill(-1);
    this.J = new Float64Array(6 * m); this.C = new Float64Array(m); this.gam = new Float64Array(m);
    this.vt = new Float64Array(m); this.at = new Float64Array(m);
    this.lam = new Float64Array(m); this.rhs = new Float64Array(m);
    this.L = new Float64Array(m * m); this.D = new Float64Array(m); this.first = new Int32Array(m);
    this.fc = new Float64Array(n);
    this.k = [0, 1, 2, 3].map(() => new Float64Array(2 * n));
    this.q0 = new Float64Array(n); this.v0 = new Float64Array(n); this.acc = new Float64Array(n);
    // Which rows share a body: only those meet in J M⁻¹ Jᵀ.
    const [A, Bb] = [[], []];
    for (const j of this.joints) { const a = j.ba !== undefined ? j.ba : j.a.b, b = j.bb !== undefined ? j.bb : j.b.b, i = (q) => (q && !q.fixed ? q.i : -1); for (let k = 0; k < (j.kind === 'pin' ? 2 : 1); k++) { A.push(i(a)); Bb.push(i(b)); } }
    this.near2 = A.map((a, i) => { const l = []; for (let j = 0; j <= i; j++) if (j === i || (a >= 0 && (a === A[j] || a === Bb[j])) || (Bb[i] >= 0 && (Bb[i] === A[j] || Bb[i] === Bb[j]))) l.push(j); return Int32Array.from(l); });
    this.near2.forEach((l, i) => { this.first[i] = l[0]; });
    for (const j of this.joints) if (j.kind === 'gear' && j.C0 === undefined) { j.phi = undefined; j.C0 = 0; j.C0 = this.gearC(j); }
    this.stiff();
    this.pull();
    this.eval(this.t); this.factor();
    let rank = 0;
    for (let i = 0; i < m; i++) if (this.D[i] > 0) rank++;
    this.dof = n - rank;
    // What the drives move is moving from the start (else the first step would be a blow).
    if (m) { this.Jv(this.v, this.rhs); for (let r = 0; r < m; r++) this.rhs[r] -= this.vt[r]; this.solve(this.rhs); this.addJt(this.v, this.rhs, -1); this.push(); }
    this.gather();
    this.contacts = this.findContacts();
    return this;
  }
  pull() { for (const b of this.dyn) { const k = 3 * b.i; this.q[k] = b.x; this.q[k + 1] = b.y; this.q[k + 2] = b.a; this.v[k] = b.vx; this.v[k + 1] = b.vy; this.v[k + 2] = b.w; } }
  push() { for (const b of this.dyn) { const k = 3 * b.i; b.x = this.q[k]; b.y = this.q[k + 1]; b.a = this.q[k + 2]; b.vx = this.v[k]; b.vy = this.v[k + 1]; b.w = this.v[k + 2]; } }

  /** Pose and speed of the bodies of the same names in another world (the scene's values changed while it ran). */
  copyState(w) {
    const by = new Map(w.bodies.map((b) => [b.id, b]));
    for (const b of this.dyn) { const o = by.get(b.id); if (o) { b.x = o.x; b.y = o.y; b.a = o.a; b.vx = o.vx; b.vy = o.vy; b.w = o.w; } }
    this.t = w.t;
    const was = new Map([...w.joints, ...w.limits].filter((j) => j.id).map((j) => [j.id, j]));
    for (const a of [...this.joints, ...this.limits]) { const b = a.id && was.get(a.id); if (b?.kind === 'gear' && a.kind === 'gear') a.phi = b.phi; if (b && a.carry) a.carry(b, w.t); }
    if (w.grains) { this.grains = w.grains.move(this, this.grains); this.owed = w.owed; }
    this.pull(); this.contacts = this.findContacts();
    return this;
  }

  /* ---------------- springs too stiff for the step: it is cut into smaller ones ---------------- */
  stiff() {
    let w2 = 0, c1 = this.air;
    const give = (p) => (p.b && !p.b.fixed ? p.b.im + (p.x * p.x + p.y * p.y) * p.b.iI : 0);
    const per = new Map();              // (several springs on one body add up)
    const add = (b, k, c) => { const q = per.get(b) || [0, 0]; q[0] += k; q[1] += c; per.set(b, q); };
    for (const f of this.forces) {
      if (f.a && f.b2) { const g = give(f.a) + give(f.b2); for (const p of [f.a, f.b2]) if (p.b && !p.b.fixed) add(p.b, (f.k || 0) * g, (f.c || 0) * g); }
      else if (f.ta !== undefined) { const g = (f.ta?.iI || 0) + (f.tb?.iI || 0); for (const b of [f.ta, f.tb]) if (b && !b.fixed) add(b, (f.k || 0) * g, (f.c || 0) * g); }
    }
    for (const [k, c] of per.values()) { w2 = Math.max(w2, k); c1 = Math.max(c1, c); }
    const h = Math.min(this.dt, w2 ? 0.35 / Math.sqrt(w2) : Infinity, c1 ? 0.8 / c1 : Infinity);
    this.sub = Math.max(1, Math.ceil(this.dt / h - 1e-9));
    this.tooStiff = this.sub > PH.MAX_SUB;
    if (this.tooStiff) this.sub = PH.MAX_SUB;
  }

  /* ---------------- the exact joints: C(q, t) = 0, its slope J, and what the turning adds (gam) ---------------- */
  gearC(j) {
    const [ax, ay] = pointAt(j.a), [bx, by] = pointAt(j.b);
    let phi = Math.atan2(by - ay, bx - ax);
    if (j.phi !== undefined) phi += 2 * Math.PI * Math.round((j.phi - phi) / (2 * Math.PI));
    j.phi = phi;
    return j.r1 * ((j.ba ? j.ba.a : 0) - phi) + j.s * j.r2 * ((j.bb ? j.bb.a : 0) - phi) - j.C0;
  }
  /** Fills J, C, gam, vt, at for where the bodies are now. */
  eval(t) {
    const { J, C, gam, vt, at, ra, rb } = this;
    const set = (r, A, B, a0, a1, a2, b0, b1, b2) => {
      const k = 6 * r;
      ra[r] = A && !A.fixed ? A.i : -1; rb[r] = B && !B.fixed ? B.i : -1;
      if (ra[r] >= 0) { J[k] = a0; J[k + 1] = a1; J[k + 2] = a2; } else J[k] = J[k + 1] = J[k + 2] = 0;
      if (rb[r] >= 0) { J[k + 3] = b0; J[k + 4] = b1; J[k + 5] = b2; } else J[k + 3] = J[k + 4] = J[k + 5] = 0;
    };
    const arm = (p) => { const b = p.b; if (!b) return [0, 0, p.x, p.y, 0, 0, 0]; const c = Math.cos(b.a), s = Math.sin(b.a), rx = c * p.x - s * p.y, ry = s * p.x + c * p.y; return [rx, ry, b.x + rx, b.y + ry, b.vx - b.w * ry, b.vy + b.w * rx, b.w]; };
    for (const j of this.joints) {
      const r = j.row;
      vt[r] = at[r] = 0;
      if (j.kind === 'pin') {
        const [ax, ay, px, py, , , wa] = arm(j.a), [bx, by, qx, qy, , , wb] = arm(j.b);
        set(r, j.a.b, j.b.b, 1, 0, -ay, -1, 0, by);
        set(r + 1, j.a.b, j.b.b, 0, 1, ax, 0, -1, -bx);
        C[r] = px - qx; C[r + 1] = py - qy;
        gam[r] = -wa * wa * ax + wb * wb * bx; gam[r + 1] = -wa * wa * ay + wb * wb * by;
        vt[r + 1] = at[r + 1] = 0;
      } else if (j.kind === 'angle') {
        set(r, j.ba, j.bb, 0, 0, 1, 0, 0, -1);
        const d = j.drive ? j.drive(t) : null;                 // [angle, speed, acceleration]
        C[r] = (j.ba ? j.ba.a : 0) - (j.bb ? j.bb.a : 0) - j.off - (d ? d[0] : 0);
        gam[r] = 0; if (d) { vt[r] = d[1]; at[r] = d[2]; }
      } else if (j.kind === 'line') {
        // a's point on the line through b's point, along (j.ux, j.uy) in b's body
        const [ax, ay, px, py, pvx, pvy, wa] = arm(j.a), [bx, by, qx, qy, qvx, qvy, wb] = arm(j.b), B = j.b.b;
        const cb = B ? Math.cos(B.a) : 1, sb = B ? Math.sin(B.a) : 0;
        const nx = -(sb * j.ux + cb * j.uy), ny = cb * j.ux - sb * j.uy, dx = px - qx, dy = py - qy;
        set(r, j.a.b, B, nx, ny, ax * ny - ay * nx, -nx, -ny, -((bx + dx) * ny - (by + dy) * nx));
        C[r] = nx * dx + ny * dy;
        const ndx = -wb * ny, ndy = wb * nx, vx = pvx - qvx, vy = pvy - qvy;
        gam[r] = nx * (-wa * wa * ax + wb * wb * bx) + ny * (-wa * wa * ay + wb * wb * by) + 2 * (ndx * vx + ndy * vy) - wb * wb * (nx * dx + ny * dy);
      } else if (j.kind === 'dist') {
        const [ax, ay, px, py, pvx, pvy, wa] = arm(j.a), [bx, by, qx, qy, qvx, qvy, wb] = arm(j.b);
        const dx = px - qx, dy = py - qy, L = Math.hypot(dx, dy) || 1e-9, ux = dx / L, uy = dy / L, vx = pvx - qvx, vy = pvy - qvy, vn = ux * vx + uy * vy;
        set(r, j.a.b, j.b.b, ux, uy, ax * uy - ay * ux, -ux, -uy, -(bx * uy - by * ux));
        const d = j.drive(t);
        C[r] = L - d[0]; vt[r] = d[1]; at[r] = d[2];
        gam[r] = ux * (-wa * wa * ax + wb * wb * bx) + uy * (-wa * wa * ay + wb * wb * by) + (vx * vx + vy * vy - vn * vn) / L;
      } else {                                                 // gear (or belt): how far each has turned, seen from the line between them
        const [ax, ay, px, py, pvx, pvy, wa] = arm(j.a), [bx, by, qx, qy, qvx, qvy, wb] = arm(j.b);
        C[r] = this.gearC(j);
        const dx = qx - px, dy = qy - py, D2 = dx * dx + dy * dy || 1e-12, k = j.r1 + j.s * j.r2, vx = qvx - pvx, vy = qvy - pvy;
        const gx = -dy / D2, gy = dx / D2, dphi = gx * vx + gy * vy;      // (the slope of the line's angle)
        // The line's ends sit on bodies that need not be the gears themselves (a carrier): only pins are used, so
        // each end is a point of its gear, at its centre, and this row still touches just the two gears.
        set(r, j.ba, j.bb, k * gx, k * gy, j.r1 + k * (ax * gy - ay * gx), -k * gx, -k * gy, j.s * j.r2 - k * (bx * gy - by * gx));
        const cx = -wb * wb * bx + wa * wa * ax, cy = -wb * wb * by + wa * wa * ay;
        gam[r] = -k * (gx * cx + gy * cy - 2 * (dx * vx + dy * vy) / D2 * dphi);
      }
    }
  }
  /** J M⁻¹ Jᵀ = L D Lᵀ. A row that says nothing new (a joint too many) gets D = 0 and carries no force. */
  factor() {
    const { m, J, ra, rb, im, L, D, first } = this;
    for (let i = 0; i < m; i++) {
      const Li = i * m, ai = ra[i], bi = rb[i], ki = 6 * i;
      const f = first[i];
      let diag = 0;
      for (let j = f; j <= i; j++) L[Li + j] = 0;
      for (const j of this.near2[i]) {
        const aj = ra[j], bj = rb[j], kj = 6 * j;
        let s = 0;
        if (ai >= 0) {
          if (ai === aj) s += (J[ki] * J[kj] + J[ki + 1] * J[kj + 1]) * im[3 * ai] + J[ki + 2] * J[kj + 2] * im[3 * ai + 2];
          if (ai === bj) s += (J[ki] * J[kj + 3] + J[ki + 1] * J[kj + 4]) * im[3 * ai] + J[ki + 2] * J[kj + 5] * im[3 * ai + 2];
        }
        if (bi >= 0) {
          if (bi === aj) s += (J[ki + 3] * J[kj] + J[ki + 4] * J[kj + 1]) * im[3 * bi] + J[ki + 5] * J[kj + 2] * im[3 * bi + 2];
          if (bi === bj) s += (J[ki + 3] * J[kj + 3] + J[ki + 4] * J[kj + 4]) * im[3 * bi] + J[ki + 5] * J[kj + 5] * im[3 * bi + 2];
        }
        L[Li + j] = s;
        if (j === i) diag = s;
      }
      let d = diag;
      for (let j = f; j < i; j++) {
        const Lj = j * m;
        let s = L[Li + j];
        for (let k = Math.max(f, first[j]); k < j; k++) s -= L[Li + k] * L[Lj + k];        // (row i holds L·D until its end)
        L[Li + j] = s;
      }
      for (let j = f; j < i; j++) { const y = L[Li + j]; if (D[j] > 0) { const l = y / D[j]; L[Li + j] = l; d -= y * l; } else L[Li + j] = 0; }
      D[i] = d > 1e-9 * diag && d > 1e-14 ? d : 0;
    }
  }
  /** Solves J M⁻¹ Jᵀ x = x, in place. */
  solve(x) {
    const { m, L, D, first } = this;
    for (let i = 0; i < m; i++) { let s = x[i]; const Li = i * m; for (let k = first[i]; k < i; k++) s -= L[Li + k] * x[k]; x[i] = D[i] > 0 ? s : 0; }
    for (let i = 0; i < m; i++) x[i] = D[i] > 0 ? x[i] / D[i] : 0;
    for (let i = m - 1; i >= 0; i--) { const Li = i * m, xi = x[i]; if (xi) for (let k = first[i]; k < i; k++) x[k] -= L[Li + k] * xi; }
    return x;
  }
  /** out[r] = J v */
  Jv(v, out) {
    const { m, J, ra, rb } = this;
    for (let r = 0; r < m; r++) {
      const k = 6 * r, a = 3 * ra[r], b = 3 * rb[r];
      out[r] = (a >= 0 ? J[k] * v[a] + J[k + 1] * v[a + 1] + J[k + 2] * v[a + 2] : 0) + (b >= 0 ? J[k + 3] * v[b] + J[k + 4] * v[b + 1] + J[k + 5] * v[b + 2] : 0);
    }
    return out;
  }
  /** v += scale · M⁻¹ Jᵀ λ */
  addJt(v, lam, scale) {
    const { m, J, ra, rb, im } = this;
    for (let r = 0; r < m; r++) {
      const l = lam[r] * scale, k = 6 * r, a = 3 * ra[r], b = 3 * rb[r];
      if (!l) continue;
      if (a >= 0) { v[a] += im[a] * J[k] * l; v[a + 1] += im[a] * J[k + 1] * l; v[a + 2] += im[a + 2] * J[k + 2] * l; }
      if (b >= 0) { v[b] += im[b] * J[k + 3] * l; v[b + 1] += im[b] * J[k + 4] * l; v[b + 2] += im[b + 2] * J[k + 5] * l; }
    }
  }

  /* ---------------- forces ---------------- */
  force(p, fx, fy) {
    const b = p.b;
    if (!b || b.fixed) return;
    const c = Math.cos(b.a), s = Math.sin(b.a), rx = c * p.x - s * p.y, ry = s * p.x + c * p.y, k = 3 * b.i;
    this.f[k] += fx; this.f[k + 1] += fy; this.f[k + 2] += rx * fy - ry * fx;
  }
  torque(b, T) { if (b && !b.fixed) this.f[3 * b.i + 2] += T; }
  /** The accelerations now (into acc), and the joints' forces (lam). */
  accel(t) {
    const { f, n, im, fc, air } = this;
    for (const b of this.dyn) { const k = 3 * b.i; f[k] = b.m * (this.gx - air * b.vx) + fc[k]; f[k + 1] = b.m * (this.gy - air * b.vy) + fc[k + 1]; f[k + 2] = -air * b.I * b.w + fc[k + 2]; }
    for (const e of this.forces) e.add(this, t);
    if (this.grains) { const F = this.grains.F; for (let i = 0; i < n; i++) f[i] += F[i]; }
    if (this.hand) this.pullHand();
    const a = this.acc;
    for (let i = 0; i < n; i++) a[i] = f[i] * im[i];
    if (!this.m) return;
    this.eval(t); this.factor();
    const { rhs, lam, gam, at, m } = this;
    this.Jv(a, rhs);
    for (let r = 0; r < m; r++) rhs[r] = at[r] - gam[r] - rhs[r];
    lam.set(rhs); this.solve(lam);
    this.addJt(a, lam, 1);
  }
  /** Takes hold of a body at a spot (a point of it), to pull it to x, y (this.hand's, changed as the pointer goes). */
  grab(p, x, y) {
    if (this.m) { this.pull(); this.eval(this.t); this.factor(); }
    // How heavy it is there: with everything joined to it. (Nothing gives: it can't be pulled.)
    let g = 0;
    for (const [fx, fy] of [[1, 0], [0, 1]]) { const e = []; this.entry(p, fx, fy, e); g = Math.max(g, this.row(e).A); }
    this.hand = g > 1e-9 ? { p, x, y, m: 1 / g } : null;
  }
  /* The hand: a spring from the pointer to where the body was taken hold of, as strong as its weight needs. */
  pullHand() {
    const h = this.hand, [x, y] = pointAt(h.p), [vx, vy] = pointVel(h.p), m = h.m, w = 14;
    let fx = m * (w * w * (h.x - x) - 2 * w * vx), fy = m * (w * w * (h.y - y) - 2 * w * vy);
    const F = Math.hypot(fx, fy), top = m * 400;
    if (F > top) { fx *= top / F; fy *= top / F; }
    h.fx = fx; h.fy = fy;
    this.force(h.p, fx, fy);
  }

  /* ---------------- one step ---------------- */
  /** Advances by dt. False if it could not (this.error says why). */
  step() {
    if (this.error) return false;
    const h = this.dt / this.sub;
    for (let i = 0; i < this.sub; i++) if (!this.small(h)) return false;
    // Water, sand and the like (js/grains.js) go in longer steps of their own.
    if (this.grains) { this.owed = (this.owed || 0) + this.dt; if (this.owed > 0.005 - 1e-9) { const n = Math.ceil(this.owed / 0.006 - 1e-9); for (let i = 0; i < n; i++) this.grains.step(this.owed / n); this.owed = 0; } }
    return true;
  }
  small(h) {
    const { n, q, v, q0, v0, k, acc, m } = this;
    this.pull();
    q0.set(q); v0.set(v);
    // What the contacts, ropes and stalled motors pushed with last time goes on through this step.
    this.fc.fill(0);
    for (const c of this.contacts) if (c.keep) for (const r of c.rows) if (r.lam) for (let i = 0; i < r.e.length; i += 4) { const b = 3 * r.e[i]; this.fc[b] += r.e[i + 1] * r.lam / h; this.fc[b + 1] += r.e[i + 2] * r.lam / h; this.fc[b + 2] += r.e[i + 3] * r.lam / h; }
    const t = this.t;
    const at = [0, h / 2, h / 2, h];
    for (let s = 0; s < 4; s++) {
      if (s) { const p = k[s - 1], g = at[s]; for (let i = 0; i < n; i++) { q[i] = q0[i] + g * p[i]; v[i] = v0[i] + g * p[n + i]; } this.push(); }
      this.accel(t + at[s]);
      const p = k[s];
      for (let i = 0; i < n; i++) { p[i] = v[i]; p[n + i] = acc[i]; }
    }
    const [k1, k2, k3, k4] = k;
    for (let i = 0; i < n; i++) {
      q[i] = q0[i] + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
      v[i] = v0[i] + (h / 6) * (k1[n + i] + 2 * k2[n + i] + 2 * k3[n + i] + k4[n + i]);
    }
    this.t = t + h;
    this.push();
    if (m && !this.settle(3)) return false;
    this.oneSided(h);
    for (let i = 0; i < n; i++) if (!(Math.abs(q[i]) < 1e6) || !(Math.abs(v[i]) < 1e7)) { this.error = 'The simulation ran away: try a smaller time step, softer springs or heavier parts'; q.set(q0); v.fill(0); this.push(); return false; }
    return true;
  }
  /** Takes the drift out of the joints: positions first, then speeds. */
  settle(rounds) {
    const { C, rhs, m, q, v, vt } = this;
    let worst = 0, fresh = true;
    for (let i = 0; i <= rounds; i++) {
      this.eval(this.t);
      worst = 0;
      for (let r = 0; r < m; r++) worst = Math.max(worst, Math.abs(C[r]));
      if (worst < 1e-11 || i === rounds) break;
      if (worst > 1e-6) { this.factor(); fresh = false; }        // (else the last one is as good)
      rhs.set(C); this.solve(rhs); this.addJt(q, rhs, -1);
      this.push();
    }
    if (!(worst < 2e-3)) { this.error = 'The mechanism is locked: something drives it where its joints can’t follow'; return false; }
    if (!fresh) this.factor();
    this.Jv(v, rhs);
    for (let r = 0; r < m; r++) rhs[r] -= vt[r];
    this.solve(rhs); this.addJt(v, rhs, -1);
    if (fresh) { this.Jv(v, rhs); for (let r = 0; r < m; r++) rhs[r] -= vt[r]; this.solve(rhs); this.addJt(v, rhs, -1); }      // (once more: it was worked out a hair away from here)
    this.push();
    return true;
  }

  /* ---------------- contacts, ropes, stops, motors ---------------- */
  /** A row of the one-sided part: e = [body, jx, jy, jw, …], and how the whole mechanism answers to it (w). */
  row(e, more) {
    const r = { e, lam: 0, hit: 0, lo: 0, hi: Infinity, want: 0, ...more }, { n, im, m } = this;
    const w = r.w = new Float64Array(n);
    for (let i = 0; i < e.length; i += 4) { const b = 3 * e[i]; w[b] += im[b] * e[i + 1]; w[b + 1] += im[b] * e[i + 2]; w[b + 2] += im[b + 2] * e[i + 3]; }
    if (m) { const x = new Float64Array(m); this.Jv(w, x); this.solve(x); this.addJt(w, x, -1); }
    const on = [];
    for (let b = 0; b < n; b += 3) if (w[b] || w[b + 1] || w[b + 2]) on.push(b);
    r.on = on;
    r.A = this.dot(r, w);
    return r;
  }
  dot(r, v) { const e = r.e; let s = 0; for (let i = 0; i < e.length; i += 4) { const b = 3 * e[i]; s += e[i + 1] * v[b] + e[i + 2] * v[b + 1] + e[i + 3] * v[b + 2]; } return s; }
  kick(r, v, l) { const w = r.w, on = r.on; for (let i = 0; i < on.length; i++) { const b = on[i]; v[b] += w[b] * l; v[b + 1] += w[b + 1] * l; v[b + 2] += w[b + 2] * l; } }
  entry(p, fx, fy, out) { const b = p.b; if (!b || b.fixed) return; const c = Math.cos(b.a), s = Math.sin(b.a), rx = c * p.x - s * p.y, ry = s * p.x + c * p.y; out.push(b.i, fx, fy, rx * fy - ry * fx); }

  /** Everything one-sided that is near enough to matter, as { key, gap, rows: [normal, friction?], … }. */
  gather() {
    const out = [];
    for (const l of this.limits) {
      if (l.kind === 'rope') {
        // The way round its points: never longer than the rope.
        const P = l.points.map(pointAt);
        let L = 0;
        const g = P.map(() => [0, 0]);
        for (let i = 1; i < P.length; i++) { const dx = P[i][0] - P[i - 1][0], dy = P[i][1] - P[i - 1][1], d = Math.hypot(dx, dy) || 1e-9; L += d; g[i][0] += dx / d; g[i][1] += dy / d; g[i - 1][0] -= dx / d; g[i - 1][1] -= dy / d; }
        l.now = L; l.gap = l.L - L;
        const e = [];
        l.points.forEach((p, i) => this.entry(p, -g[i][0], -g[i][1], e));
        if (e.length) out.push({ key: l, gap: l.gap, e, src: l, bounce: 0 });
      } else if (l.kind === 'stop') {
        // A point sliding on a line: not beyond its ends. (s: along the line, from the line's point)
        const [px, py] = pointAt(l.p), [qx, qy] = pointAt(l.q), B = l.q.b, c = B ? Math.cos(B.a) : 1, s = B ? Math.sin(B.a) : 0, ux = c * l.ux - s * l.uy, uy = s * l.ux + c * l.uy;
        const at = (px - qx) * ux + (py - qy) * uy;
        for (const [side, gap, d] of [['lo', at - l.lo, 1], ['hi', l.hi - at, -1]]) {
          const e = [];
          this.entry(l.p, ux * d, uy * d, e);
          if (B && !B.fixed) { const rx = px - B.x, ry = py - B.y; e.push(B.i, -ux * d, -uy * d, -(rx * uy - ry * ux) * d); }
          if (e.length) out.push({ key: l[side + 'Key'] ||= {}, gap, e, src: l, bounce: l.e || 0 });
        }
      } else {                                                  // a motor (or a brake) with a largest torque
        const e = [];
        if (l.ba && !l.ba.fixed) e.push(l.ba.i, 0, 0, 1);
        if (l.bb && !l.bb.fixed) e.push(l.bb.i, 0, 0, -1);
        if (e.length) out.push({ key: l, motor: true, e, src: l });
      }
    }
    this.near = out;
    return out;
  }
  oneSided(h) {
    const { v, q, m } = this;
    const near = this.gather(), hits = this.findPairs();
    const old = new Map(this.contacts.map((c) => [c.key, c]));
    const list = [];
    for (const c of near) {
      const was = old.get(c.key);
      if (!c.motor && c.gap > PH.MARGIN + 0.5 * h * h * 100 && c.gap > -h * this.speedOf(c.e, v) * 2 && !was?.rows[0].lam) continue;
      const r = this.row(c.e);
      if (r.A < 1e-12) continue;
      if (was?.keep) r.lam = was.rows[0].lam;
      if (c.motor) { r.lo = -c.src.max * h; r.hi = c.src.max * h; r.want = c.src.speed(this.t); r.motor = true; if (was && !was.keep) r.lam = 0; }
      c.rows = [r];
      list.push(c);
    }
    for (const c of hits) {
      const was = old.get(c.key), n = this.row(c.en), f = c.mu > 0 ? this.row(c.et, { lo: 0, hi: 0 }) : null;
      if (n.A < 1e-12) continue;
      if (was?.keep) { n.lam = was.rows[0].lam; if (f && was.rows[1]) f.lam = was.rows[1].lam; }
      c.rows = f && f.A > 1e-12 ? [n, f] : [n];
      list.push(c);
    }
    // A contact that is no more takes back what it was thought to push with.
    const still = new Set(list.map((c) => c.key));
    for (const c of this.contacts) if (c.keep && !still.has(c.key)) for (const r of c.rows) if (r.lam) this.kick(m ? this.row(r.e) : r, v, -r.lam);
    this.contacts = list;
    if (!list.length) { this.push(); return; }
    for (const c of list) {
      const r = c.rows[0];
      if (c.motor) { c.keep = true; continue; }
      r.want = c.gap > 0 ? -c.gap / h : 0;                       // (as fast as brings them together in this step, no faster)
      c.keep = this.dot(r, v) > -0.02 - h * 40;                  // (an impact is no steady push)
    }
    /* Impacts that bounce, one after the other, the hardest first: so a blow runs through a row of balls. */
    if (list.some((c) => c.bounce > 0)) for (let k = 0; k < 20 * list.length; k++) {
      let c = null, worst = -PH.BOUNCE;
      for (const o of list) if (o.bounce > 0) { const vn = this.dot(o.rows[0], v); if (vn < worst && o.gap + vn * h <= PH.SLOP) { worst = vn; c = o; } }
      if (!c) break;
      const r = c.rows[0], l = (-(1 + c.bounce) * worst) / r.A;
      r.hit += l; this.kick(r, v, l);
    }
    const iter = list.length < 3 ? 12 : PH.ITER;
    for (let k = 0; k < iter; k++) {
      let most = 0;
      for (const c of list) {
        const [r, f] = c.rows;
        let d = (r.want - this.dot(r, v)) / r.A, l = clamp(r.lam + d, r.lo, r.hi);
        d = l - r.lam; r.lam = l;
        if (d) { this.kick(r, v, d); most = Math.max(most, Math.abs(d) * r.A); }
        if (f) {
          const top = c.mu * (r.lam + r.hit);
          l = clamp(f.lam - this.dot(f, v) / f.A, -top, top); d = l - f.lam; f.lam = l;
          if (d) { this.kick(f, v, d); most = Math.max(most, Math.abs(d) * f.A); }
        }
      }
      if (most < 1e-6) break;
    }
    // Overlaps are pushed apart without giving any speed.
    if (list.some((c) => c.gap < -PH.SLOP)) {
      const x = new Map();
      for (let k = 0; k < 8; k++) for (const c of list) {
        if (c.motor) continue;
        const r = c.rows[0], was = x.get(c) || 0, moved = c.dq || 0;
        const need = Math.max(0, was + Math.min(0.02, (-(c.gap + PH.SLOP) * 0.3 - moved)) / r.A);
        if (need !== was) { const d = need - was; x.set(c, need); for (const b of r.on) { q[b] += r.w[b] * d; q[b + 1] += r.w[b + 1] * d; q[b + 2] += r.w[b + 2] * d; } for (const o of list) if (!o.motor) o.dq = (o.dq || 0) + this.dot(o.rows[0], r.w) * d; }
      }
      for (const c of list) c.dq = 0;
    }
    this.push();
    for (const c of list) for (const r of c.rows) r.F = (r.lam + r.hit) / h;
  }
  speedOf(e, v) { let s = 0; for (let i = 0; i < e.length; i += 4) { const b = 3 * e[i]; s += e[i + 1] * v[b] + e[i + 2] * v[b + 1] + e[i + 3] * v[b + 2]; } return s; }
  findContacts() { return []; }

  /** Bodies touching (or about to): one or two points for each pair. */
  pieces(b) {
    if (b.stamp === this.stamp) return b.placed;
    b.stamp = this.stamp;
    return (b.placed = b.shapes.map((s) => { const p = placed(s, b), g = s.r + PH.MARGIN; p.x0 = p.y0 = Infinity; p.x1 = p.y1 = -Infinity; for (const [x, y] of p.p) { p.x0 = Math.min(p.x0, x - g); p.x1 = Math.max(p.x1, x + g); p.y0 = Math.min(p.y0, y - g); p.y1 = Math.max(p.y1, y + g); } return p; }));
  }
  findPairs() {
    const out = [];
    this.stamp = {};
    for (const p of this.pairs) {
      const [A, B] = p, dx = B.x - A.x, dy = B.y - A.y, R = A.r + B.r + PH.MARGIN;
      if (dx * dx + dy * dy > R * R) continue;
      const mu = Math.sqrt(A.mu * B.mu), e = Math.max(A.e, B.e);
      const PA = this.pieces(A), PB = this.pieces(B);
      A.shapes.forEach((sa, i) => B.shapes.forEach((sb, j) => {
        const a = PA[i], b = PB[j];
        if (a.x0 > b.x1 || b.x0 > a.x1 || a.y0 > b.y1 || b.y0 > a.y1) return;
        const m = collide(a, b);
        if (!m) return;
        for (const c of m.points) {
          const { nx, ny } = m, en = [], et = [], x = c.x, y = c.y;
          // the normal points from A to B
          for (const [b, s] of [[A, -1], [B, 1]]) {
            if (b.fixed) continue;
            const rx = x - b.x, ry = y - b.y;
            en.push(b.i, s * nx, s * ny, s * (rx * ny - ry * nx));
            et.push(b.i, -s * ny, s * nx, s * (rx * nx + ry * ny));
          }
          const key = (p.spots ||= {})[`${i},${j},${c.id}`] ||= {};
          out.push({ key, gap: c.gap, en, et, mu, bounce: e, x, y, nx, ny, A, B });
        }
      }));
    }
    return out;
  }

  /* ---------------- what can be read off ---------------- */
  energy() {
    let ke = 0, pe = 0, el = 0;
    for (const b of this.dyn) { ke += 0.5 * b.m * (b.vx * b.vx + b.vy * b.vy) + 0.5 * b.I * b.w * b.w; pe -= b.m * (this.gx * b.x + this.gy * b.y); }
    for (const f of this.forces) if (f.energy) el += f.energy();
    if (this.grains) { const e = this.grains.energy(); ke += e.ke; pe += e.pe; }
    return { ke, pe, el, total: ke + pe + el };
  }
  /** The forces on each body through its joints, springs and contacts: calls fn(body, x, y, fx, fy). */
  loads(fn) {
    if (this.m) this.eval(this.t);
    for (const j of this.joints) {
      const l = this.lam[j.row];
      if (j.kind === 'pin') {
        const l2 = this.lam[j.row + 1], [x, y] = pointAt(j.a);
        if (j.a.b) fn(j.a.b, x, y, l, l2, j); if (j.b.b) fn(j.b.b, x, y, -l, -l2, j);
      } else if (j.kind === 'line' || j.kind === 'dist') {
        const k = 6 * j.row, [x, y] = pointAt(j.a), s = this.ra[j.row] >= 0 ? 1 : -1, o = s > 0 ? 0 : 3, fx = s * this.J[k + o] * l, fy = s * this.J[k + o + 1] * l;
        if (j.a.b) fn(j.a.b, x, y, fx, fy, j);
        if (j.b.b) { const [qx, qy] = j.kind === 'line' ? [x, y] : pointAt(j.b); fn(j.b.b, qx, qy, -fx, -fy, j); }
      }
    }
    for (const f of this.forces) f.loads?.(fn);
    for (const c of this.contacts) {
      const F = c.rows[0].F || 0;
      if (c.src?.kind === 'rope' && F) {
        const P = c.src.points.map(pointAt);
        c.src.points.forEach((p, i) => { if (!p.b) return; let fx = 0, fy = 0; for (const o of [P[i - 1], P[i + 1]]) if (o) { const dx = o[0] - P[i][0], dy = o[1] - P[i][1], d = Math.hypot(dx, dy) || 1; fx += F * dx / d; fy += F * dy / d; } fn(p.b, P[i][0], P[i][1], fx, fy, c); });
      } else if (c.A && F) {
        const T = c.rows[1]?.F || 0, fx = F * c.nx - T * c.ny, fy = F * c.ny + T * c.nx;
        fn(c.B, c.x, c.y, fx, fy, c); fn(c.A, c.x, c.y, -fx, -fy, c);
      }
    }
  }
}

/* ================= shapes touching =================
   A shape is a convex outline (1 point: a disc, 2: a bar, more: a polygon, anticlockwise) grown by a radius. */

const placed = (s, b) => {
  const c = Math.cos(b.a), n = Math.sin(b.a);
  return { r: s.r, p: s.p.map(([x, y]) => [b.x + c * x - n * y, b.y + n * x + c * y]) };
};
/** Its sides as [x1, y1, x2, y2, nx, ny], the normals pointing out. */
const sides = (p) => {
  const n = p.length, out = [];
  if (n < 2) return out;
  for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-12; out.push([a[0], a[1], b[0], b[1], dy / L, -dx / L]); }
  return out;
};
const nearestOn = (s, x, y) => { const dx = s[2] - s[0], dy = s[3] - s[1], t = clamp(((x - s[0]) * dx + (y - s[1]) * dy) / (dx * dx + dy * dy || 1e-18), 0, 1); return [s[0] + t * dx, s[1] + t * dy]; };

/** Where two shapes touch: { nx, ny (from a to b), points: [{ x, y, gap, id }] }, or null when they are apart. */
function collide(a, b, far = PH.MARGIN) {
  if (a.p.length === 1 && b.p.length === 1) {
    const dx = b.p[0][0] - a.p[0][0], dy = b.p[0][1] - a.p[0][1], d = Math.hypot(dx, dy), gap = d - a.r - b.r;
    if (gap > far) return null;
    const nx = d > 1e-9 ? dx / d : 0, ny = d > 1e-9 ? dy / d : 1;
    return { nx, ny, points: [{ x: a.p[0][0] + nx * (a.r + gap / 2), y: a.p[0][1] + ny * (a.r + gap / 2), gap, id: 0 }] };
  }
  if (a.p.length === 1) { const m = collide(b, a, far); if (!m) return null; m.nx = -m.nx; m.ny = -m.ny; return m; }
  const S = sides(a.p);
  if (b.p.length === 1) {
    const [x, y] = b.p[0];
    let in1 = a.p.length > 2, best = -Infinity, bs = null, near = Infinity, np = null;
    for (const s of S) {
      const d = (x - s[0]) * s[4] + (y - s[1]) * s[5];
      if (d > 0) in1 = false;
      if (d > best) { best = d; bs = s; }
      const c = nearestOn(s, x, y), e = Math.hypot(x - c[0], y - c[1]);
      if (e < near) { near = e; np = c; }
    }
    let nx, ny, gap;
    if (in1 || near < 1e-9) { nx = bs[4]; ny = bs[5]; gap = (in1 ? best : 0) - a.r - b.r; }
    else { nx = (x - np[0]) / near; ny = (y - np[1]) / near; gap = near - a.r - b.r; }
    if (gap > far) return null;
    return { nx, ny, points: [{ x: x - nx * (b.r + gap / 2), y: y - ny * (b.r + gap / 2), gap, id: 0 }] };
  }
  // Two outlines: the side with the least overlap decides.
  const T = sides(b.p), R = a.r + b.r;
  const most = (P, Q) => { let best = -Infinity, k = 0; P.forEach((s, i) => { let d = Infinity; for (const [x, y] of Q) d = Math.min(d, (x - s[0]) * s[4] + (y - s[1]) * s[5]); if (d > best + 1e-9) { best = d; k = i; } }); return [best, k]; };
  const [da, ia] = most(S, b.p), [db, ib] = most(T, a.p);
  if (Math.max(da, db) - R > far) return null;
  if (R > 0 && Math.max(da, db) > 1e-6) {
    // Apart but for their radii: perhaps corner to corner.
    let d = Infinity, P = null, Q = null;
    for (const s of S) for (const [x, y] of b.p) { const c = nearestOn(s, x, y), e = Math.hypot(x - c[0], y - c[1]); if (e < d - 1e-9) { d = e; P = c; Q = [x, y]; } }
    for (const s of T) for (const [x, y] of a.p) { const c = nearestOn(s, x, y), e = Math.hypot(x - c[0], y - c[1]); if (e < d - 1e-9) { d = e; P = [x, y]; Q = c; } }
    if (d - R > far) return null;
    if (d > Math.max(da, db) + 1e-5) { const nx = (Q[0] - P[0]) / d, ny = (Q[1] - P[1]) / d, gap = d - R; return { nx, ny, points: [{ x: P[0] + nx * (a.r + gap / 2), y: P[1] + ny * (a.r + gap / 2), gap, id: 9 }] }; }
  }
  const flip = db > da + 1e-5, ref = flip ? T[ib] : S[ia], O = flip ? S : T, rr = flip ? b.r : a.r, ro = flip ? a.r : b.r;
  const nx = ref[4], ny = ref[5];
  let inc = O[0], least = Infinity;
  for (const s of O) { const d = s[4] * nx + s[5] * ny; if (d < least) { least = d; inc = s; } }
  // The other's facing side, cut to the width of this one.
  const tx = -ny, ty = nx, lo = ref[0] * tx + ref[1] * ty, hi = ref[2] * tx + ref[3] * ty, w0 = Math.min(lo, hi), w1 = Math.max(lo, hi);
  let p = [inc[0], inc[1]], q = [inc[2], inc[3]];
  const cut = (from, to, at) => { const a1 = from[0] * tx + from[1] * ty, b1 = to[0] * tx + to[1] * ty, k = (at - a1) / (b1 - a1); return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k]; };
  const along = (u) => u[0] * tx + u[1] * ty;
  if (along(p) > along(q)) [p, q] = [q, p];
  if (along(q) < w0 || along(p) > w1) { const u = along(q) < w0 ? q : p; p = q = u; }
  else { const p0 = p, q0 = q; if (along(p0) < w0) p = cut(p0, q0, w0); if (along(q0) > w1) q = cut(p0, q0, w1); }
  const points = [];
  for (const [u, id] of p === q ? [[p, 0]] : [[p, 0], [q, 1]]) {
    const d = (u[0] - ref[0]) * nx + (u[1] - ref[1]) * ny, gap = d - R;
    if (gap <= far) points.push({ x: u[0] - nx * (ro + gap / 2), y: u[1] - ny * (ro + gap / 2), gap, id });
  }
  void rr;
  if (!points.length) return null;
  // (Named by where they are, not by whose side was looked along: two faces lying on each other may take turns at that.)
  const ox = flip ? -nx : nx, oy = flip ? -ny : ny;
  if (points.length > 1) { points.sort((u, v) => (u.x - v.x) * -oy + (u.y - v.y) * ox); points.forEach((u, i) => { u.id = i; }); }
  return { nx: ox, ny: oy, points };
}

/* ================= springs and other forces ================= */

/** A spring with a damper beside it, between two points. */
const makeSpring = (a, b, k, c, L0) => ({
  a, b2: b, k, c, L0, F: 0,
  now() { const [x1, y1] = pointAt(a), [x2, y2] = pointAt(b), dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1e-9, u = [dx / L, dy / L], va = pointVel(a), vb = pointVel(b), v = (vb[0] - va[0]) * u[0] + (vb[1] - va[1]) * u[1]; return { L, v, u, F: k * (L - L0) + c * v, x1, y1, x2, y2 }; },
  add(w) { const s = this.now(); w.force(a, s.F * s.u[0], s.F * s.u[1]); w.force(b, -s.F * s.u[0], -s.F * s.u[1]); },
  energy() { const s = this.now(); return 0.5 * k * (s.L - L0) ** 2; },
  loads(fn) { const s = this.now(); if (a.b) fn(a.b, s.x1, s.y1, s.F * s.u[0], s.F * s.u[1], this); if (b.b) fn(b.b, s.x2, s.y2, -s.F * s.u[0], -s.F * s.u[1], this); },
});
/** A spring that turns (and a damper beside it), between two bodies or a body and the board. */
const makeTwist = (ba, bb, k, c, rest) => ({
  ta: ba, tb: bb, k, c,
  now() { const a = (ba ? ba.a : 0) - (bb ? bb.a : 0) - rest, w = (ba ? ba.w : 0) - (bb ? bb.w : 0); return { a, w, T: -k * a - c * w }; },
  add(w) { const { T } = this.now(); w.torque(ba, T); w.torque(bb, -T); },
  energy() { return 0.5 * k * this.now().a ** 2; },
});
/** A steady force on a point: always the same way, or turning with the body. */
const makePush = (p, fx, fy, turns) => {
  const a0 = p.b ? p.b.a : 0;
  return {
    now() { if (!turns || !p.b) return [fx, fy]; const d = p.b.a - a0, c = Math.cos(d), s = Math.sin(d); return [c * fx - s * fy, s * fx + c * fy]; },
    add(w) { const [x, y] = this.now(); w.force(p, x, y); },
    loads(fn) { const [x, y] = this.now(), [px, py] = pointAt(p); if (p.b) fn(p.b, px, py, x, y, this); },
  };
};
const makeTorque = (ba, bb, T) => ({ add(w, t) { const q = T(t); w.torque(ba, q); w.torque(bb, -q); } });
