'use strict';
// An optics scene at work: the bench put together and solved (OpticsWorld, in the mechanics' World's place), the light drawn on the
// board, and the instruments: a screen, a detector, a polarimeter, a spectrometer. (The microscope: js/microscope.js.)

const OPT_THUMB = { net: 13, lamp: 7, px: 56, rough: 4 };                  // (a preview's)
const OPT_LOW = { net: 13, lamp: 9, px: 80, rough: 2.5 }, OPT_HIGH = { net: 41, lamp: 25, px: 210, rough: 1 };

class OpticsWorld {
  constructor(scene) { this.scene = scene; this.t = 0; this.dyn = []; this.error = null; this.grains = null; this.els = new Map(); this.errors = []; this.level = 0; this.version = 0; this.at = -1; this.put(); }
  /** The bench as it is now. blank: with nothing but water in the cuvettes. */
  assemble(blank) {
    const s = this.scene.settings, W = new Light.World({ n0: s.medium === 'water' ? 'water' : 'air', ghosts: s.ghosts });
    W.bands = [];
    let uid = 0;
    for (const c0 of this.scene.components) {
      const d = TYPES[c0.type];
      if (!d?.optics) continue;
      const c = optAt(c0, this.t), old = blank ? null : this.els.get(c0.id), el = old || { id: c0.id };
      Object.assign(el, { c, def: d, uid: ++uid, ends: [], P: pointsOf(c), keep: false, thin: null, emit: null, map: null, world: this });
      if (!blank) this.els.set(c0.id, el);
      if (d.build) d.build(new OptFrame(W, el, c), c, el, this.t, blank);
      if (blank) (this.twins ||= new Map()).set(c0.id, el);
    }
    return W;
  }
  put() { this.light = this.assemble(false); this.at = this.t; this.solved = null; this.empty = null; }
  /** Solved, as finely as asked for (or better). */
  ready(level = this.level) {
    if (this.at !== this.t) this.put();
    if (this.solved === null || this.solved < level) {
      const t0 = performance.now(), slow = this.slow || 1, q = level ? { ...OPT_HIGH, net: slow > 2 ? 25 : 41, px: slow > 2 ? 130 : 210 } : this.thumb ? OPT_THUMB : OPT_LOW;
      try { this.light.solve(q); this.error = null; } catch (e) { console.error('following the light', e); this.error = e.message; }
      this.solved = level; this.empty = null; this.version++;
      if (level) this.slow = (performance.now() - t0) / 150;
    }
    return this.light;
  }
  /** The same with nothing in the cuvettes: what a spectrophotometer compares with. */
  blank() { this.ready(); if (!this.empty) { this.twins = new Map(); this.empty = this.assemble(true); this.empty.solve(this.light.q); this.empty.twins = this.twins; } return this.empty; }
  /** t goes on by dt: nothing remembers what was before, so in one go. */
  step(dt = 1e-3) { this.t += dt; return true; }
  copyState(o) { this.t = o.t; this.cost = o.cost; this.slow = o.slow; }
  energy() { return { ke: 0, pe: 0, el: 0, total: 0 }; }
  get moving() { return this.scene.components.some((c) => TYPES[c.type]?.optics && (movesNow(c) || (c.type === 'cuvette' && this.els.get(c.id)?.mix?.what?.startsWith('C₁₂')))); }
}
/** The bench in the shape the app expects of a scene (js/build.js, buildWorld). */
function buildOptics(scene) { const world = new OpticsWorld(scene); return { world, els: world.els, joints: [], meets: [], errors: world.errors, loads: [], optics: true }; }

/* ================= what arrives ================= */

/** Kept with what was worked out: done again only when the light was. */
const onceFor = (el, key, make) => { const v = el.world.version, k = (el.memo ||= {}); if (!k[key] || k[key].v !== v) k[key] = { v, r: make() }; return k[key].r; };
/** All that reaches a round (or square) face of this half width: { P, S (Stokes), lines: [{ lam, P, bin, line }], win }. */
function arrive(W, el, half, square = false) {
  const recs = (W.recs?.get(el) || []).filter((r) => !r.b.obj), out = { P: 0, S: [0, 0, 0, 0], lines: [], win: null };
  const g = recs.length ? Light.windowOf(recs, half, half, Math.min(90, W.q.px)) : null;
  if (!g) return out;
  out.win = g;
  const a = g.d * g.d, ok = Array.from({ length: g.nx * g.nz }, (_, i) => { const s = g.s0 + (i % g.nx) * g.d, z = g.z0 + Math.floor(i / g.nx) * g.d; return square || s * s + z * z <= half * half; });
  let mx = 0, mz = 0, m2 = 0; const row = new Float64Array(g.nx);
  Light.gather(W, recs, g, (lam, b, f, I) => {
    let P = 0;
    for (let i = 0; i < I.length; i++) {
      if (!ok[i] || !I[i]) continue;
      P += I[i]; const s = g.s0 + (i % g.nx) * g.d, z = g.z0 + Math.floor(i / g.nx) * g.d; mx += I[i] * s; mz += I[i] * z; m2 += I[i] * (s * s + z * z); row[i % g.nx] += I[i];
      const S = Light.stokes(f.subarray(8 * i, 8 * i + 8)), k = S[0] ? I[i] / S[0] : 0; for (let e = 0; e < 4; e++) out.S[e] += S[e] * k * a;
    }
    out.P += P * a; out.lines.push({ lam, P: P * a, bin: b.bin || 0, line: b.line || 0 });
  });
  const T = out.P / a; if (T) { out.x = mx / T; out.y = mz / T; out.d = 2 * Math.SQRT2 * Math.sqrt(Math.max(0, m2 / T - out.x ** 2 - out.y ** 2)) || g.d; }
  out.lines.sort((p, q) => p.lam - q.lam);
  return out;
}

/* ---------- a screen's picture ---------- */
/** → { cv, nx, nz, I (all colours together, a spot), top, P } for a screen of w × h mm. */
function pictureOn(W, el, w, h, p) {
  const recs = W.recs?.get(el) || [], px = new Set(recs.map((r) => r.b.lam)).size > 12 ? Math.min(W.q.px, 150) : W.q.px, d = Math.max(w, h) / px, nx = Math.max(2, Math.round(w / d)), nz = Math.max(2, Math.round(h / d)), n = nx * nz;
  const g = { s0: -w / 2 + d * 0.4931, z0: -h / 2 + d * 0.5067, d, nx, nz }, X = new Float64Array(3 * n), I = new Float64Array(n);
  const add = (lam, F) => { let c = Light.cmf(lam); if (lam > 680 && lam <= 730) { const q = Light.cmf(680), k = c[1] / q[1]; c = q.map((v) => v * k); } if (lam < 390 || lam > 730) { const q = Light.cmf(lam < 390 ? 400 : 690); c = q.map((v) => v * 8); } const t = Math.max(...Light.lin(...c)) || 1, k = p.eye ? 1 : 0.5 / t + 0.5; for (let i = 0; i < n; i++) if (F[i]) { I[i] += F[i]; for (let e = 0; e < 3; e++) X[3 * i + e] += c[e] * F[i] * k; } };
  Light.gather(W, recs.filter((r) => !r.b.obj), g, (lam, b, f, F) => add(lam, F));
  for (const r of recs) if (r.b.obj && r.m) add(r.b.lam, imageOf(r, g));
  let P = 0; for (let i = 0; i < n; i++) P += I[i] * d * d;
  const cv = document.createElement('canvas'); cv.width = nx; cv.height = nz;
  const ctx = cv.getContext('2d', { willReadFrequently: true }), im = ctx.createImageData(nx, nz), L = new Float32Array(3 * n), tops = [], white = W.white || [1, 1, 1];
  for (let i = 0; i < n; i++) { const a = Light.lin(X[3 * i], X[3 * i + 1], X[3 * i + 2]); for (let e = 0; e < 3; e++) a[e] = Math.max(0, a[e] / white[e]); L.set(a, 3 * i); tops.push(Math.max(...a)); }
  const sorted = Float64Array.from(tops).sort(), high = sorted[Math.floor(n * 0.997)] || sorted[n - 1];
  let ref = high || 1;
  if (p.exp === 'set') { const k = I.reduce((s, v, i) => (tops[i] ? [s[0] + v, s[1] + tops[i]] : s), [0, 0]); ref = ((p.full / 100) * (k[0] ? k[1] / k[0] : 1)) || 1; }
  else if (P < (W.emitted || 1) * 2e-4) ref = high * Math.min(1e6, ((W.emitted || 1) * 2e-4) / Math.max(P, 1e-300));        // (all but dark: it looks dark)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const o = j * nx + i, q = 4 * ((nz - 1 - j) * nx + i), k = 1 / ref, m = tops[o] * k, over = m > 1 ? 1 / m : 1;
    for (let e = 0; e < 3; e++) im.data[q + e] = 255 * Light.gam(Math.min(1, Math.max(0, L[3 * o + e] * k * over)));
    im.data[q + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  return { cv, nx, nz, I, d, P, top: I.reduce((a, v) => Math.max(a, v), 0) };
}
/** An object's image: its picture, as large as the lenses make it, smeared as one of its points is. */
function imageOf(r, g) {
  const out = new Float64Array(g.nx * g.nz), c = r.par.c, { f, h } = r.b.obj, m = r.m, V = r.v.filter(Boolean);
  if (!c || !V.length) return out;
  const [hh] = Light.hv(c.D), ht = Math.sign(hh[0] * -c.face.n[1] + hh[1] * c.face.n[0]) || 1, A = m.A * ht, A2 = m.A2, G = r.G;
  if (Math.abs(A) < 1e-4 || Math.abs(A2) < 1e-4) return out;
  const all = [], k = 1 / (Math.abs(A * A2) * G * G * h * h * 4);
  r.v.forEach((v, i) => { if (!v) return; const U = -1 + (2 * (i % G)) / (G - 1), Q = -1 + (2 * Math.floor(i / G)) / (G - 1); if (U * U + Q * Q > 1) return; const J = Light.whole(v, r.b.lam); if (J) all.push([v.s, v.z, r.b.P * Light.pow(J) * k * 4]); });
  const few = Math.max(1, Math.floor(all.length / 180)), pts = all.filter((_, i) => i % few === 0);
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) { const s = g.s0 + i * g.d, z = g.z0 + j * g.d; let q = 0; for (const [a, b, w] of pts) { const x = (s - a) / A / h, y = (z - b) / A2 / h; if (x > -1.05 && x < 1.05 && y > -1.05 && y < 1.05 && f(x, y)) q += w; } out[j * g.nx + i] = q * few; }
  return out;
}

/* ================= the instruments ================= */

/** What a part shows on the board: at an offset from it that can be dragged. */
const CARD = (size) => [{ key: 'show', label: 'Show it on the board', type: 'bool', def: true }, { key: 'cs', label: 'Its size', type: 'range', def: size, min: 4, max: 40, step: 0.5, when: (p) => p.show }, { key: 'cx', def: 0, hidden: true }, { key: 'cy', def: 0, hidden: true }];
/** The box of a part itself, without its card. */
const coreBox = (c) => (TYPES[c.type].core ? TYPES[c.type].core(c, pointsOf(c)) : boxAround(optCorners(c)));
/** [x, y, w, h] of a card on the board, or null. */
function cardBox(c) {
  const d = TYPES[c.type], p = c.props;
  if (d.sheet) { const [w, h] = d.cardSize(p); return [c.x - w / 2, c.y - h / 2, w, h]; }
  if (!d.card || !p.show) return null;
  const [w, h] = d.cardSize(p), b = coreBox(c);
  return [p.cx || p.cy ? c.x + p.cx - w / 2 : c.x - w / 2, p.cx || p.cy ? c.y + p.cy - h / 2 : b[1] - h - 1.2, w, h];
}
const cardFrame = (g, x, y, w, h, dark = true) => { g.ctx.beginPath(); g.ctx.roundRect(x, y, w, h, 0.3); g.ctx.fillStyle = dark ? '#0b0b0d' : g.bg; g.ctx.fill(); g.ctx.strokeStyle = g.sel ? g.fg : g.muted; g.ctx.lineWidth = g.lw * 0.8; g.ctx.stroke(); };
const inBox = (b, x, y, r = 0) => !!b && x >= b[0] - r && x <= b[0] + b[2] + r && y >= b[1] - r && y <= b[1] + b[3] + r;
const niceLen = (v) => { const e = 10 ** Math.floor(Math.log10(v)), m = v / e; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e; };
const lenText = (mm) => (mm >= 1 ? fmtQ(mm, 'mm') : mm >= 1e-3 ? `${+(mm * 1000).toPrecision(3)} µm` : `${+(mm * 1e6).toPrecision(3)} nm`);

/** An instrument: takes in what reaches its face, looking to the left. */
const instrument = (d) => opt({
  cat: 'Instruments', instrument: true, ...d,
  build(B, c, el, t, blank) { const h = d.face(c.props); el.keep = true; el.thin = (T, ray, F, r, out, hit) => { if (d.both || ray.D[0] * F.n[0] + ray.D[1] * F.n[1] > 0) hit(el, ray, r, F); }; B.face(0, h[0], { act: 'thin', hz: h[1], round: !!h[2] }); if (d.more) d.more(B, c, el); },
  box: (c) => { const q = optCorners(c), b = d.card && cardBox(c); return boxAround(b ? [...q, [b[0], b[1]], [b[0] + b[2], b[1] + b[3]]] : q); },
  hit: (c, P, x, y, r) => { const [a, b] = unspot(c, x, y), [a1, a2, h] = d.size(c.props).map((v) => v / MM); return (a >= a1 - r - 0.1 && a <= a2 + r + 0.1 && Math.abs(b) <= h + r) || (!!d.card && inBox(cardBox(c), x, y, r * 0.2)); },
});
const EXPOSE = [{ key: 'exp', label: 'Brightness', type: 'select', options: ['auto', 'set'], names: { auto: 'Fits itself', set: 'Fixed' }, def: 'auto' }, { key: 'full', label: 'Brightest at', unit: 'mW/cm²', def: 5, min: 1e-9, max: 1e9, when: (p) => p.exp === 'set' }];
const screenPic = (el) => onceFor(el, 'pic', () => pictureOn(el.world.ready(), el, el.c.props.w, el.c.props.h, el.c.props));
const screenIn = (el) => onceFor(el, 'in', () => arrive(el.world.ready(), el, Math.max(el.c.props.w, el.c.props.h) / 2, true));
instrument({
  type: 'screen', name: 'Screen', prefix: 'A', desc: 'Shows the picture light makes on it, waves and all', size: (p) => [0, 3, p.w / 2], face: (p) => [p.w / 2, p.h / 2],
  props: [MMP('w', 'Width', 30, { min: 0.02 }), MMP('h', 'Height', 30, { min: 0.02 }), { key: 'view', label: 'Shows', type: 'select', options: ['pic', 'both', 'line'], names: { pic: 'Picture', both: 'Picture and curve', line: 'Curve across its middle' }, def: 'pic' }, ...EXPOSE, ...CARD(10), ...moves([])],
  look(g, p, u) { g.roundRect(0, -u(p.w / 2), 0.3, u(p.w), 0.05, g.fg, g.print ? g.bg : mix(g.bg, g.fg, 0.12)); g.line(0, -u(p.w / 2), 0, u(p.w / 2), g.print ? g.fg : '#ff9500', 1.8); },
  cardSize: (p) => { const k = p.cs / Math.max(p.w, p.h), H = p.h * k; return [p.w * k, p.view === 'pic' ? H : p.view === 'line' ? p.cs * 0.45 : H + p.cs * 0.32]; },
  card(g, c, el, [x, y, w, h]) {
    const p = el.c.props, pic = screenPic(el), H = p.view === 'line' ? 0 : p.view === 'pic' ? h : w * (p.h / p.w), ctx = g.ctx;
    cardFrame(g, x, y, w, h);
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, 0.3); ctx.clip();
    if (H) { ctx.imageSmoothingEnabled = true; ctx.drawImage(pic.cv, x, y, w, H); }
    if (p.view !== 'pic') {
      const j = pic.nz >> 1, y1 = y + h - 0.25, hh = h - H - 0.6; let top = 0; for (let i = 0; i < pic.nx; i++) top = Math.max(top, pic.I[j * pic.nx + i]);
      ctx.beginPath(); for (let i = 0; i < pic.nx; i++) { const X = x + (w * (i + 0.5)) / pic.nx, Y = y1 - (top ? pic.I[j * pic.nx + i] / top : 0) * hh; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = g.lw * 0.9; ctx.stroke();
    }
    ctx.restore();
    const L = niceLen(p.w * 0.4), l = (L / p.w) * w; g.line(x + 0.4, y + 0.45, x + 0.4 + l, y + 0.45, 'rgba(255,255,255,0.75)', 1.2); g.text(lenText(L), x + 0.4 + l / 2, y + 0.95, { size: 0.55, color: 'rgba(255,255,255,0.8)' });
  },
  measures: [{ key: 'P', label: 'Light on it', unit: 'mW', get: (el) => screenIn(el).P }, { key: 'd', label: 'Width of the spot', unit: 'mm', get: (el) => screenIn(el).d ?? NaN }, { key: 'x', label: 'Its middle', unit: 'mm', get: (el) => screenIn(el).x ?? NaN }, { key: 'I', label: 'Brightest spot', unit: 'mW/cm²', get: (el) => screenPic(el).top * 100 }],
});

const detIn = (el) => onceFor(el, 'in', () => arrive(el.world.ready(), el, el.c.props.D / 2));
const detRef = (el) => (el.c.props.ref === 'set' ? el.c.props.P0 : onceFor(el, 'ref', () => { const W = el.world.blank(); return arrive(W, W.twins.get(el.id), el.c.props.D / 2).P; }));
const share = (el) => { const r = detRef(el); return r > 1e-15 ? detIn(el).P / r : NaN; };
const absorbance = (el) => { const s = share(el); return s > 1e-12 ? -Math.log10(s) : NaN; };
instrument({
  type: 'detector', name: 'Detector', prefix: 'J', desc: 'A photodiode: how much light reaches it, and how much of it a sample took away', size: (p) => [0, 14, Math.max(8, p.D / 2 + 1)], face: (p) => [p.D / 2, p.D / 2, true],
  props: [DIA(12), { key: 'ref', label: 'Compares with', type: 'select', options: ['blank', 'set'], names: { blank: 'Water in the cuvettes', set: 'A stored value' }, def: 'blank' }, { key: 'P0', label: 'Stored value', unit: 'mW', def: 1, min: 1e-12, max: 1e6, when: (p) => p.ref === 'set' }, ...moves([])],
  more(B) { B.W.wide = true; },
  look(g, p, u, el) { const h = u(Math.max(8, p.D / 2 + 1)); g.roundRect(0, -h, u(14), 2 * h, 0.2, g.fg, g.tint('Grey')); g.roundRect(-0.06, -u(p.D / 2), 0.2, u(p.D), 0.05, g.fg, g.print ? g.bg : '#5e5ce6'); },
  live: (el) => fmtQ(detIn(el).P, 'mW'),
  actions: [['Store what reaches it now', (el) => ({ ref: 'set', P0: +detIn(el).P.toPrecision(6) })]],
  measures: [{ key: 'P', label: 'Light on it', unit: 'mW', get: (el) => detIn(el).P }, { key: 'T', label: 'Let through', unit: '%', get: (el) => share(el) * 100 }, { key: 'A', label: 'Absorbance', unit: '', get: absorbance }],
});
const polAngle = (S) => { const a = (0.5 * Math.atan2(S[2], S[1])) / RAD; return a <= -89.9995 ? 90 : a; }, polRound = (S) => (0.5 * Math.asin(clamp(S[3] / (Math.hypot(S[1], S[2], S[3]) || 1), -1, 1))) / RAD;
instrument({
  type: 'polarimeter', name: 'Polarimeter', prefix: 'O', desc: 'Which way light vibrates: its direction, how round, and how much of it is polarized', size: () => [0, 16, 9], face: (p) => [p.D / 2, p.D / 2, true],
  props: [DIA(12), { key: 'zero', label: 'Counted from', unit: '°', def: 0, min: -360, max: 360 }, ...moves([])],
  look(g, p, u, el) {
    g.roundRect(0, -u(9), u(16), u(18), 0.2, g.fg, g.tint('Grey')); g.circle(0.85, 0, 0.62, g.fg, g.bg);
    const S = el?.world ? detIn(el).S : [1, 0.6, 0.8, 0]; if (S[0] > 1e-12) polGlyph(g, 0.85, 0, 0.5, S, g.print ? g.fg : '#ff3b30');
  },
  live: (el) => { return lies(el) ? fmtQ(Math.round(turned(el) * 100) / 100, '°', 4) : ''; },
  measures: [{ key: 'a', label: 'Direction', unit: '°', get: (el) => (lies(el) ? turned(el) : NaN) }, { key: 'e', label: 'Roundness', unit: '°', get: (el) => (detIn(el).P > 1e-12 ? polRound(detIn(el).S) : NaN) }, { key: 'V', label: 'Polarized share', unit: '%', get: (el) => { const S = detIn(el).S; return S[0] ? (100 * Math.hypot(S[1], S[2], S[3])) / S[0] : NaN; } }, { key: 'P', label: 'Light on it', unit: 'mW', get: (el) => detIn(el).P }],
});
/** Does it vibrate in some direction (and isn't round, or not polarized at all)? */
const lies = (el) => { const q = detIn(el); return q.P > 1e-12 && Math.hypot(q.S[1], q.S[2]) > 0.02 * q.S[0]; };
const turned = (el) => { let a = polAngle(detIn(el).S) - el.c.props.zero; if (el.c.props.zero) { while (a > 90) a -= 180; while (a <= -90) a += 180; } return a; };
/** The path the tip of the field takes, as seen by whom the light comes to. */
function polGlyph(g, x, y, r, S, col) {
  const q = Math.hypot(S[1], S[2], S[3]) / S[0], a = -polAngle(S) * RAD, e = polRound(S) * RAD, ctx = g.ctx;
  if (q < 0.12) { for (let i = 0; i < 4; i++) { const t = (i * Math.PI) / 4; g.line(x - Math.cos(t) * r, y - Math.sin(t) * r, x + Math.cos(t) * r, y + Math.sin(t) * r, col, 0.8); } return; }
  ctx.beginPath(); ctx.ellipse(x, y, r * Math.cos(e), Math.max(0.001, r * Math.abs(Math.sin(e))), a, 0, Math.PI * 2); ctx.strokeStyle = col; ctx.lineWidth = g.lw * 1.3; ctx.stroke();
  if (Math.abs(e) > 0.12) { const k = r * Math.cos(e), s = e > 0 ? 1 : -1, tx = x + Math.cos(a) * k, ty = y + Math.sin(a) * k, d = a + (s * Math.PI) / 2, w = r * 0.42; ctx.beginPath(); ctx.moveTo(tx + Math.cos(d + 2.6) * w, ty + Math.sin(d + 2.6) * w); ctx.lineTo(tx, ty); ctx.lineTo(tx + Math.cos(d - 2.6) * w, ty + Math.sin(d - 2.6) * w); ctx.stroke(); }
}

const specIn = (el) => onceFor(el, 'in', () => arrive(el.world.ready(), el, el.c.props.D / 2));
/** What a spectrometer plots: [[nm, value]…]. */
function spectrum(el) {
  return onceFor(el, 'curve', () => {
    const p = el.c.props, q = specIn(el).lines, lo = Math.min(p.from, p.to), hi = Math.max(p.from, p.to, lo + 1);
    if (p.what === 'A') {
      const W = el.world.blank(), r = new Map(arrive(W, W.twins.get(el.id), p.D / 2).lines.map((l) => [l.lam, l.P])), top = Math.max(...r.values(), 0);
      return q.filter((l) => l.lam >= lo && l.lam <= hi && r.get(l.lam) > top * 1e-5).map((l) => [l.lam, Math.min(6, -Math.log10(Math.max(1e-9, l.P / r.get(l.lam))))]);
    }
    const n = 420, out = [], F = q.filter((l) => l.P > 0).map((l) => { const w = Math.hypot(p.res, 1.7 * l.bin); return [l.lam, l.P / w, (4 * Math.LN2) / (w * w), w * 2.5]; });
    for (let i = 0; i <= n; i++) { const x = lo + ((hi - lo) * i) / n; let s = 0; for (const [m, a, k, r] of F) if (Math.abs(x - m) < r) s += a * Math.exp(-k * (x - m) ** 2); out.push([x, s * 0.9394]); }
    return out;
  });
}
const peakOf = (el) => { const S = spectrum(el); let b = null; for (const q of S) if (!b || q[1] > b[1]) b = q; return b && b[1] > 1e-12 ? b[0] : NaN; };
instrument({
  type: 'spectrometer', name: 'Spectrometer', prefix: 'S', desc: 'Which wavelengths reach it, and how much of each', size: () => [0, 22, 11], face: (p) => [p.D / 2, p.D / 2, true],
  props: [DIA(12), { key: 'what', label: 'Shows', type: 'select', options: ['I', 'A'], names: { I: 'Light by wavelength', A: 'Absorbance, against water' }, def: 'I' }, { key: 'from', label: 'From', unit: 'nm', def: 380, min: 200, max: 2000 }, { key: 'to', label: 'To', unit: 'nm', def: 760, min: 200, max: 2000 }, { key: 'res', label: 'Resolution', unit: 'nm', def: 2, min: 0.05, max: 50 }, ...CARD(16), ...moves([])],
  more(B) { B.W.wide = true; },
  look(g, p, u) { g.roundRect(0, -u(11), u(22), u(22), 0.2, g.fg, g.tint('Grey')); g.roundRect(-0.06, -u(p.D / 2), 0.2, u(p.D), 0.05, g.fg, g.print ? g.bg : '#5e5ce6'); const C = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#0a84ff', '#5e5ce6']; C.forEach((c, i) => { g.ctx.fillStyle = g.print ? g.muted : c; g.ctx.fillRect(0.45 + i * 0.24, -0.6, 0.25, 1.2); }); },
  cardSize: (p) => [p.cs, p.cs * 0.56],
  card(g, c, el, [x, y, w, h]) {
    const p = el.c.props, S = spectrum(el), ctx = g.ctx, L = x + (p.what === 'A' ? 1.5 : 0.6), R = x + w - 0.6, T = y + 0.7, B = y + h - 1.3, lo = Math.min(p.from, p.to), hi = Math.max(p.from, p.to, lo + 1), X = (l) => L + ((l - lo) / (hi - lo)) * (R - L);
    cardFrame(g, x, y, w, h, false);
    let top = 0; for (const q of S) top = Math.max(top, q[1]); if (p.what === 'A') top = Math.max(0.1, niceCeil(top * 1.05)); const Y = (v) => B - (top ? clamp(v / top, 0, 1) : 0) * (B - T);
    if (S.length > 1 && !g.print) { ctx.save(); ctx.globalAlpha = 0.75; const few = Math.max(1, Math.floor(S.length / 140)); for (let i = 0; i + few < S.length; i += few) { const [l0, a] = S[i], [l1, b] = S[i + few]; ctx.beginPath(); ctx.moveTo(X(l0), B); ctx.lineTo(X(l0), Y(a)); for (let k = i + 1; k <= i + few; k++) ctx.lineTo(X(S[k][0]), Y(S[k][1])); ctx.lineTo(X(l1), B); ctx.closePath(); ctx.fillStyle = css(Light.colorOf((l0 + l1) / 2)); ctx.fill(); } ctx.restore(); }
    if (S.length > 1) g.poly(S.map(([l, v]) => [X(l), Y(v)]), g.fg);
    g.line(L, B, R, B, g.muted); const st = [10, 20, 50, 100, 200, 500].find((q) => (hi - lo) / q <= 7) || 500;
    for (let l = Math.ceil(lo / st) * st; l <= hi; l += st) { g.line(X(l), B, X(l), B + 0.2, g.muted); g.text(String(l), X(l), B + 0.65, { size: 0.55, color: g.muted }); }
    if (p.what === 'A') for (const v of [0, 0.5, 1]) g.text(String(+(v * top).toPrecision(2)), L - 0.15, Y(v * top), { size: 0.5, color: g.muted, align: 'right' });
    g.text('nm', R, T, { size: 0.5, color: g.muted, align: 'right' });
  },
  measures: [{ key: 'l', label: 'Highest at', unit: 'nm', get: peakOf }, { key: 'P', label: 'Light on it', unit: 'mW', get: (el) => specIn(el).P }],
});

/* The measurements (js/bench.js) as a sheet on the board: the curve, and what comes of it. Its button opens the table. */
const SHEET_PILL = (b) => [b[0] + b[2] - 4.7, b[1] + 0.35, 4.3, 1.1];
opt({
  type: 'sheet', name: 'Measurement sheet', cat: 'Instruments', desc: 'Your measurements on the board: the curve, and a button for the table', turns: false, sheet: true, opens: 'openBench',
  size: (p) => [(-p.cs * MM) / 2, (p.cs * MM) / 2, (p.cs * 0.66 * MM) / 2], props: [{ key: 'cs', label: 'Its size', type: 'range', def: 16, min: 8, max: 40, step: 0.5 }],
  build() {},
  draw(g, c, P, el) { if (el?.world) return; const [x, y, w, h] = cardBox(c); cardFrame(g, x, y, w, h, false); g.poly([[0.1, 0.8], [0.3, 0.55], [0.5, 0.6], [0.7, 0.3], [0.9, 0.2]].map(([u, v]) => [x + u * w, y + v * h]), g.print ? g.fg : '#0a84ff'); g.line(x + w * 0.08, y + h * 0.88, x + w * 0.92, y + h * 0.88, g.fg); },
  cardSize: (p) => [p.cs, p.cs * 0.66],
  handle: (c, x, y, r) => inBox(SHEET_PILL(cardBox(c)), x, y, r),
  card(g, c, el, b) {
    const [x, y, w, h] = b, T = el.world.scene.settings.table, t = (s) => (WB.l10n ? WB.l10n.t(s) : s), ctx = g.ctx, ink = g.ink || g.fg, res = T?.res, H = h - 1.9 - (res ? 1.2 : 0.3), k = 34;
    cardFrame(g, x, y, w, h, false);
    g.text(t('Measurements'), x + 0.7, y + 0.95, { size: 0.8, align: 'left', color: ink });
    const q = SHEET_PILL(b); ctx.beginPath(); ctx.roundRect(...q, 0.55); ctx.fillStyle = '#0a84ff'; ctx.fill(); g.text(t('Open'), q[0] + q[2] / 2, q[1] + q[3] / 2 + 0.03, { size: 0.62, color: '#fff' });
    if (window.app?.bench) ctx.drawImage(app.bench.picture(T, el.world.scene.components, Math.round((w - 0.6) * k), Math.round(H * k), ink, g.muted), x + 0.3, y + 1.7, w - 0.6, H);
    if (res) g.text(res, x + w / 2, y + h - 0.62, { size: Math.min(0.66, (w - 1) / textW(res, 1)), color: ink });
  },
});

/* ================= the light on the board ================= */

/** Draws the light of a solved bench. o: { rays (across a lamp's beam), pol (show which way it vibrates), px (a pixel, in grid steps) } */
function drawLight(g, W, o) {
  if (!W.segs) return;
  const ctx = g.ctx, B = hexToRgb(g.bg.startsWith('#') ? g.bg : '#ffffff'), dark = 0.299 * B[0] + 0.587 * B[1] + 0.114 * B[2] < 128, X = (P) => P[0] / MM, Y = (P) => -P[1] / MM;
  // how a colour of light looks on this board: white light can't be white on a white board
  const show = (c) => { if (g.print) return hexToRgb(g.fg.startsWith('#') ? g.fg : '#000000'); const hi = Math.max(...c), s = hi ? (hi - Math.min(...c)) / hi : 0, k = (1 - s) ** 2, w = dark ? [255, 240, 190] : [226, 176, 48], d = dark ? 1 : 0.9; return c.map((v, i) => Math.round((v * (1 - k) + w[i] * k) * d)); };
  const line = (P, Q, c, a, w = 1.3) => { if (a < 0.012) return; ctx.beginPath(); ctx.moveTo(X(P), Y(P)); ctx.lineTo(X(Q), Y(Q)); ctx.strokeStyle = css(show(c)); ctx.globalAlpha = Math.min(0.95, a); ctx.lineWidth = w * o.px; ctx.stroke(); };
  ctx.save(); ctx.lineCap = 'butt';
  const seen1 = (l) => l >= 380 && l <= 760;
  // lasers (and what comes from a fibre): as wide as they are
  for (const q of W.gauss) {
    const { b, c } = q, L = Math.hypot(c.Q[0] - c.P[0], c.Q[1] - c.P[1]), rel = c.p / (b.net3 ? Light.pow(b.J) || 1 : 1), a = clamp(0.85 * Math.pow(rel * (b.net3 ? 0.8 : 1), 0.4), 0, 0.85);
    if (a < 0.03) continue;
    const lam = b.lam * 1e-6, wid = (l) => Math.hypot((q.A + q.C * l) * b.wx, ((q.B + q.D * l) * lam) / (Math.PI * b.wx)), d = [(c.Q[0] - c.P[0]) / L, (c.Q[1] - c.P[1]) / L], n = 26, up = [], down = [], col = css(show(Light.colorOf(b.lam)));
    // (closer where it is narrow)
    for (let i = 0; i <= n; i++) { const l = (L * i) / n, w = Math.max(wid(l), 0.55 * o.px * MM); up.push([c.P[0] + d[0] * l - d[1] * w, c.P[1] + d[1] * l + d[0] * w]); down.push([c.P[0] + d[0] * l + d[1] * w, c.P[1] + d[1] * l - d[0] * w]); }
    ctx.beginPath(); [...up, ...down.reverse()].forEach((p, i) => (i ? ctx.lineTo(X(p), Y(p)) : ctx.moveTo(X(p), Y(p)))); ctx.closePath(); ctx.fillStyle = col; ctx.globalAlpha = a * (Math.max(wid(0), wid(L)) > 3 * o.px * MM ? 0.42 : 0.95); ctx.fill();
    if (wid(L / 2) > 3 * o.px * MM) line(c.P, c.Q, Light.colorOf(b.lam), a * 0.8, 1);
  }
  // lamps: rays; the wavelengths together as long as they go the same way
  const sets = new Map(), every = Math.max(1, Math.round((W.q.lamp - 1) / Math.max(2, o.rays - 1)));
  for (const s of W.segs) {
    if (s.b.thin || s.b.net3 || (!seen1(s.b.lam) && !s.b.tint)) continue;
    if (!s.fan && !s.b.tint && s.i % every) continue;
    if (s.b.tint && (s.i < 1 || s.i > 5)) continue;
    const k = `${s.b.root}|${s.key}|${s.step}|${s.i}|${s.fan ? 'f' : ''}`; let l = sets.get(k); if (!l) sets.set(k, l = []); l.push(s);
  }
  for (const list of sets.values()) {
    const s = list[0];
    if (s.b.tint) { line(s.P, s.Q, s.b.tint, 0.75 * Math.pow(s.p, 0.4), 1.2); continue; }
    if (s.fan) { for (const q of list) line(q.P, q.Q, Light.colorOf(q.b.lam), 0.8 * Math.pow((q.I / Math.max(1e-12, q.b.P)) * q.p, 0.45) * (list.length > 1 ? 0.35 : 1), 1); continue; }
    const near = list.every((q) => Math.abs(q.P[0] - s.P[0]) + Math.abs(q.P[1] - s.P[1]) + Math.abs(q.Q[0] - s.Q[0]) + Math.abs(q.Q[1] - s.Q[1]) < 0.6);
    if (near) {
      const x = [0, 0, 0]; let P = 0, all = 0;
      for (const q of list) { const e = q.b.P; all += e; P += e * q.p; Light.cmf(q.b.lam).forEach((v, i) => { x[i] += v * e * q.p; }); }
      if (P > 0) line(s.P, s.Q, Light.rgbOf(...x, 1, W.white), 0.85 * Math.pow(P / (s.b.whole || all), 0.45));
    } else for (const q of list) line(q.P, q.Q, Light.colorOf(q.b.lam), 0.8 * Math.pow(q.p, 0.45) * clamp(12 / list.length, 0.35, 1), 1.1);
  }
  ctx.globalAlpha = 1;
  if (o.pol) {
    const at = [], roots = new Map();
    for (const q of W.chiefs) {
      if (roots.has(q.b.root) ? roots.get(q.b.root) !== q.b.lam : false) continue;
      roots.set(q.b.root, q.b.lam);
      const L = Math.hypot(q.Q[0] - q.P[0], q.Q[1] - q.P[1]); if (L < 9 || q.p < 0.004 || q.b.tint) continue;
      const m = Math.min(0.5, 25 / L), x = X(q.P) + (X(q.Q) - X(q.P)) * m, y = Y(q.P) + (Y(q.Q) - Y(q.P)) * m;
      if (at.some(([a, b]) => Math.hypot(a - x, b - y) < 1.1)) continue;
      at.push([x, y]); g.circle(x, y, 0.5, g.muted, g.bg); polGlyph(g, x, y, 0.38, Light.stokes(q.J), g.print ? g.fg : css(show(Light.colorOf(q.b.lam))));
    }
  }
  ctx.restore();
}
