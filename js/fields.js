'use strict';
// Fields: charges, electrodes, insulators, wires, coils, magnets and iron with their electric and magnetic fields (js/fieldsolve.js), particles that fly
// through them, and waves with antennas, mirrors, lenses and slits. What the parts are, the world, and how the fields are drawn.
// A grid step is 10 mm. In the world: metres, y upwards, a current is positive when it comes out of the board.
{
  const U = 0.01, RAD = Math.PI / 180, QE = 1.602176634e-19, MP = 1.67262192e-27, ME = 9.1093837e-31, KC = 8.9875517923e9;
  const CELL = { live: 50, fine: 150 };

  /* ================= what a part covers ================= */
  /** A rotated rectangle, circle, ring or outline, in metres: { in(x, y), box, edge: points around it }. */
  function areaOf(c, d = TYPES[c.type]) {
    const p = c.props, X = c.x * U, Y = -c.y * U;
    if (d.drawn) { const P = cleanOutline(pointsOf(c)).map(([x, y]) => [x * U, -y * U]); return { in: (x, y) => inPoly(P, x, y), box: boxAround(P), edge: along(P), must: [[], []] }; }
    if (p.form === 'round' || p.form === 'ring') { const r = p.r / 1000, i = p.form === 'ring' ? Math.max(0, r - p.t / 1000) : 0; return { in: (x, y) => { const q = (x - X) ** 2 + (y - Y) ** 2; return q <= r * r * 1.0000001 && q >= i * i * 0.9999999; }, box: [X - r, Y - r, X + r, Y + r], edge: ringOf(X, Y, r), curved: true, must: [[X - r, X + r], [Y - r, Y + r]] }; }
    const w = p.w / 2000, h = p.h / 2000, a = -(c.rot || 0) * RAD, k = Math.cos(a), s = Math.sin(a), P = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => [X + k * x - s * y, Y + s * x + k * y]), sq = Math.abs((c.rot || 0) % 90) < 1e-6, b = boxAround(P), e = 1e-7;
    return { in: (x, y) => { const dx = x - X, dy = y - Y; return Math.abs(k * dx + s * dy) <= w + e && Math.abs(-s * dx + k * dy) <= h + e; }, box: b, edge: along(P), must: sq ? [[b[0], b[2]], [b[1], b[3]]] : [[], []] };
  }
  /** Points along an outline, close together, each with its outward normal and its length: [x, y, nx, ny, ds]. */
  const along = (P) => { let L = 0; const n = P.length, s = polyArea(P).a > 0 ? 1 : -1; for (let i = 0; i < n; i++) L += dist2(P[i], P[(i + 1) % n]); const out = [], ds = L / 240; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = dist2(a, b), m = Math.max(1, Math.round(l / ds)); if (l < 1e-9) continue; const nx = (s * (b[1] - a[1])) / l, ny = (-s * (b[0] - a[0])) / l; for (let j = 0; j < m; j++) { const t = (j + 0.5) / m; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, nx, ny, l / m]); } } return out; };
  const ringOf = (x, y, r) => Array.from({ length: 180 }, (_, i) => { const a = (i / 180) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); return [x + r * c, y + r * s, c, s, (2 * Math.PI * r) / 180]; });

  const SOLID = new Set(['electrode', 'insulator', 'magnet', 'iron', 'fshape', 'dish']);
  /** What a solid part is: 'electrode', 'insulator', 'magnet' or 'iron'. */
  const matOf = (c) => (c.type === 'fshape' ? c.props.mat : c.type === 'dish' ? 'electrode' : c.type);

  /* ================= the world ================= */
  class FieldWorld extends LabWorld {
    constructor(scene) {
      super(scene); const S = this.settings, L = [...this.els.values()]; this.deep = S.deep / 1000;
      this.waves = L.some((e) => e.c.type === 'wsource' || e.c.type === 'wline'); this.solids = L.filter((e) => SOLID.has(e.c.type));
      const only = L.every((e) => ['charge', 'particle', 'fprobe', 'fcut', 'floop', 'zone'].includes(e.c.type)); this.cut = this.waves ? 'flat' : S.cut === 'auto' ? (only ? 'point' : 'flat') : S.cut;
      if (this.cut === 'point' && !only) { this.cut = 'flat'; this.errors.push({ msg: 'Points in space works for charges alone: the rest is taken as going straight into the board', places: [] }); }
      this.round = this.cut === 'round'; this.level = 0; this.done = -1; this.cache = new Map();
      for (const e of this.solids) { e.area = e.c.type === 'dish' ? dishArea(e.c) : areaOf(e.c); e.mat = matOf(e.c); }
      this.has = { E: L.some((e) => e.c.type === 'charge' || e.mat === 'electrode'), B: L.some((e) => ['wire', 'coil'].includes(e.c.type) || e.mat === 'magnet') };
      this.show = this.waves ? 'W' : S.show === 'E' || S.show === 'B' ? S.show : this.has.E || !this.has.B ? 'E' : 'B';
      this.ac = L.find((e) => e.mat === 'electrode' && e.p.ac && e.p.f > 0)?.p.f * 1e6 || 0;
      for (const e of this.of('particle')) this.launch(e);
      if (this.round && L.some((e) => e.c.x < -1e-6 && !['fprobe', 'fcut', 'floop', 'fpattern'].includes(e.c.type))) this.errors.push({ msg: 'What is turned about the axis is only taken from the right of it (x = 0)', places: L.filter((e) => e.c.x < -1e-6).slice(0, 1).map((e) => ({ id: e.id, x: e.c.x, y: e.c.y })) });
      if (this.round) for (const e of this.of('coil')) if (Math.abs(e.c.x) > 0.01) this.wrong(`${e.c.name}: put its middle on the axis (x = 0)`, e);
      if (this.waves) this.pool();
    }
    get moving() { return this.waves || [...this.of('particle')].length > 0 || this.ac > 0; }
    /** The box that matters, in metres. */
    region(pad) {
      let b = null; const grow = (q) => { b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q.slice(); };
      for (const e of this.els.values()) { if (['zone', 'particle', 'fpattern'].includes(e.c.type)) continue; const a = e.area?.box || (e.c.type === 'coil' ? coilBox(e.c) : e.c.type === 'floop' ? [e.c.x * U - e.p.r / 1000, -e.c.y * U - e.p.r / 1000, e.c.x * U + e.p.r / 1000, -e.c.y * U + e.p.r / 1000] : boxAround(pointsOf(e.c).map(([x, y]) => [x * U, -y * U]))); grow(a); }
      b ||= [-0.05, -0.05, 0.05, 0.05]; const w = Math.max(b[2] - b[0], b[3] - b[1], 0.03) * pad; return [b[0] - w, b[1] - w, b[2] + w, b[3] + w];
    }

    /* ----- fields that stand still ----- */
    /** Lines of a grid, its cells' materials filled in. what: 'E' or 'B'. */
    grid(what) {
      const fine = this.level > 0, pad = 0.18, b = this.region(pad), full = what === 'B' && this.solids.some((e) => e.mat === 'iron' && e.p.Bs > 0), n = this.thumb ? 60 : fine ? (full ? 120 : CELL.fine) : CELL.live, h = Math.max(b[2] - b[0], b[3] - b[1]) / n, mx = [], my = [];
      for (const e of this.solids) { mx.push(...e.area.must[0]); my.push(...e.area.must[1]); } for (const e of this.of('coil')) { const q = coilRects(e.c); for (const r of q) { mx.push(r[0], r[0] + (r[2] - r[0]) / 3, r[2] - (r[2] - r[0]) / 3, r[2]); my.push(r[1], r[3]); } }
      const X = this.round ? gridLines(0, Math.max(b[2], h * 4), h, mx, 0) : gridLines(b[0], b[2], h, mx), F = new StillField(X, gridLines(b[1], b[3], h, my), this.round ? (what === 'E' ? 1 : -1) : 0); F.h = h; return F;
    }
    /** For each cell of F in a part's box: fn(cell, share of it that is inside). */
    cells(F, area, fn) { const { X, Y, nx, ny } = F, b = area.box, i0 = Math.max(0, seek(X, b[0]) - 1), i1 = Math.min(nx - 2, seek(X, b[2]) + 1), j0 = Math.max(0, seek(Y, b[1]) - 1), j1 = Math.min(ny - 2, seek(Y, b[3]) + 1); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { let s = 0; for (const a of [0.125, 0.375, 0.625, 0.875]) for (const c of [0.125, 0.375, 0.625, 0.875]) if (area.in(X[i] + a * (X[i + 1] - X[i]), Y[j] + c * (Y[j + 1] - Y[j]))) s++; if (s) fn(i + (nx - 1) * j, s / 16, i, j); } }
    nodesIn(F, area) { const { X, Y, nx, ny } = F, b = area.box, out = [], near = (x, y, e) => area.in(x + e, y) || area.in(x - e, y) || area.in(x, y + e) || area.in(x, y - e);          // (a slanted or round edge runs between the nodes: those just outside belong to it too)
      for (let j = Math.max(0, seek(Y, b[1])); j < ny && Y[j] <= b[3] + 1e-7; j++) for (let i = Math.max(0, seek(X, b[0])); i < nx && X[i] <= b[2] + 1e-7; i++) if (area.in(X[i], Y[j]) || (!area.must[0].length || area.curved) && near(X[i], Y[j], 0.3 * (X[Math.min(nx - 1, i + 1)] - X[Math.max(0, i - 1)]) / 2)) out.push(i + nx * j); if (!out.length) out.push(seek(X, (b[0] + b[2]) / 2) + nx * seek(Y, (b[1] + b[3]) / 2)); return out; }
    /** A charge in the solver's own measure: for each metre into the board, or for each radian around the axis. */
    get per() { return this.round ? 1 / (2 * Math.PI) : 1 / this.deep; }
    /** which: 'dc' (all that stands still) or 'ac' (the part that swings), or an electrode: that one at 1 V, all else at 0. */
    electric(which, only) {
      const F = this.grid('E'); F.k.fill(EPS0); let g = 0;
      for (const e of this.solids) if (e.mat === 'insulator') { this.cells(F, e.area, (q, s) => { const v = EPS0 * e.p.er; F.k[q] = s >= 1 ? v : F.k[q] * (1 - s) + v * s; }); e.ownCells = null; }
      for (const e of this.solids) if (e.mat === 'electrode') {
        const N = this.nodesIn(F, e.area), p = e.p; if (which === 'dc') e.nodes = N;
        const free = p.by === 'charge' && !only; if (free) { for (const q of N) F.group[q] = g; if (which === 'dc') F.src[N[0]] += p.Q * 1e-9 * this.per; g++; } else { const v = only ? (e === only ? 1 : 0) : which === 'ac' ? (p.ac ? p.Va * Math.cos(p.ph * RAD) : 0) : p.V; for (const q of N) F.fixed.set(q, v); }
      }
      if (which === 'dc' && !only) for (const e of this.of('charge')) e.at = F.put(e.c.x * U, -e.c.y * U, e.p.q * 1e-9 * this.per);
      F.solve(this.level ? 1e-7 : 1e-4); return F;
    }
    magnetic(only) {
      const F = this.grid('B'), nu = 1 / MU0; F.k.fill(nu); const iron = [];
      const put = (e, I) => { if (e.c.type === 'wire') { const W = F.put(e.c.x * U, -e.c.y * U, I * e.p.I); if (!only) e.at = W; return; } const R = coilRects(e.c); e.parts = []; R.forEach(([x0, y0, x1, y1], k) => { if (this.round && k === 0) return; const s = k === 0 ? 1 : -1, W = new Map(), na = clamp(Math.ceil((2 * (x1 - x0)) / F.h), 6, 60), nb = clamp(Math.ceil((2 * (y1 - y0)) / F.h), 6, 400), m = na * nb; for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) for (const [q, w] of F.put(x0 + ((a + 0.5) / na) * (x1 - x0), y0 + ((b + 0.5) / nb) * (y1 - y0), (s * I * e.p.N * e.p.I) / m)) W.set(q, (W.get(q) || 0) + w / m); e.parts.push([s, [...W]]); }); };
      for (const e of this.of('wire', 'coil')) if (!only || only === e) put(e, 1);
      for (const e of this.solids) {
        if (e.mat === 'iron') this.cells(F, e.area, (q, s) => { iron.push([q, s, e]); F.k[q] = nu * (1 - s) + (nu / e.p.mu) * s; });
        else if (e.mat === 'magnet' && !only) { const a = (e.p.way - (e.c.rot || 0)) * RAD, bx = e.p.Br * Math.cos(a), by = e.p.Br * Math.sin(a), { X, Y, nx } = F; this.cells(F, e.area, (q, s, i, j) => { const w = (X[i + 1] - X[i]) / 2, h = (Y[j + 1] - Y[j]) / 2, n = i + nx * j, X_ = nu * s * bx * w, Y_ = nu * s * by * h; F.src[n] += -X_ + Y_; F.src[n + 1] += -X_ - Y_; F.src[n + nx] += X_ + Y_; F.src[n + nx + 1] += X_ - Y_; }); }
      }
      F.solve(this.level ? 1e-7 : 1e-4);
      if (iron.some(([, , e]) => e.p.Bs > 0)) for (let it = 0; it < (this.level ? 10 : 2); it++) {                   // iron fills up: less and less for each more ampere
        let far = 0; for (const [q, s, e] of iron) { if (!(e.p.Bs > 0)) continue; const i = q % (F.nx - 1), j = (q / (F.nx - 1)) | 0, [bx, by] = this.fluxAt(F, (F.X[i] + F.X[i + 1]) / 2, (F.Y[j] + F.Y[j + 1]) / 2), B = Math.hypot(bx, by) + 1e-12, x = e.p.mu - 1, k = x / e.p.Bs, m = k * B - 1 - x, h = (m + Math.sqrt(m * m + 4 * k * B)) / (2 * k), mu = B / h, want = nu * (1 - s) + (nu / mu) * s, next = F.k[q] * (want / F.k[q]) ** 0.6; far = Math.max(far, Math.abs(Math.log(next / F.k[q]))); F.k[q] = next; }
        F.last = F.u.slice(); F.solve(1e-4); if (far < 0.02) break;
      }
      return F;
    }
    /** Everything worked out as finely as asked. */
    ready(level = this.level) {
      if (this.waves || this.done >= level) return this; this.level = level; const t0 = performance.now(); this.cache.clear();
      try {
        if (this.cut === 'point') { this.E0 = this.B0 = null; } else { const L0 = this.els; void L0; this.E0 = this.has.E ? this.electric('dc') : null; this.E1 = this.ac && this.has.E ? this.electric('ac') : null; this.B0 = this.has.B ? this.magnetic() : null; }
        this.error = null;
      } catch (e) { console.error('working out the field', e); this.error = e.message; }
      this.done = level; this.version++; this.took = performance.now() - t0; return this;
    }
    fluxAt(F, x, y) {
      if (!this.round) { const s = F.slope(x, y); return [s[1], -s[0]]; }
      // (turned about the axis, the flux grows with r²: that is what lies between two lines of the grid)
      const { X, Y, nx, ny, u } = F; if (!(x >= 0 && x < X[nx - 1] && y > Y[0] && y < Y[ny - 1])) return [0, 0]; const i = seek(X, x), j = seek(Y, y), a = X[i], b = X[i + 1], h = Y[j + 1] - Y[j], t = (y - Y[j]) / h, s = (x - a) / (b - a), q = i + nx * j, c = ((b - a) * (a + b)) / 2;
      return [((1 - s) * (a > 0 ? (u[q + nx] - u[q]) / a : 0) + (s * (u[q + nx + 1] - u[q + 1])) / b) / h, -((1 - t) * (u[q + 1] - u[q]) + t * (u[q + nx + 1] - u[q + nx])) / c];
    }
    /** The electric field (V/m) at a place in metres. */
    fieldE(x, y, t = this.t) {
      let ex = 0, ey = 0;
      if (this.cut === 'point') { for (const e of this.of('charge')) { const dx = x - e.c.x * U, dy = y + e.c.y * U, r2 = dx * dx + dy * dy, r = Math.sqrt(r2), k = (KC * e.p.q * 1e-9) / Math.max(r2 * r, 1e-12); ex += k * dx; ey += k * dy; } }
      else if (this.E0) { const m = this.round && x < 0 ? -1 : 1, s = this.E0.slope(m * x, y, S1); ex = -s[0] * m; ey = -s[1]; if (this.E1) { const q = this.E1.slope(m * x, y, S1), k = Math.cos(2 * Math.PI * this.ac * t); ex -= q[0] * k * m; ey -= q[1] * k; } }
      return [ex, ey];
    }
    potential(x, y, t = this.t) { if (this.cut === 'point') { let v = 0; for (const e of this.of('charge')) v += (KC * e.p.q * 1e-9) / Math.max(Math.hypot(x - e.c.x * U, y + e.c.y * U), 1e-4); return v; } if (!this.E0) return 0; const a = this.round ? Math.abs(x) : x; return this.E0.at(a, y) + (this.E1 ? this.E1.at(a, y) * Math.cos(2 * Math.PI * this.ac * t) : 0); }
    /** The magnetic field (T) in the plane of the board. */
    fieldB(x, y) { if (!this.B0) return [0, 0]; const m = this.round && x < 0 ? -1 : 1, b = this.fluxAt(this.B0, m * x, y); return [b[0] * m, b[1]]; }
    /** The zones' fields: across the board (V/m), and out of it (T). */
    zones(x, y) { let ex = 0, ey = 0, bz = 0; for (const e of this.of('zone')) { const p = e.p; if (Math.abs(x - e.c.x * U) > p.w / 2000 || Math.abs(y + e.c.y * U) > p.h / 2000) continue; if (p.what === 'E') { ex += p.E * 1000 * Math.cos(p.way * RAD); ey += p.E * 1000 * Math.sin(p.way * RAD); } else bz += p.B / 1000; } return [ex, ey, bz]; }

    /* ----- numbers ----- */
    keep(key, make) { this.ready(); if (!this.cache.has(key)) this.cache.set(key, make()); return this.cache.get(key); }
    /** The force on a part (N), from the pull and push of the field around it (Maxwell's stresses), or on a charge or wire from the field at its place. */
    force(e) {
      return this.keep('F' + e.id, () => {
        const scale = this.round ? 2 * Math.PI : this.deep, t = e.c.type;
        if (t === 'charge') { if (this.cut === 'point') { const x = e.c.x * U, y = -e.c.y * U; let a = 0, b = 0; for (const o of this.of('charge')) if (o !== e) { const dx = x - o.c.x * U, dy = y + o.c.y * U, r = Math.max(Math.hypot(dx, dy), 1e-5), k = (KC * o.p.q * e.p.q * 1e-18) / r ** 3; a += k * dx; b += k * dy; } return [a, b]; } const f = this.E0.felt(e.at), q = -e.p.q * 1e-9; return [this.round ? 0 : q * f[0], q * f[1]]; }
        if (t === 'wire') { const f = this.B0.felt(e.at); return this.round ? [0, 0] : [e.p.I * f[0] * this.deep, e.p.I * f[1] * this.deep]; }      // (I × B, with B = curl A)
        if (t === 'coil') { const f = [0, 0]; for (const [s, W] of e.parts) { const q = this.B0.felt(W); f[0] += s * q[0]; f[1] += s * q[1]; } const k = e.p.I * e.p.N * scale; return this.round ? [0, f[1] * k] : [f[0] * k, f[1] * k]; }
        const mag = e.mat === 'magnet' || e.mat === 'iron', F = mag ? this.B0 : this.E0; if (!F) return [0, 0];
        const { X, Y, nx, ny } = F, on = new Uint8Array(F.N); this.cells(F, e.area, (q, s, i, j) => { const n = i + nx * j; on[n] = on[n + 1] = on[n + nx] = on[n + nx + 1] = 1; });
        const grow = (A, v) => { const B = A.slice(); for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const n = i + nx * j; if (!A[n] && (A[n - 1] || A[n + 1] || A[n - nx] || A[n + nx] || A[n - nx - 1] || A[n - nx + 1] || A[n + nx - 1] || A[n + nx + 1])) B[n] = v; } return B; };
        let gam;
        if (e.mat === 'electrode') { gam = new Float32Array(F.N); for (const n of e.nodes) gam[n] = 1; }            // (metal: right at its surface)
        else { const near = grow(on, 1), wide = grow(near, 2); let free = true; for (const o of this.solids) if (o !== e) this.cells(F, o.area, (q, s, i, j) => { if (wide[i + nx * j]) free = false; }); gam = Float32Array.from(free ? wide : on, (v) => (v === 1 ? 1 : v === 2 ? 0.5 : 0)); }
        let fx = 0, fy = 0;
        for (let j = 1; j < ny - 2; j++) for (let i = this.round ? 0 : 1; i < nx - 2; i++) {
          const n = i + nx * j, a = gam[n], b = gam[n + 1], c = gam[n + nx + 1], d = gam[n + nx]; if (a === b && b === c && c === d) continue;
          const w = X[i + 1] - X[i], h = Y[j + 1] - Y[j], x = X[i] + w / 2, y = Y[j] + h / 2, s = F.slope(x, y, S1); let p, q, k; if (mag) { const B = this.fluxAt(F, x, y); [p, q] = B; k = 1 / MU0; } else { p = -s[0]; q = -s[1]; k = EPS0; }
          const gx = (b + c - a - d) / 2 / w, gy = (c + d - a - b) / 2 / h, z = (p * p + q * q) / 2, V = w * h * (this.round ? x : 1) * k; fx -= ((p * p - z) * gx + p * q * gy) * V; fy -= (p * q * gx + (q * q - z) * gy) * V;
        }
        return [this.round ? 0 : fx * scale, fy * scale];
      });
    }
    /** The charge on an electrode (C). */
    chargeOn(e) { if (this.waves) return NaN; if (e.p.by === 'charge') return e.p.Q * 1e-9; return this.keep('Q' + e.id, () => { let q = 0; const own = new Set(e.nodes); for (const n of own) if (this.E0.fixed.has(n)) q += this.E0.out(n); return q / this.per; }); }
    /** Between two electrodes (F): one at 1 V, the other at 0. */
    capacitance(a, b) { return this.keep(`C${a.id},${b.id}`, () => { const F = this.electric('one', a), sum = (e) => { let q = 0; for (const n of this.nodesIn(F, e.area)) if (F.fixed.has(n)) q += F.out(n); return q / this.per; }; return (sum(a) - sum(b)) / 2; }); }
    /** What a coil links of a field, times its turns (Wb). */
    linked(e, F) { let s = 0; for (const [d, W] of e.parts) for (const [q, w] of W) s += d * w * F.u[q]; return s * e.p.N * (this.round ? 2 * Math.PI : this.deep); }
    inductance(e) { return this.keep('L' + e.id, () => { if (!e.p.I) return NaN; const F = this.magnetic(e), L = this.linked(e, F) / e.p.I; return L; }); }
    energyIn() { return this.keep('W', () => { const s = this.round ? 2 * Math.PI : this.deep; return ((this.E0?.energy() || 0) + (this.B0?.energy() || 0)) * s; }); }

    /* ----- particles ----- */
    launch(e) {
      const p = e.p, k = KINDSP[p.what], m = p.what === 'own' ? p.m * 1.66053907e-27 : k[1], q = (p.what === 'own' ? p.q : k[2]) * QE, X = e.c.x * U, Y = -e.c.y * U; e.m = m; e.q = q; e.list = [];
      const v = p.by === 'V' ? speedOf(Math.abs(q) * p.V, m) : p.v * 1000; e.v0 = v;
      for (let i = 0; i < p.n; i++) { const f = p.n > 1 ? i / (p.n - 1) - 0.5 : 0, a = (p.way + p.fan * f) * RAD, s = (p.wide / 1000) * f, w = p.way * RAD; e.list.push({ x: X - s * Math.sin(w), y: Y + s * Math.cos(w), vx: v * Math.cos(a), vy: v * Math.sin(a), at: i * p.gap * 1e-9, trail: [], live: true }); }
      e.P = [[e.c.x, e.c.y]];
    }
    fly(T) {
      const stops = this.solids.filter((e) => e.mat !== 'insulator' ? !(e.mat === 'electrode' && e.p.pass) : true), b = this.region(0.6), S = Math.max(b[2] - b[0], b[3] - b[1], 0.1), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, end = this.t + T, h0 = this.E0?.h || 1e-3, t0 = performance.now(), Z = [...this.of('zone')]; let out = T, zmin = Infinity; for (const z of Z) zmin = Math.min(zmin, z.p.w, z.p.h); if (Z.length) zmin /= 1000 * 60;
      for (const e of this.of('particle')) for (const q of e.list) {
        let t = this.t; if (t < q.at) { if (end <= q.at) continue; t = q.at; }
        const k = e.q / e.m; let n = 0;
        while (q.live && t < end - 1e-18) {
          const [zx, zy, bz] = this.zones(q.x, q.y), [ex0, ey0] = this.has.E ? this.fieldE(q.x, q.y, t) : O2, ex = ex0 + zx, ey = ey0 + zy, v = Math.hypot(q.vx, q.vy), a = Math.abs(k) * Math.hypot(ex, ey);
          let h = Math.min(end - t, (0.35 * Math.min(h0, zmin)) / (v + 1)); if (a) h = Math.min(h, Math.sqrt((0.5 * Math.min(h0, zmin)) / a)); if (bz) h = Math.min(h, 0.06 / Math.abs(k * bz)); if (this.ac) h = Math.min(h, 1 / this.ac / 50); h = Math.max(h, 1e-17);
          // Boris: half the push, the turn, the other half; as Einstein has it
          let g = 1 / Math.sqrt(1 - Math.min(0.999999999, (v / LIGHT) ** 2)), ux = q.vx * g + (k * ex * h) / 2, uy = q.vy * g + (k * ey * h) / 2; g = Math.sqrt(1 + (ux * ux + uy * uy) / LIGHT ** 2); const s = (k * bz * h) / 2 / g, c = (2 * s) / (1 + s * s), px = ux + uy * s, py = uy - ux * s; ux += py * c; uy -= px * c; ux += (k * ex * h) / 2; uy += (k * ey * h) / 2; g = Math.sqrt(1 + (ux * ux + uy * uy) / LIGHT ** 2); q.vx = ux / g; q.vy = uy / g;
          q.x += q.vx * h; q.y += q.vy * h; t += h;
          const L = q.trail, l = L.length, X = q.x / U, Y = -q.y / U; if (!l || Math.hypot(X - L[l - 2], Y - L[l - 1]) > 0.07) { L.push(X, Y); if (l > 20000) L.splice(0, 4000); }
          if (stops.some((o) => o.area.in(q.x, q.y))) q.live = false; if (Math.hypot(q.x - cx, q.y - cy) > 6 * S + 2) q.live = false;
          if ((++n & 63) === 0 && performance.now() - t0 > (this.budget || 12)) { out = Math.min(out, t - this.t); break; }
        }
        q.t = t;
      }
      // (all to the same moment: when there was no time for all of it, the next one is shorter)
      if (out < T) this.slow = out / T;
      for (const e of this.of('particle')) { if (e.p.again && e.list.every((q) => !q.live || Math.hypot(q.x - cx, q.y - cy) > 2 * S) && end > e.list[e.list.length - 1].at) { const old = e.list; this.launch(e); e.list.forEach((q, i) => { q.at += end; if (e.p.keep) q.trail = old[i].trail.concat([NaN, NaN]).slice(-9000); }); } }
      return T;
    }

    /* ----- waves ----- */
    pool() {
      const S = this.settings, src = [...this.of('wsource', 'wline')], f = Math.max(...src.map((e) => e.p.f)) * 1e9; let er = 1; for (const e of this.solids) if (e.mat === 'insulator') er = Math.max(er, e.p.er); this.fmax = f;
      const b = this.region(0), lam = LIGHT / f, m = Math.max(0.05, 1.2 * lam); for (const e of this.of('fpattern')) { const r = e.p.r / 1000, x = e.c.x * U, y = -e.c.y * U; b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], y - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], y + r); } for (const e of this.of('fprobe', 'fcut')) for (const [x, y] of e.P) { b[0] = Math.min(b[0], x * U); b[2] = Math.max(b[2], x * U); b[1] = Math.min(b[1], -y * U); b[3] = Math.max(b[3], -y * U); }
      let w = b[2] - b[0] + 2 * m, h = b[3] - b[1] + 2 * m; const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2; w = Math.max(w, 0.24); h = Math.max(h, 0.16);
      let d = lam / Math.sqrt(er) / 14; const most = this.thumb ? 26000 : 90000; if ((w / d + 24) * (h / d + 24) > most) d = Math.sqrt((w * h) / most) * 1.12; if (d > lam / Math.sqrt(er) / 7.5 && !this.thumb) this.errors.push({ msg: 'The waves are too short for a scene this large: they are followed only roughly', places: [] });
      const nx = Math.ceil(w / d) + 24, ny = Math.ceil(h / d) + 24, W = (this.W = new WaveField(cx - (nx / 2) * d, cy - (ny / 2) * d, nx, ny, d));
      for (const e of this.solids) { const B = e.area.box; for (let j = Math.max(0, Math.floor((B[1] - W.y0) / d) - 1); j <= Math.min(ny - 1, Math.ceil((B[3] - W.y0) / d) + 1); j++) for (let i = Math.max(0, Math.floor((B[0] - W.x0) / d) - 1); i <= Math.min(nx - 1, Math.ceil((B[2] - W.x0) / d) + 1); i++) { const x = W.x0 + i * d, y = W.y0 + j * d, q = i + nx * j; if (e.mat === 'electrode') { if (e.area.in(x, y) || (Math.min(B[2] - B[0], B[3] - B[1]) < 1.5 * d && e.area.in(clamp(x, B[0], B[2]), clamp(y, B[1], B[3])) && Math.hypot(x - clamp(x, B[0], B[2]), y - clamp(y, B[1], B[3])) < 0.71 * d)) W.metal[q] = 1; } else if (e.mat === 'insulator') { let s = 0; for (const a of [-0.25, 0.25]) for (const c of [-0.25, 0.25]) if (e.area.in(x + a * d, y + c * d)) s++; if (s) { W.eps[q] = W.eps[q] * (1 - s / 4) + (e.p.er * s) / 4; W.sig[q] = Math.max(W.sig[q], (e.p.loss * s) / 4); } } } }
      W.ready();
      this.beams = src.map((e) => {
        const p = e.p, w0 = 2 * Math.PI * p.f * 1e9, ph = p.ph * RAD, amp = 0.35 * p.A, T = 1 / (p.f * 1e9), X = e.c.x * U, Y = -e.c.y * U, wave = p.kind === 'pulse' ? (t) => { const u = (t - 1.6 * T) / (0.55 * T); return Math.exp(-u * u) * Math.sin(w0 * (t - 1.6 * T) + ph + Math.PI / 2) * 1.6; } : (t) => Math.sin(w0 * t + ph) * Math.min(1, t / (2.5 * T));
        if (e.c.type === 'wsource') { const v = (p.mv / 100) * LIGHT, a = p.mvw * RAD; return v ? (t) => W.soft(X + v * Math.cos(a) * t, Y + v * Math.sin(a) * t, amp * wave(t) * (d / lam) * 14) : (t) => W.add(X, Y, amp * wave(t) * (d / lam) * 14); }
        const n = Math.max(2, Math.round((p.L / 1000) / d)), a = -(e.c.rot || 0) * RAD, tilt = Math.sin(p.tilt * RAD) / LIGHT; return (t) => { for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n - 0.5) * (p.L / 1000), edge = Math.min(1, (0.5 - Math.abs(s) / (p.L / 1000)) * 5); W.add(X - Math.sin(a) * s, Y + Math.cos(a) * s, amp * edge * wave(Math.max(0, t - tilt * s)) * (d / lam) * 7); } };
      });
      this.keepRate = 1 - Math.exp(-W.dt * f / 4);
    }
    wave(T) { const W = this.W, t0 = performance.now(), end = this.t + T; let n = 0; while (W.t < end - W.dt * 0.5) { W.step((t) => { for (const b of this.beams) b(t); }, this.keepRate); if ((++n & 3) === 0 && performance.now() - t0 > (this.budget || 12)) break; } this.version++; return Math.max(0, Math.min(T, W.t < end - W.dt * 0.5 ? W.t - this.t : T)); }
    advance(T) {
      let got = T; if (this.waves) got = this.wave(T); else if (!this.error) { this.ready(); const n = Math.max(1, Math.min(8, this.ac ? Math.ceil(T * this.ac * 12) : 1)); for (let i = 0; i < n; i++) { this.fly(T / n); this.t += T / n; } this.t -= T; }
      this.t += got; for (const e of this.of('fsource')) void e; return got;
    }
    copyState(o) {
      this.t = o.t; if (this.waves && o.waves) { const a = this.W, b = o.W; if (a.nx === b.nx && a.ny === b.ny && Math.abs(a.x0 - b.x0) < 1e-9 && Math.abs(a.y0 - b.y0) < 1e-9 && a.d === b.d) { for (const k of ['Ex', 'Ey', 'E', 'Hx', 'Hy', 'mean']) a[k] = b[k]; a.t = b.t; for (let q = 0; q < a.metal.length; q++) if (a.metal[q]) a.Ex[q] = a.Ey[q] = a.E[q] = 0; } else { this.t = 0; } } else if (this.waves) this.t = 0;
      for (const e of this.of('particle')) { const w = o.els.get(e.id); if (w && JSON.stringify([w.p, w.c.x, w.c.y]) === JSON.stringify([e.p, e.c.x, e.c.y])) e.list = w.list; else if (o.t > 0) for (const q of e.list) q.at += this.t; }
      if (!this.waves && !o.waves && o.sameField && this.sameField === o.sameField) { this.E0 = o.E0; this.E1 = o.E1; this.B0 = o.B0; this.done = o.done; this.level = o.level; this.version = o.version; if (o.cache) for (const [k, v] of o.cache) if (!k.startsWith('O') && !k.startsWith('lines')) this.cache.set(k, v); for (const e of this.els.values()) { const w = o.els.get(e.id); if (w) for (const k of ['nodes', 'at', 'parts']) if (w[k]) e[k] = w[k]; } }
    }
    /** What the field that stands still depends on: when it is the same, it needn't be worked out again. */
    get sameField() { return (this.fieldKey ||= JSON.stringify([this.cut, this.deep, ...[...this.els.values()].filter((e) => !['particle', 'fprobe', 'fcut', 'floop', 'fpattern', 'zone'].includes(e.c.type)).map((e) => [e.id, e.c.x, e.c.y, e.c.q, e.c.rot, { ...e.p, color: 0 }])])); }
    preview() { this.thumb = true; if (this.waves) { this.errors = []; this.pool(); const T = 7 / this.fmax, t0 = performance.now(); while (this.t < T && performance.now() - t0 < 500) { this.budget = 100; this.t += this.wave(T / 8); } } else { this.ready(0); const P = [...this.of('particle')]; if (P.length) { const S = this.settings.rate; const t0 = performance.now(); for (let i = 0; i < 40 && performance.now() - t0 < 250; i++) this.advance(S / 8); } } }
    bounds() { if (!this.waves) return null; const W = this.W, L = W.edge * W.d; return [(W.x0 + L) / U, -(W.y0 + W.ny * W.d - L) / U, (W.x0 + W.nx * W.d - L) / U, -(W.y0 + L) / U]; }

    /* ================= drawing ================= */
    under(g, look) {
      const S = this.settings, ctx = g.ctx, dark = isDarkColor(g.bg); this.ink = dark ? 'rgba(255,255,255,' : 'rgba(0,0,0,';
      if (look.live && look.editor) { const ed = look.editor, busy = ed.drag && ed.drag.moved; if (!this.waves) { if (this.done < 0) this.ready(0); if (this.done < 1) { if (!busy && performance.now() - window.app.stillSince > 160) this.ready(1); else ed.dirty = true; } } } else if (!this.waves) this.ready(Math.max(this.done, look.thumb ? 0 : 1));
      if (this.waves) { this.drawWaves(g, look, dark); return; }
      const v = look.view.map((q, i) => (i % 2 ? -q : q) * U), box = [v[0], v[3], v[2], v[1]];                // [x0, y0, x1, y1], y upwards
      if (S.map !== 'none') this.paint(g, look, box, dark);
      ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
      const px = look.px; if (S.equi && this.show === 'E') this.levels(g, box, px, this.E0 && !this.E1 ? this.E0 : null);
      if (S.lines) { if (this.show === 'B') this.fluxLines(g, box, px); else this.forceLines(g, box, px); }
      if (S.arrows) this.arrowsOn(g, box, px);
      ctx.restore();
      if (this.round) { ctx.save(); ctx.setLineDash([0.4, 0.15, 0.08, 0.15]); ctx.beginPath(); ctx.moveTo(0, look.view[1]); ctx.lineTo(0, look.view[3]); ctx.strokeStyle = g.muted; ctx.lineWidth = 1.2 * px; ctx.stroke(); ctx.restore(); }
    }
    /** A picture of the field over the view: potential or strength, as colours. */
    paint(g, look, box, dark) {
      const what = this.settings.map, key = [this.version, what, this.show, dark, ...box.map((v) => v.toPrecision(6)), this.ac ? this.t : 0].join(); if (this.pic?.key !== key) {
        const W = Math.min(420, Math.max(40, Math.round((box[2] - box[0]) / U / look.px / 4))), H = Math.min(320, Math.max(30, Math.round((box[3] - box[1]) / U / look.px / 4))), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), im = c.createImageData(W, H), V = new Float32Array(W * H), pot = what === 'pot' && this.show === 'E', m = [];
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = box[0] + ((i + 0.5) / W) * (box[2] - box[0]), y = box[3] - ((j + 0.5) / H) * (box[3] - box[1]); let q; if (pot) q = this.potential(x, y); else { const [a, b] = this.show === 'E' ? this.fieldE(x, y) : this.fieldB(x, y); q = Math.hypot(a, b); } V[i + W * j] = q; if ((i * 7 + j * 13) % 11 === 0) m.push(Math.abs(q)); }
        m.sort((a, b) => a - b); let top = m[Math.floor(m.length * 0.97)] || 1; if (pot && this.E0) { let u = 0; for (const e of this.solids) if (e.mat === 'electrode' && e.p.by !== 'charge') u = Math.max(u, Math.abs(e.p.V) + (e.p.ac ? Math.abs(e.p.Va) : 0)); if (u) top = u; } this.top = top;
        for (let k = 0; k < V.length; k++) { let r, gg, b, a; if (pot) { const t = clamp(V[k] / top, -1, 1), s = Math.abs(t) ** 0.7; [r, gg, b] = t > 0 ? [255, 59, 48] : [10, 110, 255]; a = s * 0.62; } else { const t = clamp(V[k] / top, 0, 1), s = STOPS, z = t * (s.length - 1), i = Math.min(s.length - 2, Math.floor(z)), f = z - i; [r, gg, b] = [0, 1, 2].map((n) => s[i][n] + (s[i + 1][n] - s[i][n]) * f); a = Math.min(1, t * 2.2) * 0.72; } im.data[k * 4] = r; im.data[k * 4 + 1] = gg; im.data[k * 4 + 2] = b; im.data[k * 4 + 3] = a * 255; }
        c.putImageData(im, 0, 0); this.pic = { key, cv };
      }
      const [x0, y0, x1, y1] = look.view; g.ctx.save(); g.ctx.imageSmoothingEnabled = true; g.ctx.drawImage(this.pic.cv, x0, y0, x1 - x0, y1 - y0); g.ctx.restore();
    }
    segments(g, S, col, w) { const c = g.ctx, m = this.round ? [1, -1] : [1]; c.beginPath(); for (const s of m) for (let i = 0; i < S.length; i += 4) { c.moveTo((s * S[i]) / U, -S[i + 1] / U); c.lineTo((s * S[i + 2]) / U, -S[i + 3] / U); } c.strokeStyle = col; c.lineWidth = w; c.stroke(); }
    levels(g, box, px, F) {
      let top = 0, lo = 0; const C = 13;
      if (!F) { // (point charges, or fields that swing: looked at on a grid of its own)
        const n = 90, X = Float64Array.from({ length: n }, (_, i) => box[0] + ((box[2] - box[0]) * i) / (n - 1)), Y = Float64Array.from({ length: n }, (_, i) => box[1] + ((box[3] - box[1]) * i) / (n - 1)); F = new StillField(X, Y); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) F.u[i + n * j] = this.potential(X[i], Y[j]); const s = Array.from(F.u, Math.abs).sort((a, b) => a - b); top = s[Math.floor(s.length * 0.985)]; if (!(top > 0)) return; const L = []; for (let k = 0; k < 9; k++) L.push(top * 0.62 ** k, -top * 0.62 ** k); contours(F, L.sort((a, b) => a - b), box).forEach((S) => { const r = this.round; this.round = false; this.segments(g, S, `${this.ink}0.4)`, 0.9 * px); this.round = r; }); return;
      }
      for (const v of F.u) { if (v > top) top = v; if (v < lo) lo = v; } const s = niceLen((top - lo) / C) || 1, L = []; for (let v = Math.ceil(lo / s) * s; v <= top; v += s) if (Math.abs(v) > s * 1e-6) L.push(v); contours(F, L, this.round ? [0, box[1], Math.max(box[2], -box[0]), box[3]] : box).forEach((S) => this.segments(g, S, `${this.ink}0.4)`, 0.9 * px));
    }
    /** Magnetic field lines: where the vector potential is the same. As much flux between each two. */
    fluxLines(g, box, px) {
      const F = this.B0; if (!F) return; let lo = 0, hi = 0; for (const v of F.u) { if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo < 1e-15) return; const n = this.settings.dense * 1.4, s = (hi - lo) / n, L = []; for (let v = lo + s / 2; v < hi; v += s) if (Math.abs(v) > s * 0.02) L.push(v);
      const col = `${this.ink}0.72)`, vb = this.round ? [0, box[1], Math.max(box[2], -box[0]), box[3]] : box; contours(F, L, vb).forEach((S) => { this.segments(g, S, col, 1.2 * px); let far = 0; const m = this.round ? [1, -1] : [1]; for (let i = 0; i < S.length; i += 4) { far += Math.hypot(S[i + 2] - S[i], S[i + 3] - S[i + 1]) / U / px; if (far > 170) { far = 0; const x = (S[i] + S[i + 2]) / 2, y = (S[i + 1] + S[i + 3]) / 2; for (const k of m) this.tip(g, k * x, y, ...this.fieldB(k * x, y), col, px); } } });
    }
    tip(g, x, y, a, b, col, px) { const l = Math.hypot(a, b); if (!l) return; const c = g.ctx, ux = a / l, uy = -b / l, s = 4.6 * px, X = x / U, Y = -y / U; c.beginPath(); c.moveTo(X + ux * s, Y + uy * s); c.lineTo(X - ux * s * 0.7 - uy * s * 0.75, Y - uy * s * 0.7 + ux * s * 0.75); c.lineTo(X - ux * s * 0.7 + uy * s * 0.75, Y - uy * s * 0.7 - ux * s * 0.75); c.closePath(); c.fillStyle = col; c.fill(); }
    /** Electric field lines, from positive charges to negative ones. */
    traced() {
      return this.keep('lines' + (this.ac ? this.t : ''), () => {
        const src = [], pt = this.cut === 'point'; for (const e of this.of('charge')) if (e.p.q) src.push({ e, q: e.p.q * 1e-9, x: e.c.x * U, y: -e.c.y * U }); for (const e of this.solids) if (e.mat === 'electrode') { const seeds = e.area.edge.filter((s) => !this.round || s[0] > 1e-6), h = (this.E0?.h || 1e-3) * 1.3, W = seeds.map(([x, y, nx, ny, ds]) => { const [a, b] = this.fieldE(x + nx * h, y + ny * h); return (a * nx + b * ny) * ds * (this.round ? 2 * Math.PI * x : this.deep) * EPS0; }); src.push({ e, seeds, W, h, q: W.reduce((s, w) => s + Math.max(0, w), 0), q2: W.reduce((s, w) => s + Math.max(0, -w), 0) }); }
        const tot = Math.max(src.reduce((s, o) => s + (o.seeds ? o.q : Math.max(0, o.q)), 0), src.reduce((s, o) => s + (o.seeds ? o.q2 : Math.max(0, -o.q)), 0)); if (!(tot > 0)) return []; const each = tot / this.settings.dense, out = [], hits = [], B = this.region(1.6), far = Math.max(B[2] - B[0], B[3] - B[1]), step = far / 420, bodies = this.solids.filter((e) => e.mat === 'electrode');
        const go = (x, y, s) => { const L = [x, y]; for (let i = 0; i < 1600; i++) { const f = this.fieldE(x, y), a = Math.hypot(...f); if (!(a > 0)) break; const mx = x + (s * f[0] * step) / a / 2, my = y + (s * f[1] * step) / a / 2, k = this.fieldE(mx, my), b = Math.hypot(...k); if (!(b > 0)) break; x += (s * k[0] * step) / b; y += (s * k[1] * step) / b; if (this.round && x < 0) { L.push(0, y); break; } L.push(x, y); let hit = null; for (const o of src) if (!o.seeds && o.q * s < 0 && Math.hypot(x - o.x, y - o.y) < step * 1.5) hit = o; if (!hit) for (const e of bodies) if (e.area.in(x, y)) hit = src.find((o) => o.e === e); if (hit) { hits.push([hit, x, y]); break; } if (x < B[0] - far || x > B[2] + far || y < B[1] - far || y > B[3] + far) break; } out.push([L, s]); };
        const from = (s) => { for (const o of src) {
          if (!o.seeds) { if (o.q * s <= 0) continue; const n = Math.max(1, Math.round(Math.abs(o.q) / each)), r = Math.max(step * 2, pt ? 0.0035 : (this.E0?.h || 1e-3) * 2.2), axis = this.round && o.x < 1e-6; for (let i = 0; i < n; i++) { const a = axis ? Math.PI / 2 - Math.acos(1 - (2 * (i + 0.5)) / n) : ((i + 0.5) / n) * 2 * Math.PI, X = o.x + r * Math.cos(a), Y = o.y + r * Math.sin(a); if (s < 0 && hits.some((h) => h[0] === o && Math.hypot(h[1] - X, h[2] - Y) < r * Math.min(1.6, (Math.PI * (axis ? 0.5 : 1)) / n * 1.1) + step)) continue; go(X, Y, s); } continue; }
          const W = o.W; let sum = 0, next = each / 2; o.seeds.forEach((p, i) => { const w = Math.max(0, W[i] * s); sum += w; while (sum > next) { next += each; if (s < 0 && hits.some((h) => h[0] === o && Math.hypot(h[1] - p[0], h[2] - p[1]) < (0.55 * each * p[4]) / (w || 1))) continue; go(p[0] + p[2] * o.h * 0.6, p[1] + p[3] * o.h * 0.6, s); } });
        } }; from(1); from(-1); return out;
      });
    }
    forceLines(g, box, px) {
      const col = `${this.ink}0.72)`, c = g.ctx; for (const [L, s] of this.traced()) for (const m of this.round ? [1, -1] : [1]) { c.beginPath(); let far = 60; const T = []; for (let i = 0; i < L.length; i += 2) { const x = (m * L[i]) / U, y = -L[i + 1] / U; if (i) { c.lineTo(x, y); far += Math.hypot(L[i] - L[i - 2], L[i + 1] - L[i - 1]) / U / px; if (far > 150) { far = 0; T.push([m * L[i], L[i + 1], s * m * (L[i] - L[i - 2]), s * (L[i + 1] - L[i - 1])]); } } else c.moveTo(x, y); } c.strokeStyle = col; c.lineWidth = 1.2 * px; c.stroke(); for (const t of T) this.tip(g, ...t, col, px); }
    }
    arrowsOn(g, box, px) { const s = 34 * px * U, c = `${this.ink}0.62)`; let top = 0; const L = []; for (let x = Math.ceil(box[0] / s) * s; x < box[2]; x += s) for (let y = Math.ceil(box[1] / s) * s; y < box[3]; y += s) { const f = this.show === 'E' ? this.fieldE(x, y) : this.fieldB(x, y), a = Math.hypot(...f); if (a > 0) L.push([x, y, f, a]); } const q = L.map((l) => l[3]).sort((a, b) => a - b); top = q[Math.floor(q.length * 0.9)] || 1; for (const [x, y, f, a] of L) { const l = (13 * px * clamp((a / top) ** 0.35, 0.25, 1)) , ux = f[0] / a, uy = -f[1] / a, X = x / U, Y = -y / U; g.ctx.beginPath(); g.ctx.moveTo(X - ux * l, Y - uy * l); g.ctx.lineTo(X + ux * l * 0.6, Y + uy * l * 0.6); g.ctx.strokeStyle = c; g.ctx.lineWidth = 1.1 * px; g.ctx.stroke(); this.tip(g, x + ux * l * 0.7 * U, y - uy * l * 0.7 * U, f[0], f[1], c, px * 0.75); } }
    drawWaves(g, look, dark) {
      const W = this.W, { nx, ny, d } = W, L = W.edge, mean = this.settings.wave === 'mean', cv = (this.wcv ||= document.createElement('canvas')); if (cv.width !== nx - 2 * L) { cv.width = nx - 2 * L; cv.height = ny - 2 * L; this.wim = cv.getContext('2d').createImageData(cv.width, cv.height); this.wv = -1; }
      if (this.wv !== this.version + (mean ? 0.5 : 0) || this.wdark !== dark) {
        this.wv = this.version + (mean ? 0.5 : 0); this.wdark = dark; const D = this.wim.data, F = mean ? W.mean : W.E; let s = 0, n = 0; for (let q = 0; q < F.length; q += 17) { const v = mean ? F[q] : F[q] * F[q]; if (v > 1e-12) { s += v; n++; } } const want = mean ? (s / Math.max(1, n)) * 5 : Math.sqrt(s / Math.max(1, n)) * 2.6; this.full = !this.full || want > this.full * 1.02 ? Math.max(want, 1e-6) : this.full + (want - this.full) * 0.02; const top = 1 / this.full;
        for (let j = 0, k = 0; j < cv.height; j++) for (let i = 0; i < cv.width; i++, k += 4) { const q = i + L + nx * (ny - 1 - j - L), v = F[q] * top; if (mean) { const t = Math.min(1, v), z = t * (STOPS.length - 1), a = Math.min(STOPS.length - 2, z | 0), f = z - a; for (let c = 0; c < 3; c++) D[k + c] = STOPS[a][c] + (STOPS[a + 1][c] - STOPS[a][c]) * f; D[k + 3] = Math.min(1, t * 2.4) * 215; } else { const t = Math.min(1, Math.abs(v)); if (v > 0) { D[k] = 255; D[k + 1] = 69; D[k + 2] = 58; } else { D[k] = 10; D[k + 1] = 122; D[k + 2] = 255; } D[k + 3] = t * 225; } }
        cv.getContext('2d').putImageData(this.wim, 0, 0);
      }
      const x = (W.x0 + L * d) / U, y = -(W.y0 + (ny - L) * d) / U, w = ((nx - 2 * L) * d) / U, h = ((ny - 2 * L) * d) / U; g.ctx.save(); g.ctx.imageSmoothingEnabled = true; g.ctx.drawImage(cv, x, y, w, h); g.ctx.strokeStyle = g.muted; g.ctx.globalAlpha = 0.35; g.ctx.lineWidth = look.px; g.ctx.strokeRect(x, y, w, h); g.ctx.restore();
    }
    over(g, look) {
      const px = look.px, ctx = g.ctx;
      for (const e of this.of('particle')) { const col = TINTS[e.p.color]; ctx.save(); ctx.lineJoin = 'round'; for (const q of e.list) { const L = q.trail; if (L.length > 2) { ctx.beginPath(); let on = false; for (let i = 0; i < L.length; i += 2) { if (Number.isNaN(L[i])) { on = false; continue; } if (on) ctx.lineTo(L[i], L[i + 1]); else ctx.moveTo(L[i], L[i + 1]); on = true; } ctx.strokeStyle = col; ctx.lineWidth = 1.5 * px; ctx.globalAlpha = 0.8; ctx.stroke(); ctx.globalAlpha = 1; } if (this.t >= q.at || !this.t) { ctx.beginPath(); ctx.arc(q.x / U, -q.y / U, 4.2 * px, 0, 7); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = g.bg; ctx.lineWidth = px; ctx.stroke(); } } ctx.restore(); }
      if (this.settings.forces && !this.waves) { const L = [...this.els.values()].filter((e) => ['charge', 'wire', 'coil'].includes(e.c.type) || e.solid || SOLID.has(e.c.type)).map((e) => [e, this.force(e)]), top = Math.max(...L.map(([, f]) => Math.hypot(...f)), 0); for (const [e, f] of L) { const a = Math.hypot(...f); if (a < top * 0.0015 || a < 1e-15) continue; const l = 0.8 + 2.4 * Math.sqrt(a / top), m = e.area ? [(e.area.box[0] + e.area.box[2]) / 2 / U, -(e.area.box[1] + e.area.box[3]) / 2 / U] : [e.c.x, e.c.y]; arrow(g, m, [m[0] + (f[0] / a) * l, m[1] - (f[1] / a) * l], '#ff9500', 2); } }
      for (const e of this.of('wsource')) if (e.p.mv && this.t) { const v = (e.p.mv / 100) * LIGHT * this.t / U; ctx.beginPath(); ctx.arc(e.c.x + v * Math.cos(e.p.mvw * RAD), e.c.y - v * Math.sin(e.p.mvw * RAD), 5 * px, 0, 7); ctx.fillStyle = '#34c759'; ctx.fill(); }
    }
  }
  const S1 = [0, 0], O2 = [0, 0], STOPS = [[46, 24, 110], [40, 90, 190], [30, 160, 150], [130, 200, 70], [250, 210, 40], [255, 140, 0], [255, 45, 40]];
  const speedOf = (E, m) => { const g = 1 + E / (m * LIGHT ** 2); return LIGHT * Math.sqrt(1 - 1 / (g * g)); };
  const KINDSP = { electron: ['Electron', ME, -1], proton: ['Proton', MP, 1], alpha: ['Alpha particle', 6.6446573e-27, 2], positron: ['Positron', ME, 1], own: ['Another'] };
  const coilRects = (c) => { const p = c.props, x = c.x * U, y = -c.y * U, w = p.w / 2000, t = p.t / 1000, h = p.h / 2000; return [[x - w - t, y - h, x - w, y + h], [x + w, y - h, x + w + t, y + h]]; };
  const coilBox = (c) => { const [a, b] = coilRects(c); return [a[0], a[1], b[2], b[3]]; };
  function dishLine(c) { const p = c.props, R = p.D / 2000, f = p.f / 1000, a = -(c.rot || 0) * RAD, k = Math.cos(a), s = Math.sin(a), at = (x, y) => [c.x * U + k * x - s * y, -c.y * U + s * x + k * y], P = [], Q = [], t = 0.003; for (let i = 0; i <= 40; i++) { const y = (i / 20 - 1) * R, x = (y * y) / (4 * f); P.push(at(x, y)); Q.push(at(x - t, y)); } return [...P, ...Q.reverse()]; }
  const dishArea = (c) => { const P = dishLine(c); return { in: (x, y) => inPoly(P, x, y), box: boxAround(P), edge: along(P), must: [[], []] }; };

  /* ================= the parts ================= */
  const CATS = ['Charges and electrodes', 'Currents and magnets', 'Particles', 'Waves', 'Instruments', 'Notes'];
  const part = (d) => def({ kind: 'fields', per: 10, ...d }), mm = (key, label, d, o = {}) => ({ key, label, unit: 'mm', def: d, min: 0.1, max: 5000, ...o });
  const FORM = (w, h, r, form = 'box') => [{ key: 'form', label: 'Shape', type: 'select', options: ['box', 'round', 'ring'], names: { box: 'Rectangle', round: 'Circle', ring: 'Ring' }, def: form }, mm('w', 'Width', w, { when: (p) => p.form === 'box' }), mm('h', 'Height', h, { when: (p) => p.form === 'box' }), mm('r', 'Radius', r, { when: (p) => p.form !== 'box' }), mm('t', 'Thickness', 2, { when: (p) => p.form === 'ring' })];
  const GEO = { sized: true, rad: (p) => p.form === 'round' || p.form === 'ring', box: (c) => (c.props.form === 'box' ? boxAround(blockCorners(c)) : boxAround([[c.x, c.y]], c.props.r / 10)), hit: (c, P, x, y, t) => { if (c.props.form !== 'box') { const d = dist2([c.x, c.y], [x, y]); return d <= c.props.r / 10 + t && (c.props.form === 'round' || d >= (c.props.r - c.props.t) / 10 - t); } const [a, b] = unspot(c, x, y); return Math.abs(a) <= c.props.w / 20 + t && Math.abs(b) <= c.props.h / 20 + t; } };
  const many = () => (window.app?.world?.solids?.length || 0) > 12;                 // (too many to write their values at each)
  const shapeOn = (g, c, fill, line = g.fg) => { const ctx = g.ctx, p = c.props; ctx.beginPath(); if (p.form === 'box') blockCorners(c).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); else { ctx.arc(c.x, c.y, p.r / 10, 0, 2 * Math.PI); if (p.form === 'ring') { ctx.moveTo(c.x + (p.r - p.t) / 10, c.y); ctx.arc(c.x, c.y, Math.max(0, p.r - p.t) / 10, 0, 2 * Math.PI, true); } } if (p.form === 'box') ctx.closePath(); ctx.fillStyle = fill; ctx.fill('evenodd'); ctx.strokeStyle = line; ctx.lineWidth = g.lw * 0.8; ctx.stroke(); };
  const pathOn = (g, P, fill) => outline(g, P, g.fg, fill);
  const force = [{ key: 'F', label: 'Force', unit: 'N', get: (e, w) => (w.waves ? NaN : Math.hypot(...w.force(e))) }, { key: 'Fx', label: 'Force →', unit: 'N', get: (e, w) => (w.waves ? NaN : w.force(e)[0]) }, { key: 'Fy', label: 'Force ↑', unit: 'N', get: (e, w) => (w.waves ? NaN : w.force(e)[1]) }];
  const mid = (e) => { const b = e.area.box; return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; }, fieldMid = (e, w) => { w.ready(); return Math.hypot(...w.fieldB(...mid(e))); };
  const ELECTRODE = [{ key: 'by', label: 'Holds its', type: 'select', options: ['volt', 'charge'], names: { volt: 'Voltage', charge: 'Charge' }, def: 'volt', tip: 'With charge 0: a piece of metal that belongs to nothing' }, { key: 'V', label: 'Voltage', unit: 'V', def: 1000, min: -1e8, max: 1e8, when: (p) => p.by === 'volt' }, { key: 'Q', label: 'Charge', unit: 'nC', def: 0, min: -1e6, max: 1e6, when: (p) => p.by === 'charge' },
    { key: 'ac', label: 'And alternating', type: 'bool', def: false, when: (p) => p.by === 'volt' }, { key: 'Va', label: 'By as much as', unit: 'V', def: 1000, min: -1e8, max: 1e8, when: (p) => p.by === 'volt' && p.ac }, { key: 'f', label: 'Frequency', unit: 'MHz', def: 10, min: 1e-6, max: 1e5, when: (p) => p.by === 'volt' && p.ac }, { key: 'ph', def: 0, min: -360, max: 360, hidden: true }, { key: 'pass', label: 'Lets particles through', type: 'bool', def: false, tip: 'A grid, or something hollow' }];
  const NU = [{ key: 'er', label: 'Permittivity', def: 4, min: 1, max: 1e4, tip: 'Against empty space: glass 5, water 80. For waves: the square of the refractive index' }, { key: 'loss', label: 'Conductivity, for waves', unit: 'S/m', def: 0, min: 0, max: 1e4, tip: 'Swallows waves' }];
  const IRON = [{ key: 'mu', label: 'Permeability', def: 2000, min: 1, max: 1e6, tip: 'How many times better than air it carries the field' }, { key: 'Bs', label: 'Full at', unit: 'T', def: 2, min: 0, max: 10, tip: '0: it never fills up' }];
  const MAGNET = [{ key: 'Br', label: 'Remanence', unit: 'T', def: 1.2, min: -3, max: 3, tip: 'Neodymium 1.2 T, ferrite 0.4 T' }, { key: 'way', label: 'North pole towards', unit: '°', def: 90, min: -360, max: 360, tip: 'From the right, anticlockwise' }];
  const LOOK = { electrode: (g, p) => mix(g.bg, p.by === 'volt' ? (p.V > 0 ? '#ff3b30' : p.V < 0 ? '#0a84ff' : '#8e8e93') : p.Q > 0 ? '#ff3b30' : p.Q < 0 ? '#0a84ff' : '#8e8e93', 0.55), insulator: () => 'rgba(100,210,255,0.3)', iron: () => 'rgba(110,110,115,0.5)', magnet: (g) => mix(g.bg, '#ff3b30', 0.3) };
  part({ type: 'charge', cat: CATS[0], small: true, name: 'Charge', prefix: 'Q', desc: 'A point charge, positive or negative', props: [{ key: 'q', label: 'Charge', unit: 'nC', def: 1, min: -1e6, max: 1e6 }], box: (c, P) => boxAround(P, 0.4), hit: (c, P, x, y, t) => dist2(P[0], [x, y]) <= 0.38 + t * 0.6, label: (c) => `${+(+c.props.q).toPrecision(4)} nC`, measures: force,
    draw(g, c, P) { const [x, y] = P[0], q = c.props.q, col = q > 0 ? '#ff3b30' : q < 0 ? '#0a84ff' : '#8e8e93', r = 0.32; g.circle(x, y, r, g.sel ? g.fg : g.bg, col); g.line(x - 0.16, y, x + 0.16, y, '#fff', 0.9); if (q > 0) g.line(x, y - 0.16, x, y + 0.16, '#fff', 0.9); } });
  const other = (e, w) => [...w.els.values()].filter((o) => o !== e && o.mat === 'electrode' && o.p.by === 'volt');
  const EL = [{ key: 'V', label: 'Voltage', unit: 'V', get: (e, w) => { if (w.waves) return NaN; w.ready(); return w.E0 ? w.E0.u[e.nodes[0]] + (w.E1 ? w.E1.u[e.nodes[0]] * Math.cos(2 * Math.PI * w.ac * w.t) : 0) : NaN; } }, { key: 'Q', label: 'Charge', unit: 'C', get: (e, w) => w.chargeOn(e) }, { key: 'C', label: 'Capacitance to the other', unit: 'F', get: (e, w) => { const o = other(e, w); return !w.waves && o.length === 1 && e.p.by === 'volt' ? w.capacitance(e, o[0]) : NaN; } }, ...force];
  const BM = [{ key: 'B', label: 'Field in its middle', unit: 'T', get: (e, w) => (w.waves || !w.B0 ? NaN : fieldMid(e, w)) }, ...force];
  const poles = (g, c, area) => { const a = (c.props.way - (c.rot || 0)) * RAD * Math.sign(c.props.Br || 1) , s = Math.sign(c.props.Br || 1), ux = Math.cos((c.props.way - (c.rot || 0)) * RAD) * s, uy = -Math.sin((c.props.way - (c.rot || 0)) * RAD) * s, b = area, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, l = (Math.abs(ux) * (b[2] - b[0]) + Math.abs(uy) * (b[3] - b[1])) / 2, z = Math.min(0.9, l * 0.8, Math.max(b[2] - b[0], b[3] - b[1]) * 0.5); void a; g.text('N', cx + ux * l * 0.6, cy + uy * l * 0.6, { size: z }); g.text('S', cx - ux * l * 0.6, cy - uy * l * 0.6, { size: z }); arrow(g, [cx - ux * l * 0.22, cy - uy * l * 0.22], [cx + ux * l * 0.24, cy + uy * l * 0.24], g.fg, 1); };
  /** A magnet's two halves in their colours. */
  const magnetFill = (g, c, b) => { const s = Math.sign(c.props.Br || 1), a = (c.props.way - (c.rot || 0)) * RAD, ux = Math.cos(a) * s, uy = -Math.sin(a) * s, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, q = g.ctx.createLinearGradient(cx - ux * 0.01, cy - uy * 0.01, cx + ux * 0.01, cy + uy * 0.01); q.addColorStop(0, 'rgba(10,132,255,0.55)'); q.addColorStop(1, 'rgba(255,59,48,0.55)'); return q; };
  part({ type: 'electrode', cat: CATS[0], name: 'Electrode', prefix: 'E', desc: 'A piece of metal: held at a voltage, or with a charge of its own. Waves bounce off it', ...GEO, turns: true, props: [...ELECTRODE.slice(0, 3), ...FORM(80, 3, 15), ...ELECTRODE.slice(3)], label: (c) => (window.app?.world?.waves || many() ? '' : c.props.by === 'volt' ? `${c.props.ac && !c.props.V ? '' : fmtQ(c.props.V, 'V')}${c.props.ac ? ` ± ${fmtQ(Math.abs(c.props.Va), 'V')}` : ''}`.trim() : `${c.props.Q} nC`), measures: EL, inspect: (app, s, c) => toCircuit(app, s, c, 'c'), draw: (g, c) => shapeOn(g, c, LOOK.electrode(g, c.props)) });
  part({ type: 'insulator', cat: CATS[0], name: 'Insulator', prefix: 'D', desc: 'Glass, plastic, water: weakens an electric field in it, slows waves down', ...GEO, turns: true, props: [...NU, ...FORM(80, 15, 20)], label: (c) => (many() ? '' : `ε ${c.props.er}`), measures: force, draw: (g, c) => shapeOn(g, c, LOOK.insulator(g)) });
  const MATS = { electrode: 'Metal', insulator: 'Insulator', iron: 'Iron', magnet: 'Magnet' };
  part({ type: 'fshape', cat: CATS[0], name: 'Shape', prefix: 'Y', drawn: true, desc: 'Any outline, of metal, an insulator, iron or a magnet: draw it by hand, or click its corners', pts: [[5, 0], [6, 2.5], [2.5, 4], [-1, 2.5]],
    props: [{ key: 'mat', label: 'Made of', type: 'select', options: Object.keys(MATS), names: MATS, def: 'electrode' }, ...[['electrode', ELECTRODE], ['insulator', NU], ['iron', IRON], ['magnet', MAGNET]].flatMap(([m, L]) => L.map((p) => ({ ...p, when: (q) => q.mat === m && (!p.when || p.when(q)) })))],
    box: (c, P) => boxAround(P), hit: (c, P, x, y, r) => inPoly(P, x, y) || alongPath([...P, P[0]], x, y, r), label: (c) => (c.props.mat === 'electrode' && c.props.by === 'volt' && !window.app?.world?.waves ? fmtQ(c.props.V, 'V') : ''), measures: [...EL.slice(0, 2).map((m) => ({ ...m, get: (e, w) => (e.mat === 'electrode' ? m.get(e, w) : NaN) })), { ...BM[0], get: (e, w) => (e.mat === 'iron' || e.mat === 'magnet' ? BM[0].get(e, w) : NaN) }, ...force],
    draw(g, c, P) { const Q = cleanOutline(P), m = c.props.mat; pathOn(g, Q, m === 'magnet' ? magnetFill(g, c, boxAround(Q)) : LOOK[m](g, c.props)); if (m === 'magnet') poles(g, c, boxAround(Q)); } });

  part({ type: 'wire', cat: CATS[1], small: true, name: 'Wire', prefix: 'I', desc: 'A straight wire that goes through the board, with a current out of it or into it', props: [{ key: 'I', label: 'Current out of the board', unit: 'A', def: 10, min: -1e7, max: 1e7, tip: 'Negative: into it' }], box: (c, P) => boxAround(P, 0.45), hit: (c, P, x, y, t) => dist2(P[0], [x, y]) <= 0.42 + t * 0.6, label: (c) => fmtQ(Math.abs(c.props.I), 'A'), measures: force,
    draw(g, c, P) { const [x, y] = P[0]; g.circle(x, y, 0.36, g.sel ? g.fg : '#8a4b12', mix(g.bg, '#d9822b', 0.7)); if (c.props.I >= 0) g.circle(x, y, 0.08, '#222', '#222'); else { g.line(x - 0.2, y - 0.2, x + 0.2, y + 0.2, '#222'); g.line(x - 0.2, y + 0.2, x + 0.2, y - 0.2, '#222'); } } });
  part({ type: 'coil', cat: CATS[1], name: 'Coil', prefix: 'L', desc: 'Seen cut open: the current comes out on the left and goes in on the right. With the scene turned about the axis it is a real, round one', props: [{ key: 'I', label: 'Current', unit: 'A', def: 1, min: -1e6, max: 1e6 }, { key: 'N', label: 'Turns', def: 200, min: 1, max: 1e7 }, mm('w', 'Width inside', 30), mm('h', 'Length', 60), mm('t', 'Thickness of the winding', 5)],
    box: (c) => { const b = coilBox(c); return [b[0] / U, -b[3] / U, b[2] / U, -b[1] / U]; }, hit: (c, P, x, y, t) => coilRects(c).some((r) => x * U >= r[0] - t * U && x * U <= r[2] + t * U && -y * U >= r[1] - t * U && -y * U <= r[3] + t * U), label: (c) => `${c.props.N} × ${fmtQ(c.props.I, 'A')}`,
    grips: (c) => { const b = coilBox(c); return [{ x: b[2] / U, y: -b[3] / U, kind: 'coil', move(o, wx, wy, free) { const s = (v) => (free ? Math.round(v * 10) / 10 : Math.max(2, Math.round(v / 2) * 2)); o.props.w = Math.max(0.5, s(2 * (Math.abs(wx - o.x) * 10 - o.props.t))); o.props.h = Math.max(0.5, s(2 * Math.abs(wy - o.y) * 10)); } }]; },
    measures: [{ key: 'L', label: 'Inductance', unit: 'H', get: (e, w) => (w.waves ? NaN : w.inductance(e)) }, { key: 'psi', label: 'Linked flux', unit: 'Wb', get: (e, w) => { if (w.waves) return NaN; w.ready(); return w.B0 && e.parts ? w.linked(e, w.B0) : NaN; } }, { key: 'B', label: 'Field in its middle', unit: 'T', get: (e, w) => { if (w.waves) return NaN; w.ready(); return Math.hypot(...w.fieldB(e.c.x * U + 1e-6, -e.c.y * U)); } }, ...force], inspect: (app, s, c) => toCircuit(app, s, c, 'l'),
    draw(g, c) { const p = c.props, R = coilRects(c), up = p.I >= 0; R.forEach(([x0, y0, x1, y1], k) => { const x = x0 / U, y = -y1 / U, w = (x1 - x0) / U, h = (y1 - y0) / U, n = clamp(Math.round(h / 0.6), 1, 40), m = clamp(Math.round(w / 0.6), 1, 8), r = Math.min(h / n, w / m) * 0.4; g.ctx.beginPath(); g.ctx.rect(x, y, w, h); g.ctx.fillStyle = mix(g.bg, '#d9822b', 0.4); g.ctx.fill(); g.ctx.strokeStyle = g.sel ? g.fg : '#8a4b12'; g.ctx.lineWidth = g.lw * 0.8; g.ctx.stroke(); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const X = x + ((j + 0.5) * w) / m, Y = y + ((i + 0.5) * h) / n; if ((k === 0) === up) { g.ctx.beginPath(); g.ctx.arc(X, Y, r * 0.35, 0, 7); g.ctx.fillStyle = '#5a2d08'; g.ctx.fill(); } else { g.line(X - r * 0.5, Y - r * 0.5, X + r * 0.5, Y + r * 0.5, '#5a2d08', 0.6); g.line(X - r * 0.5, Y + r * 0.5, X + r * 0.5, Y - r * 0.5, '#5a2d08', 0.6); } } }); g.ctx.save(); g.ctx.setLineDash([0.2, 0.2]); for (const y of [R[0][1], R[0][3]]) g.line(R[0][2] / U, -y / U, R[1][0] / U, -y / U, g.muted, 0.6); g.ctx.restore(); } });
  part({ type: 'magnet', cat: CATS[1], name: 'Magnet', prefix: 'M', desc: 'A permanent magnet', ...GEO, turns: true, props: [...MAGNET, ...FORM(20, 50, 15)], label: () => '', measures: BM, draw(g, c) { const b = TYPES.magnet.box(c); shapeOn(g, c, magnetFill(g, c, b)); if (c.props.form !== 'ring') poles(g, c, b); } });
  part({ type: 'iron', cat: CATS[1], name: 'Iron', prefix: 'F', desc: 'Gathers a magnetic field in itself: cores, yokes, shields', ...GEO, turns: true, props: [...IRON, ...FORM(20, 80, 15)], label: () => '', measures: BM, draw: (g, c) => shapeOn(g, c, LOOK.iron(g)) });

  const near = (e) => e.list.find((q) => q.live) || e.list[0];
  part({ type: 'particle', cat: CATS[2], small: true, name: 'Particles', prefix: 'P', desc: 'Electrons, protons or others, shot in a direction: they fly through the fields', box: (c, P) => boxAround(P, 0.45), hit: (c, P, x, y, t) => dist2(P[0], [x, y]) <= 0.42 + t * 0.6, label: () => '', props: [{ key: 'what', label: 'Which', type: 'select', options: Object.keys(KINDSP), names: Object.fromEntries(Object.entries(KINDSP).map(([k, v]) => [k, v[0]])), def: 'electron' }, { key: 'q', label: 'Charge', unit: 'e', def: 1, min: -1000, max: 1000, when: (p) => p.what === 'own' }, { key: 'm', label: 'Mass', unit: 'u', def: 20, min: 1e-4, max: 1e6, when: (p) => p.what === 'own' },
    { key: 'by', label: 'Speed', type: 'select', options: ['v', 'V'], names: { v: 'Given', V: 'From a voltage' }, def: 'V' }, { key: 'v', label: 'Starting speed', unit: 'km/s', def: 1000, min: 0, max: 299792, when: (p) => p.by === 'v' }, { key: 'V', label: 'Sped up by', unit: 'V', def: 1000, min: 0, max: 1e10, when: (p) => p.by === 'V' }, { key: 'way', label: 'Direction', unit: '°', def: 0, min: -360, max: 360, tip: 'From the right, anticlockwise' }, { key: 'n', label: 'How many', type: 'int', def: 1, min: 1, max: 60 }, mm('wide', 'Side by side over', 0, { min: 0, when: (p) => p.n > 1 }), { key: 'fan', label: 'Fanned out by', unit: '°', def: 0, min: 0, max: 360, when: (p) => p.n > 1 }, { key: 'gap', label: 'One after another, every', unit: 'ns', def: 0, min: 0, max: 1e9, when: (p) => p.n > 1 }, { key: 'again', label: 'Again and again', type: 'bool', def: true }, { key: 'keep', label: 'Keep their paths', type: 'bool', def: true, when: (p) => p.again }, { key: 'color', label: 'Color', type: 'color', def: 'Green' }],
    measures: [{ key: 'v', label: 'Speed', unit: 'km/s', get: (e) => Math.hypot(near(e).vx, near(e).vy) / 1000 }, { key: 'E', label: 'Energy', unit: 'eV', get: (e) => { const v = Math.hypot(near(e).vx, near(e).vy) / LIGHT; return ((1 / Math.sqrt(1 - v * v) - 1) * e.m * LIGHT ** 2) / QE || (0.5 * e.m * (v * LIGHT) ** 2) / QE; } }, { key: 'x', label: 'Position x', unit: 'mm', get: (e) => near(e).x * 1000 }, { key: 'y', label: 'Position y', unit: 'mm', get: (e) => near(e).y * 1000 }],
    draw(g, c, P) { const [x, y] = P[0], a = c.props.way * RAD, col = TINTS[c.props.color]; g.circle(x, y, 0.32, g.sel ? g.fg : g.muted, g.bg); arrow(g, [x, y], [x + Math.cos(a) * 1.1, y - Math.sin(a) * 1.1], col, 1.6); } });
  part({ type: 'zone', cat: CATS[2], name: 'Uniform field', prefix: 'Z', desc: 'A field that is the same everywhere in it, for particles: magnetic, through the board, or electric, along it', sized: true, box: (c) => boxAround(blockCorners(c)), hit: (c, P, x, y, t) => Math.abs(x - c.x) <= c.props.w / 20 + t && Math.abs(y - c.y) <= c.props.h / 20 + t, props: [{ key: 'what', label: 'Which', type: 'select', options: ['B', 'E'], names: { B: 'Magnetic', E: 'Electric' }, def: 'B' }, { key: 'B', label: 'Field out of the board', unit: 'mT', def: -5, min: -1e5, max: 1e5, when: (p) => p.what === 'B', tip: 'Negative: into it' }, { key: 'E', label: 'Field', unit: 'kV/m', def: 10, min: 0, max: 1e6, when: (p) => p.what === 'E' }, { key: 'way', label: 'Direction', unit: '°', def: 90, min: -360, max: 360, when: (p) => p.what === 'E' }, mm('w', 'Width', 80), mm('h', 'Height', 60)], label: (c) => (c.props.what === 'B' ? fmtSI(Math.abs(c.props.B) / 1000, 'T') : `${c.props.E} kV/m`),
    draw(g, c) { const p = c.props, w = p.w / 10, h = p.h / 10, x0 = c.x - w / 2, y0 = c.y - h / 2, col = p.what === 'B' ? '#af52de' : '#ff9500', ctx = g.ctx; ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.fillStyle = col; ctx.globalAlpha = 0.09; ctx.fill(); ctx.globalAlpha = 1; ctx.setLineDash([0.3, 0.2]); ctx.strokeStyle = g.sel ? g.fg : col; ctx.lineWidth = g.lw * 0.8; ctx.stroke(); ctx.setLineDash([]); const s = Math.max(1, Math.sqrt((w * h) / 160)); ctx.globalAlpha = 0.6; for (let x = x0 + s / 2; x < x0 + w; x += s) for (let y = y0 + s / 2; y < y0 + h; y += s) { if (p.what === 'E') { const a = p.way * RAD; arrow(g, [x - Math.cos(a) * 0.3, y + Math.sin(a) * 0.3], [x + Math.cos(a) * 0.3, y - Math.sin(a) * 0.3], col, 0.7); } else if (p.B >= 0) { ctx.beginPath(); ctx.arc(x, y, 0.07, 0, 7); ctx.fillStyle = col; ctx.fill(); } else { g.line(x - 0.12, y - 0.12, x + 0.12, y + 0.12, col, 0.6); g.line(x - 0.12, y + 0.12, x + 0.12, y - 0.12, col, 0.6); } } ctx.restore(); } });

  const WAVE = [{ key: 'f', label: 'Frequency', unit: 'GHz', def: 10, min: 0.01, max: 1000 }, { key: 'A', label: 'Strength', def: 1, min: 0, max: 100 }, { key: 'ph', label: 'Phase', unit: '°', def: 0, min: -3600, max: 3600 }, { key: 'kind', label: 'Sends', type: 'select', options: ['on', 'pulse'], names: { on: 'All the time', pulse: 'One short pulse' }, def: 'on' }], lambda = (c) => `λ ${+(299.792 / c.props.f).toPrecision(3)} mm`;
  part({ type: 'wsource', cat: CATS[3], small: true, name: 'Antenna', prefix: 'A', desc: 'A wire that sends waves to all sides. Several, with different phases, send them where you want', box: (c, P) => boxAround(P, 0.45), hit: (c, P, x, y, t) => dist2(P[0], [x, y]) <= 0.42 + t * 0.6, label: (c) => (c.props.ph ? `${c.props.ph}°` : ''), props: [...WAVE, { key: 'mv', label: 'Moves at', unit: '%', def: 0, min: 0, max: 95, tip: 'Of the speed of light' }, { key: 'mvw', label: 'Direction', unit: '°', def: 0, min: -360, max: 360, when: (p) => p.mv > 0 }], measures: [{ key: 'l', label: 'Wavelength', unit: 'mm', get: (e) => 299.792458 / e.p.f }],
    draw(g, c, P) { const [x, y] = P[0]; g.circle(x, y, 0.2, g.fg, '#ffcc00'); for (const r of [0.34, 0.5]) for (const s of [0, Math.PI]) { g.ctx.beginPath(); g.ctx.arc(x, y, r, s - 0.6, s + 0.6); g.ctx.strokeStyle = g.fg; g.ctx.lineWidth = g.lw * 0.7; g.ctx.stroke(); } } });
  part({ type: 'wline', cat: CATS[3], turns: true, name: 'Straight wave', prefix: 'S', desc: 'A long row of antennas: sends straight wave fronts to both sides, also at an angle', box: (c) => { const h = c.props.L / 20; return boxAround([spot(c, 0, -h), spot(c, 0, h)], 0.3); }, hit: (c, P, x, y, t) => { const [a, b] = unspot(c, x, y); return Math.abs(a) <= 0.25 + t && Math.abs(b) <= c.props.L / 20 + t; }, label: () => '', props: [...WAVE, mm('L', 'Length', 120), { key: 'tilt', label: 'Sends at an angle of', unit: '°', def: 0, min: -80, max: 80 }], measures: [{ key: 'l', label: 'Wavelength', unit: 'mm', get: (e) => 299.792458 / e.p.f }],
    draw(g, c) { const h = c.props.L / 20; g.ctx.save(); g.ctx.translate(c.x, c.y); g.ctx.rotate((c.rot || 0) * RAD); g.line(0, -h, 0, h, g.sel ? g.fg : '#d9a400', 2.2); const n = clamp(Math.round(h * 2), 2, 60); for (let i = 0; i < n; i++) g.circle(0, -h + ((i + 0.5) / n) * 2 * h, 0.09, g.fg, '#ffcc00'); g.ctx.restore(); } });
  part({ type: 'dish', cat: CATS[3], turns: true, name: 'Parabolic mirror', prefix: 'R', desc: 'Makes the waves of an antenna in its focus go one way, or gathers waves there', box: (c) => { const b = boxAround(dishLine(c)); return [b[0] / U, -b[3] / U, b[2] / U, -b[1] / U]; }, hit: (c, P, x, y, t) => { const L = dishLine(c).map(([a, b]) => [a / U, -b / U]); return alongPath(L, x, y, 0.15 + t); }, label: () => '', props: [mm('f', 'Focal length', 40), mm('D', 'Diameter', 140), { key: 'by', def: 'volt', type: 'select', options: ['volt'], names: { volt: 'Voltage' }, hidden: true }, { key: 'V', label: 'Voltage', unit: 'V', def: 0, hidden: true }],
    draw(g, c) { outline(g, dishLine(c).map(([a, b]) => [a / U, -b / U]), g.fg, mix(g.bg, '#8e8e93', 0.7)); const [x, y] = spot(c, c.props.f / 10, 0); g.line(x - 0.12, y, x + 0.12, y, g.muted, 0.7); g.line(x, y - 0.12, x, y + 0.12, g.muted, 0.7); } });

  const EUNIT = 'V/m';
  const probe = (e, w) => { const [x, y] = e.c.type === 'fprobe' ? [e.c.x * U, -e.c.y * U] : mid(e); if (!w.waves) w.ready(); return [x, y]; };
  part({ type: 'fprobe', cat: CATS[4], small: true, name: 'Field probe', prefix: 'N', desc: 'Shows the field where it is put, and in waves how they swing there', box: (c, P) => [c.x - 0.35, c.y - 0.95, c.x + 3.4, c.y + 0.35], core: (c) => [c.x - 0.35, c.y - 0.35, c.x + 0.35, c.y + 0.35], hit: (c, P, x, y, t) => dist2(P[0], [x, y]) <= 0.35 + t * 0.6, label: () => '', props: [],
    measures: [{ key: 'V', label: 'Potential', unit: 'V', get: (e, w) => { const q = probe(e, w); return w.has.E && !w.waves ? w.potential(...q) : NaN; } }, { key: 'E', label: 'Electric field', unit: EUNIT, get: (e, w) => { const q = probe(e, w); return w.has.E && !w.waves ? Math.hypot(...w.fieldE(...q)) : NaN; } }, { key: 'B', label: 'Magnetic field', unit: 'T', get: (e, w) => { const q = probe(e, w); return w.has.B && !w.waves ? Math.hypot(...w.fieldB(...q)) : NaN; } }, { key: 'W', label: 'Wave now', unit: '', get: (e, w) => (w.waves ? w.W.at(e.c.x * U, -e.c.y * U) : NaN) }, { key: 'I', label: 'Strength of the wave', unit: '', get: (e, w) => (w.waves ? w.W.at(e.c.x * U, -e.c.y * U, w.W.mean) : NaN) }],
    draw(g, c, P, el) { const { x, y } = c; g.circle(x, y, 0.26, g.fg, g.bg); g.line(x - 0.36, y, x + 0.36, y, g.fg, 0.7); g.line(x, y - 0.36, x, y + 0.36, g.fg, 0.7); if (!el) return; const w = el.world; let t; if (w.waves) t = fmtQ(TYPES.fprobe.measures[4].get(el, w) * 1000, ''); else { w.ready(Math.max(0, w.done)); const X = x * U, Y = -y * U, f = w.show === 'E' ? w.fieldE(X, Y) : w.fieldB(X, Y), a = Math.hypot(...f); t = w.show === 'E' ? fmtSI(a, EUNIT) : fmtSI(a, 'T'); if (a > 0) arrow(g, [x, y], [x + (f[0] / a) * 1.2, y - (f[1] / a) * 1.2], '#30b553', 1.6); } g.text(t, x + 0.45, y - 0.6, { size: 0.62, align: 'left', color: g.sel ? g.fg : undefined }); } });
  part({ type: 'fcut', cat: CATS[4], name: 'Along a line', prefix: 'G', desc: 'Draws how the field changes from its one end to its other', instrument: true, pts: [[8, 0]], props: [{ key: 'what', label: 'Shows', type: 'select', options: ['auto', 'V', 'E', 'B', 'x', 'y'], names: { auto: 'The field’s strength', V: 'Potential', E: 'Electric field', B: 'Magnetic field', x: 'Its part along →', y: 'Its part along ↑' }, def: 'auto' }, { key: 'show', def: true, hidden: true }, { key: 'cs', label: 'Its size', type: 'range', def: 9, min: 5, max: 30, step: 0.5 }, { key: 'cx', def: 0, hidden: true }, { key: 'cy', def: 0, hidden: true }], cardSize: (p) => [p.cs, p.cs * 0.62],
    core: (c, P) => boxAround(P, 0.2), box: (c, P) => { const b = boxAround(P, 0.2), q = cardBox(c); return !q ? b : [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0] + q[2]), Math.max(b[3], q[1] + q[3])]; }, hit: (c, P, x, y, t) => segDist([x, y], ...P) <= 0.15 + t || inBox(cardBox(c), x, y, t * 0.2), label: () => '',
    draw(g, c, P) { g.ctx.save(); g.ctx.setLineDash([0.25, 0.15]); g.line(...P[0], ...P[1], g.sel ? g.fg : '#ff2d92', 1.2); g.ctx.restore(); g.circle(...P[0], 0.12, g.fg, g.bg); g.circle(...P[1], 0.12, g.fg, '#ff2d92'); },
    card(g, c, el, b) { const w = el.world, [A, B] = pointsOf(c), n = 160, L = dist2(A, B) * 10, V = [], what = w.waves ? 'W' : c.props.what === 'auto' ? w.show : ['x', 'y'].includes(c.props.what) ? c.props.what : c.props.what; if (!w.waves) w.ready(Math.max(0, w.done)); for (let i = 0; i <= n; i++) { const x = (A[0] + ((B[0] - A[0]) * i) / n) * U, y = -(A[1] + ((B[1] - A[1]) * i) / n) * U; let v; if (what === 'W') v = w.settings.wave === 'mean' ? w.W.at(x, y, w.W.mean) : w.W.at(x, y); else if (what === 'V') v = w.potential(x, y); else if (what === 'E') v = Math.hypot(...w.fieldE(x, y)); else if (what === 'B') v = Math.hypot(...w.fieldB(x, y)); else v = (w.show === 'E' ? w.fieldE(x, y) : w.fieldB(x, y))[what === 'x' ? 0 : 1]; V.push(v); }
      let lo = Math.min(0, ...V), hi = Math.max(0, ...V); if (what !== 'V' && what !== 'W') { const s = [...V].sort((a, d) => a - d); hi = Math.min(hi, Math.max(s[Math.floor(n * 0.97)] * 1.4, 0)); lo = Math.max(lo, Math.min(s[Math.floor(n * 0.03)] * 1.4, 0)); } if (hi - lo < 1e-15) hi = lo + 1; const E = what === 'E' || (w.show === 'E' && what !== 'B'), name = what === 'W' ? 'Wave' : what === 'V' ? 'Potential (V)' : E ? 'Field (V/m)' : 'Field (T)';
      boardChart(g, b, { lo: 0, hi: L, name: 'Place (mm)' }, { lo: lo - (hi - lo) * 0.04, hi: hi + (hi - lo) * 0.06, name, say: (v) => (v === 0 ? '0' : what === 'W' ? String(+v.toPrecision(2)) : fmtSI(v, '', 3, false)) }, (at) => chartLine(g, V.map((v, i) => at((i / n) * L, v)), '#ff2d92', 1.5)); } });
  part({ type: 'floop', cat: CATS[4], name: 'Closed loop', prefix: 'O', desc: 'Adds up the field all around a circle: Gauss’s law finds the charge in it, Ampère’s law the current', props: [mm('r', 'Radius', 30)], rad: () => true, box: (c) => boxAround([[c.x, c.y]], c.props.r / 10), hit: (c, P, x, y, t) => Math.abs(dist2([c.x, c.y], [x, y]) - c.props.r / 10) <= 0.12 + t, label: () => '', round: true,
    measures: [{ key: 'Q', label: 'Charge inside', unit: 'C', get: (e, w) => sumLoop(e, w)[0] }, { key: 'I', label: 'Current inside', unit: 'A', get: (e, w) => sumLoop(e, w)[1] }],
    draw(g, c, P, el) { g.ctx.save(); g.ctx.setLineDash([0.3, 0.18]); g.ctx.beginPath(); g.ctx.arc(c.x, c.y, c.props.r / 10, 0, 7); g.ctx.strokeStyle = g.sel ? g.fg : '#ff2d92'; g.ctx.lineWidth = g.lw * 1.3; g.ctx.stroke(); g.ctx.restore(); if (!el || el.world.waves) return; const [q, i] = sumLoop(el, el.world), w = el.world, t = [w.has.E && !Number.isNaN(q) ? fmtSI(Math.abs(q) < 1e-14 ? 0 : q, 'C') : '', w.has.B ? fmtSI(Math.abs(i) < 1e-4 ? 0 : i, 'A') : ''].filter(Boolean).join(' · '); g.text(t, c.x, c.y - c.props.r / 10 - 0.55, { size: 0.65, color: g.sel ? g.fg : undefined }); } });
  function sumLoop(e, w) {
    if (w.waves) return [NaN, NaN]; return w.keep('O' + e.id, () => { const n = 720, r = e.p.r / 1000, x0 = e.c.x * U, y0 = -e.c.y * U; let q = 0, i = 0; for (let k = 0; k < n; k++) { const a = ((k + 0.5) / n) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), x = x0 + r * c, y = y0 + r * s; if (w.has.E) { const [ex, ey] = w.fieldE(x, y); let er = 1; for (const o of w.solids) if (o.mat === 'insulator' && o.area.in(x, y)) er = o.p.er; q += (ex * c + ey * s) * er * (w.cut === 'point' ? 2 * Math.PI * r * Math.abs(c) * 0.5 : w.round ? Math.PI * Math.abs(x) : w.deep); } if (w.has.B) { const [bx, by] = w.fieldB(x, y); let mu = 1; for (const o of w.solids) if (o.mat === 'iron' && o.area.in(x, y)) mu = o.p.mu; i += (-bx * s + by * c) / mu; } } const d = (2 * Math.PI * r) / n; return [w.cut === 'point' ? sphere(e, w, r, x0, y0) : q * d * EPS0, w.round ? NaN : (i * d) / MU0]; });
  }
  /** Through a whole ball: what the charges in it send out (Gauss's law, added up over its surface). */
  const sphere = (e, w, r, x0, y0) => { let s = 0; const n = 900; for (let k = 0; k < n; k++) { const z = 1 - (2 * (k + 0.5)) / n, a = k * 2.39996323, q = Math.sqrt(1 - z * z), nx = q * Math.cos(a), ny = q * Math.sin(a), x = x0 + r * nx, y = y0 + r * ny, Z = r * z; for (const c of w.of('charge')) { const dx = x - c.c.x * U, dy = y + c.c.y * U, d = Math.sqrt(dx * dx + dy * dy + Z * Z); s += (KC * c.p.q * 1e-9 * (dx * nx + dy * ny + Z * z)) / d ** 3; } } return ((s * 4 * Math.PI * r * r) / n) * EPS0; };
  part({ type: 'fpattern', cat: CATS[4], name: 'Radiation pattern', prefix: 'J', desc: 'Shows into which directions the waves go: around antennas', props: [mm('r', 'Radius', 100)], rad: () => true, box: (c) => boxAround([[c.x, c.y]], c.props.r / 10), hit: (c, P, x, y, t) => Math.abs(dist2([c.x, c.y], [x, y]) - c.props.r / 10) <= 0.12 + t, label: () => '', round: true, measures: [{ key: 'a', label: 'Strongest direction', unit: '°', get: (e, w) => { const L = pattern(e, w); return L ? (L.indexOf(Math.max(...L)) * 360) / L.length : NaN; } }, { key: 'D', label: 'Directivity', unit: '×', get: (e, w) => { const L = pattern(e, w); return L ? (Math.max(...L) * L.length) / L.reduce((a, b) => a + b, 0) : NaN; } }],
    draw(g, c, P, el) { const R = c.props.r / 10, ctx = g.ctx; ctx.save(); ctx.setLineDash([0.3, 0.18]); ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, 7); ctx.strokeStyle = g.sel ? g.fg : '#ff2d92'; ctx.lineWidth = g.lw; ctx.stroke(); ctx.setLineDash([]); const L = el && pattern(el, el.world); if (L) { const top = Math.max(...L) || 1; ctx.beginPath(); L.forEach((v, i) => { const a = (i / L.length) * 2 * Math.PI, r = R * Math.sqrt(v / top); ctx[i ? 'lineTo' : 'moveTo'](c.x + r * Math.cos(a), c.y - r * Math.sin(a)); }); ctx.closePath(); ctx.fillStyle = '#ff2d92'; ctx.globalAlpha = 0.2; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = '#ff2d92'; ctx.lineWidth = g.lw * 1.3; ctx.stroke(); } ctx.restore(); } });
  const pattern = (e, w) => { if (!w.waves) return null; const L = [], r = e.p.r / 1000; for (let i = 0; i < 180; i++) { const a = (i / 90) * Math.PI; L.push(w.W.at(e.c.x * U + r * Math.cos(a), -e.c.y * U + r * Math.sin(a), w.W.mean)); } return Math.max(...L) > 1e-12 ? L : null; };

  /** Sends a capacitor or a coil to Circuit Lab: a small circuit with a part of its value. */
  function toCircuit(app, s, c, type) {
    const e = app.net?.els.get(c.id), w = app.world; if (!e || w.waves || (type === 'c' && (e.p.by !== 'volt' || other(e, w).length !== 1))) return;
    app.actions(s.parentNode, [['link', 'Save it for Circuit Lab', async () => { const v = type === 'c' ? w.capacitance(e, other(e, w)[0]) : w.inductance(e); if (!(v > 0)) return; const name = type === 'c' ? 'Capacitor' : 'Inductor', out = { v: 3, app: 'circuitlab', title: `${name} ${fmtSI(v, type === 'c' ? 'F' : 'H')}`, components: [{ id: 'p0', type: CIRCUIT[type][0], x: 0, y: 0, rot: 0, flip: false, props: { [CIRCUIT[type][1]]: +v.toPrecision(5) } }], wires: [] }; if (await app.saveBlob(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }), `${out.title}.crctlb`, 'Circuit Lab circuit', 'crctlb')) app.toast('Saved: open it in Circuit Lab'); }, 'wide']]);
  }
  const CIRCUIT = { c: ['capacitor', 'c'], l: ['inductor', 'l'] };

  /* ================= the kind ================= */
  labKind('fields', {
    label: 'Fields', say: 'Charges, magnets, coils, flying electrons, waves and antennas', code: 'f', cats: () => CATS, World: FieldWorld, free: true, fine: true, nudge: 0.1, not: 'Those are parts for fields: they need a fields scene',
    rate: [1e-13, 1e-3], rate0: 1e-9, rateText: (r) => `${fmtSI(r, 's', 2)}/s`, time: (t) => fmtSI(t, 's'), div: (t) => fmtSI(t, 's'), divs: [1e-12, 1e-11, 2e-11, 5e-11, 1e-10, 2e-10, 5e-10, 1e-9, 2e-9, 5e-9, 1e-8, 2e-8, 5e-8, 1e-7, 2e-7, 5e-7, 1e-6, 2e-6, 5e-6, 1e-5, 1e-4, 1e-3],
    keys: { q: 'charge', e: 'electrode', d: 'insulator', w: 'wire', c: 'coil', n: 'magnet', k: 'iron', p: 'particle', a: 'wsource', b: 'zone', x: 'fprobe', y: 'fshape' },
    settings: (s) => ({ show: ['E', 'B'].includes(s.show) ? s.show : 'auto', cut: ['flat', 'round', 'point'].includes(s.cut) ? s.cut : 'auto', deep: Number.isFinite(s.deep) ? clamp(s.deep, 0.1, 1e6) : 100, map: ['none', 'pot', 'str'].includes(s.map) ? s.map : 'pot', lines: s.lines !== false, equi: s.equi !== false, arrows: !!s.arrows, forces: !!s.forces, dense: Number.isFinite(s.dense) ? clamp(Math.round(s.dense), 4, 80) : 24, wave: s.wave === 'mean' ? 'mean' : 'now' }),
    snap: (app, x, y) => { const s = 0.5; return [Math.round(x / s) * s, Math.round(y / s) * s]; },
    tip: 'The board is a cut through things that go on straight into it. Charges alone are taken as points in space; “Round” turns everything about the vertical line in the middle: real coils, discs and balls.',
    inspect(app, host, cs, set) {
      const w = app.world, s = app.section(host, 'Fields');
      if (w?.waves) { app.row(s, 'Shows', app.dropdown([{ value: 'now', label: 'The waves' }, { value: 'mean', label: 'Their strength' }], cs.wave, (v) => set('wave', v))); return; }
      app.row(s, 'Field', app.dropdown([{ value: 'auto', label: 'Automatic' }, { value: 'E', label: 'Electric' }, { value: 'B', label: 'Magnetic' }], cs.show, (v) => set('show', v)));
      app.row(s, 'Things are', app.dropdown([{ value: 'auto', label: 'Automatic' }, { value: 'flat', label: 'Straight into the board' }, { value: 'round', label: 'Round, about the axis' }, { value: 'point', label: 'Points in space' }], cs.cut, (v) => set('cut', v)));
      if (w && w.cut === 'flat') app.row(s, 'Depth into the board', app.numberInput(cs.deep, 'mm', (v) => set('deep', v), { min: 0.1, max: 1e6 })).title = 'Forces, charges, capacitances and inductances are for this much of it';
      app.row(s, 'Colors', app.dropdown([{ value: 'none', label: 'None' }, { value: 'pot', label: w?.show === 'B' ? 'Strength' : 'Potential' }, ...(w?.show === 'B' ? [] : [{ value: 'str', label: 'Strength' }])], w?.show === 'B' && cs.map === 'str' ? 'pot' : cs.map, (v) => set('map', v)));
      app.row(s, 'Field lines', app.toggle(cs.lines, (v) => set('lines', v))); if (cs.lines) app.row(s, 'How many', app.numberInput(cs.dense, '', (v) => set('dense', v), { min: 4, max: 80, int: true }));
      if (w?.show !== 'B') app.row(s, 'Lines of equal potential', app.toggle(cs.equi, (v) => set('equi', v))); app.row(s, 'Arrows', app.toggle(cs.arrows, (v) => set('arrows', v))); app.row(s, 'Force arrows', app.toggle(cs.forces, (v) => set('forces', v)));
      if (w && (w.has.E || w.has.B) && w.cut !== 'point') { const r = app.row(s, 'Energy in the field', document.createElement('span')); r.lastChild.className = 'ival'; w.ready(0); r.lastChild.textContent = fmtSI(w.energyIn(), 'J'); }
    },
    stickers: (item) => [{ key: 'bFields', items: [item('platecap', 'Plate capacitor', () => MADE.platecap()), item('electromagnet', 'Electromagnet', () => MADE.electromagnet()), item('array', 'Row of antennas', () => MADE.antennas())] }],
  });
  Object.assign(KINDS.fields, { CIRCUIT });
}
