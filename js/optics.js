'use strict';
// The light: what an optics scene is worked out with. On its own: it knows no parts and no board, only faces that light meets.
//
// Lengths are in mm, wavelengths in nm, powers in mW. The bench is the plane x (right), y (up); z points out of it. Light is
// followed in all three: the board shows the rays that stay in the plane, a screen's picture is made of all of them.
//
// A ray carries its field as a Jones matrix J (2 × 2, complex): how much of each of the source's two directions of vibration there
// is in h and v now. h and v are as seen by someone the light comes towards: v up (z), h to their right. Angles are measured from
// h, anticlockwise for them. Light that isn't polarized is the two columns side by side, which don't interfere with each other.
// A wave goes as exp(i(k·r − ωt)): more way, more phase.
//
// How the pictures are made (Light.solve):
//   Each source sends out a net of rays (a "beam"). Every way they can take (through a splitter, round an interferometer, as the
//   ordinary or the extraordinary ray) is a path of its own, with a key. On a screen, the net of each path is a map from the source
//   to the screen: between its rays, the phase is known exactly to the second order, so what arrives over different paths is added as
//   waves. A laser beam near its waist is added as a Gaussian beam, with the paraxial matrix (A B; C D) of its path. A slit or a hole
//   sends on a new beam, worked out with Collins' integral (Fresnel diffraction through whatever comes after it).

const Light = (() => {
  const PI = Math.PI, TAU = 2 * PI;

  /* ================= what things are made of ================= */

  const sell = (B, C) => (l) => { const q = l * l; let s = 1; for (let i = 0; i < B.length; i++) s += (B[i] * q) / (q - C[i]); return Math.sqrt(s); };
  /* Refractive indices, by the makers' and the literature's dispersion formulas (wavelength in µm; docs/optics.md lists them). */
  const N = {
    air: () => 1,
    water: sell([0.5684027565, 0.1726177391, 0.02086189578, 0.1130748688], [0.005101829712, 0.01821153936, 0.02620722293, 10.69792721]),
    'N-BK7': sell([1.03961212, 0.231792344, 1.01046945], [0.00600069867, 0.0200179144, 103.560653]),
    'Fused silica': sell([0.6961663, 0.4079426, 0.8974794], [0.0684043 ** 2, 0.1162414 ** 2, 9.896161 ** 2]),
    F2: sell([1.34533359, 0.209073176, 0.937357162], [0.00997743871, 0.0470450767, 111.886764]),
    SF5: sell([1.52481889, 0.187085527, 1.42729015], [0.011254756, 0.0588995392, 129.141675]),
    'N-SF11': sell([1.73759695, 0.313747346, 1.89878101], [0.013188707, 0.0623068142, 155.23629]),
    SF57: sell([1.81651371, 0.428893641, 1.07186278], [0.0143704198, 0.0592801172, 121.419942]),
    'Fluorite (CaF₂)': sell([0.5675888, 0.4710914, 3.8484723], [0.050263605 ** 2, 0.1003909 ** 2, 34.64904 ** 2]),
    Diamond: sell([4.3356, 0.3306], [0.106 ** 2, 0.175 ** 2]),
    'Acrylic glass': sell([1.1819], [0.011313]),
    Polystyrene: sell([1.4435], [0.020216]),
    TGG: (l) => Math.sqrt(1 + (2.695 * l * l) / (l * l - 0.01743)),
    balsam: () => 1.55,
    MgF2: () => 1.38, 'SiO₂': (l) => N['Fused silica'](l),
  };
  const GLASSES = ['N-BK7', 'Fused silica', 'F2', 'SF5', 'N-SF11', 'SF57', 'Fluorite (CaF₂)', 'Acrylic glass', 'Polystyrene', 'Diamond', 'water'];
  /* Crystals with two indices: the ordinary and the extraordinary one. */
  const sell0 = (a, B, C) => (l) => { const q = l * l; let s = a; for (let i = 0; i < B.length; i++) s += (B[i] * q) / (q - C[i]); return Math.sqrt(s); };
  const CRYSTALS = {
    Calcite: { o: sell0(1.73358749, [0.96464345, 1.82831454], [0.0194325203, 120]), e: sell0(1.35859695, [0.8242783, 0.14429128], [0.0106689543, 120]) },
    Quartz: { o: sell0(1.28604141, [1.07044083, 1.10202242], [0.0100585997, 100]), e: sell0(1.28851804, [1.09509924, 1.15662475], [0.0102101864, 100]) },
    LiNbO3: { o: sell([2.6734, 1.229, 12.614], [0.01764, 0.05914, 474.6]), e: sell([2.9804, 0.5981, 8.9543], [0.02047, 0.0666, 416.08]) },
  };
  const index = (m, lam) => (typeof m === 'number' ? m : typeof m === 'function' ? m(lam / 1000) : (N[m] || N.air)(lam / 1000));

  /* ---------- the Faraday effect: rad/(T·m) ---------- */
  /** A paramagnetic crystal (TGG) turns the other way, and far more; glasses by Becquerel's formula, from their dispersion. */
  function verdet(mat, lam) {
    if (mat === 'TGG') return -4.45e7 / (lam * lam - 258.2 ** 2);
    const h = 0.5, slope = (index(mat, lam + h) - index(mat, lam - h)) / (2 * h);      // per nm
    return -293.3 * 0.75 * lam * slope;
  }

  /* ================= colours ================= */

  /* The eye's three curves (CIE 1931), by the sums of Gaussians of Wyman, Sloan and Shirley (2013). */
  const lobe = (x, m, a, b) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2);
  const cmf = (l) => [
    1.056 * lobe(l, 599.8, 0.0264, 0.0323) + 0.362 * lobe(l, 442, 0.0624, 0.0374) - 0.065 * lobe(l, 501.1, 0.049, 0.0382),
    0.821 * lobe(l, 568.8, 0.0213, 0.0247) + 0.286 * lobe(l, 530.9, 0.0613, 0.0322),
    1.217 * lobe(l, 437, 0.0845, 0.0278) + 0.681 * lobe(l, 459, 0.0385, 0.0725),
  ];
  const lin = (X, Y, Z) => [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
  const gam = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  /** X, Y, Z as a colour of this brightness (0…1), as near as a screen can show it. white: what counts as white (the eye gets used to a lamp). */
  function rgbOf(X, Y, Z, bright = null, white = null) {
    let c = lin(X, Y, Z).map((v, i) => Math.max(0, white ? v / white[i] : v));
    const hi = Math.max(...c, 1e-30);
    if (bright !== null) c = c.map((v) => (v / hi) * bright); else if (hi > 1) c = c.map((v) => v / hi);
    return c.map((v) => Math.round(255 * gam(Math.max(0, v))));
  }
  const laserColor = new Map();
  /** The colour of one wavelength. What the eye can't see: violet grey below, dark red grey above. */
  function colorOf(lam) {
    const k = Math.round(lam);
    let c = laserColor.get(k);
    if (!c) { c = k < 390 ? [120, 90, 170] : k > 740 ? [150, 60, 60] : rgbOf(...cmf(clamp(k, 412, 680)), 1); laserColor.set(k, c); }
    return c;
  }
  /** What a glowing body's light is made of on a screen, its strongest part 1. */
  const whites = new Map();
  function whiteOf(T) { T = Math.round(T / 50) * 50; let w = whites.get(T); if (!w) { const s = [0, 0, 0]; for (let l = 390; l <= 730; l += 5) cmf(l).forEach((v, i) => { s[i] += v * planck(l, T); }); const c = lin(...s), m = Math.max(...c); w = c.map((v) => Math.max(0.02, v / m)); whites.set(T, w); } return w; }
  const planck = (lam, T) => { const l = lam * 1e-9; return 1 / (l ** 5 * (Math.exp(0.0143877 / (l * T)) - 1)); };

  /* ================= Jones matrices ================= */

  // [a, b; c, d] as [aRe, aIm, bRe, bIm, cRe, cIm, dRe, dIm]: (h, v) from (first, second)
  const mul = (p, q) => {
    const a = p[0], b = p[1], c = p[2], d = p[3], e = p[4], f = p[5], g = p[6], h = p[7], A = q[0], B = q[1], C = q[2], D = q[3], E = q[4], F = q[5], G = q[6], H = q[7];
    return [a * A - b * B + c * E - d * F, a * B + b * A + c * F + d * E, a * C - b * D + c * G - d * H, a * D + b * C + c * H + d * G, e * A - f * B + g * E - h * F, e * B + f * A + g * F + h * E, e * C - f * D + g * G - h * H, e * D + f * C + g * H + h * G];
  };
  const EYE = [1, 0, 0, 0, 0, 0, 1, 0];
  const pow = (J) => { let s = 0; for (let i = 0; i < 8; i++) s += J[i] * J[i]; return s; };
  const scale = (J, k) => J.map((v) => v * k);
  const turn = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, s, 0, c, 0]; };
  /** Along the axis at angle a: (pr, pi); across it: (qr, qi). */
  const along = (a, pr, pi, qr, qi) => { const c = Math.cos(a), s = Math.sin(a), cc = c * c, ss = s * s, cs = c * s; return [cc * pr + ss * qr, cc * pi + ss * qi, cs * (pr - qr), cs * (pi - qi), cs * (pr - qr), cs * (pi - qi), ss * pr + cc * qr, ss * pi + cc * qi]; };
  const polarizer = (a, leak = 1e-3) => along(a, 1, 0, leak, 0);
  /** A plate whose fast axis is at a, and in which the other direction falls behind by `d` radians. */
  const retarder = (a, d) => along(a, 1, 0, Math.cos(d), Math.sin(d));
  /** Stokes' four numbers of a field (both columns together). s3 > 0: right-handed, clockwise for whom it comes to. */
  function stokes(J) {
    let hh = 0, vv = 0, re = 0, im = 0;
    for (const o of [0, 2]) { const a = J[o], b = J[o + 1], c = J[o + 4], d = J[o + 5]; hh += a * a + b * b; vv += c * c + d * d; re += a * c + b * d; im += a * d - b * c; }
    return [hh + vv, hh - vv, 2 * re, -2 * im];
  }

  /* ================= vectors ================= */

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  /** h and v for light going along D. */
  function hv(D) {
    if (Math.abs(D[2]) < 1e-12) return [[-D[1], D[0], 0], [0, 0, 1]];
    const v = unit([-D[2] * D[0], -D[2] * D[1], 1 - D[2] * D[2]]);
    return [cross(v, D), v];
  }
  /** What a surface does to the part vibrating in the plane of incidence (p) and across it (s), when D goes on as E. */
  function bySurface(J, D, Nn, E, pr, pi, sr, si) {
    const [h, v] = hv(D), [h2, v2] = hv(E);
    let s = cross(D, Nn);
    s = dot(s, s) < 1e-18 ? v : unit(s);
    const c = dot(s, v), q = dot(s, h), c2 = dot(s, v2), q2 = dot(s, h2);
    const M = [c2 * pr * c + q2 * sr * q, c2 * pi * c + q2 * si * q, -c2 * pr * q + q2 * sr * c, -c2 * pi * q + q2 * si * c, -q2 * pr * c + c2 * sr * q, -q2 * pi * c + c2 * si * q, q2 * pr * q + c2 * sr * c, q2 * pi * q + c2 * si * c];
    return mul(M, J);
  }

  /* ================= faces =================
     { el, p: [x, y] its middle, n: [nx, ny] its normal, half: half its width, hz: half its height, round, hole,
       c: curvature (the centre lies at p + n / c), K: conic constant, cyl: curved in the bench's plane only,
       act: 'glass' (mi: what is behind it, mo: in front, where n points), 'mirror', 'thin' or 'stop' }
     s, along the face, runs to the left of n (as h does for light going along n). */
  function meet(f, P, D) {
    const rx = P[0] - f.p[0], ry = P[1] - f.p[1], w0 = rx * f.n[0] + ry * f.n[1], s0 = -rx * f.n[1] + ry * f.n[0], dw = D[0] * f.n[0] + D[1] * f.n[1], ds = -D[0] * f.n[1] + D[1] * f.n[0];
    const z0 = P[2], dz = D[2], c = f.c || 0;
    const fits = (t) => {
      if (!(t > 1e-6)) return null;
      const s = s0 + ds * t, z = z0 + dz * t;
      if (f.round ? s * s + z * z > f.half * f.half : Math.abs(s) > f.half || Math.abs(z) > f.hz) return null;
      return { t, s, z, w: w0 + dw * t };
    };
    if (!c) return Math.abs(dw) < 1e-12 ? null : fits(-w0 / dw);
    const y = f.cyl ? 0 : 1, k = 1 + (f.K || 0), A = c * (ds * ds + y * dz * dz + k * dw * dw), B = c * (s0 * ds + y * z0 * dz + k * w0 * dw) - dw, C = c * (s0 * s0 + y * z0 * z0 + k * w0 * w0) - 2 * w0, q0 = B * B - A * C;
    if (q0 < 0) return null;
    const q = -(B + (B < 0 ? -1 : 1) * Math.sqrt(q0));
    let best = null;
    for (const t of [q / A, C / q]) { const r = Number.isFinite(t) ? fits(t) : null; if (r && 1 - k * c * r.w > 0 && (!best || r.t < best.t)) best = r; }
    return best;
  }
  function normalAt(f, r) {
    const c = f.c || 0;
    if (!c) return [f.n[0], f.n[1], 0];
    const a = -c * r.s, b = 1 - (1 + (f.K || 0)) * c * r.w, z = f.cyl ? 0 : -c * r.z;
    return unit([a * -f.n[1] + b * f.n[0], a * f.n[0] + b * f.n[1], z]);
  }

  /* ================= following a ray ================= */

  const mix = (k, a) => (Math.imul(k ^ a, 16777619) ^ (k >>> 13)) >>> 0;
  /* A ray: { P, D, J, lam, opl, key, med, mode, u, v (where it began in its beam's net), maps, dark }. mode: in a crystal, { k: the
     wave's direction, n: its index } (the light itself goes along D, a little aside from it). */
  class Tracer {
    constructor(world) { this.w = world; this.count = 0; }
    /** Follows a ray and all it splits into. hit(el, ray, r): it reached something that takes it in. seg: every straight stretch. */
    run(ray0, hit, seg) {
      const w = this.w, stack = [ray0], F = w.faces, least = this.least;
      let n = 0;
      while (stack.length && n++ < w.most) {
        const ray = stack.pop();
        this.count++;
        let best = null, face = null;
        for (const f of F) { const r = meet(f, ray.P, ray.D); if (r && (!best || r.t < best.t)) { best = r; face = f; } }
        const t = best ? best.t : w.far, P = ray.P;
        const Q = [P[0] + ray.D[0] * t, P[1] + ray.D[1] * t, P[2] + ray.D[2] * t];
        if (seg) seg(ray, P, Q, best);
        if (!best) continue;
        this.go(ray, t); ray.P = Q; ray.step = (ray.step || 0) + 1;
        if (ray.step > w.deep) { w.cut++; continue; }
        const out = (r) => { if (pow(r.J) > least || r.dark) stack.push(r); };
        if (face.act === 'stop') continue;
        if (face.act === 'thin') { face.el.thin(this, ray, face, best, out, hit); continue; }
        const Nf = normalAt(face, best), front = dot(ray.D, Nf) < 0, Nn = front ? Nf : [-Nf[0], -Nf[1], -Nf[2]];
        if (face.act === 'mirror') { if (front || face.both) this.reflect(ray, Nn, face, out); continue; }
        this.across(ray, Nn, front ? face.mo : face.mi, front ? face.mi : face.mo, face, out);
      }
    }
    /** t mm further on: the phase, what is absorbed, what is turned. */
    go(ray, t) {
      const m = ray.med;
      if (ray.mode) ray.opl += ray.mode.n * dot(ray.mode.k, ray.D) * t; else ray.opl += (m ? m.n(ray.lam) : this.w.n0(ray.lam)) * t;
      if (!m) return;
      if (m.absorb) { const a = m.absorb(ray.lam); if (a) ray.J = scale(ray.J, 10 ** ((-a * t) / 2)); }        // (a: absorbance to the mm)
      if (m.gyr) { const g = m.gyr(ray.lam, ray.D); if (g) ray.J = mul(turn(g * t), ray.J); }
    }
    child(ray, way, o) { return { ...ray, key: mix(ray.key, way), maps: ray.maps, ...o }; }
    reflect(ray, Nn, face, out) {
      const c = dot(ray.D, Nn), D = [ray.D[0] - 2 * c * Nn[0], ray.D[1] - 2 * c * Nn[1], ray.D[2] - 2 * c * Nn[2]], a = Math.sqrt(face.R ? face.R(ray.lam) : 1);
      out(this.child(ray, 8 * face.id + 1, { D, J: bySurface(ray.J, ray.D, Nn, D, a, 0, -a, 0) }));
    }
    /** From one medium into another (null: the surroundings). */
    across(ray, Nn, A, B, face, out) {
      const lam = ray.lam, w = this.w, nA = ray.mode ? ray.mode.n : A ? A.n(lam) : w.n0(lam), kA = ray.mode ? ray.mode.k : ray.D, c1 = -dot(kA, Nn);
      const kn = nA * c1, kt = [nA * kA[0] + kn * Nn[0], nA * kA[1] + kn * Nn[1], nA * kA[2] + kn * Nn[2]], kt2 = dot(kt, kt);
      const down = (q) => [kt[0] - q * Nn[0], kt[1] - q * Nn[1], kt[2] - q * Nn[2]];
      const through = (n, q) => {              // Fresnel's amplitudes, so that their squares are the power's shares
        const c2 = q / n;
        if (face.coat) return [Math.sqrt(face.coat), Math.sqrt(face.coat)];
        const k = Math.sqrt((n * c2) / (nA * c1));
        return [((2 * nA * c1) / (n * c1 + nA * c2)) * k, ((2 * nA * c1) / (nA * c1 + n * c2)) * k];
      };
      const back = (pr, pi, sr, si, way) => { const D = [kA[0] + 2 * c1 * Nn[0], kA[1] + 2 * c1 * Nn[1], kA[2] + 2 * c1 * Nn[2]]; out(this.child(ray, 8 * face.id + way, { D, mode: null, J: bySurface(ray.J, kA, Nn, D, pr, pi, sr, si) })); };
      if (B && B.axis) {
        const no = B.no(lam), ne = B.ne(lam), a = B.axis;
        for (const m of [0, 1]) {
          let q;
          if (!m) { const r = no * no - kt2; if (r <= 0) continue; q = Math.sqrt(r); }
          else {
            const u = 1 / (ne * ne), b = 1 / (no * no) - u, na = dot(Nn, a), ka = dot(kt, a), QA = u + b * na * na, QB = -b * ka * na, QC = kt2 * u + b * ka * ka - 1, r = QB * QB - QA * QC;
            if (r <= 0) continue;
            q = (-QB + Math.sqrt(r)) / QA;
          }
          const k = down(q), n = Math.sqrt(dot(k, k)), kh = [k[0] / n, k[1] / n, k[2] / n], [tp, ts] = through(n, Math.abs(q)), J = bySurface(ray.J, kA, Nn, kh, tp, 0, ts, 0);
          let o = cross(kh, a); const [h, v] = hv(kh);
          o = dot(o, o) < 1e-16 ? (m ? h : v) : unit(o);
          const e = m ? cross(kh, o) : o, eh = dot(e, h), ev = dot(e, v);
          let D = kh;
          if (m) { const u = 1 / (ne * ne), b = 1 / (no * no) - u, ka = dot(kh, a); D = unit([kh[0] * u + a[0] * ka * b, kh[1] * u + a[1] * ka * b, kh[2] * u + a[2] * ka * b]); }
          out(this.child(ray, 8 * face.id + 4 + m, { D, med: B, mode: { k: kh, n }, J: mul([eh * eh, 0, eh * ev, 0, eh * ev, 0, ev * ev, 0], J) }));
        }
        return;
      }
      const n = B ? B.n(lam) : w.n0(lam), r = n * n - kt2;
      if (r <= 0) {                            // it can't get out: all of it goes back, each direction with its own phase
        if (ray.mode) return;                  // (in a crystal it is lost at the painted side)
        const g = Math.sqrt(-r), ph = (x, y) => { const d = x * x + y * y; return [(x * x - y * y) / d, (-2 * x * y) / d]; }, [pr, pi] = ph(n * c1, (nA * g) / n), [sr, si] = ph(nA * c1, g);
        back(pr, pi, sr, si, 2);
        return;
      }
      const q = Math.sqrt(r), k = down(q), [tp, ts] = through(n, q), D = [k[0] / n, k[1] / n, k[2] / n];
      out(this.child(ray, 8 * face.id + 3, { D, med: B, mode: null, J: bySurface(ray.J, kA, Nn, D, tp, 0, ts, 0) }));
      if ((face.refl || w.ghosts) && !face.coat && !ray.mode) { const c2 = q / n; back((n * c1 - nA * c2) / (n * c1 + nA * c2), 0, (nA * c1 - n * c2) / (nA * c1 + n * c2), 0, 2); }
    }
  }

  /* ================= beams =================
     { root (the source; what comes from one root can interfere), lam, bin (nm: the width this wavelength stands for), J, P0, D0,
       at(u, v) → { P, D } where a ray of the net begins, dens(u, v) → mW to the unit of u·v, line (nm: its width),
       wx, wz (a Gaussian beam's radii at its start), field (a diffracted beam: { x: sampler, z: sampler, mask, half }) } */

  const at3 = (P, D, t) => [P[0] + D[0] * t, P[1] + D[1] * t, P[2] + D[2] * t];

  /** The numbers from −1 to 1. */
  const net = (n) => Array.from({ length: n }, (_, i) => (n === 1 ? 0 : -1 + (2 * i) / (n - 1)));

  class World {
    /** o: { n0 (index of the surroundings), ghosts (follow the weak reflections), far, least, most, deep } */
    constructor(o = {}) {
      this.faces = []; this.sources = []; this.stations = new Set();
      const m = o.n0 || 'air';
      this.n0 = (l) => (m === 'air' ? 1 : index(m, l));
      this.ghosts = !!o.ghosts; this.far = o.far || 3000; this.least = 1e-5; this.most = 400; this.deep = 160; this.cut = 0;
    }
    face(f) { f.id = this.faces.length + 1; this.faces.push(f); return f; }

    /* q: how fine. { net: rays across a beam (odd), px: a picture's longer side } */
    solve(q) {
      this.tracer = new Tracer(this); this.cut = 0;
      this.segs = []; this.recs = new Map(); this.gauss = []; this.chiefs = []; this.q = q;
      let todo = this.sources.flatMap((s) => s.beams(this)), depth = 0;
      this.emitted = this.sources.reduce((a, s) => a + s.power, 0);
      while (todo.length && depth++ < 5) {
        const next = [];
        for (const b of todo) { const recs = this.send(b); for (const r of recs) if (r.el.emit) next.push(...r.el.emit(this, r)); }
        todo = next.slice(0, 3000);
      }
      return this;
    }

    /** Sends a beam off. What of it reaches something that takes it in is kept there (recs), path by path. */
    send(b) {
      this.tracer.least = b.thin || b.field || b.net3 ? this.least : 3e-4;            // (a lamp’s many rays needn’t be followed as far)
      const recs = new Map(), T = this.tracer, G = b.field ? 1 : b.net || this.q.net, U = net(G), mid = (G - 1) / 2;
      const make = (P, D) => ({ P: P.slice(), D: D.slice(), J: b.J.slice(), lam: b.lam, opl: b.opl || 0, key: b.key || mix(2166136261, 1), med: null, mode: null, maps: null, step: 0 });
      const recOf = (el, ray) => { const k = el.uid + ':' + ray.key; let r = recs.get(k); if (!r) recs.set(k, r = { el, b, key: ray.key, G, v: new Array(G * G), n: 0, par: {} }); return r; };
      const store = (put) => (el, ray, r, face) => {
        const D = ray.D, side = D[0] * face.n[0] + D[1] * face.n[1] < 0 ? -1 : 1;
        put(recOf(el, ray), { s: r.s, z: r.z, P: ray.P, D, opl: ray.opl, J: ray.J, maps: ray.maps, side, gs: -D[0] * face.n[1] + D[1] * face.n[0], gz: D[2], face });
      };
      if (!b.field) {
        for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
          const o = b.at(U[i], U[j]);
          if (!o) continue;
          const ray = make(o.P, o.D), flat = j === mid, I = flat ? b.dens(U[i], 0) : 0;
          T.run(ray, store((rec, h) => { rec.v[j * G + i] = h; rec.n++; }), flat && !b.quiet ? (r, P, Q, end) => { const J = whole(r); if (J) this.segs.push({ b, i, u: U[i], key: r.key, step: r.step, P, Q, I, p: pow(J), J, med: r.med, end }); } : null);
        }
      }
      // Beside the net: the ray in the middle and four close to it, which give each path's matrix.
      const e = 1e-3, a = 1e-5, [h, v] = hv(b.D0), P0 = b.P0, D0 = b.D0, add = (p, q, k) => [p[0] + q[0] * k, p[1] + q[1] * k, p[2] + q[2] * k];
      const five = { c: [P0, D0], x: [add(P0, h, e), D0], tx: [P0, unit(add(D0, h, a))], z: [add(P0, v, e), D0], tz: [P0, unit(add(D0, v, a))] };
      const lines = {};
      for (const k of ['c', 'x', 'tx', 'z', 'tz']) {
        lines[k] = new Map();
        T.run(make(...five[k]), store((rec, hh) => { rec.par[k] = hh; }), (r, P, Q) => { if (k !== 'z' && k !== 'tz') { const J = whole(r); if (J) lines[k].set(r.key, { P, Q, D: r.D, p: pow(J), J, step: r.step }); } });
      }
      if (b.wx) for (const [key, c] of lines.c) { const x = lines.x.get(key), t = lines.tx.get(key); if (x && t) { const [hh] = hv(c.D), d = (q, k) => [((q.P[0] - c.P[0]) * hh[0] + (q.P[1] - c.P[1]) * hh[1]) / k, ((q.D[0] - c.D[0]) * hh[0] + (q.D[1] - c.D[1]) * hh[1]) / k]; const [A, C] = d(x, e), [B, D] = d(t, a); this.gauss.push({ b, key, c, A, B, C, D }); } }
      if (b.field) this.fan(b, make);
      for (const [key, c] of lines.c) this.chiefs.push({ b, key, ...c });
      for (const r of recs.values()) {
        const p = r.par;
        if (p.c && p.x && p.tx && p.z && p.tz) {
          const [hh, vv] = hv(p.c.D), d = (q, ax, k) => [(dot(q.P, ax) - dot(p.c.P, ax)) / k, (dot(q.D, ax) - dot(p.c.D, ax)) / k];
          const [A, C] = d(p.x, hh, e), [B, D] = d(p.tx, hh, a), [A2, C2] = d(p.z, vv, e), [B2, D2] = d(p.tz, vv, a);
          r.m = { A, B, C, D, A2, B2, C2, D2 };
        }
        if (!r.el.keep) continue;
        let list = this.recs.get(r.el);
        if (!list) this.recs.set(r.el, list = []);
        list.push(r);
      }
      return [...recs.values()];
    }
    /** How a diffracted beam spreads, for the board: rays from the opening, as bright as the light is in their direction. */
    fan(b, make) {
      const F = b.field, n = 61, k = TAU / b.lam * 1e6, most = Math.min(0.9, F.spread * b.lam * 1e-6), [h] = hv(b.D0), I = [];
      const xs = F.x.pts(160);
      for (let i = 0; i < n; i++) {
        const th = most * (-1 + (2 * i) / (n - 1)); let re = 0, im = 0;
        for (const [x, w] of xs) { const [ur, ui] = F.x.at(x), p = -k * th * x, c = Math.cos(p) * w, s = Math.sin(p) * w; re += ur * c - ui * s; im += ur * s + ui * c; }
        I.push([th, re * re + im * im]);
      }
      const top = Math.max(...I.map((q) => q[1]), 1e-300);
      if (b.minus) return;                          // (what a disc takes away isn't drawn)
      for (const [i, [th, q]] of I.entries()) if (q > top * 0.004) this.tracer.run(make(b.P0, unit([b.D0[0] + h[0] * th, b.D0[1] + h[1] * th, 0])), () => {}, (r, P, Q, end) => this.segs.push({ b, i, u: 0, key: r.key, step: r.step, P, Q, I: (q / top) * b.fanI, p: pow(r.J), J: r.J, med: r.med, end, fan: true }));
    }
  }

  /* ================= adding up what arrives =================
     A window on a face: { s0, z0 (its first spot), d (spacing), nx, nz }. */

  /** Is this path's field that of a Gaussian beam (or a diffracted one), rather than a net's? */
  function smooth(rec) {
    const b = rec.b, m = rec.m;
    if (b.field) return true;
    if (!b.wx || !m) return false;
    // (a net will do where the beam is much wider than diffraction alone would make it)
    const l = b.lam * 1e-6, geo = Math.abs(m.A) * b.wx, dif = (Math.abs(m.B) * l) / (PI * b.wx);
    return !(geo > 3 * dif && rec.n > 0.5 * rec.G * rec.G && (geo > 1.5 * b.wx || b.net3));
  }
  /** The field on a face as one path brings it, for what sends it on: { P (the face's middle), D, J, opl, x, z (samplers) }, or null. */
  function onFace(rec, face, half, n0) {
    const k = (TAU / rec.b.lam) * 1e6 * n0, n = 900, P = [face.p[0], face.p[1], 0];
    let c = rec.par.c;
    if (smooth(rec)) {
      const [h, v] = hv(c.D), ht = dot(h, [-face.n[1], face.n[0], 0]), S = Array.from({ length: n }, (_, i) => -half + (2 * half * i) / (n - 1)), g = rec.b.minus ? -1 : 1;
      const lists = rec.b.field?.mask ? null : [axis(rec, S.map((s) => (s - c.s) * ht), false), axis(rec, S.map((z) => (z - c.z) * v[2]), true)];
      if (!lists) return null;
      const at = (A, f) => (x) => { const t = clamp(((x + half) / (2 * half)) * (n - 1), 0, n - 1), i = Math.min(n - 2, Math.floor(t)), q = t - i; return [((1 - q) * A[2 * i] + q * A[2 * i + 2]) * f, ((1 - q) * A[2 * i + 1] + q * A[2 * i + 3]) * f]; };
      return { P, D: c.D, J: whole(c, rec.b.lam), opl: c.opl - n0 * (c.D[0] * (c.P[0] - P[0]) + c.D[1] * (c.P[1] - P[1]) + c.D[2] * c.P[2]), x: at(lists[0], g), z: at(lists[1], 1), side: c.side };
    }
    const G = rec.G, U = net(G); let best = Infinity, at0 = -1;
    rec.v.forEach((q, i) => { if (q && q.s * q.s + q.z * q.z < best) { best = q.s * q.s + q.z * q.z; at0 = i; } });
    if (at0 < 0) return null;
    c = rec.v[at0];
    const i = at0 % G, j = (at0 - i) / G, a = (i < G - 1 && rec.v[at0 + 1]) || c, b = (i && rec.v[at0 - 1]) || c, d = (j < G - 1 && rec.v[at0 + G]) || c, e = (j && rec.v[at0 - G]) || c, du = (2 / (G - 1)) * ((a !== c) + (b !== c)), dv = (2 / (G - 1)) * ((d !== c) + (e !== c));
    if (a === b || d === e) return null;
    const J = whole(c, rec.b.lam), jac = Math.abs((a.s - b.s) * (d.z - e.z) - (a.z - b.z) * (d.s - e.s)) / (du * dv), ks = (a.gs - b.gs) / (a.s - b.s), kz = (d.gz - e.gz) / (d.z - e.z), A = Math.sqrt(rec.b.dens(U[i], U[j]) / jac);
    if (!J || !A) return null;
    const ph = (m, q) => (x) => { const t = (k * m * x * x) / 2; return [q * Math.cos(t), q * Math.sin(t)]; };
    const X = ph(ks, A), Z = ph(kz, 1);
    return { P, D: c.D, J, opl: c.opl - n0 * (c.D[0] * (c.P[0] - P[0]) + c.D[1] * (c.P[1] - P[1]) + c.D[2] * c.P[2]), x: (x) => X(x - c.s), z: (z) => Z(z - c.z), side: c.side };
  }
  /** A ray's field, whatever it has met on its way; null where something kept it back. */
  function whole(r, lam = r.lam) { return r.maps ? chain(r.maps, r.J, lam, (q) => [q.s, q.z]) : r.J; }
  /** The ray meets something that isn't the same all over: what that does is worked out spot by spot, later. */
  const meets = (r, el, at, more) => { r.maps = [...(r.maps || []), { el, s: at.s, z: at.z, J: r.J, side: 1, ...more }]; r.J = EYE; };
  /** A sampler over openings: list of [middle, half width]. */
  function openings(at, list, half) {
    return { at: (x) => (list.some(([m, h]) => Math.abs(x - m) <= h) ? at(x) : [0, 0]), half, fine: half / 700,
      pts: (n) => { const all = list.reduce((s, [, h]) => s + h, 0), out = []; for (const [m, h] of list) { const k = Math.max(6, Math.ceil((n * h) / all)), w = (2 * h) / k; for (let i = 0; i < k; i++) out.push([m - h + w * (i + 0.5), w]); } return out; } };
  }
  const csqrt = (re, im) => { const r = Math.hypot(re, im), a = Math.sqrt(Math.max(0, (r + re) / 2)), b = Math.sqrt(Math.max(0, (r - re) / 2)); return [a, im < 0 ? -b : b]; };

  /** Along one direction (x: in the bench's plane; else up): the field at these distances from the path's middle, [re, im, …]. */
  function axis(rec, X, vertical) {
    const b = rec.b, m = rec.m, l = b.lam * 1e-6, k = TAU / l, A = vertical ? m.A2 : m.A, B = vertical ? m.B2 : m.B, C = vertical ? m.C2 : m.C, D = vertical ? m.D2 : m.D, out = new Float64Array(2 * X.length);
    if (!b.field) {
      const w = vertical ? b.wz : b.wx, q = l / (PI * w * w);                       // 1/q at the start: i·q
      const [sr, si] = csqrt(A, B * q), d = sr * sr + si * si, n0 = (Math.pow(2 / PI, 0.25) / Math.sqrt(w)) * (vertical ? 1 : Math.sqrt(b.unit ?? b.P)), ar = (n0 * sr) / d, ai = (-n0 * si) / d;
      const e = A * A + B * B * q * q, qr = (C * A + D * q * B * q) / e, qi = (D * q * A - C * B * q) / e;    // 1/q here = (C + D·iq)/(A + B·iq)
      for (let i = 0; i < X.length; i++) { const x2 = X[i] * X[i], g = Math.exp((-k * x2 * qi) / 2), p = (k * x2 * qr) / 2, c = Math.cos(p) * g, s = Math.sin(p) * g; out[2 * i] = ar * c - ai * s; out[2 * i + 1] = ar * s + ai * c; }
      return out;
    }
    const F = vertical ? b.field.z : b.field.x, reach = Math.max(1e-9, ...X.map(Math.abs)), lb = l * B;
    if (Math.abs(lb) < 1e-9 + F.half * F.fine * 2) {      // (an image of the opening itself)
      for (let i = 0; i < X.length; i++) { const [r, j] = F.at(X[i] / A), g = 1 / Math.sqrt(Math.abs(A) || 1), p = (PI * C * X[i] * X[i]) / (l * A), c = Math.cos(p) * g, s = Math.sin(p) * g; out[2 * i] = r * c - j * s; out[2 * i + 1] = r * s + j * c; }
      return out;
    }
    const pts = F.pts(clamp(Math.ceil(16 + (8 * F.half * (reach + Math.abs(A) * F.half)) / Math.abs(lb)), 40, 1400)), dx = X.length > 1 ? X[1] - X[0] : 0;
    const g = 1 / Math.sqrt(Math.abs(lb)), rot = B > 0 ? -PI / 4 : PI / 4;
    for (const [x, w] of pts) {
      const [ur, ui] = F.at(x); if (!ur && !ui) continue;
      const p0 = (PI * A * x * x) / lb - (TAU * x * X[0]) / lb, c = Math.cos(p0) * w, s = Math.sin(p0) * w, st = (-TAU * x * dx) / lb, cs = Math.cos(st), sn = Math.sin(st);
      let re = ur * c - ui * s, im = ur * s + ui * c;
      for (let i = 0; i < X.length; i++) { out[2 * i] += re; out[2 * i + 1] += im; const r = re * cs - im * sn; im = re * sn + im * cs; re = r; }
    }
    for (let i = 0; i < X.length; i++) { const p = (PI * D * X[i] * X[i]) / lb + rot, c = Math.cos(p) * g, s = Math.sin(p) * g, re = out[2 * i], im = out[2 * i + 1]; out[2 * i] = re * c - im * s; out[2 * i + 1] = re * s + im * c; }
    return out;
  }
  /** The same for an opening that isn't a rectangle: both directions at once. */
  function both(rec, X, Z) {
    const b = rec.b, m = rec.m, l = b.lam * 1e-6, F = b.field, nx = X.length, nz = Z.length, out = new Float64Array(2 * nx * nz);
    const lb = l * m.B, lb2 = l * m.B2, rx = Math.max(...X.map(Math.abs)), rz = Math.max(...Z.map(Math.abs)), a = F.x.half;
    const n = clamp(Math.ceil(24 + (6 * a * (Math.max(rx, rz) + (Math.abs(m.A) + 1) * a)) / Math.max(1e-9, Math.min(Math.abs(lb), Math.abs(lb2)))), 48, 300), h = (2 * a) / n;
    const row = new Float64Array(2 * nz * n);
    for (let i = 0; i < n; i++) {                  // first up and down, for each stripe of the opening
      const x = -a + h * (i + 0.5), [vr, vi] = F.x.at(x);
      const px = (PI * m.A * x * x) / lb, c0 = Math.cos(px), s0 = Math.sin(px), ur = vr * c0 - vi * s0, ui = vr * s0 + vi * c0;
      for (let j = 0; j < n; j++) {
        const z = -a + h * (j + 0.5), M = F.mask(x, z);
        if (!M) continue;
        const [wr, wi] = F.z.at(z), p = (PI * m.A2 * z * z) / lb2 - (TAU * z * Z[0]) / lb2, c = Math.cos(p) * M, s = Math.sin(p) * M, st = nz > 1 ? (-TAU * z * (Z[1] - Z[0])) / lb2 : 0, cs = Math.cos(st), sn = Math.sin(st);
        const ar = ur * wr - ui * wi, ai = ur * wi + ui * wr;
        let re = ar * c - ai * s, im = ar * s + ai * c;
        for (let t = 0; t < nz; t++) { const o = 2 * (t * n + i); row[o] += re; row[o + 1] += im; const r = re * cs - im * sn; im = re * sn + im * cs; re = r; }
      }
    }
    const g = (h * h) / Math.sqrt(Math.abs(lb * lb2)), rot = (lb > 0 ? -PI / 4 : PI / 4) + (lb2 > 0 ? -PI / 4 : PI / 4);
    for (let t = 0; t < nz; t++) for (let i = 0; i < n; i++) {
      let re = row[2 * (t * n + i)], im = row[2 * (t * n + i) + 1];
      if (!re && !im) continue;
      const x = -a + h * (i + 0.5), p = (-TAU * x * X[0]) / lb, c = Math.cos(p), s = Math.sin(p), r0 = re * c - im * s; im = re * s + im * c; re = r0;
      const st = nx > 1 ? (-TAU * x * (X[1] - X[0])) / lb : 0, cs = Math.cos(st), sn = Math.sin(st);
      for (let e = 0; e < nx; e++) { const o = 2 * (t * nx + e); out[o] += re; out[o + 1] += im; const r = re * cs - im * sn; im = re * sn + im * cs; re = r; }
    }
    for (let t = 0; t < nz; t++) for (let e = 0; e < nx; e++) { const o = 2 * (t * nx + e), p = (PI * m.D * X[e] * X[e]) / lb + (PI * m.D2 * Z[t] * Z[t]) / lb2 + rot, c = Math.cos(p) * g, s = Math.sin(p) * g, re = out[o], im = out[o + 1]; out[o] = re * c - im * s; out[o + 1] = re * s + im * c; }
    return out;
  }

  /* Fields being added: eight numbers a spot (h and v, from each of the source's two directions), and how far apart in way they are. */
  const flipH = (J, side) => (side < 0 ? [-J[0], -J[1], -J[2], -J[3], J[4], J[5], J[6], J[7]] : J);
  function addSmooth(rec, g, acc, n0) {
    const c = rec.par.c;
    if (!c) return;
    const f = c.face, [h, v] = hv(c.D), t = [-f.n[1], f.n[0], 0], ht = dot(h, t), k = (TAU / rec.b.lam) * 1e6 * n0, X = [], Z = [];
    for (let i = 0; i < g.nx; i++) X.push((g.s0 + i * g.d - c.s) * ht);
    for (let j = 0; j < g.nz; j++) Z.push((g.z0 + j * g.d - c.z) * v[2]);
    const J = flipH(c.J, c.side), F = rec.b.field, sign = rec.b.minus ? -1 : 1, p0 = k * c.opl, one = F && F.mask ? both(rec, X, Z) : null;
    const ax = one ? null : axis(rec, X, false), az = one ? null : axis(rec, Z, true);
    const sx = X.map((_, i) => { const q = p0 + k * dot(c.D, t) * (g.s0 + i * g.d - c.s); return [Math.cos(q), Math.sin(q)]; }), sz = Z.map((_, j) => { const q = k * c.D[2] * (g.z0 + j * g.d - c.z); return [Math.cos(q), Math.sin(q)]; });
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
      const o = j * g.nx + i;
      let ur, ui;
      if (one) { ur = one[2 * o]; ui = one[2 * o + 1]; } else { const a = ax[2 * i], b = ax[2 * i + 1], p = az[2 * j], q = az[2 * j + 1]; ur = a * p - b * q; ui = a * q + b * p; }
      const cr = sx[i][0] * sz[j][0] - sx[i][1] * sz[j][1], ci = sx[i][0] * sz[j][1] + sx[i][1] * sz[j][0], re = (ur * cr - ui * ci) * sign, im = (ur * ci + ui * cr) * sign;
      let JJ = J;
      if (c.maps) JJ = flipH(chain(c.maps, c.J, rec.b.lam, (q) => [q.s + (g.s0 + i * g.d - c.s) * (q.ks || 1), q.z + (g.z0 + j * g.d - c.z) * (q.kz || 1)]), c.side);
      if (!JJ) continue;
      let W = 0;
      for (let e = 0; e < 8; e += 2) { const a = JJ[e] * re - JJ[e + 1] * im, b = JJ[e] * im + JJ[e + 1] * re; acc.f[8 * o + e] += a; acc.f[8 * o + e + 1] += b; W += a * a + b * b; }
      acc.w[o] += W; const way = c.opl - acc.ref; acc.o1[o] += W * way; acc.o2[o] += W * way * way;
    }
  }
  /** The field after everything on its way that isn't the same all over (a sample, a wedge): maps, each with what came before it. */
  function chain(maps, J, lam, where) {
    let T = null;
    for (const q of maps) {
      const [s, z] = where(q), M = q.el.map(s, z, lam, q);
      if (!M) return null;
      const b = typeof M === 'number' ? scale(q.J, M) : mul(M, q.J);
      T = T ? mul(b, T) : b;
    }
    return mul(J, T);
  }

  /** Between the rays of a net that bends strongly (near a focus with errors), more of them, along smooth curves. */
  function finer(rec) {
    const G = rec.G, V = rec.v, N = 3 * (G - 1) + 1, out = new Array(N * N), cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    const at = (i, j) => (i < 0 || j < 0 || i >= G || j >= G ? null : V[j * G + i]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = Math.min(G - 2, Math.floor(x / 3)), j = Math.min(G - 2, Math.floor(y / 3)), t = x / 3 - i, u = y / 3 - j, A = at(i, j), B = at(i + 1, j), C = at(i, j + 1), D = at(i + 1, j + 1);
      if (!A || !B || !C || !D) { if (!t && !u && A) out[y * N + x] = { ...A }; continue; }
      const rows = [-1, 0, 1, 2].map((q) => [-1, 0, 1, 2].map((p) => at(i + p, j + q))), all = rows.every((r) => r.every(Boolean)), w = [(1 - t) * (1 - u), t * (1 - u), (1 - t) * u, t * u];
      const f = (k) => (all ? cr(...rows.map((r) => cr(r[0][k], r[1][k], r[2][k], r[3][k], t)), u) : w[0] * A[k] + w[1] * B[k] + w[2] * C[k] + w[3] * D[k]);
      out[y * N + x] = { ...A, s: f('s'), z: f('z'), gs: f('gs'), gz: f('gz'), J: A.J.map((v, k) => w[0] * v + w[1] * B.J[k] + w[2] * C.J[k] + w[3] * D.J[k]), maps: A.maps && A.maps.map((m, k) => ({ ...m, s: w[0] * m.s + w[1] * B.maps[k].s + w[2] * C.maps[k].s + w[3] * D.maps[k].s, z: w[0] * m.z + w[1] * B.maps[k].z + w[2] * C.maps[k].z + w[3] * D.maps[k].z })) };
    }
    return { ...rec, G: N, v: out };
  }
  /** How far a net is from evenly spread, measured by its own size. */
  function bends(rec) {
    const G = rec.G, V = rec.v, m = (G - 1) / 2; let lo = Infinity, hi = -Infinity, d = 0;
    for (let i = 0; i < G; i++) { const b = V[m * G + i]; if (!b) continue; lo = Math.min(lo, b.s); hi = Math.max(hi, b.s); const a = i && V[m * G + i - 1], c = i < G - 1 && V[m * G + i + 1]; if (a && c) d = Math.max(d, Math.abs(a.s - 2 * b.s + c.s)); }
    return hi > lo ? (d * G) / (hi - lo) : 0;
  }

  function addNet(rec, g, acc, n0, phase) {
    if (!phase && rec.G >= 15 && bends(rec) > 0.25) rec = finer(rec);
    const G = rec.G, V = rec.v, b = rec.b, k = (TAU / b.lam) * 1e6, U = net(G), du = G > 1 ? 2 / (G - 1) : 1;
    // how much the net has spread at each of its rays
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const p = V[j * G + i];
      if (!p) continue;
      const a = (i < G - 1 && V[j * G + i + 1]) || p, c = (i && V[j * G + i - 1]) || p, d = (j < G - 1 && V[(j + 1) * G + i]) || p, e = (j && V[(j - 1) * G + i]) || p;
      const m = (a !== p) + (c !== p) || 1, n = (d !== p) + (e !== p) || 1;
      p.jac = Math.abs(((a.s - c.s) * (d.z - e.z) - (a.z - c.z) * (d.s - e.s)) / (m * n * du * du)) || 1e-9;
      p.r = 1 / Math.sqrt(p.jac); p.u = U[i]; p.w = U[j]; p.F = flipH(p.J, p.side);
    }
    const tri = (A, B, C) => {
      if (!A || !B || !C) return;
      const det = (B.s - A.s) * (C.z - A.z) - (C.s - A.s) * (B.z - A.z);
      if (Math.abs(det) < 1e-14) return;
      // what leaves the source in this piece of the net arrives in this piece of the screen: no more, no less
      const I0 = (b.dens(A.u, A.w) + b.dens(B.u, B.w) + b.dens(C.u, C.w)) / 3, even = Math.sqrt((du * du) / Math.abs(det) / ((A.r * A.r + B.r * B.r + C.r * C.r) / 3));
      if (Math.abs(det) < 2 * g.d * g.d) {      // (smaller than a spot: all of it onto that spot)
        const i = Math.round(((A.s + B.s + C.s) / 3 - g.s0) / g.d), j = Math.round(((A.z + B.z + C.z) / 3 - g.z0) / g.d);
        if (i >= 0 && j >= 0 && i < g.nx && j < g.nz && I0) { const J = whole(A, b.lam); if (J) { const P = (I0 * du * du * 0.5 * pow(J)) / (g.d * g.d), o = j * g.nx + i, q = Math.sqrt(P / (acc.x[o] + P || 1)); acc.x[o] += P; if (q > 0.7) acc.J[o] = J; } }
        return;
      }
      const i0 = Math.max(0, Math.ceil((Math.min(A.s, B.s, C.s) - g.s0) / g.d)), i1 = Math.min(g.nx - 1, Math.floor((Math.max(A.s, B.s, C.s) - g.s0) / g.d)), j0 = Math.max(0, Math.ceil((Math.min(A.z, B.z, C.z) - g.z0) / g.d)), j1 = Math.min(g.nz - 1, Math.floor((Math.max(A.z, B.z, C.z) - g.z0) / g.d));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const s = g.s0 + i * g.d, z = g.z0 + j * g.d, q = ((s - A.s) * (C.z - A.z) - (C.s - A.s) * (z - A.z)) / det, r = ((B.s - A.s) * (z - A.z) - (s - A.s) * (B.z - A.z)) / det, p = 1 - q - r;
        if (p < 0 || q < 0 || r <= 0) continue;
        const I = b.dens(p * A.u + q * B.u + r * C.u, p * A.w + q * B.w + r * C.w);
        if (!I) continue;
        const amp = Math.sqrt(I) * even * (p * A.r + q * B.r + r * C.r), o = j * g.nx + i, way = p * (A.opl + 0.5 * n0 * (A.gs * (s - A.s) + A.gz * (z - A.z))) + q * (B.opl + 0.5 * n0 * (B.gs * (s - B.s) + B.gz * (z - B.z))) + r * (C.opl + 0.5 * n0 * (C.gs * (s - C.s) + C.gz * (z - C.z)));
        let re = amp, im = 0;
        if (phase) { const t = k * way; re = amp * Math.cos(t); im = amp * Math.sin(t); }
        let M = null;
        if (A.maps) {
          const am = A.maps, bm = B.maps, cm = C.maps; let T = null;
          for (let e = 0; e < am.length; e++) {
            const m = am[e], X = m.el.map(p * m.s + q * bm[e].s + r * cm[e].s, p * m.z + q * bm[e].z + r * cm[e].z, b.lam, m);
            if (!X) { T = null; break; }
            const Y = typeof X === 'number' ? (X === 1 ? m.J : scale(m.J, X)) : mul(X, m.J);
            T = T ? mul(Y, T) : Y;
          }
          if (!T) continue;
          M = mul(A.F, T);
        }
        let W = 0;
        for (let e = 0; e < 8; e += 2) {
          const jr = M ? M[e] : p * A.F[e] + q * B.F[e] + r * C.F[e], ji = M ? M[e + 1] : p * A.F[e + 1] + q * B.F[e + 1] + r * C.F[e + 1], x = jr * re - ji * im, y = jr * im + ji * re;
          acc.f[8 * o + e] += x; acc.f[8 * o + e + 1] += y; W += x * x + y * y;
        }
        acc.w[o] += W; const wy = way - acc.ref; acc.o1[o] += W * wy; acc.o2[o] += W * wy * wy;
      }
    };
    for (let j = 0; j < G - 1; j++) for (let i = 0; i < G - 1; i++) { const a = V[j * G + i], c = V[j * G + i + 1], d = V[(j + 1) * G + i], e = V[(j + 1) * G + i + 1]; tri(a, c, e); tri(a, e, d); }
  }

  /**
   * What arrives in a window: each(lam, bin, field (8 a spot), intensity (mW/mm² a spot)) for every wavelength of every source.
   * Paths of one source interfere, as far as the light's line is narrow enough for how much longer one way is than another.
   */
  function gather(world, recs, g, each) {
    const n = g.nx * g.nz, sets = new Map(), n0 = world.n0(589);
    for (const r of recs) { const k = r.b.root + ':' + r.b.lam; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(r); }
    const acc = { f: new Float64Array(8 * n), w: new Float64Array(n), o1: new Float64Array(n), o2: new Float64Array(n), x: new Float64Array(n), J: [], ref: 0 }, I = new Float64Array(n);
    for (const list of sets.values()) {
      acc.f.fill(0); acc.w.fill(0); acc.o1.fill(0); acc.o2.fill(0); acc.x.fill(0); acc.J = [];
      const b = list[0].b, first = list[0].par.c || list[0].v.find(Boolean);
      acc.ref = first ? first.opl : 0;
      for (const r of list) if (smooth(r)) addSmooth(r, g, acc, n0); else addNet(r, g, acc, n0, list.length > 1);
      const line = b.line || b.bin || 0, l = b.lam, c = ((PI * line * 1e6) / (l * l)) ** 2 / (4 * Math.LN2);     // (way in mm; line, wavelength in nm)
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let e = 0; e < 8; e++) s += acc.f[8 * i + e] ** 2;
        const W = acc.w[i];
        if (list.length > 1 && W > 0 && c) { const m = acc.o1[i] / W, d = 4 * Math.max(0, acc.o2[i] / W - m * m), k = Math.exp(-c * d); s = W + k * (s - W); }
        if (acc.x[i]) { const J = acc.J[i], k = J ? Math.sqrt(acc.x[i] / pow(J)) : 0; if (J && !W) for (let e = 0; e < 8; e++) acc.f[8 * i + e] = J[e] * k; s += acc.x[i]; }
        I[i] = s;
      }
      each(l, b, acc.f, I);
    }
  }

  /** The window that holds what reaches a face (within ±a, ±b), or null. */
  function windowOf(recs, a, b, px) {
    let s1 = Infinity, s2 = -Infinity, z1 = Infinity, z2 = -Infinity;
    for (const r of recs) {
      const grow = (s, z, ds, dz) => { s1 = Math.min(s1, s - ds); s2 = Math.max(s2, s + ds); z1 = Math.min(z1, z - dz); z2 = Math.max(z2, z + dz); };
      if (smooth(r)) {
        const c = r.par.c, bm = r.b, l = bm.lam * 1e-6;
        if (!c) continue;
        if (bm.field) { const u = Math.abs(r.m.A) * bm.field.x.half + Math.abs(r.m.B) * l * bm.field.spread, w = Math.abs(r.m.A2) * bm.field.z.half + Math.abs(r.m.B2) * l * (bm.field.spreadZ || bm.field.spread); grow(c.s, c.z, u, w); }
        else { const w = (A, B, w0) => 2.2 * Math.hypot(A * w0, (B * l) / (PI * w0)); grow(c.s, c.z, w(r.m.A, r.m.B, bm.wx) / Math.max(0.05, Math.abs(c.D[0] * c.face.n[0] + c.D[1] * c.face.n[1])), w(r.m.A2, r.m.B2, bm.wz)); }
      } else for (const v of r.v) if (v) grow(v.s, v.z, 0, 0);
    }
    if (!(s2 >= s1)) return null;
    s1 = Math.max(-a, s1); s2 = Math.min(a, s2); z1 = Math.max(-b, z1); z2 = Math.min(b, z2);
    if (s2 < s1 || z2 < z1) return null;
    const pad = Math.max(1e-6, Math.max(s2 - s1, z2 - z1) * 0.03), w = s2 - s1 + 2 * pad, h = z2 - z1 + 2 * pad, d = Math.max(w, h) / px;
    // (a hair off the middle, so that no spot falls on an edge of the net)
    return { s0: Math.max(-a, s1 - pad) + d * 0.4931, z0: Math.max(-b, z1 - pad) + d * 0.5067, d, nx: Math.max(3, Math.min(px, Math.round(w / d))), nz: Math.max(3, Math.min(px, Math.round(h / d))) };
  }

  /* ================= thin layers ================= */

  /** The share of the amplitude thrown back (p and s) by layers [{ n, d (nm) }] on something of index ns, from n0: [pr, pi, sr, si]. ns may be [n, k]. */
  function layers(list, ns, lam, cos0 = 1, n0 = 1) {
    const sin2 = n0 * n0 * (1 - cos0 * cos0), out = [], S = Array.isArray(ns) ? ns : [ns, 0];
    for (const pol of ['p', 's']) {
      let m = [1, 0, 0, 0, 0, 0, 1, 0];                 // [m11, m12; m21, m22]
      for (const q of list) { const c = Math.sqrt(1 - sin2 / (q.n * q.n)), d = (TAU * q.n * q.d * c) / lam, y = pol === 's' ? q.n * c : q.n / c; m = mul(m, [Math.cos(d), 0, 0, -Math.sin(d) / y, 0, -Math.sin(d) * y, Math.cos(d), 0]); }
      // the ground: its index may be complex (a metal, silicon)
      const n2 = [S[0] * S[0] - S[1] * S[1], 2 * S[0] * S[1]], u = csqrt(n2[0] - sin2, n2[1]);                          // n·cos
      const Y = pol === 's' ? u : (() => { const d = u[0] * u[0] + u[1] * u[1]; return [(n2[0] * u[0] + n2[1] * u[1]) / d, (n2[1] * u[0] - n2[0] * u[1]) / d]; })();
      const y0 = pol === 's' ? n0 * cos0 : n0 / cos0, B = [m[0] + m[2] * Y[0] - m[3] * Y[1], m[1] + m[2] * Y[1] + m[3] * Y[0]], C = [m[4] + m[6] * Y[0] - m[7] * Y[1], m[5] + m[6] * Y[1] + m[7] * Y[0]];
      const a = [y0 * B[0] - C[0], y0 * B[1] - C[1]], b = [y0 * B[0] + C[0], y0 * B[1] + C[1]], d = b[0] * b[0] + b[1] * b[1];
      let r = [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
      if (pol === 'p') r = [-r[0], -r[1]];               // (counted as Fresnel's r of a face is here)
      out.push(...r);
    }
    return out;
  }

  return { N, GLASSES, CRYSTALS, index, verdet, cmf, rgbOf, colorOf, whiteOf, planck, mul, EYE, pow, scale, turn, along, polarizer, retarder, stokes, dot, cross, unit, hv, bySurface, at3, mix, World, Tracer, gather, windowOf, smooth, onFace, whole, meets, openings, layers, axis, chain, lin, gam };
})();
