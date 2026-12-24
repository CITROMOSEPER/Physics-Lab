'use strict';
// The parts of an optics scene: what each is, what light meets in it (js/optics.js), and its drawing.
//
// An optics scene is a bench seen from above; one grid step is 10 mm (MM). A part's angle turns it on the bench: at 0° light going to
// the right goes straight through it. In a part's own frame, a runs along that light and s to its left (up on the board), in mm.
//
//   size(p)          [a1, a2, h]: from where to where it reaches along a, and half its width along s
//   build(B, c, el)  puts its faces on the bench (B: OptFrame). el.thin does what happens at a face, el.keep keeps what arrives,
//                    el.emit sends on a new beam, el.map says what happens at one spot of something that isn't the same all over
//   look(g, p, u)    draws it in its own frame, x along a, y down (−s); u: mm → grid steps
//   card(...)        what it shows on the board: a picture, a curve (js/optview.js)
//   measures         as the mechanics' parts have them

const MM = 10;                                  // mm in a grid step, in an optics scene
const OPT_CATEGORIES = ['Light sources', 'Lenses and mirrors', 'Polarization', 'Spectra and waves', 'Solutions', 'Instruments', 'Surroundings'];
const isOptics = (type) => !!TYPES[type]?.optics;
/** Which kind of scene a part belongs to: 'optics', 'mechanics', or '' (either: a text). */
const kindOf = (type) => (TYPES[type]?.optics ? 'optics' : TYPES[type]?.annotation ? '' : 'mechanics');

/** A part's frame on the bench. */
class OptFrame {
  constructor(W, el, c) {
    this.W = W; this.el = el; const f = (-(c.rot || 0) * Math.PI) / 180;
    this.n = [Math.cos(f), Math.sin(f)]; this.t = [-Math.sin(f), Math.cos(f)]; this.x = c.x * MM; this.y = -c.y * MM;
  }
  at(a, s) { return [this.x + a * this.n[0] + s * this.t[0], this.y + a * this.n[1] + s * this.t[1]]; }
  way(a, s) { return [a * this.n[0] + s * this.t[0], a * this.n[1] + s * this.t[1]]; }
  /** A flat (or curved, c) face at a, facing along the light (or, back, against it). */
  face(a, half, o = {}) { const k = o.back ? -1 : 1; return this.W.face({ el: this.el, p: this.at(a, o.s || 0), n: o.way ? this.way(...o.way) : [k * this.n[0], k * this.n[1]], half, hz: half, ...o }); }
  /** A solid with these corners (anticlockwise, [a, s]). */
  solid(P, hz, med, o = {}) {
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length], da = q[0] - p[0], ds = q[1] - p[1], L = Math.hypot(da, ds);
      if (L < 1e-9 || o.skip?.includes(i)) return;
      this.W.face({ el: this.el, p: this.at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), n: this.way(ds / L, -da / L), half: L / 2, hz, act: 'glass', mi: med, mo: o.next?.[i] || null, refl: o.refl, coat: o.coat });
    });
  }
}
const glass = (name) => ({ n: (lam) => Light.index(name, lam) });
const RAD = Math.PI / 180;
/** Seen from the side the light goes to, an angle on a part; for light coming the other way, its mirror image. */
const seen = (deg, ray, f) => (ray.D[0] * f.n[0] + ray.D[1] * f.n[1] < 0 ? Math.PI - deg * RAD : deg * RAD);

/* ---------- values many parts have ---------- */
const MMP = (key, label, d, o = {}) => ({ key, label, unit: 'mm', def: d, min: 0.01, max: 2000, ...o });
const DIA = (d) => MMP('D', 'Diameter', d, { min: 0.5, max: 500 });
const AXIS = (label = 'Axis', d = 0) => ({ key: 'a', label, unit: '°', def: d, min: -360, max: 360, tip: 'From level, anticlockwise, seen against the light' });
const POWER = (d) => ({ key: 'P', label: 'Power', unit: 'mW', def: d, min: 1e-6, max: 1e6 });
const PCT = (key, label, d, tip) => ({ key, label, unit: '%', def: d, min: 0, max: 100, tip });
/** What can change by itself while the scene runs. list: [[key, name, unit]] */
const moves = (list, by = 45) => {
  const all = [['none', 'Nothing', ''], ...list, ['rot', 'Angle on the bench', '°'], ['x', 'Position →', 'mm'], ['y', 'Position ↑', 'mm']], on = (p) => p.mv && p.mv !== 'none';
  return [
    { key: 'mv', label: 'Changes', type: 'select', options: all.map((q) => q[0]), names: Object.fromEntries(all.map((q) => [q[0], q[1]])), def: 'none', more: true },
    { key: 'mva', label: 'By', def: by, unit: (p) => all.find((q) => q[0] === p.mv)?.[2] || '', min: -1e6, max: 1e6, more: true, when: on },
    { key: 'mvp', label: 'In', unit: 's', def: 4, min: 0.01, max: 1e5, more: true, when: on },
    { key: 'mvs', label: 'How', type: 'select', options: ['sine', 'steady'], names: { sine: 'To and fro', steady: 'On and on' }, def: 'sine', more: true, when: on },
  ];
};
/** The part as it is t seconds after the start. */
function optAt(c, t) {
  const p = c.props;
  if (!t || !p.mv || p.mv === 'none') return c;
  const d = p.mvs === 'steady' ? (p.mva * t) / p.mvp : p.mva * Math.sin((2 * Math.PI * t) / p.mvp);
  if (p.mv === 'rot') return { ...c, rot: (c.rot || 0) - d };
  if (p.mv === 'x') return { ...c, x: c.x + d / MM };
  if (p.mv === 'y') return { ...c, y: c.y - d / MM };
  const q = TYPES[c.type].props.find((k) => k.key === p.mv);
  return { ...c, props: { ...p, [p.mv]: clamp(p[p.mv] + d, q?.min ?? -1e9, q?.max ?? 1e9) } };
}
const movesNow = (c) => !!c.props?.mv && c.props.mv !== 'none' && !!c.props.mva;

/* ---------- drawing ---------- */
const optCorners = (c) => { const [a, b, h] = TYPES[c.type].size(c.props).map((v) => v / MM); return [[a, -h], [b, -h], [b, h], [a, h]].map(([x, y]) => spot(c, x, y)); };
/** An optics part: one spot, turned about it. */
const opt = (d) => def({
  optics: true, turns: true, ...d,
  box: d.box || ((c) => boxAround(optCorners(c))),
  hit: d.hit || ((c, P, x, y, r) => { const [a, b] = unspot(c, x, y), [a1, a2, h] = d.size(c.props).map((v) => v / MM); return a >= a1 - r - 0.05 && a <= a2 + r + 0.05 && Math.abs(b) <= h + r; }),
  draw: d.draw || ((g, c, P, el) => { const ctx = g.ctx; ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(((c.rot || 0) * Math.PI) / 180); d.look(g, el?.c?.props || c.props, (v) => v / MM, el); ctx.restore(); }),
});
const GLASSY = '#64d2ff';
const glassFill = (g) => (g.print ? g.bg : mix(g.bg, GLASSY, 0.22));
const plateOn = (g, w, h, fill) => g.roundRect(-w / 2, -h, w, 2 * h, Math.min(0.08, w / 2), g.fg, fill);
/** A holder's ends: a thin element is drawn as a line between two feet. */
const mount = (g, h) => { for (const s of [-1, 1]) g.roundRect(-0.16, s * h - (s < 0 ? 0.18 : 0), 0.32, 0.18, 0.05, g.fg, g.fg); };
/** A little dial with a line at an angle: which way a polarizer, a plate or a crystal is turned. */
const dial = (g, x, y, r, deg, col, double) => { g.circle(x, y, r, g.fg, g.bg); const a = -deg * RAD, c = Math.cos(a) * r * 0.78, s = Math.sin(a) * r * 0.78; g.line(x - c, y - s, x + c, y + s, col, double ? 2 : 1.4); };

/* ================= light sources ================= */

const SOURCE_LOOK = (g, u, col, w = 60, h = 9) => { g.roundRect(-u(w), -u(h), u(w), u(2 * h), 0.25, g.fg, g.tint('Grey')); g.roundRect(-u(w) + 0.35, -0.28, u(w) - 0.9, 0.56, 0.2, g.fg, col); };
const css = (c) => `rgb(${c.join(',')})`;
const gaussian = (P, tau) => (u, v) => ((P * 2 * tau * tau) / Math.PI) * Math.exp(-2 * tau * tau * (u * u + v * v));
const disc = (P) => (u, v) => (u * u + v * v <= 1 ? P / Math.PI : 0);
const polJ = (p) => (p.pol === 'none' ? Light.scale(Light.EYE, Math.SQRT1_2) : [Math.cos(p.a * RAD), 0, 0, 0, Math.sin(p.a * RAD), 0, 0, 0]);
const POL = [{ key: 'pol', label: 'Polarized', type: 'select', options: ['line', 'none'], names: { line: 'In one direction', none: 'Not at all' }, def: 'line' }, { ...AXIS('Direction', 90), when: (p) => p.pol !== 'none' }];

opt({
  type: 'laser', name: 'Laser', cat: 'Light sources', prefix: 'L', desc: 'A thin beam of one color', size: () => [-60, 0, 9],
  props: [{ key: 'lam', label: 'Wavelength', unit: 'nm', def: 632.8, min: 200, max: 2000 }, POWER(5), MMP('w', 'Beam diameter', 1, { min: 0.005, max: 60 }), ...POL,
    { key: 'coh', label: 'Coherence length', unit: 'm', def: 1, min: 1e-6, max: 1e6, tip: 'How much longer one way may be than another for the light still to interfere' }, ...moves([['lam', 'Wavelength', 'nm'], ['a', 'Direction', '°'], ['P', 'Power', 'mW']])],
  build(B, c, el) {
    const p = c.props, P0 = [...B.at(0, 0), 0], D0 = [...B.n, 0], w = p.w / 2, tau = 1.9, h = [-D0[1], D0[0], 0];
    el.color = Light.colorOf(p.lam);
    B.face(-0.01, 9, { act: 'stop' });                    // (what comes back ends at the laser)
    B.W.sources.push({ power: p.P, beams: () => [{ root: el.id, lam: p.lam, line: (p.lam * p.lam) / (p.coh * 1e9), J: polJ(p), P0, D0, wx: w, wz: w, tau, dens: gaussian(p.P, tau), at: (u, v) => ({ P: [P0[0] + h[0] * u * tau * w, P0[1] + h[1] * u * tau * w, v * tau * w], D: D0 }), P: p.P, thin: true }].map((b) => ({ ...b, J: Light.scale(b.J, 1) })) });
  },
  look(g, p, u) { SOURCE_LOOK(g, u, css(Light.colorOf(p.lam))); g.text(fmtQ(p.lam, 'nm', 4), -u(30), 0, { size: 0.42, color: '#fff' }); },
});

/* Lamps: parallel light, or a cone from one spot. */
const SHAPE = (D = 10, cone = 20) => [
  { key: 'shape', label: 'Light goes', type: 'select', options: ['par', 'cone'], names: { par: 'Parallel', cone: 'Out from a spot' }, def: 'par' },
  MMP('D', 'Beam diameter', D, { min: 0.05, max: 300, when: (p) => p.shape === 'par' }), { key: 'cone', label: 'Opening angle', unit: '°', def: cone, min: 0.05, max: 120, when: (p) => p.shape === 'cone' }];
/** Beams of a lamp: list of { lam, p (its share of the power), bin, line }. */
const lampBeams = (B, c, el, list, J) => {
  const p = c.props, P0 = [...B.at(0, 0), 0], D0 = [...B.n, 0], h = [-D0[1], D0[0], 0], R = p.D / 2, k = Math.tan((p.cone / 2) * RAD), par = p.shape === 'par';
  const at = par ? (u, v) => (u * u + v * v > 1.6 ? null : { P: [P0[0] + h[0] * u * R, P0[1] + h[1] * u * R, v * R], D: D0 }) : (u, v) => (u * u + v * v > 1.6 ? null : { P: P0, D: Light.unit([D0[0] + h[0] * u * k, D0[1] + h[1] * u * k, v * k]) });
  B.face(-0.01, 10, { act: 'stop' });
  B.W.sources.push({ power: p.P, beams: (W) => list(W).map((q) => ({ root: el.id, lam: q.lam, bin: q.bin, line: q.line, J: J || Light.scale(Light.EYE, Math.SQRT1_2), P0, D0, at, dens: disc(p.P * q.p), P: p.P * q.p, net: W.q.lamp })) });
};
/** A smooth spectrum in steps: finer round what lets only a narrow band through. */
function smoothSpectrum(S, lo, hi, step) {
  let all = 0; for (let l = lo; l <= hi; l += 1) all += S(l);
  return (W) => {
    const L = new Set(), st = step * (W.q.rough || 1);
    for (let l = lo; l <= Math.min(hi, W.wide ? 1000 : 780) + 1e-9; l += st) L.add(Math.round(l * 100) / 100);
    for (const [m, w] of W.bands) for (let k = -4; k <= 4; k++) { const l = m + (k * w) / 3; if (l >= lo && l <= hi) L.add(Math.round(l * 1000) / 1000); }
    const q = [...L].sort((a, b) => a - b);
    return q.map((lam, i) => { const a = i ? (lam + q[i - 1]) / 2 : lam - st / 2, b = i < q.length - 1 ? Math.min((lam + q[i + 1]) / 2, lam + st) : lam + st / 2, bin = b - Math.max(a, lam - st); return { lam, bin, p: (S(lam) * bin) / all }; }).filter((e) => e.p > 1e-7);
  };
}
opt({
  type: 'lamp', name: 'White lamp', cat: 'Light sources', prefix: 'W', desc: 'A halogen lamp: every color at once', size: () => [-40, 0, 11],
  props: [{ key: 'T', label: 'Temperature', unit: 'K', def: 3200, min: 1000, max: 20000 }, POWER(50), ...SHAPE(), ...moves([['P', 'Power', 'mW'], ['T', 'Temperature', 'K']])],
  build(B, c, el) { el.color = [255, 246, 220]; const T = c.props.T; B.W.white ||= Light.whiteOf(T); lampBeams(B, c, el, smoothSpectrum((l) => Light.planck(l, T) / Light.planck(560, T), 360, 1000, 10)); },
  look(g, p, u) { SOURCE_LOOK(g, u, g.print ? g.bg : '#ffe9a8', 40, 11); },
});
const LEDS = { red: ['Red', 625, 18], amber: ['Yellow', 590, 16], green: ['Green', 525, 34], blue: ['Blue', 465, 24], violet: ['Violet', 405, 14], own: ['Another', 0, 0] };
const ledOf = (p) => (p.color === 'own' ? [p.lam, p.fw] : LEDS[p.color].slice(1));
opt({
  type: 'led', name: 'LED', cat: 'Light sources', prefix: 'D', desc: 'One color, but not as pure as a laser’s', size: () => [-30, 0, 9],
  props: [{ key: 'color', label: 'Color', type: 'select', options: Object.keys(LEDS), names: Object.fromEntries(Object.entries(LEDS).map(([k, v]) => [k, v[0]])), def: 'red' },
    { key: 'lam', label: 'Wavelength', unit: 'nm', def: 560, min: 250, max: 1100, when: (p) => p.color === 'own' }, { key: 'fw', label: 'Width of its spectrum', unit: 'nm', def: 20, min: 0.1, max: 300, when: (p) => p.color === 'own' }, POWER(10), ...SHAPE(6), ...moves([['P', 'Power', 'mW']])],
  build(B, c, el) { const [l, w] = ledOf(c.props); el.color = Light.colorOf(l); lampBeams(B, c, el, smoothSpectrum((x) => Math.exp(-4 * Math.LN2 * ((x - l) / w) ** 2), Math.max(200, l - 2 * w), l + 2 * w, w / 3)); },
  look(g, p, u) { SOURCE_LOOK(g, u, css(Light.colorOf(ledOf(p)[0])), 30, 9); },
});
/* Spectral lines: [nm, how strong]. */
const GASES = {
  Na: ['Sodium', [[588.995, 1], [589.592, 0.5]]], Hg: ['Mercury', [[404.66, 0.35], [435.83, 0.8], [546.07, 1], [576.96, 0.24], [579.07, 0.26]]], H: ['Hydrogen', [[410.17, 0.08], [434.05, 0.15], [486.13, 0.35], [656.28, 1]]],
  He: ['Helium', [[447.15, 0.25], [471.31, 0.05], [492.19, 0.08], [501.57, 0.2], [587.56, 1], [667.82, 0.3], [706.52, 0.2]]],
  Ne: ['Neon', [[585.25, 0.6], [594.48, 0.3], [607.43, 0.3], [614.31, 0.5], [621.73, 0.3], [626.65, 0.4], [633.44, 0.4], [638.3, 0.5], [640.22, 1], [650.65, 0.5], [659.9, 0.3], [692.95, 0.2], [703.24, 0.5]]], Cd: ['Cadmium', [[467.82, 0.4], [479.99, 0.6], [508.58, 1], [643.85, 0.8]]],
};
const gasColor = (k) => { const s = [0, 0, 0]; for (const [l, p] of GASES[k][1]) Light.cmf(l).forEach((v, i) => { s[i] += v * p; }); return Light.rgbOf(...s, 1); };
opt({
  type: 'gas', name: 'Spectral lamp', cat: 'Light sources', prefix: 'G', desc: 'A glowing gas: only a few sharp lines', size: () => [-40, 0, 11],
  props: [{ key: 'gas', label: 'Gas', type: 'select', options: Object.keys(GASES), names: Object.fromEntries(Object.entries(GASES).map(([k, v]) => [k, v[0]])), def: 'Hg' }, POWER(20), ...SHAPE(), ...moves([['P', 'Power', 'mW']])],
  build(B, c, el) { const L = GASES[c.props.gas][1], all = L.reduce((s, q) => s + q[1], 0); el.color = gasColor(c.props.gas); lampBeams(B, c, el, () => L.map(([lam, p]) => ({ lam, p: p / all, line: 0.01 }))); },
  look(g, p, u) { SOURCE_LOOK(g, u, css(gasColor(p.gas)), 40, 11); g.text(p.gas, -u(21), 0, { size: 0.6, color: '#111' }); },
});
/* An object: a glowing picture, upright on the bench. (h, v) from −1 to 1 → how bright. */
const PICTURES = {
  arrow: ['Arrow', (h, v) => (Math.abs(v) <= 1 && (Math.abs(h) < 0.09 || (v > 0.35 && Math.abs(h) < (1 - v) * 0.75)) ? 1 : 0)],
  F: ['Letter F', (h, v) => ((h > -0.6 && h < -0.25 && Math.abs(v) < 0.9) || (h > -0.6 && h < 0.6 && v > 0.58 && v < 0.9) || (h > -0.6 && h < 0.35 && v > -0.12 && v < 0.2) ? 1 : 0)],
  grid: ['Grid', (h, v) => (Math.abs(h) <= 1 && Math.abs(v) <= 1 && (Math.abs(((h + 1) * 4 + 0.08) % 1) < 0.16 || Math.abs(((v + 1) * 4 + 0.08) % 1) < 0.16) ? 1 : 0)],
  bars: ['Line pairs', (h, v) => { if (Math.abs(h) > 1 || Math.abs(v) > 1) return 0; const n = v > 0.34 ? 3 : v > -0.34 ? 6 : 12, e = v > 0.34 ? 0.67 : v > -0.34 ? 0 : -0.67; return Math.abs(v - e) < 0.27 && ((h + 1) * n) % 1 < 0.5 ? 1 : 0; }],
};
opt({
  type: 'object', name: 'Object', cat: 'Light sources', prefix: 'O', desc: 'A glowing picture: see where lenses make an image of it', size: (p) => [-4, 2, p.h / 2 + 1],
  props: [{ key: 'pic', label: 'Picture', type: 'select', options: Object.keys(PICTURES), names: Object.fromEntries(Object.entries(PICTURES).map(([k, v]) => [k, v[0]])), def: 'F' }, MMP('h', 'Height', 10, { min: 0.001, max: 200 }),
    { key: 'light', label: 'Its light', type: 'select', options: ['white', 'red', 'green', 'blue'], names: { white: 'White', red: 'Red', green: 'Green', blue: 'Blue' }, def: 'white' }, { key: 'cone', label: 'Opening angle', unit: '°', def: 12, min: 0.1, max: 120 }, POWER(20), ...moves([['h', 'Height', 'mm']], 5)],
  build(B, c, el) {
    const p = c.props, D0 = [...B.n, 0], h = [-D0[1], D0[0], 0], k = Math.tan((p.cone / 2) * RAD), L = { white: [620, 550, 460], red: [630], green: [540], blue: [460] }[p.light];
    el.color = p.light === 'white' ? [235, 200, 120] : Light.colorOf(L[0]);
    const ray = (P) => (u, v) => (u * u + v * v > 1.3 ? null : { P, D: Light.unit([D0[0] + h[0] * u * k, D0[1] + h[1] * u * k, v * k]) }), mid = [...B.at(0, 0), 0], J = Light.scale(Light.EYE, Math.SQRT1_2);
    const show = (s, tint) => ({ root: el.id + s, lam: 550, bin: 10, J, P0: [...B.at(0, s), 0], D0, at: ray([...B.at(0, s), 0]), dens: disc(p.P / 2), P: p.P / 2, net: 7, show: true, tint });
    B.W.sources.push({ power: p.P, beams: (W) => [...L.map((lam) => ({ root: el.id, lam, bin: 10, J, P0: mid, D0, at: ray(mid), dens: disc(p.P / L.length), P: p.P / L.length, net: W.q.lamp, quiet: true, obj: { f: PICTURES[p.pic][1], h: p.h / 2 } })), show((p.h / 2) * 0.96, [255, 69, 58]), show((-p.h / 2) * 0.96, [10, 132, 255])] });
  },
  look(g, p, u) { const h = u(p.h / 2); g.roundRect(-u(4), -h - 0.1, u(4), 2 * h + 0.2, 0.1, g.fg, g.tint('Grey')); g.line(0.08, -h, 0.08, h, g.print ? g.fg : '#ff9f0a', 2.2); g.shape((x) => { x.moveTo(-0.12, -h + 0.28); x.lineTo(0.08, -h - 0.02); x.lineTo(0.28, -h + 0.28); }, g.print ? g.fg : '#ff9f0a'); },
});

/* ================= lenses and mirrors ================= */

const GLASS = (d = 'N-BK7') => ({ key: 'glass', label: 'Material', type: 'select', options: Light.GLASSES, names: Object.fromEntries(Light.GLASSES.map((k) => [k, k === 'water' ? 'Water' : k])), def: d });
const LENSES = { biconvex: 'Convex on both sides', planoconvex: 'Flat and convex', planoconcave: 'Flat and concave', biconcave: 'Concave on both sides', ball: 'Ball', ideal: 'Ideal thin lens' };
/** A lens's shape from its focal length: curvatures (1/R, as light from the left meets them) and thickness. */
function lensShape(p) {
  const n = Light.index(p.glass, 587.6), f = Math.max(0.5, Math.abs(p.f)), con = p.shape === 'biconvex' || p.shape === 'planoconvex', both = p.shape === 'biconvex' || p.shape === 'biconcave';
  let R = (both ? 2 : 1) * (n - 1) * f; const h = Math.min(p.D / 2, R * 0.97), sag = R - Math.sqrt(R * R - h * h), t = con ? (both ? 2 : 1) * sag + Math.max(0.8, p.D * 0.05) : Math.max(1.2, p.D * 0.07);
  const c = (con ? 1 : -1) / R;
  return { c1: both ? c : 0, c2: -c, t, h, sag };       // (flat side first: turn it round for the other way)
}
const lensOutline = (g, u, c1, c2, t, h, fill) => {
  const side = (c, x) => Array.from({ length: 17 }, (_, i) => { const s = h * (1 - i / 8), q = 1 - c * c * s * s; return [x + (c * s * s) / (1 + Math.sqrt(Math.max(0, q))), s]; });
  const A = side(c1, -t / 2), B = side(c2, t / 2).reverse();
  g.poly([...A, ...B].map(([a, s]) => [u(a), -u(s)]), g.fg, true, fill);
};
/** The two caps and the rim of a round lens. */
function lensFaces(B, a, t, h, c1, c2, med, o = {}) {
  // (n points out of the glass; c > 0: the centre lies where n points)
  B.face(a - t / 2, h, { back: true, c: -c1, round: true, act: 'glass', mi: med, mo: o.mo1 || null, coat: o.coat, refl: o.refl });
  if (!o.half) B.face(a + t / 2, h, { c: c2, round: true, act: 'glass', mi: med, mo: null, coat: o.coat, refl: o.refl });
}
opt({
  type: 'lens', name: 'Lens', cat: 'Lenses and mirrors', prefix: 'F', desc: 'Real glass, with a real lens’s errors; or an ideal one', size: (p) => { if (p.shape === 'ball') return [-p.D / 2, p.D / 2, p.D / 2]; const L = p.shape === 'ideal' ? { t: 4, sag: 0 } : lensShape(p), e = L.c1 < 0 || L.c2 > 0 ? L.sag : 0; return [-L.t / 2 - e - 0.6, L.t / 2 + e + 0.6, p.D / 2 + 1.4]; },
  props: [{ key: 'shape', label: 'Shape', type: 'select', options: Object.keys(LENSES), names: LENSES, def: 'biconvex' }, { key: 'f', label: 'Focal length', unit: 'mm', def: 100, min: -1e5, max: 1e5, when: (p) => p.shape !== 'ball' }, DIA(25), { ...GLASS(), when: (p) => p.shape !== 'ideal' },
    { key: 'ar', label: 'Coated against reflections', type: 'bool', def: true, when: (p) => p.shape !== 'ideal' }, ...moves([['f', 'Focal length', 'mm']], 5)],
  build(B, c, el) {
    const p = c.props;
    if (p.shape === 'ideal') {
      const f = Math.abs(p.f) < 0.5 ? 0.5 : p.f;
      el.thin = (T, ray, F, r, out) => {
        const D = ray.D, k = D[0] * F.n[0] + D[1] * F.n[1] < 0 ? -1 : 1, t = [-F.n[1], F.n[0]], q = 1 / Math.sqrt(r.s * r.s + r.z * r.z + f * f), sg = Math.sign(f), a = D[0] * t[0] + D[1] * t[1] - r.s * q * sg, b = D[2] - r.z * q * sg, m = 1 - a * a - b * b;
        if (m <= 0) return;
        const w = Math.sqrt(m) * k; ray.opl -= (1 / q - Math.abs(f)) * sg;
        out(T.child(ray, 8 * F.id + 6, { D: [w * F.n[0] + a * t[0], w * F.n[1] + a * t[1], b] }));
      };
      B.face(0, p.D / 2, { round: true, act: 'thin' });
      return;
    }
    if (p.shape === 'ball') { const R = p.D / 2; for (const back of [true, false]) B.face(back ? -R : R, R * (1 - 1e-9), { back, c: -1 / R, round: true, act: 'glass', mi: glass(p.glass), mo: null, coat: p.ar ? 0.997 : 0, refl: !p.ar }); return; }
    const L = lensShape(p);
    lensFaces(B, 0, L.t, L.h, L.c1, L.c2, glass(p.glass), { coat: p.ar ? 0.997 : 0, refl: !p.ar });
  },
  look(g, p, u) {
    if (p.shape === 'ideal') { const h = u(p.D / 2), k = p.f < 0 ? -0.3 : 0.3; g.line(0, -h, 0, h, g.fg, 1.4); for (const s of [-1, 1]) g.shape((x) => { x.moveTo(-0.24, s * h - s * k); x.lineTo(0, s * h); x.lineTo(0.24, s * h - s * k); }, g.fg); return; }
    if (p.shape === 'ball') { g.circle(0, 0, u(p.D / 2), g.fg, glassFill(g)); return; }
    const L = lensShape(p); lensOutline(g, u, L.c1, L.c2, L.t, L.h, glassFill(g));
  },
  label: (c) => c.props.shape === 'ball' ? '' : `f = ${fmtQ(c.props.shape === 'ideal' ? c.props.f : (c.props.shape.endsWith('concave') ? -1 : 1) * Math.abs(c.props.f), 'mm')}`,
});
opt({
  type: 'doublet', name: 'Achromat', cat: 'Lenses and mirrors', prefix: 'F', desc: 'Two glasses cemented together: brings the colors to one focus', size: (p) => [-0.09 * p.f, 0.09 * p.f, p.D / 2 + 1.2],
  props: [{ key: 'f', label: 'Focal length', unit: 'mm', def: 100, min: 5, max: 1e5 }, DIA(25), ...moves([])],
  build(B, c) {
    // (crown and flint, the usual proportions of a cemented pair)
    const p = c.props, k = p.f / 100.1, h = Math.min(p.D / 2, 40 * k), a = glass('N-BK7'), b = glass('SF5'), t1 = Math.max(4 * k, (h * h) / (k * 58) + 0.6), t2 = Math.max(2.5 * k, 0.6), x = -(t1 + t2) / 2;
    B.face(x, h, { back: true, c: -1 / (62.75 * k), round: true, act: 'glass', mi: a, mo: null, coat: 0.997 });
    B.face(x + t1, h, { c: -1 / (45.71 * k), round: true, act: 'glass', mi: a, mo: b, coat: 1 });
    B.face(x + t1 + t2, h, { c: -1 / (128.23 * k), round: true, act: 'glass', mi: b, mo: null, coat: 0.997 });
  },
  look(g, p, u) { const k = p.f / 100.1, h = Math.min(p.D / 2, 40 * k), t1 = Math.max(4 * k, (h * h) / (k * 58) + 0.6), t2 = Math.max(2.5 * k, 0.6); g.ctx.save(); g.ctx.translate(u(-t2 / 2), 0); lensOutline(g, u, 1 / (62.75 * k), -1 / (45.71 * k), t1, h, glassFill(g)); g.ctx.translate(u((t1 + t2) / 2), 0); lensOutline(g, u, -1 / (45.71 * k), -1 / (128.23 * k), t2, h, g.print ? g.bg : mix(g.bg, GLASSY, 0.4)); g.ctx.restore(); },
  label: (c) => `f = ${fmtQ(c.props.f, 'mm')}`,
});

const METALS = { full: ['Ideal', () => 1], Ag: ['Silver', (l) => (l < 400 ? 0.9 : 0.975)], Al: ['Aluminum', () => 0.9], Au: ['Gold', (l) => 0.38 + 0.6 / (1 + Math.exp((525 - l) / 14))] };
const METAL = { key: 'metal', label: 'Coating', type: 'select', options: Object.keys(METALS), names: Object.fromEntries(Object.entries(METALS).map(([k, v]) => [k, v[0]])), def: 'full' };
const FINE = [{ key: 'fine', label: 'Fine shift', unit: 'µm', def: 0, min: -1e4, max: 1e4, tip: 'Along its normal: a micrometer screw or a piezo' }, { key: 'tilt', label: 'Fine tilt', unit: 'mrad', def: 0, min: -200, max: 200 }];
/** A face that throws light back and lets the rest through. R: share (0…1) by wavelength, or [p, s]. */
const halfMirror = (el, R, loss = 1) => (T, ray, F, r, out) => {
  const D = ray.D, k = D[0] * F.n[0] + D[1] * F.n[1] < 0 ? 1 : -1, N = [k * F.n[0], k * F.n[1], 0], c = Light.dot(D, N), E = [D[0] - 2 * c * N[0], D[1] - 2 * c * N[1], D[2]];
  const [rp, rs] = R(ray.lam), a = Math.sqrt(loss);
  if (rp || rs) out(T.child(ray, 8 * F.id + 1, { D: E, J: Light.bySurface(ray.J, D, N, E, 0, a * Math.sqrt(rp), 0, -a * Math.sqrt(rs)) }));
  if (rp < 1 || rs < 1) out(T.child(ray, 8 * F.id + 7, { J: Light.bySurface(ray.J, D, N, D, a * Math.sqrt(1 - rp), 0, a * Math.sqrt(1 - rs), 0) }));
};
const tilted = (p) => [Math.cos(p.tilt / 1000), Math.sin(p.tilt / 1000)];
opt({
  type: 'mirror', name: 'Mirror', cat: 'Lenses and mirrors', prefix: 'M', desc: 'Flat. It can let a part of the light through', size: (p) => [-0.8, 3.4, p.D / 2],
  props: [DIA(25), METAL, { ...PCT('R', 'Reflects', 100, 'The rest goes through: two of these make a resonator'), when: (p) => p.metal === 'full' }, ...FINE, ...moves([['fine', 'Fine shift', 'µm'], ['tilt', 'Fine tilt', 'mrad']], 1)],
  build(B, c, el) {
    // (it looks to the left: light going to the right comes back)
    const p = c.props, [k, s] = tilted(p), R = METALS[p.metal][1], some = p.metal === 'full' && p.R < 100;
    if (some) { el.thin = halfMirror(el, () => [p.R / 100, p.R / 100]); B.face(p.fine / 1000, p.D / 2, { way: [-k, -s], act: 'thin', round: true }); }
    else B.face(p.fine / 1000, p.D / 2, { way: [-k, -s], act: 'mirror', round: true, R: p.metal === 'full' ? () => 1 : R });
  },
  look(g, p, u) { const h = u(p.D / 2), part = p.metal === 'full' && p.R < 100; g.roundRect(0, -h, 0.32, 2 * h, 0.05, g.fg, part ? glassFill(g) : g.tint('Grey')); g.line(0, -h, 0, h, p.metal === 'Au' && !g.print ? '#c99700' : g.fg, 2.2); },
  label: (c) => (c.props.metal === 'full' && c.props.R < 100 ? fmtQ(c.props.R, '%') : ''),
});
opt({
  type: 'curved', name: 'Curved mirror', cat: 'Lenses and mirrors', prefix: 'M', desc: 'Hollow (it gathers light) or bulging, round or parabolic', size: (p) => { const s = Math.min(p.D / 2, (p.D * p.D) / (16 * Math.max(1, Math.abs(p.f)))); return [p.f > 0 ? -s - 1 : -1, p.f > 0 ? 3 : s + 3, p.D / 2]; },
  props: [{ key: 'f', label: 'Focal length', unit: 'mm', def: 100, min: -1e5, max: 1e5, tip: 'More than 0: hollow. Less: bulging' }, DIA(25), { key: 'form', label: 'Shape', type: 'select', options: ['ball', 'par'], names: { ball: 'Spherical', par: 'Parabolic' }, def: 'ball' }, PCT('R', 'Reflects', 100), ...FINE, ...moves([['fine', 'Fine shift', 'µm'], ['tilt', 'Fine tilt', 'mrad']], 1)],
  build(B, c, el) {
    const p = c.props, [k, s] = tilted(p), f = Math.abs(p.f) < 0.5 ? 0.5 : p.f, cc = 1 / (2 * f), o = { way: [-k, -s], c: cc, K: p.form === 'par' ? -1 : 0, round: true }, h = Math.min(p.D / 2, p.form === 'ball' ? Math.abs(2 * f) * 0.98 : 1e9);
    if (p.R < 100) {
      const q = p.R / 100;            // (curved: the face's own normal at that spot)
      el.thin = (T, ray, F, r, out) => { const N0 = [F.n[0] * (1 - cc * r.w) + F.n[1] * cc * r.s, F.n[1] * (1 - cc * r.w) - F.n[0] * cc * r.s, -cc * r.z], N = Light.unit(N0), d = Light.dot(ray.D, N), n = d > 0 ? N.map((v) => -v) : N, e = Light.dot(ray.D, n), E = [0, 1, 2].map((i) => ray.D[i] - 2 * e * n[i]); out(T.child(ray, 8 * F.id + 1, { D: E, J: Light.bySurface(ray.J, ray.D, n, E, 0, Math.sqrt(q), 0, -Math.sqrt(q)) })); out(T.child(ray, 8 * F.id + 7, { J: Light.scale(ray.J, Math.sqrt(1 - q)) })); };
      B.face(p.fine / 1000, h, { ...o, act: 'thin' });
    } else B.face(p.fine / 1000, h, { ...o, act: 'mirror' });
  },
  look(g, p, u) { const h = p.D / 2, c = 1 / (2 * (Math.abs(p.f) < 0.5 ? 0.5 : p.f)), K = p.form === 'par' ? 0 : 1, P = Array.from({ length: 21 }, (_, i) => { const s = h * (-1 + i / 10); return [-(c * s * s) / (1 + Math.sqrt(Math.max(0, 1 - K * c * c * s * s))), s]; }); g.poly([...P, [3, h], [3, -h]].map(([a, s]) => [u(a), -u(s)]), g.fg, true, p.R < 100 ? glassFill(g) : g.tint('Grey')); g.poly(P.map(([a, s]) => [u(a), -u(s)]), g.fg); },
  label: (c) => `f = ${fmtQ(c.props.f, 'mm')}`,
});
opt({
  type: 'splitter', name: 'Beam splitter', cat: 'Lenses and mirrors', prefix: 'S', desc: 'Sends a part of the light another way: by its power, or by its polarization', size: (p) => (p.kind === 'plate' ? [-1.5, 1.5, p.D / 2] : [-p.D / 2, p.D / 2, p.D / 2]),
  props: [{ key: 'kind', label: 'Kind', type: 'select', options: ['cube', 'pol', 'plate'], names: { cube: 'Cube', pol: 'Polarizing cube', plate: 'Thin plate' }, def: 'cube' }, MMP('D', 'Size', 20, { min: 1, max: 300 }), { ...PCT('R', 'Reflects', 50), when: (p) => p.kind !== 'pol' }, ...moves([])],
  build(B, c, el) {
    const p = c.props;
    el.thin = halfMirror(el, p.kind === 'pol' ? () => [0.0005, 0.9995] : () => [p.R / 100, p.R / 100]);
    // (a cube's sheet runs from its lower left to its upper right corner: light going to the right leaves upwards)
    if (p.kind === 'plate') B.face(0, p.D / 2, { act: 'thin' }); else B.face(0, (p.D / 2) * Math.SQRT2, { act: 'thin', way: [-Math.SQRT1_2, Math.SQRT1_2], hz: p.D / 2 });
  },
  look(g, p, u) { const h = u(p.D / 2); if (p.kind === 'plate') { plateOn(g, 0.16, h, glassFill(g)); return; } g.roundRect(-h, -h, 2 * h, 2 * h, 0.1, g.fg, glassFill(g)); g.line(-h, h, h, -h, p.kind === 'pol' && !g.print ? '#af52de' : g.fg, 1.4); },
  label: (c) => (c.props.kind === 'pol' ? '' : `${fmtQ(c.props.R, '%')}`),
});
const PRISMS = { 60: 'Equal sides', 90: 'Right angle', own: 'Another' };
const prismPoints = (p) => { const A = (p.kind === 'own' ? p.apex : +p.kind) * RAD, L = p.L, h = L * Math.cos(A / 2), b = L * Math.sin(A / 2); return [[-b, -h / 2], [b, -h / 2], [0, h / 2]]; };
opt({
  type: 'prism', name: 'Prism', cat: 'Lenses and mirrors', prefix: 'P', desc: 'Bends every color by another angle, or throws light back inside', size: (p) => { const P = prismPoints(p); return [P[0][0], P[1][0], -P[0][1]]; },
  props: [{ key: 'kind', label: 'Shape', type: 'select', options: ['60', '90', 'own'], names: PRISMS, def: '60' }, { key: 'apex', label: 'Top angle', unit: '°', def: 45, min: 5, max: 150, when: (p) => p.kind === 'own' }, MMP('L', 'Side', 30, { min: 2, max: 400 }), GLASS('N-SF11'), ...moves([])],
  build(B, c) { B.solid(prismPoints(c.props), c.props.L / 2, glass(c.props.glass), { coat: 0 }); },
  look(g, p, u) { g.poly(prismPoints(p).map(([a, s]) => [u(a), -u(s)]), g.fg, true, glassFill(g)); },
  hit: (c, P, x, y, r) => inPoly(prismPoints(c.props).map(([a, s]) => spot(c, a / MM, -s / MM)), x, y) || (r > 0.02 && alongPath(prismPoints(c.props).map(([a, s]) => spot(c, a / MM, -s / MM)), x, y, r)),
  label: (c) => c.props.glass,
});
opt({
  type: 'slab', name: 'Glass block', cat: 'Lenses and mirrors', prefix: 'B', desc: 'Shifts a beam; throws a little of it back, by its angle and polarization', size: (p) => [-p.w / 2, p.w / 2, p.h / 2],
  props: [MMP('w', 'Thickness', 12), MMP('h', 'Width', 40), GLASS(), { key: 'refl', label: 'Follow the reflections', type: 'bool', def: true }, ...moves([])],
  build(B, c) { const p = c.props, w = p.w / 2, h = p.h / 2; B.solid([[-w, -h], [w, -h], [w, h], [-w, h]], Math.max(h, 20), glass(p.glass), { refl: p.refl }); },
  look(g, p, u) { g.roundRect(-u(p.w / 2), -u(p.h / 2), u(p.w), u(p.h), 0.04, g.fg, glassFill(g)); },
  label: (c) => (c.props.glass === 'water' ? '' : c.props.glass),
});
def({
  type: 'gshape', name: 'Glass shape', cat: 'Lenses and mirrors', prefix: 'B', desc: 'A piece of glass of any outline: draw it by hand, or click its corners', optics: true, drawn: true, pts: [[3, 0], [3.6, 2], [1.5, 3], [-0.6, 2]],
  props: [GLASS(), { key: 'refl', label: 'Follow the reflections', type: 'bool', def: false }],
  build(B, c) { const P = cleanOutline(pointsOf(c)).map(([x, y]) => [x * MM, -y * MM]), Q = polyArea(P).a < 0 ? [...P].reverse() : P; const F = Object.assign(Object.create(OptFrame.prototype), { W: B.W, el: B.el, n: [1, 0], t: [0, 1], x: 0, y: 0 }); F.solid(Q, 40, glass(c.props.glass), { refl: c.props.refl }); },
  box: (c, P) => boxAround(P), hit: (c, P, x, y, r) => inPoly(P, x, y) || alongPath([...P, P[0]], x, y, r),
  draw(g, c, P) { outline(g, cleanOutline(P), g.fg, glassFill(g)); }, label: (c) => (c.props.glass === 'water' ? '' : c.props.glass),
});
opt({
  type: 'iris', name: 'Iris', cat: 'Lenses and mirrors', prefix: 'I', desc: 'Lets only the middle of a beam through', size: (p) => [-1.2, 1.2, Math.max(12, p.D * 0.8 + 3)],
  props: [MMP('D', 'Opening', 5, { min: 0.05, max: 200 }), ...moves([['D', 'Opening', 'mm']], 2)],
  build(B, c, el) {
    const R = c.props.D / 2;
    el.map = (s, z) => (s * s + z * z <= R * R ? 1 : null);
    el.thin = (T, ray, F, r, out) => { Light.meets(ray, el, r); ray.dark = true; out(T.child(ray, 8 * F.id + 6, {})); };
    B.face(0, Math.max(12, c.props.D * 0.8 + 3), { act: 'thin' });
  },
  look(g, p, u) { const H = u(Math.max(12, p.D * 0.8 + 3)), h = u(p.D / 2); for (const s of [-1, 1]) g.roundRect(-0.1, s < 0 ? -H : h, 0.2, H - h, 0.05, g.fg, g.fg); },
  label: (c) => `⌀ ${fmtQ(c.props.D, 'mm')}`,
});

/* ================= polarization ================= */

/** A thin part that does the same everywhere: M(ray, angle) → what it does to the field. */
const thinPart = (el, fn) => (T, ray, F, r, out) => { const J = fn(ray, F, r); if (J) out(T.child(ray, 8 * F.id + 6, { J })); };
opt({
  type: 'polarizer', name: 'Polarizer', cat: 'Polarization', prefix: 'P', desc: 'Lets through what vibrates along its axis', size: (p) => [-2, 2, p.D / 2 + 2],
  props: [AXIS('Axis', 90), DIA(25), ...moves([['a', 'Axis', '°']], 90)],
  build(B, c, el) { el.thin = thinPart(el, (ray, F) => Light.mul(Light.polarizer(seen(c.props.a, ray, F)), ray.J)); B.face(0, c.props.D / 2, { act: 'thin' }); },
  look(g, p, u) { const h = u(p.D / 2); g.roundRect(-0.1, -h, 0.2, 2 * h, 0.05, g.fg, g.print ? g.bg : mix(g.bg, '#5e5ce6', 0.5)); mount(g, h); dial(g, 0, -h - 0.75, 0.55, p.a, g.print ? g.fg : '#5e5ce6'); },
  box: (c) => boxAround([...optCorners(c), spot(c, 0, -c.props.D / 2 / MM - 1.3)]), label: (c) => fmtQ(c.props.a, '°', 4),
});
const PLATES = { quarter: 'Quarter wave', half: 'Half wave', full: 'Full wave (550 nm)', own: 'Another' };
const plateNm = (p) => ({ quarter: p.at / 4, half: p.at / 2, full: 550, own: p.nm })[p.kind];
opt({
  type: 'wave', name: 'Wave plate', cat: 'Polarization', prefix: 'Q', desc: 'One direction of vibration falls behind the other: straight becomes round, and round straight', size: (p) => [-2, 2, p.D / 2 + 2],
  props: [{ key: 'kind', label: 'Kind', type: 'select', options: Object.keys(PLATES), names: PLATES, def: 'quarter' }, { key: 'at', label: 'Made for', unit: 'nm', def: 632.8, min: 200, max: 2000, when: (p) => p.kind === 'quarter' || p.kind === 'half' }, { key: 'nm', label: 'Retardation', unit: 'nm', def: 300, min: -1e5, max: 1e5, when: (p) => p.kind === 'own' }, AXIS('Fast axis', 45), DIA(25), ...moves([['a', 'Fast axis', '°'], ['nm', 'Retardation', 'nm']], 90)],
  build(B, c, el) { const nm = plateNm(c.props); el.thin = thinPart(el, (ray, F) => Light.mul(Light.retarder(seen(c.props.a, ray, F), (2 * Math.PI * nm) / ray.lam), ray.J)); B.face(0, c.props.D / 2, { act: 'thin' }); },
  look(g, p, u) { const h = u(p.D / 2); g.roundRect(-0.14, -h, 0.28, 2 * h, 0.05, g.fg, glassFill(g)); mount(g, h); dial(g, 0, -h - 0.75, 0.55, p.a, g.print ? g.fg : '#ff9f0a', true); },
  box: (c) => boxAround([...optCorners(c), spot(c, 0, -c.props.D / 2 / MM - 1.3)]), label: (c) => ({ quarter: 'λ/4', half: 'λ/2' })[c.props.kind] || `${fmtQ(plateNm(c.props), 'nm', 4)}`,
});
const uniaxial = (k, axis) => ({ no: (l) => Light.index(Light.CRYSTALS[k].o, l), ne: (l) => Light.index(Light.CRYSTALS[k].e, l), axis: Light.unit(axis) });
opt({
  type: 'crystal', name: 'Crystal', cat: 'Polarization', prefix: 'K', desc: 'Calcite, quartz or lithium niobate: splits light into two rays of crossed polarization', size: (p) => [-p.w / 2, p.w / 2, p.h / 2],
  props: [{ key: 'mat', label: 'Material', type: 'select', options: ['Calcite', 'Quartz', 'LiNbO3'], names: { Calcite: 'Calcite', Quartz: 'Quartz', LiNbO3: 'Lithium niobate' }, def: 'Calcite' }, MMP('w', 'Length', 20), MMP('h', 'Width', 20),
    { key: 'lie', label: 'Optic axis', type: 'select', options: ['flat', 'round'], names: { flat: 'Slanting, in the bench’s plane', round: 'Across the light' }, def: 'flat' }, { key: 'ax', label: 'Slant', unit: '°', def: 45, min: -180, max: 180, when: (p) => p.lie === 'flat', tip: 'Between the optic axis and the light going straight through' }, { ...AXIS('Axis', 45), when: (p) => p.lie === 'round' }, ...moves([['ax', 'Slant', '°'], ['a', 'Axis', '°']])],
  build(B, c) { const p = c.props, w = p.w / 2, h = p.h / 2, q = (p.lie === 'flat' ? p.ax : p.a) * RAD, [x, y] = p.lie === 'flat' ? B.way(Math.cos(q), Math.sin(q)) : B.way(0, Math.cos(q)); B.solid([[-w, -h], [w, -h], [w, h], [-w, h]], h, uniaxial(p.mat, [x, y, p.lie === 'flat' ? 0 : Math.sin(q)])); },
  look(g, p, u) { const w = u(p.w / 2), h = u(p.h / 2); g.poly([[-w, -h], [w, -h], [w, h], [-w, h]], g.fg, true, g.print ? g.bg : mix(g.bg, '#bf5af2', 0.16)); if (p.lie === 'flat') { const q = -p.ax * RAD, r = Math.min(w, h) * 0.7; g.ctx.setLineDash([0.16, 0.14]); g.line(-Math.cos(q) * r, -Math.sin(q) * r, Math.cos(q) * r, Math.sin(q) * r, g.muted); g.ctx.setLineDash([]); } else dial(g, 0, 0, Math.min(0.55, h * 0.6), p.a, g.muted); },
  label: (c) => ({ Calcite: 'CaCO₃', Quartz: 'SiO₂', LiNbO3: 'LiNbO₃' })[c.props.mat],
});
const POLPRISMS = { wol: 'Wollaston', glan: 'Glan–Foucault', thom: 'Glan–Thompson' };
const ppSize = (p) => { const h = p.h; return p.kind === 'wol' ? { w: h * Math.tan(p.wedge * RAD) + 2, h } : { w: h * Math.tan((p.kind === 'glan' ? 39.6 : 71.5) * RAD) + 1.5, h }; };
opt({
  type: 'polprism', name: 'Polarizing prism', cat: 'Polarization', prefix: 'N', desc: 'Two pieces of calcite: a Wollaston prism spreads the two polarizations, the others (like Nicol’s) let one through', size: (p) => { const s = ppSize(p); return [-s.w / 2, s.w / 2, s.h / 2]; },
  props: [{ key: 'kind', label: 'Kind', type: 'select', options: Object.keys(POLPRISMS), names: POLPRISMS, def: 'wol' }, MMP('h', 'Width', 12, { min: 2, max: 100 }), { key: 'wedge', label: 'Wedge angle', unit: '°', def: 20, min: 2, max: 45, when: (p) => p.kind === 'wol' }, ...moves([])],
  build(B, c) {
    const p = c.props, { w, h } = ppSize(p), H = h / 2, W = w / 2, side = (x) => [...B.way(...x), 0];
    if (p.kind === 'wol') {                    // axes across each other: one upright, one across the light on the bench
      const e = 1, a = uniaxial('Calcite', side([0, 1])), b = uniaxial('Calcite', [0, 0, 1]);
      B.solid([[-W, -H], [-W + e, -H], [W - e, H], [-W, H]], H, a, { next: { 1: b } });
      B.solid([[-W + e, -H], [W, -H], [W, H], [W - e, H]], H, b, { skip: [3] });
      return;
    }
    // One ray is thrown back at the gap (air or cement), the other goes on; the sides are painted black.
    const m = uniaxial('Calcite', [0, 0, 1]), t = (h * Math.tan((p.kind === 'glan' ? 39.6 : 71.5) * RAD)) / 2, gap = p.kind === 'glan' ? null : glass('balsam'), d = 0.02;
    B.solid([[-W, -H], [-t - d, -H], [t - d, H], [-W, H]], H, m, { next: { 1: gap } });
    B.solid([[-t + d, -H], [W, -H], [W, H], [t + d, H]], H, m, { next: { 3: gap } });
  },
  look(g, p, u) { const s = ppSize(p), W = u(s.w / 2), H = u(s.h / 2), t = p.kind === 'wol' ? W - 0.1 : u((s.h * Math.tan((p.kind === 'glan' ? 39.6 : 71.5) * RAD)) / 2); g.roundRect(-W, -H, 2 * W, 2 * H, 0.04, g.fg, g.print ? g.bg : mix(g.bg, '#bf5af2', 0.16)); g.line(-t, H, t, -H, g.fg, 1.2); if (p.kind === 'wol') { g.line(-W * 0.6, -H * 0.75, -W * 0.6, H * 0.1, g.muted); g.circle(W * 0.6, H * 0.4, 0.07, g.muted, g.muted); } else for (const x of [-0.7, 0.7]) g.circle(W * x, (H * x) / 1.6, 0.07, g.muted, g.muted); },
  label: (c) => POLPRISMS[c.props.kind],
});

/* The magnet of the student lab: field between the poles (mT) by the current (A), at two gaps between them (mm). */
const COIL = [[0, 0, 0], [2, 52, 65], [4, 107, 135], [6, 160, 200], [8, 200, 250]];
function coilField(I, gap) {
  const a = Math.min(12, Math.abs(I)); let i = 1; while (i < COIL.length - 1 && COIL[i][0] < a) i++;
  const [x0, u0, v0] = COIL[i - 1], [x1, u1, v1] = COIL[i], t = (a - x0) / (x1 - x0), wide = u0 + (u1 - u0) * t, near = v0 + (v1 - v0) * t, k = (1 / clamp(gap, 8, 60) - 1 / 20) / (1 / 15 - 1 / 20);
  return Math.sign(I) * Math.max(0, wide + (near - wide) * k);
}
const FARADAY = { TGG: 'TGG crystal', SF5: 'Flint glass', SF57: 'Heavy flint glass', 'N-BK7': 'Crown glass', water: 'Water' };
const fieldOf = (p) => (p.by === 'coil' ? coilField(p.I, Math.max(p.l * 1.0, p.gap)) : p.B);
opt({
  type: 'faraday', name: 'Magneto-optic rod', cat: 'Polarization', prefix: 'T', desc: 'A clear rod between the poles of a magnet: it turns polarized light (Faraday effect)', size: (p) => [-Math.max(p.l, p.by === 'coil' ? p.gap : 0) / 2 - 16, Math.max(p.l, p.by === 'coil' ? p.gap : 0) / 2 + 16, 19],
  props: [{ key: 'mat', label: 'Material', type: 'select', options: Object.keys(FARADAY), names: FARADAY, def: 'TGG' }, MMP('l', 'Length', 11, { max: 300 }), { key: 'by', label: 'Magnet', type: 'select', options: ['coil', 'field'], names: { coil: 'Coils: set the current', field: 'Set the field' }, def: 'coil' },
    { key: 'I', label: 'Current', unit: 'A', def: 0, min: -8, max: 8, when: (p) => p.by === 'coil' }, MMP('gap', 'Between the poles', 15, { min: 8, max: 60, when: (p) => p.by === 'coil' }), { key: 'B', label: 'Magnetic field', unit: 'mT', def: 200, min: -10000, max: 10000, when: (p) => p.by === 'field' }, ...moves([['I', 'Current', 'A'], ['B', 'Magnetic field', 'mT']], 8)],
  build(B, c, el) {
    const p = c.props, b = fieldOf(p) / 1000, n = B.n, l = p.l / 2, h = 4;
    el.B = b * 1000;
    const med = { n: (lam) => Light.index(p.mat, lam), gyr: (lam, D) => (Light.verdet(p.mat, lam) * b * (D[0] * n[0] + D[1] * n[1])) / 1000 };
    B.solid([[-l, -h], [l, -h], [l, h], [-l, h]], h, med, { coat: 0.995 });
  },
  look(g, p, u) {
    const l = u(p.l / 2), e = Math.max(p.l, p.by === 'coil' ? p.gap : 0) / 2, x = u(e), w = u(16);
    for (const s of [-1, 1]) for (const v of [-1, 1]) { g.roundRect(s < 0 ? -x - w : x, v < 0 ? -1.9 : 0.55, w, 1.35, 0.15, g.fg, g.print ? g.bg : mix(g.bg, '#ff9500', 0.45)); for (let i = 1; i < 5; i++) g.line((s < 0 ? -x - w : x) + (w * i) / 5, v < 0 ? -1.9 : 0.55, (s < 0 ? -x - w : x) + (w * i) / 5, v < 0 ? -0.55 : 1.9, g.fg, 0.5); }
    g.roundRect(-l, -0.4, 2 * l, 0.8, 0.06, g.fg, g.print ? g.bg : p.mat === 'TGG' ? mix(g.bg, '#e6c36a', 0.45) : glassFill(g));
    const b = fieldOf(p); if (Math.abs(b) > 0.5) { const q = Math.sign(b) * Math.min(1.2, 0.35 + Math.abs(b) / 300); g.line(-q, -1.2, q, -1.2, g.print ? g.fg : '#ff3b30', 1.4); g.shape((c) => { c.moveTo(q - Math.sign(q) * 0.3, -1.42); c.lineTo(q, -1.2); c.lineTo(q - Math.sign(q) * 0.3, -0.98); }, g.print ? g.fg : '#ff3b30'); }
  },
  label: (c) => fmtQ(Math.round(fieldOf(c.props) * 10) / 10, 'mT'), measures: [{ key: 'B', label: 'Magnetic field', unit: 'mT', get: (el) => fieldOf(el.c.props) }, { key: 'V', label: 'Verdet constant (633 nm)', unit: 'rad/(T·m)', get: (el) => Light.verdet(el.c.props.mat, 632.8) }],
});

const EOS = { ln: 'Lithium niobate', kdp: 'KD*P', kerr: 'Kerr cell (nitrobenzene)' };
const EO = { r13: 9.6e-12, r33: 30.9e-12, r63: 26.4e-12, K: 4.4e-12 };          // m/V (low frequencies, 633 nm); m/V²
opt({
  type: 'pockels', name: 'Electro-optic cell', cat: 'Polarization', prefix: 'E', desc: 'Voltage changes how much one polarization falls behind: a Pockels or a Kerr cell', size: (p) => [-p.l / 2 - 1, p.l / 2 + 1, 11],
  props: [{ key: 'mat', label: 'Material', type: 'select', options: Object.keys(EOS), names: EOS, def: 'ln' }, { key: 'V', label: 'Voltage', unit: 'V', def: 0, min: -30000, max: 30000 }, MMP('l', 'Length', 20, { max: 300 }), MMP('gap', 'Between the electrodes', 3.4, { min: 0.2, max: 50, when: (p) => p.mat !== 'kdp' }), AXIS('Axis', 45), ...moves([['V', 'Voltage', 'V'], ['a', 'Axis', '°']], 500)],
  build(B, c, el) {
    const p = c.props, E = p.V / (p.gap / 1000), a = p.a * RAD, h = 5;
    if (p.mat === 'ln') {                      // the field along the optic axis, both across the light
      const X = Light.CRYSTALS.LiNbO3, no = (l) => { const n = Light.index(X.o, l); return n - 0.5 * n ** 3 * EO.r13 * E; }, ne = (l) => { const n = Light.index(X.e, l); return n - 0.5 * n ** 3 * EO.r33 * E; }, l = p.l / 2;
      B.solid([[-l, -h], [l, -h], [l, h], [-l, h]], h, { no, ne, axis: Light.unit([...B.way(0, Math.cos(a)), Math.sin(a)]) }, { coat: 0.995 });
      return;
    }
    const nm = (lam) => (p.mat === 'kdp' ? 1.507 ** 3 * EO.r63 * p.V * 1e9 : EO.K * E * E * lam * 1e-9 * (p.l / 1000) * 1e9);
    el.thin = thinPart(el, (ray, F) => Light.mul(Light.retarder(seen(p.a, ray, F), (2 * Math.PI * nm(ray.lam)) / ray.lam), ray.J));
    B.face(0, h, { act: 'thin' });
  },
  look(g, p, u) { const l = u(p.l / 2); g.roundRect(-l, -0.5, 2 * l, 1, 0.05, g.fg, g.print ? g.bg : mix(g.bg, '#ff375f', 0.16)); for (const s of [-1, 1]) { g.roundRect(-l + 0.1, s < 0 ? -0.78 : 0.5, 2 * l - 0.2, 0.28, 0.05, g.fg, g.print ? g.bg : '#ffcc00'); g.line(0, s * 0.78, 0, s * 1.1, g.fg); } g.text(p.V >= 0 ? '+' : '−', 0.35, -0.98, { size: 0.5 }); dial(g, 0, 0, 0.4, p.a, g.muted); },
  label: (c) => fmtQ(c.props.V, 'V'),
});

/* Samples for the polariscope: at every spot, how far one direction falls behind (nm) and which way it lies (rad, from level). */
const MATS = { soft: ['Soft glass', 2.5], lead: ['Lead glass', 3], hard: ['Hard glass', 4], quartz: ['Quartz glass', 3.8], plexi: ['Acrylic glass', 4.5], epoxy: ['Epoxy resin', 55], pc: ['Polycarbonate', 80] };
const SAMPLES = {
  tape: ['Sellotape, in steps', (p) => { const n = Math.max(1, Math.round(p.n)), w = 28, h = 9; return (x, y) => { if (Math.abs(x) > w / 2 || Math.abs(y) > h) return null; const k = Math.min(n, Math.floor(((x + w / 2) / w) * n) + 1); return [k * p.R, 0]; }; }],
  rod: ['Glass rod', (p, c) => { const r = 5; return (x, y) => { if (Math.abs(x) > 22 || Math.abs(y) > r) return null; const q = (y / r) ** 2, d = 2 * r * Math.sqrt(Math.max(0, 1 - q)), s = p.s * (0.5 - 1.5 * q); return [c * s * d, 0, q > 0.97 ? 0.4 : 1]; }; }],
  end: ['Glass rod, from its end', (p, c) => (x, y) => { const q = (x * x + y * y) / 100; if (q > 1) return null; return [c * p.s * 1.4 * q * p.d, Math.atan2(y, x), q > 0.97 ? 0.4 : 1]; }],
  temper: ['Toughened glass', (p, c) => (x, y) => { if (Math.abs(x) > 15 || Math.abs(y) > 12) return null; const k = 2.2, a = Math.cos(x / k) * Math.cos(y / k), b = Math.sin(x / k) * Math.sin(y / k), m = p.s * (0.45 + 0.55 * a); return [c * m * p.d, 0.5 * Math.atan2(2 * b, a + 0.35)]; }],
  bar: ['Bent bar', (p, c) => { const L = 34, h = 5; return (x, y) => { if (Math.abs(x) > 20 || Math.abs(y) > h) return null; const M = Math.abs(x) >= L / 2 ? 0 : Math.abs(x) <= 6 ? 1 : (L / 2 - Math.abs(x)) / (L / 2 - 6), I = (p.d * (2 * h) ** 3) / 12, m = ((p.F / 2) * (L / 2 - 6) * M * y) / I, V = Math.abs(x) > 6 && Math.abs(x) < L / 2 ? (-Math.sign(x) * (p.F / 2) * (h * h - y * y)) / (2 * I) : 0; return [2 * c * Math.hypot(m / 2, V) * p.d, 0.5 * Math.atan2(2 * V, -m)]; }; }],
  ring: ['Pressed disc', (p, c) => { const R = 11; return (x, y) => { if (x * x + y * y > R * R) return null; const k = (2 * p.F) / (Math.PI * p.d), a = R - y, b = R + y, r1 = (x * x + a * a) ** 2 + 0.3, r2 = (x * x + b * b) ** 2 + 0.3, sx = k * (1 / (2 * R) - (x * x * a) / r1 - (x * x * b) / r2), sy = k * (1 / (2 * R) - a ** 3 / r1 - b ** 3 / r2), t = k * ((x * a * a) / r1 - (x * b * b) / r2); return [2 * c * Math.hypot((sx - sy) / 2, t) * p.d, 0.5 * Math.atan2(2 * t, sx - sy)]; }; }],
  ruler: ['Plastic ruler', () => (x, y) => { if (Math.abs(x) > 24 || Math.abs(y) > 7) return null; const g = (x + 24) / 48, r = 420 + 1500 * Math.exp(-g * 3) + 260 * Math.cos(y * 0.45) * (1 - g) + 60 * Math.sin(x * 0.7 + y * 0.3); return [r, 0.12 * Math.sin(x * 0.2) * (y / 7), y > 4.6 && ((x + 24) % 2 < 0.25) ? 0.1 : 1]; }],
  flask: ['Bottle blank (PET)', () => (x, y) => { const w = x < -14 ? 6 : 8; if (Math.abs(x) > 23 || Math.abs(y) > w) return null; const q = Math.abs(y) / w, wall = 3.2 / Math.sqrt(Math.max(0.08, 1 - q * q)); return [130 * wall * (1 + 0.35 * Math.sin((x + 20) * 0.22)) * (x < -14 ? 0.6 : 1), 0.05 * y]; }],
};
const cOf = (p) => MATS[p.mat][1], stressed = (p) => ['rod', 'end', 'temper', 'bar', 'ring'].includes(p.what);
/** The sample's function: (level, up) in mm on it → [nm, rad, clearness] or null (nothing there), turned by its angle. */
const sampleAt = (p) => { const f = SAMPLES[p.what][1](p, cOf(p)), a = p.a * RAD, k = Math.cos(a), s = Math.sin(a); return (h, v) => { const q = f((k * h + s * v) / p.zoom, (-s * h + k * v) / p.zoom); return q && [q[0], q[1] + a, q[2] ?? 1]; }; };
opt({
  type: 'sample', name: 'Sample', cat: 'Polarization', prefix: 'X', desc: 'Something clear under stress, for between two polarizers: tape, glass, plastic', size: () => [-2, 2, 18],
  props: [{ key: 'what', label: 'Kind', type: 'select', options: Object.keys(SAMPLES), names: Object.fromEntries(Object.entries(SAMPLES).map(([k, v]) => [k, v[0]])), def: 'tape' }, { ...AXIS('Turned by', 45) },
    { key: 'n', label: 'Layers', type: 'int', def: 6, min: 1, max: 20, when: (p) => p.what === 'tape' }, { key: 'R', label: 'Retardation of one layer', unit: 'nm', def: 200, min: 1, max: 5000, when: (p) => p.what === 'tape' },
    { key: 'mat', label: 'Material', type: 'select', options: Object.keys(MATS), names: Object.fromEntries(Object.entries(MATS).map(([k, v]) => [k, v[0]])), def: 'hard', when: stressed }, { key: 's', label: 'Stress', unit: 'MPa', def: 10, min: -500, max: 500, when: (p) => ['rod', 'end', 'temper'].includes(p.what) },
    { key: 'F', label: 'Force', unit: 'N', def: 60, min: 0, max: 1e5, when: (p) => p.what === 'bar' || p.what === 'ring' }, MMP('d', 'Thickness', 5, { max: 200, when: (p) => ['end', 'temper', 'bar', 'ring'].includes(p.what) }), { key: 'zoom', label: 'Size', def: 1, unit: '×', min: 0.05, max: 10 }, ...moves([['a', 'Turned by', '°'], ['F', 'Force', 'N'], ['s', 'Stress', 'MPa'], ['R', 'Retardation of one layer', 'nm']], 90)],
  build(B, c, el) {
    const f = sampleAt(c.props), memo = new Map();       // (a spot is the same for every wavelength)
    el.map = (s, z, lam, q) => { const k = (s * (q.side < 0 ? -1 : 1) + 200) * 1e9 + z; let r = memo.get(k); if (r === undefined) { if (memo.size > 90000) memo.clear(); const v = f(q.side < 0 ? -s : s, z); memo.set(k, r = v && [2 * Math.PI * v[0], Math.cos(v[1]) ** 2, Math.cos(v[1]) * Math.sin(v[1]), v[2]]); } if (!r) return 1; const x = Math.cos(r[0] / lam) * r[3], y = Math.sin(r[0] / lam) * r[3], c = r[1], w = 1 - c, g = r[2], o = r[3]; return [c * o + w * x, w * y, g * (o - x), -g * y, g * (o - x), -g * y, w * o + c * x, c * y]; };
    el.thin = (T, ray, F, r, out) => { Light.meets(ray, el, r, { side: ray.D[0] * F.n[0] + ray.D[1] * F.n[1] < 0 ? -1 : 1 }); out(T.child(ray, 8 * F.id + 6, {})); };
    B.face(0, 60, { act: 'thin' });
  },
  look(g, p, u) { g.roundRect(-0.12, -u(18), 0.24, u(36), 0.06, g.fg, g.print ? g.bg : mix(g.bg, '#ff9f0a', 0.35)); mount(g, u(18)); dial(g, 0, 0, 0.5, p.a, g.muted); },
  label: (c) => SAMPLES[c.props.what][0], words: true,
  measures: [{ key: 'R', label: 'Greatest retardation', unit: 'nm', get: (el) => { const p = el.c.props, f = sampleAt(p); let m = 0; for (let i = -60; i <= 60; i++) for (let j = -60; j <= 60; j++) { const q = f(i * 0.4 * p.zoom, j * 0.4 * p.zoom); if (q) m = Math.max(m, Math.abs(q[0])); } return m; } }],
});

/* ================= spectra and waves ================= */

const step = (l, l0, w) => 1 / (1 + Math.exp(-(l - l0) / w));
const FILTERS = {
  band: ['Only one band', (p) => (l) => 0.9 * Math.exp(-Math.LN2 * (2 * Math.abs(l - p.lam) / p.fw) ** 4)], long: ['Only longer waves', (p) => (l) => 0.92 * step(l, p.lam, 5)], short: ['Only shorter waves', (p) => (l) => 0.92 * step(-l, -p.lam, 5)],
  red: ['Red glass', () => (l) => 0.88 * step(l, 610, 6)], green: ['Green glass', () => (l) => 0.55 * Math.exp(-(((l - 528) / 40) ** 2))], blue: ['Blue glass', () => (l) => 0.6 * Math.exp(-(((l - 445) / 42) ** 2))], grey: ['Grey: every color alike', (p) => () => 10 ** -p.od],
};
opt({
  type: 'filter', name: 'Filter', cat: 'Spectra and waves', prefix: 'C', desc: 'Colored or grey glass, or one that lets a narrow band through', size: (p) => [-2, 2, p.D / 2 + 2],
  props: [{ key: 'kind', label: 'Kind', type: 'select', options: Object.keys(FILTERS), names: Object.fromEntries(Object.entries(FILTERS).map(([k, v]) => [k, v[0]])), def: 'band' }, { key: 'lam', label: 'Wavelength', unit: 'nm', def: 550, min: 200, max: 2000, when: (p) => ['band', 'long', 'short'].includes(p.kind) }, { key: 'fw', label: 'Band width', unit: 'nm', def: 10, min: 0.1, max: 500, when: (p) => p.kind === 'band' }, { key: 'od', label: 'Optical density', unit: '', def: 1, min: 0, max: 6, when: (p) => p.kind === 'grey', tip: '1 lets a tenth through, 2 a hundredth' }, DIA(25), ...moves([['lam', 'Wavelength', 'nm'], ['od', 'Optical density', '']], 50)],
  build(B, c, el) { const p = c.props, f = FILTERS[p.kind][1](p); if (p.kind === 'band') B.W.bands.push([p.lam, p.fw]); el.thin = thinPart(el, (ray) => Light.scale(ray.J, Math.sqrt(f(ray.lam)))); B.face(0, p.D / 2, { act: 'thin' }); },
  look(g, p, u) { const h = u(p.D / 2), f = FILTERS[p.kind][1](p), s = [0, 0, 0]; for (let l = 400; l <= 700; l += 10) Light.cmf(l).forEach((v, i) => { s[i] += v * f(l); }); g.roundRect(-0.13, -h, 0.26, 2 * h, 0.05, g.fg, g.print ? g.bg : p.kind === 'grey' ? mix('#ffffff', '#333333', Math.min(1, p.od / 3)) : css(Light.rgbOf(...s, 0.85))); mount(g, h); },
  label: (c) => (c.props.kind === 'band' ? `${fmtQ(c.props.lam, 'nm', 4)}` : c.props.kind === 'grey' ? `OD ${c.props.od}` : ''),
});
const ORDERS = { even: { 0: 0.3, 1: 0.27, '-1': 0.27, 2: 0.06, '-2': 0.06, 3: 0.015, '-3': 0.015 }, blaze: { 0: 0.08, 1: 0.78, '-1': 0.02, 2: 0.06, '-2': 0.005 } };
opt({
  type: 'grating', name: 'Grating', cat: 'Spectra and waves', prefix: 'R', desc: 'Fine lines side by side: sends every color another way, several times over', size: (p) => [-1.4, p.mode === 'back' ? 3 : 1.4, p.D / 2],
  props: [{ key: 'N', label: 'Lines', unit: '1/mm', def: 600, min: 1, max: 5000 }, { key: 'mode', label: 'Works', type: 'select', options: ['through', 'back'], names: { through: 'Looking through', back: 'As a mirror' }, def: 'through' }, { key: 'blaze', label: 'Light mostly in one order', type: 'bool', def: false }, DIA(25), ...moves([['N', 'Lines', '1/mm']], 100)],
  build(B, c, el) {
    const p = c.props, O = Object.entries(ORDERS[p.blaze ? 'blaze' : 'even']).map(([m, e]) => [+m, Math.sqrt(e)]), back = p.mode === 'back';
    el.thin = (T, ray, F, r, out) => {
      const D = ray.D, t = [-F.n[1], F.n[0]], dn = D[0] * F.n[0] + D[1] * F.n[1], k = dn < 0 ? -1 : 1, a = D[0] * t[0] + D[1] * t[1];
      for (const [m, e] of O) {
        const g = m * ray.lam * 1e-6 * p.N * k, x = a + g, q = 1 - x * x - D[2] * D[2];
        if (q <= 0) continue;
        const w = (back ? -k : k) * Math.sqrt(q), E = [w * F.n[0] + x * t[0], w * F.n[1] + x * t[1], D[2]];
        const J = back ? Light.bySurface(ray.J, D, [-k * F.n[0], -k * F.n[1], 0], E, e, 0, -e, 0) : Light.scale(ray.J, e);
        out(T.child(ray, 8 * F.id + 6 + 16 * (m + 9), { D: E, J, opl: ray.opl + g * r.s }));
      }
    };
    B.face(0, p.D / 2, { act: 'thin' });
  },
  look(g, p, u) { const h = u(p.D / 2); g.roundRect(p.mode === 'back' ? 0 : -0.1, -h, p.mode === 'back' ? 0.3 : 0.2, 2 * h, 0.03, g.fg, p.mode === 'back' ? g.tint('Grey') : glassFill(g)); const n = Math.min(40, Math.round(h * 8)); for (let i = 0; i <= n; i++) { const y = -h + (2 * h * i) / n; g.line(p.mode === 'back' ? 0 : -0.1, y, p.mode === 'back' ? -0.08 : 0.1, y + (p.blaze ? 0.05 : 0), g.fg, 0.5); } },
  label: (c) => `${fmtQ(c.props.N, '')}/mm`,
});
opt({
  type: 'mono', name: 'Monochromator', cat: 'Spectra and waves', prefix: 'H', desc: 'Lets one chosen wavelength through, as a spectrophotometer does with its grating', size: () => [-18, 18, 14],
  props: [{ key: 'lam', label: 'Wavelength', unit: 'nm', def: 600, min: 200, max: 1100 }, { key: 'fw', label: 'Band width', unit: 'nm', def: 4, min: 0.1, max: 100 }, ...moves([['lam', 'Wavelength', 'nm']], 200)],
  build(B, c, el) { const p = c.props; B.W.bands.push([p.lam, p.fw]); el.thin = thinPart(el, (ray) => Light.scale(ray.J, Math.sqrt(0.6 * Math.max(0, 1 - Math.abs(ray.lam - p.lam) / p.fw)))); B.face(0, 12, { act: 'thin' }); },
  look(g, p, u) { g.roundRect(-u(18), -u(14), u(36), u(28), 0.25, g.fg, g.tint('Grey')); const n = 14; for (let i = 0; i < n; i++) { const l = 400 + (300 * i) / (n - 1); g.ctx.fillStyle = g.print ? g.muted : css(Light.colorOf(l)); g.ctx.fillRect(-1.3 + (2.6 * i) / n, -1.05, 2.6 / n + 0.02, 0.4); } const x = clamp((p.lam - 400) / 300, 0, 1) * 2.6 - 1.3; g.shape((q) => { q.moveTo(x, -0.6); q.lineTo(x - 0.16, -0.28); q.lineTo(x + 0.16, -0.28); q.closePath(); }, g.fg, g.fg); g.text(fmtQ(p.lam, 'nm', 4), 0, 0.55, { size: 0.62 }); },
});
const HOLES = { slit: 'Slits', hole: 'Round hole', hair: 'Hair', disc: 'Round disc' };
opt({
  type: 'slits', name: 'Slits and holes', cat: 'Spectra and waves', prefix: 'Z', desc: 'So narrow that light spreads behind them: one slit, two, many, a pinhole, a hair', size: () => [-1.2, 1.2, 12],
  props: [{ key: 'kind', label: 'Kind', type: 'select', options: Object.keys(HOLES), names: HOLES, def: 'slit' }, { key: 'n', label: 'How many', type: 'int', def: 2, min: 1, max: 50, when: (p) => p.kind === 'slit' }, { key: 'w', label: 'Width', unit: 'µm', def: 50, min: 1, max: 5000 }, { key: 'd', label: 'Between their middles', unit: 'µm', def: 250, min: 2, max: 20000, when: (p) => p.kind === 'slit' && p.n > 1 }, MMP('H', 'Height', 5, { min: 0.05, max: 24, when: (p) => p.kind === 'slit' || p.kind === 'hair' }), ...moves([['w', 'Width', 'µm'], ['d', 'Between their middles', 'µm']], 20)],
  build(B, c, el) {
    const p = c.props, w = p.w / 1000, n = p.kind === 'slit' ? Math.round(p.n) : 1, d = p.d / 1000, round = p.kind === 'hole' || p.kind === 'disc', minus = p.kind === 'hair' || p.kind === 'disc';
    const list = Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * d, w / 2]), half = ((n - 1) / 2) * d + w / 2, H = round ? w / 2 : p.H / 2;
    el.thin = (T, ray, F, r, out, hit) => { hit(el, ray, r, F); if (minus) out(T.child(ray, 8 * F.id + 6, {})); };
    el.emit = (W, rec) => {
      const f = Light.onFace(rec, el.f, Math.max(half, H), 1);
      if (!f) return [];
      const x = Light.openings(f.x, round ? [[0, half]] : list, half), z = Light.openings(f.z, [[0, H]], H), share = Math.min(1, x.pts(60).reduce((s, [q, k]) => { const [a, b] = x.at(q); return s + (a * a + b * b) * k; }, 0) * z.pts(60).reduce((s, [q, k]) => { const [a, b] = z.at(q); return s + (a * a + b * b) * k; }, 0) / (rec.b.P || 1));
      return [{ root: rec.b.root, lam: rec.b.lam, bin: rec.b.bin, line: rec.b.line, tint: rec.b.tint, J: f.J, opl: f.opl, key: Light.mix(rec.key, 977 + el.uid), P0: f.P, D0: f.D, P: rec.b.P * share, fanI: rec.b.P * share, minus, field: { x, z, half, spread: 5 / w, spreadZ: round ? 5 / w : 5 / p.H, mask: round ? (a, b) => (a * a + b * b <= half * half ? 1 : 0) : null } }];
    };
    el.f = B.face(0, 12, { act: 'thin' });
  },
  look(g, p, u) { const H = u(12), n = p.kind === 'slit' ? Math.min(7, Math.round(p.n)) : 1, gap = 0.16, L = 0.5, A = minusLook(p.kind); if (A) { g.line(0, -H, 0, H, g.muted, 0.6); g.circle(0, 0, p.kind === 'hair' ? 0.08 : 0.16, g.fg, g.fg); mount(g, H); return; } const ys = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * L); let y = -H; for (const q of [...ys, H + gap / 2]) { const e = q - gap / 2; g.roundRect(-0.09, y, 0.18, e - y, 0.02, g.fg, g.fg); y = q + gap / 2; } },
  label: (c) => fmtQ(c.props.w, 'µm'),
});
const minusLook = (k) => k === 'hair' || k === 'disc';
const FILMS = {
  soap: ['Soap film', 1.33, 1, true], oil: ['Oil on water', 1.47, 1.333, false], oxide: ['Oxide on silicon', 1.46, [4.1, 0.04], false], ar: ['Magnesium fluoride on glass', 1.38, 1.52, true], air: ['Air gap between glass', 1, 1.52, true, 1.52],
};
opt({
  type: 'film', name: 'Thin film', cat: 'Spectra and waves', prefix: 'Y', desc: 'Its two sides throw light back together: colors by its thickness', size: (p) => [-1, 3, p.D / 2],
  props: [{ key: 'kind', label: 'Layer', type: 'select', options: Object.keys(FILMS), names: Object.fromEntries(Object.entries(FILMS).map(([k, v]) => [k, v[0]])), def: 'oxide' }, { key: 'd', label: 'Thickness', unit: 'nm', def: 300, min: 0, max: 1e5 }, { key: 'wedge', label: 'Thicker by', unit: 'nm/mm', def: 0, min: -1e4, max: 1e4, tip: 'From one side to the other: a wedge shows every thickness at once' }, { key: 'ball', label: 'Newton’s rings: radius', unit: 'm', def: 0, min: 0, max: 1000, tip: 'The gap under a lens lying on glass: r²/2R. 0: no lens' }, DIA(25), ...moves([['d', 'Thickness', 'nm']], 200)],
  build(B, c, el) {
    const p = c.props, [, n, ns, thru, n0] = FILMS[p.kind], memo = new Map();
    const deep = (s, z) => Math.max(0, p.d + p.wedge * s + (p.ball ? ((s * s + z * z) / (2 * p.ball * 1000)) * 1e6 : 0));
    const at = (d, lam, cos) => { const k = Math.round(d) * 4e8 + Math.round(lam * 100) * 1000 + Math.round(cos * 500); let r = memo.get(k); if (!r) { if (memo.size > 200000) memo.clear(); memo.set(k, r = Light.layers([{ n, d }], ns, lam, cos, n0 || 1)); } return r; };
    // (in the frame of the plane of incidence, which is the bench: h is p, v is s; thrown back, h turns round)
    el.map = (s, z, lam, q) => { const r = at(deep(s, z), lam, q.cos); return q.through ? Light.scale(Light.EYE, Math.sqrt(Math.max(0, 1 - (r[0] ** 2 + r[1] ** 2 + r[2] ** 2 + r[3] ** 2) / 2))) : [r[0], r[1], 0, 0, 0, 0, r[2], r[3]]; };
    el.thin = (T, ray, F, r, out) => {
      const D = ray.D, k = D[0] * F.n[0] + D[1] * F.n[1] < 0 ? 1 : -1, N = [k * F.n[0], k * F.n[1]], dn = D[0] * N[0] + D[1] * N[1], cos = Math.max(0.05, -dn);
      const a = T.child(ray, 8 * F.id + 1, { D: [D[0] - 2 * dn * N[0], D[1] - 2 * dn * N[1], D[2]] }); Light.meets(a, el, r, { cos }); out(a);
      if (thru) { const b = T.child(ray, 8 * F.id + 7, {}); Light.meets(b, el, r, { cos, through: true }); out(b); }
    };
    B.face(0, p.D / 2, { act: 'thin' });
  },
  look(g, p, u) { const h = u(p.D / 2), [, , , thru] = FILMS[p.kind], n = 12; if (!thru) g.roundRect(0.08, -h, 0.24, 2 * h, 0.03, g.fg, g.tint('Grey')); for (let i = 0; i < n; i++) { const s = p.D * (0.5 - (i + 0.5) / n); g.ctx.fillStyle = g.print ? g.muted : css(filmColor(p, s)); g.ctx.fillRect(-0.1, -h + (2 * h * i) / n, 0.2, (2 * h) / n + 0.01); } g.shape((x) => x.rect(-0.1, -h, 0.2, 2 * h), g.fg); },
  label: (c) => fmtQ(c.props.d, 'nm'),
});
/** A film's colour in white light, for its drawing. */
const filmColors = new Map();
function filmColor(p, s) {
  const d = Math.max(0, Math.round((p.d + p.wedge * s + (p.ball ? ((s * s) / (2 * p.ball * 1000)) * 1e6 : 0)) / 4) * 4), k = p.kind + d;
  let c = filmColors.get(k);
  if (!c) { const [, n, ns, , n0] = FILMS[p.kind], q = [0, 0, 0]; let top = 0; for (let l = 400; l <= 700; l += 12) { const r = Light.layers([{ n, d }], ns, l, 1, n0 || 1), R = r[2] ** 2 + r[3] ** 2; top = Math.max(top, R); Light.cmf(l).forEach((v, i) => { q[i] += v * R; }); } c = Light.rgbOf(...q, clamp(0.35 + top * 1.6, 0, 1)); filmColors.set(k, c); }
  return c;
}

/* A fibre: from its first end to its second. */
def({
  type: 'fibre', name: 'Optical fiber', cat: 'Lenses and mirrors', prefix: 'V', desc: 'Takes in what fits its core, and sends it out at its other end', optics: true, pts: [[8, 4]],
  props: [{ key: 'w', label: 'Width of its light', unit: 'µm', def: 5, min: 0.5, max: 1000, tip: 'The diameter of the beam inside (single mode)' }, { key: 'r1', label: 'Its first end looks to', unit: '°', def: 180, min: -360, max: 360 }, { key: 'r2', label: 'Its second end looks to', unit: '°', def: 0, min: -360, max: 360 }, { key: 'km', label: 'Loss', unit: '%', def: 0, min: 0, max: 100 }],
  build(B, c, el) {
    const p = c.props, w = p.w / 2000, [A, E] = pointsOf(c).map(([x, y]) => [x * MM, -y * MM]), ends = [[A, p.r1], [E, p.r2]].map(([q, a]) => ({ q, n: [Math.cos(a * RAD), Math.sin(a * RAD)] })), len = Math.hypot(A[0] - E[0], A[1] - E[1]) * 1.3 + 20;
    el.thin = (T, ray, F, r, out, hit) => { if (ray.D[0] * F.n[0] + ray.D[1] * F.n[1] < 0) hit(F.end, ray, r, F); };
    el.got = [0, 0];
    ends.forEach((e, i) => {
      const o = ends[1 - i], sub = { uid: `${el.uid}.${i}`, keep: false };
      sub.emit = (W, rec) => {
        const f = Light.onFace(rec, sub.f, 4 * w, 1);
        if (!f || (rec.b.hops || 0) > 6) return [];
        const m = (u) => (2 / Math.PI) ** 0.25 / Math.sqrt(w) * Math.exp(-(u * u) / (w * w)), n = 90, d = (6 * w) / n, k = (2 * Math.PI) / (rec.b.lam * 1e-6), tx = -f.D[0] * sub.f.n[1] + f.D[1] * sub.f.n[0];
        const over = (at, t) => { let re = 0, im = 0; for (let j = 0; j < n; j++) { const u = -3 * w + d * (j + 0.5), [a, b] = at(u), q = k * t * u, g = m(u) * d; re += (a * Math.cos(q) - b * Math.sin(q)) * g; im += (a * Math.sin(q) + b * Math.cos(q)) * g; } return [re, im]; };
        const [a, b] = over(f.x, tx), [e2, g] = over(f.z, f.D[2]), re = a * e2 - b * g, im = a * g + b * e2, got = (re * re + im * im) * Light.pow(f.J), keep = got * (1 - p.km / 100);
        el.got[i] += got;
        if (keep < 1e-7) return [];
        const s = Math.sqrt(1 - p.km / 100), J = f.J.map((_, j) => (j % 2 ? f.J[j - 1] * im + f.J[j] * re : f.J[j] * re - f.J[j + 1] * im) * s), D0 = [...o.n, 0], P0 = [o.q[0] + o.n[0] * 1e-3, o.q[1] + o.n[1] * 1e-3, 0], h = [-D0[1], D0[0], 0], na = (rec.b.lam * 1e-6) / (Math.PI * w), tau = 1.6;
        return [{ root: rec.b.root, lam: rec.b.lam, bin: rec.b.bin, line: rec.b.line, tint: rec.b.tint, hops: (rec.b.hops || 0) + 1, J, opl: f.opl + 1.468 * len, key: Light.mix(rec.key, 1999 + el.uid * 2 + i), P0, D0, wx: w, wz: w, tau, P: keep, unit: 1, dens: gaussian(1, tau), at: (u, v) => ({ P: P0, D: Light.unit([D0[0] + h[0] * u * na * tau, D0[1] + h[1] * u * na * tau, v * na * tau]) }), net3: true }];
      };
      sub.f = B.W.face({ el, end: sub, p: e.q, n: e.n, half: 1.2, hz: 1.2, act: 'thin' });
    });
  },
  box: (c, P) => boxAround([...P, ...fibreLine(c, P)], 0.3), hit: (c, P, x, y, r) => alongPath(fibreLine(c, P), x, y, 0.2 + r),
  draw(g, c, P) { const L = fibreLine(c, P); g.poly(L, g.print ? g.fg : '#ff9f0a'); [[P[0], c.props.r1], [P[1], c.props.r2]].forEach(([[x, y], a]) => { const ctx = g.ctx; ctx.save(); ctx.translate(x, y); ctx.rotate(-a * RAD); g.roundRect(-0.8, -0.2, 0.8, 0.4, 0.08, g.fg, g.tint('Grey')); ctx.restore(); }); },
  measures: [{ key: 'got', label: 'Taken in', unit: 'mW', get: (el, w) => { w.ready(); return (el.got?.[0] || 0) + (el.got?.[1] || 0); } }],
});
const fibreLine = (c, P) => { const [a, b] = P, k = Math.max(1.5, dist2(a, b) * 0.45), e = (q, r) => [q[0] - Math.cos(r * RAD) * k, q[1] + Math.sin(r * RAD) * k], p = e(a, c.props.r1), q = e(b, c.props.r2); return Array.from({ length: 25 }, (_, i) => { const t = i / 24, u = 1 - t; return [0, 1].map((j) => u ** 3 * a[j] + 3 * u * u * t * p[j] + 3 * u * t * t * q[j] + t ** 3 * b[j]); }); };

/* ================= solutions ================= */

const STUFF_KEYS = Object.keys(Chem.STUFF), stuffNames = Object.fromEntries(STUFF_KEYS.map((k) => [k, Chem.STUFF[k].name]));
const mixOf = (p, t = 0) => Chem.mix(p, t);
/** What white light looks like after `mm` of a solution. */
function liquidColor(m, mm) { const q = [0, 0, 0], w = [0, 0, 0]; for (let l = 400; l <= 700; l += 10) { const T = 10 ** ((-Chem.absorb(m, l) * mm) / 10); Light.cmf(l).forEach((v, i) => { q[i] += v * T; w[i] += v; }); } const c = Light.lin(...q), a = Light.lin(...w); return c.map((v, i) => Math.round(255 * clamp(Light.gam(clamp(v / a[i], 0, 1)), 0, 1))); }
opt({
  type: 'cuvette', name: 'Cuvette', cat: 'Solutions', prefix: 'U', desc: 'A clear vessel with a solution: what it absorbs, how it turns light, what reacts in it', size: (p) => [-p.l / 2 - 1.2, p.l / 2 + 1.2, 7.5],
  props: [MMP('l', 'Length', 10, { min: 0.1, max: 300, tip: 'How far light goes through the solution' }), { key: 'A', label: 'Solution', type: 'select', options: STUFF_KEYS, names: stuffNames, def: 'cu' }, { key: 'cA', label: 'Concentration', unit: 'mol/L', def: 0.1, min: 0, max: 20, when: (p) => p.A !== 'water' }, { key: 'vA', label: 'Volume', unit: 'mL', def: 3, min: 0, max: 1000, when: (p) => p.B !== 'water' },
    { key: 'B', label: 'Poured to it', type: 'select', options: STUFF_KEYS, names: { ...stuffNames, water: 'Nothing, or water' }, def: 'water' }, { key: 'cB', label: 'Its concentration', unit: 'mol/L', def: 1, min: 0, max: 20, when: (p) => p.B !== 'water' }, { key: 'vB', label: 'Its volume', unit: 'mL', def: 0, min: 0, max: 1000 },
    { key: 'drop', label: 'Indicator', type: 'select', options: Object.keys(Chem.DROPS), names: Chem.DROPS, def: 'none' }, { key: 'T', label: 'Temperature', unit: '°C', def: 25, min: 0, max: 95, when: (p) => p.A === 'suc' || p.B === 'suc' }, { key: 'hide', label: 'Keep what is in it secret', type: 'bool', def: false, tip: 'An unknown sample: its values aren’t shown until this is off' }, ...moves([['cA', 'Concentration', 'mol/L'], ['vB', 'Its volume', 'mL'], ['l', 'Length', 'mm']], 1)],
  build(B, c, el, t, blank) {
    const p = c.props, m = el.mix = mixOf(blank ? { ...p, A: 'water', B: 'water', drop: 'none' } : p, t), l = p.l / 2, h = 6;
    const med = { n: (lam) => Light.index('water', lam), absorb: (lam) => Chem.absorb(m, lam) / 10, gyr: (lam) => (-Chem.turns(m, lam) * RAD) / 10 };
    B.solid([[-l, -h], [l, -h], [l, h], [-l, h]], 14, med, { coat: 0.98 });
  },
  look(g, p, u, el) { const l = u(p.l / 2), m = el?.mix && el.def === TYPES.cuvette ? el.mix : mixOf(p); g.roundRect(-l - 0.12, -u(7.5), 2 * l + 0.24, u(15), 0.06, g.fg, glassFill(g)); g.ctx.fillStyle = g.print ? g.bg : css(liquidColor(m, Math.max(p.l, 4))); g.ctx.fillRect(-l, -u(6.2), 2 * l, u(12.4)); if (p.hide) g.text('?', 0, 0, { size: 0.9 }); },
  label: (c) => (c.props.hide ? '' : c.props.A === 'water' ? '' : `${Chem.STUFF[c.props.A].f || Chem.STUFF[c.props.A].name}${c.props.vB > 0 && c.props.B !== 'water' ? ' + ' + (Chem.STUFF[c.props.B].f || Chem.STUFF[c.props.B].name) : ` ${fmtQ(c.props.cA, 'mol/L')}`}`),
  measures: [{ key: 'pH', label: 'pH', unit: '', get: (el) => (el.c.props.hide ? NaN : el.mix?.pH) }],
});
