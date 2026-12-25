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
  const WHEN = { t: 'After a time', near: 'At the nearest point', far: 'At the farthest point', h: 'At a height', ahead: 'Angle to a body', close: 'Nearest to a craft' };
  const WAY = { f: 'Forward', b: 'Backward', o: 'Outward', i: 'Inward', c: 'Into a circle', m: 'As fast as that craft' };
  /* What is kept of each in a saved state: numbers, names, and yes or no. */
  const KEEP = { num: ['X', 'Y', 'VX', 'VY', 'm', 'mu', 'R', 'dv', 'th', 'w', 'hot', 'qmax', 'left', 'next', 't0', 'orbitAt', 'drive', 'letAt', 'apart', 'off', 'touch', 'hit', 'vc'], str: ['hold', 'phase', 'auto', 'target', 'met', 'docked', 'letGo'], is: ['landed', 'braking', 'leaving', 'berthed', 'gone', 'own'] };
  /** Does it fly itself up from the ground? (Also one that is to dock: first into an orbit, then on to the other one.) */
  const RISES = (p) => p.pilot === 'orbit' || p.pilot === 'dock';
  function readPlan(text) {
    const out = [];
    for (const one of String(text || '').split(/[;\n]/).slice(0, 12)) {
      const w = one.trim().split(/\s+/); if (!w[0] || !Object.hasOwn(WHEN, w[0])) continue;
      const b = { w: w.shift(), v: 0, d: 'f', dv: 0, of: '' };
      if (b.w === 'ahead' || b.w === 'close') b.of = w.shift() || '';
      if (b.w === 't' || b.w === 'h' || b.w === 'ahead') { b.v = +w.shift(); if (!Number.isFinite(b.v)) continue; }
      b.d = Object.hasOwn(WAY, w[0]) ? w.shift() : 'f'; b.dv = Math.max(0, Math.min(1000, +w.shift() || 0));
      if (b.w === 't') b.v = Math.max(0, b.v);
      out.push(b);
    }
    return out;
  }
  const writePlan = (list) => list.map((b) => [b.w, ...(b.w === 'ahead' || b.w === 'close' ? [b.of || '-'] : []), ...(['t', 'h', 'ahead'].includes(b.w) ? [+b.v.toPrecision(8)] : []), b.d, ...(b.d === 'c' || b.d === 'm' ? [] : [+b.dv.toPrecision(7)])].join(' ')).join('; ');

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
      for (const e of this.small) if (e.c.type === 'rocket') { const V = Rocketry.crafts(Rocketry.read(Rocketry.design(e.p))); e.veh = V[0] || Rocketry.craftOf([], [], []); e.twins = V.slice(1); Object.assign(e, { th: Math.PI / 2, w: 0, turnTo: 0, hold: 'f', phase: 'fly', hot: 0, qmax: 0, cda: 0, cla: 0, mom: 0, target: e.p.target || '', built: `${Rocketry.design(e.p)}|${e.p.side || 0}` }); }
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
          if (e.veh && e.p.start === 'ground') { this.pad(e, P, Math.atan2(e.Y - P.Y, e.X - P.X) - (e.p.side || 0) / P.R); continue; }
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
      for (const e of this.small) { if (e.pad) this.stand(e); if (e.p.keep && e.p.start === 'along') this.hold_(e); if (e.veh && !e.pad && e.main) { const q = this.sight(e); e.th = Math.atan2(q.vy, q.vx); if (e.p.pilot !== 'hand') e.phase = 'orbit'; for (const p of e.veh.parts) if (p.k === 'solar') p.out = true; Rocketry.settle(e.veh); if (!q.gv || (e.p.pilot === 'hand' && q.h < 1e5)) { e.th = Math.atan2(q.uy, q.ux); e.hold = 'u'; } e.th -= e.veh.face || 0; } }
      // (a drawing with more than one rocket on it: they stand, or fly, side by side as they are drawn)
      for (const e of this.small.slice()) if (e.twins?.length) { for (const u of e.twins) { const o = this.cast(e, u, { twin: true }), dx = u.cx - e.veh.cx, dy = u.cy - e.veh.cy; o.own = true; o.p.pilot = 'hand'; if (e.pad) this.pad(o, e.pad.on, e.pad.a - dx / e.pad.on.R); else { const [x, y] = this.arm(e, u.cx, u.cy); o.X = e.X + x; o.Y = e.Y + y; o.phase = 'fly'; void dy; } o.main = e.main; if (o.main) { o.low = this.lowOf(o, ...unit(o.X - o.main.X, o.Y - o.main.Y)); o.see = this.sight(o); } } e.twins = null; }
    }
    middle(list) { let m = 0, x = 0, y = 0, vx = 0, vy = 0; for (const e of list) { m += e.m; x += e.m * e.X; y += e.m * e.Y; vx += e.m * e.VX; vy += e.m * e.VY; } return [x / m, y / m, vx / m, vy / m]; }
    own(e, P) { if (P && e.m > 0.2 * P.m) P = null; const a = (e.p.way || 0) * RAD, v = (e.p.v || 0) * 1e3; e.VX = (P?.VX || 0) + v * Math.cos(a); e.VY = (P?.VY || 0) + v * Math.sin(a); if (e.vc === undefined) e.vc = 1e4; }
    /** One that holds its place beside a pair: where that is, as the pair turns and breathes. */
    hold_(e) { const a = e.main, P = a?.main ? a : this.big.filter((b) => b.main === a).sort((x, y) => y.m - x.m)[0], Q = P?.main; if (!Q) return; const dx = P.X - Q.X, dy = P.Y - Q.Y, d2 = dx * dx + dy * dy, x = e.X - Q.X, y = e.Y - Q.Y; e.keeps = { P, Q, a: (x * dx + y * dy) / d2, b: (dx * y - dy * x) / d2 }; }
    place_(e, y) { const { P, Q, a, b } = e.keeps, p = P.i * 4, q = Q.i * 4, dx = y[p] - y[q], dy = y[p + 1] - y[q + 1], vx = y[p + 2] - y[q + 2], vy = y[p + 3] - y[q + 3], w = Math.abs(dx * vy - dy * vx) / (dx * dx + dy * dy); return [y[q] + a * dx - b * dy, y[q + 1] + a * dy + b * dx, y[q + 2] + a * vx - b * vy, y[q + 3] + a * vy + b * vx, w]; }
    turnRate(b) { return b.day ? (2 * Math.PI) / b.day : 0; }

    /* ----- a rocket (js/rocket.js): e.X, e.Y is the middle of its weight, e.th the way its drawing's "up" points, e.w how fast it turns ----- */
    /** Any craft by its id: a rocket of the scene, or a piece that flies by itself. One that has docked: the one it is part of now. */
    one(id) { let e = this.els.get(id) || this.shedding.find((o) => o.id === id) || this.small.find((o) => o.c.name === id); for (let i = 0; e?.docked && i < 9; i++) e = this.els.get(e.docked) || this.shedding.find((o) => o.id === e.docked); return e && !e.gone ? e : null; }
    get cheats() { const s = this.settings; return { fuel: !!s.cFuel, air: !!s.cAir, heat: !!s.cHeat, hard: !!s.cHard }; }
    /** From the drawing to the world, from the middle of its weight. */
    arm(e, x, y) { const c = Math.sin(e.th), s = -Math.cos(e.th), dx = x - e.veh.cx, dy = y - e.veh.cy; return [c * dx - s * dy, s * dx + c * dy]; }
    /** How far its lowest point is beneath the middle of its weight. */
    lowOf(e, ux, uy) { const c = Math.sin(e.th), s = -Math.cos(e.th), a = ux * c + uy * s, b = -ux * s + uy * c, v = e.veh; let m = Infinity; for (const [x, y] of v.feet) m = Math.min(m, (x - v.cx) * a + (y - v.cy) * b); return m < Infinity ? -m : 0; }
    pad(e, P, a = Math.atan2(e.Y - P.Y, e.X - P.X), tilt = 0) { e.pad = { on: P, a: a - this.turnRate(P) * this.t, tilt }; e.phase = 'pad'; e.site ||= { on: P, a: e.pad.a }; e.drive = 0; e.rest = 0; this.stand(e); }
    /** On the ground: it goes round with the planet. */
    stand(e) { const P = e.pad.on.into || e.pad.on, w = this.turnRate(P), a = e.pad.a + w * this.t, c = Math.cos(a), s = Math.sin(a); let r = P.R; if (e.veh) { e.th = a + (e.pad.tilt || 0); e.w = 0; e.low = this.lowOf(e, c, s); r += e.low; } e.X = P.X + r * c; e.Y = P.Y + r * s; e.VX = P.VX - w * (e.Y - P.Y) + (e.drive || 0) * s; e.VY = P.VY + w * (e.X - P.X) - (e.drive || 0) * c; }
    massOf(e) { if (e.veh) return e.veh.M; const p = e.p; return p.ideal || p.ideal === undefined ? 1000 : (p.dry + (e.left ?? p.fuel)) * 1000; }
    /** Seen from the body it is at: distance, height (of its lowest point), speeds up and along, against its turning air, the air itself. */
    sight(e, P = e.main) {
      const dx = e.X - P.X, dy = e.Y - P.Y, r = Math.hypot(dx, dy), ux = dx / r, uy = dy / r, vx = e.VX - P.VX, vy = e.VY - P.VY, w = this.turnRate(P), gx = vx + w * dy, gy = vy - w * dx, h = r - P.R - (e.veh ? e.low || 0 : 0), rho = P.rho && h < 45 * P.H ? P.rho * Math.exp(-Math.max(0, h) / P.H) : 0;
      return { P, r, h, ux, uy, vx, vy, vr: vx * ux + vy * uy, vt: ux * vy - uy * vx, gx, gy, gv: Math.hypot(gx, gy), rho, pr: rho / 1.225, g: P.mu / (r * r) };
    }
    /** Does something to a craft that may change its shape; what comes off flies on as a craft of its own. */
    change(e, fn, { kick = 1, of = {} } = {}) {
      const v = e.veh, th = e.th, c = Math.sin(th), s = -Math.cos(th), ox = e.X - (c * v.cx - s * v.cy), oy = e.Y - (s * v.cx + c * v.cy), X0 = e.X, Y0 = e.Y, VX = e.VX, VY = e.VY, w = e.w || 0, on = e.phase === 'pad', E = fn(v) || { away: [], bare: [] };
      const at = (q, cx, cy) => { q.X = ox + c * cx - s * cy; q.Y = oy + s * cx + c * cy; q.VX = VX - w * (q.Y - Y0); q.VY = VY + w * (q.X - X0); }; if (v.parts.length) at(e, v.cx, v.cy); const made = [];
      for (const u of E.away || []) { const o = this.cast(e, u, of); at(o, u.cx, u.cy); o.th = th; o.w = w; const dx = o.X - e.X, dy = o.Y - e.Y, d = Math.hypot(dx, dy) || 1, k = kick / (1 + u.M / v.M); o.VX += (dx / d) * k; o.VY += (dy / d) * k; e.VX -= ((dx / d) * k * u.M) / v.M; e.VY -= ((dy / d) * k * u.M) / v.M; made.push(o); o.letGo = e.id; o.letAt = this.t; }
      for (const f of E.bare || []) for (const side of [1, -1]) { const p = Rocketry.fresh('half', { w: f.w / 2, h: f.h, shape: f.shape, r: f.r, flip: side < 0 }), [x, y] = Rocketry.turn(f, (side * f.w) / 4, 0); p.x = x; p.y = y; p.id = 0; const u = Rocketry.craftOf([p], [], []), o = this.cast(e, u, { shell: true }); at(o, x, y); o.th = th; const a = th - Math.PI / 2 + f.r * RAD; o.VX += side * 2.5 * Math.cos(a) - 0.8 * c; o.VY += side * 2.5 * Math.sin(a) - 0.8 * s; o.w = -side * 0.12; made.push(o); }
      if (made.length) { if (on && v.parts.length) { e.phase = 'fly'; e.pad = null; } this.trim(); this.sort(); for (const o of made) o.low = o.main ? this.lowOf(o, ...unit(o.X - o.main.X, o.Y - o.main.Y)) : 0; this.h = Math.min(this.h || 0.02, 0.02); } else if (on) this.stand(e); return E;
    }
    /** A craft of its own, from some of the parts of another one. What had docked before gets its own name back. */
    cast(e, veh, of = {}) {
      const back = this.els.get(veh.parts[0]?.own), d = back?.docked ? Object.assign(back, { gone: false, docked: null }) : { id: `${e.id.split('/')[0]}/${(this.shedCount = (this.shedCount || 0) + 1)}`, c: { id: '', type: 'part', props: {}, name: '' }, def: null, p: { ideal: true, plan: '', color: e.p.color, thrust: 0, am: 0.005, pilot: 'hand', self: e.p.self, dir: e.p.dir, h: e.p.h }, world: this, ends: [], P: [[0, 0]], X: e.X, Y: e.Y, trail: [], site: e.site, from: e.id };
      Object.assign(d, { VX: e.VX, VY: e.VY, dv: 0, F: 0, flow: 0, felt: 0, cda: 0, cla: 0, mom: 0, m0: veh.M, th: e.th, w: 0, hold: '', turnTo: 0, phase: 'fly', hot: 0, qmax: 0, veh, of, apart: this.t, down: null, boom: null, pad: null, landed: false, burn: null, aim: null, use: null, auto: null }); if (!back?.docked) veh.alone = !veh.ctrl;
      if (!veh.ctrl && veh.tanks.some((g) => g.keep && g.fuel > 0) && veh.parts.some((p) => p.k === 'engine')) { d.auto = 'land'; for (const p of veh.parts) if (p.k === 'engine') p.on = true; veh.thr = 0; }
      if (!this.move.includes(d)) { this.move.push(d); this.small.push(d); if (d.c.type === 'part') this.shedding.push(d); } this.move.forEach((o, i) => { o.i = i; }); return d;
    }
    /** Not more than some thirty pieces fly along: the oldest rubble is forgotten. */
    trim() { const out = new Set(), junk = this.shedding.filter((o) => !o.veh?.ctrl); for (const o of this.shedding) if (o.gone && !o.docked && !(o.boom && performance.now() - o.boom.at < 9000)) out.add(o); while (junk.length - out.size > 30 && junk.length) out.add(junk.shift()); if (out.size) { this.shedding = this.shedding.filter((o) => !out.has(o)); this.small = this.small.filter((o) => !out.has(o)); this.move = this.move.filter((o) => !out.has(o)); } this.move.forEach((o, i) => { o.i = i; }); }
    told(e, what, more) { (this.happened ||= []).push({ id: e.id, what, t: this.t, ...more }); if (this.happened.length > 60) this.happened.shift(); }
    /** The next stage: whatever its parts are for. */
    stage(e) {
      const v = e.veh; if (!v || e.down || !v.stages[v.next]) return null; if (e.phase === 'pad') this.onLaunch?.(e); this.ahead = null; const E = this.change(e, (u) => Rocketry.fire(u)); this.did(e, E); return E;
    }
    /** One part does what it is for, by itself. */
    use(e, id) { const v = e.veh, p = v?.by.get(id); if (!p || e.down) return null; if (e.phase === 'pad' && (p.k === 'engine' || p.k === 'srb')) this.onLaunch?.(e); this.ahead = null; const E = this.change(e, (u) => Rocketry.act(u, [id], p.k === 'engine' || p.k === 'srb' ? !p.on || p.k === 'srb' : undefined)); this.did(e, E); return E; }
    did(e, E) { if (!E) return; if (E.lit) { if (!e.veh.thr) e.veh.thr = 1; this.told(e, 'light'); } if (E.away?.length) { this.told(e, 'drop', { n: E.away.length }); e.puffs = { at: performance.now(), L: E.at || [] }; } if (E.bare?.length) this.told(e, 'open_'); if (E.armed) this.told(e, 'chute'); if (E.out && e.phase === 'pad') this.stand(e); }
    /** Engines on: the next stages, until something burns. */
    light(e, thr = 1) { const v = e.veh; v.thr = thr; for (let i = 0; i < 9 && !Rocketry.lit(v).length && v.stages[v.next] && !v.stages[v.next].some((q) => Rocketry.ACTS[v.by.get(q)?.k] === 'arm'); i++) { this.stage(e); v.thr = thr; } }
    /** All its lit engines together, full on: { Fv, Fs, flow, fuel }. */
    engines(e) { const v = e.veh, out = { Fv: 0, Fs: 0, flow: 0, fuel: 0 }, pools = new Set(); for (const p of v.parts) if (p.on && p.k === 'engine' && Rocketry.fed(v, p)) { const [s, u, f] = Rocketry.engine(p); out.Fs += s; out.Fv += u; out.flow += f; p.feed.forEach((i) => pools.add(i)); } for (const i of pools) out.fuel += Rocketry.usable(v, v.tanks[i]); return out; }
    /** What it does by itself, before each step. */
    guide(e, q) {
      const v = e.veh, auto = e.auto || e.p.pilot; e.aim = null; e.shove = null;
      for (const p of v.parts) if (p.armed && !p.open && (p.k === 'chute' || p.k === 'schute') && q.rho > 0.02 && q.h < 7000 && q.vr < 0) { p.open = 0.5 * q.rho * q.gv ** 2 > 25e3 && !this.cheats.hard ? 2 : 1; p.openAt = this.t; p.full = 0.05; this.told(e, p.open === 1 ? 'open' : 'torn'); }
      if (!v.ctrl && !e.auto) return;
      if (e.burn) {
        const b = e.burn; if (b.d === 'c' || b.d === 'm') { const T = b.d === 'm' ? this.one(b.of) : null; let x, y; if (b.d === 'm') { if (!T) { e.burn = null; return; } x = T.VX - e.VX; y = T.VY - e.VY; } else { const vc = Math.sqrt(q.P.mu / q.r), sg = q.vt < 0 ? -1 : 1; x = -q.uy * vc * sg - q.vx; y = q.ux * vc * sg - q.vy; } b.left = Math.hypot(x, y); e.aim = Math.atan2(y, x); if (b.left < 0.05 || (b.most !== undefined && b.left > b.most + 0.5)) { if (b.d === 'm') this.near_by(e, b.of); e.burn = null; e.t0 = this.t; v.thr = 0; return; } if (Math.abs(wrap(e.aim - e.th - (v.face || 0))) < 0.15) b.most = Math.min(b.most ?? Infinity, b.left); }
        else { const [x, y] = this.wayOf(b.d, q.ux, q.uy, q.vx, q.vy); e.aim = Math.atan2(y, x); } this.light(e); if (Math.abs(wrap(e.aim - e.th - (v.face || 0))) > 0.15) v.thr = 0.0001; return;
      }
      if (e.phase === 'up') { const d = this.steer(e, q); if (d) { e.aim = Math.atan2(d[1], d[0]); this.light(e); } return; }
      if (auto === 'land') { if (e.phase === 'pad') v.thr = 0; else this.settle(e, q); return; }
      if ((auto === 'meet' || (auto === 'dock' && !e.berthed)) && e.phase !== 'pad') { this.berth(e, q); return; }
      if (e.phase === 'orbit') { v.thr = 0; const [x, y] = this.wayOf('f', q.ux, q.uy, q.vx, q.vy); e.aim = Math.atan2(y, x); }
    }
    /** What is still to burn, worked out now and then: that takes a while. */
    stillTo(e) { const v = e.veh, old = this.t - (e.planAt ?? -1e9); if (!e.toBurn || e.planNext !== v.next || old > Math.max(0.4, Math.min(4, (e.togo || 60) / 25)) || old < 0) { e.toBurn = Rocketry.plan(v); e.planAt = this.t; e.planNext = v.next; } return e.toBurn; }
    /** The way up into an orbit: over and out of the air, then so that it is at the height, neither rising nor falling, just as it is fast enough. */
    steer(e, q) {
      const { P, h, vr, r, ux, uy } = q, s = e.p.dir === 'cw' ? -1 : 1, tx = -uy * s, ty = ux * s, vt = q.vt * s, goal = e.p.h * 1000, thin = P.rho ? Math.max(20e3, 7 * P.H) : 2e3, L = this.stillTo(e); if (!L.length) return null;
      const now_ = this.engines(e), a = (now_.Fv || L[0].F) / e.veh.M; let up;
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
      const s = this.engines(e), P = q.P, v0 = e.veh; let x = q.ux * q.r, y = q.uy * q.r, vx = q.vx, vy = q.vy, m = v0.M; const w = this.turnRate(P), cd = this.cheats.air ? 0 : Rocketry.flow(v0, -Math.PI / 2).D, base = P.R + (e.low || 0); let fuel = s.fuel; const flow = this.cheats.fuel ? 0 : s.flow;
      for (let i = 0; i < 400; i++) {
        const r = Math.hypot(x, y), h = r - base, gx = vx + w * y, gy = vy - w * x, v = Math.hypot(gx, gy), rho = P.rho ? P.rho * Math.exp(-Math.max(0, h) / P.H) : 0, F = fuel > 0 ? Math.max(0, s.Fv - (s.Fv - s.Fs) * (rho / 1.225)) * thr : 0, a = F / m + (0.5 * rho * v * v * cd) / m, up = (gx * x + gy * y) / r;
        if (v < 2 || up > -0.3) return h; if (h < -2e3) return h; const dt = Math.min(5, Math.max(0.02, (0.04 * v) / (a + 0.01))), g = P.mu / (r * r * r);
        vx += (-g * x - (a * gx) / v) * dt; vy += (-g * y - (a * gy) / v) * dt; x += vx * dt; y += vy * dt; const f = flow * thr * dt; if (fuel > 0) { m -= f; fuel -= f; }
      }
      return Math.hypot(x, y) - base;
    }
    /** Down to the ground: out of the orbit, then braking as late as it can; or, with a parachute in air, only the first. */
    settle(e, q) {
      const v = e.veh, P = q.P, o = this.orbit(e), back = Math.atan2(-q.gy, -q.gx), hood = v.parts.some((p) => p.k === 'chute' || p.k === 'schute'), soft = P.rho > 0.1 && hood && !e.auto, can = this.engines(e).fuel > 0 || (!e.auto && v.stages.slice(v.next).some((g) => g.some((i) => v.by.get(i)?.k === 'engine')));
      const deep = P.R + (soft ? P.H * 4.2 : -Math.max(2e3, P.R * 0.004)); e.aim = back; if (q.h < 900 || (q.h < 4000 && q.gv < 250)) for (const p of v.parts) if (p.k === 'legs' && !p.out) this.use(e, p.id);
      if (o && o.near > deep && q.h > 200 && can && !e.braking) { e.aim = Math.atan2(-q.vy, -q.vx); this.light(e, Math.abs(wrap(e.aim - e.th - (v.face || 0))) < 0.15 ? 1 : 0.0001); e.leaving = true; return; }
      if (e.leaving) { v.thr = 0; e.leaving = false; }
      if (soft) { v.thr = 0; if (q.h < Math.max(25 * P.H, 1.5e5)) for (let i = 0; i < 9 && v.stages[v.next] && !v.parts.some((p) => p.armed); i++) { const g = v.stages[v.next]; if (g.some((n) => ['engine', 'srb'].includes(v.by.get(n)?.k))) { v.next++; const S = g.filter((n) => Rocketry.ACTS[v.by.get(n)?.k] === 'split'); if (S.length) this.change(e, (u) => Rocketry.act(u, S)); } else this.stage(e); } return; }
      if (!can) { v.thr = 0; return; }
      if (!this.engines(e).fuel) { this.light(e, 0); v.thr = 0; }
      const s = this.engines(e), m = v.M, F = Math.max(1, s.Fv - (s.Fv - s.Fs) * q.pr), full = clamp((q.g * 3.4 * m) / F, 0.02, 0.85), margin = 24 + 0.02 * q.gv;
      if (q.vr > 0 && !e.braking) { v.thr = 0; return; }
      if (q.h < 220 && q.gv < 32) {                                       // the last bit: slower and slower, and upright
        const want = -clamp(q.h * 0.16, 1.2, 14), side = (q.ux * q.gy - q.uy * q.gx), up = q.g + (want - q.vr) * 1.1, over = clamp(-side * 0.5, -0.35 * up, 0.35 * up) * clamp((q.h - 1.5) / 6, 0, 1), ax = up * q.ux - over * q.uy, ay = up * q.uy + over * q.ux; e.aim = Math.atan2(ay, ax); v.thr = clamp((Math.hypot(ax, ay) * m) / F, 0.01, 1); if (q.h < 0.25) { v.thr = 0; e.aim = Math.atan2(q.uy, q.ux); } e.braking = true; return;
      }
      if (!e.braking) { if (this.stops(e, q, full) <= margin * 3) { e.braking = true; v.thr = full; } else v.thr = 0; return; }
      if (this.t - (e.checked ?? -1) > 0.2 || !v.thr) { e.checked = this.t; let lo = 0.01, hi = 1; for (let i = 0; i < 7; i++) { const t = (lo + hi) / 2; if (this.stops(e, q, t) > margin) hi = t; else lo = t; } v.thr = hi; }
    }

    /* ----- meeting others, and docking ----- */
    /** After the burns of a planned meeting: the rest of the way is flown too, until it is right beside the other one. */
    near_by(e, id) { if (!e.veh?.ctrl || e.auto === 'dock' || e.p.pilot === 'dock' || !this.one(id)) return; e.target = id; e.auto = 'meet'; e.met = id; e.made = []; e.todo = null; }
    targetOf(e) { const id = e.target || (e.p.pilot === 'dock' && this.small.find((o) => o !== e && o.c.type === 'rocket')?.id); const T = id ? this.one(id) : null; return T === e ? null : T; }
    /** The free docking ports of a craft, in the world: { p, x, y, nx, ny }. */
    ports(e) { const out = []; for (const p of e.veh?.parts || []) if (p.k === 'dock' && !e.veh.joints.some((j) => j.dock && (j.a === p.id || j.b === p.id))) { const o = Rocketry.portOf(p), [x, y] = this.arm(e, o.x, o.y), [a, b] = this.arm(e, o.x + o.nx, o.y + o.ny); out.push({ p, x: e.X + x, y: e.Y + y, nx: a - x, ny: b - y }); } return out; }
    /** How hard its steering jets can push it (N), and turn it (N·m). */
    jets(e) { const v = e.veh; let F = 0, T = 0; if (v.rcs === false) return [0, 0]; for (const p of v.parts) if (p.k === 'rcs') { const f = 2500 * (p.h / 0.7) ** 2; F += f; T += f * Math.hypot(p.x - v.cx, p.y - v.cy); } return [F, T]; }
    /** The burns that bring it to another one in about the same plane of motion: a transfer that arrives when that one is there too, and then its speed. As a plan's text. */
    meeting(e, T) {
      const P = e.main, a = this.orbit(e), b = this.orbit(T); if (!P || T.main !== P || !a || !b || !(a.e < 0.3) || !(b.e < 0.3) || Math.sign(a.h) !== Math.sign(b.h)) return null; const r1 = a.a, r2 = b.a, mu = P.mu, id = T.id;
      if (Math.abs(r2 / r1 - 1) < 0.004) { let f = ((Math.atan2(b.y, b.x) - Math.atan2(a.y, a.x)) * Math.sign(a.h)) % (2 * Math.PI); if (f > Math.PI) f -= 2 * Math.PI; if (f < -Math.PI) f += 2 * Math.PI; const n = Math.max(1, Math.ceil(Math.abs(f) / 0.35)), T1 = b.T * (1 - f / (2 * Math.PI * n)), ax = Math.cbrt(mu * (T1 / (2 * Math.PI)) ** 2), v = Math.sqrt(mu * (2 / a.r - 1 / ax)) - a.v; return `t 0 ${v < 0 ? 'b' : 'f'} ${(Math.abs(v) / 1000).toPrecision(6)}; t ${(T1 * n - 1).toFixed(1)} f 0; close ${id} m`; }
      const at = (r1 + r2) / 2, ang = 180 * (1 - Math.sqrt((at / r2) ** 3)), dv = Math.sqrt(mu * (2 / r1 - 1 / at)) - Math.sqrt(mu / r1); return `ahead ${id} ${(ang * Math.sign(a.h)).toFixed(3)} ${dv < 0 ? 'b' : 'f'} ${(Math.abs(dv) / 1000).toPrecision(7)}; close ${id} m`;
    }
    /** When and how near the two come in the time ahead, on their orbits as they are: { t (from now), d, v }. */
    nearest(e, T) {
      const a = this.orbit(e), b = this.orbit(T); if (!a || !b || a.P !== b.P) return null; const K = (o, x, y, vx, vy) => { const mu = o.P.mu; return (t) => kepler(mu, x, y, vx, vy, t); }, f = K(a, a.x, a.y, e.VX - a.P.VX, e.VY - a.P.VY), g = K(b, b.x, b.y, T.VX - b.P.VX, T.VY - b.P.VY), span = Math.min(a.T < Infinity ? a.T * 1.5 : 2e5, b.T < Infinity ? b.T * 1.5 : 2e5, 6e6), D = (t) => { const p = f(t), q = g(t); return p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : Infinity; }; let best = [0, D(0)]; const N = 240; for (let i = 1; i <= N; i++) { const t = (span * i) / N, d = D(t); if (d < best[1] * 0.999) best = [t, d]; }
      let lo = Math.max(0, best[0] - span / N), hi = best[0] + span / N; for (let i = 0; i < 28; i++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (D(m1) < D(m2)) hi = m2; else lo = m1; } const t = (lo + hi) / 2, d = D(t); return d <= best[1] ? { t, d } : { t: best[0], d: best[1] };
    }
    /** Flies to its target and docks: the burns first, then nearer and nearer, turned the right way, and at last along the port's line. */
    berth(e, q) {
      const T = this.targetOf(e), v = e.veh; v.thr = 0; if (!T || T.main !== e.main) return; const dx = T.X - e.X, dy = T.Y - e.Y, d = Math.hypot(dx, dy), ux = e.VX - T.VX, uy = e.VY - T.VY;
      if (e.met !== T.id && d > 6000) { const p = this.meeting(e, T); e.met = T.id; if (p) { e.made = readPlan(p); e.todo = null; this.waiting(e); e.next = 0; e.t0 = this.t; } } if (this.waiting(e) && d > 4000) { e.aim = Math.atan2(q.vy, q.vx); return; } e.todo = null; e.made = [];
      const meet = e.auto === 'meet', A = meet ? null : this.ports(e)[0], B = this.ports(T).sort((a, b) => Math.hypot(a.x - e.X, a.y - e.Y) - Math.hypot(b.x - e.X, b.y - e.Y))[0], [F] = this.jets(e), am = F / v.M; let gx = T.X, gy = T.Y, off = T.veh ? T.veh.R + v.R + (meet ? 30 : 12) : 30, slow = 0, free = 0;
      if (A && B) {
        const side = (e.X - B.x) * B.nx + (e.Y - B.y) * B.ny, lx = e.X - B.x - side * B.nx, ly = e.Y - B.y - side * B.ny, wide = Math.hypot(lx, ly), arm = Math.hypot(A.x - e.X, A.y - e.Y), th = Math.atan2(-B.ny, -B.nx) - (Math.atan2(A.ny, A.nx) - e.th); e.aim = d < 400 + off ? th + (v.face || 0) : null; const turned = e.aim !== null && Math.abs(wrap(th - e.th)) < 0.06;
        if (side < arm + 2 && wide > 2.5 && d < off * 3) { const s = Math.sign(lx * -B.ny + ly * B.nx) || 1; gx = B.x - B.ny * s * (off + 4) + B.nx * (arm + 14); gy = B.y + B.nx * s * (off + 4) + B.ny * (arm + 14); if (side > arm - 4 && wide < off * 3) { gx = B.x + B.nx * (arm + 14); gy = B.y + B.ny * (arm + 14); } } else { const near = turned && Math.hypot(A.x - B.x - side * 0, 0) >= 0 && wide < 0.5 + 0.1 * Math.max(0, side - arm); const gap = (A.x - B.x) * B.nx + (A.y - B.y) * B.ny, stand = near ? -0.3 : 14; gx = e.X + (B.x + B.nx * stand - A.x); gy = e.Y + (B.y + B.ny * stand - A.y); if (near) slow = Math.max(0.25, Math.min(1.2, gap * 0.08)); } free = 0;
      } else { const l = d || 1; gx = T.X - (dx / l) * off; gy = T.Y - (dy / l) * off; }
      void free; const rx = gx - e.X, ry = gy - e.Y, r = Math.hypot(rx, ry) || 1e-6, a0 = Math.max(am, 0.02), top = slow || Math.min(r > 1500 ? 40 : r > 300 ? 12 : 3, Math.sqrt(1.2 * a0 * r) + 0.05, r / 4 + 0.05), wx = (rx / r) * top - ux, wy = (ry / r) * top - uy, w = Math.hypot(wx, wy);
      if (r > 250 && w > 1.5 && (this.engines(e).fuel > 0 || v.stages.slice(v.next).some((g) => g.some((i) => v.by.get(i)?.k === 'engine')))) { e.aim = Math.atan2(wy, wx); if (Math.abs(wrap(e.aim - e.th - (v.face || 0))) < 0.1) { this.light(e, 1); const f = this.engines(e).Fv / v.M; v.thr = clamp(w / Math.max(0.01, f * 1.2), 0.005, 1); } return; }
      if (meet && r < 5 && Math.hypot(ux, uy) < 0.05 || meet && !F && d < 900) { e.auto = null; e.made = null; e.todo = null; e.hold = 't'; this.told(e, 'met', { with: T.id }); return; } if (meet && d < 1500) e.aim = Math.atan2(dy, dx);
      if (!F) { if (!e.saidJets) { e.saidJets = true; this.wrong(`${e.c.name || 'Rocket'}: it needs steering jets to dock`, e.c.id ? e : this.els.get(e.from) || e); this.news = true; } return; } const k = Math.min(am, w / 0.8) / (w || 1); e.shove = [wx * k, wy * k];
    }
    /** Do two of its ports meet another's? They become one craft. */
    dockings() {
      const C = this.small.filter((e) => e.veh && !e.gone && !e.down && e.main && e.veh.parts.some((p) => p.k === 'dock')); for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
        const a = C[i], b = C[j]; if (a.main !== b.main || (a.phase === 'pad' && b.phase === 'pad') || Math.hypot(a.X - b.X, a.Y - b.Y) > a.veh.R + b.veh.R + 3) continue; if ((a.letGo === b.id || b.letGo === a.id) && this.t - Math.max(a.letAt || -99, b.letAt || -99) < 15) continue;
        for (const p of this.ports(a)) for (const q of this.ports(b)) { const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy), f = p.nx * q.nx + p.ny * q.ny; if (d > 1.6 || f > -0.9) continue; const v = Math.hypot(a.VX - b.VX, a.VY - b.VY); if (d < 0.32 && f > -1.01 && f < -0.965 && v < 1.6) { this.dock(a, b, p.p, q.p); return true; }
          if (v < 1.6 && d > 0.05) { const k = 0.12 * this.lastH, m = a.veh.M + b.veh.M; a.VX += (dx / d) * k * (b.veh.M / m) * 2; a.VY += (dy / d) * k * (b.veh.M / m) * 2; b.VX -= (dx / d) * k * (a.veh.M / m) * 2; b.VY -= (dy / d) * k * (a.veh.M / m) * 2; } }
      } return false;
    }
    /** b's parts become parts of a, port on port. */
    dock(a, b, p, q) {
      if (!this.els.has(a.id) && this.els.has(b.id)) [a, b, p, q] = [b, a, q, p]; const A = a.veh, B = b.veh, P = Rocketry.portOf(p), Q = Rocketry.portOf(q), t = Math.atan2(-P.ny, -P.nx) - Math.atan2(Q.ny, Q.nx), c = Math.cos(t), s = Math.sin(t), n = Math.max(...A.parts.map((o) => o.id)) + 1, X0 = a.X, Y0 = a.Y;
      const M = A.M + B.M, vx = (a.VX * A.M + b.VX * B.M) / M, vy = (a.VY * A.M + b.VY * B.M) / M, x = (a.X * A.M + b.X * B.M) / M, y = (a.Y * A.M + b.Y * B.M) / M, L = A.I * a.w + B.I * b.w + A.M * ((a.X - x) * (a.VY - vy) - (a.Y - y) * (a.VX - vx)) + B.M * ((b.X - x) * (b.VY - vy) - (b.Y - y) * (b.VX - vx)); void X0; void Y0;
      for (const o of A.parts) o.own ??= a.id; for (const o of B.parts) { o.own ??= b.id; const ox = o.x - Q.x, oy = o.y - Q.y; o.x = P.x + c * ox - s * oy; o.y = P.y + s * ox + c * oy; o.r = (((o.r + t / RAD) % 360) + 360) % 360; if (Math.abs(o.r - 360) < 1e-6) o.r = 0; o.id += n; } A.parts.push(...B.parts); A.joints.push(...B.joints.map((j) => ({ ...j, a: j.a + n, b: j.b + n })), { a: p.id, b: q.id, ea: 2, eb: 2, len: 1, dock: true }); A.stages = [...A.stages.slice(0), ...B.stages.slice(B.next).map((g) => g.map((i) => i + n))]; p.docked = q.docked = true; A.home = a.id; const pad = a.phase === 'pad' ? a : b.phase === 'pad' ? b : null; Rocketry.settle(A);
      a.X = x; a.Y = y; a.VX = vx; a.VY = vy; a.w = clamp(L / A.I, -0.5, 0.5); b.gone = true; b.docked = a.id; b.F = 0; A.thr = 0; a.auto = null; a.todo = null; a.burn = null; a.aim = null; a.shove = null; a.berthed = b.berthed = true; if (pad) { a.phase = 'fly'; a.pad = null; } this.sort(); this.told(a, 'dock', { with: b.id }); this.ahead = null; this.h = 0.02;
    }

    /** What pushes it in the step to come, and how long that step may be. */
    ready_(e, most) {
      const v = e.veh, P = e.main; e.F = e.flow = 0; e.felt = 0; e.cda = e.cla = e.mom = 0; if (!v || !P || e.down || e.gone || !v.parts.length) return most; const C = this.cheats; [e.ux, e.uy] = unit(e.X - P.X, e.Y - P.Y); e.low = this.lowOf(e, e.ux, e.uy);
      const q = (e.see = this.sight(e)); if (!(e.phase === 'pad' && RISES(e.p) && !e.landed)) this.guide(e, q);
      const U = (e.use = Rocketry.push(v, q.pr)); e.m0 = v.M; e.F = U.F; e.flow = C.fuel ? 0 : U.flow; e.fd = U.F ? Math.atan2(U.fy, U.fx) - Math.PI / 2 : 0;
      if (e.phase === 'pad') { const lift = U.F * Math.cos((e.pad.tilt || 0) + e.fd); if (lift / e.m0 > q.g) { e.phase = 'fly'; e.pad = null; if (RISES(e.p) && !e.auto) e.phase = 'up'; e.X += q.ux * 0.01; e.Y += q.uy * 0.01; e.off = this.t; e.landed = false; this.told(e, 'off'); } else { e.F = 0; if (U.F) most = Math.min(most, 0.5); } }
      for (const p of v.parts) if (p.open === 1) p.full = clamp((this.t - p.openAt) / 14, 0.05, 1);                                  // (it fills little by little)
      if (q.rho && q.gv > 0.3 && !C.air && e.phase !== 'pad') { const a = Math.atan2(q.gy, q.gx) - e.th + Math.PI / 2, f = Rocketry.flow(v, a), k = Rocketry.mach(q.gv / 330), o = Rocketry.canopy(v); e.cda = (f.D * k) / e.m0; e.cla = (f.L * k) / e.m0; e.mom = (f.M - (v.cx * f.fy - v.cy * f.fx)) * k; if (o) { const A = 1.5 * o.A, x = -Math.cos(a) * A, y = -Math.sin(a) * A; e.cda += A / e.m0; e.mom += (o.x - v.cx) * y - (o.y - v.cy) * x; e.hung = true; } else e.hung = false; }
      const near = q.h < 3e3 && q.vr < 0 ? Math.max(1 / 60, (q.h + 0.2) / (-q.vr + 1) / 3) : Infinity; most = Math.min(most, near); if (e.phase !== 'pad' && q.h < 1.5) most = Math.min(most, 1 / 60);
      if (U.F) { most = Math.min(most, q.rho > 1e-4 || e.braking ? 0.25 : 1); if (!C.fuel) most = Math.min(most, Math.max(1e-3, Rocketry.lasts(v, U))); if (e.phase === 'up' && e.togo) most = Math.min(most, Math.max(0.01, e.togo / 4)); if (e.burn) most = Math.min(most, Math.max(1e-3, e.flow ? (e.m0 / e.flow) * (1 - Math.exp((-e.burn.left * e.flow) / e.F)) : e.burn.left / (e.F / e.m0))); }
      else if (q.rho > 1e-6) most = Math.min(most, e.hung ? 0.1 : 0.5); if (e.phase !== 'pad' && v.ctrl && (e.turnTo || Math.abs(e.w) > 1e-3 || e.shove || e.push)) most = Math.min(most, 0.1); if (e.aim !== null && e.aim !== undefined && Math.abs(wrap(e.aim - e.th - (v.face || 0))) > 0.05) most = Math.min(most, 0.25);
      // steering jets: by hand (e.push: ahead, to the left), or as it needs them
      if (e.push && v.ctrl && !e.shove) { const [F] = this.jets(e), a = e.th + (v.face || 0), k = F / v.M; e.shove = [k * (e.push[0] * Math.cos(a) - e.push[1] * Math.sin(a)), k * (e.push[0] * Math.sin(a) + e.push[1] * Math.cos(a))]; } if (e.phase === 'pad') e.shove = null;
      return most;
    }
    /** Drives on its wheels: along the ground, no faster than is good for it. */
    drives(e, h) { const v = e.veh, W = v.parts.filter((p) => p.k === 'wheel'); if (!W.length) return; const want = v.ctrl ? -(e.turnTo || 0) * 14 : 0; e.drive = (e.drive || 0) + clamp(want - (e.drive || 0), -2.5 * h, 2.5 * h); if (Math.abs(e.drive) < 1e-3) { e.drive = 0; return; } const P = e.pad.on; e.pad.a -= (e.drive * h) / P.R; for (const p of W) p.roll = (p.roll || 0) - ((p.flip ? -1 : 1) * e.drive * h) / (p.w / 2); }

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
            const D = e.veh ? e.cda : e.p.am || 0.005, L = e.veh ? e.cla : 0, k = 0.5 * rho * v; ax -= k * (D * vx + L * vy); ay -= k * (D * vy - L * vx); if (dt === 0) e.q = 0.5 * rho * v * v;
          } else if (dt === 0) e.q = 0;
          if (e.veh) { if (e.F) { const a = e.F / (e.m0 - e.flow * dt), t = e.th + e.fd; ax += a * Math.cos(t); ay += a * Math.sin(t); } if (e.shove) { ax += e.shove[0]; ay += e.shove[1]; } }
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
        if (!e.veh || e.gone || e.down || !e.main) continue; const q = this.sight(e), by = e.auto || e.p.pilot, on = e.phase === 'pad'; if (!on && q.h < 60 && q.gv > 0.5) most = Math.min(most, 4); if (!on && e.veh.ctrl) for (const o of this.small) if (o !== e && o.veh && !o.gone && !o.down && o.main === e.main && (o.veh.ctrl || !o.from) && Math.hypot(o.X - e.X, o.Y - e.Y) < 250 + o.veh.R + e.veh.R) most = Math.min(most, 10);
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
          if (e.phase === 'pad' && !e.gone && !e.landed && RISES(e.p) && !e.auto) { const w = Math.max(0, e.p.wait * 60 + (e.p.born || 0) - this.t); if (w <= 0) { if (!Rocketry.lit(e.veh).length) this.halt = true; this.light(e); } else most = Math.min(most, w); }
          const b = this.waiting(e); if (b && b.w === 't') { const w = e.t0 + b.v - this.t; if (w <= 1e-6) { this.ignite(e, b); continue; } most = Math.min(most, w); }
        }
        most = this.closing(most); const watch = plan.filter((e) => { const b = this.waiting(e); return b && b.w !== 't'; }).map((e) => [e, this.waiting(e), this.sign(e, this.waiting(e))]);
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
        this.meet(h); this.sort();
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
    waiting(e) { if ((!e.p.plan && !e.todo && !e.made) || e.p.pilot === 'land' || e.phase === 'pad' || e.phase === 'up' || e.gone || e.down || e.burn) return null; if (e.t0 === undefined) e.t0 = this.t; e.todo ||= e.made?.map((q) => ({ ...q })) || readPlan(e.p.plan); return e.todo[e.next || 0] || null; }
    /** What changes its sign when it is time. */
    sign(e, b) {
      const P = e.main; if (!P) return null;
      const dx = e.X - P.X, dy = e.Y - P.Y, vx = e.VX - P.VX, vy = e.VY - P.VY;
      if (b.w === 'near' || b.w === 'far') return [dx * vx + dy * vy, P];
      if (b.w === 'h') return [Math.hypot(dx, dy) - P.R - b.v * 1000, P];
      const q = this.one(b.of) || [...this.els.values()].find((o) => o.c.name === b.of); if (!q || q.X === undefined || q === e) return null; if (b.w === 'close') return q.main === P ? [(q.X - e.X) * (q.VX - e.VX) + (q.Y - e.Y) * (q.VY - e.VY), P] : null;
      const c = q.main && q.main !== P && P.main === q.main ? [P.main, P] : [P, e];      // (from a planet to another planet: as the planet it is at sees it)
      const a = Math.atan2(q.Y - c[0].Y, q.X - c[0].X) - Math.atan2(c[1].Y - c[0].Y, c[1].X - c[0].X) - b.v * RAD; return [Math.sin(a), P, Math.cos(a)];
    }
    crossed(b, s0, s1) { if (s0[1] !== s1[1]) return false; if (b.w === 'near' || b.w === 'close') return s0[0] < 0 && s1[0] >= 0; if (b.w === 'far') return s0[0] > 0 && s1[0] <= 0; return s0[0] !== 0 && s0[0] * s1[0] <= 0 && (b.w !== 'ahead' || s1[2] > 0); }
    ignite(e, b) {
      e.next = (e.next || 0) + 1; e.t0 = this.t;
      const P = e.main; if (!P) return; if (e.veh) this.halt = true;
      if ((b.d === 'c' || b.d === 'm') && e.veh) { e.burn = { d: b.d, of: b.of, dv: 1, left: 1 }; return; }
      if (b.d === 'm') { const T = this.one(b.of); if (T) this.push(e, T.VX - e.VX, T.VY - e.VY); return; }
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
        const v = e.veh, P = e.main, C = this.cheats; if (!P || e.down || e.gone || !v.parts.length) return; const U = e.use, dv = e.F ? (e.flow ? (e.F / e.flow) * Math.log(e.m0 / Math.max(1, e.m0 - e.flow * h)) : (e.F / e.m0) * h) : 0; e.felt = e.F ? e.F / e.m0 : 0;
        if (U?.F && !C.fuel) Rocketry.burn(v, U, h); if (e.pumping) { const { a, b } = e.pumping, B = v.tanks[b], x = Rocketry.pump(v, a, b, Math.max(20, 0.03 * (v.tanks[a]?.cap || 0)) * h); if (!(x > 0) || !B) e.pumping = null; }
        if (e.phase !== 'pad') e.dv += dv; const q = e.see || this.sight(e), own = e.p.pilot === 'hand' && !e.auto; e.qmax = Math.max(e.qmax, e.q || 0); if (e.phase === 'pad') { this.drives(e, h); return; }
        if (e.q) e.felt = Math.max(e.felt, Math.hypot(e.F / e.m0, e.q * Math.hypot(e.cda, e.cla)));
        if (e.burn && e.burn.d !== 'c' && e.burn.d !== 'm') { e.burn.left -= dv; if (e.burn.left <= 1e-4 * e.burn.dv + 1e-3) { e.burn = null; e.t0 = this.t; v.thr = 0; } }
        this.turns(e, q, h); if (!C.heat) this.heat(e, q, h); else { e.flux = 0; e.hot = 0; for (const p of v.parts) p.hot = 0; } if (e.gone || e.down) return;
        // the next stage by itself: when what it lets go is empty
        const let_ = !own || e.p.self; if (let_ && v.stages[v.next] && (e.phase === 'up' || e.burn || (own && v.thr > 0 && v.parts.some((p) => p.on))) && Rocketry.due(v, q.rho < 3e-5)) this.stage(e);
        else if ((e.phase === 'up' || e.burn) && !Rocketry.lit(v).length && !v.stages.slice(v.next).some((g) => g.some((i) => ['engine', 'srb'].includes(v.by.get(i)?.k)))) { if (e.burn) this.empty(e); else { this.wrong(`${e.c.name}: the fuel ran out before it was in orbit`, e); this.news = true; } e.phase = 'fly'; e.burn = null; e.todo = []; }
        if (e.phase === 'up') { const z = this.sight(e), vt = z.vt * (e.p.dir === 'cw' ? -1 : 1); if (vt >= Math.sqrt(P.mu / z.r) * 0.99998 && z.h > Math.min(e.p.h * 600, 1e5)) { e.phase = 'orbit'; e.t0 = this.t; e.orbitAt = this.t; v.thr = 0; this.told(e, 'orbit'); } }
        return;
      } else if (e.burn) {
        const dv = Math.min(e.burn.left, e.flow ? e.p.isp * G0 * Math.log(e.m0 / Math.max(1, e.m0 - e.flow * h)) : (e.p.thrust * 1000 * h) / e.m0); e.burn.left -= dv; e.dv += dv;
        if (!e.p.ideal) { e.left = Math.max(0, (e.left ?? e.p.fuel) - (e.flow * h) / 1000); if (e.left <= 1e-9) { e.burn = null; this.empty(e); return; } }
        if (e.burn.left <= 1e-6 * e.burn.dv) { e.burn = null; e.t0 = this.t; }
      }
    }
    /** How it turns: its engines' push beside its middle, the air, and what it does against that (engines that swivel, wheels inside, jets). */
    turns(e, q, h) {
      const v = e.veh, qd = q.rho && !this.cheats.air ? 0.5 * q.rho * q.gv ** 2 : 0; e.jet = 0;
      if (e.aim !== null && e.aim !== undefined) { const off = wrap(e.aim - e.th - (v.face || 0)), most = (e.auto || e.phase === 'up' || q.h < 3000 ? 0.9 : 0.35) * h; e.th += clamp(off, -most, most); e.w = 0; return; }
      const out = (e.use?.M || 0) + qd * (e.mom || 0); let T = 0; const [, jt] = this.jets(e);
      if (v.ctrl) {
        const wheels = v.parts.reduce((s, p) => { const T = Rocketry.ITEMS[p.k]; return T.wheel ? s + T.wheel * (p.w / T.w) ** 2 : s; }, 0) * 1e4, acc = clamp((wheels + jt + (e.use?.turn || 0)) / v.I, 0.1, 1.1); let al;
        if (e.turnTo) al = e.turnTo * acc * (Math.sign(e.w) === e.turnTo && Math.abs(e.w) > 0.7 ? 0 : 1);
        else if (e.hold) { const T_ = this.targetOf(e), H = e.hold, s = q.vt < 0 ? -1 : 1, low = q.h < 0.02 * q.P.R || q.rho > 1e-3, w = H === 'u' ? [q.ux, q.uy] : H === 'l' ? [-q.uy * s, q.ux * s] : H === 't' || H === 'a' ? (T_ ? [(T_.X - e.X) * (H === 'a' ? -1 : 1), (T_.Y - e.Y) * (H === 'a' ? -1 : 1)] : [q.ux, q.uy]) : H === 'm' ? (T_ ? [T_.VX - e.VX, T_.VY - e.VY] : [q.ux, q.uy]) : this.wayOf(H, q.ux, q.uy, ...(low ? [q.gx, q.gy] : [q.vx, q.vy])), a = (H === 'f' || H === 'b') && low && (q.gv < 3 || (H === 'f' && q.gv < 70 && q.vr > 0.985 * q.gv)) ? Math.atan2(q.uy, q.ux) : Math.atan2(w[1], w[0]), off = wrap(a - e.th - (v.face || 0)); if (!e.use?.F && qd < 1 && Math.abs(off) < 0.03 && Math.abs(e.w) < 0.02) { e.th += off; e.w = 0; e.still = true; return; } if (h > 0.25) { e.th += clamp(off, -0.4 * h, 0.4 * h); e.w = 0; return; } const rate = Math.sign(off) * Math.min(Math.sqrt(1.1 * acc * Math.abs(off)), 0.7, Math.abs(off) * 1.6); al = (rate - e.w) / 0.3; } else { if (!e.use?.F && qd < 1 && Math.abs(e.w) < 2e-3) { e.w = 0; return; } al = -e.w / 0.3; }
        T = clamp(al * v.I - out, -acc * v.I, acc * v.I); e.jet = jt && Math.abs(al) > 0.03 ? Math.sign(T) : 0;
      }
      e.w += ((T + out) / v.I) * h; e.w *= Math.exp(-h * ((qd * widestOf(v) * v.R ** 2 * 0.25) / v.I / Math.max(20, q.gv) + (e.hung ? 0.8 : 0))); e.w = clamp(e.w, -4, 4); e.th += e.w * h;
    }
    /** The heat of the air rushing by (Sutton and Graves): what goes first gets it, and shelters the rest. A part that has had too much is gone. */
    heat(e, q, h) {
      const v = e.veh; e.flux = 0; if (!(q.rho > 1e-9) || q.gv < 600) { if (e.hot) { let m = 0; for (const p of v.parts) { p.hot = Math.max(0, (p.hot || 0) - 0.3 * h); m = Math.max(m, p.hot); } e.hot = m; } return; }
      const f = Rocketry.flow(v, Math.atan2(q.gy, q.gx) - e.th + Math.PI / 2), hit = new Map(f.skin); let m = 0; const dead = []; e.flux = 1.74e-4 * Math.sqrt(q.rho / Math.max(0.1, widestOf(v) / 2)) * q.gv ** 3;
      for (const p of v.parts) { const s = hit.get(p) || 0, own = Math.max(0.02, p.w * Math.min(p.w, p.h)), k = Math.min(1, s / (0.12 * own)), flux = k * 1.74e-4 * Math.sqrt(q.rho / Math.max(0.15, p.w / 2)) * q.gv ** 3, can = Rocketry.ITEMS[p.k].heat || 6e5; p.hot = Math.max(0, (p.hot || 0) + (flux / can - 1) * h * (flux > can ? 1 : 0.3)); m = Math.max(m, p.hot); if (p.hot > 8) dead.push(p.id); }
      e.hot = m; if (dead.length) this.breaks(e, dead, 'burn');
    }
    /** Parts of it are destroyed; what hung on them comes loose. */
    breaks(e, ids, how) {
      const v = e.veh, L = ids.map((i) => v.by.get(i)).filter(Boolean); if (!L.length) return; const had = v.ctrl, on = e.main; for (const p of L) { const [x, y] = this.arm(e, p.x, p.y); (this.bangs ||= []).push({ on, a: Math.atan2(e.Y + y - on.Y, e.X + x - on.X) - this.turnRate(on) * this.t, r: Math.hypot(e.X + x - on.X, e.Y + y - on.Y), t: this.t, at: performance.now(), d: Math.min(12, Math.max(1, p.b)), bx: e.X + x - on.X, by: e.Y + y - on.Y, vx: e.VX - on.VX, vy: e.VY - on.VY, X: e.X + x, Y: e.Y + y, VX: e.VX, VY: e.VY, how }); } if (this.bangs?.length > 40) this.bangs.splice(0, 20);
      if (L.length === v.parts.length) { this.lose(e, how, e.main, e.see?.gv || 0); return; } this.change(e, (u) => { u.parts = u.parts.filter((p) => !L.includes(p)); return { away: Rocketry.part(u), bare: [] }; }, { kick: 1.5, of: { bit: true } }); this.told(e, 'broke', { n: L.length, how }); if (had && !e.veh.ctrl) { this.told(e, how); if (e.c.type === 'rocket') { this.wrong(how === 'burn' ? `${e.c.name}: it burned up in the air` : `${e.c.name}: nobody can control it any more`, e); this.news = true; } e.phase = e.phase === 'pad' ? 'pad' : 'fly'; e.burn = null; e.todo = []; }
    }
    /** On the ground: its lowest points push back and rub, hard knocks break what hits; once it is still, it stands. */
    touch(e, P, dt) {
      const v = e.veh, w = this.turnRate(P), C = this.cheats, [ux, uy] = unit(e.X - P.X, e.Y - P.Y), r0 = Math.hypot(e.X - P.X, e.Y - P.Y), c = Math.sin(e.th), s = -Math.cos(e.th), pts = []; e.low = this.lowOf(e, ux, uy); const gap = r0 - P.R - e.low; if (gap > 0.03) { e.rest = 0; return; } const gvx = P.VX - w * (e.Y - P.Y), gvy = P.VY + w * (e.X - P.X);
      for (const [x, y, p] of v.feet) { const dx = x - v.cx, dy = y - v.cy, rx = c * dx - s * dy, ry = s * dx + c * dy, n = rx * ux + ry * uy; if (n > -e.low + 0.06) continue; const V = [e.VX - gvx - e.w * ry, e.VY - gvy + e.w * rx]; pts.push({ rx, ry, p, vn: V[0] * ux + V[1] * uy, jn: 0, jt: 0 }); } if (!pts.length) return; const hit = Math.max(0, ...pts.map((o) => -o.vn)), all = Math.hypot(e.VX - gvx, e.VY - gvy);
      if (this.scene.blind && hit > 0.5) { e.hit = all; e.down = { on: P, a: Math.atan2(uy, ux), t: this.t }; e.phase = 'down'; return; } if (hit > 0.4) e.touch = Math.max(hit, this.t - (e.touchAt ?? -9) < 3 ? e.touch || 0 : 0), e.touchAt = this.t;
      if (!C.hard) { if (Math.max(hit, all * 0.7) > 45) { this.lose(e, 'crash', P, all); return; } const soft = v.parts.some((p) => p.open === 1) ? 1.6 : 1, dead = [...new Set(pts.filter((o) => -o.vn > Rocketry.ITEMS[o.p.k].hold * soft + (o.p.k === 'legs' && !o.p.out ? -5 : 0)).map((o) => o.p.id))]; if (dead.length) { const loss = 0.75; this.breaks(e, dead, 'crash'); if (e.gone || e.down) return; e.VX = gvx + (e.VX - gvx) * loss; e.VY = gvy + (e.VY - gvy) * loss; return; } }
      const m = v.M, I = v.I, tx = -uy, ty = ux; for (let it = 0; it < 10; it++) for (const o of pts) { const mu = o.p.k === 'wheel' ? 0.06 : 0.75; let vx = e.VX - gvx - e.w * o.ry, vy = e.VY - gvy + e.w * o.rx, rn = o.rx * uy - o.ry * ux, kn = 1 / m + (rn * rn) / I, j = -(vx * ux + vy * uy) / kn, j1 = Math.max(0, o.jn + j); j = j1 - o.jn; o.jn = j1; e.VX += (j * ux) / m; e.VY += (j * uy) / m; e.w += (rn * j) / I; vx = e.VX - gvx - e.w * o.ry; vy = e.VY - gvy + e.w * o.rx; const rt = o.rx * ty - o.ry * tx, kt = 1 / m + (rt * rt) / I; let f = -(vx * tx + vy * ty) / kt; const f1 = clamp(o.jt + f, -mu * o.jn, mu * o.jn); f = f1 - o.jt; o.jt = f1; e.VX += (f * tx) / m; e.VY += (f * ty) / m; e.w += (rt * f) / I; }
      if (gap < 0) { e.X -= ux * gap * 0.9; e.Y -= uy * gap * 0.9; } const vv = Math.hypot(e.VX - gvx, e.VY - gvy), still = vv < 0.35 && Math.abs(e.w) < 0.03; e.rest = still ? (e.rest || 0) + dt : 0; const L = pts.map((o) => o.rx * tx + o.ry * ty), over = Math.min(...L) <= 0.02 && Math.max(...L) >= -0.02;
      if (e.rest > 0.5 && over) { const tilt = wrap(e.th - Math.atan2(uy, ux)); if (e.F && (e.F / m) * Math.cos(tilt + e.fd) > (e.see?.g || 9.8)) return; this.pad(e, P, Math.atan2(uy, ux), tilt); e.landed = true; e.braking = false; e.burn = null; if (e.p.pilot !== 'hand' || e.auto) v.thr = 0; for (const p of v.parts) if (p.open === 1) p.open = 3; this.told(e, 'land'); this.h = 0; }
    }
    /** Crafts that run into each other. */
    bumps() {
      const C = this.small.filter((e) => e.veh && !e.gone && !e.down && e.main && e.veh.parts.length); for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
        const a = C[i], b = C[j]; if (a.main !== b.main || (a.phase === 'pad' && b.phase === 'pad')) continue; const dx = b.X - a.X, dy = b.Y - a.Y; if (dx * dx + dy * dy > (a.veh.R + b.veh.R + 0.5) ** 2) continue; if ((a.from === b.id || b.from === a.id || (a.from && a.from === b.from)) && this.t - Math.max(a.apart || -9, b.apart || -9) < 4) continue;
        const A = a.veh, B = b.veh, shape = (e, p) => p.hull.map(([x, y]) => { const [u, w] = this.arm(e, x, y); return [u + e.X - a.X, w + e.Y - a.Y]; }), SB = new Map(); let worst = null;
        for (const p of A.parts) { if (p.in) continue; const [px, py] = this.arm(a, p.x, p.y); if (Math.hypot(px - dx, py - dy) > p.b + B.R) continue; let hp = null; for (const q of B.parts) { if (q.in) continue; const [qx, qy] = this.arm(b, q.x, q.y); if (Math.hypot(qx + dx - px, qy + dy - py) > p.b + q.b) continue; if (p.k === 'dock' && q.k === 'dock') continue; hp ||= shape(a, p); let hq = SB.get(q); if (!hq) SB.set(q, (hq = shape(b, q))); const o = clash(hp, hq); if (o && (!worst || o.d > worst.d)) worst = { ...o, p, q }; } } if (!worst) continue;
        const { nx, ny, x, y, d, p, q } = worst, ma = a.phase === 'pad' ? 0 : 1 / A.M, mb = b.phase === 'pad' ? 0 : 1 / B.M, ia = ma ? 1 / A.I : 0, ib = mb ? 1 / B.I : 0, bx = x - dx, by = y - dy, rv = [b.VX - b.w * by - a.VX + a.w * y, b.VY + b.w * bx - a.VY - a.w * x], vn = rv[0] * nx + rv[1] * ny, ra = x * ny - y * nx, rb = bx * ny - by * nx;
        if (vn < 0) { if (this.scene.blind) { a.down = b.down = null; } const J = (-(1.12) * vn) / (ma + mb + ra * ra * ia + rb * rb * ib); a.VX -= J * nx * ma; a.VY -= J * ny * ma; a.w -= ra * J * ia; b.VX += J * nx * mb; b.VY += J * ny * mb; b.w += rb * J * ib; if (-vn > 0.6) this.told(a, 'bump', { v: -vn, with: b.id }); if (a.phase === 'pad' && J / A.M > 0.7) { a.phase = 'fly'; a.pad = null; } if (b.phase === 'pad' && J / B.M > 0.7) { b.phase = 'fly'; b.pad = null; }
          if (!this.cheats.hard && !this.scene.blind) { const da = -vn > Rocketry.ITEMS[p.k].hold, db = -vn > Rocketry.ITEMS[q.k].hold; if (da) this.breaks(a, [p.id], 'crash'); if (db) this.breaks(b, [q.id], 'crash'); if (da || db) { this.h = 0.01; return; } } }
        const m = ma + mb || 1, push = Math.min(d, 0.3) * 0.8; a.X -= (nx * push * ma) / m; a.Y -= (ny * push * ma) / m; b.X += (nx * push * mb) / m; b.Y += (ny * push * mb) / m;
      }
    }
    /** How long a step may be for two that come near each other. */
    closing(most) { const C = this.small.filter((e) => e.veh && !e.gone && !e.down && e.main && e.phase !== 'pad'), D = this.small.filter((e) => e.veh && !e.gone && !e.down && e.main); for (const a of C) for (const b of D) { if (a === b || a.main !== b.main || (!a.veh.ctrl && !b.veh.ctrl)) continue; const dx = b.X - a.X, dy = b.Y - a.Y, vx = b.VX - a.VX, vy = b.VY - a.VY, d = Math.hypot(dx, dy), gap = d - a.veh.R - b.veh.R; if (gap > 2e5) continue; const v = -(dx * vx + dy * vy) / (d || 1); if (gap < 2 && Math.hypot(vx, vy) > 0.01) most = Math.min(most, 1 / 60); else if (v > 0.02) most = Math.min(most, Math.max(1 / 60, gap / (2.5 * v))); } return most; }
    /** What has run into something. */
    meet(dt = 0) {
      for (const a of this.big) for (const b of this.big) {
        if (a === b || a.gone || b.gone || a.m < b.m || (a.m === b.m && a.i > b.i)) continue;
        if (Math.hypot(a.X - b.X, a.Y - b.Y) < a.R + b.R) {              // they become one
          const m = a.m + b.m; for (const k of ['X', 'Y', 'VX', 'VY']) a[k] = (a[k] * a.m + b[k] * b.m) / m;
          if (a.c.type === 'hole') a.R *= m / a.m; else a.R = Math.cbrt(a.R ** 3 + b.R ** 3);
          a.m = m; a.mu = G * m; b.gone = true; b.into = a; this.h = 0; this.hits++;
        }
      }
      for (const e of [...this.small]) {
        if (e.gone || e.down || e.phase === 'pad') { const D = e.down; if (e.phase === 'pad' && !e.gone) this.stand(e); else if (D) { const o = D.on.into || D.on, w = this.turnRate(D.on), a = D.a + w * (this.t - D.t), R = D.r || D.on.R; e.X = o.X + R * Math.cos(a); e.Y = o.Y + R * Math.sin(a); e.VX = o.VX - w * (e.Y - o.Y); e.VY = o.VY + w * (e.X - o.X); } continue; }
        for (const b of this.big) { if (b.gone) continue; const d = Math.hypot(e.X - b.X, e.Y - b.Y); if (e.veh && b.c.type !== 'star' && b.c.type !== 'hole') { if (d < b.R + e.veh.R + 0.1) { this.touch(e, b, dt); if (e.gone || e.down) break; } continue; } if (d < b.R * (1 - 1e-9)) {
          e.hit = Math.hypot(e.VX - b.VX, e.VY - b.VY); e.down = { on: b, a: Math.atan2(e.Y - b.Y, e.X - b.X), t: this.t }; e.burn = null; e.phase = e.phase && 'down';
          if (e.c.type !== 'comet') { this.wrong(b.c.type === 'hole' ? `${e.c.name}: it fell into the black hole` : `${e.c.name}: it hit ${this.said(b.c)} at ${fmtQ(e.hit / 1000, 'km/s')}`, e); this.news = true; }
          break;
        } }
      }
      if (this.small.filter((e) => e.veh).length > 1) { this.lastH = dt; if (!this.scene.blind) { if (!this.dockings()) this.bumps(); } }
    }
    /** A rocket (or a piece of one) is lost. */
    lose(e, how, b = e.main, v = 0) {
      e.boom = { a: Math.atan2(e.Y - b.Y, e.X - b.X), r: Math.max(b.R, Math.hypot(e.X - b.X, e.Y - b.Y) - (how === 'crash' ? e.low || 0 : 0)), t: this.t, on: b, at: performance.now(), how, v, d: e.veh ? Math.max(1, Math.min(Rocketry.widest(e.veh), 14)) : 2, l: e.veh ? Rocketry.length(e.veh) : 4 }; e.hit = v; e.down = { on: b, a: Math.atan2(e.Y - b.Y, e.X - b.X), t: this.t, r: e.boom.r }; e.phase = 'down'; e.burn = null; if (e.veh) e.veh.thr = 0; this.told(e, how); this.h = 0; if (e.c.type !== 'rocket') { e.gone = how === 'burn'; return; }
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
    /* ----- the state of it all, for a file and for going back in time ----- */
    save(full = false) {
      const n = (x) => (Number.isInteger(x) ? x : +x.toPrecision(13)), at = (q) => q && { on: q.on.id, a: n(q.a), ...(q.tilt ? { tilt: n(q.tilt) } : {}), ...(q.t !== undefined ? { t: n(q.t) } : {}), ...(q.r !== undefined ? { r: n(q.r) } : {}) }, thin = (T) => { const L = [], N = T.length / 2, s = Math.max(1, Math.ceil(N / 160)); for (let i = 0; i < N; i += s) L.push(+T[2 * i].toPrecision(7), +T[2 * i + 1].toPrecision(7)); return L; };
      const one = (e) => {
        const q = {}; for (const k of KEEP.num) if (Number.isFinite(e[k]) && (e[k] !== 0 || k === 'next')) q[k] = n(e[k]); for (const k of KEEP.str) if (typeof e[k] === 'string' && e[k]) q[k] = e[k]; for (const k of KEEP.is) if (e[k]) q[k] = 1; for (const k of ['pad', 'site', 'down']) if (e[k]) q[k] = at(e[k]);
        if (e.todo) q.todo = writePlan(e.todo); if (e.made) q.made = writePlan(e.made); if (e.burn) { const b = e.burn; q.burn = { d: b.d, dv: n(b.dv || 0), left: n(b.left || 0), ...(b.of ? { of: b.of } : {}) }; } if (e.pumping) q.pump = [e.pumping.a, e.pumping.b]; if (e.into) q.into = e.into.id; if (e.keeps) q.keeps = [e.keeps.P.id, e.keeps.Q.id, n(e.keeps.a), n(e.keeps.b)]; if (e.veh) q.veh = Rocketry.pack(e.veh); if (full || !e.veh) { if (e.trail?.length) q.trail = thin(e.trail); if (e.trail2?.length) q.trail2 = thin(e.trail2); } return q;
      };
      const E = {}; for (const e of this.move) if (!this.shedding.includes(e)) E[e.id] = one(e); const out = { v: 1, t: n(this.t), n: this.shedCount || 0, E, S: this.shedding.filter((d) => !d.gone && d.veh?.parts.length && !(d.of?.shell && !full)).map((d) => ({ id: d.id, from: d.from, p: { color: d.p.color, self: d.p.self ? 1 : 0, dir: d.p.dir, h: d.p.h }, ...(d.of?.bit ? { bit: 1 } : {}), ...(d.of?.shell ? { shell: 1 } : {}), ...one(d) })) };
      if (this.fx0 !== undefined) out.f = [this.fx0, this.fy0, this.fa0 ?? 0].map(n); if (full && this.dust.reduce((s, D) => s + D.n, 0) <= 8000) out.dust = Object.fromEntries(this.dust.map((D) => [D.e.id, ['x', 'y', 'vx', 'vy'].map((k) => Array.from(D[k], (x) => +x.toPrecision(7)))])); return out;
    }
    /** Goes on from a saved state. It comes from a file: only what makes sense is taken. Says whether it could. */
    restore(s) {
      if (!s || typeof s !== 'object' || !(s.t >= 0) || !Number.isFinite(s.t) || !s.E || typeof s.E !== 'object') return false; const name = (x) => (typeof x === 'string' && x.length <= 64 ? x : ''), big = (id) => this.big.find((b) => b.id === id), num = (x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e26;
      const mine = new Set(this.shedding); this.shedding = []; this.small = this.small.filter((e) => !mine.has(e)); this.move = this.move.filter((e) => !mine.has(e)); this.t = s.t; this.h = 0; this.happened = []; this.errors = this.errors.filter((e) => !e.places?.length); this.shedCount = clamp(Math.round(+s.n || 0), 0, 1e6);
      const line = (T) => (Array.isArray(T) && T.length <= 800 && T.length % 2 === 0 && T.every(num) ? T.slice() : []), at = (q) => { const on = q && big(q.on); return on && num(q.a) ? { on, a: q.a, tilt: num(q.tilt) ? q.tilt : 0, ...(num(q.t) ? { t: q.t } : {}), ...(num(q.r) ? { r: q.r } : {}) } : null; };
      const put = (e, q) => {
        for (const k of KEEP.num) if (num(q[k])) e[k] = q[k]; else if (k !== 't0' && k !== 'orbitAt' && k !== 'left' && k in e && !['X', 'Y', 'VX', 'VY'].includes(k)) e[k] = 0; if (q.t0 === undefined) e.t0 = undefined; for (const k of KEEP.str) e[k] = name(q[k]); for (const k of KEEP.is) e[k] = !!q[k]; if (!e.auto) e.auto = null; if (!e.docked) e.docked = null; for (const k of ['pad', 'site', 'down']) e[k] = at(q[k]); if (!e.site) delete e.site;
        e.todo = typeof q.todo === 'string' ? readPlan(q.todo) : undefined; e.made = typeof q.made === 'string' ? readPlan(q.made) : null; const b = q.burn; e.burn = b && Object.hasOwn(WAY, b.d) && num(b.left) ? { d: b.d, dv: num(b.dv) ? b.dv : b.left, left: b.left, of: name(b.of) } : null; e.pumping = Array.isArray(q.pump) && q.pump.every(Number.isInteger) ? { a: q.pump[0], b: q.pump[1] } : null; if (q.into && big(q.into)) e.into = big(q.into); if (Array.isArray(q.keeps) && big(q.keeps[0]) && big(q.keeps[1]) && num(q.keeps[2]) && num(q.keeps[3])) e.keeps = { P: big(q.keeps[0]), Q: big(q.keeps[1]), a: q.keeps[2], b: q.keeps[3] };
        e.trail = line(q.trail); if (q.trail2) e.trail2 = line(q.trail2); e.see = e.use = e.boom = null; e.turnTo = 0; e.F = e.flow = 0; e.aim = e.shove = e.push = null; if (q.phase && !['pad', 'up', 'fly', 'orbit', 'down'].includes(q.phase)) e.phase = 'fly'; if (e.phase === 'pad' && !e.pad) e.phase = 'fly';
      };
      for (const e of this.move) { const q = Object.hasOwn(s.E, e.id) ? s.E[e.id] : null; if (!q || !num(q.X ?? 0) || !num(q.Y ?? 0)) continue; for (const k of ['X', 'Y', 'VX', 'VY']) e[k] = 0; const m = [e.m, e.mu, e.R]; put(e, q); if (!(e.m > 0) && m[0]) [e.m, e.mu, e.R] = m; if (q.veh) { const v = Rocketry.unpack(q.veh); if (v) e.veh = v; } }
      for (const q of (Array.isArray(s.S) ? s.S : []).slice(0, 80)) { const veh = Rocketry.unpack(q?.veh), id = name(q?.id); if (!veh || !id || this.one_(id)) continue; const p = q.p || {}, e = { id, c: { id: '', type: 'part', props: {}, name: '' }, def: null, p: { ideal: true, plan: '', color: Object.hasOwn(TINTS, p.color) ? p.color : 'Orange', thrust: 0, am: 0.005, pilot: 'hand', self: !!p.self, dir: p.dir === 'cw' ? 'cw' : 'ccw', h: num(p.h) ? p.h : 250 }, world: this, ends: [], P: [[0, 0]], X: 0, Y: 0, VX: 0, VY: 0, trail: [], from: name(q.from), of: { ...(q.bit ? { bit: true } : {}), ...(q.shell ? { shell: true } : {}) }, dv: 0, felt: 0, cda: 0, cla: 0, mom: 0, m0: veh.M, th: 0, w: 0, hold: '', hot: 0, qmax: 0, phase: 'fly', veh }; put(e, q); e.i = this.move.length; this.move.push(e); this.small.push(e); this.shedding.push(e); }
      this.move.forEach((e, i) => { e.i = i; }); if (Array.isArray(s.f) && s.f.every(num)) [this.fx0, this.fy0, this.fa0] = s.f; if (s.dust && typeof s.dust === 'object') for (const D of this.dust) { const q = Object.hasOwn(s.dust, D.e.id) ? s.dust[D.e.id] : null; if (Array.isArray(q) && q.length === 4 && q.every((L) => Array.isArray(L) && L.length === D.n && L.every(num))) ['x', 'y', 'vx', 'vy'].forEach((k, i) => D[k].set(q[i])); }
      this.sort(); for (const e of this.small) { if (e.pad) this.stand(e); else if (e.veh && e.main) e.low = this.lowOf(e, ...unit(e.X - e.main.X, e.Y - e.main.Y)); } this.ahead = null; this.place(); return true;
    }
    one_(id) { return this.els.get(id) || this.shedding.find((o) => o.id === id); }
    copyState(o) {
      this.t = o.t; this.h = 0;
      // (one that has been put on its pad since, or changed while it still stands there, is as it is drawn; its twins too)
      const anew = new Set(this.small.filter((e) => { const w = o.els.get(e.id); return e.veh && e.c.type === 'rocket' && (!w || (w.phase === 'pad' && !w.landed && e.built !== w.built)); }).map((e) => e.id)), base = (d) => d.id.split('/')[0];
      const own = new Set(['id', 'c', 'def', 'p', 'world', 'main', 'todo', 'twins', 'built']), new_ = this.shedding.filter((d) => anew.has(base(d))), mine = new Set(this.shedding.filter((d) => !new_.includes(d))); this.shedding = new_; this.small = this.small.filter((e) => !mine.has(e)); this.move = this.move.filter((e) => !mine.has(e)); this.move.forEach((e, i) => { e.i = i; });
      for (const [id, e] of this.els) { const w = o.els.get(id); if (!w || w.X === undefined || anew.has(id)) continue; for (const k in w) if (!own.has(k)) e[k] = w[k]; for (const k of ['into']) if (w[k]) e[k] = this.els.get(w[k].id); if (w.veh) e.veh = Rocketry.clone(w.veh); if (w.keeps) e.keeps = { ...w.keeps, P: this.els.get(w.keeps.P.id), Q: this.els.get(w.keeps.Q.id) }; if (w.site) e.site = { ...w.site, on: this.els.get(w.site.on.id) }; e.see = null; e.use = null; if (w.pad) e.pad = { ...w.pad, on: this.els.get(w.pad.on.id) }; if (w.down) e.down = { ...w.down, on: this.els.get(w.down.on.id) }; e.P = w.P.map((p) => p.slice()); if (w.boom) e.boom = { ...w.boom, on: this.els.get(w.boom.on.id) || w.boom.on }; if (o.settings.frame !== this.settings.frame || o.settings.turn !== this.settings.turn) { e.trail = []; e.trail2 = e.trail2 && []; } }
      { this.shedCount = Math.max(o.shedCount || 0, this.shedCount || 0); this.happened = o.happened; for (const d of new_) if (o.shedding.some((q) => q.id === d.id)) d.id = `${base(d)}/${++this.shedCount}`; for (const d of o.shedding) { if (anew.has(base(d)) && d.phase === 'pad' && d.own || !o.els.has(base(d)) || !this.els.has(base(d)) && d.phase === 'pad') continue; if (this.scene.blind && !d.veh?.ctrl) continue; const n = { ...d, p: { ...d.p }, world: this, main: null, see: null, trail: d.trail, veh: Rocketry.clone(d.veh), P: d.P.map((p) => p.slice()) }; for (const k of ['pad', 'site', 'down', 'boom']) if (n[k]) n[k] = { ...n[k], on: this.els.get(n[k].on.id) }; n.i = this.move.length; this.move.push(n); this.small.push(n); this.shedding.push(n); } }
      for (const D of this.dust) { const w = o.dust.find((q) => q.e.id === D.e.id && q.n === D.n); if (w) for (const k of ['x', 'y', 'vx', 'vy']) D[k] = w[k]; }
      for (const k of ['fx0', 'fy0', 'fa0']) if (o[k] !== undefined && o.settings.frame === this.settings.frame && o.settings.turn === this.settings.turn) this[k] = o[k];
      if (!!o.out !== this.out) for (const e of this.move) [e.trail, e.trail2] = [e.trail2 || [], e.trail];
      this.errors.push(...o.errors.filter((e) => e.places.length)); this.sort(); for (const e of this.small) if (e.pad && (anew.has(e.id) || anew.has(base(e)))) this.stand(e); this.place();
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
      let A = this.ahead; if (A?.done && performance.now() - A.at > 350 && this.small.some((e) => e.F > 0 && e.veh && e.p.pilot === 'hand')) { this.before = A; A = null; } else if (A?.done) this.before = null;
      if (!A) {
        const w = new SpaceWorld({ ...this.scene, blind: true, settings: { ...this.settings, trails: false } }); w.copyState(this); w.dust = []; w.errors = []; w.tol = 1e-8;
        for (const e of this.small) { const f = w.one(e.id); if (!f) continue; f.todo = e.todo ? e.todo.map((q) => ({ ...q })) : undefined; f.burn = e.burn && { ...e.burn }; if (f.veh && e.p.pilot === 'hand') { f.veh.thr = 0; f.turnTo = 0; for (const p of f.veh.parts) p.on = false; } }
        let T = this.settings.ahead * DAY;
        if (!T) for (const e of this.small) {
          const o = this.orbit(e), pl = readPlan(e.p.plan); if (e.from && !e.veh?.ctrl) continue; if (e.veh && (e.phase === 'pad' || e.phase === 'up')) { T = Math.max(T, e.p.pilot === 'hand' ? 0 : 6500); continue; }
          if (!o) continue;
          let q = o.T < Infinity ? o.T * 1.02 : (6 * o.r) / o.v; const wait = pl.reduce((s, b) => s + (b.w === 't' ? b.v : 0), 0);
          if (pl.length) q = Math.max(q * 1.6 + wait, wait * 1.3); T = Math.max(T, q);
        }
        if (this.out && this.seenBy?.[1]) { const o = this.orbit(this.seenBy[1]); if (o?.T < T) T = o.T; }                    // (from outside, one time around says it all)
        A = this.ahead = { w, end: this.t + T, paths: new Map(), pts: 0, marks: [], at: performance.now() };
        for (const e of w.small) A.paths.set(e.id, [w.toBoard(e.X, e.Y)]);
        const seen = new Map(w.small.map((e) => [e.id, e.next || 0]));
        w.onStep = () => {
          for (const e of w.small) {
            if (e.gone || !A.paths.has(e.id)) continue; const L = A.paths.get(e.id), q = w.toBoard(e.X, e.Y), l = L[L.length - 1];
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
      let A = this.look(this.thumb ? 150 : 5); if (A && !A.done && this.before) { A = this.before; if (look.live) look.editor.dirty = true; }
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
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }, widestOf = (v) => Math.min(v.box[2] - v.box[0], v.box[3] - v.box[1]);
  /** Two outlines (convex) that overlap: how deep, which way out (from the first to the second), and where; or null. */
  function clash(A, B) {
    let d = Infinity, nx = 0, ny = 0; for (const [H, s] of [[A, 1], [B, -1]]) for (let i = 0; i < H.length; i++) { const [x1, y1] = H[i], [x2, y2] = H[(i + 1) % H.length], l = Math.hypot(x2 - x1, y2 - y1); if (l < 1e-6) continue; const ex = (y2 - y1) / l, ey = -(x2 - x1) / l; let a = -Infinity, b = Infinity; for (const [x, y] of H) a = Math.max(a, x * ex + y * ey); for (const [x, y] of H === A ? B : A) b = Math.min(b, x * ex + y * ey); const o = a - b; if (o <= 0) return null; if (o < d) { d = o; nx = ex * s; ny = ey * s; } }
    let x = 0, y = 0, n = 0; const add = (H, K) => { for (const [a, b] of H) if (Rocketry.holds(K, a, b)) { x += a; y += b; n++; } }; add(A, B); add(B, A); if (!n) { const m = (H) => H.reduce((q, p) => [q[0] + p[0] / H.length, q[1] + p[1] / H.length], [0, 0]), a = m(A), b = m(B); x = (a[0] + b[0]) / 2; y = (a[1] + b[1]) / 2; n = 1; } return { d, nx, ny, x: x / n, y: y / n };
  }
  /** Where something is on its orbit after t seconds (universal variables). */
  function kepler(mu, x, y, vx, vy, t) {
    const r0 = Math.hypot(x, y), v2 = vx * vx + vy * vy, rv = (x * vx + y * vy) / Math.sqrt(mu), al = 2 / r0 - v2 / mu, sm = Math.sqrt(mu); if (al > 0) t %= (2 * Math.PI) / (sm * al ** 1.5); let X = al > 0 ? sm * t * al : (sm * t) / r0; const cs = (z) => (z > 1e-6 ? [(1 - Math.cos(Math.sqrt(z))) / z, (Math.sqrt(z) - Math.sin(Math.sqrt(z))) / Math.sqrt(z) ** 3] : z < -1e-6 ? [(Math.cosh(Math.sqrt(-z)) - 1) / -z, (Math.sinh(Math.sqrt(-z)) - Math.sqrt(-z)) / Math.sqrt(-z) ** 3] : [0.5, 1 / 6]);
    for (let i = 0; i < 40; i++) { const z = al * X * X, [c, s] = cs(z), r = X * X * c + rv * X * (1 - z * s) + r0 * (1 - z * c), f = X ** 3 * s + rv * X * X * c + r0 * X * (1 - z * s) - sm * t, d = f / r; X -= d; if (!Number.isFinite(X)) return null; if (Math.abs(d) < 1e-7 * Math.abs(X) + 1e-9) break; } const z = al * X * X, [c, s] = cs(z), f = 1 - (X * X * c) / r0, g = t - (X ** 3 * s) / sm; return [f * x + g * vx, f * y + g * vy];
  }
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
  /** The air as it is seen: thinner and thinner, up to one height where it ends, at every zoom and on the map alike. */
  const airTop = (b) => (b.rho ? 12 * b.H : 0), AIRS = { earth: '#6fb6f2', mars: '#d8a47c', venus: '#e7c987', titan: '#d9a441' };
  const airK = (b, h) => { if (!b.rho || h >= airTop(b)) return 0; const f = h / airTop(b); return clamp((b.rho / 1.225) ** 0.1 * Math.exp((-0.3 * Math.max(0, h)) / b.H) * Math.min(1, (1 - f) * 3.5), 0, 1); };
  const airAt = (b, which, h) => { const k = airK(b, h); return mixA(mix(AIRS[which] || '#8fc0ea', '#ffffff', 0.3 * k * k), k); };
  function drawBody(g, c, P, el) {
    const [x, y] = P[0], ctx = g.ctx; if (el?.gone) return;
    const b = el?.R ? el : bodyOf(c), d = TYPES[c.type], r = shownR(c, el, g, d.least), col = b.color, own = c.props.which;
    ctx.save();
    if (b.rho && !g.bare && r * 1 === realR(c, el)) { const u = el?.world.unit || unitNow(), h = airTop(b) / u, q = ctx.createRadialGradient(x, y, r, x, y, r + h); for (let i = 0; i <= 12; i++) q.addColorStop(i / 12, airAt(b, own, (i / 12) * airTop(b))); ctx.beginPath(); ctx.arc(x, y, r + h, 0, 7); ctx.fillStyle = q; ctx.fill(); }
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
    const others = app.scene.components.filter((o) => o !== c && ['craft', 'rocket'].includes(o.type)).map((o) => ({ value: o.id, label: o.name || TYPES[o.type].name }));
    list.forEach((b, i) => {
      const box = document.createElement('div'); box.className = 'burn'; s.appendChild(box);
      const head = document.createElement('div'); head.className = 'burn-head'; head.innerHTML = `<b>${i + 1}</b>`; const x = document.createElement('button'); x.className = 'ibtn'; x.title = 'Delete'; x.innerHTML = ICONS.close; x.onclick = () => { list.splice(i, 1); save(); }; head.appendChild(x); box.appendChild(head);
      app.row(box, 'When', app.dropdown(Object.entries(WHEN).filter(([k]) => (k !== 'ahead' || bodies.length + others.length > 1) && (k !== 'close' || others.length || b.w === k)).map(([value, label]) => ({ value, label })), b.w, (v) => { b.w = v; if (v === 'ahead' && !bodies.concat(others).some((o) => o.value === b.of)) b.of = (bodies.length > 1 ? bodies : others)[0].value; if (v === 'close') { b.of = others[0].value; b.d = 'm'; } save(); }));
      if (b.w === 'close') app.row(box, 'Craft', app.dropdown(others, others.find((q) => q.value === b.of) ? b.of : '', (v) => { b.of = v; save(); }));
      if (b.w === 'ahead') app.row(box, 'Body', app.dropdown([...bodies, ...others], [...bodies, ...others].find((q) => q.value === b.of) ? b.of : app.scene.components.find((o) => o.name === b.of)?.id || '', (v) => { b.of = v; save(); }));
      if (b.w === 't') app.row(box, i ? 'After the last one' : 'After', app.numberInput(b.v / 3600, 'h', (v) => { b.v = v * 3600; save(); }, { min: 0 }));
      if (b.w === 'h') app.row(box, 'Height', app.numberInput(b.v, 'km', (v) => { b.v = v; save(); }, { min: 0 }));
      if (b.w === 'ahead') app.row(box, 'Ahead by', app.numberInput(b.v, '°', (v) => { b.v = v; save(); }, { min: -360, max: 360 }));
      app.row(box, 'Which way', app.dropdown(Object.entries(WAY).filter(([k]) => k !== 'm' || b.w === 'close' || b.d === 'm').map(([value, label]) => ({ value, label })), b.d, (v) => { b.d = v; save(); }));
      if (b.d !== 'c' && b.d !== 'm') app.row(box, 'Speed change', app.numberInput(b.dv, 'km/s', (v) => { b.dv = v; save(); }, { min: 0, max: 1000 }));
    });
    app.actions(host.parentNode, [['enter', 'Add a burn', () => { list.push(list.length ? { w: 'far', v: 0, d: 'c', dv: 0, of: '' } : { w: 't', v: 0, d: 'f', dv: 0.5, of: '' }); save(); }, 'wide'], ['enter', 'Transfer to a height…', async () => {
      const e = nowHow(app, c), o = e && app.world.orbit(e); if (!o) { app.toast('It must be in orbit around something first'); return; }
      const t = await app.ask('To which height above the ground? (km)', { ok: 'Plan it', input: String(Math.round((o.r - o.P.R) / 1000) * 2) }), h = typeof t === 'string' ? parseQ(t, 'km') : NaN; if (!(h > 0)) return;
      const r1 = o.r, r2 = o.P.R + h * 1000, mu = o.P.mu, dv = (Math.sqrt((2 * mu * r2) / (r1 * (r1 + r2))) - o.v) / 1000; list.length = 0;
      list.push({ w: 't', v: 0, d: dv < 0 ? 'b' : 'f', dv: Math.abs(dv), of: '' }, { w: r2 > r1 ? 'far' : 'near', v: 0, d: 'c', dv: 0, of: '' }); save();
    }, 'wide'], ...(others.length ? [['enter', 'Meet another craft…', async () => {
      const id = others.length === 1 ? others[0].value : await app.ask('Which one?', { ok: null, list: others }), e = nowHow(app, c), T = app.world.els.get(id); if (!T || !e) return; const text = T.main && e.main ? app.world.meeting(e, T) : null; if (!text) { app.toast('For that, both need to be in an orbit that is nearly a circle, around the same body, the same way round', null, null, 5000); return; } if (c.type === 'rocket') c.props.target = id; list.length = 0; list.push(...readPlan(text)); save();
    }, 'wide']] : []), ...(bodies.length > 1 ? [['enter', 'Transfer to a body…', async () => {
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
  const ICON_ROCKET = Rocketry.build('cone d=3.7; tank d=3.7 f=50; sep; tank d=3.7 f=60; engine; fins');
  const PILOT = { orbit: 'Flies itself into orbit', land: 'Comes down and lands', dock: 'Flies to another craft and docks', hand: 'You fly it' }, hand = (p) => p.pilot === 'hand', up = (p) => RISES(p) && p.start === 'ground';
  small({ type: 'rocket', cat: CATS[1], name: 'Rocket', prefix: 'R', desc: 'Built from parts, with stages that separate. It flies itself into orbit, or you fly it', props: [
    { key: 'which', label: 'Design', type: 'select', options: [...Object.keys(Rocketry.PRESETS), 'own'], names: { ...Object.fromEntries(Object.entries(Rocketry.PRESETS).map(([k, v]) => [k, v[0]])), own: 'Your own' }, def: 'two' }, { key: 'design', type: 'multiline', def: Rocketry.PRESETS.two[1], hidden: true, label: 'Its parts, from the top down' },
    { key: 'pilot', label: 'Pilot', type: 'select', options: ['orbit', 'hand', 'land', 'dock'], names: PILOT, def: 'orbit' }, { key: 'h', label: 'Orbit at', unit: 'km', def: 250, min: 5, max: 2e6, when: up }, { key: 'wait', label: 'Starts after', unit: 'min', def: 0, min: 0, max: 1e7, when: up }, { key: 'target', type: 'multiline', def: '', hidden: true, label: 'Its target' }, { key: 'born', def: 0, min: 0, max: 1e14, hidden: true, label: 'Put on its pad after so many seconds' }, { key: 'side', def: 0, min: -1e5, max: 1e5, hidden: true, label: 'So many metres beside' }, { key: 'self', label: 'Drops empty stages by itself', type: 'bool', def: true, when: hand },
    ...START('ground').map((p) => (p.key === 'start' ? { ...p, options: ['ground', 'orbit', 'speed'], names: { ...p.names, ground: 'On the ground' }, tip: 'On the ground of the nearest body, or already up there' } : p.key === 'dir' ? { ...p, when: (q) => q.start !== 'speed' } : p)),
    { key: 'plan', def: '', type: 'multiline', hidden: true, label: 'Burns once in orbit', tip: 'WHEN [VALUE] WAY [km/s]; …' }, { key: 'color', label: 'Color', type: 'color', def: 'Orange' }],
    measures: [...HIGH, { key: 'm', label: 'Mass', unit: 't', get: (e, w) => w.massOf(e) / 1000 }, { key: 'fuel', label: 'Fuel in this stage', unit: '%', get: (e) => { const v = e.veh, L = v?.tanks.filter((g) => v.parts.some((p) => p.on && p.feed?.includes(g.i))) || [], T = L.length ? L : v?.tanks || [], c = T.reduce((s, g) => s + g.cap, 0); return c ? (100 * T.reduce((s, g) => s + g.fuel, 0)) / c : NaN; } }, { key: 'g', label: 'Felt acceleration', unit: 'm/s²', get: (e) => (e.phase === 'pad' && e.main ? e.main.mu / e.main.R ** 2 : e.felt || 0) }, { key: 'q', label: 'Air pressure on its nose', unit: 'Pa', get: (e) => e.q || 0 }],
    inspect(app, s, c) { app.actions(s.parentNode, [['enter', 'Build it…', () => app.flight.workshop(c), 'wide'], ['enter', 'Fly along', () => app.flight.open(c.id), 'wide']]); if (c.props.pilot === 'dock') { const L = app.scene.components.filter((o) => o !== c && o.type === 'rocket').map((o) => ({ value: o.id, label: o.name || TYPES.rocket.name })); if (L.length) app.row(s, 'Flies to', app.dropdown(L, L.some((o) => o.value === c.props.target) ? c.props.target : L[0].value, (v) => { c.props.target = v; app.commit(); app.refreshInspector(true); })); } planRows(app, s, c); },
    draw(g, c, P, el) {
      const [x, y] = P[0], ctx = g.ctx, z = px(g), v = el?.veh || (c.id === '_icon' ? ICON_ROCKET : Rocketry.build(Rocketry.design(c.props))), L = Rocketry.length(v), big = seen(1.5, g), k = big / Math.max(L, 12); if (el?.down || el?.gone || !v.parts.length) return;       // (as tall as it can be seen)
      let a = -Math.PI / 2; if (el?.main) { const w = el.world, [x0, y0] = w.toBoard(el.X, el.Y), u = w.unit, [x1, y1] = w.toBoard(el.X + Math.cos(el.th) * u, el.Y + Math.sin(el.th) * u); a = Math.atan2(y1 - y0, x1 - x0); }
      const foot = !el || el.phase === 'pad'; ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 2); ctx.scale(k, -k); ctx.translate(-(foot ? (v.box[0] + v.box[2]) / 2 : v.cx), -(foot ? v.box[1] : v.cy)); Rocketry.draw(ctx, v, { px: 1 / (z * k), color: g.sel ? g.on : TINTS[c.props.color], pr: el?.see?.pr ?? 1, live: !!el }); ctx.restore();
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
    settings: (s) => ({ unit: Number.isFinite(s.unit) && s.unit > 0 ? nearUnit(s.unit) : 1e6, paths: s.paths !== false, trails: s.trails !== false, pulls: !!s.pulls, gr: !!s.gr, ahead: Number.isFinite(s.ahead) ? clamp(s.ahead, 0, 1e12) : 0, frame: id(s.frame), turn: id(s.turn), follow: id(s.follow), outside: !!s.outside, gentle: s.gentle !== false, ...Object.fromEntries(['cFuel', 'cAir', 'cHeat', 'cHard'].filter((k) => s[k]).map((k) => [k, true])), ...(s.rate2 > 0 && Number.isFinite(s.rate2) ? { rate2: clamp(s.rate2, 1, 1e17) } : {}) }),
    shape: (scene) => JSON.stringify([scene.settings.unit, scene.settings.frame, scene.settings.turn, ...scene.components.filter((c) => kindOf(c.type) === 'space').map((c) => { const { plan, color, tail, pilot, self, h, wait, target, ...p } = c.props; return [c.id, c.x, c.y, p, c.type]; })]),
    saves: true,
    /** Can what is going on go on after such a change? Rockets may come and go, and one may watch from elsewhere; else it begins anew. */
    follows(a, b) {
      const A = JSON.parse(a), B = JSON.parse(b); if (A[0] !== B[0]) return false; const m = new Map(A.slice(3).map((q) => [q[0], q])), n = new Map(B.slice(3).map((q) => [q[0], q])), light = (q) => ['rocket', 'craft', 'comet'].includes(q[4]);
      for (const [id, q] of m) { const r = n.get(id); if (!r) { if (!light(q)) return false; } else if (q[4] === 'rocket' ? q[1] !== r[1] || q[2] !== r[2] : JSON.stringify(q) !== JSON.stringify(r)) return false; } for (const [id, r] of n) if (!m.has(id) && r[4] !== 'rocket') return false; return true;
    },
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
      const cheats = app.scene.components.some((c) => c.type === 'rocket') && [['cFuel', 'Endless fuel', 'No fuel is used while this is on. Afterwards the tanks are as full as they were'], ['cAir', 'No air resistance', 'The air neither brakes nor carries rockets. Parachutes still work'], ['cHeat', 'No heat', 'Nothing burns up'], ['cHard', 'Unbreakable', 'However they crash or collide, rockets stay whole']];
      app.row(s, 'Einstein’s correction', app.toggle(cs.gr, (v) => set('gr', v))).title = 'General relativity turns orbits slowly: Mercury’s, and quickly those near a black hole';
      if (cheats) { const q = app.section(host, 'Cheats'); for (const [k, label, tip] of cheats) app.row(q, label, app.toggle(!!cs[k], (v) => set(k, v))).title = tip; }
    },
    stickers: (item) => [{ key: 'bSpace', items: [item('earthmoon', 'Earth and Moon', () => MADE.earthmoon()), item('inner', 'Inner planets', () => MADE.inner()), item('station', 'Earth with a station', () => MADE.station())] }],
  });
  Object.assign(KINDS.space, { bodyName, readPlan, writePlan, lagrange, bodyOf, AU, UNITS, airTop, airK, airAt, AIRS });
}
