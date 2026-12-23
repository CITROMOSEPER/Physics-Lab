'use strict';
// Water, oil, honey, sand, gravel and jelly: thousands of small particles beside the rigid bodies (js/physics.js).
//
// They are moved by positions (position-based dynamics): each step they fall freely, then are put right a few times
// over: a liquid's particles are pushed apart until it is nowhere denser than it should be; grains don't overlap and
// rub on each other; jelly's are tied to their neighbours. What a particle is pushed with where it meets a body, the
// body is pushed back with, over the next steps, through its joints: so things float, and water turns a wheel.
//
// Everything is as if it were 1 cm thick: water has 10 kg to a square metre of the board. SI units, y up.

const MATTER = {
  // visc: how much of the difference in speed to its neighbours a particle gives up in a step (under 1, or it overshoots)
  water: { rho: 10, liquid: true, visc: 0.12, color: '#1e90ff' },
  oil: { rho: 8, liquid: true, visc: 0.4, color: '#d9a400' },
  honey: { rho: 14, liquid: true, visc: 0.9, color: '#e07b00' },
  sand: { rho: 16, mu: 0.6, color: '#d9b36c' },
  gravel: { rho: 20, mu: 1, color: '#8e8e93' },
  jelly: { rho: 10, mu: 0.5, color: '#ff5fa2', bonds: true },
};
const MATTERS = Object.keys(MATTER);

const LISTS = ['x', 'y', 'px', 'py', 'vx', 'vy', 'im', 'dx', 'dy', 'rho', 'gx', 'gy', 'den', 'lam', 'wall'];

class Grains {
  /** s: how far apart they are (m). fills: [{ mat, poly }] in metres. taps: [{ mat, x, y, ux, uy, speed, width, shut }]. */
  constructor(world, s, fills, taps, bounds) {
    this.world = world; this.s = s; this.H = 2.1 * s; this.taps = taps; this.bounds = bounds;
    this.each = s * s * Math.sqrt(3) / 2;                       // the area one stands for
    const pts = [];
    // (jelly first: its particles keep their places in the lists, for its ties)
    for (const f of [...fills].sort((a, b) => !!MATTER[b.mat].bonds - !!MATTER[a.mat].bonds)) pts.push(...Grains.fill(f.poly, s).map(([x, y]) => [x, y, MATTERS.indexOf(f.mat), f]));
    const cap = this.cap = Math.max(pts.length, taps.length ? Grains.MOST : 0);
    for (const k of LISTS) this[k] = new Float64Array(cap);
    this.blob = new Int32Array(cap); this.mat = new Uint8Array(cap); this.tone = new Uint8Array(cap); this.sticky = 0;
    this.n = 0;
    for (const [x, y, m] of pts) this.put(x, y, m, 0, 0);
    this.sticky = pts.filter((p) => MATTER[MATTERS[p[2]]].bonds).length;
    this.bonds = [];
    for (let i = 0; i < this.sticky; i++) this.blob[i] = -1 - fills.indexOf(pts[i][3]);
    for (let i = 0; i < this.sticky; i++) for (let j = i + 1; j < this.sticky; j++) if (pts[i][3] === pts[j][3]) { const d = Math.hypot(this.x[i] - this.x[j], this.y[i] - this.y[j]); if (d < 2.05 * s) this.bonds.push([i, j, d]); }
    // How dense a liquid is at rest: its particles in an even pattern.
    const W = (r) => (r < this.H ? (1 - r / this.H) ** 3 : 0), h = Math.sqrt(3) / 2;
    let rho = 0, den = 0, all = 0;
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const r = Math.hypot((a + b / 2) * s, b * h * s); rho += W(r); if (r > 0 && r < this.H) all += 1 - r / this.H; if (r > 0 && r < this.H) den += ((3 * (1 - r / this.H) ** 2) / this.H) ** 2; }
    this.rho0 = rho; this.around = all; this.eps = (den / (rho * rho)) * 0.02;
    this.F = new Float64Array(world.n);
    // What the rows beyond a wall this far away would add.
    this.edge = Float64Array.from({ length: 65 }, (_, i) => { const d = (i / 64) * this.H + 0.366 * s; let sum = 0; for (let a = 0; a < 3; a++) for (let b = -24; b <= 24; b++) sum += W(Math.hypot(d + a * h * s, (b / 8) * s)) / 8; return sum; });
    this.pairs = new Int32Array(8192); this.dry = new Int32Array(8192); this.gu = new Float64Array(8192); this.gv = new Float64Array(8192); this.touch = [];
    this.wet = Uint8Array.from(MATTERS, (q) => (MATTER[q].liquid ? 1 : 0));
    this.dir = [world.gx, world.gy];
  }
  static MOST = 1200;                          // (about what a computer keeps up with)
  /** Points of an even pattern inside an outline. */
  static fill(P, s) {
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), x1 = Math.max(...xs), y1 = Math.max(...ys), out = [], h = (s * Math.sqrt(3)) / 2, m = s * 0.5;
    let row = 0, k = 1;
    for (let y = Math.min(...ys) + m; y <= y1 - m + 1e-9; y += h, row++) for (let x = Math.min(...xs) + m + (row % 2 ? s / 2 : 0); x <= x1 - m + 1e-9; x += s) if (inPoly(P, x, y)) { k = (k * 16807) % 2147483647; out.push([x + ((k % 100) / 100 - 0.5) * s * 0.06, y]); }      // (a hair off the pattern, as nothing real is so even)
    return out;
  }
  put(x, y, m, vx, vy) {
    if (this.n >= this.cap) return false;
    const i = this.n++;
    this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy; this.mat[i] = m; this.im[i] = 1 / (MATTER[MATTERS[m]].rho * this.each);
    this.tone[i] = (i * 7919) % 3;
    return true;
  }
  drop(i) { const j = --this.n; if (i !== j) for (const k of ['x', 'y', 'px', 'py', 'vx', 'vy', 'im', 'mat', 'tone']) this[k][i] = this[k][j]; }
  /** On into a world made anew (values changed while it ran): what was poured in comes along. */
  move(world, made) {
    this.world = world;
    if (made) this.taps = made.taps.map((t, i) => ({ ...t, owed: this.taps[i]?.owed || 0 }));
    if (this.F.length !== world.n) this.F = new Float64Array(world.n);
    return this;
  }
  /** Room for more. */
  grow(cap) {
    if (cap <= this.cap) return;
    this.cap = cap;
    for (const k of LISTS) { const a = new Float64Array(cap); a.set(this[k]); this[k] = a; }
    for (const k of ['mat', 'tone']) { const a = new Uint8Array(cap); a.set(this[k]); this[k] = a; }
    const a = new Int32Array(cap); a.set(this.blob); this.blob = a;
    this.cell = this.who = null;
  }
  /* Poured by hand, while it runs: a round spot filled wherever there is room, so a stream comes of holding still and a
     line of moving along. stroke: jelly of one stroke holds together. Gives how many were added, or −1 when it is full. */
  sprinkle(x, y, r, mat, stroke) {
    this.grow(Grains.MOST);
    const { s } = this, m = MATTERS.indexOf(mat), h = (s * Math.sqrt(3)) / 2, near = (s * 0.92) ** 2, L = Math.max(1, Math.round(r / s)), old = [];
    let added = 0;
    for (let i = 0; i < this.n; i++) if ((this.x[i] - x) ** 2 + (this.y[i] - y) ** 2 < (r + 3 * s) ** 2) old.push(i);
    const solid = this.world.bodies.filter((b) => b.collide && (b.x - x) ** 2 + (b.y - y) ** 2 < (b.r + r + s) ** 2).flatMap((b) => b.shapes.map((q) => { const p = placed(q, b); return { p: p.p, sides: sides(p.p), open: q.open, r: q.r + s * 0.45 }; }));
    for (let a = -L - 1; a <= L + 1; a++) for (let b = -L - 1; b <= L + 1; b++) {
      const u = x + (b + (a & 1) / 2) * s, v = y + a * h;
      if ((u - x) ** 2 + (v - y) ** 2 > r * r + 1e-12) continue;
      if (old.some((i) => (this.x[i] - u) ** 2 + (this.y[i] - v) ** 2 < near) || solid.some((q) => this.away(q, u, v) < q.r)) continue;
      if (this.n >= this.cap) return added || -1;
      let i = this.n;
      this.put(u, v, m, 0, 0);
      if (MATTER[mat].bonds) {                                  // (jelly keeps to the front of the lists: the first loose particle makes way)
        const k = this.sticky++;
        if (k !== i) for (const q of ['x', 'y', 'vx', 'vy', 'im', 'mat', 'tone']) [this[q][k], this[q][i]] = [this[q][i], this[q][k]];
        if (k !== i) { const at = old.indexOf(k); if (at >= 0) old[at] = i; }
        i = k; this.blob[i] = stroke;
        for (let j = 0; j < i; j++) if (this.blob[j] === stroke) { const d = Math.hypot(this.x[j] - u, this.y[j] - v); if (d < 2.05 * s) this.bonds.push([i, j, d]); }
      }
      old.push(i); added++;
    }
    return added;
  }
  /** Takes away what is in a round spot. */
  wipe(x, y, r) {
    const gone = (i) => (this.x[i] - x) ** 2 + (this.y[i] - y) ** 2 < r * r;
    for (let i = this.n - 1; i >= this.sticky; i--) if (gone(i)) this.drop(i);
    for (let i = this.sticky - 1; i >= 0; i--) if (gone(i)) {      // (jelly: its ties go with it, the last of the jelly takes its place)
      const l = --this.sticky;
      this.bonds = this.bonds.filter((b) => b[0] !== i && b[1] !== i).map(([a, b, d]) => [a === l ? i : a, b === l ? i : b, d]);
      for (const q of ['x', 'y', 'vx', 'vy', 'im', 'mat', 'tone', 'blob']) this[q][i] = this[q][l];
      this.drop(l);
    }
  }

  step(h) {
    const { world: w, x, y, px, py, vx, vy, mat, bounds: B } = this, top = 14;
    this.pour(h);
    const damp = 1 - Math.min(0.5, w.air * h);
    for (let i = 0; i < this.n; i++) {
      vx[i] = (vx[i] + w.gx * h) * damp; vy[i] = (vy[i] + w.gy * h) * damp;
      const v = Math.hypot(vx[i], vy[i]);
      if (v > top) { vx[i] *= top / v; vy[i] *= top / v; }
      px[i] = x[i]; py[i] = y[i];
      x[i] += vx[i] * h; y[i] += vy[i] * h;
    }
    for (let i = this.n - 1; i >= this.sticky; i--) if (!(x[i] > B[0] && x[i] < B[2] && y[i] > B[1] && y[i] < B[3])) this.drop(i);
    for (let i = 0; i < this.sticky; i++) { x[i] = clamp(x[i], B[0] - 1, B[2] + 1) || 0; y[i] = clamp(y[i], B[1] - 1, B[3] + 1) || 0; }
    this.F.fill(0);
    if (!this.n) return;
    this.sort(); this.meet(); this.shores();
    for (let k = 0; k < 4; k++) { this.liquid(); this.solid(); this.tie(); this.bodies(h); if (this.d) { this.solid(); this.tie(); this.bodies(h); } }      // (grains need it more often than a liquid)
    this.seep();
    const rest = 0.003 * this.s, dry = MATTERS.map((m) => !MATTER[m].liquid);
    for (let i = 0; i < this.n; i++) {
      const a = x[i] - px[i], b = y[i] - py[i];
      if (dry[mat[i]] && a * a + b * b < rest * rest) { x[i] = px[i]; y[i] = py[i]; vx[i] = vy[i] = 0; continue; }     // (a grain that hardly moved stays put: a heap stays a heap)
      vx[i] = a / h; vy[i] = b / h;
    }
    this.smooth(h);
  }
  pour(h) {
    for (const t of this.taps) {
      if (t.shut) { t.owed = 0; continue; }
      t.owed = (t.owed || 0) + h * t.speed;
      while (t.owed >= this.s * 0.9) {
        t.owed -= this.s * 0.9;
        const k = Math.max(1, Math.round(t.width / this.s)), m = MATTERS.indexOf(t.mat);
        for (let i = 0; i < k; i++) {
          const o = (i - (k - 1) / 2) * this.s;
          if (this.n >= this.cap) this.drop(this.sticky + (this.old = ((this.old || 0) + 97) % Math.max(1, this.n - this.sticky)));      // (full: one that is there goes)
          this.put(t.x + t.ux * t.owed - t.uy * o, t.y + t.uy * t.owed + t.ux * o, m, t.ux * t.speed, t.uy * t.speed);
        }
      }
    }
  }

  /** Which are near which: sorted into squares as wide as they reach. */
  sort() {
    const { n, x, y, H } = this;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) { if (x[i] < x0) x0 = x[i]; if (x[i] > x1) x1 = x[i]; if (y[i] < y0) y0 = y[i]; if (y[i] > y1) y1 = y[i]; }
    const W = Math.floor((x1 - x0) / H) + 1, T = Math.floor((y1 - y0) / H) + 1, cells = W * T;
    if (!this.start || this.start.length < cells + 1) this.start = new Int32Array(cells + 1 + (cells >> 1));
    if (!this.cell || this.cell.length < n) { this.cell = new Int32Array(this.cap); this.list = new Int32Array(this.cap); }
    const { start, cell, list } = this;
    start.fill(0, 0, cells + 1);
    for (let i = 0; i < n; i++) { const c = Math.floor((x[i] - x0) / H) + W * Math.floor((y[i] - y0) / H); cell[i] = c; start[c + 1]++; }
    for (let c = 0; c < cells; c++) start[c + 1] += start[c];
    const at = this.at && this.at.length >= cells ? this.at : (this.at = new Int32Array(cells + (cells >> 1) + 1));
    for (let c = 0; c < cells; c++) at[c] = start[c];
    for (let i = 0; i < n; i++) list[at[cell[i]]++] = i;
    Object.assign(this, { x0, y0, W, T });
    // For each liquid particle, those near it that come later (who, from … on, near); and pairs with a grain in them.
    const wet = this.wet, mat = this.mat, H2 = H * H, s2 = (this.s * 1.15) ** 2;
    if (!this.who || this.who.length < n + 1) { this.who = new Int32Array(this.cap + 1); this.from = new Int32Array(this.cap + 2); }
    const { who, from } = this;
    let P = this.pairs, Q = this.dry, m = 0, d = 0, w = 0;
    for (let c = 0; c < cells; c++) {
      const a = start[c], b = start[c + 1];
      if (a === b) continue;
      const cx = c % W, right = cx + 1 < W, up = c + W < cells, lo = up ? start[c + W - (cx > 0 ? 1 : 0)] : 0, hi = up ? start[c + W + (right ? 1 : 0) + 1] : 0, end = right ? start[c + 2] : b, most = (b - a) * (end - a + hi - lo);
      if (m + most > P.length) { P = new Int32Array((m + most) * 2); P.set(this.pairs); this.pairs = P; this.gu = new Float64Array(P.length); this.gv = new Float64Array(P.length); }
      if (d + 2 * most > Q.length) { Q = new Int32Array((d + 2 * most) * 2); Q.set(this.dry); this.dry = Q; }
      for (let k = a; k < b; k++) {
        const i = list[k], X = x[i], Y = y[i], liquid = wet[mat[i]];
        if (liquid) { who[w] = i; from[w++] = m; }
        for (let part = 0; part < 2; part++) for (let l = part ? lo : k + 1, e = part ? hi : end; l < e; l++) {
          const j = list[l], u = X - x[j], v = Y - y[j], r2 = u * u + v * v;
          if (liquid && wet[mat[j]]) { if (r2 < H2) P[m++] = j; } else if (r2 < s2) { Q[d++] = i; Q[d++] = j; }
        }
      }
    }
    from[w] = m;
    this.wets = w; this.m = m; this.d = d;
  }
  /** Which bodies are near which particles. */
  meet() {
    const { world: w, s, H, x0, y0, W, T, start, list } = this, out = this.touch = [];
    for (const b of w.bodies) if (b.collide) for (const q of b.shapes) {
      const p = placed(q, b), pad = q.r + H;
      let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
      for (const [u, v] of p.p) { a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
      const i0 = Math.max(0, Math.floor((a0 - pad - x0) / H)), i1 = Math.min(W - 1, Math.floor((a1 + pad - x0) / H)), j0 = Math.max(0, Math.floor((b0 - pad - y0) / H)), j1 = Math.min(T - 1, Math.floor((b1 + pad - y0) / H));
      const near = [];
      for (let j = j0; j <= j1; j++) for (let k = start[j * W + i0], e = i1 >= i0 ? start[j * W + i1 + 1] : 0; k < e; k++) near.push(list[k]);
      if (near.length) out.push({ b, r: q.r + s / 2, p: p.p, sides: sides(p.p), open: q.open, near, box: [a0 - q.r - s, b0 - q.r - s, a1 + q.r + s, b1 + q.r + s] });
    }
  }

  liquid() {
    const { n, wets, who, from, pairs: P, gu, gv, x, y, dx, dy, rho, gx, gy, den, lam, im, H, rho0, wall } = this, w0 = 1 / (10 * this.each);
    if (!wets) return;
    for (let i = 0; i < n; i++) { rho[i] = 1 + wall[i]; gx[i] = gy[i] = den[i] = dx[i] = dy[i] = lam[i] = 0; }
    const iH = 1 / H, c = -3 / (H * rho0), e = this.eps * w0, i0 = 1 / rho0;
    for (let a = 0; a < wets; a++) {
      const i = who[a], X = x[i], Y = y[i], W = im[i];
      let R = 0, U = 0, V = 0, D = 0;
      for (let k = from[a], b = from[a + 1]; k < b; k++) {
        const j = P[k], p = X - x[j], q = Y - y[j], r = Math.sqrt(p * p + q * q) + 1e-12, h = 1 - r * iH;
        if (h <= 0) { gu[k] = gv[k] = 0; continue; }
        const h2 = h * h, g = (c * h2) / r, u = p * g, v = q * g, g2 = u * u + v * v;
        gu[k] = u; gv[k] = v;
        R += h2 * h; U += u; V += v; D += g2 * im[j];
        rho[j] += h2 * h; gx[j] -= u; gy[j] -= v; den[j] += g2 * W;
      }
      rho[i] += R; gx[i] += U; gy[i] += V; den[i] += D;
    }
    let any = false;
    for (let a = 0; a < wets; a++) { const i = who[a], C = rho[i] * i0 - 1; if (C > 0) { lam[i] = -C / (im[i] * (gx[i] * gx[i] + gy[i] * gy[i]) + den[i] + e); any = true; } }
    if (!any) return;
    for (let a = 0; a < wets; a++) {
      const i = who[a], L = lam[i];
      let U = 0, V = 0;
      for (let k = from[a], b = from[a + 1]; k < b; k++) { const j = P[k], l = L + lam[j]; if (l === 0) continue; const u = gu[k] * l, v = gv[k] * l; U += u; V += v; dx[j] -= u; dy[j] -= v; }
      dx[i] += U; dy[i] += V;
    }
    for (let a = 0; a < wets; a++) { const i = who[a]; x[i] += dx[i] * im[i]; y[i] += dy[i] * im[i]; }
  }
  solid() {
    const { d: m, dry: P, x, y, px, py, mat, im, s, wet } = this;
    this.rub ||= Float64Array.from(MATTERS, (q) => MATTER[q].mu || 0);
    if (!m) return;
    for (let k = 0; k < m; k += 2) {
      const i = P[k], j = P[k + 1], wi = wet[mat[i]], wj = wet[mat[j]];
      let a = x[i] - x[j], b = y[i] - y[j];
      const r2 = a * a + b * b;
      if (r2 >= s * s) continue;
      const r = Math.sqrt(r2) || 1e-9, pen = s - r, W = im[i] + im[j];
      a /= r; b /= r;
      const l = pen / W;
      x[i] += a * l * im[i]; y[i] += b * l * im[i]; x[j] -= a * l * im[j]; y[j] -= b * l * im[j];
      if (wi || wj) continue;
      const u = x[i] - px[i] - x[j] + px[j], v = y[i] - py[i] - y[j] + py[j], n = u * a + v * b, tx = u - n * a, ty = v - n * b, t = Math.sqrt(tx * tx + ty * ty);
      if (t < 1e-12) continue;
      const f = Math.min(1, (0.5 * (this.rub[mat[i]] + this.rub[mat[j]]) * pen) / t) / W;
      x[i] -= tx * f * im[i]; y[i] -= ty * f * im[i]; x[j] += tx * f * im[j]; y[j] += ty * f * im[j];
    }
  }
  tie() {
    const { x, y } = this;
    for (const [i, j, d] of this.bonds) { const a = x[i] - x[j], b = y[i] - y[j], r = Math.hypot(a, b) || 1e-9, l = (0.12 * (d - r)) / r / 2; x[i] += a * l; y[i] += b * l; x[j] -= a * l; y[j] -= b * l; }
  }
  /** How far a spot is from a shape (inside: less than nothing), and which way is out (nx, ny). */
  away(t, X, Y) {
    const p = t.p, S = t.sides, open = t.open;
    if (p.length === 1) { const a = X - p[0][0], c = Y - p[0][1], d = Math.sqrt(a * a + c * c) || 1e-9; this.nx = a / d; this.ny = c / d; return d; }
    let inside = p.length > 2, best = -Infinity, bs = null, near = Infinity, qx = 0, qy = 0;
    for (let k = 0; k < S.length; k++) {
      const q = S[k], d = (X - q[0]) * q[4] + (Y - q[1]) * q[5];
      if (d > 0) inside = false;
      if (open && open[k]) continue;                    // (a seam between two pieces of one shape: nothing is pushed out there)
      if (d > best) { best = d; bs = q; }
      const ex = q[2] - q[0], ey = q[3] - q[1], L = ex * ex + ey * ey || 1e-18;
      let u = ((X - q[0]) * ex + (Y - q[1]) * ey) / L; u = u < 0 ? 0 : u > 1 ? 1 : u;
      const cx = q[0] + u * ex, cy = q[1] + u * ey, e = (X - cx) * (X - cx) + (Y - cy) * (Y - cy);
      if (e < near) { near = e; qx = cx; qy = cy; }
    }
    if (!bs) return Infinity;
    near = Math.sqrt(near);
    if (near < 1e-9 || (inside && !open)) { this.nx = bs[4]; this.ny = bs[5]; return inside ? best : 0; }
    const k = (inside ? -1 : 1) / near;
    this.nx = (X - qx) * k; this.ny = (Y - qy) * k;
    return inside ? -near : near;
  }
  /* Beside a wall or a body a liquid has neighbours on one side only: what is missing there counts as there, or it
     would crowd against them and lift too little. */
  shores() {
    const { x, y, mat, wet, wall, s, H, edge } = this, k = (edge.length - 1) / H;
    wall.fill(0, 0, this.n);
    for (const t of this.touch) {
      const r0 = t.r - s / 2;
      for (const i of t.near) {
        if (!wet[mat[i]]) continue;
        const d = Math.max(0, this.away(t, x[i], y[i]) - r0);
        if (d < H) wall[i] = Math.max(wall[i], edge[Math.floor(d * k)]);
      }
    }
  }
  bodies(h) {
    const { x, y, px, py, mat, im, F, wet } = this;
    for (const t of this.touch) {
      const { b, r, box } = t, wb = b.im, iI = b.iI, k3 = 3 * b.i;
      for (const i of t.near) {
        const X = x[i], Y = y[i];
        if (X < box[0] || X > box[2] || Y < box[1] || Y > box[3]) continue;
        const far = this.away(t, X, Y), pen = r - far;
        if (pen <= 0) continue;
        const nx = this.nx, ny = this.ny;
        const rx = X - nx * (r - pen) - b.x, ry = Y - ny * (r - pen) - b.y, wp = im[i];
        const cn = rx * ny - ry * nx, l = pen / (wp + wb + cn * cn * iI);
        x[i] += nx * l * wp; y[i] += ny * l * wp;
        let ix = nx * l, iy = ny * l;
        const mu = wet[mat[i]] ? 0 : Math.sqrt(b.mu * MATTER[MATTERS[mat[i]]].mu);
        if (mu) {
          const u = x[i] - px[i] - (b.vx - b.w * ry) * h, v = y[i] - py[i] - (b.vy + b.w * rx) * h, slip = -u * ny + v * nx, ct = rx * nx + ry * ny, wt = wp + wb + ct * ct * iI;
          const f = clamp(-slip / wt, -mu * l, mu * l);
          x[i] -= ny * f * wp; y[i] += nx * f * wp; ix -= ny * f; iy += nx * f;
        }
        if (wb) { const q = 1 / (h * h); F[k3] -= ix * q; F[k3 + 1] -= iy * q; F[k3 + 2] -= (rx * iy - ry * ix) * q; }
      }
    }
  }
  /* Where a body lies on another, or against it, no particle fits between them, but a liquid would seep in: its pressure
     there is that of the depth, or a block on the floor of a tank would never come up. */
  seep() {
    const { s, touch, x, y, mat, wet, rho, rho0 } = this, w = this.world, g = Math.hypot(w.gx, w.gy);
    if (!this.wets || g < 1e-9) return;
    const ux = -w.gx / g, uy = -w.gy / g;                          // (up, and how high something is)
    if (this.met !== w.pairs) { this.met = w.pairs; this.meets = new Map(); for (const [a, b] of w.pairs) for (const [p, q] of [[a, b], [b, a]]) { if (!this.meets.has(p)) this.meets.set(p, new Set()); this.meets.get(p).add(q); } }
    for (const t of touch) {
      const b = t.b, may = this.meets.get(b);
      if (!b.im || !may) continue;
      const by = touch.filter((q) => may.has(q.b) && q.box[0] < t.box[2] && q.box[2] > t.box[0] && q.box[1] < t.box[3] && q.box[3] > t.box[1]);
      if (!by.length) continue;
      // How high the liquid stands on either side of it, how low it reaches, and how heavy it is.
      const top = [-Infinity, -Infinity], c = b.x * uy - b.y * ux;
      let low = Infinity, sum = 0, n = 0;
      for (const i of t.near) {
        if (!wet[mat[i]] || rho[i] < 0.8 * rho0 || this.away(t, x[i], y[i]) > t.r + s) continue;
        const v = x[i] * ux + y[i] * uy, k = x[i] * uy - y[i] * ux < c ? 0 : 1;
        if (v > top[k]) top[k] = v;
        if (v < low) low = v;
        sum += MATTER[MATTERS[mat[i]]].rho; n++;
      }
      if (n < 3) continue;
      const level = (top[0] > -Infinity && top[1] > -Infinity ? (top[0] + top[1]) / 2 : Math.max(...top)) + s / 2, k3 = 3 * b.i;
      const press = (X, Y, nx, ny, long) => {                      // (X, Y): on the outline, (nx, ny): out of it
        const v = X * ux + Y * uy, a = X + nx * s / 2, d = Y + ny * s / 2;
        if (v >= level || v < low - 1.5 * s) return;
        if (!by.some((q) => this.away(q, a, d) < q.r)) return;     // (the other one finds the same gap from its own side)
        const f = (sum / n) * g * (level - v) * long;
        this.F[k3] -= nx * f; this.F[k3 + 1] -= ny * f; this.F[k3 + 2] -= ((X - b.x) * ny - (Y - b.y) * nx) * f;
      };
      const R = t.r - s / 2;
      if (t.p.length === 1) { const m = Math.max(12, Math.round((2 * Math.PI * R) / s)); for (let k = 0; k < m; k++) { const a = (2 * Math.PI * k) / m, nx = Math.cos(a), ny = Math.sin(a); press(t.p[0][0] + nx * R, t.p[0][1] + ny * R, nx, ny, (2 * Math.PI * R) / m); } continue; }
      t.sides.forEach((q, k) => {
        if (t.open && t.open[k]) return;
        const L = Math.hypot(q[2] - q[0], q[3] - q[1]), m = Math.max(1, Math.round(L / s));
        for (let j = 0; j < m; j++) { const u = (j + 0.5) / m; press(q[0] + (q[2] - q[0]) * u + q[4] * R, q[1] + (q[3] - q[1]) * u + q[5] * R, q[4], q[5], L / m); }
      });
    }
  }
  /** Neighbours in a liquid come to move alike: the thicker it is, the more. A lighter one rises through a heavier. */
  smooth(h) {
    const { wets, who, from, pairs: P, x, y, vx, vy, dx, dy, mat, im, H, rho0 } = this, w = this.world, iH = 1 / H;
    if (!wets) return;
    this.thick ||= Float64Array.from(MATTERS, (q) => MATTER[q].visc || 0);
    const thick = this.thick, most = 2 * this.each, all = 1 / this.around;
    dx.fill(0, 0, this.n); dy.fill(0, 0, this.n);
    for (let a = 0; a < wets; a++) {
      const i = who[a], X = x[i], Y = y[i], A = vx[i], B = vy[i], mi = mat[i], ti = thick[mi];
      let U = 0, V = 0;
      for (let k = from[a], b = from[a + 1]; k < b; k++) {
        const j = P[k], p = X - x[j], r = Y - y[j], q = 1 - Math.sqrt(p * p + r * r) * iH;
        if (q <= 0) continue;
        const mj = mat[j], c = Math.min(ti, thick[mj]) * q * all, u = (vx[j] - A) * c, v = (vy[j] - B) * c;
        U += u; V += v; dx[j] -= u; dy[j] -= v;
        if (mi !== mj) { const f = (clamp(1 / im[i] - 1 / im[j], -most, most) * q * h * 5) / rho0; U += w.gx * f * im[i]; V += w.gy * f * im[i]; dx[j] -= w.gx * f * im[j]; dy[j] -= w.gy * f * im[j]; }
      }
      dx[i] += U; dy[i] += V;
    }
    for (let a = 0; a < wets; a++) { const i = who[a]; vx[i] += dx[i]; vy[i] += dy[i]; }
  }
  energy() { let ke = 0, pe = 0; const w = this.world; for (let i = 0; i < this.n; i++) { const m = 1 / this.im[i]; ke += 0.5 * m * (this.vx[i] ** 2 + this.vy[i] ** 2); pe -= m * (w.gx * this.x[i] + w.gy * this.y[i]); } return { ke, pe }; }
}

/* ================= outlines drawn by hand ================= */

const cross3 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Does an outline cross itself? */
function crosses(P) {
  const n = P.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = P[i], b = P[(i + 1) % n], c = P[j], d = P[(j + 1) % n];
    if (cross3(a, b, c) * cross3(a, b, d) < 0 && cross3(c, d, a) * cross3(c, d, b) < 0) return true;
  }
  return false;
}
function hull(P) {
  const s = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l) => { const h = []; for (const p of l) { while (h.length > 1 && cross3(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(s), ...half(s.reverse())];
}
/** Convex pieces of an outline (anticlockwise): [{ p, open }], open: which sides are only seams between pieces. */
function pieces(P) {
  const n = P.length, V = P.map((_, i) => i), tris = [];
  let guard = 0;
  while (V.length > 3 && guard++ < 5000) {
    let cut = -1, best = -1;
    for (let k = 0; k < V.length; k++) {
      const a = V[(k + V.length - 1) % V.length], b = V[k], c = V[(k + 1) % V.length], A = cross3(P[a], P[b], P[c]);
      if (A <= 1e-12) { if (Math.abs(A) <= 1e-12 && best < 0) cut = k; continue; }
      if (V.some((q) => q !== a && q !== b && q !== c && cross3(P[a], P[b], P[q]) >= 0 && cross3(P[b], P[c], P[q]) >= 0 && cross3(P[c], P[a], P[q]) >= 0)) continue;
      // (the ear least like a needle)
      const L = Math.max(dist2(P[a], P[b]), dist2(P[b], P[c]), dist2(P[c], P[a])), good = A / (L * L);
      if (good > best) { best = good; cut = k; }
    }
    if (cut < 0) return null;
    const a = V[(cut + V.length - 1) % V.length], b = V[cut], c = V[(cut + 1) % V.length];
    if (cross3(P[a], P[b], P[c]) > 1e-12) tris.push([a, b, c]);
    V.splice(cut, 1);
  }
  if (V.length === 3 && cross3(P[V[0]], P[V[1]], P[V[2]]) > 1e-12) tris.push(V);
  // Pieces that are convex together become one.
  for (let done = false; !done;) {
    done = true;
    for (let i = 0; i < tris.length && done; i++) for (let j = i + 1; j < tris.length && done; j++) {
      const A = tris[i], B = tris[j];
      for (let k = 0; k < A.length; k++) {
        const a = A[k], b = A[(k + 1) % A.length], q = B.indexOf(b);
        if (q < 0 || B[(q + 1) % B.length] !== a) continue;
        const m = [...A.slice(k + 1), ...A.slice(0, k + 1), ...Array.from({ length: B.length - 2 }, (_, t) => B[(q + 2 + t) % B.length])];
        if (m.length <= 12 && m.every((_, t) => cross3(P[m[t]], P[m[(t + 1) % m.length]], P[m[(t + 2) % m.length]]) > -1e-12)) { tris[i] = m; tris.splice(j, 1); done = false; }
        break;
      }
    }
  }
  return tris.map((T) => { const open = T.map((a, k) => T[(k + 1) % T.length] !== (a + 1) % n); return { p: T.map((i) => P[i]), open: open.some(Boolean) ? open : null }; });
}
/** A line drawn by hand, with only the points it needs (tol: how far it may be off). */
function simplify(P, tol) {
  if (P.length < 3) return P;
  let d = 0, k = 0;
  for (let i = 1; i < P.length - 1; i++) { const q = segDist(P[i], P[0], P[P.length - 1]); if (q > d) { d = q; k = i; } }
  return d <= tol ? [P[0], P[P.length - 1]] : [...simplify(P.slice(0, k + 1), tol).slice(0, -1), ...simplify(P.slice(k), tol)];
}
