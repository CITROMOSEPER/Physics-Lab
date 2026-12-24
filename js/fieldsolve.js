'use strict';
// Solvers for the fields: electric and magnetic ones that stand still, on a grid whose lines go through the edges of what is drawn and grow
// farther apart outward (finite volumes, conjugate gradients); and waves, step by step in time (Yee's scheme, with absorbing edges).
// Lengths in metres, y upwards. Everything is in the plane of the board: "flat" things go on straight into it, "round" ones are turned about the line x = 0.

const EPS0 = 8.8541878128e-12, MU0 = 4e-7 * Math.PI, LIGHT = 299792458;

/** The lines of a grid from lo to hi, at most h apart there, through every one of `must`, and wider and wider beyond. first: nothing lies left of it. */
function gridLines(lo, hi, h, must, first = null) {
  const n = Math.max(4, Math.ceil((hi - lo) / h)), d = (hi - lo) / n, L = Array.from({ length: n + 1 }, (_, i) => lo + i * d), held = new Set();
  for (const m of [...new Set(must.filter((v) => v > lo && v < hi).map((v) => +v.toPrecision(9)))].sort((a, b) => a - b)) {
    let k = 0; for (let i = 1; i < L.length; i++) if (Math.abs(L[i] - m) < Math.abs(L[k] - m)) k = i;
    if (Math.abs(L[k] - m) < d * 1e-3) { L[k] = m; held.add(m); } else if (!held.has(L[k]) && k > 0 && k < L.length - 1) { L[k] = m; held.add(m); } else { L.splice(L[k] < m ? k + 1 : k, 0, m); held.add(m); }
  }
  const right = [], left = []; let s = d, x = L[L.length - 1]; for (let i = 0; i < 20; i++) { s *= 1.25; x += s; right.push(x); }
  s = d; x = L[0]; if (first === null) for (let i = 0; i < 20; i++) { s *= 1.25; x -= s; left.push(x); }
  return Float64Array.from([...left.reverse(), ...L, ...right]);
}

/**
 * A field that stands still: div(k grad u) = -source. Nodes lie on the grid's lines, materials in its cells.
 *   k[cell]; fixed: Map node → value; joined: Int32Array node → group (-1: none), the nodes of a group having one value; src: Float64Array node → source
 *   round: 0 (flat), 1 (electric: weighted with r), -1 (magnetic: with 1/r)
 */
class StillField {
  constructor(X, Y, round = 0) {
    this.X = X; this.Y = Y; this.nx = X.length; this.ny = Y.length; this.round = round; this.N = this.nx * this.ny; this.k = new Float64Array((this.nx - 1) * (this.ny - 1)).fill(1); this.src = new Float64Array(this.N); this.fixed = new Map(); this.group = new Int32Array(this.N).fill(-1); this.u = new Float64Array(this.N); this.last = null;
  }
  node(i, j) { return i + this.nx * j; }
  cellAt(x, y) { return [seek(this.X, x), seek(this.Y, y)]; }
  /** What couples each node to its right and its upper neighbour. */
  edges() {
    const { nx, ny, X, Y, k, round } = this, H = new Float64Array(this.N), V = new Float64Array(this.N), c = (i, j) => (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1 ? 0 : k[i + (nx - 1) * j]);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const n = i + nx * j, lo = j > 0 ? (Y[j] - Y[j - 1]) / 2 : 0, hi = j < ny - 1 ? (Y[j + 1] - Y[j]) / 2 : 0;
      if (i < nx - 1) { const dx = X[i + 1] - X[i], r = X[i] + dx / 2, w = round === 1 ? r : round === -1 ? 1 / r : 1; H[n] = ((c(i, j - 1) * lo + c(i, j) * hi) / dx) * w; }
      if (j < ny - 1) { const dy = Y[j + 1] - Y[j], a = i > 0 ? (X[i] - X[i - 1]) / 2 : 0, b = i < nx - 1 ? (X[i + 1] - X[i]) / 2 : 0, wa = round === 1 ? X[i] - a / 2 : round === -1 ? 1 / Math.max(X[i] - a / 2, 1e-12) : 1, wb = round === 1 ? X[i] + b / 2 : round === -1 ? 1 / Math.max(X[i] + b / 2, 1e-12) : 1; V[n] = (c(i - 1, j) * a * (i > 0 ? wa : 0) + c(i, j) * b * wb) / dy; }
    }
    this.H = H; this.V = V;
  }
  /** Solves it (conjugate gradients, with an incomplete Cholesky factor). */
  solve(tol = 1e-7) {
    this.edges(); const { nx, ny, N, H, V, fixed, group } = this, dof = new Int32Array(N).fill(-1), of = []; let n = 0; const gd = new Map();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const q = i + nx * j; if (i === nx - 1 || j === 0 || j === ny - 1 || (i === 0 && this.round <= 0) || fixed.has(q)) continue;
      const g = group[q]; if (g >= 0) { if (!gd.has(g)) { gd.set(g, n); of.push(q); n++; } dof[q] = gd.get(g); } else { dof[q] = n++; of.push(q); }
    }
    // the matrix, by rows (only what is left of the diagonal)
    const SL = 5, sc = new Int32Array(n * SL), sv = new Float64Array(n * SL), sn = new Uint8Array(n), more = new Map(), add = (row, col, w) => { const big = more.get(row); if (big) { big.set(col, (big.get(col) || 0) - w); return; } const o = row * SL, m = sn[row]; for (let t = 0; t < m; t++) if (sc[o + t] === col) { sv[o + t] -= w; return; } if (m === SL) { const M_ = new Map(); for (let t = 0; t < m; t++) M_.set(sc[o + t], sv[o + t]); M_.set(col, -w); more.set(row, M_); return; } sc[o + m] = col; sv[o + m] = -w; sn[row]++; }, D = new Float64Array(n), b = new Float64Array(n), val = (q) => fixed.get(q) ?? 0;
    for (let q = 0; q < N; q++) if (dof[q] >= 0) b[dof[q]] += this.src[q];
    const join = (p, q, w) => { if (!w) return; const a = dof[p], c = dof[q]; if (a === c) return; if (a >= 0) D[a] += w; if (c >= 0) D[c] += w; if (a >= 0 && c >= 0) { if (a > c) add(a, c, w); else add(c, a, w); } else if (a >= 0) b[a] += w * val(q); else if (c >= 0) b[c] += w * val(p); };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = i + nx * j; if (i < nx - 1) join(q, q + 1, H[q]); if (j < ny - 1) join(q, q + nx, V[q]); }
    let nnz = 0; for (let i = 0; i < n; i++) nnz += more.get(i)?.size ?? sn[i]; const P = new Int32Array(n + 1), J = new Int32Array(nnz), A = new Float64Array(nnz); let k = 0; for (let i = 0; i < n; i++) { P[i] = k; const big = more.get(i); if (big) { for (const [c, v] of [...big].sort((a, d) => a[0] - d[0])) { J[k] = c; A[k++] = v; } continue; } const o = i * SL; for (let t = 0; t < sn[i]; t++) { let z = k + t; const c = sc[o + t], v = sv[o + t]; while (z > k && J[z - 1] > c) { J[z] = J[z - 1]; A[z] = A[z - 1]; z--; } J[z] = c; A[z] = v; } k += sn[i]; } P[n] = k; for (let i = 0; i < n; i++) if (!(D[i] > 0)) D[i] = 1;
    // its factor: L with the same pattern, d on the diagonal
    const L = Float64Array.from(A), d = new Float64Array(n), at = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) { for (let q = P[i]; q < P[i + 1]; q++) at[J[q]] = q; let s = D[i]; for (let q = P[i]; q < P[i + 1]; q++) { const c = J[q]; let v = L[q]; for (let t = P[c]; t < P[c + 1]; t++) { const z = at[J[t]]; if (z >= 0 && z < q) v -= L[z] * L[t] * d[J[t]]; } L[q] = v / d[c]; s -= L[q] * L[q] * d[c]; } d[i] = s > D[i] * 1e-3 ? s : D[i]; for (let q = P[i]; q < P[i + 1]; q++) at[J[q]] = -1; }
    const x = new Float64Array(n), r = new Float64Array(n), z = new Float64Array(n), p = new Float64Array(n), Ap = new Float64Array(n), mul = (v, out) => { for (let i = 0; i < n; i++) out[i] = D[i] * v[i]; for (let i = 0; i < n; i++) { let s = 0; const vi = v[i]; for (let q = P[i]; q < P[i + 1]; q++) { const c = J[q]; s += A[q] * v[c]; out[c] += A[q] * vi; } out[i] += s; } }, pre = () => { for (let i = 0; i < n; i++) { let s = r[i]; for (let q = P[i]; q < P[i + 1]; q++) s -= L[q] * z[J[q]]; z[i] = s; } for (let i = 0; i < n; i++) z[i] /= d[i]; for (let i = n - 1; i >= 0; i--) { const v = z[i]; for (let q = P[i]; q < P[i + 1]; q++) z[J[q]] -= L[q] * v; } };
    if (this.last) for (let i = 0; i < n; i++) x[i] = this.last[of[i]]; mul(x, r); let bb = 0; for (let i = 0; i < n; i++) { r[i] = b[i] - r[i]; bb += b[i] * b[i]; }
    pre(); p.set(z); let rz = 0; for (let i = 0; i < n; i++) rz += r[i] * z[i]; let it = 0;
    for (; it < 1500 && bb > 0; it++) { mul(p, Ap); let pa = 0; for (let i = 0; i < n; i++) pa += p[i] * Ap[i]; if (!(pa > 0)) break; const a = rz / pa; let rr = 0; for (let i = 0; i < n; i++) { x[i] += a * p[i]; r[i] -= a * Ap[i]; rr += r[i] * r[i]; } if (rr < tol * tol * bb) break; pre(); let q = 0; for (let i = 0; i < n; i++) q += r[i] * z[i]; const be = q / rz; rz = q; for (let i = 0; i < n; i++) p[i] = z[i] + be * p[i]; }
    if (bb === 0) x.fill(0);
    for (let q = 0; q < N; q++) this.u[q] = dof[q] >= 0 ? x[dof[q]] : val(q); this.its = it; return this;
  }
  /** What flows out of a node into the field (a fixed node's charge or current), less what it is given. */
  out(q) { const { nx, ny, H, V, u } = this, i = q % nx, j = (q / nx) | 0; let s = 0; if (i < nx - 1) s += H[q] * (u[q] - u[q + 1]); if (i > 0) s += H[q - 1] * (u[q] - u[q - 1]); if (j < ny - 1) s += V[q] * (u[q] - u[q + nx]); if (j > 0) s += V[q - nx] * (u[q] - u[q - nx]); return s; }
  energy() { const { nx, ny, H, V, u, N } = this; let s = 0; for (let q = 0; q < N; q++) { if (q % nx < nx - 1) s += H[q] * (u[q] - u[q + 1]) ** 2; if (q < N - nx) s += V[q] * (u[q] - u[q + nx]) ** 2; } return s / 2; }
  /** The value there (bilinear). */
  at(x, y) { const { X, Y, nx, u } = this; if (!(x >= X[0] && x <= X[nx - 1] && y >= Y[0] && y <= Y[this.ny - 1])) return 0; const i = seek(X, x), j = seek(Y, y), s = (x - X[i]) / (X[i + 1] - X[i]), t = (y - Y[j]) / (Y[j + 1] - Y[j]), q = i + nx * j; return (1 - t) * ((1 - s) * u[q] + s * u[q + 1]) + t * ((1 - s) * u[q + nx] + s * u[q + nx + 1]); }
  /** [du/dx, du/dy] at a place: between the slopes in the middle of the edges around it, within one cell's material. */
  slope(x, y, out = [0, 0]) {
    const { X, Y, nx, ny, u } = this; if (!(x > X[0] && x < X[nx - 1] && y > Y[0] && y < Y[ny - 1])) { out[0] = out[1] = 0; return out; }
    const i = seek(X, x), j = seek(Y, y), hx = X[i + 1] - X[i], hy = Y[j + 1] - Y[j], s = (x - X[i]) / hx, t = (y - Y[j]) / hy, q = i + nx * j;
    out[0] = ((1 - t) * (u[q + 1] - u[q]) + t * (u[q + nx + 1] - u[q + nx])) / hx; out[1] = ((1 - s) * (u[q + nx] - u[q]) + s * (u[q + nx + 1] - u[q + 1])) / hy; return out;
  }
  /** The slope at a node, from both sides: what a source spread over the nodes around it feels, without feeling itself. */
  nodal(i, j) { const { X, Y, nx, ny, u } = this, q = i + nx * j, a = Math.max(0, i - 1), b = Math.min(nx - 1, i + 1), c = Math.max(0, j - 1), e = Math.min(ny - 1, j + 1); return [(u[b + nx * j] - u[a + nx * j]) / (X[b] - X[a]), (u[i + nx * e] - u[i + nx * c]) / (Y[e] - Y[c])]; void q; }
  /** Puts a source at a place, onto the four nodes around it; returns [[node, share]…]. */
  put(x, y, s) { const { X, Y, nx } = this, i = seek(X, x), j = seek(Y, y), a = clamp((x - X[i]) / (X[i + 1] - X[i]), 0, 1), b = clamp((y - Y[j]) / (Y[j + 1] - Y[j]), 0, 1), q = i + nx * j, W = [[q, (1 - a) * (1 - b)], [q + 1, a * (1 - b)], [q + nx, (1 - a) * b], [q + nx + 1, a * b]].filter((w) => w[1] > 1e-12); for (const [n, w] of W) this.src[n] += s * w; return W; }
  felt(W) { let a = 0, b = 0; for (const [q, w] of W) { const [x, y] = this.nodal(q % this.nx, (q / this.nx) | 0); a += w * x; b += w * y; } return [a, b]; }
}
/** The interval of a rising list that v lies in. */
function seek(L, v) { let lo = 0, hi = L.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= v) lo = m; else hi = m; } return lo; }
/** Lines of equal value through a StillField: [[x1, y1, x2, y2]…] for each level. */
function contours(F, levels, view) {
  const { X, Y, nx, ny, u } = F, out = levels.map(() => []), [x0, y0, x1, y1] = view, a = Math.max(0, seek(X, x0)), b = Math.min(nx - 2, seek(X, x1)), c = Math.max(0, seek(Y, y0)), d = Math.min(ny - 2, seek(Y, y1));
  for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) {
    const q = i + nx * j, A = u[q], B = u[q + 1], C = u[q + nx + 1], D = u[q + nx], lo = Math.min(A, B, C, D), hi = Math.max(A, B, C, D);
    let k = 0, e = levels.length; while (k < e) { const m = (k + e) >> 1; if (levels[m] < lo) k = m + 1; else e = m; }
    for (; k < levels.length && levels[k] <= hi; k++) {
      const v = levels[k], P = [], cut = (p, r, xa, ya, xb, yb) => { if ((p > v) !== (r > v)) { const t = (v - p) / (r - p); P.push(xa + (xb - xa) * t, ya + (yb - ya) * t); } };
      cut(A, B, X[i], Y[j], X[i + 1], Y[j]); cut(B, C, X[i + 1], Y[j], X[i + 1], Y[j + 1]); cut(D, C, X[i], Y[j + 1], X[i + 1], Y[j + 1]); cut(A, D, X[i], Y[j], X[i], Y[j + 1]);
      if (P.length >= 4) out[k].push(P[0], P[1], P[2], P[3]); if (P.length === 8) out[k].push(P[4], P[5], P[6], P[7]);
    }
  }
  return out;
}

/* ================= waves ================= */
/** Waves whose electric field points out of the board: Ez in the nodes of a grid of nx × ny squares of side d, the magnetic field between them. */
class WaveField {
  constructor(x0, y0, nx, ny, d) {
    Object.assign(this, { x0, y0, nx, ny, d }); this.dt = (0.99 * d) / LIGHT / Math.SQRT2; const N = nx * ny, F = () => new Float32Array(N); this.Ex = F(); this.Ey = F(); this.E = F(); this.Hx = F(); this.Hy = F(); this.eps = F().fill(1); this.sig = F(); this.metal = new Uint8Array(N); this.mean = F(); this.t = 0;
    const L = (this.edge = 12), top = (0.8 * 4) / (377 * d), loss = (n, at) => { const e = Math.max(L - at, at - (n - 1 - L), 0) / L; return top * e ** 3; }; this.sx = Float32Array.from({ length: nx }, (_, i) => loss(nx, i)); this.sy = Float32Array.from({ length: ny }, (_, j) => loss(ny, j)); this.sxh = Float32Array.from({ length: nx }, (_, i) => loss(nx, i + 0.5)); this.syh = Float32Array.from({ length: ny }, (_, j) => loss(ny, j + 0.5));
  }
  ready() {
    const { nx, ny, dt, d, eps, sig } = this, N = nx * ny, F = () => new Float32Array(N); this.ax = F(); this.bx = F(); this.ay = F(); this.by = F();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = i + nx * j, e = eps[q] * EPS0, A = ((sig[q] / 1 + this.sx[i] * eps[q]) * dt) / (2 * e), B = ((sig[q] / 1 + this.sy[j] * eps[q]) * dt) / (2 * e); this.ax[q] = (1 - A) / (1 + A); this.bx[q] = dt / (e * d) / (1 + A); this.ay[q] = (1 - B) / (1 + B); this.by[q] = dt / (e * d) / (1 + B); if (this.metal[q]) this.ax[q] = this.bx[q] = this.ay[q] = this.by[q] = 0; }
    const h = (s) => { const a = (s * dt) / (2 * EPS0); return [(1 - a) / (1 + a), dt / (MU0 * d) / (1 + a)]; }; this.cx = Array.from(this.sxh, h); this.cy = Array.from(this.syh, h); this.hxa = Float32Array.from(this.cy, (v) => v[0]); this.hxb = Float32Array.from(this.cy, (v) => v[1]); this.hya = Float32Array.from(this.cx, (v) => v[0]); this.hyb = Float32Array.from(this.cx, (v) => v[1]);
    return this;
  }
  /** One step. drive(t): adds the sources to Ez. */
  step(drive, keep) {
    const { nx, ny, E, Ex, Ey, Hx, Hy, ax, bx, ay, by, hxa, hxb, hya, hyb, mean } = this;
    for (let j = 0; j < ny - 1; j++) { const a = hxa[j], b = hxb[j]; for (let q = nx * j, e = q + nx; q < e; q++) Hx[q] = a * Hx[q] - b * (E[q + nx] - E[q]); }
    for (let j = 0; j < ny; j++) for (let i = 0, q = nx * j; i < nx - 1; i++, q++) Hy[q] = hya[i] * Hy[q] + hyb[i] * (E[q + 1] - E[q]);
    for (let j = 1; j < ny - 1; j++) for (let i = 1, q = nx * j + 1; i < nx - 1; i++, q++) { Ex[q] = ax[q] * Ex[q] + bx[q] * (Hy[q] - Hy[q - 1]); Ey[q] = ay[q] * Ey[q] - by[q] * (Hx[q] - Hx[q - nx]); }
    this.t += this.dt; drive(this.t);
    for (let q = 0, N = nx * ny; q < N; q++) { const v = Ex[q] + Ey[q]; E[q] = v; mean[q] += (v * v - mean[q]) * keep; }
  }
  /** Adds to the field at a place (metres), spread over the four nodes around it. */
  add(x, y, v) { const a = (x - this.x0) / this.d, b = (y - this.y0) / this.d, i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j; if (i < 1 || j < 1 || i > this.nx - 3 || j > this.ny - 3) return; const q = i + this.nx * j, w = [(1 - s) * (1 - t), s * (1 - t), (1 - s) * t, s * t], k = [q, q + 1, q + this.nx, q + this.nx + 1]; for (let n = 0; n < 4; n++) if (!this.metal[k[n]]) { const z = (v * w[n]) / this.eps[k[n]] / 2; this.Ex[k[n]] += z; this.Ey[k[n]] += z; } }
  /** The same for a source that moves: over more nodes, so that passing from one to the next doesn't rattle. */
  soft(x, y, v) { const a = (x - this.x0) / this.d, b = (y - this.y0) / this.d, i = Math.round(a), j = Math.round(b); if (i < 6 || j < 6 || i > this.nx - 7 || j > this.ny - 7) return; for (let m = -5; m <= 5; m++) for (let n = -5; n <= 5; n++) { const q = i + m + this.nx * (j + n), w = Math.exp(-((i + m - a) ** 2 + (j + n - b) ** 2) / 4.5) / (4.5 * Math.PI); if (this.metal[q]) continue; const z = (v * w) / this.eps[q] / 2; this.Ex[q] += z; this.Ey[q] += z; } }
  at(x, y, F = this.E) { const a = (x - this.x0) / this.d, b = (y - this.y0) / this.d, i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j; if (i < 0 || j < 0 || i > this.nx - 2 || j > this.ny - 2) return 0; const q = i + this.nx * j; return (1 - t) * ((1 - s) * F[q] + s * F[q + 1]) + t * ((1 - s) * F[q + this.nx] + s * F[q + this.nx + 1]); }
}
