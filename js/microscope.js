'use strict';
// A microscope for looking at surfaces, lit through its objective: what it can show is decided by its numerical aperture. The surface
// is worked out spot by spot, then blurred as the objective does it (the transfer function of a round pupil, and being out of focus),
// for each of three colours by itself.

const OBJECTIVES = { '5': [5, 0.12, 1], '10': [10, 0.25, 1], '20': [20, 0.45, 1], '50': [50, 0.75, 1], '100': [100, 0.9, 1], oil: [100, 1.3, 1.515] };
const OBJ_NAMES = Object.fromEntries(Object.entries(OBJECTIVES).map(([k, [m, a, n]]) => [k, `${m}× / ${a}${n > 1 ? ' oil' : ''}`]));
const LINES = [16, 10, 6, 4, 3, 2, 1.5, 1, 0.8, 0.6, 0.5, 0.4, 0.3, 0.25, 0.2];            // µm: the widths of the test lines
const linesAt = (() => { const out = []; let x = 0; for (const w of LINES) { out.push([w, x]); x += w * 9; } const mid = out[8][1]; return out.map(([w, q]) => [w, q - mid]); })();
const hash2 = (i, j, k) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 974634777); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const oxideColor = (() => { const m = new Map(); return (d) => { let c = m.get(d); if (!c) { c = [610, 545, 455].map((l) => { const r = Light.layers([{ n: 1.46, d }], [4.1, 0.04], l); return r[2] ** 2 + r[3] ** 2; }); m.set(d, c); } return c; }; })();
/* Surfaces: (x, y) in µm → how much of red, green and blue they throw back. */
const SURFACES = {
  lines: ['Test lines', () => (x, y) => { for (const [w, x0] of linesAt) { const u = x - x0; if (u < 0 || u > w * 7) continue; if (y > w * 0.5 && y < w * 5.5) { const q = u / w; if (q < 5 && Math.floor(q) % 2 === 0) return 0.9; } if (y < -w * 0.5 && y > -w * 5.5) { const q = (-y - w * 0.5) / w; if (u < w * 5 && Math.floor(q) % 2 === 0) return 0.9; } } return 0.06; }],
  scale: ['Stage micrometer (10 µm)', () => (x, y) => { const k = Math.round(x / 10), long = k % 10 === 0 ? 60 : k % 5 === 0 ? 42 : 26; return Math.abs(x - k * 10) < 0.9 && y > -30 && y < -30 + long && Math.abs(k) <= 50 ? 0.05 : 0.85; }],
  steel: ['Polished and etched metal', (p) => { const s = p.grain, k = p.seed; return (x, y) => { const i0 = Math.floor(x / s), j0 = Math.floor(y / s); let a = 1e9, b = 1e9, id = 0; for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const d = Math.hypot(x - (i + hash2(i, j, k)) * s, y - (j + hash2(i, j, k + 7)) * s); if (d < a) { b = a; a = d; id = hash2(i, j, k + 13); } else if (d < b) b = d; } return b - a < 1.1 ? 0.12 : 0.5 + 0.35 * id; }; }],
  chip: ['Chip with oxide layers', () => (x, y) => { const X = ((x % 60) + 60) % 60, Y = ((y % 44) + 44) % 44; if (X > 40 && X < 54 && Y > 6 && Y < 20) return [0.86, 0.86, 0.84]; if (Y > 27 && Y < 31 && X > 4) return [0.86, 0.86, 0.84]; if (X > 45 && X < 49 && Y >= 20 && Y <= 27) return [0.86, 0.86, 0.84]; const d = X < 16 && Y < 22 ? 100 : X < 34 && Y < 22 ? 220 : Y > 33 ? 300 : 480; return oxideColor(d).map((v) => v * 1.7); }],
  cd: ['CD', () => (x, y) => { const r = Math.round(y / 1.6), t = y - r * 1.6; if (Math.abs(t) > 0.25) return 0.75; const k = Math.floor(x / 0.3), q = hash2(Math.floor(k / (3 + Math.floor(hash2(r, 0, 3) * 4))), r, 5); return q > 0.5 ? 0.2 : 0.75; }],
  dvd: ['DVD', () => (x, y) => { const r = Math.round(y / 0.74), t = y - r * 0.74; if (Math.abs(t) > 0.16) return 0.75; const k = Math.floor(x / 0.133), q = hash2(Math.floor(k / (3 + Math.floor(hash2(r, 0, 3) * 4))), r, 5); return q > 0.5 ? 0.2 : 0.75; }],
};

/** In place: the transform of n × n complex numbers (n a power of two). back: the other way. */
function fft2(re, im, n, back) {
  const line = (a, b, o, st) => {
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const p = o + i * st, q = o + j * st; [a[p], a[q]] = [a[q], a[p]]; [b[p], b[q]] = [b[q], b[p]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const t = ((back ? 2 : -2) * Math.PI) / len, wr = Math.cos(t), wi = Math.sin(t), h = len >> 1;
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < h; k++) { const p = o + (i + k) * st, q = p + h * st, xr = a[q] * cr - b[q] * ci, xi = a[q] * ci + b[q] * cr; a[q] = a[p] - xr; b[q] = b[p] - xi; a[p] += xr; b[p] += xi; const u = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = u; } }
    }
  };
  for (let i = 0; i < n; i++) line(re, im, i * n, 1);
  for (let i = 0; i < n; i++) line(re, im, i, n);
  if (back) for (let i = 0; i < n * n; i++) { re[i] /= n * n; im[i] /= n * n; }
}
/** Bessel's J1. */
const bessel1 = (x) => { let s = 0; const n = 24; for (let i = 0; i < n; i++) { const t = (Math.PI * (i + 0.5)) / n; s += Math.cos(t - x * Math.sin(t)); } return Math.abs(x) > 20 ? Math.sqrt(2 / (Math.PI * Math.abs(x))) * Math.cos(Math.abs(x) - (3 * Math.PI) / 4) * Math.sign(x) : s / n; };
const LIGHTS = { white: ['White', [610, 545, 455], [1, 1, 1]], red: ['Red', [630, 630, 630], [1, 0.08, 0.05]], green: ['Green', [546, 546, 546], [0.15, 1, 0.1]], blue: ['Blue', [450, 450, 450], [0.12, 0.2, 1]] };
const micro = (p) => { const [m, na, n] = OBJECTIVES[p.obj], l = p.light === 'white' ? 550 : LIGHTS[p.light][1][0]; return { m, na, n, l, d: l / 1000 / (2 * na), field: 20000 / m, deep: (n * l) / 1000 / (na * na) + (n * 100) / (m * 10 * na) }; };
function microPicture(p, quick) {
  const M = micro(p), N = quick ? 128 : 256, f = SURFACES[p.what][1](p), W = M.field, px = W / (N * 0.8), out = [], [, lams, tint] = LIGHTS[p.light], R = [0, 1, 2].map(() => new Float64Array(N * N)), K = quick ? 1 : 3;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) {
    const v = f(p.sx + (i - N / 2 + (a + 0.5) / K) * px, p.sy - (j - N / 2 + (b + 0.5) / K) * px), o = j * N + i;
    for (let c = 0; c < 3; c++) R[c][o] += (typeof v === 'number' ? v : v[c]) / (K * K);
  }
  const blur = Math.abs(p.focus) * Math.tan(Math.asin(Math.min(0.98, M.na / M.n))), done = new Map();
  for (let c = 0; c < 3; c++) {
    const same = p.light !== 'white' && c > 0 && p.what !== 'chip';
    if (same) { out.push(out[0]); continue; }
    const re = R[c], im = new Float64Array(N * N), top = (2 * M.na) / (lams[c] / 1000);
    fft2(re, im, N, false);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = (i < N / 2 ? i : i - N) / (N * px), v = (j < N / 2 ? j : j - N) / (N * px), q = Math.hypot(u, v), s = q / top;
      let t = s >= 1 ? 0 : (2 / Math.PI) * (Math.acos(s) - s * Math.sqrt(1 - s * s));
      if (blur && t && q) { const k = Math.round(q * N * px * 4); let e = done.get(k); if (e === undefined) { const x = 2 * Math.PI * blur * q; done.set(k, e = x < 1e-6 ? 1 : (2 * bessel1(x)) / x); } t *= e; }
      if (p.how === 'dark') t *= q ? Math.min(1, q * 6 * M.d) : 0;                       // (what goes straight back misses the objective)
      re[j * N + i] *= t; im[j * N + i] *= t;
    }
    fft2(re, im, N, true);
    if (p.how === 'dark') for (let i = 0; i < N * N; i++) re[i] = Math.min(1, Math.abs(re[i]) * 2.4);
    out.push(re);
  }
  const n = Math.round(N * 0.8), o0 = (N - n) >> 1, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const ctx = cv.getContext('2d', { willReadFrequently: true }), I = ctx.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = (j + o0) * N + i + o0, q = 4 * (j * n + i), r = Math.hypot(i - n / 2, j - n / 2) / (n / 2);
    for (let c = 0; c < 3; c++) I.data[q + c] = 255 * Light.gam(clamp(out[c][o] * tint[c], 0, 1));
    I.data[q + 3] = r > 1 ? 0 : 255;
  }
  ctx.putImageData(I, 0, 0);
  return cv;
}
const microView = (el) => { const p = el.c.props, quick = !!el.world?.thumb, k = JSON.stringify([quick, p.what, p.obj, p.light, p.how, p.focus, p.sx, p.sy, p.grain, p.seed]); if (el.micro?.k !== k) el.micro = { k, cv: microPicture(p, quick) }; return el.micro.cv; };
opt({
  type: 'microscope', name: 'Microscope', cat: 'Instruments', prefix: 'M', desc: 'Looks at a surface: how much it shows is decided by its objective’s aperture', size: () => [-22, 22, 26], instrument: true,
  box: (c) => { const q = optCorners(c), b = cardBox(c); return boxAround(b ? [...q, [b[0], b[1]], [b[0] + b[2], b[1] + b[3]]] : q); },
  hit: (c, P, x, y, r) => { const [a, b] = unspot(c, x, y); return (Math.abs(a) <= 2.2 + r && Math.abs(b) <= 2.6 + r) || inBox(cardBox(c), x, y, r * 0.2); },
  props: [{ key: 'what', label: 'On its table', type: 'select', options: Object.keys(SURFACES), names: Object.fromEntries(Object.entries(SURFACES).map(([k, v]) => [k, v[0]])), def: 'lines' }, { key: 'obj', label: 'Objective', type: 'select', options: ['5', '10', '20', '50', '100', 'oil'], names: OBJ_NAMES, def: '20' }, { key: 'light', label: 'Its light', type: 'select', options: Object.keys(LIGHTS), names: Object.fromEntries(Object.entries(LIGHTS).map(([k, v]) => [k, v[0]])), def: 'white' }, { key: 'how', label: 'Lit', type: 'select', options: ['bright', 'dark'], names: { bright: 'Bright field', dark: 'Dark field' }, def: 'bright' },
    { key: 'focus', label: 'Out of focus by', unit: 'µm', def: 0, min: -500, max: 500 }, { key: 'sx', label: 'Table →', unit: 'µm', def: 0, min: -5000, max: 5000 }, { key: 'sy', label: 'Table ↑', unit: 'µm', def: 0, min: -5000, max: 5000 }, { key: 'grain', label: 'Grain size', unit: 'µm', def: 35, min: 5, max: 500, when: (p) => p.what === 'steel' }, { key: 'seed', label: 'Which sample', type: 'int', def: 1, min: 1, max: 999, when: (p) => p.what === 'steel' },
    { key: 'eye', label: 'Eyepiece', unit: '×', def: 10, min: 1, max: 30 }, ...CARD(16), ...moves([['focus', 'Out of focus by', 'µm'], ['sx', 'Table →', 'µm']], 20)],
  build() {},
  look(g, p, u) {
    const f = g.tint('Grey');
    g.roundRect(-2, 1.9, 4, 0.6, 0.2, g.fg, f); g.shape((c) => { c.moveTo(1.1, 1.9); c.lineTo(1.7, 1.9); c.bezierCurveTo(2.1, 0.2, 1.8, -1.2, 0.5, -1.7); c.lineTo(0.2, -1.1); c.bezierCurveTo(1.1, -0.6, 1.3, 0.6, 1.1, 1.9); }, g.fg, f);
    g.roundRect(-1.5, 0.95, 2.4, 0.22, 0.05, g.fg, f); g.roundRect(-0.55, -0.35, 0.5, 0.95, 0.08, g.fg, g.print ? g.bg : '#5e5ce6'); g.roundRect(-0.75, -1.6, 0.95, 1.3, 0.12, g.fg, f); g.ctx.save(); g.ctx.translate(-0.3, -1.6); g.ctx.rotate(-0.5); g.roundRect(-0.26, -1, 0.52, 1.05, 0.08, g.fg, f); g.ctx.restore();
  },
  cardSize: (p) => [p.cs, p.cs],
  card(g, c, el, [x, y, w, h]) {
    const p = el.c.props, M = micro(p), ctx = g.ctx, r = w / 2, k = w / M.field;
    ctx.beginPath(); ctx.arc(x + r, y + r, r, 0, Math.PI * 2); ctx.fillStyle = '#0b0b0d'; ctx.fill();
    ctx.drawImage(microView(el), x, y, w, w); ctx.beginPath(); ctx.arc(x + r, y + r, r, 0, Math.PI * 2); ctx.strokeStyle = g.sel ? g.fg : g.muted; ctx.lineWidth = g.lw * 1.4; ctx.stroke();
    const L = niceLen(M.field * 0.25), l = L * k, sx = x + r - l / 2, sy = y + w * 0.88; ctx.beginPath(); ctx.roundRect(sx - 0.4, sy - 1.05, l + 0.8, 1.45, 0.2); ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fill(); g.line(sx, sy, sx + l, sy, '#fff', 1.6); g.text(L >= 1000 ? `${L / 1000} mm` : `${L} µm`, x + r, sy - 0.5, { size: 0.6, color: '#fff' });
    if (p.what === 'lines') for (const [q, x0] of linesAt) { const X = x + r + (x0 + q * 2.5 - p.sx) * k, Y = y + r + p.sy * k; if (q * k > 0.22 && Math.hypot(X - x - r, Y - y - r) < r * 0.85) g.text(String(q), X, Y, { size: Math.min(0.7, q * k * 1.1), color: '#ffd60a' }); }
  },
  measures: [{ key: 'm', label: 'Magnification', unit: '×', get: (el) => micro(el.c.props).m * el.c.props.eye }, { key: 'na', label: 'Numerical aperture', unit: '', get: (el) => micro(el.c.props).na }, { key: 'd', label: 'Smallest it can show', unit: 'µm', get: (el) => micro(el.c.props).d }, { key: 'f', label: 'Width of its field', unit: 'µm', get: (el) => micro(el.c.props).field }, { key: 'z', label: 'Depth of field', unit: 'µm', get: (el) => micro(el.c.props).deep }, { key: 'lo', label: 'Useful magnification from', unit: '×', get: (el) => 500 * micro(el.c.props).na }, { key: 'hi', label: 'Useful magnification to', unit: '×', get: (el) => 1000 * micro(el.c.props).na }],
});
