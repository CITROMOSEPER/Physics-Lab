'use strict';
// Space: stars, planets, moons, spacecraft, rockets and dust under each other's gravity, seen from above the orbits' plane.
// What the parts are, the world that moves them (an adaptive Runge–Kutta method of the fifth order, Dormand and Prince's), and how it is drawn.
// The world is in metres, kilograms and seconds with y upwards; what a grid step is, the scene says (settings.unit).
{
  const G = 6.6743e-11, C = 299792458, MSUN = 1.98847e30, MEARTH = 5.9722e24, AU = 1.495978707e11, KPC = 3.0857e19, G0 = 9.80665, RAD = Math.PI / 180;

  /* ================= the bodies ================= */
  // mass (in the part's own unit), radius (km), colour, day (h), air at the ground (kg/m³), its scale height (km)
  const PLANETS = {
    mercury: ['Mercury', 0.0553, 2439.7, '#9c9691', 1407.6], venus: ['Venus', 0.815, 6051.8, '#e3bf77', -5832.5, 65, 15.9], earth: ['Earth', 1, 6371, '#3d8bdd', 23.934, 1.225, 8.4],
    mars: ['Mars', 0.1074, 3389.5, '#c8643b', 24.623, 0.02, 11.1], jupiter: ['Jupiter', 317.83, 69911, '#d1a77c', 9.925], saturn: ['Saturn', 95.16, 58232, '#dcc58f', 10.656],
    uranus: ['Uranus', 14.54, 25362, '#8fd3dc', -17.24], neptune: ['Neptune', 17.15, 24622, '#4467d8', 16.11], pluto: ['Pluto', 0.00218, 1188.3, '#c9a98a', -153.3], own: ['Another'],
  };
  const MOONS = {
    moon: ['Moon', 0.0123, 1737.4, '#a9a7a2', 655.7], io: ['Io', 0.01496, 1821.6, '#e6d25c', 42.46], europa: ['Europa', 0.008035, 1560.8, '#cdbba0', 85.23], ganymede: ['Ganymede', 0.02481, 2634.1, '#9a8b79', 171.7],
    callisto: ['Callisto', 0.018015, 2410.3, '#6e6259', 400.5], titan: ['Titan', 0.022529, 2574.7, '#d9a441', 382.7, 5.4, 21], triton: ['Triton', 0.003582, 1353.4, '#c6b4b0', -141], charon: ['Charon', 0.0002656, 606, '#9b938d', 153.3],
    phobos: ['Phobos', 1.784e-9, 11.1, '#8a7f76', 7.66], own: ['Another'],
  };
  const STARS = {
    sun: ['Sun', 1, 695700, '#ffc93c'], dwarf: ['Red dwarf', 0.2, 154000, '#ff7043'], sirius: ['Blue-white star', 2.06, 1190000, '#a9c8ff'], white: ['White dwarf', 0.6, 8900, '#e8f1ff'], neutron: ['Neutron star', 1.4, 12, '#9ad8ff'], own: ['Another'],
  };
  const names = (T) => Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v[0]]));
  const table = (type) => ({ planet: PLANETS, moon: MOONS, star: STARS })[type];
  /** What a body is: { m (kg), R (m), color, day (s), rho, H (m) }. */
  function bodyOf(c) {
    const p = c.props;
    if (c.type === 'hole') { const m = p.M * MSUN; return { m, R: (2 * G * m) / C ** 2, color: '#111114', day: 0, rho: 0, H: 1 }; }
    const T = table(c.type), q = p.which !== 'own' ? T[p.which] : [0, p.M, p.R, TINTS[p.color] || '#9c9691', p.day, p.rho, p.H];
    return { m: q[1] * (c.type === 'star' ? MSUN : MEARTH), R: q[2] * 1e3, color: q[3], day: (q[4] || 0) * 3600, rho: q[5] || 0, H: (q[6] || 8) * 1e3 };
  }
  const bodyName = (c) => (c.type === 'hole' ? (c.props.M >= 1e9 ? 'Galaxy’s core' : 'Black hole') : c.props.which === 'own' ? c.name || TYPES[c.type].name : table(c.type)[c.props.which][0]);
  const MASSIVE = new Set(['star', 'planet', 'moon', 'hole']);

  /* ================= what is planned: burns ================= */
  // "t 3600 f 2.46; far c; near b 0.8; h 35786 f 1.5; ahead P2 44.3 f 2.94": when (after so many seconds, at the farthest or nearest point,
  // at a height in km, when a body is so many degrees ahead), which way (forward, back, outward, inward, into a circle), how much (km/s).
  const WHEN = { t: 'After a time', near: 'At the nearest point', far: 'At the farthest point', h: 'At a height', ahead: 'Angle to a body' };
  const WAY = { f: 'Forward', b: 'Backward', o: 'Outward', i: 'Inward', c: 'Into a circle' };
  function readPlan(text) {
    const out = [];
    for (const one of String(text || '').split(/[;\n]/).slice(0, 12)) {
      const w = one.trim().split(/\s+/); if (!w[0] || !Object.hasOwn(WHEN, w[0])) continue;
      const b = { w: w.shift(), v: 0, d: 'f', dv: 0, of: '' };
      if (b.w === 'ahead') b.of = w.shift() || '';
      if (b.w === 't' || b.w === 'h' || b.w === 'ahead') { b.v = +w.shift(); if (!Number.isFinite(b.v)) continue; }
      b.d = Object.hasOwn(WAY, w[0]) ? w.shift() : 'f'; b.dv = Math.max(0, Math.min(1000, +w.shift() || 0));
      if (b.w === 't') b.v = Math.max(0, b.v);
      out.push(b);
    }
    return out;
  }
  const writePlan = (list) => list.map((b) => [b.w, ...(b.w === 'ahead' ? [b.of || '-'] : []), ...(['t', 'h', 'ahead'].includes(b.w) ? [+b.v.toPrecision(8)] : []), b.d, ...(b.d === 'c' ? [] : [+b.dv.toPrecision(7)])].join(' ')).join('; ');

  /* ================= the world ================= */
  // Dormand and Prince's coefficients
  const A = [[], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729], [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]];
  const E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40], CK = [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];

  class SpaceWorld extends LabWorld {
    constructor(scene) {
      super(scene);
      this.unit = this.settings.unit;
      const all = [...this.els.values()];
      this.big = all.filter((e) => MASSIVE.has(e.c.type)); this.small = all.filter((e) => ['craft', 'rocket', 'comet'].includes(e.c.type)); this.move = [...this.big, ...this.small];
      this.dust = []; this.h = 0; this.hits = 0; this.shedding = [];
      for (const e of this.big) { Object.assign(e, bodyOf(e.c)); e.mu = G * e.m; }
      for (const e of this.small) if (e.c.type === 'rocket') { e.veh = Rocketry.build(Rocketry.read(Rocketry.design(e.p))); Object.assign(e, { th: Math.PI / 2, w: 0, turnTo: 0, hold: 'f', phase: 'fly', hot: 0, qmax: 0, shed: [] }); }
      this.move.forEach((e, i) => { e.i = i; [e.X, e.Y] = [e.c.x * this.unit, -e.c.y * this.unit]; e.VX = e.VY = 0; e.dv = 0; e.trail = []; });
      this.home = new Map(this.big.map((e) => [e, null]));
      this.start();
      for (const e of this.of('dust')) this.sow(e);
      for (const e of this.of('lagrange')) e.about = this.nearestOf(e.c.x * this.unit, -e.c.y * this.unit, this.big.filter((b) => b.main));
      const who = (v) => (v ? this.els.get(v) || [...this.els.values()].find((e) => e.c.name === v) || null : null); this.frameOf = who(this.settings.frame); this.spinTo = who(this.settings.turn);
      if (this.frameOf?.X === undefined) this.frameOf = null;
      if (this.spinTo?.X === undefined || this.spinTo === this.frameOf) this.spinTo = null;
      this.seenBy = this.frameOf ? [this.frameOf, this.spinTo] : null; this.out = !!this.settings.outside;
      if (this.frameOf) { this.fx0 = this.frameOf.X; this.fy0 = this.frameOf.Y; if (this.spinTo) this.fa0 = Math.atan2(this.spinTo.Y - this.fy0, this.spinTo.X - this.fx0); }
      if (this.out) this.frameOf = this.spinTo = null;                  // (watched from outside for now)
      this.place();
      if (all.length && !this.big.length) this.errors.push({ msg: 'There is nothing here that pulls: add a star or a planet', places: [] });
    }
    get moving() { return this.move.length > 0; }

    /* ----- who goes around whom ----- */
    /** The main body of each: the one with the smallest sphere of influence that it is in. */
    sort() {
      const B = this.big.filter((e) => !e.gone).sort((a, b) => b.m - a.m || a.i - b.i);
      B.forEach((e, k) => {
        e.main = null; e.soi = Infinity;
        for (let j = 0; j < k; j++) { const q = B[j], d = Math.hypot(e.X - q.X, e.Y - q.Y); if (d < q.soi && (!e.main || q.soi <= e.main.soi)) e.main = q; }
        if (e.main) e.soi = Math.hypot(e.X - e.main.X, e.Y - e.main.Y) * (e.m / e.main.m) ** 0.4;
      });
      for (const e of this.small) { e.main = null; for (const q of B) { const d = Math.hypot(e.X - q.X, e.Y - q.Y); if (d < q.soi && (!e.main || q.soi <= e.main.soi)) e.main = q; } }
      return B;
    }
    nearestOf(x, y, list) { let b = null, d = Infinity; for (const e of list) { const q = Math.hypot(e.X - x, e.Y - y); if (q < d) { d = q; b = e; } } return b; }
    /** Everything gets the speed it starts with. */
    start() {
      const B = this.sort(), root = B[0], kids = new Map(); if (!root && this.small.length) { for (const e of this.small) this.own(e, null); return; }
      if (!root) return;
      for (const e of this.move) if (e.main) kids.set(e.main, [...(kids.get(e.main) || []), e]);
      if (root.p.start === 'speed') this.own(root, null);
      const go = (P) => {
        const list = (kids.get(P) || []).map((e) => [Math.hypot(e.X - P.X, e.Y - P.Y), e]).sort((a, b) => a[0] - b[0]);
        for (const [r, e] of list) {
          // around the middle of all that is well inside its orbit
          let m = P.m, x = P.X * P.m, y = P.Y * P.m, vx = P.VX * P.m, vy = P.VY * P.m;
          for (const [q, o] of list) if (o !== e && o.m && q < 0.6 * r) { m += o.m; x += o.X * o.m; y += o.Y * o.m; vx += o.VX * o.m; vy += o.VY * o.m; }
          x /= m; y /= m; vx /= m; vy /= m;
          const dx = e.X - x, dy = e.Y - y, d = Math.hypot(dx, dy) || 1, mu = G * (m + (e.m || 0)), s = e.p.dir === 'cw' ? -1 : 1;
          e.vc = Math.sqrt(mu / d);
          if (e.veh && e.p.start === 'ground') { this.pad(e, P); continue; }
          if (e.p.start === 'speed') { this.own(e, P); continue; }
          if (e.p.start === 'still') { e.VX = P.VX; e.VY = P.VY; continue; }
          let v = Math.sqrt((mu * (1 + (e.p.at === 'far' ? -1 : 1) * (e.p.e || 0))) / d);
          if (e.p.start === 'along' && P.main) { const Q = P.main, w = ((P.X - Q.X) * (P.VY - Q.VY) - (P.Y - Q.Y) * (P.VX - Q.VX)) / ((P.X - Q.X) ** 2 + (P.Y - Q.Y) ** 2), [bx, by, bvx, bvy] = this.middle([P, Q]); e.VX = bvx - w * (e.Y - by); e.VY = bvy + w * (e.X - bx); continue; }
          if (e.p.start === 'along') { const o = list.map((q) => q[1]).filter((q) => q.m && q !== e).sort((a, b) => b.m - a.m)[0]; if (o) { const Q = P, w = ((o.X - Q.X) * (o.VY - Q.VY) - (o.Y - Q.Y) * (o.VX - Q.VX)) / ((o.X - Q.X) ** 2 + (o.Y - Q.Y) ** 2), [bx, by, bvx, bvy] = this.middle([o, Q]); e.VX = bvx - w * (e.Y - by); e.VY = bvy + w * (e.X - bx); continue; } }
          e.VX = vx - (s * v * dy) / d; e.VY = vy + (s * v * dx) / d;
        }
        for (const [, e] of list) if (e.m) go(e);
      };
      // Those that move along with a pair need the pair's speeds first: heavy ones are done before light ones at the same distance.
      const late = this.small.filter((e) => e.p.start === 'along'); for (const e of late) kids.set(e.main, [...(kids.get(e.main) || []).filter((q) => q !== e), e]);
      go(root);
      if (late.length) go(root);
      // as a whole, it stays where it is
      if (root.p.start !== 'speed' && !this.big.some((e) => e.p.start === 'still')) { const [, , vx, vy] = this.middle(B); for (const e of this.move) { e.VX -= vx; e.VY -= vy; } }
      for (const e of this.small) { if (e.pad) this.stand(e); if (e.p.keep && e.p.start === 'along') this.hold_(e); if (e.veh && !e.pad && e.main) { const q = this.sight(e); e.th = Math.atan2(q.vy, q.vx); if (e.p.pilot !== 'hand') e.phase = 'orbit'; if (!q.gv || (e.p.pilot === 'hand' && q.h < 1e5)) { e.th = Math.atan2(q.uy, q.ux); e.hold = 'u'; } } }
    }
    middle(list) { let m = 0, x = 0, y = 0, vx = 0, vy = 0; for (const e of list) { m += e.m; x += e.m * e.X; y += e.m * e.Y; vx += e.m * e.VX; vy += e.m * e.VY; } return [x / m, y / m, vx / m, vy / m]; }
    own(e, P) { if (P && e.m > 0.2 * P.m) P = null; const a = (e.p.way || 0) * RAD, v = (e.p.v || 0) * 1e3; e.VX = (P?.VX || 0) + v * Math.cos(a); e.VY = (P?.VY || 0) + v * Math.sin(a); if (e.vc === undefined) e.vc = 1e4; }
    /** One that holds its place beside a pair: where that is, as the pair turns and breathes. */
    hold_(e) { const a = e.main, P = a?.main ? a : this.big.filter((b) => b.main === a).sort((x, y) => y.m - x.m)[0], Q = P?.main; if (!Q) return; const dx = P.X - Q.X, dy = P.Y - Q.Y, d2 = dx * dx + dy * dy, x = e.X - Q.X, y = e.Y - Q.Y; e.keeps = { P, Q, a: (x * dx + y * dy) / d2, b: (dx * y - dy * x) / d2 }; }
    place_(e, y) { const { P, Q, a, b } = e.keeps, p = P.i * 4, q = Q.i * 4, dx = y[p] - y[q], dy = y[p + 1] - y[q + 1], vx = y[p + 2] - y[q + 2], vy = y[p + 3] - y[q + 3], w = Math.abs(dx * vy - dy * vx) / (dx * dx + dy * dy); return [y[q] + a * dx - b * dy, y[q + 1] + a * dy + b * dx, y[q + 2] + a * vx - b * vy, y[q + 3] + a * vy + b * vx, w]; }
    turnRate(b) { return b.day ? (2 * Math.PI) / b.day : 0; }

    /* ----- a rocket (js/rocket.js) ----- */
    pad(e, P) { e.pad = { on: P, a: Math.atan2(e.Y - P.Y, e.X - P.X) - this.turnRate(P) * this.t }; e.phase = 'pad'; e.site ||= { ...e.pad }; this.stand(e); }
    /** On the ground: it goes round with the planet. */
    stand(e) { const P = e.pad.on.into || e.pad.on, w = this.turnRate(P), a = e.pad.a + w * this.t; e.X = P.X + P.R * Math.cos(a); e.Y = P.Y + P.R * Math.sin(a); e.VX = P.VX - w * (e.Y - P.Y); e.VY = P.VY + w * (e.X - P.X); if (e.veh) { e.th = a; e.w = 0; } }
    massOf(e) { if (e.veh) return Rocketry.mass(e.veh); const p = e.p; return p.ideal || p.ideal === undefined ? 1000 : (p.dry + (e.left ?? p.fuel)) * 1000; }
    /** Seen from the body it is at: distance, height, speeds up and along, against its turning air, the air itself. */
    sight(e, P = e.main) {
      const dx = e.X - P.X, dy = e.Y - P.Y, r = Math.hypot(dx, dy), ux = dx / r, uy = dy / r, vx = e.VX - P.VX, vy = e.VY - P.VY, w = this.turnRate(P), gx = vx + w * dy, gy = vy - w * dx, h = r - P.R, rho = P.rho && h < 45 * P.H ? P.rho * Math.exp(-Math.max(0, h) / P.H) : 0;
      return { P, r, h, ux, uy, vx, vy, vr: vx * ux + vy * uy, vt: ux * vy - uy * vx, gx, gy, gv: Math.hypot(gx, gy), rho, pr: rho / 1.225, g: P.mu / (r * r) };
    }
    /** The halves of a fairing fall away to the sides. */
    unveil(e, j) {
      const v = e.veh, s = v.st[j], f = s.shell; let y = f.y0; for (let i = v.i; i < j; i++) y += v.st[i].len; const none = { fuel: 0, cap: 0, Fs: 0, Fv: 0, flow: 0, n: 0, boost: null, legs: false, keep: 0, chute: 0 }, len = f.y1 - f.y0 + f.nose;
      for (const side of [1, -1]) this.cast(e, { ...none, items: [{ k: 'half', side: -side, d: f.d, at: 0, len, nose: f.nose, from: -1 }], dry: f.m / 2, len, d: f.d / 2 }, side * 0.25, { shell: true }, y, side * 0.12); Rocketry.bare(s); this.trim(); this.sort(); this.told(e, 'open_'); this.h = Math.min(this.h || 0.1, 0.1);
    }
    /** A piece that comes off e and flies on by itself: st, so far up from its bottom and to the side. */
    cast(e, st, side, of, up = 0, spin = 0) {
      const c = Math.cos(e.th), q = Math.sin(e.th), d = { id: `${e.id}/${(this.shedCount = (this.shedCount || 0) + 1)}`, c: { id: '', type: 'part', props: {}, name: '' }, def: null, p: { ideal: true, plan: '', color: e.p.color, thrust: 0, am: 0.005 }, world: this, ends: [], P: [[0, 0]], X: e.X + c * up + side * -q * st.d, Y: e.Y + q * up + side * c * st.d, VX: e.VX - c * 1.5 - side * q * 8, VY: e.VY - q * 1.5 + side * c * 8, dv: 0, F: 0, flow: 0, flowB: 0, felt: 0, cda: 0, m0: Math.max(1, st.dry), trail: [], th: e.th, w: spin, hold: '', turnTo: 0, phase: 'fly', hot: 0, qmax: 0, shed: [], site: e.site, veh: { st: [st], i: 0, thr: 0, open: 0, armed: false, alone: true }, from: e.id, of };
      d.i = this.move.length; this.move.push(d); this.small.push(d); this.shedding.push(d); return d;
    }
    /** Lets the current stage (or its side boosters) go. They fly on by themselves. */
    drop(e, boosters = false) {
      const v = e.veh, s = Rocketry.now(v); if (!s || (boosters ? !s.boost : v.i >= v.st.length - 1)) return false;
      const c = Math.cos(e.th), q = Math.sin(e.th), make = (st, side) => {
        const d = { id: `${e.id}/${(this.shedCount = (this.shedCount || 0) + 1)}`, c: { id: '', type: 'part', props: {}, name: '' }, def: null, p: { ideal: true, plan: '', color: e.p.color, thrust: 0, am: 0.005 }, world: this, ends: [], P: [[0, 0]], X: e.X + side * -q * s.d, Y: e.Y + side * c * s.d, VX: e.VX - c * 1.5 - side * q * 3, VY: e.VY - q * 1.5 + side * c * 3, dv: 0, trail: [], th: e.th, w: boosters ? side * 0.25 : 0.03 + 0.05 * ((this.shedCount * 0.618) % 1), hold: '', turnTo: 0, phase: 'fly', hot: 0, qmax: 0, shed: [], site: e.site, veh: { st: [st], i: 0, thr: 0, open: 0, armed: st.chute > 0, alone: true }, from: e.id, of: boosters ? { n: v.i + 1, side } : { n: v.i } };
        if (st.legs && st.fuel > 0 && st.Fv > 0) { d.auto = 'land'; d.w = 0; } d.i = this.move.length; this.move.push(d); this.small.push(d); this.shedding.push(d);
      };
      if (boosters) { const b = s.boost, one = { items: [], dry: b.dry / 2, fuel: b.fuel / 2, cap: b.cap / 2, len: b.one, d: b.it.d, Fs: 0, Fv: 0, flow: 0, n: 0, boost: null, legs: false, keep: 0, chute: 0, booster: b.it }; s.boost = null; make({ ...one }, 1); if (b.n > 1) make({ ...one }, -1); }
      else { v.i++; make({ ...s, lit: false }, 0); e.X += c * s.len; e.Y += q * s.len; }
      this.trim(); this.sort(); this.told(e, 'drop'); this.h = Math.min(this.h || 0.1, 0.1); return true;
    }
    /** Not more than a dozen pieces fly along: the oldest ones are forgotten. */
    trim() { while (this.shedding.length > 12) { const d = this.shedding.shift(); this.small = this.small.filter((o) => o !== d); this.move = this.move.filter((o) => o !== d); } this.move.forEach((o, i) => { o.i = i; }); }
    told(e, what) { (this.happened ||= []).push({ id: e.id, what, t: this.t }); if (this.happened.length > 40) this.happened.shift(); }
    /** The next thing in a rocket's order: lights the engine, lets boosters or a stage go and lights the next, opens the parachute. */
    stage(e) {
      const v = e.veh, s = v && Rocketry.now(v); if (!s || e.down) return; this.ahead = null;
      if (!s.lit && s.Fv > 0) { s.lit = true; if (s.boost) s.boost.on = true; if (!v.thr) v.thr = 1; this.told(e, 'light'); return; }
      if (s.boost && !s.boost.on) { s.boost.on = true; return; }
      if (s.boost) { this.drop(e, true); return; }
      if (this.drop(e)) { const q = Rocketry.now(v); if (q.Fv > 0) { q.lit = true; if (q.boost) q.boost.on = true; } return; }
      if (s.chute && !v.armed) { v.armed = true; this.told(e, 'chute'); }
    }
    light(e, thr = 1) { const s = Rocketry.now(e.veh); if (!s) return; s.lit = true; if (s.boost) s.boost.on = true; e.veh.thr = thr; }
    /** What it does by itself, before each step. */
    guide(e, q) {
      const v = e.veh, s = Rocketry.now(v), auto = e.auto || e.p.pilot; e.aim = null; if (!s) return;
      if (v.armed && !v.open && s.chute + v.st.slice(v.i + 1).reduce((a, o) => a + o.chute, 0) > 0 && q.rho > 0.02 && q.h < 7000 && q.vr < 0) { v.open = 0.5 * q.rho * q.gv ** 2 > 25e3 ? 2 : 1; e.openAt = this.t; v.full = 0; this.told(e, v.open === 1 ? 'open' : 'torn'); }
      if (e.burn) { const b = e.burn; if (b.d === 'c') { const vc = Math.sqrt(q.P.mu / q.r), sg = q.vt < 0 ? -1 : 1, x = -q.uy * vc * sg - q.vx, y = q.ux * vc * sg - q.vy; b.left = Math.hypot(x, y); e.aim = Math.atan2(y, x); if (b.left < 0.05 || (b.most !== undefined && b.left > b.most + 0.5)) { e.burn = null; e.t0 = this.t; v.thr = 0; return; } b.most = Math.min(b.most ?? Infinity, b.left); } else { const [x, y] = this.wayOf(b.d, q.ux, q.uy, q.vx, q.vy); e.aim = Math.atan2(y, x); } this.light(e); return; }
      if (e.phase === 'up') { const d = this.steer(e, q); if (d) { e.aim = Math.atan2(d[1], d[0]); this.light(e); } return; }
      if (auto === 'land') { if (e.phase === 'pad') v.thr = 0; else this.settle(e, q); return; }
      if (e.phase === 'orbit') { v.thr = 0; const [x, y] = this.wayOf('f', q.ux, q.uy, q.vx, q.vy); e.aim = Math.atan2(y, x); }
    }
    /** The way up into an orbit: over and out of the air, then so that it is at the height, neither rising nor falling, just as it is fast enough. */
    steer(e, q) {
      const { P, h, vr, r, ux, uy } = q, s = e.p.dir === 'cw' ? -1 : 1, tx = -uy * s, ty = ux * s, vt = q.vt * s, goal = e.p.h * 1000, thin = P.rho ? Math.max(20e3, 7 * P.H) : 2e3, L = Rocketry.phases(e.veh); if (!L.length) return null;
      const a = L[0].F / L[0].m0; let up;
      if (h < thin && P.rho) { const w = this.turnRate(P) * r * s; up = Math.sin((Math.PI / 2) * (1 - 0.72 * Math.sqrt(Math.max(0, h - 300) / thin))); if (Math.hypot(vr, vt - w) < 40) up = 1; }
      else {
        // how long that still takes, from what its stages can do
        let dv = Math.max(0, Math.sqrt(P.mu / (P.R + goal)) - vt), T = 0; for (const o of L) { if (o.dv >= dv) { T += (o.m0 * (1 - Math.exp(-dv / o.ve))) / (o.F / o.ve); dv = 0; break; } T += o.t; dv -= o.dv; } e.togo = T; T = Math.max(T, 6);
        up = clamp(((6 * (goal - h)) / T ** 2 - (4 * vr) / T + P.mu / r ** 2 - vt ** 2 / r) / a, -0.5, 0.9); if (h < 300) up = 1;
      }
      const c = Math.sqrt(Math.max(0, 1 - up * up)); return [up * ux + c * tx, up * uy + c * ty];
    }
    /** How high above the ground it would come to a stop, braking from now on with so much throttle. */
    stops(e, q, thr) {
      const s = Rocketry.now(e.veh), P = q.P; let x = q.ux * q.r, y = q.uy * q.r, vx = q.vx, vy = q.vy, m = Rocketry.mass(e.veh); const w = this.turnRate(P), cd = Rocketry.drag(e.veh, Math.PI) / 1; let fuel = s.fuel;
      for (let i = 0; i < 400; i++) {
        const r = Math.hypot(x, y), h = r - P.R, gx = vx + w * y, gy = vy - w * x, v = Math.hypot(gx, gy), rho = P.rho ? P.rho * Math.exp(-Math.max(0, h) / P.H) : 0, F = fuel > 0 ? Math.max(0, s.Fv - (s.Fv - s.Fs) * (rho / 1.225)) * thr : 0, a = F / m + (0.5 * rho * v * v * cd) / m, up = (gx * x + gy * y) / r;
        if (v < 2 || up > -0.3) return h; if (h < -2e3) return h; const dt = Math.min(5, Math.max(0.02, (0.04 * v) / (a + 0.01))), g = P.mu / (r * r * r);
        vx += (-g * x - (a * gx) / v) * dt; vy += (-g * y - (a * gy) / v) * dt; x += vx * dt; y += vy * dt; const f = s.flow * thr * dt; if (fuel > 0) { m -= f; fuel -= f; }
      }
      return Math.hypot(x, y) - P.R;
    }
    /** Down to the ground: out of the orbit, then braking as late as it can; or, with a parachute in air, only the first. */
    settle(e, q) {
      const v = e.veh, P = q.P, o = this.orbit(e), back = Math.atan2(-q.gy, -q.gx), soft = P.rho > 0.1 && v.st.slice(v.i).some((s) => s.chute > 0) && !e.auto, s = Rocketry.now(v), can = s.Fv > 0 && Rocketry.usable(v, s) > 0;
      const deep = P.R + (soft ? P.H * 4.2 : -Math.max(2e3, P.R * 0.004)); e.aim = back;
      if (o && o.near > deep && q.h > 200 && can && !e.braking) { e.aim = Math.atan2(-q.vy, -q.vx); this.light(e); e.leaving = true; return; }
      if (e.leaving) { v.thr = 0; e.leaving = false; }
      if (soft) { v.thr = 0; if (v.i < v.st.length - 1 && q.h < Math.max(25 * P.H, 1.5e5) && P.rho) { while (v.i < v.st.length - 1) this.drop(e); } v.armed = true; return; }
      if (!can) { v.thr = 0; if (v.i < v.st.length - 1) { this.drop(e); } return; }
      const m = Rocketry.mass(v), F = Math.max(1, s.Fv - (s.Fv - s.Fs) * q.pr), full = clamp((q.g * 3.4 * m) / F, 0.02, 0.85), margin = 24 + 0.02 * q.gv;
      if (q.vr > 0 && !e.braking) { v.thr = 0; return; }
      if (q.h < 220 && q.gv < 32) {                                       // the last bit: slower and slower, and upright
        const want = -clamp(q.h * 0.16, 1.2, 14), side = (q.ux * q.gy - q.uy * q.gx), up = q.g + (want - q.vr) * 1.1, over = clamp(-side * 0.5, -0.35 * up, 0.35 * up), ax = up * q.ux - over * q.uy, ay = up * q.uy + over * q.ux; e.aim = Math.atan2(ay, ax); this.light(e, clamp((Math.hypot(ax, ay) * m) / F, 0.01, 1)); e.braking = true; return;
      }
      if (!e.braking) { if (this.stops(e, q, full) <= margin * 3) { e.braking = true; this.light(e, full); } else v.thr = 0; return; }
      if (this.t - (e.checked ?? -1) > 0.2 || !v.thr) { e.checked = this.t; let lo = 0.01, hi = 1; for (let i = 0; i < 7; i++) { const t = (lo + hi) / 2; if (this.stops(e, q, t) > margin) hi = t; else lo = t; } this.light(e, hi); }
    }
    /** What pushes it in the step to come, and how long that step may be. */
    ready_(e, most) {
      const v = e.veh, P = e.main; e.F = e.flow = e.flowB = 0; e.felt = 0; if (!v || !P || e.down || e.gone) return most;
      const q = (e.see = this.sight(e)); if (e.phase !== 'pad' && (P.rho ? q.rho < 3e-5 : q.h > 1500)) for (let j = v.i; j < v.st.length; j++) if (v.st[j].shell) this.unveil(e, j);
      if (!(e.phase === 'pad' && e.p.pilot === 'orbit')) this.guide(e, q);
      if (e.aim !== null && e.aim !== undefined) e.th = e.aim;
      const [F, f, fb] = Rocketry.push(v, q.pr), s = Rocketry.now(v); e.m0 = Rocketry.mass(v); e.F = F; e.flow = f + fb; e.flowB = fb;
      if (e.phase === 'pad') { if (F / e.m0 > q.g) { e.phase = 'fly'; if (e.p.pilot === 'orbit' && !e.auto) e.phase = 'up'; e.X += q.ux * 0.01; e.Y += q.uy * 0.01; e.off = this.t; this.told(e, 'off'); } else { if (F) this.spend(e, Math.min(most, 0.5)); e.F = 0; } }
      if (v.open === 1) v.full = clamp((this.t - e.openAt) / 14, 0.05, 1);                                  // (it fills little by little)
      e.cda = q.rho ? Rocketry.drag(v, q.gv > 1 ? e.th - Math.atan2(q.gy, q.gx) : 0) / e.m0 : 0;
      const near = q.h < 3e3 && q.vr < 0 ? Math.max(0.02, (q.h + 0.5) / (-q.vr + 1) / 3) : Infinity; most = Math.min(most, near);
      if (F) { most = Math.min(most, q.rho > 1e-4 || e.braking ? 0.25 : 1); if (f) most = Math.min(most, Math.max(1e-3, Rocketry.usable(v, s) / f)); if (fb) most = Math.min(most, Math.max(1e-3, s.boost.fuel / fb)); if (e.phase === 'up' && e.togo) most = Math.min(most, Math.max(0.01, e.togo / 4)); if (e.burn) most = Math.min(most, Math.max(1e-3, e.flow ? (e.m0 / e.flow) * (1 - Math.exp((-e.burn.left * e.flow) / F)) : 1)); }
      else if (q.rho > 1e-6) most = Math.min(most, v.open === 1 ? 0.1 : 0.5); if (e.phase !== 'pad' && e.c.type !== 'part' && (e.turnTo || Math.abs(e.w) > 1e-3) && (e.aim === null || e.aim === undefined)) most = Math.min(most, 0.1);
      return most;
    }

    /* ----- the forces ----- */
    /** Accelerations at the state y (x, y, vx, vy of each), at the time dt after this step's start. */
    slopes(y, k, dt) {
      const M = this.move, nb = this.big.length, rel = this.settings.gr;
      for (let i = 0; i < M.length; i++) {
        const e = M[i], o = i * 4; k[o] = y[o + 2]; k[o + 1] = y[o + 3];
        if (e.gone || e.down || e.pinned || e.phase === 'pad') { k[o] = k[o + 1] = k[o + 2] = k[o + 3] = 0; continue; }
        let ax = 0, ay = 0;
        for (let j = 0; j < nb; j++) {
          const q = M[j]; if (j === i || q.gone) continue;
          const dx = y[j * 4] - y[o], dy = y[j * 4 + 1] - y[o + 1], r2 = dx * dx + dy * dy, r = Math.sqrt(r2) || 1;
          let f = q.mu / (r2 * r);
          if (rel && q.m > 1e3 * (e.m || 0)) { const h = dx * (y[o + 3] - y[j * 4 + 3]) - dy * (y[o + 2] - y[j * 4 + 2]); f *= 1 + (3 * h * h) / (C * C * r2); }      // (the first step from Newton to Einstein: orbits turn)
          ax += f * dx; ay += f * dy;
        }
        if (i >= nb && e.main) {
          const P = e.main, p = P.i * 4, dx = y[o] - y[p], dy = y[o + 1] - y[p + 1], r = Math.hypot(dx, dy), h = r - P.R;
          if (P.rho && h < 45 * P.H && e.c.type !== 'comet') {
            const w = this.turnRate(P), vx = y[o + 2] - y[p + 2] + w * dy, vy = y[o + 3] - y[p + 3] - w * dx, v = Math.hypot(vx, vy), rho = P.rho * Math.exp(-Math.max(0, h) / P.H);
            const D = e.veh ? e.cda : e.p.am || 0.005; ax -= 0.5 * rho * D * v * vx; ay -= 0.5 * rho * D * v * vy; if (dt === 0) e.q = 0.5 * rho * v * v;
          } else if (dt === 0) e.q = 0;
          if (e.veh) { if (e.F) { const a = e.F / (e.m0 - e.flow * dt); ax += a * Math.cos(e.th); ay += a * Math.sin(e.th); } }
          else if (e.burn) { const m = e.m0 - e.flow * dt, a = (e.p.thrust * 1000) / m, [ux, uy] = this.wayOf(e.burn.d, dx, dy, y[o + 2] - y[p + 2], y[o + 3] - y[p + 3]); ax += a * ux; ay += a * uy; e.felt = a; }
          if (e.keeps) { const [tx, ty, tvx, tvy, w] = this.place_(e, y), K = 6 * w; const cx = -K * K * (y[o] - tx) - 2 * K * (y[o + 2] - tvx), cy = -K * K * (y[o + 1] - ty) - 2 * K * (y[o + 3] - tvy); ax += cx; ay += cy; if (dt === 0) e.nudge = Math.hypot(cx, cy); }
        }
        k[o + 2] = ax; k[o + 3] = ay;
      }
    }
    wayOf(d, dx, dy, vx, vy) { const r = Math.hypot(dx, dy) || 1, v = Math.hypot(vx, vy) || 1; return d === 'f' ? [vx / v, vy / v] : d === 'b' ? [-vx / v, -vy / v] : d === 'o' ? [dx / r, dy / r] : [-dx / r, -dy / r]; }

    pack(y) { this.move.forEach((e, i) => { y[i * 4] = e.X; y[i * 4 + 1] = e.Y; y[i * 4 + 2] = e.VX; y[i * 4 + 3] = e.VY; }); return y; }
    unpack(y) { this.move.forEach((e, i) => { e.X = y[i * 4]; e.Y = y[i * 4 + 1]; e.VX = y[i * 4 + 2]; e.VY = y[i * 4 + 3]; }); }

    /** One step of at most `most` seconds, as long as the accuracy allows. Returns how long it was. */
    once(most) {
      for (const e of [...this.small]) {
        e.felt = 0; e.flow = 0;
        if (e.veh) most = this.ready_(e, most);
        else if (e.burn) { e.m0 = this.massOf(e); const a = (e.p.thrust * 1000) / e.m0; e.flow = e.p.ideal ? 0 : (e.p.thrust * 1000) / (e.p.isp * G0); const ve = e.p.isp * G0; most = Math.min(most, Math.max(1e-4, e.flow ? (e.m0 / e.flow) * (1 - Math.exp(-e.burn.left / ve)) : e.burn.left / a), (e.burn.dv / a) / 8); }
      }
      const n = this.move.length * 4; if (this.K?.[0].length !== n) { this.K = Array.from({ length: 7 }, () => new Float64Array(n)); this.y0 = new Float64Array(n); this.y1 = new Float64Array(n); }
      const K = this.K, y0 = this.pack(this.y0), y = this.y1, M = this.move, nb = this.big.length;
      let h = Math.min(this.h || most, most);
      this.slopes(y0, K[0], 0);
      for (let tries = 0; tries < 40; tries++) {
        for (let s = 1; s < 7; s++) {
          y.set(y0);
          for (let j = 0; j < s; j++) { const a = A[s][j] * h; if (a) { const q = K[j]; for (let i = 0; i < n; i++) y[i] += a * q[i]; } }
          this.slopes(y, K[s], CK[s] * h);
        }
        let err = 0;                                       // (against how near the nearest pulling body is, and how fast it goes past it)
        for (let i = 0; i < M.length; i++) {
          const o = i * 4, e = M[i]; if (e.gone || e.down || e.phase === 'pad') continue;
          let r = Infinity, v = 0; for (let j = 0; j < nb; j++) if (j !== i && !M[j].gone) { const q = Math.hypot(y0[j * 4] - y0[o], y0[j * 4 + 1] - y0[o + 1]); if (q < r) { r = q; v = Math.hypot(y0[j * 4 + 2] - y0[o + 2], y0[j * 4 + 3] - y0[o + 3]); } }
          if (r === Infinity) continue;
          v = Math.max(v, Math.sqrt((G * 1e20) / r) * 1e-3, 1e-3);
          for (let q = 0; q < 4; q++) { let s = 0; for (let j = 0; j < 7; j++) s += E[j] * K[j][o + q]; err = Math.max(err, Math.abs(s * h) / (this.tol || 1e-9) / (q < 2 ? r : v)); }
        }
        if (!(err <= 1) && h > 1e-6) { h *= Number.isFinite(err) ? Math.max(0.1, 0.9 * err ** -0.2) : 0.1; continue; }
        this.next = h * (err > 0 ? Math.min(5, 0.9 * err ** -0.2) : 5);
        break;
      }
      this.y0x = y0; this.unpack(y);
      return h;
    }
    /** The most seconds in a second at which what a rocket does now can still be watched. */
    pace() {
      let most = Infinity; if (this.settings.gentle === false) return most;
      for (const e of this.small) {
        if (!e.veh || e.gone || e.down || !e.main) continue; const q = this.sight(e), by = e.auto || e.p.pilot, on = e.phase === 'pad';
        if (by === 'orbit' && (e.phase === 'up' || (on && !e.landed && e.p.wait * 60 - this.t <= 1e-6))) most = Math.min(most, q.h < 12e3 ? 3 : 10);
        else if (by === 'land' && !on) most = Math.min(most, q.h < 3e3 ? 2 : q.h < 2e4 ? 4 : q.h < 1.5e5 ? 10 : e.F > 0 ? 30 : Infinity);
        else if (e.burn || e.F > 0) most = Math.min(most, 30);
      }
      return most;
    }
    /** Goes on by up to T seconds. */
    advance(T) {
      const end = this.t + T, t0 = performance.now(), from = this.t; let plan = [];
      let n = 0;
      if (!this.move.length) { this.t = end; return T; }
      while (this.t < end - 1e-9 * Math.max(1, end)) {
        if ((++n & 15) === 0 && performance.now() - t0 > (this.budget || 12)) break;
        if (this.halt) { this.halt = false; if (this.paced) break; }              // (an engine has been lit: from here on more slowly)
        let most = end - this.t; plan = this.small.filter((e) => e.c.type !== 'comet');
        for (const e of plan) {
          if (e.phase === 'pad' && !e.gone && !e.landed && e.p.pilot === 'orbit' && !e.auto) { const w = Math.max(0, e.p.wait * 60 - this.t); if (w <= 0) { if (!Rocketry.now(e.veh)?.lit) this.halt = true; this.light(e); } else most = Math.min(most, w); }
          const b = this.waiting(e); if (b && b.w === 't') { const w = e.t0 + b.v - this.t; if (w <= 1e-6) { this.ignite(e, b); continue; } most = Math.min(most, w); }
        }
        const watch = plan.filter((e) => { const b = this.waiting(e); return b && b.w !== 't'; }).map((e) => [e, this.waiting(e), this.sign(e, this.waiting(e))]);
        const keep = watch.length ? this.move.map((e) => [e.X, e.Y, e.VX, e.VY]) : null;
        let h = this.once(most);
        // Something awaited happened within this step: back, and just up to it.
        for (const [e, b, s0] of watch) {
          const s1 = this.sign(e, b); if (!(s0 !== null && s1 !== null && this.crossed(b, s0, s1))) continue;
          let lo = 0, hi = h, best = h;
          for (let i = 0; i < 30 && hi - lo > Math.max(1e-3, h * 1e-7); i++) { const mid = (lo + hi) / 2; keep.forEach((k, j) => { [this.move[j].X, this.move[j].Y, this.move[j].VX, this.move[j].VY] = k; }); this.run(mid); const s = this.sign(e, b); if (this.crossed(b, s0, s)) { hi = mid; best = mid; } else lo = mid; }
          keep.forEach((k, j) => { [this.move[j].X, this.move[j].Y, this.move[j].VX, this.move[j].VY] = k; }); this.run(best); h = best; this.fire = [e, b]; break;
        }
        this.h = h < most ? this.next : Math.max(this.h || 0, this.next);
        this.t += h;
        for (const e of plan) if (this.small.includes(e)) this.spend(e, h);
        if (this.dust.length) this.drift(h);
        this.meet(); this.sort();
        if (this.fire) { const [e, b] = this.fire; this.fire = null; this.ignite(e, b); }
        for (const e of plan) if (e.phase === 'pad') this.stand(e);
        this.track();
        if (this.onStep) this.onStep();
      }
      this.place();
      return this.t - from;
    }
    /** Over exactly h, in as many steps as it takes. */
    run(h) { let left = h; const was = this.h; for (let i = 0; i < 60 && left > 1e-9; i++) left -= this.once(left); this.h = was; }

    /* ----- the burns ----- */
    waiting(e) { if (!e.p.plan || e.p.pilot === 'land' || e.phase === 'pad' || e.phase === 'up' || e.gone || e.down || e.burn) return null; if (e.t0 === undefined) e.t0 = this.t; e.todo ||= readPlan(e.p.plan); return e.todo[e.next || 0] || null; }
    /** What changes its sign when it is time. */
    sign(e, b) {
      const P = e.main; if (!P) return null;
      const dx = e.X - P.X, dy = e.Y - P.Y, vx = e.VX - P.VX, vy = e.VY - P.VY;
      if (b.w === 'near' || b.w === 'far') return [dx * vx + dy * vy, P];
      if (b.w === 'h') return [Math.hypot(dx, dy) - P.R - b.v * 1000, P];
      const q = this.els.get(b.of) || [...this.els.values()].find((o) => o.c.name === b.of); if (!q || q.X === undefined || q === e) return null;
      const c = q.main && q.main !== P && P.main === q.main ? [P.main, P] : [P, e];      // (from a planet to another planet: as the planet it is at sees it)
      const a = Math.atan2(q.Y - c[0].Y, q.X - c[0].X) - Math.atan2(c[1].Y - c[0].Y, c[1].X - c[0].X) - b.v * RAD; return [Math.sin(a), P, Math.cos(a)];
    }
    crossed(b, s0, s1) { if (s0[1] !== s1[1]) return false; if (b.w === 'near') return s0[0] < 0 && s1[0] >= 0; if (b.w === 'far') return s0[0] > 0 && s1[0] <= 0; return s0[0] !== 0 && s0[0] * s1[0] <= 0 && (b.w !== 'ahead' || s1[2] > 0); }
    ignite(e, b) {
      e.next = (e.next || 0) + 1; e.t0 = this.t;
      const P = e.main; if (!P) return; if (e.veh) this.halt = true;
      if (b.d === 'c' && e.veh) { e.burn = { d: 'c', dv: 1, left: 1 }; return; }
      if (b.d === 'c') { const dx = e.X - P.X, dy = e.Y - P.Y, r = Math.hypot(dx, dy), vx = e.VX - P.VX, vy = e.VY - P.VY, s = dx * vy - dy * vx < 0 ? -1 : 1, v = Math.sqrt(P.mu / r), wx = (-s * v * dy) / r, wy = (s * v * dx) / r; this.push(e, wx - vx, wy - vy); return; }
      const dv = b.dv * 1000; if (!dv) return;
      if (e.veh) { e.burn = { d: b.d, dv, left: dv }; return; }
      if (e.p.thrust > 0 && e.c.type === 'craft') { e.burn = { d: b.d, dv, left: dv }; return; }
      const [ux, uy] = this.wayOf(b.d, e.X - P.X, e.Y - P.Y, e.VX - P.VX, e.VY - P.VY); this.push(e, ux * dv, uy * dv);
    }
    /** At once, as far as the fuel goes. */
    push(e, x, y) {
      let dv = Math.hypot(x, y), k = 1;
      if (e.c.type === 'craft' && !e.p.ideal) { const left = e.left ?? e.p.fuel, ve = e.p.isp * G0, most = ve * Math.log((e.p.dry + left) / e.p.dry); if (dv > most) { k = most / dv; this.empty(e); } e.left = Math.max(0, (e.p.dry + left) * Math.exp((-dv * k) / ve) - e.p.dry); }
      e.VX += x * k; e.VY += y * k; e.dv += dv * k; e.flash = this.t; this.h = 0;
    }
    empty(e) { if (e.dry) return; e.dry = true; this.wrong(`${e.c.name}: the fuel is used up`, e); this.news = true; }
    kick(e, d, dv) { if (e.phase === 'pad' || e.phase === 'up' || e.down || !e.main) return; const P = e.main, [x, y] = this.wayOf(d, e.X - P.X, e.Y - P.Y, e.VX - P.VX, e.VY - P.VY); this.push(e, x * dv, y * dv); this.ahead = null; }
    /** What a step of h used, and what comes after. */
    spend(e, h) {
      if (e.veh) {
        const v = e.veh, s = Rocketry.now(v), P = e.main; if (!s || !P || e.down) return; const f = e.flow - e.flowB, dv = e.F && e.flow ? (e.F / e.flow) * Math.log(e.m0 / Math.max(1, e.m0 - e.flow * h)) : 0; e.felt = e.F ? e.F / e.m0 : 0;
        if (s.boost && e.flowB) s.boost.fuel = Math.max(0, s.boost.fuel - e.flowB * h); if (f) s.fuel = Math.max(0, s.fuel - f * h); if (e.phase !== 'pad') e.dv += dv;
        const q = e.see || this.sight(e), own = e.p.pilot === 'hand' && !e.auto, let_ = !own || e.p.self; e.qmax = Math.max(e.qmax, e.q || 0); if (e.phase === 'pad') { if (s.boost && s.boost.fuel <= 0) s.boost = null; return; }
        if (e.q) e.felt = Math.max(e.felt, e.q * 2 * 0.5 * e.cda);
        if (e.burn && e.burn.d !== 'c') { e.burn.left -= dv; if (e.burn.left <= 1e-4 * e.burn.dv + 1e-3) { e.burn = null; e.t0 = this.t; v.thr = 0; } }
        // turning: by hand, by what it is told to hold, and by the air
        if (e.aim === null || e.aim === undefined) {
          let want = e.turnTo || 0; const top = v.st.slice(v.i).some((o) => o.rcs) ? 0.6 : e.F ? 0.35 : v.st.slice(v.i).some((o) => o.capsule || o.probe) ? 0.3 : 0.16, H = e.hold;
          if (!want && H && !e.auto) { const [x, y] = H === 'u' ? [q.ux, q.uy] : H === 'l' ? [-q.uy * (q.vt < 0 ? -1 : 1), q.ux * (q.vt < 0 ? -1 : 1)] : this.wayOf(H, q.ux, q.uy, ...(q.h < 0.02 * P.R || q.rho > 1e-3 ? [q.gx, q.gy] : [q.vx, q.vy])), a = q.gv < 3 ? Math.atan2(q.uy, q.ux) : Math.atan2(y, x), off = Math.atan2(Math.sin(a - e.th), Math.cos(a - e.th)); want = clamp(4 * off - 4.5 * e.w, -1, 1); }
          else if (!want && !e.auto && e.c.type !== 'part') want = clamp(-3 * e.w, -1, 1);
          const L = Rocketry.length(v), aoa = q.gv > 5 ? e.th - Math.atan2(q.gy, q.gx) : 0, fin = s.grid && Math.cos(aoa) < 0 ? -1 : v.st.slice(v.i).some((o) => o.fins) ? 1 : s.shield || v.st.length - v.i === 1 && s.capsule ? -0.8 : v.alone ? 0.3 : -0.12, wind = e.q ? (-6 * fin * e.q * s.d * s.d * Math.sin(aoa)) / (e.m0 * Math.max(3, L)) : 0;
          const k = Math.min(1, h); e.w += ((e.c.type === 'part' ? 0 : want * top) + wind) * h; e.w *= Math.exp(-h * ((e.q || 0) * s.d * L * 0.02) / e.m0 - (e.q ? 0.05 * h : 0)); e.w = clamp(e.w, -2.5, 2.5); e.th += e.w * h; void k;
        } else e.w = 0;
        // the heat of the air rushing by (Sutton and Graves), and how much it can take
        if (q.rho > 1e-9) { const flux = 1.74e-4 * Math.sqrt(q.rho / Math.max(0.1, s.d / 2)) * q.gv ** 3, can = s.shield && Math.cos(e.th - Math.atan2(q.gy, q.gx)) < 0 ? 1.5e7 : 6e5; e.flux = flux; e.hot = Math.max(0, e.hot + (flux / can - 1) * h * (flux > can ? 1 : 0.3)); if (e.hot > 8) { this.lose(e, 'burn'); return; } } else { e.flux = 0; e.hot = 0; }
        if (s.boost && s.boost.on && s.boost.fuel <= 1e-6 * s.boost.cap && let_) this.drop(e, true);
        if (s.lit && s.Fv > 0 && Rocketry.usable(v, s) <= 1e-6 * s.cap + 1e-3 && !(s.boost?.fuel > 0)) {
          if (v.i < v.st.length - 1 && let_ && (e.phase === 'up' || e.burn || own || e.p.pilot === 'land')) { this.drop(e); const n = Rocketry.now(v); if (n.Fv > 0 && v.thr > 0) { n.lit = true; if (n.boost) n.boost.on = true; } }
          else if (e.phase === 'up' || e.burn) { const r = q.r, vc = Math.sqrt(P.mu / r); if (e.burn) this.empty(e); else { this.wrong(`${e.c.name}: the fuel ran out before it was in orbit`, e); this.news = true; } e.phase = 'fly'; e.burn = null; e.todo = []; void vc; }
        }
        if (e.phase === 'up') { const z = this.sight(e), vt = z.vt * (e.p.dir === 'cw' ? -1 : 1); if (vt >= Math.sqrt(P.mu / z.r) * 0.99998 && z.h > Math.min(e.p.h * 600, 1e5)) { e.phase = 'orbit'; e.t0 = this.t; e.orbitAt = this.t; v.thr = 0; this.told(e, 'orbit'); } }
        return;
      } else if (e.burn) {
        const dv = Math.min(e.burn.left, e.flow ? e.p.isp * G0 * Math.log(e.m0 / Math.max(1, e.m0 - e.flow * h)) : (e.p.thrust * 1000 * h) / e.m0); e.burn.left -= dv; e.dv += dv;
        if (!e.p.ideal) { e.left = Math.max(0, (e.left ?? e.p.fuel) - (e.flow * h) / 1000); if (e.left <= 1e-9) { e.burn = null; this.empty(e); return; } }
        if (e.burn.left <= 1e-6 * e.burn.dv) { e.burn = null; e.t0 = this.t; }
      }
    }
    /** What has run into something. */
    meet() {
      for (const a of this.big) for (const b of this.big) {
        if (a === b || a.gone || b.gone || a.m < b.m || (a.m === b.m && a.i > b.i)) continue;
        if (Math.hypot(a.X - b.X, a.Y - b.Y) < a.R + b.R) {              // they become one
          const m = a.m + b.m; for (const k of ['X', 'Y', 'VX', 'VY']) a[k] = (a[k] * a.m + b[k] * b.m) / m;
          if (a.c.type === 'hole') a.R *= m / a.m; else a.R = Math.cbrt(a.R ** 3 + b.R ** 3);
          a.m = m; a.mu = G * m; b.gone = true; b.into = a; this.h = 0; this.hits++;
        }
      }
      for (const e of this.small) {
        if (e.gone || e.down || e.phase === 'pad') { const D = e.down; if (e.phase === 'pad') this.stand(e); else if (D) { const o = D.on.into || D.on, w = this.turnRate(D.on), a = D.a + w * (this.t - D.t); e.X = o.X + D.on.R * Math.cos(a); e.Y = o.Y + D.on.R * Math.sin(a); e.VX = o.VX - w * (e.Y - o.Y); e.VY = o.VY + w * (e.X - o.X); } continue; }
        for (const b of this.big) if (!b.gone && Math.hypot(e.X - b.X, e.Y - b.Y) < b.R * (1 - 1e-9)) {
          if (e.veh && b.c.type !== 'star' && b.c.type !== 'hole') {
            const q = this.sight(e, b), v = e.veh, s = Rocketry.now(v), tilt = Math.abs(Math.atan2(Math.sin(e.th - Math.atan2(q.uy, q.ux)), Math.cos(e.th - Math.atan2(q.uy, q.ux)))), most = s.legs ? 9 : v.open === 1 && (s.capsule || s.chute) ? 14 : s.capsule ? 7 : 3; e.touch = q.gv;
            if (q.gv <= most && (tilt < 0.6 || v.open === 1)) { this.pad(e, b); e.landed = true; e.braking = false; e.burn = null; v.thr = 0; if (v.open === 1) v.open = 3; for (const o of v.st) o.lit = false; if (e.c.type === 'rocket' && !e.auto && e.p.pilot === 'orbit') e.landed = true; this.told(e, 'land'); this.h = 0; break; }
            this.lose(e, 'crash', b, q.gv); break;
          }
          e.hit = Math.hypot(e.VX - b.VX, e.VY - b.VY); e.down = { on: b, a: Math.atan2(e.Y - b.Y, e.X - b.X), t: this.t }; e.burn = null; e.phase = e.phase && 'down';
          if (e.c.type !== 'comet') { this.wrong(b.c.type === 'hole' ? `${e.c.name}: it fell into the black hole` : `${e.c.name}: it hit ${this.said(b.c)} at ${fmtQ(e.hit / 1000, 'km/s')}`, e); this.news = true; }
          break;
        }
      }
    }
    /** A rocket (or a piece of one) is lost. */
    lose(e, how, b = e.main, v = 0) {
      e.boom = { a: Math.atan2(e.Y - b.Y, e.X - b.X), r: Math.max(b.R, Math.hypot(e.X - b.X, e.Y - b.Y)), t: this.t, on: b, at: performance.now(), how, v, d: e.veh ? Rocketry.widest(e.veh) : 2, l: e.veh ? Rocketry.length(e.veh) : 4 }; e.hit = v; e.down = { on: b, a: Math.atan2(e.Y - b.Y, e.X - b.X), t: this.t }; e.phase = 'down'; e.burn = null; if (e.veh) e.veh.thr = 0; this.told(e, how); this.h = 0; if (e.c.type !== 'rocket') { e.gone = how === 'burn'; return; }
      this.wrong(how === 'burn' ? `${e.c.name}: it burned up in the air` : `${e.c.name}: it hit ${this.said(b.c)} at ${v < 1000 ? fmtQ(v, 'm/s') : fmtQ(v / 1000, 'km/s')}`, e); this.news = true;
    }
    said(c) { const n = bodyName(c); return WB.l10n ? WB.l10n.t(n) : n; }

    /* ----- dust: feels the bodies, not itself ----- */
    sow(e) {
      const p = e.p, on = this.nearestOf(e.c.x * this.unit, -e.c.y * this.unit, this.big), n = Math.round(p.n); if (!on) return;
      let s = 1234567 + e.c.x * 1009 + e.c.y * 9176; const rnd = () => { s = Math.sin(s * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
      const D = { e, on, n, x: new Float64Array(n), y: new Float64Array(n), vx: new Float64Array(n), vy: new Float64Array(n), tone: new Float32Array(n) };
      for (let i = 0; i < n; i++) {
        const r = Math.sqrt(p.r1 ** 2 + rnd() * (p.r2 ** 2 - p.r1 ** 2)) * this.unit, a = p.arc ? (p.mid + (rnd() - 0.5) * p.arc) * RAD : rnd() * 2 * Math.PI, v = Math.sqrt(on.mu / r) * (1 + (rnd() - 0.5) * p.wild * 0.4) * (p.dir === 'cw' ? -1 : 1), w = (rnd() - 0.5) * p.wild * 0.4 * Math.abs(v);
        D.x[i] = on.X + r * Math.cos(a); D.y[i] = on.Y + r * Math.sin(a); D.vx[i] = on.VX - v * Math.sin(a) + w * Math.cos(a); D.vy[i] = on.VY + v * Math.cos(a) + w * Math.sin(a); D.tone[i] = rnd();
      }
      D.fast = 2 * Math.PI * Math.sqrt((p.r1 * this.unit * 0.8) ** 3 / on.mu); e.D = D; this.dust.push(D);
    }
    drift(h) {
      const B = this.big.filter((b) => !b.gone), soft = B.map((b) => (b.R * 1) ** 2), nb = B.length, y0 = this.y0;
      for (const D of this.dust) {
        const k = Math.max(1, Math.min(200, Math.ceil(h / (D.fast / 50)))), d = h / k;
        for (let s = 0; s < k; s++) {
          const f = (s + 0.5) / k, bx = B.map((b) => y0[b.i * 4] + (b.X - y0[b.i * 4]) * f), by = B.map((b) => y0[b.i * 4 + 1] + (b.Y - y0[b.i * 4 + 1]) * f);
          for (let i = 0; i < D.n; i++) {
            let x = D.x[i] + (D.vx[i] * d) / 2, y = D.y[i] + (D.vy[i] * d) / 2, ax = 0, ay = 0;
            for (let j = 0; j < nb; j++) { const dx = bx[j] - x, dy = by[j] - y, r2 = Math.max(dx * dx + dy * dy, soft[j]), q = B[j].mu / (r2 * Math.sqrt(r2)); ax += dx * q; ay += dy * q; }
            D.vx[i] += ax * d; D.vy[i] += ay * d; D.x[i] = x + (D.vx[i] * d) / 2; D.y[i] = y + (D.vy[i] * d) / 2;
          }
        }
      }
    }

    /* ----- where things are on the board ----- */
    /** From metres to the board, as the chosen body sees it. */
    toBoard(x, y, f = this.frameOf, spin = this.spinTo) {
      if (!f) return [x / this.unit, -y / this.unit];
      let dx = x - f.X, dy = y - f.Y;
      if (spin) { const a = this.fa0 - Math.atan2(spin.Y - f.Y, spin.X - f.X), c = Math.cos(a), s = Math.sin(a); [dx, dy] = [c * dx - s * dy, s * dx + c * dy]; }
      return [(this.fx0 + dx) / this.unit, -(this.fy0 + dy) / this.unit];
    }
    place() {
      for (const e of this.move) e.P[0] = this.toBoard(e.X, e.Y);
      for (const e of this.of('dust')) if (e.D) { const o = e.D.on.into || e.D.on; e.P[0] = this.toBoard(o.X, o.Y); }
      for (const e of this.of('lagrange')) if (e.about) e.P[0] = this.toBoard(e.about.X, e.about.Y);
    }
    track() {
      if (!this.settings.trails) return;
      for (const e of this.move) {
        if (e.gone || e.down || e.phase === 'pad') continue;
        const h = e.i >= this.big.length && e.main ? Math.hypot(e.X - e.main.X, e.Y - e.main.Y) - e.main.R : 0, gap = e.i < this.big.length ? 0.12 : e.main && h < 0.02 * e.main.R ? clamp((0.05 * h) / this.unit, 2e-5, 0.003) : e.phase === 'up' ? 0.003 : 0.05;        // (low down a path is a small one: it needs its points close together)
        const add = (T, x, y) => { const n = T.length; if (n && Math.hypot(x - T[n - 2], y - T[n - 1]) < gap) return; T.push(x, y); const most = e.i < this.big.length ? 2400 : 16000; if (T.length > most) T.splice(0, most >> 3); };
        add(e.trail, ...this.toBoard(e.X, e.Y));
        if (this.seenBy) add(e.trail2 ||= [], ...(this.out ? this.toBoard(e.X, e.Y, ...this.seenBy) : this.toBoard(e.X, e.Y, null)));      // (and as it looks the other way: one may change over)
      }
    }
    copyState(o) {
      this.t = o.t; this.h = 0;
      const own = new Set(['id', 'c', 'def', 'p', 'world', 'main', 'todo']);
      for (const [id, e] of this.els) { const w = o.els.get(id); if (!w || w.X === undefined) continue; for (const k in w) if (!own.has(k)) e[k] = w[k]; for (const k of ['into']) if (w[k]) e[k] = this.els.get(w[k].id); if (w.veh) e.veh = Rocketry.clone(w.veh); if (w.keeps) e.keeps = { ...w.keeps, P: this.els.get(w.keeps.P.id), Q: this.els.get(w.keeps.Q.id) }; if (w.site) e.site = { ...w.site, on: this.els.get(w.site.on.id) }; e.see = null; e.shed = []; if (w.pad) e.pad = { ...w.pad, on: this.els.get(w.pad.on.id) }; if (w.down) e.down = { ...w.down, on: this.els.get(w.down.on.id) }; e.P = w.P.map((p) => p.slice()); }
      if (!this.scene.blind) { this.shedCount = o.shedCount; this.happened = o.happened; for (const d of o.shedding) { const n = { ...d, world: this, main: null, see: null, trail: d.trail, veh: Rocketry.clone(d.veh), P: d.P.map((p) => p.slice()) }; for (const k of ['pad', 'site', 'down']) if (n[k]) n[k] = { ...n[k], on: this.els.get(n[k].on.id) }; n.i = this.move.length; this.move.push(n); this.small.push(n); this.shedding.push(n); } }
      for (const D of this.dust) { const w = o.dust.find((q) => q.e.id === D.e.id && q.n === D.n); if (w) for (const k of ['x', 'y', 'vx', 'vy']) D[k] = w[k]; }
      for (const k of ['fx0', 'fy0', 'fa0']) if (o[k] !== undefined && o.settings.frame === this.settings.frame && o.settings.turn === this.settings.turn) this[k] = o[k];
      if (!!o.out !== this.out) for (const e of this.move) [e.trail, e.trail2] = [e.trail2 || [], e.trail];
      this.errors.push(...o.errors.filter((e) => e.places.length)); this.sort(); this.place();
    }

    /* ----- an orbit in numbers ----- */
    /** About the main body, as if only the two were there: { a, e, near, far (m, from its middle), T, r, v, w (which way its nearest point lies) }. */
    orbit(e) {
      const P = e.main; if (!P || e.gone) return null;
      const x = e.X - P.X, y = e.Y - P.Y, vx = e.VX - P.VX, vy = e.VY - P.VY, r = Math.hypot(x, y), v = Math.hypot(vx, vy), mu = P.mu + (e.mu || 0), h = x * vy - y * vx, k = v * v / 2 - mu / r, a = -mu / (2 * k);
      const ex = (vy * h) / mu - x / r, ey = (-vx * h) / mu - y / r, ec = Math.hypot(ex, ey);
      return { P, x, y, r, v, a, e: ec, near: k < 0 ? a * (1 - ec) : (h * h) / mu / (1 + ec), far: k < 0 ? a * (1 + ec) : Infinity, T: k < 0 ? 2 * Math.PI * Math.sqrt(a ** 3 / mu) : Infinity, w: Math.atan2(ey, ex), p: (h * h) / mu, h };
    }

    /* ----- what is still to come ----- */
    /** The paths ahead, worked out a little at a time. */
    look(ms) {
      if (!this.settings.paths || !this.small.length) return null;
      let A = this.ahead;
      if (!A) {
        const w = new SpaceWorld({ ...this.scene, blind: true, settings: { ...this.settings, trails: false } }); w.copyState(this); w.dust = []; w.errors = []; w.tol = 1e-8;
        for (const e of this.small) { const f = w.els.get(e.id); if (!f) continue; f.todo = e.todo ? e.todo.map((q) => ({ ...q })) : undefined; f.burn = e.burn && { ...e.burn }; if (f.veh && e.p.pilot === 'hand') { f.veh.thr = 0; f.turnTo = 0; for (const s of f.veh.st) if (s.boost) s.boost.on = false; } }
        let T = this.settings.ahead * DAY;
        if (!T) for (const e of this.small) {
          const o = this.orbit(e), pl = readPlan(e.p.plan); if (e.from) continue; if (e.veh && (e.phase === 'pad' || e.phase === 'up')) { T = Math.max(T, e.p.pilot === 'hand' ? 0 : 6500); continue; }
          if (!o) continue;
          let q = o.T < Infinity ? o.T * 1.02 : (6 * o.r) / o.v; const wait = pl.reduce((s, b) => s + (b.w === 't' ? b.v : 0), 0);
          if (pl.length) q = Math.max(q * 1.6 + wait, wait * 1.3); T = Math.max(T, q);
        }
        if (this.out && this.seenBy?.[1]) { const o = this.orbit(this.seenBy[1]); if (o?.T < T) T = o.T; }                    // (from outside, one time around says it all)
        A = this.ahead = { w, end: this.t + T, paths: new Map(), pts: 0, marks: [] };
        for (const e of w.small) A.paths.set(e.id, [w.toBoard(e.X, e.Y)]);
        const seen = new Map(w.small.map((e) => [e.id, e.next || 0]));
        w.onStep = () => {
          for (const e of w.small) {
            if (e.gone || e.from || !A.paths.has(e.id)) continue; const L = A.paths.get(e.id), q = w.toBoard(e.X, e.Y), l = L[L.length - 1];
            if ((e.next || 0) !== seen.get(e.id)) { seen.set(e.id, e.next); A.marks.push([...q, e.id]); }
            if (e.down) { if (!e.told) { e.told = true; L.push(q); A.marks.push([...q, e.id, 'x']); } continue; }
            if (Math.hypot(q[0] - l[0], q[1] - l[1]) > near_(e, w)) { L.push(q); A.pts++; }
          }
        };
      }
      const t0 = performance.now(), w = A.w; w.budget = 4;
      // (steps short enough for a smooth line)
      while (w.t < A.end && A.pts < 30000 && performance.now() - t0 < ms) {
        let d = Infinity; for (const e of w.small) if (!e.down && e.main && e.phase !== 'pad') d = Math.min(d, Math.max(0.2, (2 * near_(e, w) * w.unit) / (Math.hypot(e.VX - e.main.VX, e.VY - e.main.VY) || 1)), (0.03 * Math.hypot(e.X - e.main.X, e.Y - e.main.Y)) / (Math.hypot(e.VX - e.main.VX, e.VY - e.main.VY) || 1));
        if (d === Infinity) d = w.small.some((e) => e.phase === 'pad') ? 60 : A.end - w.t; if (!(w.advance(Math.min(A.end - w.t, Math.max(d, (A.end - this.t) / 1e5))) > 0)) break;
      }
      A.done = w.t >= A.end * (1 - 1e-12) || A.pts >= 30000;
      return A;
    }
    preview() { this.thumb = true; }
    /** What belongs into view besides the bodies: their orbits, and the way ahead. */
    bounds() {
      const X = [], Y = [], put = (x, y) => { X.push(x); Y.push(y); };
      if (this.settings.paths && !this.spinTo) for (const e of this.big) { if (e.gone || !e.main) continue; const o = this.orbit(e); if (!o || !(o.e < 0.999)) continue; for (let i = 0; i < 24; i++) { const f = (i / 24) * 2 * Math.PI, r = o.p / (1 + o.e * Math.cos(f)); put(...this.toBoard(o.P.X + r * Math.cos(f + o.w), o.P.Y + r * Math.sin(f + o.w))); } }
      const A = this.look(120); if (A) for (const L of A.paths.values()) { const q = Math.max(1, L.length >> 9); for (let i = 0; i < L.length; i += q) put(...L[i]); }
      if (!X.length) return null; const all = [...this.els.values()].map((e) => e.P[0]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), w = Math.max(...all.map((p) => Math.hypot(p[0] - all[0][0], p[1] - all[0][1])), 1) * 5;
      return [Math.max(x0, all[0][0] - w), Math.max(y0, all[0][1] - w), Math.min(x1, all[0][0] + w), Math.min(y1, all[0][1] + w)];      // (one that flies off for good doesn't push all else into a corner)
    }

    /* ----- drawing ----- */
    under(g, look) {
      const ctx = g.ctx, px = look.px, S = this.settings; ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const line = (P, col, w, a, dash) => { ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.strokeStyle = col; ctx.lineWidth = w * px; ctx.globalAlpha = a; ctx.setLineDash(dash ? dash.map((d) => d * px) : []); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; };
      // the orbits of the bodies, as they are at this moment
      if (S.paths && !this.spinTo) for (const e of this.big) {
        if (e.gone || !e.main) continue; const o = this.orbit(e); if (!o || !(o.e < 0.999) || !(o.a / this.unit < 1e6)) continue;
        const P = []; for (let i = 0; i <= 180; i++) { const f = (i / 180) * 2 * Math.PI, r = o.p / (1 + o.e * Math.cos(f)); P.push(this.toBoard(o.P.X + r * Math.cos(f + o.w), o.P.Y + r * Math.sin(f + o.w))); }
        line(P, g.muted, 1, 0.4);
      }
      // the dust
      for (const D of this.dust) {
        const col = TINTS[D.e.p.color] || g.muted, s = Math.max(1.3 * px, 0.035), v = look.view; ctx.fillStyle = col; ctx.globalAlpha = 0.75; ctx.beginPath();
        for (let i = 0; i < D.n; i++) { const [x, y] = this.toBoard(D.x[i], D.y[i]); if (x < v[0] || x > v[2] || y < v[1] || y > v[3]) continue; const q = s * (0.6 + 0.8 * D.tone[i]); ctx.rect(x - q / 2, y - q / 2, q, q); }
        ctx.fill(); ctx.globalAlpha = 1;
      }
      // the way ahead of the spacecraft
      const A = this.look(this.thumb ? 150 : 5);
      if (A) {
        for (const e of this.small) { const L = A.paths.get(e.id); if (L?.length > 1) line(L, colorOf(e, g), this.thumb ? 1.6 : 1.2, this.thumb ? 0.9 : 0.6, this.thumb ? null : [5, 4]); }
        for (const [x, y, id, bad] of A.marks) { const e = this.els.get(id), r = 3.5 * px; if (bad) { line([[x - r, y - r], [x + r, y + r]], '#ff3b30', 2, 1); line([[x - r, y + r], [x + r, y - r]], '#ff3b30', 2, 1); } else { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = g.bg; ctx.fill(); ctx.strokeStyle = colorOf(e, g); ctx.lineWidth = 1.5 * px; ctx.stroke(); } }
        if (!A.done && look.live) look.editor.dirty = true;
      }
      // the paths so far
      if (S.trails) for (const e of this.move) {
        const T = e.trail, n = T.length; if (n < 4) continue; const parts = e.i < this.big.length ? 6 : 1, col = colorOf(e, g);
        for (let k = 0; k < parts; k++) { const a = Math.floor(((n / 2) * k) / parts) * 2, b = Math.min(n, Math.floor(((n / 2) * (k + 1)) / parts) * 2 + 2); ctx.beginPath(); for (let i = a; i < b; i += 2) (i > a ? ctx.lineTo(T[i], T[i + 1]) : ctx.moveTo(T[i], T[i + 1])); if (k === parts - 1) ctx.lineTo(...e.P[0]); ctx.strokeStyle = col; ctx.lineWidth = (parts > 1 ? 1.4 : 1.8) * px; ctx.globalAlpha = parts > 1 ? (0.75 * (k + 1)) / parts : 0.95; ctx.stroke(); }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    over(g, look) {
      const px = look.px, on = look.live && !this.spinTo && this.settings.paths && this.move.find((e) => e.id === (this.settings.follow || window.app?.flight?.id) && e.i >= this.big.length), fd = window.app?.flight;
      if (on && fd && !on.gone && !on.down && on.phase !== 'pad' && on.main) {                  // (the highest and the lowest point of the one it is about, and when it is there)
        const o = this.orbit(on), P = on.main; if (o && o.e < 1) { fd.vel = [on.VX - P.VX, on.VY - P.VY]; const T = fd.when(o); for (const [k, r, s, m] of [[-1, o.far, '▲', T.far], [1, o.near, '▼', T.near]]) { if (r < P.R * 1.0001 || r > P.soi) continue; const [x, y] = this.toBoard(P.X + k * r * Math.cos(o.w), P.Y + k * r * Math.sin(o.w)), [cx, cy] = P.P[0], d = Math.hypot(x - cx, y - cy) || 1; if (d < 30 * px || Math.abs(o.far - o.near) < 0.004 * o.far) continue; disc(g, x, y, 4 * px, '#2f9bff', '#ffffff'); g.text(`${s} ${fd.long(r - P.R)} · ${fd.clock(m)}`, x + ((x - cx) / d) * 20 * px, y + ((y - cy) / d) * 16 * px, { size: 12 * px, color: g.fg }); } }
      }
      for (const e of this.move) {
        if (e.gone || e.t0 !== undefined && e.p.start !== 'speed') continue;
        if (this.t === 0 && e.p.start === 'speed' && look.live) { const [x, y] = aimOf(e.c, this); arrow(g, e.P[0], [x, y], '#30b553', 1.4); }
      }
      for (const d of this.shedding) if (!d.gone && !(d.down && this.t - d.down.t > 600)) { const [x, y] = d.P[0], s = 3 * px; g.ctx.fillStyle = TINTS[d.p.color] || g.muted; g.ctx.fillRect(x - s / 2, y - s / 2, s, s); }
      if (this.settings.pulls && this.t >= 0) for (const e of this.move) {
        if (e.gone || e.down) continue; let ax = 0, ay = 0; for (const b of this.big) if (b !== e && !b.gone) { const dx = b.X - e.X, dy = b.Y - e.Y, r = Math.hypot(dx, dy) || 1, f = b.mu / r ** 3; ax += f * dx; ay += f * dy; }
        const a = Math.hypot(ax, ay), o = this.orbit(e), v = o ? o.v : Math.hypot(e.VX, e.VY); if (!a) continue;
        const [x, y] = e.P[0], q = (vx, vy, l, col) => { const [x2, y2] = this.toBoard(e.X + (vx / Math.hypot(vx, vy)) * l * this.unit, e.Y + (vy / Math.hypot(vx, vy)) * l * this.unit); arrow(g, [x, y], [x2, y2], col, 1.2); };
        q(ax, ay, 1.6, '#ff9500'); if (o && v > 0) q(e.VX - o.P.VX, e.VY - o.P.VY, clamp(1.8 * v / (e.vc || v), 0.7, 5), '#30b553');
      }
    }
  }
  /** How far apart (on the board) the points of a path ahead are: close together near the ground, where a whole hop is short. */
  const near_ = (e, w) => (e.main ? clamp((0.1 * (Math.hypot(e.X - e.main.X, e.Y - e.main.Y) - e.main.R)) / w.unit, 2e-5, 0.03) : 0.03);
  const colorOf = (e, g) => (e.color === '#111114' ? g.muted : e.color || TINTS[e.p.color] || g.on);
  /** Where the arrow of a starting speed ends. */
  const aimOf = (c, w) => { const e = w?.els.get(c.id), k = (3.5 * c.props.v * 1000) / (e?.vc || 1e4), a = c.props.way * RAD; return [c.x + Math.max(0.6, k) * Math.cos(a), c.y - Math.max(0.6, k) * Math.sin(a)]; };

  /* ================= the parts ================= */
  const CATS = ['Stars and planets', 'Spacecraft', 'Notes'];
  const KMS = (key, label, d, o = {}) => ({ key, label, unit: 'km/s', def: d, ...o });
  const START = (d = 'orbit', more = []) => [
    { key: 'start', label: 'Starts', type: 'select', options: ['orbit', 'speed', ...more, 'still'], names: { orbit: 'In orbit', speed: 'With its own speed', along: 'Along with a planet', still: 'At rest' }, def: d, tip: 'In orbit: around the body whose pull rules there. The speed is worked out' },
    { key: 'e', label: 'Eccentricity', type: 'range', plain: true, def: 0, min: 0, max: 0.98, step: 0.01, when: (p) => p.start === 'orbit', tip: '0: a circle' },
    { key: 'at', label: 'Now at its', type: 'select', options: ['near', 'far'], names: { near: 'Nearest point', far: 'Farthest point' }, def: 'near', when: (p) => p.start === 'orbit' && p.e > 0 },
    { key: 'dir', label: 'Goes round', type: 'select', options: ['ccw', 'cw'], names: { ccw: 'Anticlockwise', cw: 'Clockwise' }, def: 'ccw', when: (p) => p.start === 'orbit' },
    KMS('v', 'Speed', 1, { min: 0, max: 299792, when: (p) => p.start === 'speed', tip: 'Against the body whose pull rules there' }), { key: 'way', label: 'Direction', unit: '°', def: 90, min: -360, max: 360, when: (p) => p.start === 'speed', tip: 'From the right, anticlockwise' },
  ];
  const own = (p) => p.which === 'own', km = (v) => v / 1000;
  const ORBIT = [
    { key: 'd', label: 'Distance', unit: 'km', get: (e, w) => { const o = w.orbit(e); return o ? km(o.r) : NaN; } },
    { key: 'v', label: 'Speed', unit: 'km/s', get: (e, w) => { const o = w.orbit(e); return o ? km(o.v) : km(Math.hypot(e.VX || 0, e.VY || 0)); } },
    { key: 'T', label: 'Period', unit: 'dur', get: (e, w) => w.orbit(e)?.T ?? NaN },
    { key: 'near', label: 'Nearest', unit: 'km', get: (e, w) => km(w.orbit(e)?.near ?? NaN) }, { key: 'far', label: 'Farthest', unit: 'km', get: (e, w) => km(w.orbit(e)?.far ?? NaN) },
    { key: 'e', label: 'Eccentricity', unit: '', get: (e, w) => w.orbit(e)?.e ?? NaN },
  ];
  const HIGH = [
    { key: 'h', label: 'Height', unit: 'km', get: (e, w) => { const o = w.orbit(e); return o ? Math.max(0, km(o.r - o.P.R)) : NaN; } }, ORBIT[1],
    { key: 'vs', label: 'Speed against the star', unit: 'km/s', get: (e, w) => { const s = w.big.filter((b) => !b.gone).sort((a, b) => b.m - a.m)[0]; return s ? km(Math.hypot(e.VX - s.VX, e.VY - s.VY)) : NaN; } },
    { key: 'near', label: 'Lowest height', unit: 'km', get: (e, w) => { const o = w.orbit(e); return o ? km(o.near - o.P.R) : NaN; } }, { key: 'far', label: 'Greatest height', unit: 'km', get: (e, w) => { const o = w.orbit(e); return o ? km(o.far - o.P.R) : NaN; } },
    ORBIT[2], ORBIT[5], { key: 'dv', label: 'Speed change used', unit: 'km/s', get: (e) => km(e.dv || 0) },
  ];
  const unitNow = () => LabWorld.drawn?.settings.unit || window.app?.scene?.settings?.unit || 1e6;
  const px = (g) => { const m = g.ctx.getTransform(); return Math.hypot(m.a, m.b) || 24; };
  /** A size on the board that stays within reach of the eye: smaller when zoomed in, larger when far out. */
  const seen = (r, g) => Math.max(Math.min(r, (r * 26) / px(g)), (r * 11) / px(g));
  const realR = (c, el) => ((el?.R ?? bodyOf(c).R) / (el?.world.unit || unitNow()));
  /** How big it is drawn: as it is, but never too small to see. */
  const shownR = (c, el, g, least) => Math.max(c.id === '_icon' ? least * 2 : realR(c, el), g ? seen(least, g) : least);
  const lit = (el) => { if (!el) return null; const s = el.world.big.filter((b) => b.c.type === 'star' && !b.gone).sort((a, b) => b.m - a.m)[0]; return s && s !== el ? Math.atan2(-(s.Y - el.Y), s.X - el.X) - (el.world.spinTo ? 0 : 0) : null; };
  const body = (d, least) => def({
    cat: CATS[0], kind: 'space', words: true, least, box: (c, P) => boxAround([P[0]], shownR(c, window.app?.world?.els?.get?.(c.id), null, least)),
    hit: (c, P, x, y, t) => dist2(P[0], [x, y]) <= Math.max(realR(c), least) + t * 0.7, round: false, label: (c) => bodyName(c), measures: ORBIT, grips: aimGrip, ...d,
  });
  function aimGrip(c, app) {
    if (c.props.start !== 'speed' || !app.atStart) return [];
    const [x, y] = aimOf(c, app.world);
    return [{ x, y, kind: 'aim', move(o, wx, wy, free, a) { const e = a.world?.els.get(o.id), d = Math.hypot(wx - o.x, wy - o.y), v = (d / 3.5) * (e?.vc || 1e4) / 1000, w = Math.atan2(-(wy - o.y), wx - o.x) / RAD; o.props.v = free ? v : +v.toPrecision(3); o.props.way = Math.round(free ? w * 10 : w) / (free ? 10 : 1); } }];
  }
  const disc = (g, x, y, r, col, line) => { const c = g.ctx; c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fillStyle = col; c.fill(); if (line) { c.strokeStyle = line; c.lineWidth = Math.min(g.lw, r * 0.25); c.stroke(); } };
  function drawBody(g, c, P, el) {
    const [x, y] = P[0], ctx = g.ctx; if (el?.gone) return;
    const b = el?.R ? el : bodyOf(c), d = TYPES[c.type], r = shownR(c, el, g, d.least), col = b.color, own = c.props.which;
    ctx.save();
    if (b.rho && r * 1 === realR(c, el)) { const h = (b.H * 9) / (el?.world.unit || unitNow()), q = ctx.createRadialGradient(x, y, r, x, y, r + h); q.addColorStop(0, mixA(col, 0.45)); q.addColorStop(1, mixA(col, 0)); ctx.beginPath(); ctx.arc(x, y, r + h, 0, 7); ctx.fillStyle = q; ctx.fill(); }
    if (own === 'saturn' && !el?.world.dust.some((D) => D.on === el)) { ctx.beginPath(); ctx.arc(x, y, r * 1.95, 0, 2 * Math.PI); ctx.moveTo(x + r * 1.35, y); ctx.arc(x, y, r * 1.35, 0, 2 * Math.PI, true); ctx.fillStyle = mixA(col, 0.5); ctx.fill('evenodd'); }
    disc(g, x, y, r, col);
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
    const day = el && b.day ? el.pad0 ?? 0 : 0, turn = el && b.day ? -(2 * Math.PI * el.world.t) / b.day : 0;
    // what shows how it turns: a few patches, seen from above its pole
    if (c.type !== 'hole') { ctx.fillStyle = own === 'earth' ? '#4f9e5a' : 'rgba(0,0,0,0.13)'; for (const [a, q, s] of [[0.3 + day, 0.62, 0.34], [2.2, 0.55, 0.28], [3.9, 0.7, 0.4], [5.1, 0.35, 0.2]]) { ctx.beginPath(); ctx.ellipse(x + Math.cos(a + turn) * q * r, y + Math.sin(a + turn) * q * r, s * r, s * r * 0.62, a + turn + 1.2, 0, 7); ctx.fill(); } if (own === 'earth' || own === 'mars') { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(x, y, r * 0.16, 0, 7); ctx.fill(); } }
    const a = lit(el); if (a !== null) { ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.beginPath(); ctx.arc(x, y, r * 1.02, a + Math.PI / 2, a - Math.PI / 2); ctx.fill(); }
    ctx.restore();
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.strokeStyle = g.sel ? g.on : mixA('#000000', 0.25); ctx.lineWidth = g.sel ? g.lw : Math.min(g.lw * 0.6, r * 0.1); ctx.stroke();
  }
  const mixA = (hex, a) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };
  const OWN = (M, R, unit) => [{ key: 'M', label: 'Mass', unit, def: M, min: 1e-12, max: 1e14, when: own }, { key: 'R', label: 'Radius', unit: 'km', def: R, min: 1e-3, max: 1e10, when: own }, { key: 'color', label: 'Color', type: 'color', def: 'Grey', when: own }];
  const WHICH = (T, d) => ({ key: 'which', label: 'Which', type: 'select', options: Object.keys(T), names: names(T), def: d });
  const TURNS = [{ key: 'day', label: 'Turns once in', unit: 'h', def: 24, min: -1e6, max: 1e6, when: own, tip: '0: it does not turn' }, { key: 'rho', label: 'Air at the ground', unit: 'kg/m³', def: 0, min: 0, max: 200, when: own, tip: '0: no air' }, { key: 'H', label: 'Scale height of the air', unit: 'km', def: 8, min: 0.5, max: 500, when: (p) => own(p) && p.rho > 0, tip: 'How much higher the air is e times thinner' }];
  body({ type: 'star', name: 'Star', prefix: 'S', desc: 'The Sun, or another star', props: [WHICH(STARS, 'sun'), ...OWN(1, 695700, 'M☉'), ...START()],
    draw(g, c, P, el) {
      if (el?.gone) return; const [x, y] = P[0], b = el?.R ? el : bodyOf(c), r = shownR(c, el, g, 0.7), ctx = g.ctx, q = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 2.4); q.addColorStop(0, mixA(b.color, 0.6)); q.addColorStop(1, mixA(b.color, 0));
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, 7); ctx.fillStyle = q; ctx.fill(); ctx.restore(); disc(g, x, y, r, b.color, g.sel ? g.on : mixA('#a05a00', 0.35));
    } }, 0.7);
  body({ type: 'planet', name: 'Planet', prefix: 'P', desc: 'Mercury to Pluto, or one of your own', props: [WHICH(PLANETS, 'earth'), ...OWN(1, 6371, 'M⊕'), ...TURNS, ...START()], draw: drawBody }, 0.42);
  body({ type: 'moon', name: 'Moon', prefix: 'M', desc: 'The Moon, Io, Titan… or one of your own', props: [WHICH(MOONS, 'moon'), ...OWN(0.0123, 1737, 'M⊕'), ...TURNS, ...START()], draw: drawBody }, 0.27);
  body({ type: 'hole', name: 'Black hole', prefix: 'H', desc: 'Nothing comes back from inside its horizon', props: [{ key: 'M', label: 'Mass', unit: 'M☉', def: 10, min: 0.01, max: 1e13 }, ...START()],
    draw(g, c, P, el) { if (el?.gone) return; const [x, y] = P[0], r = shownR(c, el, g, 0.5), ctx = g.ctx; for (const [k, a] of [[2.1, 0.25], [1.65, 0.55], [1.3, 0.9]]) { ctx.beginPath(); ctx.arc(x, y, r * k, 0, 7); ctx.strokeStyle = mixA('#ff9f0a', a); ctx.lineWidth = r * 0.2; ctx.stroke(); } disc(g, x, y, r, '#000000', g.sel ? g.on : '#3a3a3c'); } }, 0.5);
  const crowd = () => (window.app?.world?.small?.length || 0) > 8;             // (too many to name each)
  const small = (d) => def({ kind: 'space', round: true, grips: aimGrip, label: (c) => (crowd() ? '' : c.name || ''), box: (c, P) => boxAround([P[0]], 0.42), hit: (c, P, x, y, t) => dist2(P[0], [x, y]) <= 0.35 + t * 0.7, ...d });
  small({ type: 'comet', cat: CATS[0], name: 'Comet', prefix: 'C', desc: 'A lump of ice and dust: its tail points away from the star', props: [{ key: 'tail', label: 'Tail', type: 'bool', def: true, tip: 'Without it: an asteroid' }, ...START('orbit').map((p) => (p.key === 'e' ? { ...p, def: 0.8 } : p.key === 'at' ? { ...p, def: 'far' } : p)), { key: 'color', label: 'Color', type: 'color', def: 'Teal' }], measures: ORBIT,
    draw(g, c, P, el) {
      const [x, y] = P[0], col = TINTS[c.props.color], ctx = g.ctx; if (el?.down) return;
      if (c.props.tail) { let a = Math.PI, l = 1.6; if (el) { const s = el.world.big.filter((b) => b.c.type === 'star' && !b.gone)[0]; if (s) { const [sx, sy] = s.P[0], d = Math.hypot(el.X - s.X, el.Y - s.Y); a = Math.atan2(y - sy, x - sx); l = clamp(1.5 * (AU / d) ** 1.1 * 1.6, 0, 6); } else l = 0; } if (l > 0.05) { const q = ctx.createLinearGradient(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l); q.addColorStop(0, mixA(col, 0.8)); q.addColorStop(1, mixA(col, 0)); ctx.beginPath(); ctx.moveTo(x - Math.sin(a) * 0.12, y + Math.cos(a) * 0.12); ctx.lineTo(x + Math.cos(a - 0.09) * l, y + Math.sin(a - 0.09) * l); ctx.lineTo(x + Math.cos(a + 0.09) * l, y + Math.sin(a + 0.09) * l); ctx.lineTo(x + Math.sin(a) * 0.12, y - Math.cos(a) * 0.12); ctx.fillStyle = q; ctx.fill(); } }
      disc(g, x, y, seen(0.2, g), g.sel ? g.on : col, g.fg);
    } });
  def({ type: 'dust', cat: CATS[0], kind: 'space', name: 'Ring of dust', prefix: 'D', desc: 'Up to 4000 grains, asteroids or stars around a body: they feel its pull, and that of everything else', props: [
    { key: 'n', label: 'How many', type: 'int', def: 800, min: 10, max: 4000 }, { key: 'r1', def: 3, min: 0.05, max: 1e4, hidden: true }, { key: 'r2', def: 5, min: 0.1, max: 1e4, hidden: true }, { key: 'wild', label: 'Disorder', type: 'range', def: 0.05, min: 0, max: 1, step: 0.01 },
    { key: 'arc', label: 'Only an arc of', unit: '°', def: 0, min: 0, max: 360, tip: '0: all the way round' }, { key: 'mid', label: 'Its middle at', unit: '°', def: 0, min: -360, max: 360, when: (p) => p.arc > 0 }, START()[3], { key: 'color', label: 'Color', type: 'color', def: 'Grey' }].map((p) => (p.key === 'dir' ? { ...p, when: undefined } : p)),
    core: (c, P) => boxAround([P[0]], c.props.r2), box: (c, P) => boxAround([P[0]], c.props.r2), hit: (c, P, x, y, t) => { const d = dist2(P[0], [x, y]); return d >= c.props.r1 - t && d <= c.props.r2 + t; },
    grips: (c) => ['r1', 'r2'].map((k) => ({ x: c.x + c.props[k], y: c.y, kind: 'ring', move(o, wx, wy, free) { const d = Math.hypot(wx - o.x, wy - o.y), v = free ? Math.round(d * 100) / 100 : Math.max(0.5, Math.round(d * 2) / 2); o.props[k] = k === 'r1' ? Math.min(v, o.props.r2 - 0.05) : Math.max(v, o.props.r1 + 0.05); } })),
    inspect(app, s, c) { for (const [k, l] of [['r1', 'Inner radius'], ['r2', 'Outer radius']]) app.row(s, l, app.numberInput((c.props[k] * app.scene.settings.unit) / 1000, 'km', (v) => { c.props[k] = clamp((v * 1000) / app.scene.settings.unit, 0.05, 1e4); if (c.props.r2 <= c.props.r1) c.props.r2 = c.props.r1 * 1.1; app.commit(); }, { min: 0 })); },
    draw(g, c, P, el) { const [x, y] = P[0], ctx = g.ctx; if (el && !(g.sel)) return; ctx.save(); if (!el) { ctx.fillStyle = TINTS[c.props.color]; for (let i = 0; i < 90; i++) { const a = i * 2.39996, r = c.props.r1 + ((i * 0.618) % 1) * (c.props.r2 - c.props.r1); ctx.fillRect(x + Math.cos(a) * r - 0.05, y + Math.sin(a) * r - 0.05, 0.12, 0.12); } } else { ctx.setLineDash([0.2, 0.2]); for (const k of ['r1', 'r2']) { ctx.beginPath(); ctx.arc(x, y, c.props[k], 0, 7); ctx.strokeStyle = g.on; ctx.lineWidth = g.lw * 0.6; ctx.stroke(); } } ctx.restore(); } });

  const nowHow = (app, c) => app.net?.els.get(c.id);
  /** The list of a spacecraft's burns in the inspector, and what plans them. */
  function planRows(app, host, c) {
    const s = app.section(host.parentNode, 'Burns'), list = readPlan(c.props.plan), save = () => { c.props.plan = writePlan(list); app.commit(); app.refreshInspector(true); };
    const bodies = app.scene.components.filter((o) => MASSIVE.has(o.type)).map((o) => ({ value: o.id, label: bodyName(o) + (o.name ? ` (${o.name})` : '') }));
    list.forEach((b, i) => {
      const box = document.createElement('div'); box.className = 'burn'; s.appendChild(box);
      const head = document.createElement('div'); head.className = 'burn-head'; head.innerHTML = `<b>${i + 1}</b>`; const x = document.createElement('button'); x.className = 'ibtn'; x.title = 'Delete'; x.innerHTML = ICONS.close; x.onclick = () => { list.splice(i, 1); save(); }; head.appendChild(x); box.appendChild(head);
      app.row(box, 'When', app.dropdown(Object.entries(WHEN).filter(([k]) => k !== 'ahead' || bodies.length > 1).map(([value, label]) => ({ value, label })), b.w, (v) => { b.w = v; if (v === 'ahead' && !b.of) b.of = bodies[bodies.length - 1].value; save(); }));
      if (b.w === 'ahead') app.row(box, 'Body', app.dropdown(bodies, bodies.find((q) => q.value === b.of) ? b.of : app.scene.components.find((o) => o.name === b.of)?.id || '', (v) => { b.of = v; save(); }));
      if (b.w === 't') app.row(box, i ? 'After the last one' : 'After', app.numberInput(b.v / 3600, 'h', (v) => { b.v = v * 3600; save(); }, { min: 0 }));
      if (b.w === 'h') app.row(box, 'Height', app.numberInput(b.v, 'km', (v) => { b.v = v; save(); }, { min: 0 }));
      if (b.w === 'ahead') app.row(box, 'Ahead by', app.numberInput(b.v, '°', (v) => { b.v = v; save(); }, { min: -360, max: 360 }));
      app.row(box, 'Which way', app.dropdown(Object.entries(WAY).map(([value, label]) => ({ value, label })), b.d, (v) => { b.d = v; save(); }));
      if (b.d !== 'c') app.row(box, 'Speed change', app.numberInput(b.dv, 'km/s', (v) => { b.dv = v; save(); }, { min: 0, max: 1000 }));
    });
    app.actions(host.parentNode, [['enter', 'Add a burn', () => { list.push(list.length ? { w: 'far', v: 0, d: 'c', dv: 0, of: '' } : { w: 't', v: 0, d: 'f', dv: 0.5, of: '' }); save(); }, 'wide'], ['enter', 'Transfer to a height…', async () => {
      const e = nowHow(app, c), o = e && app.world.orbit(e); if (!o) { app.toast('It must be in orbit around something first'); return; }
      const t = await app.ask('To which height above the ground? (km)', { ok: 'Plan it', input: String(Math.round((o.r - o.P.R) / 1000) * 2) }), h = typeof t === 'string' ? parseQ(t, 'km') : NaN; if (!(h > 0)) return;
      const r1 = o.r, r2 = o.P.R + h * 1000, mu = o.P.mu, dv = (Math.sqrt((2 * mu * r2) / (r1 * (r1 + r2))) - o.v) / 1000; list.length = 0;
      list.push({ w: 't', v: 0, d: dv < 0 ? 'b' : 'f', dv: Math.abs(dv), of: '' }, { w: r2 > r1 ? 'far' : 'near', v: 0, d: 'c', dv: 0, of: '' }); save();
    }, 'wide'], ...(bodies.length > 1 ? [['enter', 'Transfer to a body…', async () => {
      const e = nowHow(app, c), w = app.world; if (!e?.main) return;
      const P = e.main, kids = w.big.filter((b) => b.main === P && !b.gone), aunts = P.main ? w.big.filter((b) => b.main === P.main && b !== P && !b.gone) : [], pick = [...kids, ...aunts]; if (!pick.length) { app.toast('There is no other body here to go to'); return; }
      const id = pick.length === 1 ? pick[0].id : await app.ask('To which body?', { ok: null, list: pick.map((b) => ({ value: b.id, label: bodyName(b.c), say: b.c.name || '' })) }), T = pick.find((b) => b.id === id); if (!T) return;
      const Q = T.main, r2 = Math.hypot(T.X - Q.X, T.Y - Q.Y), from = Q === P ? e : P, r1 = Math.hypot(from.X - Q.X, from.Y - Q.Y), a = (r1 + r2) / 2, v1 = Math.sqrt(Q.mu / r1), vt = Math.sqrt(Q.mu * (2 / r1 - 1 / a)), ang = 180 * (1 - Math.sqrt(((r1 + r2) / (2 * r2)) ** 3));
      let dv = vt - v1; if (Q !== P) { const r = Math.hypot(e.X - P.X, e.Y - P.Y); dv = Math.sqrt(dv * dv + (2 * P.mu) / r) - Math.sqrt(P.mu / r); }
      list.length = 0; list.push({ w: 'ahead', v: +ang.toFixed(2), d: dv < 0 ? 'b' : 'f', dv: Math.abs(dv) / 1000, of: T.id }); save(); app.toast('It leaves when the body is in the right place. Adjust the angle and the speed until the dashed path meets it', '', null, 8000);
    }, 'wide']] : [])]);
    if (app.world?.t > 0) { const e = nowHow(app, c), v = e?.main ? Math.hypot(e.VX - e.main.VX, e.VY - e.main.VY) : 1000; app.section(host.parentNode, 'Steer it now'); app.actions(host.parentNode, [['f', 'Forward'], ['b', 'Backward'], ['o', 'Outward'], ['i', 'Inward']].map(([d, l]) => ['enter', l, () => { const q = nowHow(app, c); app.world.kick(q, d, v * 0.01); app.editor.dirty = true; }])); }
  }
  small({ type: 'craft', cat: CATS[1], name: 'Spacecraft', prefix: 'K', desc: 'Flies where gravity and its burns take it: plan them, and see its way ahead', props: [
    ...START('orbit', ['along']), { key: 'keep', label: 'Holds its place', type: 'bool', def: false, when: (p) => p.start === 'along', tip: 'With tiny pushes, as real spacecraft at these points do' }, { key: 'plan', def: '', type: 'multiline', hidden: true, label: 'Burns', tip: 'WHEN [VALUE] WAY [km/s]; …' },
    { key: 'ideal', label: 'Endless fuel', type: 'bool', def: true }, { key: 'dry', label: 'Empty mass', unit: 't', def: 5, min: 1e-3, max: 1e6, when: (p) => !p.ideal }, { key: 'fuel', label: 'Fuel', unit: 't', def: 10, min: 0, max: 1e7, when: (p) => !p.ideal }, { key: 'isp', label: 'Specific impulse', unit: 's', def: 320, min: 10, max: 1e5, when: (p) => !p.ideal, tip: 'How well the engine uses its fuel: 300 s for a chemical one, 3000 s for an ion engine' },
    { key: 'thrust', label: 'Thrust', unit: 'kN', def: 0, min: 0, max: 1e6, tip: '0: burns are done at once' }, { key: 'am', label: 'Air resistance (area to mass)', unit: 'm²/kg', def: 0.005, min: 0, max: 100 }, { key: 'color', label: 'Color', type: 'color', def: 'Red' }],
    measures: [...HIGH, { key: 'fuel', label: 'Fuel left', unit: 't', get: (e) => (e.p.ideal ? NaN : e.left ?? e.p.fuel) }, { key: 'nudge', label: 'Push to hold its place', unit: 'm/s²', get: (e) => (e.keeps ? e.nudge || 0 : NaN) }],
    inspect(app, s, c) { app.actions(s.parentNode, [['enter', 'Fly along', () => app.flight.open(c.id), 'wide']]); planRows(app, s, c); },
    draw(g, c, P, el) {
      const [x, y] = P[0], ctx = g.ctx, r = seen(0.36, g), col = TINTS[c.props.color] || g.fg; let a = 0; if (el?.main) { const w = el.world, [x1, y1] = w.toBoard(el.X + (el.VX - (w.frameOf || el.main).VX) , el.Y + (el.VY - (w.frameOf || el.main).VY)), [x0, y0] = w.toBoard(el.X, el.Y); if (x1 !== x0 || y1 !== y0) a = Math.atan2(y1 - y0, x1 - x0); }
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); const lw = Math.min(g.lw, r * 0.25);
      if (el && (el.burn || (el.flash !== undefined && el.world.t - el.flash < (el.world.settings.rate || 1) * 0.35 && el.world.t > 0))) { ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.3); ctx.lineTo(-r * 2.1, 0); ctx.lineTo(-r * 0.7, r * 0.3); ctx.fillStyle = '#ff9f0a'; ctx.fill(); }
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.rect(-r * 0.28, s > 0 ? r * 0.36 : -r * 1.16, r * 0.56, r * 0.8); ctx.fillStyle = '#0a84ff'; ctx.fill(); ctx.strokeStyle = g.fg; ctx.lineWidth = lw; ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(r, 0); ctx.quadraticCurveTo(r * 0.6, -r * 0.42, -r * 0.7, -r * 0.42); ctx.lineTo(-r * 0.7, r * 0.42); ctx.quadraticCurveTo(r * 0.6, r * 0.42, r, 0); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = g.fg; ctx.lineWidth = lw; ctx.stroke(); ctx.restore();
    } });
  const PILOT = { orbit: 'Flies itself into orbit', land: 'Comes down and lands', hand: 'You fly it' }, hand = (p) => p.pilot === 'hand', up = (p) => p.pilot === 'orbit' && p.start === 'ground';
  small({ type: 'rocket', cat: CATS[1], name: 'Rocket', prefix: 'R', desc: 'Built from parts, with stages that separate. It flies itself into orbit, or you fly it', props: [
    { key: 'which', label: 'Design', type: 'select', options: [...Object.keys(Rocketry.PRESETS), 'own'], names: { ...Object.fromEntries(Object.entries(Rocketry.PRESETS).map(([k, v]) => [k, v[0]])), own: 'Your own' }, def: 'two' }, { key: 'design', type: 'multiline', def: Rocketry.PRESETS.two[1], hidden: true, label: 'Its parts, from the top down' },
    { key: 'pilot', label: 'Pilot', type: 'select', options: ['orbit', 'hand', 'land'], names: PILOT, def: 'orbit' }, { key: 'h', label: 'Orbit at', unit: 'km', def: 250, min: 5, max: 2e6, when: up }, { key: 'wait', label: 'Starts after', unit: 'min', def: 0, min: 0, max: 1e7, when: up }, { key: 'self', label: 'Drops empty stages by itself', type: 'bool', def: true, when: hand },
    ...START('ground').map((p) => (p.key === 'start' ? { ...p, options: ['ground', 'orbit', 'speed'], names: { ...p.names, ground: 'On the ground' }, tip: 'On the ground of the nearest body, or already up there' } : p.key === 'dir' ? { ...p, when: (q) => q.start !== 'speed' } : p)),
    { key: 'plan', def: '', type: 'multiline', hidden: true, label: 'Burns once in orbit', tip: 'WHEN [VALUE] WAY [km/s]; …' }, { key: 'color', label: 'Color', type: 'color', def: 'Orange' }],
    measures: [...HIGH, { key: 'm', label: 'Mass', unit: 't', get: (e, w) => w.massOf(e) / 1000 }, { key: 'fuel', label: 'Fuel in this stage', unit: '%', get: (e) => { const s = Rocketry.now(e.veh); return s?.cap ? (100 * s.fuel) / s.cap : NaN; } }, { key: 'g', label: 'Felt acceleration', unit: 'm/s²', get: (e) => (e.phase === 'pad' && e.main ? e.main.mu / e.main.R ** 2 : e.felt || 0) }, { key: 'q', label: 'Air pressure on its nose', unit: 'Pa', get: (e) => e.q || 0 }],
    inspect(app, s, c) { app.actions(s.parentNode, [['enter', 'Build it…', () => app.flight.workshop(c), 'wide'], ['enter', 'Fly along', () => app.flight.open(c.id), 'wide']]); planRows(app, s, c); },
    draw(g, c, P, el) {
      const [x, y] = P[0], ctx = g.ctx, z = px(g), v = el?.veh || Rocketry.build(Rocketry.read(c.id === '_icon' ? 'cone d=3.7; tank d=3.7 f=50; sep; tank d=3.7 f=60; engine; fins' : Rocketry.design(c.props))), L = Rocketry.length(v), big = seen(1.5, g), k = big / Math.max(L, 12); if (el?.down) return;       // (as tall as it can be seen)
      let a = -Math.PI / 2; if (el?.main) { const w = el.world, [x0, y0] = w.toBoard(el.X, el.Y), u = w.unit, [x1, y1] = w.toBoard(el.X + Math.cos(el.th) * u, el.Y + Math.sin(el.th) * u); a = Math.atan2(y1 - y0, x1 - x0); }
      ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 2); ctx.scale(k, -k); if (el && el.phase !== 'pad') ctx.translate(0, -L / 2); Rocketry.draw(ctx, v, { px: 1 / (z * k), color: g.sel ? g.on : TINTS[c.props.color], pr: el?.see?.pr ?? 1, legs: el?.phase === 'pad' || !el, chute: 0.6 }); ctx.restore();
    } });
  /** Where a set of Lagrange points was last drawn: its marks and their names. */
  const marksOf = new WeakMap();
  def({ type: 'lagrange', cat: CATS[2], kind: 'space', small: true, name: 'Lagrange points', prefix: 'LP', desc: 'Marks the five points that go round along with a planet or moon, and shows the landscape that makes them', props: [{ key: 'land', label: 'Show the landscape', type: 'bool', def: true, tip: 'Of pull and swing together, as one who goes round with them feels it: blue is a valley, orange a hill' }], still: true, box: (c, P) => boxAround([P[0]], 0.6), hit: (c, P, x, y, t) => (marksOf.get(c) || [[...P[0], 0.5]]).some(([a, b, r]) => Math.hypot(a - x, b - y) <= r + t),
    draw(g, c, P, el) {
      if (c.id !== '_icon') marksOf.set(c, [[...P[0], 0.3]]);
      const b = el?.about, col = g.sel ? g.on : TINTS.Green, mark = (x, y, t) => { const s = seen(0.25, g); if (t && c.id !== '_icon') marksOf.get(c).push([x, y, s * 1.4], [x, y - s - seen(0.5, g), seen(0.5, g)]); g.line(x - s, y, x + s, y, col); g.line(x, y - s, x, y + s, col); if (t) g.text(t, x, y - s - seen(0.5, g), { size: Math.max(Math.min(0.7, 13 / px(g)), 10 / px(g)), color: col }); };
      if (!b?.main) { const [x, y] = P[0]; g.circle(x, y, 0.18, col); mark(x - 0.5, y, ''); mark(x + 0.5, y, ''); mark(x, y - 0.45, ''); return; }
      const w0 = el.world; if (c.props.land && c.id !== '_icon' && !b.gone) landscape(g, w0, b.main, b);
      const w = el.world, Q = b.main, dx = b.X - Q.X, dy = b.Y - Q.Y, R = Math.hypot(dx, dy); if (b.gone) return;
      const at = (k, turn = 0) => { const cs = Math.cos(turn), s = Math.sin(turn); return w.toBoard(Q.X + k * (dx * cs - dy * s), Q.Y + k * (dx * s + dy * cs)); };
      lagrange(b.m / (b.m + Q.m)).forEach((k, i) => mark(...at(k), 'L' + (i + 1))); mark(...at(1, Math.PI / 3), 'L4'); mark(...at(1, -Math.PI / 3), 'L5');
    } });
  /** The landscape around a pair, for one who turns with it (Roche's potential): valleys around the two, passes at L1, L2 and L3, hills at L4 and L5. */
  const lands = new Map();
  function landscape(g, w, Q, b) {
    const m = b.m / (b.m + Q.m), N = 620, S = 1.55, key = m.toPrecision(4); let cv = lands.get(key);
    if (!cv) {
      cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d'), im = c.createImageData(N, N), [l1, l2, l3] = lagrange(m), C = (x, y) => (2 * (1 - m)) / Math.max(1e-3, Math.hypot(x, y)) + (2 * m) / Math.max(1e-3, Math.hypot(x - 1, y)) + (x - m) ** 2 + y * y, low = 3 - m * (1 - m), P = [C(l3, 0), C(l2, 0), C(l1, 0)], V = new Float64Array(N * N);
      const lev = [low + (P[0] - low) * 0.35, P[0], P[0] + (P[1] - P[0]) * 0.35, P[1], (P[1] + P[2]) / 2 + 1e-9, P[2] + (P[2] - low) * 0.25, P[2] + (P[2] - low) * 0.8, P[2] + (P[2] - low) * 2, P[2] + (P[2] - low) * 5], COL = [[255, 120, 30, 105], [255, 160, 50, 85], [255, 200, 90, 62], [210, 215, 150, 45], [120, 200, 220, 45], [90, 175, 240, 60], [70, 145, 240, 80], [55, 115, 230, 100], [45, 90, 215, 120], [35, 65, 190, 140]];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) V[i + N * j] = C(((i + 0.5) / N - 0.5) * 2 * S, (0.5 - (j + 0.5) / N) * 2 * S);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const v = V[i + N * j], band = (q) => { let k = 0; while (k < lev.length && q > lev[k]) k++; return k; }, k = band(v), r = Math.hypot(i - N / 2, j - N / 2) / (N / 2), o = 4 * (i + N * j), edge = (i && band(V[i - 1 + N * j]) !== k) || (j && band(V[i + N * (j - 1)]) !== k); for (let q = 0; q < 3; q++) im.data[o + q] = edge ? COL[k][q] * 0.72 : COL[k][q]; im.data[o + 3] = r > 1 ? 0 : 0.8 * (edge ? 150 : COL[k][3]) * Math.min(1, (1 - r) * 8); }
      c.putImageData(im, 0, 0); lands.set(key, cv);
    }
    const [x0, y0] = w.toBoard(Q.X, Q.Y), [x1, y1] = w.toBoard(b.X, b.Y), D = Math.hypot(x1 - x0, y1 - y0), ctx = g.ctx; ctx.save(); ctx.translate(x0, y0); ctx.rotate(Math.atan2(y1 - y0, x1 - x0)); ctx.imageSmoothingEnabled = true; ctx.drawImage(cv, -S_LAND * D, -S_LAND * D, 2 * S_LAND * D, 2 * S_LAND * D); ctx.restore();
  }
  const S_LAND = 1.55;
  /** Where L1, L2 and L3 lie on the line from the heavy body (0) to the light one (1), by its share of the mass. */
  function lagrange(m) {
    const f = (x) => { const a = x + 0, b = x - 1; return x - m - ((1 - m) * a) / Math.abs(a) ** 3 - (m * b) / Math.abs(b) ** 3; }, zero = (lo, hi) => { const s = Math.sign(f(lo)); for (let i = 0; i < 60; i++) { const q = (lo + hi) / 2; if (Math.sign(f(q)) === s) lo = q; else hi = q; } return (lo + hi) / 2; };
    return [zero(1e-3, 1 - 1e-9), zero(1 + 1e-9, 3), zero(-3, -1e-3)];
  }

  /* ================= the kind ================= */
  const UNITS = [[1e5, '100 km'], [1e6, '1000 km'], [1e7, '10 000 km'], [1e8, '100 000 km'], [1e9, '1 million km'], [1e10, '10 million km'], [AU / 10, '0.1 AU'], [AU, '1 AU'], [AU * 10, '10 AU'], [KPC, '1000 parsecs']];
  const nearUnit = (v) => UNITS.reduce((a, b) => (Math.abs(Math.log(b[0] / v)) < Math.abs(Math.log(a / v)) ? b[0] : a), 1e6);
  const id = (v) => (typeof v === 'string' && v.length <= 64 ? v : '');
  labKind('space', {
    label: 'Space', say: 'Planets, moons, spacecraft, launches, dust', cats: () => CATS, World: SpaceWorld, not: 'Those are parts for space: they need a space scene',
    rate: [1, 1e9], rate0: 600, rateText: (r) => `${longTime(r, 2)}/s`, time: longClock, div: longTime,
    divs: [1, 10, 30, 60, 120, 300, 600, 1800, 3600, 7200, 6 * 3600, 12 * 3600, DAY, 2 * DAY, 5 * DAY, 10 * DAY, 20 * DAY, 50 * DAY, 100 * DAY, 200 * DAY, YEAR, 2 * YEAR, 5 * YEAR, 10 * YEAR, 20 * YEAR, 50 * YEAR, 1e6 * YEAR, 1e7 * YEAR, 5e7 * YEAR],
    rangeOf: (s) => (s.unit > 1e18 ? [1e12, 1e17] : [1, 1e9]),
    keys: { p: 'planet', n: 'moon', u: 'star', b: 'hole', c: 'craft', k: 'rocket', d: 'dust', e: 'comet' },
    settings: (s) => ({ unit: Number.isFinite(s.unit) && s.unit > 0 ? nearUnit(s.unit) : 1e6, paths: s.paths !== false, trails: s.trails !== false, pulls: !!s.pulls, gr: !!s.gr, ahead: Number.isFinite(s.ahead) ? clamp(s.ahead, 0, 1e12) : 0, frame: id(s.frame), turn: id(s.turn), follow: id(s.follow), outside: !!s.outside, gentle: s.gentle !== false, ...(s.rate2 > 0 && Number.isFinite(s.rate2) ? { rate2: clamp(s.rate2, 1, 1e17) } : {}) }),
    shape: (scene) => JSON.stringify([scene.settings.unit, scene.settings.frame, scene.settings.turn, ...scene.components.filter((c) => kindOf(c.type) === 'space').map((c) => { const { plan, color, tail, pilot, self, h, wait, ...p } = c.props; return [c.id, c.x, c.y, p]; })]),
    /** The first body put on an empty board: a scale that suits it. */
    placed(app, c) {
      const others = app.scene.components.filter((o) => o !== c && kindOf(o.type)), s = app.scene.settings; if (others.length || s.unit !== 1e6) return;
      const pick = { star: [AU / 10, 10 * DAY], hole: [AU / 10, 10 * DAY], planet: ['jupiter', 'saturn', 'uranus', 'neptune'].includes(c.props.which) ? [1e8, 6 * 3600] : null }[c.type]; if (!pick) return;
      [s.unit, s.rate] = pick; app.updateSpeedTitle(); app.toast(`A grid step is now ${UNITS.find((u) => u[0] === s.unit)[1]}`, '', null, 5000);
    },
    tip: 'Seen from above the orbits. Drag a body and its path follows; what is dashed is still to come. Sizes are true, but nothing is drawn too small to see.',
    inspect(app, host, cs, set) {
      for (const k of ['frame', 'turn', 'follow']) if (cs[k] && !app.scene.components.some((c) => c.id === cs[k])) cs[k] = app.scene.components.find((c) => c.name === cs[k])?.id || '';
      const s = app.section(host, 'Space'), bodies = app.scene.components.filter((c) => MASSIVE.has(c.type) || ['craft', 'rocket', 'comet'].includes(c.type)).map((c) => ({ value: c.id, label: !MASSIVE.has(c.type) ? c.name : bodyName(c) + (c.name ? ` (${c.name})` : '') }));
      app.row(s, 'A grid step is', app.dropdown(UNITS.map(([value, label]) => ({ value, label })), cs.unit, (v) => { const k = cs.unit / +v; cs.unit = +v; const r = app.lab.rangeOf(cs); cs.rate = clamp(cs.rate, ...r); if (k !== 1 && app.scene.components.length) { for (const c of app.scene.components) { c.x = +(c.x * k).toFixed(4); c.y = +(c.y * k).toFixed(4); if (c.type === 'dust') { c.props.r1 = clamp(c.props.r1 * k, 0.05, 1e4); c.props.r2 = clamp(c.props.r2 * k, 0.1, 1e4); } } } app.commit(); app.updateSpeedTitle(); app.refreshInspector(true); app.editor.fit(true); })).title = 'What is on the board stays as far apart as it is';
      app.row(s, 'The view follows', app.dropdown([{ value: '', label: 'Nothing' }, ...bodies], bodies.some((b) => b.value === cs.follow) ? cs.follow : '', (v) => app.track(v || cs.follow, !!v))).title = 'It stays in the middle of the view; everything still moves as it does';
      app.row(s, 'Seen from', app.dropdown([{ value: '', label: 'Outside' }, ...bodies], bodies.some((b) => b.value === cs.frame) ? cs.frame : '', (v) => { if (!v || v === cs.turn) cs.turn = ''; cs.outside = false; set('frame', v); })).title = 'This body stays where it is on the board, and everything moves around it';
      if (cs.frame) app.row(s, 'Turning along with', app.dropdown([{ value: '', label: 'Nothing' }, ...bodies.filter((b) => b.value !== cs.frame)], cs.turn, (v) => { cs.outside = false; set('turn', v); }));
      app.row(s, 'Show the way ahead', app.toggle(cs.paths, (v) => set('paths', v)));
      if (cs.paths) app.row(s, 'How far ahead', app.numberInput(cs.ahead, 'd', (v) => set('ahead', v), { min: 0, max: 1e12 })).title = '0: about one time around';
      app.row(s, 'Show the paths so far', app.toggle(cs.trails, (v) => set('trails', v)));
      app.row(s, 'Arrows for pull and speed', app.toggle(cs.pulls, (v) => set('pulls', v)));
      if (app.scene.components.some((c) => c.type === 'rocket')) app.row(s, 'Slow for launches and landings', app.toggle(cs.gentle !== false, (v) => set('gentle', v))).title = 'While a rocket goes up, burns or lands, time runs only as fast as one can watch';
      app.row(s, 'Einstein’s correction', app.toggle(cs.gr, (v) => set('gr', v))).title = 'General relativity turns orbits slowly: Mercury’s, and quickly those near a black hole';
    },
    stickers: (item) => [{ key: 'bSpace', items: [item('earthmoon', 'Earth and Moon', () => MADE.earthmoon()), item('inner', 'Inner planets', () => MADE.inner()), item('station', 'Earth with a station', () => MADE.station())] }],
  });
  Object.assign(KINDS.space, { bodyName, readPlan, writePlan, lagrange, bodyOf, AU, UNITS });
}
