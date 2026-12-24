'use strict';
// Thermodynamics: gases in cylinders and tanks, the cycles of engines, molecules in a box, and heat that flows through walls, along contacts, by radiation
// and with heat pumps. What the parts are, the world that carries it on, and how it is drawn. Inside, everything is in SI units (kelvin); the values are shown
// in °C, kPa and litres.
{
  const R = 8.314462618, SIGMA = 5.670374e-8, K0 = 273.15, G0 = 9.80665;
  /* gas: name, heat capacity at constant volume (in R), g/mol, colour */
  const GASES = { air: ['Air', 2.5, 28.97, '#64a8e8'], he: ['Helium', 1.5, 4.0026, '#e8b04a'], ar: ['Argon', 1.5, 39.95, '#af7be0'], h2: ['Hydrogen', 2.46, 2.016, '#e0705a'], n2: ['Nitrogen', 2.5, 28.01, '#5a8ee0'], o2: ['Oxygen', 2.53, 32, '#4fb3a5'], co2: ['Carbon dioxide', 3.45, 44.01, '#8e8e93'] };
  const gasNames = Object.fromEntries(Object.entries(GASES).map(([k, v]) => [k, v[0]]));
  const GAS = (label = 'Gas', d = 'air', key = 'gas') => ({ key, label, type: 'select', options: Object.keys(GASES), names: gasNames, def: d });
  /* material: name, heat conductivity W/(m·K), density kg/m³, heat capacity J/(kg·K) */
  const STUFF = {
    brick: ['Brick', 0.77, 1700, 840], concrete: ['Concrete', 1.7, 2300, 880], aerated: ['Aerated concrete', 0.12, 500, 1000], wood: ['Wood', 0.14, 500, 1600], glass: ['Glass', 1, 2500, 840], plaster: ['Plaster', 0.57, 1300, 1000], eps: ['Polystyrene foam', 0.035, 20, 1450], wool: ['Mineral wool', 0.038, 50, 840], airgap: ['Still air', 0.026, 1.2, 1005],
    copper: ['Copper', 401, 8960, 385], alu: ['Aluminum', 237, 2700, 897], steel: ['Steel', 50, 7850, 460], stainless: ['Stainless steel', 15, 7900, 500], ice: ['Ice', 2.2, 917, 2100], own: ['Another'],
  };
  const stuffNames = (T) => Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v[0]]));
  /* what a body can be made of: J/(kg·K) */
  const BODIES = { water: ['Water', 4186], steel: ['Steel', 460], alu: ['Aluminum', 897], copper: ['Copper', 385], brick: ['Brick', 840], concrete: ['Concrete', 880], oil: ['Oil', 1900], airroom: ['Air of a room', 1005], own: ['Another'] };
  const ICE = 2100, WATER = 4186, STEAM = 2010, MELT = 334e3, BOIL = 2257e3;
  const waterT = (h) => (h < 0 ? h / ICE : h < MELT ? 0 : h < MELT + 100 * WATER ? (h - MELT) / WATER : h < MELT + 100 * WATER + BOIL ? 100 : 100 + (h - MELT - 100 * WATER - BOIL) / STEAM);      // (h: J/kg above ice at 0 °C)
  const waterH = (t) => (t < 0 ? t * ICE : t <= 100 ? MELT + t * WATER : MELT + 100 * WATER + BOIL + (t - 100) * STEAM);
  /** The colour of a temperature (°C). */
  const RAMP = [[-60, '#5b4bd6'], [-10, '#2f7bff'], [20, '#4fb8c9'], [45, '#8cc152'], [75, '#f3b51c'], [130, '#ff8a1c'], [350, '#ff4a1c'], [900, '#e0200a'], [1600, '#ff9a4a'], [2500, '#ffe9b8']];
  const heatColor = (t) => { let i = 1; while (i < RAMP.length - 1 && t > RAMP[i][0]) i++; const [a, A] = RAMP[i - 1], [b, B] = RAMP[i]; return mix(A, B, clamp((t - a) / (b - a), 0, 1)); };

  /* ================= ideal cycles ================= */
  const CYCLES = { otto: 'Otto (petrol engine)', diesel: 'Diesel', atkinson: 'Atkinson', carnot: 'Carnot', stirling: 'Stirling', brayton: 'Brayton (gas turbine)' };
  /** Everything about one round: { pts: [{ V, T, p, S, Q, W, seg }], corners, Qin, Qout, W, eff, carnot, error } */
  function cycleOf(p) {
    const cv = GASES[p.gas][1] * R, k = R / cv, cp = cv + R, V1 = p.V * 1e-3, T1 = p.T1 + K0, T3 = p.T3 + K0, n = (p.p1 * 1e3 * V1) / (R * T1), et = clamp(p.eta / 100, 0.3, 1), segs = [];
    const iso = (V0, V1b, T) => (u) => [V0 * (V1b / V0) ** u, T], chor = (V, a, b) => (u) => [V, a + (b - a) * u], bar = (V0, T0, Tb) => (u) => { const T = T0 + (Tb - T0) * u; return [(V0 * T) / T0, T]; };
    const adi = (V0, T0, Vb) => { const Ts = T0 * (V0 / Vb) ** k, Tb = Vb < V0 ? T0 + (Ts - T0) / et : T0 - (T0 - Ts) * et, q = Math.log(Tb / T0) / Math.log(V0 / Vb); return [(u) => { const V = V0 * (Vb / V0) ** u; return [V, T0 * (V0 / V) ** q]; }, Tb]; };
    let error = '';
    if (T3 <= T1) error = 'the hottest temperature must be above the coldest';
    if (['otto', 'diesel', 'atkinson'].includes(p.cycle)) {
      const V2 = V1 / p.r, [a, T2] = adi(V1, T1, V2); if (T3 <= T2) error ||= 'squeezing alone makes it hotter than the hottest temperature set';
      segs.push([a, 1]);
      let V3 = V2; if (p.cycle === 'diesel') { segs.push([bar(V2, T2, T3), 0.35]); V3 = (V2 * T3) / T2; } else segs.push([chor(V2, T2, T3), 0.22]);
      if (V3 >= V1) error ||= 'the hottest temperature is too high for this compression';
      if (p.cycle === 'atkinson') { const p3 = (n * R * T3) / V3, V4 = V3 * (p3 / (p.p1 * 1e3)) ** (cv / cp), [b, T4] = adi(V3, T3, V4); segs.push([b, 1], [bar(V4, T4, T1), 0.4]); if (V4 < V1) error ||= 'the hottest temperature is too low for this compression'; }
      else { const [b, T4] = adi(V3, T3, V1); segs.push([b, 1], [chor(V1, T4, T1), 0.22]); }
    } else if (p.cycle === 'carnot') {
      const a = (T3 / T1) ** (1 / k), V3 = V1 / p.r, V2 = V3 * a, V4 = V1 / a; if (V2 >= V1) error ||= 'the compression ratio is too small for these temperatures';
      const ad = (Va, Ta, Vb) => (u) => { const V = Va * (Vb / Va) ** u; return [V, Ta * (Va / V) ** k]; };
      segs.push([iso(V1, V2, T1), 1], [ad(V2, T1, V3), 1], [iso(V3, V4, T3), 1], [ad(V4, T3, V1), 1]);
    } else if (p.cycle === 'stirling') { const V2 = V1 / p.r; segs.push([iso(V1, V2, T1), 1], [chor(V2, T1, T3), 0.5], [iso(V2, V1, T3), 1], [chor(V1, T3, T1), 0.5]); }
    else {
      const to = (V0, T0, ratio, up) => { const Ts = T0 * ratio ** (R / cp), Tb = up ? T0 + (Ts - T0) / et : T0 - (T0 - Ts) * et, Vb = (V0 * Tb) / T0 / ratio, q = Math.log(Tb / T0) / Math.log(V0 / Vb); return [(u) => { const V = V0 * (Vb / V0) ** u; return [V, T0 * (V0 / V) ** q]; }, Tb, Vb]; };
      const [a, T2, V2] = to(V1, T1, p.r, true); if (T3 <= T2) error ||= 'squeezing alone makes it hotter than the hottest temperature set'; const V3 = (V2 * T3) / T2, [b, T4, V4] = to(V3, T3, 1 / p.r, false); segs.push([a, 1], [bar(V2, T2, T3), 1], [b, 1], [bar(V4, T4, T1), 1]);
    }
    const pts = [], corners = []; let Q = 0, W = 0, S = 0, q1 = 0, q2 = 0, s0 = null, w = 0; const all = segs.reduce((s, q) => s + q[1], 0);
    segs.forEach(([f, share], i) => {
      corners.push(pts.length ? pts.length - 1 : 0); let qs = 0;
      for (let j = pts.length ? 1 : 0; j <= 48; j++) {
        const [V, T] = f(j / 48), pr = (n * R * T) / V, last = pts[pts.length - 1]; S = n * (cv * Math.log(T / T1) + R * Math.log(V / V1));
        if (last) { const dW = ((pr + last.p) / 2) * (V - last.V), dQ = n * cv * (T - last.T) + dW; W += dW; Q += dQ; qs += dQ; }
        pts.push({ V, T, p: pr, S, Q, W, seg: i, at: (w + (share * j) / 48) / all });
      }
      w += share; const own = p.cycle === 'stirling' && i % 2 === 1; const real = own ? qs * (1 - p.reg / 100) : Math.abs(qs) < 1e-3 * Math.abs(n * R * T1) || (p.cycle !== 'stirling' && p.cycle !== 'carnot' && i % 2 === 0) ? 0 : qs; if (real > 0) q1 += real; else q2 -= real;
    });
    return { pts, corners, Qin: q1, Qout: q2, W, eff: W / q1, carnot: 1 - T1 / T3, n, error, T: pts.reduce((m, q) => Math.max(m, q.T), 0) };
  }

  /* ================= molecules ================= */
  /** Discs in a box, bouncing off the walls and each other. Lengths in grid steps; a nitrogen molecule at 20 °C goes about 4 of them a second. */
  const V0 = 2.9, vOf = (T, M) => V0 * Math.sqrt((T / 293.15) * (28 / M));          // (each of the two directions: its spread)
  class Molecules {
    constructor(p) {
      this.w = p.w / M; this.h = p.h / M; this.r = 0.055; let s = 42.17; const rnd = () => { s = Math.sin(s * 12.9898 + 4.1414) * 43758.5453; return s - Math.floor(s); };
      const n1 = Math.round(p.n), n2 = Math.round(p.n2), n = (this.n = n1 + n2 + (p.big ? 1 : 0)); this.x = new Float64Array(n); this.y = new Float64Array(n); this.vx = new Float64Array(n); this.vy = new Float64Array(n); this.m = new Float64Array(n); this.rad = new Float64Array(n); this.kind = new Uint8Array(n);
      const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd() * 0.999999)) * Math.cos(2 * Math.PI * rnd());
      for (let i = 0; i < n; i++) {
        const big = p.big && i === n - 1, two = !big && i >= n1; this.kind[i] = big ? 2 : two ? 1 : 0; this.m[i] = big ? 1500 : GASES[two ? p.gas2 : p.gas][2]; this.rad[i] = big ? 0.55 : this.r * (GASES[two ? p.gas2 : p.gas][2] > 20 ? 1.15 : 0.85);
        const a = big ? 0 : p.split ? (two ? this.w / 2 : 0) : 0, b = big ? this.w : p.split && !two ? this.w / 2 : this.w, T = (two ? p.Tb : p.T) + K0, r = this.rad[i];
        for (let t = 0; t < 60; t++) { this.x[i] = big ? this.w / 2 : a + r + rnd() * (b - a - 2 * r); this.y[i] = big ? this.h / 2 : r + rnd() * (this.h - 2 * r); let ok = true; for (let j = 0; j < i && ok; j++) if ((this.x[i] - this.x[j]) ** 2 + (this.y[i] - this.y[j]) ** 2 < (r + this.rad[j]) ** 2) ok = false; if (ok && !(p.big && !big && (this.x[i] - this.w / 2) ** 2 + (this.y[i] - this.h / 2) ** 2 < 0.45)) break; }
        const v = vOf(T, this.m[i]); if (p.same && !big) { const q = rnd() * 2 * Math.PI; this.vx[i] = v * Math.SQRT2 * Math.cos(q); this.vy[i] = v * Math.SQRT2 * Math.sin(q); } else { this.vx[i] = v * gauss(); this.vy[i] = v * gauss(); }
      }
      if (p.big) this.vx[n - 1] = this.vy[n - 1] = 0;
      this.push = 0; this.time = 0; this.p = this.ideal(); this.trail = []; this.rnd = rnd; this.gauss = gauss;
    }
    /** The pressure (kPa) that so many, so hot, would have in a box so big, if they had no size: 200 of them at 20 °C in half a metre by half a metre have the air's. */
    ideal() { let e = 0; for (let i = 0; i < this.n; i++) if (this.kind[i] < 2) e += 0.5 * this.m[i] * (this.vx[i] ** 2 + this.vy[i] ** 2); return this.kPa(e / (this.w * this.h)); }
    kPa(P) { return (101.325 * P * 25) / (200 * 28 * V0 * V0); }
    temperature(kind = -1) { let e = 0, n = 0; for (let i = 0; i < this.n; i++) if (this.kind[i] < 2 && (kind < 0 || this.kind[i] === kind)) { e += (this.m[i] * (this.vx[i] ** 2 + this.vy[i] ** 2)) / 2; n++; } return n ? (293.15 * e) / n / (28 * V0 * V0) : NaN; }
    step(T, p) {
      const n = this.n, { x, y, vx, vy, m, rad } = this, w = this.w, h = this.h, cell = 0.36, cols = Math.max(1, Math.floor(w / cell)), rows = Math.max(1, Math.floor(h / cell)), cw = w / cols, ch = h / rows;
      let top = 0; for (let i = 0; i < n; i++) top = Math.max(top, vx[i] ** 2 + vy[i] ** 2); const k = Math.max(1, Math.min(60, Math.ceil((T * Math.sqrt(top)) / 0.055))), dt = T / k, g = p.g, wallT = p.walls === 'at' ? p.Tw + K0 : 0;
      const head = (this.head?.length === cols * rows ? this.head : (this.head = new Int32Array(cols * rows))), next = (this.next ||= new Int32Array(n)), big = p.big ? n - 1 : -1;
      const hit = (i, j) => {
        const dx = x[j] - x[i], dy = y[j] - y[i], s = rad[i] + rad[j], d2 = dx * dx + dy * dy; if (d2 >= s * s || d2 === 0) return;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, v = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny, M_ = m[i] + m[j], o = s - d; x[i] -= (nx * o * m[j]) / M_; y[i] -= (ny * o * m[j]) / M_; x[j] += (nx * o * m[i]) / M_; y[j] += (ny * o * m[i]) / M_;
        if (v < 0) { const q = (2 * v) / M_; vx[i] += q * m[j] * nx; vy[i] += q * m[j] * ny; vx[j] -= q * m[i] * nx; vy[j] -= q * m[i] * ny; }
      };
      for (let s = 0; s < k; s++) {
        head.fill(-1);
        for (let i = 0; i < n; i++) {
          vy[i] += g * dt; x[i] += vx[i] * dt; y[i] += vy[i] * dt; const r = rad[i];
          let f = 0; if (x[i] < r) { x[i] = r; if (vx[i] < 0) { f = -vx[i]; vx[i] *= -1; } } else if (x[i] > w - r) { x[i] = w - r; if (vx[i] > 0) { f = vx[i]; vx[i] *= -1; } }
          let q = 0; if (y[i] < r) { y[i] = r; if (vy[i] < 0) { q = -vy[i]; vy[i] *= -1; } } else if (y[i] > h - r) { y[i] = h - r; if (vy[i] > 0) { q = vy[i]; vy[i] *= -1; } }
          if (p.split && p.wall && i !== big) { const W2 = w / 2, left = p.split && x[i] - vx[i] * dt < W2; if (Math.abs(x[i] - W2) < r) { if (left && vx[i] > 0) { vx[i] *= -1; x[i] = W2 - r; } else if (!left && vx[i] < 0) { vx[i] *= -1; x[i] = W2 + r; } } }
          if ((f || q) && wallT) { const v = vOf(wallT, m[i]), a = this.gauss() * v, b = v * Math.sqrt(-2 * Math.log(1 - this.rnd() * 0.999999)); if (f) { this.push += m[i] * (b - f); vy[i] = a; vx[i] = Math.sign(vx[i]) * b; } else { this.push += m[i] * (b - q); vx[i] = a; vy[i] = Math.sign(vy[i]) * b; } }      // (leaves it as warm as the wall)
          this.push += 2 * m[i] * (f + q);
          if (i !== big) { const c = Math.min(cols - 1, Math.max(0, (x[i] / cw) | 0)) + cols * Math.min(rows - 1, Math.max(0, (y[i] / ch) | 0)); next[i] = head[c]; head[c] = i; }
        }
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (let i = head[r * cols + c]; i >= 0; i = next[i]) {
          for (let j = next[i]; j >= 0; j = next[j]) hit(i, j);
          for (const [a, b] of [[1, 0], [-1, 1], [0, 1], [1, 1]]) { const c2 = c + a, r2 = r + b; if (c2 < 0 || c2 >= cols || r2 >= rows) continue; for (let j = head[r2 * cols + c2]; j >= 0; j = next[j]) hit(i, j); }
        }
        if (big >= 0) for (let i = 0; i < big; i++) hit(big, i);
      }
      this.time += T; if (this.time > 0.4) { const P = this.kPa(this.push / this.time / (2 * (w + h))); this.p += (P - this.p) * 0.25; this.push = this.time = 0; }
      if (big >= 0) { const L = this.trail, l = L.length; if (!l || Math.hypot(L[l - 2] - x[big], L[l - 1] - y[big]) > 0.03) { L.push(x[big], y[big]); if (l > 6000) L.splice(0, 1000); } }
    }
    /** Into a box that has changed its size. */
    fit(p) { this.w = p.w / M; this.h = p.h / M; for (let i = 0; i < this.n; i++) { this.x[i] = clamp(this.x[i], this.rad[i], this.w - this.rad[i]); this.y[i] = clamp(this.y[i], this.rad[i], this.h - this.rad[i]); } }
  }

  /* ================= the world ================= */
  const CELLS = 8, START = { gas: ['gas', 'T', 'p', 'V', 'how', 'm', 'A', 'off', 'Vmin'], tank: ['gas', 'T', 'p', 'V'], tmass: ['what', 'c', 'm', 'T'], hwall: ['what', 'lam', 'rho', 'c', 'd', 'A', 'T'], molbox: ['n', 'n2', 'gas', 'gas2', 'T', 'Tb', 'same', 'split', 'big'], bath: [] };
  class ThermoWorld extends LabWorld {
    constructor(scene) {
      super(scene); const S = this.settings; this.air = { T: S.T + K0, C: Infinity, bath: true }; this.pa = S.p * 1e3; this.nodes = []; this.links = []; this.h = 0;
      const node = (T, C, el) => { const q = { T, C, el, P: 0 }; this.nodes.push(q); return q; };
      for (const e of this.els.values()) {
        const p = e.p, t = e.c.type; e.sig = JSON.stringify((START[t] || []).map((k) => p[k]));
        if (t === 'gas' || t === 'tank') {
          e.A = (p.A || 100) * 1e-4; e.Vtop = (t === 'tank' ? p.V : p.Vmax) * 1e-3; e.V = Math.min(p.V * 1e-3, e.Vtop); e.vx = 0;
          const out = this.outside(e), p0 = p.how === 'free' ? out : p.p * 1e3, T = p.T + K0; e.mol = { [p.gas]: (p0 * e.V) / (R * T) }; e.node = node(T, 1, e);
          if (p.how === 'free' && p.off) { const V = e.V * (1 - p.off / 100); e.node.T *= (e.V / V) ** (R / this.cv(e)); e.V = V; }
          e.Q = e.W = 0; e.S0 = this.entropy(e); e.trace = []; e.node.C = this.cv(e) * this.n(e);
          if (e.V >= e.Vtop * 0.9999 && p.how !== 'held' && t === 'gas' && p.V > p.Vmax) this.wrong(`${e.c.name}: it starts larger than its cylinder`, e);
        } else if (t === 'tmass') { const c = p.what === 'own' ? p.c : BODIES[p.what][1]; e.node = node(p.T + K0, p.m * c, e); if (p.what === 'water') { e.H = waterH(p.T); e.wet = true; } }
        else if (t === 'bath') e.node = { T: 0, C: Infinity, bath: true, el: e };
        else if (t === 'hwall') { const q = p.what === 'own' ? [0, p.lam, p.rho, p.c] : STUFF[p.what], d = p.d / 100; e.k = q[1]; e.cells = Array.from({ length: CELLS }, () => node(p.T + K0, Math.max(1e-3, (q[2] * q[3] * p.A * d) / CELLS), e)); e.G = (q[1] * p.A) / d; }
        else if (t === 'engine') { e.cy = cycleOf(p); e.turn = 0; e.done = 0; if (e.cy.error) this.wrong(`${e.c.name}: ${e.cy.error}`, e); }
        else if (t === 'molbox') e.box = new Molecules(p);
      }
      this.now(0); this.join();
    }
    cv(e) { let n = 0, c = 0; for (const k in e.mol) { n += e.mol[k]; c += e.mol[k] * GASES[k][1] * R; } return n ? c / n : 2.5 * R; }
    n(e) { let n = 0; for (const k in e.mol) n += e.mol[k]; return n; }
    pOf(e) { return (this.n(e) * R * e.node.T) / e.V; }
    entropy(e) { let s = 0; for (const k in e.mol) { const n = e.mol[k]; if (n > 1e-15) s += n * (GASES[k][1] * R * Math.log(e.node.T / 293.15) + R * Math.log((e.V * 101325) / (n * R * 293.15))); } return s; }
    /** The pressure a free piston keeps: the air's and its weight's. */
    outside(e) { return this.pa + (e.p.m * G0) / e.A; }
    /** What a reservoir's temperature is at the time t. */
    now(t) { for (const e of this.of('bath')) { const p = e.p; e.node.T = p.T + K0 + (p.swing ? p.swing * Math.sin((2 * Math.PI * (t / 3600 - 9)) / p.per) : 0); } }
    /** What each end of a path lies on: a body, another path's end, or nothing (the air around). */
    join() {
      const bodies = [...this.els.values()].filter((e) => e.node), ends = [], two = [...this.of('hlink', 'hwall', 'hpump', 'hengine', 'pipe')];
      const on = (x, y) => { let b = null; for (const e of bodies) if (e.def.hit(e.c, pointsOf(e.c), x, y, 0.13)) b = e; return b; };
      for (const e of two) { e.ends2 = [null, null]; pointsOf(e.c).forEach((P, k) => { const b = on(...P); if (e.c.type === 'pipe') { e.ends2[k] = b && (b.c.type === 'gas' || b.c.type === 'tank') ? b : null; e.on = [...(e.on || []), b]; return; } if (b) { e.ends2[k] = b.node; return; } const q = ends.find((o) => dist2(o.P, P) < 0.2); if (q) q.of.push([e, k]); else ends.push({ P, of: [[e, k]] }); }); }
      for (const q of ends) { if (q.of.length === 1) { const [e, k] = q.of[0]; e.ends2[k] = e.c.type === 'hlink' || e.c.type === 'hpump' || e.c.type === 'hengine' ? this.air : null; continue; } const J = { T: q.of[0][0].cells?.[0].T ?? this.air.T, C: 0, el: null, P: 0 }; this.nodes.push(J); for (const [e, k] of q.of) e.ends2[k] = J; }
      const link = (e, a, b, G, o = {}) => { const L = { e, a, b, G, Q: 0, ...o }; this.links.push(L); return L; };
      for (const e of two) {
        const p = e.p, [a, b] = e.ends2;
        if (e.c.type === 'hlink') { if (a === b) continue; e.link = link(e, a, b, 0, { of: (Ta, Tb) => (!p.on ? 0 : p.kind === 'touch' ? p.G : p.kind === 'flow' ? p.h * p.A : SIGMA * (p.eps / 100) * p.A * (Ta * Ta + Tb * Tb) * (Ta + Tb)) }); }
        else if (e.c.type === 'hwall') { const g = e.G * CELLS, L = e.cells; for (let i = 1; i < CELLS; i++) link(e, L[i - 1], L[i], g); e.link = a ? link(e, a, L[0], 2 * g) : null; e.link2 = b ? link(e, L[CELLS - 1], b, 2 * g) : null; }
        else if (e.c.type === 'pipe') { if (e.on.some((q) => q && q.c.type !== 'gas' && q.c.type !== 'tank')) this.wrong(`${e.c.name}: a pipe joins cylinders and tanks`, e); else if (!e.ends2[0] && !e.ends2[1]) this.wrong(`${e.c.name}: neither of its ends is on a cylinder or a tank`, e); }
      }
      for (const e of this.of('gas', 'tank')) if (e.p.leak > 0) link(e, e.node, this.air, e.p.leak);
      for (const e of this.of('heater')) { e.to = on(e.c.x, e.c.y)?.node || null; if (!e.to) this.wrong(`${e.c.name}: put it on what it is to heat`, e); }
      for (const e of this.of('tmeter')) { const [x, y] = [e.c.x, e.c.y], b = on(x, y); e.of = b; if (!b) for (const w of this.of('hwall')) { const [P, Q] = pointsOf(w.c), L = dist2(P, Q), t = ((x - P[0]) * (Q[0] - P[0]) + (y - P[1]) * (Q[1] - P[1])) / (L * L || 1); if (t >= 0 && t <= 1 && segDist([x, y], P, Q) < WALLH) { e.of = w; e.at = t; } } }
      this.fast = [...this.of('gas')].some((e) => e.p.how !== 'held') || [...this.of('pipe')].some((e) => e.p.how !== 'shut');
    }
    get moving() { return this.els.size > 0; }

    /* ----- heat ----- */
    /** The powers put into bodies now, by heaters, pumps and engines. */
    powers(dt) {
      for (const q of this.nodes) q.P = 0;
      const switching = (e, T, set, heat) => { const d = e.p.hyst / 2; if (e.isOn === undefined) e.isOn = heat ? T < set : T > set; if (heat ? T < set - d : T > set + d) e.isOn = true; if (heat ? T > set + d : T < set - d) e.isOn = false; return e.isOn; };
      for (const e of this.of('heater')) { const p = e.p; let P = p.on ? p.P : 0; if (e.to && p.by === 'heat' && !switching(e, e.to.T - K0, p.set, true)) P = 0; if (e.to && p.by === 'cool') P = switching(e, e.to.T - K0, p.set, false) ? -Math.abs(P) : 0; if (p.by === 'sun') P *= Math.max(0, Math.sin((2 * Math.PI * (this.t / 3600 - 6)) / 24)); e.now = P; if (e.to) e.to.P += P; }
      for (const e of this.of('hpump')) {
        const p = e.p, [c, h] = e.ends2; if (!c || !h) { e.now = 0; continue; } let on = p.on; if (on && p.by === 'heat') on = switching(e, h.T - K0, p.set, true); if (on && p.by === 'cool') on = switching(e, c.T - K0, p.set, false);
        e.cop = Math.min(12, (p.rel / 100) * (h.T / Math.max(h.T - c.T, 1e-3))); if (h.T <= c.T) e.cop = 12; e.now = on ? p.P : 0; e.Qh = e.now * e.cop; h.P += e.Qh; c.P -= e.Qh - e.now;
      }
      for (const e of this.of('hengine')) { const p = e.p, [h, c] = e.ends2; if (!h || !c) { e.now = 0; continue; } e.Qh = p.on ? p.G * Math.max(0, h.T - c.T) : 0; e.eff = (p.rel / 100) * Math.max(0, 1 - c.T / h.T); e.now = e.Qh * e.eff; h.P -= e.Qh; c.P += e.Qh - e.now; }
    }
    /** All temperatures dt later (backward Euler). T: Map-like array of the nodes' temperatures at the start. */
    solve(T0, dt) {
      const N = this.nodes.length, A = (this.Am ||= []), b = new Float64Array(N), S = [], half = 0; for (let i = 0; i < N; i++) { const q = this.nodes[i]; q.i = i; const r = (A[i]?.length === N ? A[i] : (A[i] = new Float64Array(N))); r.fill(0); const C = q.el?.wet ? this.capOf(q.el, T0[i]) : q.C; r[i] = C / dt + 1e-12; b[i] = (C / dt + 1e-12) * T0[i] + q.P; }
      for (const L of this.links) { const Ta = L.a.bath ? L.a.T : T0[L.a.i], Tb = L.b.bath ? L.b.T : T0[L.b.i], G = L.of ? L.of(Ta, Tb) : L.G; L.g = G; if (!G) continue; if (!L.a.bath) { A[L.a.i][L.a.i] += G; if (L.b.bath) b[L.a.i] += G * L.b.T; else A[L.a.i][L.b.i] -= G; } if (!L.b.bath) { A[L.b.i][L.b.i] += G; if (L.a.bath) b[L.b.i] += G * L.a.T; else A[L.b.i][L.a.i] -= G; } }
      for (let k = 0; k < N; k++) { const r = A[k], d = r[k]; for (let i = k + 1; i < N; i++) { const q = A[i], f = q[k] / d; if (!f) continue; for (let j = k + 1; j < N; j++) if (r[j]) q[j] -= f * r[j]; b[i] -= f * b[k]; } }
      const x = new Float64Array(N); for (let i = N - 1; i >= 0; i--) { let s = b[i]; const r = A[i]; for (let j = i + 1; j < N; j++) if (r[j]) s -= r[j] * x[j]; x[i] = s / r[i]; }
      return x;
    }
    capOf(e, T) { const m = e.p.m, h = e.H; return h < 0 ? m * ICE : h < MELT ? 1e12 : h < MELT + 100 * WATER ? m * WATER : h < MELT + 100 * WATER + BOIL ? 1e12 : m * STEAM; }
    heat(most) {
      const N = this.nodes; if (!N.length) return most; const T0 = N.map((q) => q.T), wet = N.some((q) => q.el?.wet); this.powers(most);
      let h = Math.min(most, this.h || most);
      if (!this.links.length && !N.some((q) => q.P)) { this.h = 0; return most; }
      for (let k = 0; ; k++) {
        this.now(this.t + h / 2); const a = this.solve(T0, h / 2), Ga = this.links.map((L) => (L.g || 0) * ((L.a.bath ? L.a.T : a[L.a.i]) - (L.b.bath ? L.b.T : a[L.b.i]))); this.now(this.t + h); const one = this.solve(T0, h), two = this.solve(a, h / 2); let err = 0; for (let i = 0; i < N.length; i++) err = Math.max(err, Math.abs(one[i] - two[i]));
        const tol = wet ? 0.02 : 0.05; if (err > tol && k < 14 && h > 1e-6) { h *= Math.max(0.15, 0.8 * Math.sqrt(tol / err)); continue; }
        // what flowed: from the balance of each body, so that nothing is lost
        const x = wet ? two : two.map((v, i) => 2 * v - one[i]);          // (Richardson's: the error of the first order cancels)
        const at = (q) => (q.bath ? q.T : x[q.i]); this.links.forEach((L, i) => { L.Q = (L.g || 0) * (at(L.a) - at(L.b)); L.mean = (Ga[i] + L.Q) / 2; });
        for (let i = 0; i < N.length; i++) { const q = N[i], e = q.el; if (e?.wet) { let Q = q.P; for (const L of this.links) { if (L.a === q) Q -= L.mean; if (L.b === q) Q += L.mean; } e.H += (Q * h) / e.p.m; q.T = waterT(e.H) + K0; } else { if (e?.mol) e.Q += q.C * (x[i] - q.T); q.T = x[i]; } }
        this.h = h * Math.min(3, 0.8 * Math.sqrt(tol / Math.max(err, 1e-6))); return h;
      }
    }

    /* ----- gases ----- */
    /** Pistons and pipes, for dt: short enough that nothing changes much. */
    gases(dt) {
      for (const e of this.of('pipe')) this.flow(e, dt);
      const quiet = this.settings.rate > 20;
      for (const e of this.of('gas')) {
        const p = e.p, n = this.n(e); if (n < 1e-15) continue; const cv = this.cv(e), lo = p.Vmin * 1e-3;
        const to = (V) => { V = clamp(V, lo, e.Vtop); const T1 = e.node.T * (e.V / V) ** (R / cv), W = n * cv * (e.node.T - T1); e.W += W; e.node.T = T1; e.V = V; };
        if (p.how === 'crank') { const lo2 = Math.max(lo, 1e-3 * p.V / p.r), hi = p.V * 1e-3; to((hi + lo2) / 2 + ((hi - lo2) / 2) * Math.cos((2 * Math.PI * p.rpm * (this.t + dt)) / 60)); }
        else if (p.how === 'free') {
          const out = this.outside(e);
          if (quiet) { const k = 1 + R / cv, V = clamp(e.V * (this.pOf(e) / out) ** (1 / k), lo, e.Vtop), was = e.node.T; to(V); void was; continue; }
          const m = Math.max(0.05, p.m) , f = (V, v) => { const T = e.node.T * (e.V / V) ** (R / cv), P = (n * R * T) / V; return ((P - out) * e.A - p.fric * v) / m; };
          let V = e.V, v = e.vx; const h = dt, A = e.A, k1 = f(V, v), k2 = f(V + (A * v * h) / 2, v + (k1 * h) / 2), k3 = f(V + (A * (v + (k1 * h) / 2) * h) / 2, v + (k2 * h) / 2), k4 = f(V + A * (v + (k2 * h) / 2) * h, v + k3 * h), dv = (h * (k1 + 2 * k2 + 2 * k3 + k4)) / 6, V1 = V + A * h * (v + (h * (k1 + k2 + k3)) / 6);
          const rub = p.fric * ((v + dv / 2) ** 2) * h; to(V1); e.vx = v + dv; if (e.V !== V1) e.vx = 0; e.node.T += rub / (n * cv); e.W -= rub;                 // (what the friction takes, warms the gas)
        }
        e.node.C = n * this.cv(e);
      }
    }
    flow(e, dt) {
      const p = e.p, [a, b] = e.ends2; e.rate = 0; if (p.how === 'shut' || (!a && !b)) return;
      const side = (q) => (q ? { p: this.pOf(q), T: q.node.T, mol: q.mol, n: this.n(q), q } : { p: this.pa, T: this.air.T, mol: { air: 1 }, n: Infinity, q: null });
      let U = side(a), D = side(b), s = 1; if (U.p < D.p) { [U, D] = [D, U]; s = -1; }
      if ((p.how === 'one' || p.how === 'relief') && s < 0) return; if (p.how === 'relief' && U.p - D.p < p.open * 1e3) return;
      let share = {}, M_ = 0, cv = 0; const tot = Object.values(U.mol).reduce((x, y) => x + y, 0); if (tot < 1e-15) return; for (const k in U.mol) { share[k] = U.mol[k] / tot; M_ += (share[k] * GASES[k][2]) / 1000; cv += share[k] * GASES[k][1] * R; }
      const g = 1 + R / cv, crit = (2 / (g + 1)) ** (g / (g - 1)), r = Math.max(crit, D.p / U.p), Rs = R / M_, flux = U.p * Math.sqrt(Math.max(0, ((2 * g) / (g - 1) / (Rs * U.T)) * (r ** (2 / g) - r ** ((g + 1) / g))));      // kg/(m²·s), choked when it goes as fast as sound
      let dn = (0.8 * p.a * 1e-6 * flux * dt) / M_; e.rate = (s * 0.8 * p.a * 1e-6 * flux * 1000);
      // never past the balance of the two
      const Vu = U.q ? U.q.V : Infinity, Vd = D.q ? D.q.V : Infinity, eq = (U.p - D.p) / (g * R * U.T * (1 / Vu + 1 / Vd)); dn = Math.min(dn, eq * 0.5, U.n * 0.2); if (!(dn > 0)) return;
      const H = dn * (cv + R) * U.T;                                              // (it takes its heat along, and the push behind it)
      if (U.q) { const n = this.n(U.q), c = this.cv(U.q), E = n * c * U.T - H; for (const k in share) U.q.mol[k] -= dn * share[k]; U.q.node.T = E / (this.n(U.q) * this.cv(U.q)); U.q.node.C = this.n(U.q) * this.cv(U.q); }
      if (D.q) { const E = this.n(D.q) * this.cv(D.q) * D.T + H; for (const k in share) D.q.mol[k] = (D.q.mol[k] || 0) + dn * share[k]; D.q.node.T = E / (this.n(D.q) * this.cv(D.q)); D.q.node.C = this.n(D.q) * this.cv(D.q); }
    }

    advance(T) {
      const from = this.t, end = this.t + T, t0 = performance.now(); let n = 0, lim = Infinity;
      if (this.fast) { lim = this.settings.rate > 20 ? this.settings.rate / 600 : 1e-3; for (const e of this.of('gas')) if (e.p.how === 'crank') lim = Math.min(lim, 60 / e.p.rpm / 240); else if (e.p.how === 'free' && this.settings.rate <= 20) lim = Math.min(lim, 0.06 / Math.sqrt((1.6 * this.pOf(e) * e.A * e.A) / (e.V * Math.max(0.05, e.p.m)))); for (const e of this.of('pipe')) for (const q of e.ends2) if (q && e.p.how !== 'shut') lim = Math.min(lim, Math.max(1e-6, (0.05 * q.V) / (e.p.a * 1e-6 * 400))); }
      while (this.t < end - 1e-12 * Math.max(1, end)) {
        if ((++n & 7) === 0 && performance.now() - t0 > (this.budget || 12)) break;
        let h = Math.min(end - this.t, lim); h = this.heat(h); this.powers(h); if (this.fast) this.gases(h);
        for (const e of this.of('heater', 'hpump', 'hengine')) e.E = (e.E || 0) + (e.now || 0) * h;
        this.t += h;
        for (const e of this.of('gas', 'tank')) { const L = e.trace, l = L[L.length - 1], P = this.pOf(e); if (!l || Math.abs(l[0] - e.V) > e.Vtop * 0.004 || Math.abs(l[1] - P) > l[1] * 0.004 || Math.abs(l[2] - e.node.T) > e.node.T * 0.004) { L.push([e.V, P, e.node.T, this.entropy(e) - e.S0]); if (L.length > 6000) L.splice(0, 1500); } }
      }
      const got = this.t - from, real = got / this.settings.rate;
      for (const e of this.of('engine')) { const p = e.p; if (e.cy.error) continue; const turn = (p.rpm / 60) * Math.min(got, real * 3); e.turn = (e.turn + turn) % 1; e.done += turn; }
      if (real > 0) for (const e of this.of('molbox')) e.box.step(Math.min(0.05, real), e.p);
      return got;
    }
    copyState(o) {
      this.t = o.t; this.h = 0;
      for (const [id, e] of this.els) {
        const w = o.els.get(id); if (!w || w.sig !== e.sig) continue;
        if (e.mol) { e.mol = { ...w.mol }; e.V = Math.min(w.V, e.Vtop); e.vx = w.vx; e.node.T = w.node.T; e.node.C = w.node.C; e.Q = w.Q; e.W = w.W; e.S0 = w.S0; e.trace = w.trace; }
        else if (e.wet) { e.H = w.H; e.node.T = w.node.T; } else if (e.cells) e.cells.forEach((q, i) => { q.T = w.cells[i].T; }); else if (e.node && !e.node.bath) e.node.T = w.node.T;
        if (e.c.type === 'engine') { e.turn = w.turn; e.done = w.done; } if (e.box) { e.box = w.box; e.box.fit(e.p); } for (const k of ['E', 'isOn']) if (w[k] !== undefined) e[k] = w[k];
      }
      this.now(this.t); this.powers(0);
    }
    ready() { this.powers(0); return this; }

    /* ----- drawing ----- */
    over(g, look) {
      if (!this.settings.flows) return; const ctx = g.ctx, t = look.thumb ? 0.3 : (performance.now() / 1000) % 1;
      const run = (P, Q, col) => {                                     // heat on its way: arrowheads that wander along
        const a = Math.abs(Q); if (a < 1e-3) return; const [A, B] = Q > 0 ? P : [P[1], P[0]], L = dist2(A, B), ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, s = clamp(0.13 + 0.05 * Math.log10(a + 1), 0.13, 0.42), n = Math.max(1, Math.round(L / 1.1));
        ctx.fillStyle = col; for (let i = 0; i < n; i++) { const q = ((i + (look.live ? t : 0.5)) / n) * L, x = A[0] + ux * q, y = A[1] + uy * q; ctx.beginPath(); ctx.moveTo(x + ux * s, y + uy * s); ctx.lineTo(x - ux * s * 0.7 - uy * s * 0.75, y - uy * s * 0.7 + ux * s * 0.75); ctx.lineTo(x - ux * s * 0.7 + uy * s * 0.75, y - uy * s * 0.7 - ux * s * 0.75); ctx.fill(); }
      };
      for (const e of this.els.values()) {
        const P = e.P; if (e.c.type === 'hlink' && e.link) run(P, e.link.Q, '#ff6a1c'); else if (e.c.type === 'hwall') run(P, ((e.link?.Q || 0) + (e.link2?.Q || 0)) / ((e.link ? 1 : 0) + (e.link2 ? 1 : 0) || 1), g.print ? '#ff6a1c' : 'rgba(255,255,255,0.85)');
      }
    }
  }
  const WALLH = 1.5;

  /* ================= the parts ================= */
  const CATS = ['Gases', 'Engines', 'Heat', 'Instruments', 'Notes'], C = (T) => T - K0;
  const TEMP = (key, label, d, o = {}) => ({ key, label, unit: '°C', def: d, min: -273, max: 1e5, ...o });
  const part = (d) => def({ kind: 'thermo', ...d });
  const rectOf = (c, w, h) => { const a = (c.rot || 0) * Math.PI / 180, k = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return [c.x - (w * k + h * s) / 2, c.y - (w * s + h * k) / 2, c.x + (w * k + h * s) / 2, c.y + (w * s + h * k) / 2]; };
  const boxed = (w, h) => ({ core: (c) => rectOf(c, w, h), box: (c) => { const b = rectOf(c, w, h), q = TYPES[c.type].card && cardBox(c); return q ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0] + q[2]), Math.max(b[3], q[1] + q[3])] : b; }, hit: (c, P, x, y, t) => { const [a, b] = unspot(c, x, y); return (Math.abs(a) <= w / 2 + t && Math.abs(b) <= h / 2 + t) || (t !== 0.13 && !!TYPES[c.type].card && inBox(cardBox(c), x, y, t * 0.2)); } });      // (0.13: an end that looks for what it lies on: a card doesn't count)
  const deg = (T) => `${+C(T).toFixed(Math.abs(C(T)) < 100 ? 1 : 0)} °C`;
  const CARDS = (options, names, d, size) => [{ key: 'view', label: 'Diagram', type: 'select', options, names, def: d }, { key: 'show', def: true, hidden: true }, { key: 'cs', label: 'Its size', type: 'range', def: size, min: 5, max: 30, step: 0.5, when: (p) => p.view !== 'none' }, { key: 'cx', def: 0, hidden: true }, { key: 'cy', def: 0, hidden: true }];
  const VIEWS = { none: 'None', pV: 'Pressure and volume', Ts: 'Temperature and entropy', both: 'Both' };

  /* what is in a cylinder: dots that move as fast as the gas is hot */
  const gasDots = (g, el, x, y, w, h, n) => {
    const ctx = g.ctx, T = el ? el.node.T : 293, k = el ? performance.now() / 1000 : 0, list = Object.entries(el?.mol || { air: 1 }), tot = list.reduce((s, q) => s + q[1], 0) || 1; let i = 0; if (w < 0.1 || h < 0.1) return;
    const swing = (u) => { u = ((u % 2) + 2) % 2; return u < 1 ? u : 2 - u; }, run = el?.world && window.app?.running; el && (el.clock = (el.clock || 0) + (run ? Math.min(0.1, k - (el.seen || k)) : 0), el.seen = k);
    for (const [name, q] of list) { const m = Math.round((n * q) / tot), v = 1.1 * Math.sqrt((T / 293) * (28.97 / GASES[name][2])); ctx.fillStyle = GASES[name][3]; ctx.beginPath(); for (let j = 0; j < m; j++, i++) { const a = i * 2.39996, c = el?.clock || 0, px = x + 0.08 + swing(((i * 0.618) % 1) * 2 + (Math.cos(a) * v * c) / w) * (w - 0.16), py = y + 0.08 + swing(((i * 0.755) % 1) * 2 + (Math.sin(a) * v * c) / h) * (h - 0.16); ctx.moveTo(px + 0.065, py); ctx.arc(px, py, 0.065, 0, 7); } ctx.fill(); }
  };
  const dotsFor = (el) => (el ? clamp(Math.round(16 + 900 * el.world.n(el)), 6, 140) : 30);

  /** The p–V and the T–s diagram of a gas or a cycle. */
  function diagrams(g, b, view, lines, dot, extra = {}) {
    const two = view === 'both', all = lines.flatMap((l) => l.P); if (!all.length) return;
    const span = (k, f = (v) => v, zero, least = 0.04) => { let lo = Infinity, hi = -Infinity; for (const q of all) { const v = f(q[k]); if (v < lo) lo = v; if (v > hi) hi = v; } const d = Math.max(hi - lo, Math.abs(hi) * least, 1e-9); const q = (d - (hi - lo)) / 2; return zero && lo > 0 && lo < 0.6 * hi ? [0, hi + d * 0.08] : [lo - q - d * 0.1, hi + q + d * 0.1]; };
    const one = (box, X, Y, kx, fx, ky, fy, more) => boardChart(g, box, X, Y, (at) => {
      if (extra.fill) { const P = lines[0].P.map((q) => at(fx(q[kx]), fy(q[ky]))); g.ctx.beginPath(); P.forEach((q, i) => (i ? g.ctx.lineTo(...q) : g.ctx.moveTo(...q))); g.ctx.closePath(); g.ctx.fillStyle = extra.fill; g.ctx.globalAlpha = 0.16; g.ctx.fill(); g.ctx.globalAlpha = 1; }
      more?.(at); for (const l of lines) for (const s of l.parts || [[0, l.P.length, l.col]]) chartLine(g, l.P.slice(s[0], s[1]).map((q) => at(fx(q[kx]), fy(q[ky]))), s[2], l.w || 1.4);
      (extra.corners || []).forEach((q, i) => { const p = at(fx(q[kx]), fy(q[ky])); g.circle(...p, 0.09, g.fg, g.bg); g.text(String(i + 1), p[0] + 0.28, p[1] - 0.28, { size: 0.5, color: g.fg }); });
      if (dot) g.circle(...at(fx(dot[kx]), fy(dot[ky])), 0.17, g.fg, '#ff3b30');
    });
    const h = two ? (b[3] - 0.3) / 2 : b[3], id = (v) => v, L = (v) => v * 1000, kP = (v) => v / 1000;
    if (view === 'pV' || two) { const X = span(0, L, true, 0.3), Y = span(1, kP, true, 0.3); one([b[0], b[1], b[2], h], { lo: X[0], hi: X[1], name: 'Volume (L)' }, { lo: Y[0], hi: Y[1], name: 'Pressure (kPa)' }, 0, L, 1, kP, extra.guides && ((at) => { for (const G of extra.guides) chartLine(g, G.P.map(([v, p]) => at(v * 1000, p / 1000)), g.muted, 0.7, G.dash); })); }
    if (view === 'Ts' || two) { const X = span(3), Y = span(2, C); one([b[0], b[1] + (two ? h + 0.3 : 0), b[2], h], { lo: X[0], hi: X[1], name: 'Entropy (J/K)' }, { lo: Y[0], hi: Y[1], name: 'Temperature (°C)' }, 3, id, 2, C); }
  }
  const cardSize = (p) => [p.cs, p.cs * (p.view === 'both' ? 1.3 : 0.68)];

  const CW = 4, CH = 5;                                // a cylinder on the board
  part({
    type: 'gas', cat: CATS[0], name: 'Cylinder with a piston', prefix: 'G', desc: 'A gas under a piston: held, free under a weight, or moved to and fro', instrument: true, ...boxed(CW + 0.5, CH + 0.4), cardSize,
    props: [GAS(), { key: 'how', label: 'Piston', type: 'select', options: ['free', 'held', 'crank'], names: { free: 'Free, under a weight', held: 'Held', crank: 'Moved to and fro' }, def: 'free' },
      { key: 'm', label: 'Weight on it', unit: 'kg', def: 10, min: 0, max: 1e6, when: (p) => p.how === 'free' }, { key: 'rpm', label: 'Strokes a minute', def: 20, min: 0.01, max: 1e4, when: (p) => p.how === 'crank' }, { key: 'r', label: 'Squeezed to one part in', def: 4, min: 1.01, max: 60, when: (p) => p.how === 'crank' },
      TEMP('T', 'Temperature', 20, { more: true }), { key: 'V', label: 'Volume', unit: 'L', def: 1.5, min: 1e-3, max: 1e5, more: true }, { key: 'p', label: 'Pressure', unit: 'kPa', def: 101.325, min: 1e-3, max: 1e6, more: true, when: (p) => p.how !== 'free' }, { key: 'off', label: 'Pushed in by', unit: '%', def: 0, min: -80, max: 90, more: true, when: (p) => p.how === 'free', tip: 'Let go from there, it swings' },
      { key: 'Vmax', label: 'Largest volume', unit: 'L', def: 3, min: 1e-3, max: 1e5 }, { key: 'Vmin', def: 0.02, min: 1e-5, max: 1e4, hidden: true }, { key: 'A', label: 'Area of the piston', unit: 'cm²', def: 100, min: 0.01, max: 1e6 }, { key: 'fric', label: 'Friction', unit: 'N·s/m', def: 60, min: 0, max: 1e6, when: (p) => p.how === 'free' },
      { key: 'leak', label: 'Heat lost through its wall', unit: 'W/K', def: 0, min: 0, max: 1e6, tip: '0: perfectly insulated' }, ...CARDS(['none', 'pV', 'Ts', 'both'], VIEWS, 'pV', 9)],
    label: (c) => c.name, moreTitle: 'At the start',
    measures: [{ key: 'p', label: 'Pressure', unit: 'kPa', get: (e, w) => w.pOf(e) / 1000 }, { key: 'V', label: 'Volume', unit: 'L', get: (e) => e.V * 1000 }, { key: 'T', label: 'Temperature', unit: '°C', get: (e) => C(e.node.T) }, { key: 'n', label: 'Amount', unit: 'mol', get: (e, w) => w.n(e) }, { key: 'Q', label: 'Heat taken in', unit: 'J', get: (e) => e.Q }, { key: 'W', label: 'Work done', unit: 'J', get: (e) => e.W }, { key: 'S', label: 'Entropy gained', unit: 'J/K', get: (e, w) => w.entropy(e) - e.S0 }, { key: 'U', label: 'Inner energy', unit: 'J', get: (e, w) => w.n(e) * w.cv(e) * e.node.T }],
    draw(g, c, P, el) {
      const ctx = g.ctx, p = c.props; ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(((c.rot || 0) * Math.PI) / 180);
      const w = CW, h = CH, V = el ? el.V / el.Vtop : p.V / p.Vmax, top = h / 2 - clamp(V, 0.01, 1) * (h - 0.9), t = el ? C(el.node.T) : 20;
      ctx.fillStyle = heatColor(t); ctx.globalAlpha = g.print ? 0.15 : 0.28; ctx.fillRect(-w / 2, top, w, h / 2 - top); ctx.globalAlpha = 1; gasDots(g, el, -w / 2, top, w, h / 2 - top, dotsFor(el));
      g.poly([[-w / 2, -h / 2], [-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2]], g.fg); if (!p.leak) { ctx.save(); ctx.setLineDash([0.12, 0.12]); g.poly([[-w / 2 - 0.16, -h / 2], [-w / 2 - 0.16, h / 2 + 0.16], [w / 2 + 0.16, h / 2 + 0.16], [w / 2 + 0.16, -h / 2]], g.muted); ctx.restore(); }
      g.roundRect(-w / 2 + 0.05, top - 0.5, w - 0.1, 0.5, 0.08, g.fg, g.tint('Grey')); g.line(0, top - 0.5, 0, Math.min(top - 0.9, -h / 2 - 0.1), g.fg, 1.8);
      if (p.how === 'free' && p.m > 0) { const s = clamp(0.5 + 0.35 * Math.log10(1 + p.m), 0.5, 1.7); g.roundRect(-s, top - 0.5 - s * 0.75, 2 * s, s * 0.75, 0.08, g.fg, g.tint('Orange')); g.text(fmtQ(p.m, 'kg'), 0, top - 0.5 - s * 0.375, { size: Math.min(0.5, s * 0.5) }); }
      if (p.how === 'held') for (const s of [-1, 1]) g.poly([[s * (w / 2 - 0.02), top - 0.5], [s * (w / 2 - 0.3), top - 0.72], [s * (w / 2 - 0.02), top - 0.9]], g.fg, true, g.fg);
      if (p.how === 'crank') { const y = Math.min(top - 0.95, -h / 2 - 0.15); g.circle(0, y, 0.18, g.fg, g.bg); }
      ctx.restore();
    },
    live: (el) => `${fmtQ(el.world.pOf(el) / 1000, 'kPa')} · ${deg(el.node.T)}`,
    card(g, c, el, b) {
      if (c.props.view === 'none') return; const w = el.world, cur = [el.V, w.pOf(el), el.node.T, w.entropy(el) - el.S0], P = [...el.trace, cur], k = 1 + R / w.cv(el), Vs = Array.from({ length: 40 }, (_, i) => el.Vtop * (0.03 + (i / 39) * 0.97));
      diagrams(g, b, c.props.view, [{ P, col: '#0a84ff' }], cur, { guides: [{ P: Vs.map((V) => [V, (cur[1] * cur[0]) / V]), dash: [0.3, 0.2] }, { P: Vs.map((V) => [V, cur[1] * (cur[0] / V) ** k]), dash: [0.08, 0.16] }] });
    },
  });
  part({
    type: 'tank', cat: CATS[0], name: 'Gas tank', prefix: 'B', desc: 'A gas in a rigid vessel: join it to others with pipes', instrument: true, ...boxed(3.6, 3.6), label: (c) => c.name, moreTitle: 'At the start',
    props: [{ key: 'how', def: 'held', type: 'select', options: ['held'], names: { held: 'Held' }, hidden: true }, GAS(), { key: 'V', label: 'Volume', unit: 'L', def: 10, min: 1e-3, max: 1e8 }, { key: 'p', label: 'Pressure', unit: 'kPa', def: 300, min: 1e-3, max: 1e6, more: true }, TEMP('T', 'Temperature', 20, { more: true }), { key: 'leak', label: 'Heat lost through its wall', unit: 'W/K', def: 0, min: 0, max: 1e6, tip: '0: perfectly insulated' }],
    get measures() { return TYPES.gas.measures.filter((m) => m.key !== 'W' && m.key !== 'V'); },
    draw(g, c, P, el) {
      const ctx = g.ctx, r = 1.8; ctx.save(); ctx.translate(c.x, c.y); ctx.beginPath(); ctx.roundRect(-r, -r, 2 * r, 2 * r, 0.9); ctx.fillStyle = g.bg; ctx.fill(); ctx.fillStyle = heatColor(el ? C(el.node.T) : 20); ctx.globalAlpha = 0.28; ctx.fill(); ctx.globalAlpha = 1; ctx.save(); ctx.clip(); const n = el ? clamp(Math.round((22 * el.world.pOf(el)) / 101325), 0, 150) : 40; gasDots(g, el, -r + 0.1, -r + 0.1, 2 * r - 0.2, 2 * r - 0.2, n); ctx.restore(); g.roundRect(-r, -r, 2 * r, 2 * r, 0.9, g.fg); ctx.restore();
    },
    live: (el) => `${fmtQ(el.world.pOf(el) / 1000, 'kPa')} · ${deg(el.node.T)}`,
  });
  const LINE = { pts: [[4, 0]], box: (c, P) => boxAround(P, 0.5), hit: (c, P, x, y, t) => segDist([x, y], ...P) <= 0.3 + t };
  const lineFrame = (g, P, fn) => { const L = dist2(...P), ctx = g.ctx; ctx.save(); ctx.translate(...P[0]); ctx.rotate(Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0])); fn(L, ctx); ctx.restore(); };
  part({
    type: 'pipe', cat: CATS[0], name: 'Pipe with a valve', prefix: 'V', desc: 'Joins tanks and cylinders; an end that is on none is open to the air', ...LINE, label: () => '', props: [{ key: 'how', label: 'Valve', type: 'select', options: ['open', 'shut', 'one', 'relief'], names: { open: 'Open', shut: 'Shut', one: 'Lets through one way only', relief: 'Opens above a pressure' }, def: 'open' }, { key: 'open', label: 'Opens at a difference of', unit: 'kPa', def: 100, min: 0, max: 1e6, when: (p) => p.how === 'relief' }, { key: 'a', label: 'Its opening', unit: 'mm²', def: 5, min: 1e-3, max: 1e5 }],
    measures: [{ key: 'f', label: 'Flow', unit: 'g/s', get: (e) => e.rate || 0 }],
    draw(g, c, P, el) { lineFrame(g, P, (L) => { for (const s of [-0.13, 0.13]) g.line(0, s, L, s, g.fg, 0.9); const x = L / 2, on = c.props.how !== 'shut' && (!el || c.props.how === 'open' || Math.abs(el.rate || 0) > 1e-9); g.poly([[x - 0.5, -0.4], [x + 0.5, 0.4], [x + 0.5, -0.4], [x - 0.5, 0.4]], g.fg, true, on ? '#30b553' : g.print ? g.bg : '#ff3b30'); if (c.props.how === 'one' || c.props.how === 'relief') { g.line(x - 0.35, -0.8, x + 0.35, -0.8, g.fg); g.poly([[x + 0.1, -1], [x + 0.4, -0.8], [x + 0.1, -0.6]], g.fg, false); } if (el && Math.abs(el.rate) > 1e-9) { const d = Math.sign(el.rate), t = (performance.now() / 700) % 1; g.ctx.fillStyle = '#0a84ff'; for (let i = 0; i < 4; i++) { const q = ((i + t) / 4) * L; g.ctx.beginPath(); g.ctx.arc(d > 0 ? q : L - q, 0, 0.09, 0, 7); g.ctx.fill(); } } }); },
  });
  part({
    type: 'molbox', cat: CATS[0], name: 'Box of molecules', prefix: 'X', desc: 'Up to 600 molecules that bounce off each other: heat, pressure and mixing as they really are', instrument: true, sized: true, label: (c) => c.name,
    core: (c) => boxAround(blockCorners(c)), box: (c) => { const b = boxAround(blockCorners(c)), q = cardBox(c); return q ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0] + q[2]), Math.max(b[3], q[1] + q[3])] : b; }, hit: (c, P, x, y, t) => (Math.abs(x - c.x) <= c.props.w / M / 2 + t && Math.abs(y - c.y) <= c.props.h / M / 2 + t) || (t !== 0.13 && inBox(cardBox(c), x, y, t * 0.2)),
    props: [GAS(), { key: 'n', label: 'How many', type: 'int', def: 200, min: 0, max: 600 }, TEMP('T', 'Temperature', 20, { more: true }), { key: 'n2', label: 'Of a second gas', type: 'int', def: 0, min: 0, max: 600 }, { ...GAS('Second gas', 'he', 'gas2'), when: (p) => p.n2 > 0 }, TEMP('Tb', 'Temperature of the second', 20, { more: true, when: (p) => p.n2 > 0 }),
      { key: 'split', label: 'Each in its own half', type: 'bool', def: false, more: true, when: (p) => p.n2 >= 0 }, { key: 'wall', label: 'Wall in the middle', type: 'bool', def: false, when: (p) => p.split, tip: 'Take it away while it runs' }, { key: 'same', label: 'All equally fast', type: 'bool', def: false, more: true }, { key: 'walls', label: 'Walls', type: 'select', options: ['off', 'at'], names: { off: 'Insulated', at: 'At a temperature' }, def: 'off' }, TEMP('Tw', 'Their temperature', 100, { when: (p) => p.walls === 'at' }),
      { key: 'g', label: 'Weight of the molecules', type: 'range', def: 0, min: 0, max: 10, step: 0.1, plain: true, tip: 'As if the box were kilometres high' }, { key: 'big', label: 'A big particle among them', type: 'bool', def: false, tip: 'Pushed about by the molecules: Brownian motion' }, { key: 'w', label: 'Width', unit: 'm', def: 0.8, min: 0.2, max: 5 }, { key: 'h', label: 'Height', unit: 'm', def: 0.6, min: 0.2, max: 5 }, { key: 'show', label: 'Show how fast they are', type: 'bool', def: true }, { key: 'cs', label: 'Its size', type: 'range', def: 9, min: 5, max: 30, step: 0.5, when: (p) => p.show }, { key: 'cx', def: 0, hidden: true }, { key: 'cy', def: 0, hidden: true }],
    moreTitle: 'At the start', cardSize: (p) => [p.cs, p.cs * 0.68],
    measures: [{ key: 'T', label: 'Temperature', unit: '°C', get: (e) => C(e.box.temperature()) }, { key: 'T1', label: 'Temperature of the first gas', unit: '°C', get: (e) => C(e.box.temperature(0)) }, { key: 'T2', label: 'Temperature of the second', unit: '°C', get: (e) => C(e.box.temperature(1)) }, { key: 'p', label: 'Pressure on the walls', unit: 'kPa', get: (e) => e.box.p }, { key: 'pi', label: 'Pressure by the gas law', unit: 'kPa', get: (e) => e.box.ideal() }, { key: 'l', label: 'Of the first gas in the left half', unit: '%', get: (e) => { const B = e.box; let a = 0, n = 0; for (let i = 0; i < B.n; i++) if (B.kind[i] === 0) { n++; if (B.x[i] < B.w / 2) a++; } return n ? (100 * a) / n : NaN; } }],
    draw(g, c, P, el) {
      const p = c.props, w = p.w / M, h = p.h / M, x = c.x - w / 2, y = c.y - h / 2, ctx = g.ctx; ctx.save(); ctx.fillStyle = g.bg; ctx.fillRect(x, y, w, h);
      if (el?.box) { const B = el.box; if (p.big && B.trail.length > 4) { ctx.beginPath(); for (let i = 0; i < B.trail.length; i += 2) (i ? ctx.lineTo(x + B.trail[i], y + B.trail[i + 1]) : ctx.moveTo(x + B.trail[i], y + B.trail[i + 1])); ctx.strokeStyle = TINTS.Red; ctx.lineWidth = g.lw * 0.6; ctx.stroke(); } for (const k of [0, 1, 2]) { ctx.beginPath(); for (let i = 0; i < B.n; i++) if (B.kind[i] === k) { ctx.moveTo(x + B.x[i] + B.rad[i], y + B.y[i]); ctx.arc(x + B.x[i], y + B.y[i], B.rad[i], 0, 7); } ctx.fillStyle = k === 2 ? TINTS.Yellow : k ? (p.gas2 === p.gas ? '#ff9500' : GASES[p.gas2][3]) : GASES[p.gas][3]; ctx.fill(); } }
      else { ctx.beginPath(); for (let i = 0; i < Math.min(70, p.n); i++) { const a = x + 0.1 + ((i * 0.618) % 1) * (w - 0.2), b = y + 0.1 + ((i * 0.755) % 1) * (h - 0.2); ctx.moveTo(a + 0.1, b); ctx.arc(a, b, 0.1, 0, 7); } ctx.fillStyle = GASES[p.gas][3]; ctx.fill(); }
      ctx.restore(); g.roundRect(x, y, w, h, 0.05, p.walls === 'at' && !g.sel ? heatColor(p.Tw) : g.fg); if (p.split && p.wall) g.line(c.x, y, c.x, y + h, g.fg, 1.6);
    },
    card(g, c, el, b) {
      const B = el.box, p = c.props, N = 26, H = [new Float32Array(N), new Float32Array(N)], m = [GASES[p.gas][2], GASES[p.gas2][2]], cnt = [0, 0], to = 500 / vOf(293.15, 28) * Math.sqrt((R * 293.15) / 0.028) / 500; let top = 0; for (let i = 0; i < B.n; i++) if (B.kind[i] < 2) { cnt[B.kind[i]]++; } const T = B.temperature() || 293; const vmax = 3.6 * Math.sqrt((R * T) / (Math.min(p.n ? m[0] : 1e9, p.n2 ? m[1] : 1e9) / 1000));
      for (let i = 0; i < B.n; i++) if (B.kind[i] < 2) { const v = Math.hypot(B.vx[i], B.vy[i]) * to, k = Math.min(N - 1, Math.floor((v / vmax) * N)); H[B.kind[i]][k]++; } el.hist ||= [new Float32Array(N), new Float32Array(N)]; for (const k of [0, 1]) for (let i = 0; i < N; i++) { el.hist[k][i] += (H[k][i] - el.hist[k][i]) * (window.app?.running ? 0.06 : 1); top = Math.max(top, el.hist[k][i]); }
      const law = (v, k) => { const a = m[k] / 1000 / (R * T); return cnt[k] * (vmax / N) * a * v * Math.exp((-a * v * v) / 2); }; for (const k of [0, 1]) if (cnt[k]) top = Math.max(top, law(Math.sqrt((R * T * 1000) / m[k]), k));
      boardChart(g, b, { lo: 0, hi: vmax, name: 'Speed (m/s)' }, { lo: 0, hi: top * 1.12 || 1, name: 'Molecules' }, (at) => { for (const k of [0, 1]) { if (!cnt[k]) continue; const col = k ? (p.gas2 === p.gas ? '#ff9500' : GASES[p.gas2][3]) : GASES[p.gas][3], ctx = g.ctx; ctx.fillStyle = col; ctx.globalAlpha = 0.5; for (let i = 0; i < N; i++) { const [x0, y0] = at((i * vmax) / N, el.hist[k][i]), [x1, y1] = at(((i + 0.92) * vmax) / N, 0); ctx.fillRect(x0, y0, x1 - x0, y1 - y0); } ctx.globalAlpha = 1; chartLine(g, Array.from({ length: 70 }, (_, i) => at((i / 69) * vmax, law((i / 69) * vmax, k))), col, 1.3); } });
    },
  });

  /* ----- engines ----- */
  const piston = (p) => p.cycle !== 'brayton', EW = 7, EH = 5.4;
  part({
    type: 'engine', cat: CATS[1], name: 'Engine cycle', prefix: 'E', desc: 'Otto, Diesel, Carnot, Stirling, gas turbine…: round and round, with its diagrams and efficiency', instrument: true, ...boxed(EW, EH), cardSize, label: (c) => CYCLES[c.props.cycle], words: true,
    props: [{ key: 'cycle', label: 'Cycle', type: 'select', options: Object.keys(CYCLES), names: CYCLES, def: 'otto' }, { key: 'rev', label: 'Runs backward', type: 'bool', def: false, tip: 'As a refrigerator or a heat pump' }, GAS(), TEMP('T1', 'Coldest', 25), TEMP('T3', 'Hottest', 1800, { max: 1e4 }), { key: 'r', label: 'Compression ratio', def: 9, min: 1.05, max: 200, tip: 'Of the volumes; in the gas turbine, of the pressures' }, { key: 'V', label: 'Largest volume', unit: 'L', def: 0.5, min: 1e-3, max: 1e6 }, { key: 'p1', label: 'Pressure at the start', unit: 'kPa', def: 100, min: 0.1, max: 1e5 },
      { key: 'eta', label: 'Quality of squeezing and expanding', unit: '%', def: 100, min: 30, max: 100, when: (p) => !['carnot', 'stirling'].includes(p.cycle), tip: '100 %: without friction' }, { key: 'reg', label: 'Heat kept by the regenerator', unit: '%', def: 100, min: 0, max: 100, when: (p) => p.cycle === 'stirling' }, { key: 'rpm', label: 'Rounds a minute', def: 12, min: 0, max: 20000, tip: 'What is drawn is slowed down when it is faster than the eye' }, ...CARDS(['none', 'pV', 'Ts', 'both'], VIEWS, 'both', 9)],
    measures: [{ key: 'eff', label: 'Efficiency', unit: '%', get: (e) => (e.p.rev ? NaN : 100 * e.cy.eff) }, { key: 'car', label: 'Carnot’s limit', unit: '%', get: (e) => 100 * e.cy.carnot }, { key: 'cop', label: 'Heat moved for each joule (cooling)', unit: '', get: (e) => (e.p.rev ? e.cy.Qout / e.cy.W : NaN) }, { key: 'W', label: 'Work in a round', unit: 'J', get: (e) => e.cy.W * (e.p.rev ? -1 : 1) }, { key: 'Q1', label: 'Heat at the hot side', unit: 'J', get: (e) => e.cy.Qin }, { key: 'Q2', label: 'Heat at the cold side', unit: 'J', get: (e) => e.cy.Qout }, { key: 'P', label: 'Power', unit: 'W', get: (e) => (e.cy.W * e.p.rpm) / 60 * (e.p.rev ? -1 : 1) },
      { key: 'p', label: 'Pressure', unit: 'kPa', get: (e) => at(e).p / 1000 }, { key: 'T', label: 'Temperature', unit: '°C', get: (e) => C(at(e).T) }, { key: 'V', label: 'Volume', unit: 'L', get: (e) => at(e).V * 1000 }],
    draw(g, c, P, el) {
      const ctx = g.ctx, p = c.props, cy = el?.cy, q = cy && !cy.error ? at(el) : { V: 0.6, T: 600, seg: 1 }, hot = cy ? Math.max(...cy.pts.map((s) => s.V)) : 1, u = el ? el.turn : 0.15, seg = q.seg; ctx.save(); ctx.translate(c.x, c.y);
      const flame = seg === 1 && p.cycle !== 'carnot' || seg === 2 && (p.cycle === 'carnot' || p.cycle === 'stirling'), cool = seg === 3 && !['carnot', 'stirling'].includes(p.cycle) || seg === 0 && (p.cycle === 'carnot' || p.cycle === 'stirling');
      if (piston(p)) {
        const w = 2.5, L = 3.9, x0 = -3.4, V = clamp(q.V / hot, 0.02, 1), x = x0 + 0.15 + V * (L - 1.1); ctx.fillStyle = heatColor(C(q.T)); ctx.globalAlpha = 0.55; ctx.fillRect(x0, -w / 2, x - x0, w); ctx.globalAlpha = 1; gasDots(g, null, x0, -w / 2, x - x0, w, 26);
        g.poly([[x0 + L, -w / 2], [x0, -w / 2], [x0, w / 2], [x0 + L, w / 2]], g.fg); g.roundRect(x, -w / 2 + 0.05, 0.7, w - 0.1, 0.1, g.fg, g.tint('Grey'));
        const R0 = (L - 1.1) / 2, cx = 2.1 + 0.25, half = (x - (x0 + 0.15)) / (L - 1.1), up = u < 0.5 ? -1 : 1, sx = (half * 2 - 1) * R0 * 0.75, sy = up * Math.sqrt(Math.max(0, (R0 * 0.75) ** 2 - sx * sx)); g.circle(cx, 0, R0 * 0.95, g.fg, g.tint('Blue', true)); g.line(x + 0.35, 0, cx + sx, sy, g.fg, 2); g.circle(cx + sx, sy, 0.16, g.fg, g.bg); g.circle(cx, 0, 0.14, g.fg, g.fg);
        const side = (col, on, y) => { if (!on) return; ctx.fillStyle = col; for (let i = 0; i < 3; i++) { const a = x0 + 0.4 + i * 0.55, s = Math.sin(performance.now() / 90 + i * 2) * 0.08; ctx.beginPath(); ctx.moveTo(a - 0.17, y); ctx.quadraticCurveTo(a - 0.2, y + 0.4, a + s, y + 0.85); ctx.quadraticCurveTo(a + 0.2, y + 0.4, a + 0.17, y); ctx.fill(); } }; side(p.rev ? '#0a84ff' : '#ff6a1c', p.rev ? cool : flame, w / 2 + 0.12); if (p.rev ? flame : cool) for (let i = 0; i < 3; i++) arrow(g, [x0 + 0.4 + i * 0.55, -w / 2 - 0.12], [x0 + 0.4 + i * 0.55, -w / 2 - 0.95], p.rev ? '#ff6a1c' : '#0a84ff', 1);
      } else {
        const trap = (x, a, b, col) => g.poly([[x - 0.8, -a], [x + 0.8, -b], [x + 0.8, b], [x - 0.8, a]], g.fg, true, col), s = cy ? cy.corners.map((i) => cy.pts[i].T) : [298, 550, 1200, 700]; g.line(-2.2, 0.55, 2.2, 0.55, g.fg, 2.6); trap(-2.4, 1.3, 0.6, mix(g.bg, heatColor(C((s[0] + s[1]) / 2)), 0.6)); trap(2.4, 0.6, 1.3, mix(g.bg, heatColor(C((s[2] + s[3]) / 2)), 0.6));
        g.poly([[-1.6, -0.45], [-1.2, -0.45], [-1.2, -1.5], [-0.9, -1.5]], g.fg); g.poly([[0.9, -1.5], [1.2, -1.5], [1.2, -0.45], [1.6, -0.45]], g.fg); g.roundRect(-0.9, -2.1, 1.8, 1.1, 0.3, g.fg, mix(g.bg, heatColor(C(s[2])), 0.7)); arrow(g, [-3.4, -1.9], [-3, -1.1], '#0a84ff', 1); arrow(g, [3, -1.4], [3.4, -2.1], '#ff6a1c', 1);
        for (let k = 0; k < 2; k++) { const x = k ? 2.4 : -2.4; for (let i = 0; i < 3; i++) { const a = u * 2 * Math.PI + (i * 2 * Math.PI) / 3; g.line(x, 0, x + Math.cos(a) * 0.12, Math.sin(a) * 0.55, g.fg, 0.8); } }
      }
      if (cy && !cy.error) g.text(p.rev ? `COP ${+(cy.Qout / cy.W).toPrecision(3)}` : `η = ${(100 * cy.eff).toFixed(1)} %`, piston(p) ? 2.3 : 0, 2.15, { size: 0.62 }); ctx.restore();
    },
    card(g, c, el, b) { if (c.props.view === 'none' || el.cy.error) return; const cy = el.cy, P = cy.pts.map((q) => [q.V, q.p, q.T, q.S]), H = 49, COL = ['#0a84ff', '#ff3b30', '#ff9500', '#30b0c7'], parts = cy.corners.map((s, i) => [s, (cy.corners[i + 1] ?? P.length - 1) + 1, COL[i]]), q = at(el); void H; diagrams(g, b, c.props.view, [{ P, parts, w: 1.7 }], [q.V, q.p, q.T, q.S], { fill: c.props.rev ? '#0a84ff' : '#ff9500', corners: cy.corners.map((i) => P[i]) }); },
  });
  /** Where in its cycle an engine is. */
  function at(e) { const L = e.cy.pts, u = e.p.rev ? 1 - e.turn : e.turn; let lo = 0, hi = L.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m].at <= u) lo = m; else hi = m; } const a = L[lo], b = L[hi], t = clamp((u - a.at) / (b.at - a.at || 1), 0, 1), o = { seg: b.seg }; for (const k of ['V', 'T', 'p', 'S']) o[k] = a[k] + (b[k] - a[k]) * t; return o; }
  const ON = { key: 'on', label: 'On', type: 'bool', def: true };
  part({
    type: 'hengine', cat: CATS[1], name: 'Heat engine', prefix: 'Q', desc: 'Between two bodies: takes heat from its hot end, turns a part into work and leaves the rest at the cold one', ...LINE, pts: [[6, 0]], box: (c, P) => boxAround(P, 1.1), label: () => '', props: [ON, { key: 'G', label: 'Heat for each degree', unit: 'W/K', def: 5, min: 0, max: 1e9 }, { key: 'rel', label: 'Share of Carnot’s efficiency', unit: '%', def: 60, min: 0, max: 100 }],
    measures: [{ key: 'P', label: 'Power', unit: 'W', get: (e) => e.now || 0 }, { key: 'eff', label: 'Efficiency', unit: '%', get: (e) => 100 * (e.eff || 0) }, { key: 'Q', label: 'Heat from the hot side', unit: 'W', get: (e) => e.Qh || 0 }, { key: 'E', label: 'Work done', unit: 'J', get: (e) => e.E || 0 }],
    draw(g, c, P, el) { lineFrame(g, P, (L, ctx) => { g.line(0, 0, L, 0, g.fg, 1.4); g.circle(L / 2, 0, 0.95, g.fg, g.tint('Orange')); ctx.save(); ctx.translate(L / 2, 0); ctx.rotate(el?.now > 0 ? (performance.now() / 500) % 7 : 0.4); for (let i = 0; i < 3; i++) { ctx.rotate(2.0944); g.line(0, 0, 0.7, 0, g.fg, 1.6); } ctx.restore(); arrow(g, [0.5, -0.42], [1.4, -0.42], '#ff3b30', 1); arrow(g, [L - 1.4, -0.42], [L - 0.5, -0.42], '#0a84ff', 0.8); }); },
  });
  const BY = (a) => ({ key: 'by', label: 'Switched', type: 'select', options: a, names: { on: 'Always on', heat: 'By a thermostat, to heat', cool: 'By a thermostat, to cool', sun: 'By the Sun, day and night' }, def: 'on' }), SET = [TEMP('set', 'Set to', 21, { when: (p) => p.by === 'heat' || p.by === 'cool' }), { key: 'hyst', label: 'Tolerance', unit: 'K', def: 1, min: 0.01, max: 100, when: (p) => p.by === 'heat' || p.by === 'cool' }];
  part({
    type: 'hpump', cat: CATS[1], name: 'Heat pump', prefix: 'P', desc: 'Moves heat from its first end to its second, uphill: a refrigerator, an air conditioner, a heating', ...LINE, pts: [[6, 0]], box: (c, P) => boxAround(P, 1.1), label: () => '', props: [ON, { key: 'P', label: 'Electric power', unit: 'W', def: 500, min: 0, max: 1e9 }, { key: 'rel', label: 'Share of Carnot’s efficiency', unit: '%', def: 45, min: 1, max: 100 }, BY(['on', 'heat', 'cool']), ...SET],
    measures: [{ key: 'cop', label: 'Heat for each joule of electricity', unit: '', get: (e) => e.cop ?? NaN }, { key: 'P', label: 'Electric power', unit: 'W', get: (e) => e.now || 0 }, { key: 'Q', label: 'Heating power', unit: 'W', get: (e) => (e.now ? e.Qh : 0) }, { key: 'Qc', label: 'Cooling power', unit: 'W', get: (e) => (e.now ? e.Qh - e.now : 0) }, { key: 'E', label: 'Electricity used', unit: 'kWh', get: (e) => (e.E || 0) / 3.6e6 }],
    draw(g, c, P, el) { lineFrame(g, P, (L) => { g.line(0, 0, L, 0, g.fg, 1.4); g.circle(L / 2, 0, 0.95, g.fg, g.tint(el && !el.now ? 'Grey' : 'Teal')); g.poly([[L / 2 - 0.45, -0.6], [L / 2 + 0.6, 0], [L / 2 - 0.45, 0.6]], g.fg, true, g.bg); arrow(g, [0.5, -0.42], [1.4, -0.42], '#0a84ff', 0.8); arrow(g, [L - 1.4, -0.42], [L - 0.5, -0.42], '#ff3b30', 1.2); }); },
  });

  /* ----- heat ----- */
  part({
    type: 'tmass', cat: CATS[2], name: 'Body', prefix: 'M', desc: 'Something that gets warm and cools down: a pot of water, a block of metal, a room', sized: true, box: (c) => boxAround(blockCorners(c)), hit: (c, P, x, y, t) => { const [a, b] = unspot(c, x, y); return Math.abs(a) <= c.props.w / M / 2 + t && Math.abs(b) <= c.props.h / M / 2 + t; },
    props: [{ key: 'what', label: 'What', type: 'select', options: Object.keys(BODIES), names: stuffNames(BODIES), def: 'water' }, { key: 'm', label: 'Mass', unit: 'kg', def: 1, min: 1e-9, max: 1e12 }, { key: 'c', label: 'Heat capacity', unit: 'J/(kg·K)', def: 1000, min: 0.1, max: 1e5, when: (p) => p.what === 'own' }, TEMP('T', 'Temperature', 20, { more: true }), { key: 'w', label: 'Width', unit: 'm', def: 0.4, min: 0.05, max: 10 }, { key: 'h', label: 'Height', unit: 'm', def: 0.3, min: 0.05, max: 10 }], moreTitle: 'At the start',
    label: (c) => c.name, measures: [{ key: 'T', label: 'Temperature', unit: '°C', get: (e) => C(e.node.T) }, { key: 'H', label: 'Heat in it, from 0 °C', unit: 'J', get: (e) => (e.wet ? (e.H - MELT) * e.p.m : e.node.C * (e.node.T - K0)) }, { key: 'ice', label: 'Still ice', unit: '%', get: (e) => (e.wet ? 100 * clamp(1 - e.H / MELT, 0, 1) : NaN) }, { key: 'st', label: 'Already steam', unit: '%', get: (e) => (e.wet ? 100 * clamp((e.H - MELT - 100 * WATER) / BOIL, 0, 1) : NaN) }],
    draw(g, c, P, el) {
      const p = c.props, w = p.w / M, h = p.h / M, t = el ? C(el.node.T) : p.T, ctx = g.ctx; ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(((c.rot || 0) * Math.PI) / 180); ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 0.25); ctx.fillStyle = mix(g.bg, heatColor(t), 0.62); ctx.fill();
      if (el?.wet) { ctx.save(); ctx.clip(); const ice = clamp(1 - el.H / MELT, 0, 1), st = clamp((el.H - MELT - 100 * WATER) / BOIL, 0, 1); if (ice > 0) { ctx.fillStyle = 'rgba(235,245,255,0.85)'; const n = 9, s = Math.sqrt((ice * w * h) / n) * 0.92; for (let i = 0; i < n; i++) { const x = -w / 2 + ((i % 3) + 0.5) * (w / 3), y = -h / 2 + (((i / 3) | 0) + 0.5) * (h / 3); ctx.save(); ctx.translate(x, y); ctx.rotate(i * 0.7 * (1 - ice)); ctx.fillRect(-s / 2, -s / 2, s, s); ctx.restore(); } } if (st > 0) { ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); for (let i = 0; i < 26; i++) { const y = h / 2 - ((((i * 0.37) % 1) + performance.now() / 2600) % 1) * h, x = -w / 2 + ((i * 0.618) % 1) * w, r = 0.06 + 0.1 * ((i * 0.31) % 1); ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); } ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(-w / 2, -h / 2, w, h * st); } ctx.restore(); }
      g.roundRect(-w / 2, -h / 2, w, h, 0.25, g.fg); ctx.restore();
    },
    live: (el) => deg(el.node.T), instrument: true, core: (c) => boxAround(blockCorners(c)), turns: true,
  });
  part({
    type: 'bath', cat: CATS[2], name: 'Surroundings', prefix: 'U', desc: 'Keeps its temperature whatever flows in or out: outdoors, a lake, the ground, boiling water', sized: true, instrument: true, core: (c) => boxAround(blockCorners(c)), box: (c) => boxAround(blockCorners(c)), hit: (c, P, x, y, t) => Math.abs(x - c.x) <= c.props.w / M / 2 + t && Math.abs(y - c.y) <= c.props.h / M / 2 + t, label: (c) => c.name,
    props: [TEMP('T', 'Temperature', 5), { key: 'swing', label: 'Goes up and down by', unit: 'K', def: 0, min: 0, max: 5000 }, { key: 'per', label: 'Once in', unit: 'h', def: 24, min: 1e-6, max: 1e6, when: (p) => p.swing > 0 }, { key: 'w', label: 'Width', unit: 'm', def: 0.4, min: 0.05, max: 20 }, { key: 'h', label: 'Height', unit: 'm', def: 0.4, min: 0.05, max: 20 }], measures: [{ key: 'T', label: 'Temperature', unit: '°C', get: (e) => C(e.node.T) }],
    draw(g, c, P, el) { const w = c.props.w / M, h = c.props.h / M, ctx = g.ctx, col = heatColor(el ? C(el.node.T) : c.props.T); ctx.save(); ctx.translate(c.x, c.y); ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h); ctx.fillStyle = mix(g.bg, col, 0.45); ctx.fill(); ctx.clip(); ctx.beginPath(); for (let i = -h; i < w + h; i += 0.5) { ctx.moveTo(-w / 2 + i, -h / 2); ctx.lineTo(-w / 2 + i - h, h / 2); } ctx.strokeStyle = col; ctx.lineWidth = g.lw * 0.7; ctx.globalAlpha = 0.6; ctx.stroke(); ctx.restore(); ctx.beginPath(); ctx.rect(c.x - w / 2, c.y - h / 2, w, h); ctx.strokeStyle = g.fg; ctx.lineWidth = g.lw; ctx.stroke(); }, live: (el) => deg(el.node.T),
  });
  part({
    type: 'heater', cat: CATS[2], small: true, name: 'Heater', prefix: 'H', desc: 'Put it on a body: heats it, also by a thermostat or like the Sun', box: (c, P) => boxAround(P, 0.75), hit: (c, P, x, y, t) => dist2(P[0], [x, y]) <= 0.65 + t * 0.5, label: (c) => fmtQ(c.props.P, 'W'), props: [ON, { key: 'P', label: 'Power', unit: 'W', def: 1000, min: 0, max: 1e12 }, BY(['on', 'heat', 'cool', 'sun']), ...SET],
    measures: [{ key: 'P', label: 'Power', unit: 'W', get: (e) => e.now || 0 }, { key: 'E', label: 'Energy so far', unit: 'kWh', get: (e) => (e.E || 0) / 3.6e6 }],
    draw(g, c, P, el) { const [x, y] = P[0], on = !el || Math.abs(el.now) > 0, cold = el && el.now < 0; if (c.props.by === 'sun') { const k = el ? clamp(el.now / (c.props.P || 1), 0, 1) : 1; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.line(x + Math.cos(a) * 0.45, y + Math.sin(a) * 0.45, x + Math.cos(a) * (0.5 + 0.2 * k), y + Math.sin(a) * (0.5 + 0.2 * k), '#e6a800', 1.2); } g.circle(x, y, 0.36, g.sel ? g.fg : '#a87900', mix(g.bg, '#ffcc00', 0.25 + 0.75 * k)); return; } g.roundRect(x - 0.62, y - 0.42, 1.24, 0.84, 0.18, g.fg, g.bg); const pts = []; for (let i = 0; i <= 8; i++) pts.push([x - 0.45 + i * 0.1125, y + (i % 2 ? -0.2 : 0.2)]); g.poly(pts, on ? (cold ? '#0a84ff' : '#ff3b30') : g.muted); },
  });
  const KINDSOF = { touch: 'Contact', flow: 'Air or water flowing past', glow: 'Radiation' };
  part({
    type: 'hlink', cat: CATS[2], name: 'Heat path', prefix: 'L', desc: 'Heat goes from its warmer end to its colder one: by contact, with air or water flowing past, or as radiation. A free end is in the air around', ...LINE, label: (c) => (c.props.kind === 'touch' ? fmtQ(c.props.G, 'W/K') : c.props.kind === 'flow' ? `${fmtQ(c.props.h, 'W/(m²·K)')}` : `ε ${+(c.props.eps / 100).toPrecision(3)}`),
    props: [ON, { key: 'kind', label: 'How', type: 'select', options: Object.keys(KINDSOF), names: KINDSOF, def: 'touch' }, { key: 'G', label: 'Heat for each degree', unit: 'W/K', def: 5, min: 0, max: 1e9, when: (p) => p.kind === 'touch' }, { key: 'h', label: 'Heat transfer', unit: 'W/(m²·K)', def: 8, min: 0, max: 1e6, when: (p) => p.kind === 'flow', tip: 'Still air 5 to 10, wind 25, water 500, boiling water 5000' }, { key: 'eps', label: 'Emissivity', unit: '%', def: 90, min: 0, max: 100, when: (p) => p.kind === 'glow', tip: 'Black: 100. Shiny metal: 5' }, { key: 'A', label: 'Area', unit: 'm²', def: 1, min: 1e-9, max: 1e9, when: (p) => p.kind !== 'touch' }],
    measures: [{ key: 'Q', label: 'Heat flow', unit: 'W', get: (e) => e.link?.Q || 0 }, { key: 'd', label: 'Temperature difference', unit: 'K', get: (e) => (e.link ? e.link.a.T - e.link.b.T : 0) }],
    draw(g, c, P) { const k = c.props.kind, off = !c.props.on; lineFrame(g, P, (L, ctx) => { const col = off ? g.muted : g.sel ? g.fg : k === 'glow' ? '#af52de' : k === 'flow' ? '#30b0c7' : '#ff9500'; if (k === 'touch') { ctx.globalAlpha = 0.35; ctx.strokeStyle = col; ctx.lineWidth = 0.42; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L, 0); ctx.stroke(); ctx.globalAlpha = 1; } else { for (const s of k === 'flow' ? [-0.18, 0.18] : [0]) { ctx.beginPath(); for (let i = 0; i <= 60; i++) { const x = (i / 60) * L, y = s + Math.sin((i / 60) * L * (k === 'flow' ? 3 : 7)) * (k === 'flow' ? 0.1 : 0.2); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.strokeStyle = col; ctx.lineWidth = g.lw; ctx.stroke(); } } if (off) { g.line(L / 2 - 0.3, -0.35, L / 2 + 0.3, 0.35, g.fg, 1.6); } g.circle(0, 0, 0.13, col, g.bg); g.circle(L, 0, 0.13, col, g.bg); }); },
  });
  part({
    type: 'hwall', cat: CATS[2], name: 'Layer of a wall', prefix: 'W', desc: 'Heat goes through it, and it stores some: put layers end to end. Its curve is the temperature inside', pts: [[2, 0]], wide: WALLH + 0.35, box: (c, P) => boxAround(P, WALLH), hit: (c, P, x, y, t) => { const L = dist2(...P) || 1, ux = (P[1][0] - P[0][0]) / L, uy = (P[1][1] - P[0][1]) / L, a = (x - P[0][0]) * ux + (y - P[0][1]) * uy, b = (y - P[0][1]) * ux - (x - P[0][0]) * uy; return a >= -t && a <= L + t && Math.abs(b) <= WALLH + t; }, words: true, label: (c) => (c.props.what === 'own' ? c.name : `${STUFF[c.props.what][0]}`),
    props: [{ key: 'what', label: 'Material', type: 'select', options: Object.keys(STUFF), names: stuffNames(STUFF), def: 'brick' }, { key: 'd', label: 'Thickness', unit: 'cm', def: 25, min: 1e-4, max: 1e4 }, { key: 'A', label: 'Area', unit: 'm²', def: 10, min: 1e-6, max: 1e7 }, { key: 'lam', label: 'Heat conductivity', unit: 'W/(m·K)', def: 1, min: 1e-4, max: 1e5, when: (p) => p.what === 'own' }, { key: 'rho', label: 'Density', unit: 'kg/m³', def: 1000, min: 0.01, max: 3e4, when: (p) => p.what === 'own' }, { key: 'c', label: 'Heat capacity', unit: 'J/(kg·K)', def: 1000, min: 1, max: 1e5, when: (p) => p.what === 'own' }, TEMP('T', 'Temperature', 20, { more: true })], moreTitle: 'At the start',
    measures: [{ key: 'Q', label: 'Heat flow into it', unit: 'W', get: (e) => e.link?.Q || 0 }, { key: 'Q2', label: 'Heat flow out of it', unit: 'W', get: (e) => e.link2?.Q || 0 }, { key: 'T1', label: 'Temperature at its first face', unit: '°C', get: (e) => C(e.link ? e.cells[0].T + e.link.Q / (2 * e.G * CELLS) : e.cells[0].T) }, { key: 'T2', label: 'Temperature at its second face', unit: '°C', get: (e) => C(e.link2 ? e.cells[CELLS - 1].T - e.link2.Q / (2 * e.G * CELLS) : e.cells[CELLS - 1].T) }, { key: 'U', label: 'Lets through', unit: 'W/(m²·K)', get: (e) => e.G / e.p.A }],
    draw(g, c, P, el) { lineFrame(g, P, (L, ctx) => {
      const T = el ? [TYPES.hwall.measures[2].get(el), ...el.cells.map((q) => C(q.T)), TYPES.hwall.measures[3].get(el)] : Array(10).fill(c.props.T), at_ = (i) => (i === 0 ? 0 : i === CELLS + 1 ? L : ((i - 0.5) / CELLS) * L);
      const q = ctx.createLinearGradient(0, 0, L || 1, 0); T.forEach((t, i) => q.addColorStop(clamp(at_(i) / (L || 1), 0, 1), mix(g.bg, heatColor(t), 0.6))); ctx.beginPath(); ctx.rect(0, -WALLH, L, 2 * WALLH); ctx.fillStyle = q; ctx.fill(); ctx.save(); ctx.clip(); ctx.strokeStyle = g.muted; ctx.globalAlpha = 0.5; ctx.lineWidth = g.lw * 0.6; ctx.beginPath(); const k = c.props.what;
      if (k === 'brick' || k === 'aerated') for (let i = 0, y = -WALLH; y < WALLH; y += 0.6, i++) { ctx.moveTo(0, y); ctx.lineTo(L, y); for (let x = i % 2 ? 0.6 : 0; x < L; x += 1.2) { ctx.moveTo(x, y); ctx.lineTo(x, y + 0.6); } } else if (k === 'eps' || k === 'concrete') for (let i = 0; i < L * 9; i++) { const x = ((i * 0.618) % 1) * L, y = (((i * 0.755) % 1) - 0.5) * 2 * WALLH; ctx.moveTo(x + 0.08, y); ctx.arc(x, y, 0.08, 0, 7); } else if (k === 'wool') for (let y = -WALLH; y < WALLH; y += 0.45) { ctx.moveTo(0, y); for (let x = 0; x <= L; x += 0.1) ctx.lineTo(x, y + Math.sin(x * 9) * 0.16); } else if (k !== 'airgap' && k !== 'glass') for (let x = -2 * WALLH; x < L; x += 0.45) { ctx.moveTo(x, WALLH); ctx.lineTo(x + 2 * WALLH, -WALLH); } ctx.stroke(); ctx.restore(); g.shape((z) => z.rect(0, -WALLH, L, 2 * WALLH), g.fg);
      if (el) { const [lo, hi] = el.world.span(); chartLine(g, T.map((t, i) => [at_(i), WALLH - 0.25 - ((t - lo) / (hi - lo || 1)) * (2 * WALLH - 0.5)]), '#111114', 2.1); chartLine(g, T.map((t, i) => [at_(i), WALLH - 0.25 - ((t - lo) / (hi - lo || 1)) * (2 * WALLH - 0.5)]), '#ff3b30', 1.2); }
    }); },
  });
  /** The coldest and the hottest of all walls: what their curves are drawn between. */
  ThermoWorld.prototype.span = function () { let lo = Infinity, hi = -Infinity; for (const e of this.of('hwall')) for (const k of [2, 3]) { const t = TYPES.hwall.measures[k].get(e); lo = Math.min(lo, t); hi = Math.max(hi, t); } for (const e of this.of('hwall')) for (const q of e.cells) { lo = Math.min(lo, C(q.T)); hi = Math.max(hi, C(q.T)); } return hi - lo < 1 ? [lo - 0.5, hi + 0.5] : [lo, hi]; };

  part({
    type: 'tmeter', cat: CATS[3], small: true, name: 'Thermometer', prefix: 'T', desc: 'Put it on a body, a gas or into a wall: shows its temperature', box: (c, P) => [c.x - 0.3, c.y - 2.1, c.x + 0.3, c.y + 0.35], core: (c) => [c.x - 0.3, c.y - 2.1, c.x + 0.3, c.y + 0.35], instrument: true, hit: (c, P, x, y, t) => Math.abs(x - c.x) <= 0.3 + t * 0.6 && y >= c.y - 2.1 - t * 0.5 && y <= c.y + 0.35 + t * 0.5, label: () => '', props: [{ key: 'color', label: 'Color', type: 'color', def: 'Red' }],
    measures: [{ key: 'T', label: 'Temperature', unit: '°C', get: (e, w) => C(readT(e, w)) }],
    draw(g, c, P, el) { const { x, y } = c, t = el ? C(readT(el, el.world)) : 20, col = TINTS[c.props.color]; g.roundRect(x - 0.17, y - 2, 0.34, 2, 0.17, g.fg, g.bg); g.circle(x, y, 0.3, g.fg, col); const k = clamp((t + 20) / 140, 0.05, 1) * 1.55; g.ctx.fillStyle = col; g.ctx.fillRect(x - 0.075, y - 0.2 - k, 0.15, k); g.text(`${+t.toFixed(1)} °C`, x + 0.4, y - 1.85, { size: 0.62, align: 'left', color: g.sel ? g.fg : undefined }); },
  });
  function readT(e, w) { const q = e.of; if (!q) return w.air.T; if (q.node) return q.node.T; const L = q.cells, f = e.at * CELLS - 0.5, i = clamp(Math.floor(f), 0, CELLS - 2); const m = TYPES.hwall.measures; if (f < 0) { const a = m[2].get(q) + K0; return a + (L[0].T - a) * (f + 0.5) * 2; } if (f > CELLS - 1) { const b = m[3].get(q) + K0; return L[CELLS - 1].T + (b - L[CELLS - 1].T) * (f - CELLS + 1) * 2; } return L[i].T + (L[i + 1].T - L[i].T) * (f - i); }

  /* ================= the kind ================= */
  labKind('thermo', {
    label: 'Thermodynamics', say: 'Gases, engines, molecules, heat through walls', code: 'h', cats: () => CATS, World: ThermoWorld, free: true, not: 'Those are parts for heat and gases: they need a thermodynamics scene',
    rate: [0.01, 1e6], rate0: 1, rateText: (r) => (r < 60 ? fmtQ(r, '×', 2) : `${longTime(r, 2)}/s`), time: longClock, div: longTime, divs: [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 30, 60, 100, 120, 200, 300, 600, 1800, 3600, 2 * 3600, 6 * 3600, 12 * 3600, DAY, 2 * DAY, 5 * DAY, 30 * DAY],
    keys: { g: 'gas', c: 'gas', b: 'tank', p: 'pipe', x: 'molbox', e: 'engine', w: 'hwall', k: 'hlink', a: 'tmass', n: 'heater', u: 'bath', q: 'hpump', d: 'tmeter' },
    settings: (s) => { const num = (k, d, lo, hi) => (Number.isFinite(s[k]) ? clamp(s[k], lo, hi) : d); return { T: num('T', 20, -273, 1e4), p: num('p', 101.325, 0, 1e5), flows: s.flows !== false }; },
    snap(app, x, y, skip, r, mark) { let best = null, d = Math.min(0.7, r); for (const c of app.scene.components) { if (skip?.has(c) || !['hlink', 'hwall', 'hpump', 'hengine'].includes(c.type)) continue; for (const P of pointsOf(c)) { const q = dist2(P, [x, y]); if (q < d) { d = q; best = P; } } } if (best) { mark(best); return best.slice(); } return [Math.round(x * 2) / 2, Math.round(y * 2) / 2]; },
    tip: 'Values can be changed while it runs: open a valve, take a weight off, switch a contact. What is set at the start begins anew.',
    inspect(app, host, cs, set) { const s = app.section(host, 'Around everything'); app.row(s, 'Air temperature', app.numberInput(cs.T, '°C', (v) => set('T', v), { min: -273, max: 1e4 })); app.row(s, 'Air pressure', app.numberInput(cs.p, 'kPa', (v) => set('p', v), { min: 0, max: 1e5 })).title = '0: in empty space'; app.row(s, 'Show the heat flowing', app.toggle(cs.flows, (v) => set('flows', v))); },
    stickers: (item) => [{ key: 'bThermo', items: [item('housewall', 'Insulated wall', () => MADE.housewall()), item('twotanks', 'Two tanks and a valve', () => MADE.twotanks()), item('fridge', 'Refrigerator', () => MADE.fridge())] }],
  });
  Object.assign(KINDS.thermo, { cycleOf, Molecules, heatColor });
}
